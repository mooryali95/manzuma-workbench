-- ═══════════════════════════════════════════════════════════════
-- v6.113 · C3 «الإضافة والتصنيف»: الوسوم الحرة على الأعمال
-- آمن للتكرار (idempotent): ADD COLUMN IF NOT EXISTS، والفهرس IF NOT EXISTS.
-- المتطلبات: wb_items بسياساتها القائمة.
--  • wb_items.tags: وسوم حرة يضيفها أي محرر (مصفوفة نصوص بصيغة العرض؛ المطابقة توحّد
--    الهمزة والألف والتاء المربوطة والياء في الواجهة، js/tags-model.js).
--    منفصلة عن الوسوم البنيوية (الخط والبراند والمحفظة)، ولا تؤثر في الموطن ولا العدّ.
--  • فهرس GIN لاستعلام «الأعمال بوسم» (tags @> ARRAY['…']).
--  • RLS بلا تغيير: الكتابة على wb_items بسياساتها القائمة (إعادة التسمية والدمج للمالك في الواجهة).
-- التراجع: DROP INDEX IF EXISTS public.idx_wb_items_tags;
--          ALTER TABLE public.wb_items DROP COLUMN IF EXISTS tags;
-- ═══════════════════════════════════════════════════════════════
BEGIN;

ALTER TABLE public.wb_items ADD COLUMN IF NOT EXISTS tags text[] NOT NULL DEFAULT '{}';

CREATE INDEX IF NOT EXISTS idx_wb_items_tags ON public.wb_items USING gin (tags);

COMMENT ON COLUMN public.wb_items.tags IS 'C3: وسوم حرة (صيغة العرض)؛ منفصلة عن الوسوم البنيوية.';

COMMIT;

-- ─── التحقق (قراءة فقط، جملة واحدة). المتوقع: col=1 · notnull=1 · idx=1 ───
-- SELECT
--   (SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='wb_items' AND column_name='tags' AND data_type='ARRAY') AS col,
--   (SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='wb_items' AND column_name='tags' AND is_nullable='NO') AS notnull,
--   (SELECT count(*) FROM pg_indexes WHERE schemaname='public' AND indexname='idx_wb_items_tags') AS idx;
