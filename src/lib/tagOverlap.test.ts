import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));

import {
  closenessLabel,
  closenessThreshold,
  decideCurrent,
  DISTINCT_THRESHOLD,
  dismissPair,
  fetchDismissedPairs,
  fitHint,
  initReview,
  isReviewDone,
  medianCloseness,
  parseStoredPairSort,
  replaceCurrent,
  restorePair,
  sharePercent,
  skipCurrent,
  sortPairs,
  splitByCloseness,
  splitUnusedUnlisted,
  undoLast,
  type TagOverlapHighlight,
  type TagOverlapPair,
} from "./tagOverlap";

const hl = (id: string, tags: string[] = ["Family", "Marriage", "Love"]): TagOverlapHighlight => ({
  highlight_id: id,
  quote: `Quote ${id}`,
  my_notes: null,
  tags,
  book_title: "Book",
  book_author: "Author",
  fit_a: 0.9,
  fit_b: 0.8,
});

describe("fitHint", () => {
  it("names the better-fitting tag when the gap is at least 0.02", () => {
    expect(fitHint(0.91, 0.84, "Money", "Risk")).toBe("Reads more like Money");
    expect(fitHint(0.7, 0.72, "Money", "Risk")).toBe("Reads more like Risk");
  });

  it("says both fit similarly under the gap", () => {
    expect(fitHint(0.8, 0.81, "Money", "Risk")).toBe("Both fit similarly");
    expect(fitHint(0.8, 0.8, "Money", "Risk")).toBe("Both fit similarly");
  });

  it("handles missing fits", () => {
    expect(fitHint(null, 0.8, "Money", "Risk")).toBe("No fingerprint to compare");
  });
});

describe("sharePercent", () => {
  it("rounds a share to a whole percent", () => {
    expect(sharePercent(0.87)).toBe(87);
    expect(sharePercent(1)).toBe(100);
    expect(sharePercent(0.333)).toBe(33);
  });
});

describe("splitUnusedUnlisted", () => {
  it("separates unused taxonomy tags from used tags missing from the taxonomy", () => {
    const rows = [
      { tag: "Money", count: 10, inTaxonomy: true },
      { tag: "Spare", count: 0, inTaxonomy: true },
      { tag: "stray tag", count: 3, inTaxonomy: false },
    ];
    const { unused, unlisted } = splitUnusedUnlisted(rows);
    expect(unused.map((r) => r.tag)).toEqual(["Spare"]);
    expect(unlisted.map((r) => r.tag)).toEqual(["stray tag"]);
  });
});

describe("review queue", () => {
  it("advances on decide and skip, and finishes", () => {
    let s = initReview([hl("a"), hl("b"), hl("c")]);
    s = decideCurrent(s, null);
    s = skipCurrent(s);
    expect(s.pos).toBe(2);
    expect(s.skipped).toBe(1);
    expect(isReviewDone(s)).toBe(false);
    s = decideCurrent(s, "Family");
    expect(isReviewDone(s)).toBe(true);
    expect(s.decided.map((d) => d.index)).toEqual([0, 2]);
  });

  it("removing a tag updates only that card's tags", () => {
    const s = decideCurrent(initReview([hl("a"), hl("b")]), "Marriage");
    expect(s.items[0].tags).toEqual(["Family", "Love"]);
    expect(s.items[1].tags).toEqual(["Family", "Marriage", "Love"]);
  });

  it("undo brings the last decided card back with the restored tags", () => {
    let s = initReview([hl("a"), hl("b"), hl("c")]);
    s = decideCurrent(s, "Marriage");
    s = decideCurrent(s, null);
    s = undoLast(s, ["Family", "Marriage", "Love"]);
    expect(s.pos).toBe(1);
    expect(s.decided).toHaveLength(1);
    s = undoLast(s, ["Family", "Marriage", "Love"]);
    expect(s.pos).toBe(0);
    expect(s.items[0].tags).toEqual(["Family", "Marriage", "Love"]);
    expect(undoLast(s, []).pos).toBe(0);
  });

  it("decide and skip do nothing past the end", () => {
    const s = initReview([hl("a")]);
    const done = decideCurrent(s, null);
    expect(decideCurrent(done, null)).toBe(done);
    expect(skipCurrent(done)).toBe(done);
  });
});

