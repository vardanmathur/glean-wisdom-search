-- READ-ONLY preview. Run after 2026-12-31_tag_overlap_distinct.sql. Changes nothing.
-- Shows the top 20 pairs the review list would rank first, with the new closeness (centroids excluding the shared
-- highlights; null = a side has fewer than 3 non-shared highlights with a fingerprint) and where each lands against
-- the median closeness, which is the UI's starting threshold.
-- Written without has_role() so it also works in the SQL editor, where there is no signed-in admin.
WITH ht AS (
  SELECT highlights.id AS hid, t.tag
  FROM public.highlights CROSS JOIN LATERAL unnest(highlights.tags) AS t(tag)
),
sizes AS (SELECT ht.tag, count(*) AS n FROM ht GROUP BY ht.tag),
pairs AS (
  SELECT a.tag AS t1, b.tag AS t2
  FROM ht a JOIN ht b ON a.hid = b.hid AND a.tag < b.tag
),
agg AS (
  SELECT t1, t2, count(*) AS shared
  FROM pairs GROUP BY t1, t2
  HAVING count(*) >= 5
),
scored AS (
  SELECT agg.t1, agg.t2, agg.shared,
         round(agg.shared::numeric / least(sa.n, sb.n), 2) AS pct,
         CASE WHEN ca.n >= 3 AND cb.n >= 3 THEN round((1 - (ca.c <=> cb.c))::numeric, 3) END AS closeness
  FROM agg
  JOIN sizes sa ON sa.tag = agg.t1
  JOIN sizes sb ON sb.tag = agg.t2
  LEFT JOIN LATERAL (
    SELECT avg(h.embedding) AS c, count(*) AS n
    FROM public.highlights h
    WHERE h.embedding IS NOT NULL AND h.tags @> ARRAY[agg.t1] AND NOT (h.tags @> ARRAY[agg.t2])
  ) ca ON true
  LEFT JOIN LATERAL (
    SELECT avg(h.embedding) AS c, count(*) AS n
    FROM public.highlights h
    WHERE h.embedding IS NOT NULL AND h.tags @> ARRAY[agg.t2] AND NOT (h.tags @> ARRAY[agg.t1])
  ) cb ON true
  WHERE NOT EXISTS (SELECT 1 FROM public.tag_overlap_distinct x WHERE x.tag_a = agg.t1 AND x.tag_b = agg.t2)
),
med AS (
  SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY closeness) AS median_closeness,
         count(*) AS pairs_total,
         count(*) FILTER (WHERE closeness IS NULL) AS pairs_unknown
  FROM scored
)
SELECT scored.t1 AS tag_a, scored.t2 AS tag_b, scored.shared,
       round(scored.pct * 100) AS pct_overlap,
       scored.closeness,
       CASE WHEN scored.closeness IS NULL THEN 'unknown: shown as likely redundant'
            WHEN scored.closeness >= med.median_closeness THEN 'likely redundant'
            ELSE 'probably distinct' END AS bucket,
       round(med.median_closeness::numeric, 3) AS median_closeness,
       med.pairs_total, med.pairs_unknown
FROM scored CROSS JOIN med
ORDER BY scored.pct DESC, scored.shared DESC
LIMIT 20;
