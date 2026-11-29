import { describe, expect, it } from "vitest";
import { filterByQuote, queryWords } from "./quoteSearch";

const items = [
  { text: "The Caf\u00e9 was quiet and the river ran slowly." },
  { text: "Habits compound: small habits, repeated daily." },
  { text: "Don\u2019t mistake motion for progress." },
  { text: "A slow river still reaches the sea." },
];
const hits = (q: string) => filterByQuote(items, q).map((i) => items.indexOf(i));

describe("filterByQuote", () => {
  it("keeps everything for a blank query", () => {
    expect(hits("")).toEqual([0, 1, 2, 3]);
    expect(hits("   ")).toEqual([0, 1, 2, 3]);
    expect(filterByQuote(items, "")).toBe(items);
  });

  it("ignores case and surrounding or repeated spaces", () => {
    expect(hits("  RIVER  ")).toEqual([0, 3]);
    expect(queryWords("  slow    River ")).toEqual(["slow", "river"]);
  });

  it("ignores accents in either direction", () => {
    expect(hits("cafe")).toEqual([0]);
    expect(hits("CAF\u00c9")).toEqual([0]);
    expect(filterByQuote([{ text: "plain cafe" }], "caf\u00e9")).toHaveLength(1);
  });

  it("needs every word, in any order", () => {
    expect(hits("river slow")).toEqual([0, 3]);
    expect(hits("sea river")).toEqual([3]);
    expect(hits("river habits")).toEqual([]);
  });

  it("matches part of a word, and either kind of apostrophe", () => {
    expect(hits("compou")).toEqual([1]);
    expect(hits("don't")).toEqual([2]);
    expect(hits("don\u2019t")).toEqual([2]);
  });

  it("looks at the quote text only", () => {
    const withExtras = [{ text: "nothing here", tags: ["river"], myNotes: "river", bookTitle: "river" }];
    expect(filterByQuote(withExtras, "river")).toEqual([]);
  });

  it("keeps the order it was given", () => {
    const reversed = [...items].reverse();
    expect(filterByQuote(reversed, "river")).toEqual([items[3], items[0]]);
  });
});