describe("replaceCurrent", () => {
  it("shows the updated version of the current highlight", () => {
    let s = initReview([hl("a"), hl("b"), hl("c")]);
    s = decideCurrent(s, null);
    const edited = { ...hl("b"), quote: "Edited quote", tags: ["Family", "Marriage"] };
    s = replaceCurrent(s, edited);
    expect(s.items[1].quote).toBe("Edited quote");
    expect(s.pos).toBe(1);
    expect(s.decided).toHaveLength(1);
  });

  it("drops the current highlight when it no longer has both tags", () => {
    let s = initReview([hl("a"), hl("b"), hl("c")]);
    s = decideCurrent(s, null);
    s = replaceCurrent(s, null);
    expect(s.items.map((i) => i.highlight_id)).toEqual(["a", "c"]);
    expect(s.pos).toBe(1);
    expect(s.items[s.pos].highlight_id).toBe("c");
    expect(s.decided.map((d) => d.index)).toEqual([0]);
  });

  it("finishes the queue when the last card is dropped, and ignores a finished queue", () => {
    let s = initReview([hl("a")]);
    s = replaceCurrent(s, null);
    expect(isReviewDone(s)).toBe(true);
    expect(replaceCurrent(s, hl("z"))).toBe(s);
  });
});

const pair = (a: string, b: string, shared: number, share: number): TagOverlapPair => ({
  tag_a: a,
  tag_b: b,
  count_a: 10,
  count_b: 20,
  shared,
  to_review: shared,
  share_of_smaller: share,
  meaning_similarity: null,
});

describe("sortPairs", () => {
  const pairs = [pair("A", "B", 10, 0.5), pair("C", "D", 40, 0.2), pair("E", "F", 25, 0.9), pair("G", "H", 25, 0.4)];

  it("overlap: highest share of the smaller tag first, then more shared", () => {
    expect(sortPairs(pairs, "overlap").map((p) => p.tag_a)).toEqual(["E", "A", "G", "C"]);
  });

  it("shared: most shared highlights first, then overlap", () => {
    expect(sortPairs(pairs, "shared").map((p) => p.tag_a)).toEqual(["C", "E", "G", "A"]);
  });

  it("breaks full ties by tag names and does not change the input", () => {
    const tied = [pair("Z", "Y", 5, 0.5), pair("A", "B", 5, 0.5)];
    expect(sortPairs(tied, "overlap").map((p) => p.tag_a)).toEqual(["A", "Z"]);
    expect(tied[0].tag_a).toBe("Z");
  });

  it("parses the remembered choice, defaulting to overlap", () => {
    expect(parseStoredPairSort("shared")).toBe("shared");
    expect(parseStoredPairSort("overlap")).toBe("overlap");
    expect(parseStoredPairSort(null)).toBe("overlap");
    expect(parseStoredPairSort("zzz")).toBe("overlap");
  });
});

