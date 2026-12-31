import { supabase } from "@/integrations/supabase/client";

// Wrappers for the admin-only tag-overlap RPCs, typed by the generated src/integrations/supabase/types.ts.
// SQL records: docs/sql/2026-10-23_tag_overlap_review.sql, docs/sql/2026-12-31_tag_overlap_distinct.sql

export interface TagUsage {
  tag: string;
  highlight_count: number;
  in_taxonomy: boolean;
}

export interface TagOverlapPair {
  tag_a: string;
  tag_b: string;
  count_a: number;
  count_b: number;
  shared: number;
  to_review: number;
  share_of_smaller: number;
  meaning_similarity: number | null;
}

export interface TagOverlapHighlight {
  highlight_id: string;
  quote: string;
  my_notes: string | null;
  tags: string[];
  book_title: string;
  book_author: string;
  fit_a: number | null;
  fit_b: number | null;
}

// A pair marked "Distinct": hidden from the review list until restored.
export interface DismissedPair {
  tag_a: string;
  tag_b: string;
  created_at: string;
}

export interface OverlapResult {
  success: boolean;
  tags: string[];
  error?: string;
}

// Awaits a typed rpc call and turns a Supabase error into a thrown Error.
async function unwrap<T>(call: PromiseLike<{ data: T | null; error: { message: string } | null }>): Promise<T | null> {
  const { data, error } = await call;
  if (error) throw new Error(error.message);
  return data;
}

const num = (v: unknown): number => Number(v ?? 0);
const numOrNull = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

export async function fetchTagUsage(): Promise<TagUsage[]> {
  const rows = (await unwrap(supabase.rpc("tag_usage_counts"))) ?? [];
  return rows.map((r) => ({
    tag: String(r.tag),
    highlight_count: num(r.highlight_count),
    in_taxonomy: Boolean(r.in_taxonomy),
  }));
}

export async function fetchOverlapPairs(minShared = 5, expiryMonths = 12): Promise<TagOverlapPair[]> {
  const rows =
    (await unwrap(
      supabase.rpc("tag_overlap_pairs", {
        min_shared: minShared,
        expiry_months: expiryMonths,
      }),
    )) ?? [];
  return rows.map((r) => ({
    tag_a: String(r.tag_a),
    tag_b: String(r.tag_b),
    count_a: num(r.count_a),
    count_b: num(r.count_b),
    shared: num(r.shared),
    to_review: num(r.to_review),
    share_of_smaller: num(r.share_of_smaller),
    meaning_similarity: numOrNull(r.meaning_similarity),
  }));
}

export async function fetchOverlapHighlights(tagA: string, tagB: string, expiryMonths = 12): Promise<TagOverlapHighlight[]> {
  const rows =
    (await unwrap(
      supabase.rpc("tag_overlap_highlights", {
        p_tag_a: tagA,
        p_tag_b: tagB,
        expiry_months: expiryMonths,
      }),
    )) ?? [];
  return rows.map((r) => ({
    highlight_id: String(r.highlight_id),
    quote: String(r.quote ?? ""),
    my_notes: (r.my_notes as string | null) ?? null,
    tags: (r.tags as string[] | null) ?? [],
    book_title: String(r.book_title ?? ""),
    book_author: String(r.book_author ?? ""),
    fit_a: numOrNull(r.fit_a),
    fit_b: numOrNull(r.fit_b),
  }));
}

function toResult(data: unknown): OverlapResult {
  const d = (data ?? {}) as { success?: boolean; tags?: string[]; error?: string };
  if (d.success) return { success: true, tags: d.tags ?? [] };
  return { success: false, tags: [], error: d.error ?? "Something went wrong" };
}

// removeTag = null keeps both tags and records the decision.
export async function resolveOverlap(highlightId: string, tagA: string, tagB: string, removeTag: string | null): Promise<OverlapResult> {
  return toResult(
    await unwrap(
      supabase.rpc("resolve_tag_overlap", {
        p_highlight_id: highlightId,
        p_tag_a: tagA,
        p_tag_b: tagB,
        p_remove_tag: removeTag ?? undefined, // omitted = the SQL default NULL = keep both
      }),
    ),
  );
}

export async function undoOverlap(highlightId: string, tagA: string, tagB: string): Promise<OverlapResult> {
  return toResult(
    await unwrap(supabase.rpc("undo_tag_overlap", { p_highlight_id: highlightId, p_tag_a: tagA, p_tag_b: tagB })),
  );
}

// The three "distinct pair" RPCs are not in the generated types.ts yet (Lovable regenerates it after the SQL runs), so
// they go through this loose call. Once types.ts lists them, switch these to supabase.rpc directly.
type LooseRpc = {
  rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
};
const looseRpc = (fn: string, args?: Record<string, unknown>) => (supabase as unknown as LooseRpc).rpc(fn, args);

export async function fetchDismissedPairs(): Promise<DismissedPair[]> {
  const rows = ((await unwrap(looseRpc("tag_overlap_distinct_pairs"))) as Record<string, unknown>[] | null) ?? [];
  return rows.map((r) => ({ tag_a: String(r.tag_a), tag_b: String(r.tag_b), created_at: String(r.created_at ?? "") }));
}

// Hides a pair from the review list. Never touches a highlight or a per-highlight decision.
export async function dismissPair(tagA: string, tagB: string): Promise<OverlapResult> {
  return toResult(await unwrap(looseRpc("dismiss_tag_overlap_pair", { p_tag_a: tagA, p_tag_b: tagB })));
}

export async function restorePair(tagA: string, tagB: string): Promise<OverlapResult> {
  return toResult(await unwrap(looseRpc("restore_tag_overlap_pair", { p_tag_a: tagA, p_tag_b: tagB })));
}

