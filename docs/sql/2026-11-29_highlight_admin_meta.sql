-- Record only. Run by hand by Vardan in Lovable's SQL editor, BEFORE publishing the app change.
-- NOT a migration; not picked up by supabase/migrations.
-- Admin-only Location and Booked status per highlight. A separate table because row-level security is per row:
-- columns on a public highlight would be readable by anyone through the API.

CREATE TABLE public.highlight_admin_meta (
  highlight_id uuid PRIMARY KEY REFERENCES public.highlights(id) ON DELETE CASCADE,
  location text,
  booked_status text CHECK (booked_status IN ('Booked', 'Concept covered')),  -- NULL = not booked
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.highlight_admin_meta ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.highlight_admin_meta FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.highlight_admin_meta TO authenticated;
GRANT ALL ON public.highlight_admin_meta TO service_role;

CREATE POLICY "Admin only on highlight_admin_meta" ON public.highlight_admin_meta
  FOR ALL TO authenticated
  USING (public.has_role('admin'))
  WITH CHECK (public.has_role('admin'));

-- Make the API see the new table straight away
NOTIFY pgrst, 'reload schema';

-- Check: expect one policy, and no grants to anon
SELECT policyname, cmd, roles FROM pg_policies WHERE tablename = 'highlight_admin_meta';
SELECT grantee, string_agg(privilege_type, ', ') FROM information_schema.role_table_grants
WHERE table_name = 'highlight_admin_meta' GROUP BY grantee;
