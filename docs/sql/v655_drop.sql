-- ════════════════════════════════════════════════════════════════════════════
-- S5 · جاهزية التشغيل (م8): حذف نسخ ما قبل التسطيح wb_snapshot_*_v655. يُشغَّل أخيراً وحده.
-- للمنظومة (urdgaplsjirwqovpncbn) — ليس لـ«رؤية».
--
-- لا تشغّله قبل:
--   1) تشغيل docs/sql/v655_compare.sql وقراءة الحكم: «آمن للحذف» للجداول الثلاثة،
--      أو مراجعة كل صف «مفقود الآن» والتأكد أنه حُذف عن قصد.
--   2) وجود نسخة احتياطية يومية حديثة (Supabase ← Database ← Backups).
--
-- يرفض العمل (ولا يحذف شيئاً) إن غاب أي من الجداول الثلاثة، وكله داخل معاملة واحدة.
-- ════════════════════════════════════════════════════════════════════════════
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.wb_snapshot_items_v655') IS NULL
     OR to_regclass('public.wb_snapshot_concepts_v655') IS NULL
     OR to_regclass('public.wb_snapshot_tasks_v655') IS NULL THEN
    RAISE EXCEPTION 'v655_drop: جدول نسخة مفقود؛ لا شيء حُذف. شغّل v655_compare.sql أولاً.';
  END IF;
END $$;

DROP TABLE public.wb_snapshot_items_v655;
DROP TABLE public.wb_snapshot_concepts_v655;
DROP TABLE public.wb_snapshot_tasks_v655;

COMMIT;

-- التحقق (قراءة فقط): الثلاثة false
SELECT to_regclass('public.wb_snapshot_items_v655')    IS NOT NULL AS items_snap_left,
       to_regclass('public.wb_snapshot_concepts_v655') IS NOT NULL AS concepts_snap_left,
       to_regclass('public.wb_snapshot_tasks_v655')    IS NOT NULL AS tasks_snap_left;
