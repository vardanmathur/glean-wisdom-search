-- Record only. To be run by hand in the Lovable SQL editor (outside migrations), then the preview query next to this file.
-- This is NOT a migration and is not picked up by supabase/migrations.
-- Builds on docs/sql/2026-10-23_tag_overlap_review.sql (tag_overlap_decisions, tag_overlap_pairs, grants).

-- 1. Pairs you have marked "Distinct": hidden from the overlap review. Tag names in a fixed order (tag_a < tag_b).
--    Hiding a pair never touches any highlight or any per-highlight decision.
CREATE TABLE IF NOT EXISTS public.tag_overlap_distinct (
  tag_a text NOT NULL,
  tag_b text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tag_a, tag_b),
  CONSTRAINT tag_overlap_distinct_order CHECK (tag_a < tag_b)
);
ALTER TABLE public.tag_overlap_distinct ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage distinct tag pairs"
  ON public.tag_overlap_distinct FOR ALL TO authenticated
  USING (public.has_role('admin')) WITH CHECK (public.has_role('admin'));

-- 2. Ranked tag pairs. Same columns and order as before, with two changes:
--    a. meaning_similarity compares each tag's embedding centroid EXCLUDING the highlights the two tags share.
--       Null (= unknown) when either side has fewer than 3 non-shared highlights with a fingerprint.
--    b. Pairs in tag_overlap_distinct are left out.
CREATE OR REPLACE FUNCTION public.tag_overlap_pairs(min_shared integer DEFAULT 5,
                                                    expiry_months integer DEFAULT 12)
RETURNS TABLE (tag_a text, tag_b text, count_a bigint, count_b bigint,
               shared bigint, to_review bigint,
               share_of_smaller numeric, meaning_similarity numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH ht AS (
    SELECT highlights.id AS hid, t.tag
    FROM public.highlights CROSS JOIN LATERAL unnest(highlights.tags) AS t(tag)
  ),
  sizes AS (SELECT ht.tag, count(*) AS n FROM ht GROUP BY ht.tag),
  pairs AS (
    SELECT a.tag AS t1, b.tag AS t2, a.hid
    FROM ht a JOIN ht b ON a.hid = b.hid AND a.tag < b.tag
  ),
  agg AS (
    SELECT pairs.t1, pairs.t2, count(*) AS shared,
           count(*) FILTER (WHERE NOT EXISTS (
             SELECT 1 FROM public.tag_overlap_decisions d
             WHERE d.highlight_id = pairs.hid AND d.tag_a = pairs.t1 AND d.tag_b = pairs.t2
               AND d.decided_at > now() - make_interval(months => expiry_months)
           )) AS to_review
    FROM pairs GROUP BY pairs.t1, pairs.t2
  ),
  kept AS (
    SELECT agg.t1, agg.t2, agg.shared, agg.to_review
    FROM agg
    WHERE agg.shared >= min_shared
      AND NOT EXISTS (SELECT 1 FROM public.tag_overlap_distinct x WHERE x.tag_a = agg.t1 AND x.tag_b = agg.t2)
  )
  SELECT kept.t1, kept.t2, sa.n, sb.n, kept.shared, kept.to_review,
         round(kept.shared::numeric / least(sa.n, sb.n), 2),
         CASE WHEN ca.n >= 3 AND cb.n >= 3
              THEN round((1 - (ca.c <=> cb.c))::numeric, 3) END
  FROM kept
  JOIN sizes sa ON sa.tag = kept.t1
  JOIN sizes sb ON sb.tag = kept.t2
  LEFT JOIN LATERAL (
    SELECT avg(h.embedding) AS c, count(*) AS n
    FROM public.highlights h
    WHERE h.embedding IS NOT NULL AND h.tags @> ARRAY[kept.t1] AND NOT (h.tags @> ARRAY[kept.t2])
  ) ca ON true
  LEFT JOIN LATERAL (
    SELECT avg(h.embedding) AS c, count(*) AS n
    FROM public.highlights h
    WHERE h.embedding IS NOT NULL AND h.tags @> ARRAY[kept.t2] AND NOT (h.tags @> ARRAY[kept.t1])
  ) cb ON true
  WHERE public.has_role('admin')
  ORDER BY 7 DESC, 5 DESC;
$$;

-- 3. Mark a pair as distinct (idempotent) and take it back.
CREATE OR REPLACE FUNCTION public.dismiss_tag_overlap_pair(p_tag_a text, p_tag_b text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_a text := least(trim(p_tag_a), trim(p_tag_b));
  v_b text := greatest(trim(p_tag_a), trim(p_tag_b));
BEGIN
  IF NOT public.has_role('admin') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Admin access required');
  END IF;
  IF v_a = v_b THEN
    RETURN jsonb_build_object('success', false, 'error', 'Tags must be different');
  END IF;
  INSERT INTO public.tag_overlap_distinct (tag_a, tag_b) VALUES (v_a, v_b)
  ON CONFLICT (tag_a, tag_b) DO NOTHING;
  RETURN jsonb_build_object('success', true);
END; $$;

CREATE OR REPLACE FUNCTION public.restore_tag_overlap_pair(p_tag_a text, p_tag_b text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_a text := least(trim(p_tag_a), trim(p_tag_b));
  v_b text := greatest(trim(p_tag_a), trim(p_tag_b));
BEGIN
  IF NOT public.has_role('admin') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Admin access required');
  END IF;
  DELETE FROM public.tag_overlap_distinct d WHERE d.tag_a = v_a AND d.tag_b = v_b;
  RETURN jsonb_build_object('success', true);
END; $$;

-- 4. The hidden pairs, newest first
CREATE OR REPLACE FUNCTION public.tag_overlap_distinct_pairs()
RETURNS TABLE (tag_a text, tag_b text, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT d.tag_a, d.tag_b, d.created_at
  FROM public.tag_overlap_distinct d
  WHERE public.has_role('admin')
  ORDER BY d.created_at DESC;
$$;

-- 5. Grants (tag_overlap_pairs keeps the grants it already has)
REVOKE EXECUTE ON FUNCTION public.dismiss_tag_overlap_pair(text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.restore_tag_overlap_pair(text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.tag_overlap_distinct_pairs() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dismiss_tag_overlap_pair(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.restore_tag_overlap_pair(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.tag_overlap_distinct_pairs() TO authenticated;
