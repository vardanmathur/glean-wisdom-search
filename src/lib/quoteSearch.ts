// Search within the highlights already on a page: quote text only, case- and accent-insensitive, and every word of
// the query must appear (any order, matched as typed, so part of a word counts).

// Lower case, accents removed, curly quotes and apostrophes straightened (phone keyboards type either).
export const foldText = (s: string): string =>
  s
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/[\u201c\u201d]/g, '"');

export const queryWords = (query: string): string[] => foldText(query).split(/\s+/).filter(Boolean);

// Keeps the order of `items`, so whatever sort was applied still holds. A blank query keeps everything.
export function filterByQuote<T extends { text: string }>(items: T[], query: string): T[] {
  const words = queryWords(query);
  if (words.length === 0) return items;
  return items.filter((item) => {
    const text = foldText(item.text);
    return words.every((w) => text.includes(w));
  });
}