// ---------- pure helpers (unit-tested) ----------

const FIT_GAP = 0.02;

export function fitHint(fitA: number | null, fitB: number | null, nameA: string, nameB: string): string {
  if (fitA === null || fitB === null) return "No fingerprint to compare";
  if (Math.abs(fitA - fitB) < FIT_GAP - 1e-9) return "Both fit similarly";
  return `Reads more like ${fitA > fitB ? nameA : nameB}`;
}

export function sharePercent(shareOfSmaller: number): number {
  return Math.round(shareOfSmaller * 100);
}

// Tags with no highlights, and tags used on highlights but missing from the taxonomy.
export function splitUnusedUnlisted<T extends { count: number; inTaxonomy: boolean }>(rows: T[]): { unused: T[]; unlisted: T[] } {
  return {
    unused: rows.filter((r) => r.count === 0),
    unlisted: rows.filter((r) => r.count > 0 && !r.inTaxonomy),
  };
}

// One-highlight-at-a-time review queue.
export interface ReviewState {
  items: TagOverlapHighlight[];
  pos: number;
  decided: { index: number; removed: string | null }[];
  skipped: number;
}

export const initReview = (items: TagOverlapHighlight[]): ReviewState => ({ items, pos: 0, decided: [], skipped: 0 });

export const isReviewDone = (s: ReviewState): boolean => s.pos >= s.items.length;

// Record a decision on the current card (removed = the tag taken off, or null for keep both).
export function decideCurrent(s: ReviewState, removed: string | null): ReviewState {
  const item = s.items[s.pos];
  if (!item) return s;
  const items = s.items.slice();
  items[s.pos] = removed ? { ...item, tags: item.tags.filter((t) => t !== removed) } : item;
  return { ...s, items, pos: s.pos + 1, decided: [...s.decided, { index: s.pos, removed }] };
}

export function skipCurrent(s: ReviewState): ReviewState {
  if (isReviewDone(s)) return s;
  return { ...s, pos: s.pos + 1, skipped: s.skipped + 1 };
}

// Take back the last decision: bring that card back with the tags the database returned.
export function undoLast(s: ReviewState, restoredTags: string[]): ReviewState {
  const last = s.decided[s.decided.length - 1];
  if (!last) return s;
  const items = s.items.slice();
  items[last.index] = { ...items[last.index], tags: restoredTags };
  return { ...s, items, pos: last.index, decided: s.decided.slice(0, -1) };
}

// After the highlight on the current card was edited: show its fresh version, or, when it no longer has both
// tags (so it is gone from the queue), take it out. Earlier decisions are untouched.
export function replaceCurrent(s: ReviewState, updated: TagOverlapHighlight | null): ReviewState {
  if (isReviewDone(s)) return s;
  const items = s.items.slice();
  if (updated) items[s.pos] = updated;
  else items.splice(s.pos, 1);
  return { ...s, items };
}

export type PairSort = "overlap" | "shared";
export const PAIR_SORT_KEY = "glean_overlap_sort";

export function parseStoredPairSort(raw: string | null): PairSort {
  return raw === "shared" ? "shared" : "overlap";
}

// "overlap" is the database's own order (% of the smaller tag, then shared count); "shared" puts the pairs with the
// most shared highlights first, then % overlap. Ties fall back to the tag names so the order is stable.
export function sortPairs(pairs: TagOverlapPair[], mode: PairSort): TagOverlapPair[] {
  const byNames = (a: TagOverlapPair, b: TagOverlapPair) =>
    a.tag_a.localeCompare(b.tag_a) || a.tag_b.localeCompare(b.tag_b);
  return [...pairs].sort((a, b) =>
    mode === "shared"
      ? b.shared - a.shared || b.share_of_smaller - a.share_of_smaller || byNames(a, b)
      : b.share_of_smaller - a.share_of_smaller || b.shared - a.shared || byNames(a, b),
  );
}

// ---------- how close two tags are in meaning ----------

// Pairs below this closeness (centroid cosine, shared highlights left out) go under "Probably distinct". "median"
// starts it at the median closeness of the pairs on screen; replace it with a number once you have settled on one.
export const DISTINCT_THRESHOLD: number | "median" = "median";

// Median of the known closeness values (the average of the middle two when there is an even number); null if none.
export function medianCloseness(pairs: Pick<TagOverlapPair, "meaning_similarity">[]): number | null {
  const v = pairs.map((p) => p.meaning_similarity).filter((x): x is number => x !== null);
  if (v.length === 0) return null;
  v.sort((a, b) => a - b);
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

export function closenessThreshold(
  pairs: Pick<TagOverlapPair, "meaning_similarity">[],
  setting: number | "median" = DISTINCT_THRESHOLD,
): number | null {
  return setting === "median" ? medianCloseness(pairs) : setting;
}

// "Likely redundant": closeness at or above the threshold, or unknown (too few non-shared highlights to tell).
// "Probably distinct": known and below it. Order within each group is kept.
export function splitByCloseness<T extends Pick<TagOverlapPair, "meaning_similarity">>(
  pairs: T[],
  threshold: number | null,
): { likely: T[]; distinct: T[] } {
  const likely: T[] = [];
  const distinct: T[] = [];
  for (const p of pairs) {
    if (threshold !== null && p.meaning_similarity !== null && p.meaning_similarity < threshold) distinct.push(p);
    else likely.push(p);
  }
  return { likely, distinct };
}

export function closenessLabel(value: number | null): string {
  return value === null ? "closeness unknown" : `closeness ${value.toFixed(2)}`;
}
