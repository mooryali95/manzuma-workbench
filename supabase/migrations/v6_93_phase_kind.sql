-- ═══════════════════════════════════════════════════════════════
-- v6_93 — S1 (docs/ROADMAP_2027.md، E1): نوع المرحلة
--  عمود اختياري kind على wb_project_phases بالقيم الست في «الجدول الزمني 2027»:
--  design تصميم · build بناء · operate تشغيل · continuous مستمر · cmo · emo.
--  NULL = «تلقائي» (يُستنتج في العميل من اسم المرحلة، js/phase-kind.js). لا تعبئة بأثر رجعي.
-- التراجع:
--   ALTER TABLE public.wb_project_phases DROP COLUMN IF EXISTS kind;
-- ═══════════════════════════════════════════════════════════════
BEGIN;

ALTER TABLE public.wb_project_phases ADD COLUMN IF NOT EXISTS kind text;
ALTER TABLE public.wb_project_phases DROP CONSTRAINT IF EXISTS wb_project_phases_kind_chk;
ALTER TABLE public.wb_project_phases ADD CONSTRAINT wb_project_phases_kind_chk
  CHECK (kind IS NULL OR kind IN ('design', 'build', 'operate', 'continuous', 'cmo', 'emo'));
COMMENT ON COLUMN public.wb_project_phases.kind IS 'نوع المرحلة (v6_93): design|build|operate|continuous|cmo|emo، وNULL = تلقائي من الاسم';

COMMIT;
