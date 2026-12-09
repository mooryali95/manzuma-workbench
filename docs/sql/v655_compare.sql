-- ════════════════════════════════════════════════════════════════════════════
-- S5 · جاهزية التشغيل (م8): مقارنة نسخ ما قبل التسطيح wb_snapshot_*_v655 بالجداول الحية.
-- للمنظومة (urdgaplsjirwqovpncbn) — ليس لـ«رؤية». قراءة فقط: لا يكتب ولا يحذف شيئاً.
--
-- شغّله في SQL Editor. الجزء (1) يتحقق من وجود الجداول الثلاثة؛ إن ظهر false فتوقّف: لا شيء لتحذفه.
-- الجزء (2) الحكم لكل جدول، والجزء (3) تفاصيل الصفوف التي تحتاج مراجعة (أقصى 200).
--
-- معنى الأعمدة:
--   snap_rows / live_rows       عدد الصفوف في النسخة / في الجدول الحي الآن
--   missing_now                 صفوف في النسخة لا وجود لها الآن (حُذفت نهائياً بعد التسطيح)
--   soft_deleted_now            صفوف موجودة لكن deleted_at مضبوط (في سلة المحذوفات)
--   name_changed / parent_changed   تطوّر طبيعي بعد التسطيح، للعلم فقط
--   verdict                     «آمن للحذف» إن لم يُفقد أي صف من النسخة، وإلا «راجعه»
-- ════════════════════════════════════════════════════════════════════════════

-- (1) الوجود
SELECT to_regclass('public.wb_snapshot_items_v655')    IS NOT NULL AS items_snap_exists,
       to_regclass('public.wb_snapshot_concepts_v655') IS NOT NULL AS concepts_snap_exists,
       to_regclass('public.wb_snapshot_tasks_v655')    IS NOT NULL AS tasks_snap_exists;

-- (2) الحكم لكل جدول
WITH pairs AS (
  SELECT 'wb_items' AS tbl, to_jsonb(s) AS sj, to_jsonb(l) AS lj
    FROM public.wb_snapshot_items_v655 s LEFT JOIN public.wb_items l ON l.id = s.id
  UNION ALL
  SELECT 'wb_concepts', to_jsonb(s), to_jsonb(l)
    FROM public.wb_snapshot_concepts_v655 s LEFT JOIN public.wb_concepts l ON l.id = s.id
  UNION ALL
  SELECT 'wb_tasks', to_jsonb(s), to_jsonb(l)
    FROM public.wb_snapshot_tasks_v655 s LEFT JOIN public.wb_tasks l ON l.id = s.id
), cmp AS (
  SELECT tbl,
         lj IS NULL AS missing,
         lj IS NOT NULL AND (lj->>'deleted_at') IS NOT NULL AS soft_deleted,
         lj IS NOT NULL AND coalesce(sj->>'name_ar', sj->>'title', sj->>'name') IS DISTINCT FROM coalesce(lj->>'name_ar', lj->>'title', lj->>'name') AS name_changed,
         lj IS NOT NULL AND (sj->>'parent_id' IS DISTINCT FROM lj->>'parent_id'
                          OR sj->>'portfolio_id' IS DISTINCT FROM lj->>'portfolio_id'
                          OR sj->>'portfolio_override_id' IS DISTINCT FROM lj->>'portfolio_override_id'
                          OR sj->>'item_id' IS DISTINCT FROM lj->>'item_id') AS parent_changed
    FROM pairs
)
SELECT t.tbl,
       count(c.tbl)                                AS snap_rows,
       CASE t.tbl WHEN 'wb_items' THEN (SELECT count(*) FROM public.wb_items)
                  WHEN 'wb_concepts' THEN (SELECT count(*) FROM public.wb_concepts)
                  ELSE (SELECT count(*) FROM public.wb_tasks) END AS live_rows,
       count(*) FILTER (WHERE c.missing)          AS missing_now,
       count(*) FILTER (WHERE c.soft_deleted)     AS soft_deleted_now,
       count(*) FILTER (WHERE c.name_changed)     AS name_changed,
       count(*) FILTER (WHERE c.parent_changed)   AS parent_changed,
       CASE WHEN count(*) FILTER (WHERE c.missing) = 0 THEN 'آمن للحذف' ELSE 'راجعه' END AS verdict
  FROM (VALUES ('wb_concepts'), ('wb_items'), ('wb_tasks')) AS t(tbl)
  LEFT JOIN cmp c ON c.tbl = t.tbl
 GROUP BY t.tbl
 ORDER BY t.tbl;

-- (3) التفاصيل: الصفوف المفقودة أولاً ثم ما في السلة (أقصى 200)
SELECT tbl, id, name, CASE WHEN missing THEN 'مفقود الآن' ELSE 'في السلة' END AS state, snap_parent
  FROM (
    SELECT 'wb_items' AS tbl, s.id::text AS id, coalesce(to_jsonb(s)->>'name_ar', to_jsonb(s)->>'name') AS name, l.id IS NULL AS missing, (to_jsonb(l)->>'deleted_at') IS NOT NULL AS soft,
           coalesce(to_jsonb(s)->>'parent_id', to_jsonb(s)->>'portfolio_override_id') AS snap_parent
      FROM public.wb_snapshot_items_v655 s LEFT JOIN public.wb_items l ON l.id = s.id
    UNION ALL
    SELECT 'wb_concepts', s.id::text, coalesce(to_jsonb(s)->>'name_ar', to_jsonb(s)->>'name'), l.id IS NULL, (to_jsonb(l)->>'deleted_at') IS NOT NULL, to_jsonb(s)->>'portfolio_id'
      FROM public.wb_snapshot_concepts_v655 s LEFT JOIN public.wb_concepts l ON l.id = s.id
    UNION ALL
    SELECT 'wb_tasks', s.id::text, coalesce(to_jsonb(s)->>'title', to_jsonb(s)->>'name_ar'), l.id IS NULL, (to_jsonb(l)->>'deleted_at') IS NOT NULL, to_jsonb(s)->>'item_id'
      FROM public.wb_snapshot_tasks_v655 s LEFT JOIN public.wb_tasks l ON l.id = s.id
  ) x
 WHERE missing OR soft
 ORDER BY missing DESC, tbl, name
 LIMIT 200;
