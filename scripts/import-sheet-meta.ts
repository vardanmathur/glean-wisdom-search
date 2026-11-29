// One-time import of Location and Booked status from the old Google Sheet into highlight_admin_meta.
// Run from the repo root:   npx vite-node scripts/import-sheet-meta.ts
// Reads  test data/sheet.csv (sheet export) and test data/glean.csv (Admin Studio export).
// Writes test data/sheet_meta_upsert.sql, review.csv and unmatched.csv. It never touches the database.
// Everything under "test data/" is gitignored; this script holds no data.
import { readFileSync, writeFileSync } from "node:fs";
import * as XLSX from "xlsx";
import { buildUpsertSql, matchSheet, type GleanRow, type SheetRow } from "../src/lib/sheetMatch";

const DIR = "test data";

function readCsv(name: string, required: string[]): Record<string, string>[] {
  const text = readFileSync(`${DIR}/${name}`, "utf8").replace(/^\uFEFF/, "");
  const book = XLSX.read(text, { type: "string", raw: true });
  const rows = XLSX.utils.sheet_to_json<Record<string, string>>(book.Sheets[book.SheetNames[0]], { raw: true, defval: "" });
  const missing = required.filter((c) => !(c in (rows[0] ?? {})));
  if (missing.length) throw new Error(`${name}: missing column(s) ${missing.join(", ")}`);
  return rows;
}

const csvCell = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
function writeCsv(name: string, header: string[], rows: unknown[][]) {
  writeFileSync(`${DIR}/${name}`, "\uFEFF" + [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n");
}

const sheet: SheetRow[] = readCsv("sheet.csv", ["RecordID", "Book", "Quote", "Type", "Location", "Booked?"]).map((r, i) => ({
  row: i + 2,
  recordId: String(r.RecordID),
  type: String(r.Type),
  book: String(r.Book),
  quote: String(r.Quote),
  location: String(r.Location),
  booked: String(r["Booked?"]),
}));

const exported = readCsv("glean.csv", ["id", "quote", "book_title"]);
const unique = new Map<string, GleanRow>();
for (const r of exported) unique.set(String(r.id), { id: String(r.id), quote: String(r.quote), bookTitle: String(r.book_title) });
const glean = [...unique.values()];

const result = matchSheet(sheet, glean);

writeFileSync(`${DIR}/sheet_meta_upsert.sql`, buildUpsertSql(result.matched));
writeCsv(
  "review.csv",
  ["reason", "sheet_row", "record_id", "sheet_book", "sheet_quote", "location", "booked", "candidate_id", "candidate_book", "candidate_quote"],
  result.review.flatMap((v) =>
    v.candidates.map((c) => [v.reason, v.sheet.row, v.sheet.recordId, v.sheet.book, v.sheet.quote, v.sheet.location, v.sheet.booked, c.id, c.bookTitle, c.quote]),
  ),
);
writeCsv(
  "unmatched.csv",
  ["sheet_row", "record_id", "sheet_book", "sheet_quote", "location", "booked"],
  result.unmatched.map((r) => [r.row, r.recordId, r.book, r.quote, r.location, r.booked]),
);

const by = <T>(items: T[], key: (t: T) => string) =>
  items.reduce<Record<string, number>>((m, t) => ((m[key(t)] = (m[key(t)] ?? 0) + 1), m), {});

console.log({
  sheetRows: sheet.length,
  eligibleRows: result.eligible,
  gleanRowsInExport: exported.length,
  gleanDistinctIds: glean.length,
  matched: result.matched.length,
  matchedByStatus: by(result.matched, (m) => m.status ?? "no status"),
  matchedWithLocation: result.matched.filter((m) => m.location).length,
  reviewRows: result.review.length,
  reviewByReason: by(result.review, (v) => v.reason),
  reviewWithStatus: result.review.filter((v) => v.sheet.booked.trim()).length,
  unmatched: result.unmatched.length,
  unmatchedWithStatus: result.unmatched.filter((r) => r.booked.trim()).length,
});
