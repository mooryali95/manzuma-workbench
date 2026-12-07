-- ═══════════════════════════════════════════════════════════════
-- v6_94 — S2 (docs/ROADMAP_2027.md، E2): استيراد خطة 2027
--  أعمدة اختيارية فقط، لا تغيير على ما هو قائم:
--   wb_project_phases.is_milestone  معلم = مرحلة بتاريخ واحد (start_date = end_date)، يرث RLS والطابور ومشغّل البوابة
--   wb_project_phases/wb_items.plan_state    proposed («مقترح للنقاش») | approved؛ NULL = خارج الخطة المستوردة
--   wb_project_phases/wb_items.import_batch  دفعة الاستيراد، للتراجع ولو بعد إعادة التحميل
--   wb_concepts.import_batch  الخط الافتراضي «عام» الذي أنشأه الاستيراد، ليُزال عند التراجع
--   wb_items.plan_lane_batch  الدفعة التي كتبت plan_lane على عمل مطابَق، فلا يمحو التراجع مساراً سابقاً
--   wb_items.plan_lane  مسار «لوحة المجلس»: growth | foundation | councils | enablers
-- التراجع:
--   ALTER TABLE public.wb_project_phases DROP COLUMN IF EXISTS is_milestone, DROP COLUMN IF EXISTS plan_state, DROP COLUMN IF EXISTS import_batch;
--   ALTER TABLE public.wb_items DROP COLUMN IF EXISTS plan_state, DROP COLUMN IF EXISTS import_batch, DROP COLUMN IF EXISTS plan_lane, DROP COLUMN IF EXISTS plan_lane_batch;
--   ALTER TABLE public.wb_concepts DROP COLUMN IF EXISTS import_batch;
-- ═══════════════════════════════════════════════════════════════
BEGIN;

ALTER TABLE public.wb_project_phases ADD COLUMN IF NOT EXISTS is_milestone boolean NOT NULL DEFAULT false;
ALTER TABLE public.wb_project_phases ADD COLUMN IF NOT EXISTS plan_state text;
ALTER TABLE public.wb_project_phases ADD COLUMN IF NOT EXISTS import_batch text;
ALTER TABLE public.wb_items ADD COLUMN IF NOT EXISTS plan_state text;
ALTER TABLE public.wb_items ADD COLUMN IF NOT EXISTS import_batch text;
ALTER TABLE public.wb_items ADD COLUMN IF NOT EXISTS plan_lane text;
ALTER TABLE public.wb_items ADD COLUMN IF NOT EXISTS plan_lane_batch text;
ALTER TABLE public.wb_concepts ADD COLUMN IF NOT EXISTS import_batch text;

ALTER TABLE public.wb_project_phases DROP CONSTRAINT IF EXISTS wb_project_phases_milestone_chk;
ALTER TABLE public.wb_project_phases ADD CONSTRAINT wb_project_phases_milestone_chk
  CHECK (NOT is_milestone OR (start_date IS NOT NULL AND start_date = end_date));
ALTER TABLE public.wb_project_phases DROP CONSTRAINT IF EXISTS wb_project_phases_plan_state_chk;
ALTER TABLE public.wb_project_phases ADD CONSTRAINT wb_project_phases_plan_state_chk
  CHECK (plan_state IS NULL OR plan_state IN ('proposed', 'approved'));
ALTER TABLE public.wb_items DROP CONSTRAINT IF EXISTS wb_items_plan_state_chk;
ALTER TABLE public.wb_items ADD CONSTRAINT wb_items_plan_state_chk
  CHECK (plan_state IS NULL OR plan_state IN ('proposed', 'approved'));
ALTER TABLE public.wb_items DROP CONSTRAINT IF EXISTS wb_items_plan_lane_chk;
ALTER TABLE public.wb_items ADD CONSTRAINT wb_items_plan_lane_chk
  CHECK (plan_lane IS NULL OR plan_lane IN ('growth', 'foundation', 'councils', 'enablers'));

CREATE INDEX IF NOT EXISTS idx_wb_phases_import_batch ON public.wb_project_phases(import_batch) WHERE import_batch IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_wb_items_import_batch  ON public.wb_items(import_batch) WHERE import_batch IS NOT NULL;

COMMIT;
