// Admin-only Location and Booked status, kept in their own table (highlight_admin_meta) because row-level security
// works per row: columns on a public highlight would be readable by anyone through the API.
// This file is pure; the database calls are in adminMetaStore.ts.

export type BookedStatus = "Booked" | "Concept covered";
export const ADMIN_META_TABLE = "highlight_admin_meta";

export interface AdminMeta {
  location: string | null;
  booked_status: BookedStatus | null;
}
export const EMPTY_META: AdminMeta = { location: null, booked_status: null };

const strength = (s: BookedStatus | null): number => (s === "Booked" ? 2 : s === "Concept covered" ? 1 : 0);

// Find Duplicates: the kept copy takes the stronger status (Booked > Concept covered > none) and keeps its own
// location, or gets the deleted copy's if it had none.
export function mergeAdminMeta(kept: AdminMeta, removed: AdminMeta): AdminMeta & { changed: boolean } {
  const booked_status = strength(removed.booked_status) > strength(kept.booked_status) ? removed.booked_status : kept.booked_status;
  const location = kept.location?.trim() ? kept.location : removed.location?.trim() ? removed.location : null;
  const changed = booked_status !== kept.booked_status || (location ?? "") !== (kept.location?.trim() ? kept.location : "");
  return { location, booked_status, changed };
}

export interface AdminMetaRecord extends AdminMeta {
  highlight_id: string;
}

export const toMetaMap = (records: AdminMetaRecord[]): Map<string, AdminMeta> =>
  new Map(records.map((r) => [r.highlight_id, { location: r.location, booked_status: r.booked_status }]));

// Adds each row's admin fields by highlight id; rows with nothing stored get none set. Order is kept.
export function withAdminMeta<T extends { id: string }>(
  rows: T[],
  meta: Map<string, AdminMeta> | undefined,
): (T & { admin: AdminMeta })[] {
  return rows.map((r) => ({ ...r, admin: meta?.get(r.id) ?? EMPTY_META }));
}

export type BookedFilter = "all" | "booked" | "concept" | "none";

export const BOOKED_FILTER_OPTIONS: { value: BookedFilter; label: string }[] = [
  { value: "all", label: "All (booked status)" },
  { value: "booked", label: "Booked" },
  { value: "concept", label: "Concept covered" },
  { value: "none", label: "Not booked" },
];

// Extra embedded column the highlights query needs for the filter. "All" adds nothing, so the page does not depend
// on the new table until the filter is used.
export function bookedSelect(filter: BookedFilter): string {
  if (filter === "all") return "";
  return filter === "none" ? `, booked:${ADMIN_META_TABLE}(booked_status)` : `, booked:${ADMIN_META_TABLE}!inner(booked_status)`;
}

interface FilterableQuery<Q> {
  eq(column: string, value: string): Q;
  is(column: string, value: null): Q;
  not(column: string, operator: string, value: null): Q;
}

// "Not booked" = no row with a status: that covers highlights with no row at all AND rows holding only a location.
// It is an anti-join: embed only rows that have a status, then keep the highlights where that embed is empty.
export function applyBookedFilter<Q extends FilterableQuery<Q>>(query: Q, filter: BookedFilter): Q {
  if (filter === "booked") return query.eq("booked.booked_status", "Booked");
  if (filter === "concept") return query.eq("booked.booked_status", "Concept covered");
  if (filter === "none") return query.not("booked.booked_status", "is", null).is("booked", null);
  return query;
}