describe("closeness: median, threshold and the split", () => {
  const close = (a: string, value: number | null, to_review = 5): TagOverlapPair => ({ ...pair(a, a + "2", 10, 0.5), to_review, meaning_similarity: value });

  it("starts at the median of the known closeness values", () => {
    expect(DISTINCT_THRESHOLD).toBe(0.9);
    expect(medianCloseness([close("A", 0.2), close("B", 0.6), close("C", 0.4)])).toBe(0.4);
    expect(medianCloseness([close("A", 0.2), close("B", 0.6), close("C", 0.4), close("D", 0.8)])).toBeCloseTo(0.5);
    expect(medianCloseness([close("A", null), close("B", 0.3), close("C", null)])).toBe(0.3);
    expect(medianCloseness([close("A", null)])).toBeNull();
    expect(medianCloseness([])).toBeNull();
  });

  it("closenessThreshold uses the median or a fixed number", () => {
    const pairs = [close("A", 0.2), close("B", 0.6), close("C", 0.4)];
    expect(closenessThreshold(pairs, "median")).toBe(0.4);
    expect(closenessThreshold(pairs, 0.55)).toBe(0.55);
    expect(closenessThreshold(pairs)).toBe(0.9); // the default is the fixed constant
    expect(closenessThreshold([close("A", null)], "median")).toBeNull();
  });

  it("at or above the threshold, or unknown, is likely redundant; known and below is distinct", () => {
    const pairs = [close("A", 0.7), close("B", 0.4), close("C", null), close("D", 0.39), close("E", 0.4)];
    const { likely, distinct } = splitByCloseness(pairs, 0.4);
    expect(likely.map((p) => p.tag_a)).toEqual(["A", "B", "C", "E"]);
    expect(distinct.map((p) => p.tag_a)).toEqual(["D"]);
  });

  it("with no threshold everything is likely redundant", () => {
    const { likely, distinct } = splitByCloseness([close("A", 0.1), close("B", null)], null);
    expect(likely).toHaveLength(2);
    expect(distinct).toHaveLength(0);
  });

  it("keeps the order it was given, so each group can be sorted by overlap or shared afterwards", () => {
    const pairs = [close("A", 0.9), close("B", 0.1), close("C", 0.8)];
    const { likely } = splitByCloseness(pairs, 0.5);
    expect(sortPairs(likely, "overlap").map((p) => p.tag_a)).toEqual(["A", "C"]);
  });

  it("labels the closeness for a row", () => {
    expect(closenessLabel(0.456)).toBe("closeness 0.46");
    expect(closenessLabel(null)).toBe("closeness unknown");
  });
});

describe("distinct pair calls", () => {
  beforeEach(() => rpc.mockReset());

  it("dismissPair and restorePair call their RPCs with the tag names and read the result", async () => {
    rpc.mockResolvedValue({ data: { success: true }, error: null });
    expect(await dismissPair("Hiring", "Leadership")).toEqual({ success: true, tags: [] });
    expect(rpc).toHaveBeenLastCalledWith("dismiss_tag_overlap_pair", { p_tag_a: "Hiring", p_tag_b: "Leadership" });
    expect(await restorePair("Hiring", "Leadership")).toEqual({ success: true, tags: [] });
    expect(rpc).toHaveBeenLastCalledWith("restore_tag_overlap_pair", { p_tag_a: "Hiring", p_tag_b: "Leadership" });
  });

  it("a refused or failed call is reported, not thrown away", async () => {
    rpc.mockResolvedValueOnce({ data: { success: false, error: "Admin access required" }, error: null });
    expect(await dismissPair("A", "B")).toEqual({ success: false, tags: [], error: "Admin access required" });
    rpc.mockResolvedValueOnce({ data: null, error: { message: "function does not exist" } });
    await expect(dismissPair("A", "B")).rejects.toThrow("function does not exist");
  });

  it("fetchDismissedPairs returns the hidden pairs", async () => {
    rpc.mockResolvedValue({ data: [{ tag_a: "A", tag_b: "B", created_at: "2026-12-31T10:00:00Z" }], error: null });
    expect(await fetchDismissedPairs()).toEqual([{ tag_a: "A", tag_b: "B", created_at: "2026-12-31T10:00:00Z" }]);
    expect(rpc).toHaveBeenLastCalledWith("tag_overlap_distinct_pairs", undefined);
    rpc.mockResolvedValue({ data: null, error: null });
    expect(await fetchDismissedPairs()).toEqual([]);
  });
});
