// Admin Studio's CSV export, as a pure function.
import type { AdminMeta } from "./adminMeta";

export interface ExportRow {
  id: string;
  quote: string;
  tags: string[] | null;
  my_notes: string | null;
  visibility: string | null;
  source: string | null;
  created_at: string;
  embedding_refreshed_at: string | null;
  user_id: string | null;
  books: { title: string | null; author: string | null } | null;
}

const BASE_HEADERS = [
  "id",
  "quote",
  "book_title",
  "book_author",
  "tags",
  "my_notes",
  "visibility",
  "source",
  "created_at",
  "embedding_refreshed_at",
  "user_id",
];
export const ADMIN_HEADERS = ["Booked status", "Location"];

const escape = (val: unknown) => {
  const s = val === null || val === undefined ? "" : String(val);
  return `"${s.replace(/"/g, '""')}"`;
};

// `meta` is null when the admin fields could not be read: the two columns are then left out altogether, because a
// blank column would read as "nothing is booked".
export function buildHighlightsCsv(rows: ExportRow[], meta: Map<string, AdminMeta> | null): string {
  const headers = meta ? [...BASE_HEADERS, ...ADMIN_HEADERS] : BASE_HEADERS;
  const lines = [headers.map(escape).join(",")];
  for (const h of rows) {
    const cells: unknown[] = [
      h.id,
      h.quote,
      h.books?.title ?? "",
      h.books?.author ?? "",
      (h.tags ?? []).join("|"),
      h.my_notes ?? "",
      h.visibility ?? "",
      h.source ?? "",
      h.created_at,
      h.embedding_refreshed_at ?? "",
      h.user_id ?? "",
    ];
    if (meta) {
      const m = meta.get(h.id);
      cells.push(m?.booked_status ?? "", m?.location ?? "");
    }
    lines.push(cells.map(escape).join(","));
  }
  return lines.join("\n");
}
