// Database calls for highlight_admin_meta. Row-level security limits every one of them to admins.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { ADMIN_META_TABLE, EMPTY_META, toMetaMap, type AdminMeta, type AdminMetaRecord } from "@/lib/adminMeta";

// The table is not in the generated types until Lovable regenerates them.
const table = () => (supabase as unknown as SupabaseClient).from(ADMIN_META_TABLE);

export async function fetchAdminMeta(highlightId: string): Promise<AdminMeta> {
  const { data, error } = await table().select("location, booked_status").eq("highlight_id", highlightId).maybeSingle();
  if (error) throw error;
  return (data as AdminMeta | null) ?? EMPTY_META;
}

const COLUMNS = "highlight_id, location, booked_status";
// Ids go into the request URL, so they are sent a hundred at a time.
const ID_BATCH = 100;
const PAGE = 1000;

export async function fetchAdminMetaByIds(ids: string[]): Promise<Map<string, AdminMeta>> {
  const records: AdminMetaRecord[] = [];
  for (let i = 0; i < ids.length; i += ID_BATCH) {
    const { data, error } = await table().select(COLUMNS).in("highlight_id", ids.slice(i, i + ID_BATCH));
    if (error) throw error;
    records.push(...((data ?? []) as AdminMetaRecord[]));
  }
  return toMetaMap(records);
}

// Every stored row, for the export: paged past the 1,000-row cap, in a fixed order so no page repeats or skips.
export async function fetchAllAdminMeta(): Promise<Map<string, AdminMeta>> {
  const records: AdminMetaRecord[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await table().select(COLUMNS).order("highlight_id").range(from, from + PAGE - 1);
    if (error) throw error;
    records.push(...((data ?? []) as AdminMetaRecord[]));
    if (!data || data.length < PAGE) break;
  }
  return toMetaMap(records);
}

export async function saveAdminMeta(highlightId: string, meta: AdminMeta): Promise<void> {
  const { error } = await table().upsert(
    { highlight_id: highlightId, location: meta.location, booked_status: meta.booked_status, updated_at: new Date().toISOString() },
    { onConflict: "highlight_id" },
  );
  if (error) throw error;
}
