// Matching rules for the one-time import of Location and Booked status from the old Google Sheet.
// Pure functions (used by scripts/import-sheet-meta.ts and the tests). Nothing is auto-assigned unless exactly
// one highlight has the same quote text after normalising.
import { levenshteinWithin, normaliseQuote, parseTitleAndAuthor } from "./kindleImport";
import type { BookedStatus } from "./adminMeta";

export interface SheetRow {
  row: number; // line number in the sheet export, header = 1
  recordId: string;
  type: string;
  book: string; // "Title (Author)"
  quote: string;
  location: string;
  booked: string;
}
export interface GleanRow {
  id: string;
  quote: string;
  bookTitle: string;
}
export interface Matched {
  sheet: SheetRow;
  highlightId: string;
  location: string | null;
  status: BookedStatus | null;
}
export type ReviewReason = "several exact matches" | "near match" | "two sheet rows hit one highlight";
export interface Review {
  sheet: SheetRow;
  reason: ReviewReason;
  candidates: GleanRow[];
}
export interface MatchResult {
  eligible: number;
  matched: Matched[];
  review: Review[];
  unmatched: SheetRow[];
}

const NEAR_MIN_CONTAINED = 25;
const NEAR_MAX_CANDIDATES = 3;

export function mapBooked(raw: string): BookedStatus | null {
  const v = raw.trim().toUpperCase();
  if (v === "TRUE") return "Booked";
  if (v === "NA") return "Concept covered";
  return null;
}

// The sheet's locations end in a separator ("page 35-35 |"); drop trailing pipes and spaces, keep inner ones.
export const cleanLocation = (raw: string): string => raw.replace(/[\s|]+$/, "").trim();

export const isEligible = (r: SheetRow): boolean =>
  r.type.trim() === "Highlight" && (cleanLocation(r.location) !== "" || mapBooked(r.booked) !== null);

export const sheetQuoteText = (raw: string): string => raw.replace(/<br\s*\/?>/gi, "\n");

const norm = (quote: string): string => normaliseQuote(sheetQuoteText(quote));
const titleKeyOf = (title: string): string => normaliseQuote(parseTitleAndAuthor(title).title);

function isNear(a: string, b: string): boolean {
  const shorter = a.length <= b.length ? a : b;
  const longer = shorter === a ? b : a;
  if (shorter.length >= NEAR_MIN_CONTAINED && longer.includes(shorter)) return true;
  const maxDist = Math.ceil(0.15 * longer.length);
  if (longer.length - shorter.length > maxDist) return false;
  return levenshteinWithin(a, b, maxDist) <= maxDist;
}

export function matchSheet(sheet: SheetRow[], glean: GleanRow[]): MatchResult {
  const prepared = glean.map((g) => ({ g, n: norm(g.quote), title: normaliseQuote(g.bookTitle) })).filter((p) => p.n);
  const exact = new Map<string, typeof prepared>();
  for (const p of prepared) exact.set(p.n, [...(exact.get(p.n) ?? []), p]);

  const eligible = sheet.filter(isEligible);
  const matched: Matched[] = [];
  const review: Review[] = [];
  const unmatched: SheetRow[] = [];

  for (const r of eligible) {
    const n = norm(r.quote);
    if (!n) {
      unmatched.push(r);
      continue;
    }
    const hits = exact.get(n) ?? [];
    let pick = hits.length === 1 ? hits[0] : undefined;
    if (hits.length > 1) {
      // The book title decides, and only when it points at exactly one of them
      const wanted = titleKeyOf(r.book);
      const sameBook = hits.filter((h) => h.title === wanted);
      if (sameBook.length === 1) pick = sameBook[0];
    }
    if (pick) {
      matched.push({ sheet: r, highlightId: pick.g.id, location: cleanLocation(r.location) || null, status: mapBooked(r.booked) });
    } else if (hits.length > 1) {
      review.push({ sheet: r, reason: "several exact matches", candidates: hits.map((h) => h.g) });
    } else {
      const near = prepared.filter((p) => isNear(n, p.n)).slice(0, NEAR_MAX_CANDIDATES);
      if (near.length > 0) review.push({ sheet: r, reason: "near match", candidates: near.map((p) => p.g) });
      else unmatched.push(r);
    }
  }

  // Two sheet rows landing on one highlight: neither is assigned
  const hitCount = new Map<string, number>();
  for (const m of matched) hitCount.set(m.highlightId, (hitCount.get(m.highlightId) ?? 0) + 1);
  const byId = new Map(glean.map((g) => [g.id, g]));
  const clean: Matched[] = [];
  for (const m of matched) {
    if (hitCount.get(m.highlightId) === 1) clean.push(m);
    else review.push({ sheet: m.sheet, reason: "two sheet rows hit one highlight", candidates: [byId.get(m.highlightId)!] });
  }

  return { eligible: eligible.length, matched: clean, review, unmatched };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sqlText = (v: string | null): string => (v === null ? "NULL" : `'${v.replace(/'/g, "''")}'`);

// Upsert statements carrying ids, location and status only. Highlights deleted since the export are skipped, and a
// blank in the sheet never wipes a value already in the table.
export function buildUpsertSql(matched: Matched[], batchSize = 500): string {
  if (matched.length === 0) return "-- nothing to import\n";
  const out: string[] = ["BEGIN;"];
  for (let i = 0; i < matched.length; i += batchSize) {
    const values = matched.slice(i, i + batchSize).map((m) => {
      if (!UUID.test(m.highlightId)) throw new Error(`Not a highlight id: ${m.highlightId}`);
      return `  ('${m.highlightId}', ${sqlText(m.location)}, ${sqlText(m.status)})`;
    });
    out.push(
      "INSERT INTO public.highlight_admin_meta AS t (highlight_id, location, booked_status)",
      "SELECT v.highlight_id::uuid, v.location::text, v.booked_status::text",
      "FROM (VALUES",
      values.join(",\n"),
      ") AS v(highlight_id, location, booked_status)",
      "WHERE EXISTS (SELECT 1 FROM public.highlights h WHERE h.id = v.highlight_id::uuid)",
      "ON CONFLICT (highlight_id) DO UPDATE SET",
      "  location = COALESCE(EXCLUDED.location, t.location),",
      "  booked_status = COALESCE(EXCLUDED.booked_status, t.booked_status),",
      "  updated_at = now();",
    );
  }
  out.push("COMMIT;", "SELECT count(*) AS rows, count(location) AS with_location, count(booked_status) AS with_status FROM public.highlight_admin_meta;");
  return out.join("\n") + "\n";
}
