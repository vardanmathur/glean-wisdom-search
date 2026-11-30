import { describe, expect, it } from "vitest";
import { toMetaMap, withAdminMeta, type AdminMeta } from "./adminMeta";
import { buildHighlightsCsv, type ExportRow } from "./highlightCsv";

const row = (id: string, quote = `quote ${id}`): ExportRow => ({
  id,
  quote,
  tags: ["One", "Two"],
  my_notes: null,
  visibility: "public",
  source: "curated",
  created_at: "2026-01-01",
  embedding_refreshed_at: null,
  user_id: null,
  books: { title: "A Book", author: "Someone" },
});

const meta = toMetaMap([
  { highlight_id: "a", booked_status: "Booked", location: "page 3-3" },
  { highlight_id: "b", booked_status: null, location: 'page "4", line 2' },
  { highlight_id: "c", booked_status: "Concept covered", location: null },
]);

describe("merging admin fields into rows", () => {
  it("adds each row's values by id, keeps order, and leaves rows without a record empty", () => {
    const out = withAdminMeta([{ id: "c" }, { id: "zz" }, { id: "a" }], meta);
    expect(out.map((r) => r.id)).toEqual(["c", "zz", "a"]);
    expect(out[0].admin).toEqual({ booked_status: "Concept covered", location: null });
    expect(out[1].admin).toEqual({ booked_status: null, location: null });
    expect(out[2].admin).toEqual({ booked_status: "Booked", location: "page 3-3" });
  });

  it("works before the values have arrived", () => {
    expect(withAdminMeta([{ id: "a" }], undefined)[0].admin).toEqual({ booked_status: null, location: null });
  });
});

const parse = (csv: string) => csv.split("\n");

describe("CSV export columns", () => {
  it("adds Booked status and Location at the end, filled for every row, blank where nothing is stored", () => {
    const lines = parse(buildHighlightsCsv([row("a"), row("b"), row("c"), row("d")], meta));
    expect(lines[0].endsWith('"user_id","Booked status","Location"')).toBe(true);
    expect(lines[1].endsWith('"","Booked","page 3-3"')).toBe(true);
    expect(lines[2].endsWith('"","","page ""4"", line 2"')).toBe(true);
    expect(lines[3].endsWith('"","Concept covered",""')).toBe(true);
    expect(lines[4].endsWith('"","",""')).toBe(true);
    expect(lines).toHaveLength(5);
  });

  it("fills rows far beyond what one screen or one request holds", () => {
    const ids = Array.from({ length: 2500 }, (_, i) => `h${i}`);
    const all = new Map<string, AdminMeta>(ids.map((id) => [id, { booked_status: "Booked", location: id }]));
    const lines = parse(buildHighlightsCsv(ids.map((id) => row(id)), all));
    expect(lines).toHaveLength(2501);
    expect(lines[2500].endsWith('"Booked","h2499"')).toBe(true);
  });

  it("keeps the existing columns as they were", () => {
    const lines = parse(buildHighlightsCsv([row("a")], meta));
    expect(lines[0].startsWith('"id","quote","book_title","book_author","tags","my_notes","visibility","source"')).toBe(true);
    expect(lines[1].startsWith('"a","quote a","A Book","Someone","One|Two","","public","curated","2026-01-01"')).toBe(true);
  });

  it("leaves the two columns out when they could not be read, rather than showing blanks", () => {
    const lines = parse(buildHighlightsCsv([row("a")], null));
    expect(lines[0]).not.toContain("Booked status");
    expect(lines[0].endsWith('"user_id"')).toBe(true);
    expect(lines[1].endsWith('""')).toBe(true);
  });
});
