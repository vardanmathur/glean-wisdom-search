// Database calls for highlight_admin_meta. Row-level security limits every one of them to admins.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { ADMIN_META_TABLE, EMPTY_META, type AdminMeta } from "@/lib/adminMeta";

// The table is not in the generated types until Lovable regenerates them.
const table = () => (supabase as unknown as SupabaseClient).from(ADMIN_META_TABLE);

export async function fetchAdminMeta(highlightId: string): Promise<AdminMeta> {
  const { data, error } = await table().select("location, booked_status").eq("highlight_id", highlightId).maybeSingle();
  if (error) throw error;
  return (data as AdminMeta | null) ?? EMPTY_META;
}

export async function saveAdminMeta(highlightId: string, meta: AdminMeta): Promise<void> {
  const { error } = await table().upsert(
    { highlight_id: highlightId, location: meta.location, booked_status: meta.booked_status, updated_at: new Date().toISOString() },
    { onConflict: "highlight_id" },
  );
  if (error) throw error;
}
