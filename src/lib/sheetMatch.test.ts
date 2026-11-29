import { describe, expect, it } from "vitest";
import { buildUpsertSql, cleanLocation, isEligible, mapBooked, matchSheet, type GleanRow, type SheetRow } from "./sheetMatch";

// Made-up text only
const A = "The river does not hurry, yet it reaches the sea in its own good time.";
const B = "A small habit repeated daily outweighs a grand plan attempted once a year.";
const C = "Listening closely is the cheapest gift and the one most rarely given away.";

const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const g = (n: number, quote: string, bookTitle = "Some Book"): GleanRow => ({ id: id(n), quote, bookTitle });
let line = 1;
const s = (over: Partial<SheetRow> = {}): SheetRow => ({
  row: ++line,
  recordId: "abcd1234",
  type: "Highlight",
  book: "Some Book (Someone)",
  quote: A,
  location: "page 3-3 |",
  booked: "",
  ...over,
});

describe("eligibility and status mapping", () => {
  it("maps TRUE to Booked, NA to Concept covered, anything else to none", () => {
    expect(mapBooked("TRUE")).toBe("Booked");
    expect(mapBooked(" na ")).toBe("Concept covered");
    expect(mapBooked("")).toBeNull();
    expect(mapBooked("FALSE")).toBeNull();
  });

  it("takes Highlight rows that have a location or a status", () => {
    expect(isEligible(s())).toBe(true);
    expect(isEligible(s({ location: "", booked: "TRUE" }))).toBe(true);
    expect(isEligible(s({ location: "", booked: "" }))).toBe(false);
    expect(isEligible(s({ type: "Note" }))).toBe(false);
    expect(isEligible(s({ type: "" }))).toBe(false);
  });
});

describe("location tidy-up", () => {
  it("drops the trailing separator and spaces, keeps the one in the middle", () => {
    expect(cleanLocation("page 35-35 |")).toBe("page 35-35");
    expect(cleanLocation("  Location 257-259 |  ")).toBe("Location 257-259");
    expect(cleanLocation("page 12-12 | Location 180-181 |")).toBe("page 12-12 | Location 180-181");
    expect(cleanLocation("page 112")).toBe("page 112");
    expect(cleanLocation(" | ")).toBe("");
  });
});

describe("matching rules", () => {
  it("assigns a single exact match, ignoring case, spacing, quote marks and <br>", () => {
    const r = matchSheet(
      [s({ quote: `  \u201cThe river does not hurry,<br/>yet it reaches the sea in its own good time.\u201d`, booked: "TRUE" })],
      [g(1, A), g(2, B)],
    );
    expect(r.matched).toEqual([expect.objectContaining({ highlightId: id(1), location: "page 3-3", status: "Booked" })]);
    expect(r.review).toEqual([]);
    expect(r.unmatched).toEqual([]);
  });

  it("with several exact matches lets the book title decide", () => {
    const r = matchSheet([s({ book: "Second Book (X)" })], [g(1, A, "First Book"), g(2, A, "Second Book")]);
    expect(r.matched.map((m) => m.highlightId)).toEqual([id(2)]);
  });

  it("sends several exact matches to review when the title does not single one out", () => {
    const none = matchSheet([s({ book: "Third Book (X)" })], [g(1, A, "First Book"), g(2, A, "Second Book")]);
    const both = matchSheet([s({ book: "First Book (X)" })], [g(1, A, "First Book"), g(2, A, "First Book")]);
    for (const r of [none, both]) {
      expect(r.matched).toEqual([]);
      expect(r.review[0].reason).toBe("several exact matches");
      expect(r.review[0].candidates).toHaveLength(2);
    }
  });

  it("never auto-assigns a near or partial match", () => {
    const typo = matchSheet([s({ quote: A.replace("hurry", "hurrry") })], [g(1, A)]);
    const partial = matchSheet([s({ quote: A.slice(0, 40) })], [g(1, A)]);
    for (const r of [typo, partial]) {
      expect(r.matched).toEqual([]);
      expect(r.review.map((v) => v.reason)).toEqual(["near match"]);
      expect(r.unmatched).toEqual([]);
    }
  });

  it("lists a row with nothing like it as unmatched", () => {
    const r = matchSheet([s({ quote: C })], [g(1, A), g(2, B)]);
    expect(r.unmatched).toHaveLength(1);
    expect(r.matched).toEqual([]);
    expect(r.review).toEqual([]);
  });

  it("sends both rows to review when two sheet rows hit one highlight", () => {
    const r = matchSheet([s(), s({ location: "page 9" }), s({ quote: B })], [g(1, A), g(2, B)]);
    expect(r.matched.map((m) => m.highlightId)).toEqual([id(2)]);
    expect(r.review.map((v) => v.reason)).toEqual(["two sheet rows hit one highlight", "two sheet rows hit one highlight"]);
    expect(r.eligible).toBe(3);
  });
});

describe("upsert SQL", () => {
  const r = matchSheet([s({ location: "it's page 4", booked: "NA" }), s({ quote: B, location: "" , booked: "TRUE"})], [g(1, A), g(2, B)]);
  const sql = buildUpsertSql(r.matched);

  it("carries ids, location and status only, with quotes escaped", () => {
    expect(sql).toContain(`('${id(1)}', 'it''s page 4', 'Concept covered')`);
    expect(sql).toContain(`('${id(2)}', NULL, 'Booked')`);
    expect(sql).not.toContain("river");
    expect(sql).not.toContain("habit");
    expect(sql).not.toContain("Some Book");
  });

  it("skips deleted highlights and never wipes a stored value with a blank", () => {
    expect(sql).toContain("WHERE EXISTS (SELECT 1 FROM public.highlights");
    expect(sql).toContain("COALESCE(EXCLUDED.location, t.location)");
    expect(sql).toContain("COALESCE(EXCLUDED.booked_status, t.booked_status)");
  });

  it("refuses an id that is not a uuid", () => {
    expect(() => buildUpsertSql([{ ...r.matched[0], highlightId: "1'; drop table x; --" }])).toThrow();
  });
});
