-- v6_109_plan_deck.sql  (المرحلة 1 · «خطة 2027» بلغة العرض)
-- إضافات فقط، آمنة للتكرار، ولا تمسّ بيانات قائمة:
--   1) wb_items.ref_code: رمز ثابت للبطاقة أو المشروع (P1، D3…)، فريد بين الأعمال غير المحذوفة.
--   2) wb_annual_targets: حالة الاعتماد (معتمد · مقترح · يُحدَّد)، ومستهدف بلا رقم حين «يُحدَّد»،
--      وترتيب العرض وملاحظة قصيرة.
--   3) wb_brands: حقول بطاقة العلامة (الرؤية، الجمهور، الوعد، والمالك بمعرّف الفرد لا بنسخ اسمه).
-- السياسات القائمة على الجداول الثلاثة تغطي الأعمدة الجديدة.
BEGIN;

ALTER TABLE public.wb_items ADD COLUMN IF NOT EXISTS ref_code text;
ALTER TABLE public.wb_items DROP CONSTRAINT IF EXISTS wb_items_ref_code_chk;
ALTER TABLE public.wb_items ADD CONSTRAINT wb_items_ref_code_chk
  CHECK (ref_code IS NULL OR ref_code ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,15}$');
CREATE UNIQUE INDEX IF NOT EXISTS uq_wb_items_ref_code ON public.wb_items (upper(ref_code))
  WHERE ref_code IS NOT NULL AND deleted_at IS NULL AND is_active IS NOT FALSE;

ALTER TABLE public.wb_annual_targets ALTER COLUMN goal DROP NOT NULL;
ALTER TABLE public.wb_annual_targets ADD COLUMN IF NOT EXISTS state text;
ALTER TABLE public.wb_annual_targets ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0;
ALTER TABLE public.wb_annual_targets ADD COLUMN IF NOT EXISTS note text;
ALTER TABLE public.wb_annual_targets ADD COLUMN IF NOT EXISTS import_batch text;
ALTER TABLE public.wb_annual_plans   ADD COLUMN IF NOT EXISTS import_batch text;
ALTER TABLE public.wb_annual_targets DROP CONSTRAINT IF EXISTS wb_annual_targets_state_chk;
ALTER TABLE public.wb_annual_targets ADD CONSTRAINT wb_annual_targets_state_chk
  CHECK (state IS NULL OR state IN ('approved', 'proposed', 'tbd'));
-- المستهدف بلا رقم لا يكون إلا «يُحدَّد»
ALTER TABLE public.wb_annual_targets DROP CONSTRAINT IF EXISTS wb_annual_targets_goal_state_chk;
ALTER TABLE public.wb_annual_targets ADD CONSTRAINT wb_annual_targets_goal_state_chk
  CHECK (goal IS NOT NULL OR coalesce(state, '') = 'tbd');
ALTER TABLE public.wb_annual_targets DROP CONSTRAINT IF EXISTS wb_annual_targets_note_chk;
ALTER TABLE public.wb_annual_targets ADD CONSTRAINT wb_annual_targets_note_chk
  CHECK (note IS NULL OR length(note) <= 300);

ALTER TABLE public.wb_brands ADD COLUMN IF NOT EXISTS vision text;
ALTER TABLE public.wb_brands ADD COLUMN IF NOT EXISTS audience text;
ALTER TABLE public.wb_brands ADD COLUMN IF NOT EXISTS promise text;
ALTER TABLE public.wb_brands ADD COLUMN IF NOT EXISTS owner_individual_id text REFERENCES public.wb_individuals(id) ON DELETE SET NULL;
ALTER TABLE public.wb_brands DROP CONSTRAINT IF EXISTS wb_brands_card_chk;
ALTER TABLE public.wb_brands ADD CONSTRAINT wb_brands_card_chk
  CHECK (coalesce(length(vision), 0) <= 600 AND coalesce(length(audience), 0) <= 400
     AND coalesce(length(promise), 0) <= 400);

COMMIT;

-- 4) زرع نموذج المحفظة بدفعة قابلة للتراجع: رمز كتبه الزرع يُمحى بدفعته،
--    والمالك يحذف من الخطط والمستهدفات ما أنشأه الزرع وحده (import_batch).
BEGIN;
ALTER TABLE public.wb_items ADD COLUMN IF NOT EXISTS ref_code_batch text;
GRANT DELETE ON public.wb_annual_targets, public.wb_annual_plans TO authenticated;
DROP POLICY IF EXISTS annual_delete_imported ON public.wb_annual_targets;
CREATE POLICY annual_delete_imported ON public.wb_annual_targets AS RESTRICTIVE FOR DELETE TO authenticated
  USING (import_batch IS NOT NULL);
DROP POLICY IF EXISTS annual_delete_imported ON public.wb_annual_plans;
CREATE POLICY annual_delete_imported ON public.wb_annual_plans AS RESTRICTIVE FOR DELETE TO authenticated
  USING (import_batch IS NOT NULL);
COMMIT;
