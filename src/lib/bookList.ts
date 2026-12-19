// The public book list only shows books that have at least one highlight the viewer can see.
// highlightCount comes from an embedded count, which the database already limits to the
// highlights this viewer is allowed to read (public ones when logged out), so a count of 0
// means nothing to show.
export function onlyBooksWithVisibleHighlights<T extends { highlightCount?: number }>(books: T[]): T[] {
  return books.filter((b) => (b.highlightCount ?? 0) > 0);
}
