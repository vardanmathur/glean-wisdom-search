import { describe, expect, it } from "vitest";
import { onlyBooksWithVisibleHighlights } from "./bookList";

describe("onlyBooksWithVisibleHighlights", () => {
  it("drops books with no visible highlights and keeps the order of the rest", () => {
    const books = [
      { id: "a", highlightCount: 3 },
      { id: "b", highlightCount: 0 },
      { id: "c", highlightCount: 1 },
    ];
    expect(onlyBooksWithVisibleHighlights(books).map((b) => b.id)).toEqual(["a", "c"]);
  });

  it("treats a missing count as zero", () => {
    expect(onlyBooksWithVisibleHighlights([{ id: "a" }, { id: "b", highlightCount: 2 }]).map((b) => b.id)).toEqual(["b"]);
  });

  it("returns an empty list for an empty list", () => {
    expect(onlyBooksWithVisibleHighlights([])).toEqual([]);
  });
});
