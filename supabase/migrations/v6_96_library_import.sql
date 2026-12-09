-- للمنظومة (urdgaplsjirwqovpncbn) — ليس لـ«رؤية»
-- ═══════════════════════════════════════════════════════════════
-- v6_96 — H0: «مكتبة الأرشيف» والبداية الجديدة
--   wb_items.imported_from     أصل العمل المستورد من الأرشيف ('<الجدول>:<المعرّف>')، ليظهر «📚 مستورد من الأرشيف» برابط أصله
--   wb_concepts.imported_from  كذلك للمفهوم المستورد
--   البداية الجديدة نفسها لا تحتاج ترحيلاً: أرشفة بدفعة archived_batch='fresh-<اليوم>' (v6_64).
--   لا تغيير في الصلاحيات (أعمدة نصية حرة كسائر أعمدة العنصر).
-- التراجع:
--   ALTER TABLE public.wb_items    DROP COLUMN IF EXISTS imported_from;
--   ALTER TABLE public.wb_concepts DROP COLUMN IF EXISTS imported_from;
-- ═══════════════════════════════════════════════════════════════
BEGIN;

ALTER TABLE public.wb_items    ADD COLUMN IF NOT EXISTS imported_from text;
ALTER TABLE public.wb_concepts ADD COLUMN IF NOT EXISTS imported_from text;

CREATE INDEX IF NOT EXISTS wb_items_imported_from_idx    ON public.wb_items(imported_from)    WHERE imported_from IS NOT NULL;
CREATE INDEX IF NOT EXISTS wb_concepts_imported_from_idx ON public.wb_concepts(imported_from) WHERE imported_from IS NOT NULL;

COMMIT;
