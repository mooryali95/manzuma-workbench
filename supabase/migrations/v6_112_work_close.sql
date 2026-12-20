-- ═══════════════════════════════════════════════════════════════
-- v6.112 · C1 «إغلاق المشروع»
-- آمن للتكرار (idempotent): ADD COLUMN IF NOT EXISTS، والقيد بشرط عدم الوجود.
-- المتطلبات: wb_items بسياساتها القائمة.
--  • wb_items.closed_at: لحظة إغلاق العمل (مبادرة أو مشروع) في اللوحة؛ null = مفتوح.
--  • wb_items.closed_by: من أغلقه (بريد أو اسم العرض).
--  • wb_items.close_note: ملاحظة الإغلاق الاختيارية.
--  • wb_items.close_sync: حال المخطِّط لحظة الإغلاق:
--      synced           أُكملت مهامه المفتوحة في المخطِّط بموافقة صريحة (plan-edit، percent=100).
--      pending_planner  أُغلق هنا وما زالت مهام مفتوحة في المخطِّط (فرق ظاهر حتى تُغلق هناك).
--      local            لا خطة مربوطة.
--    الواجهة تشتق «متزامن» حين تصير مهام الخطة المفتوحة صفراً، فلا كتابة لاحقة لازمة.
--  • RLS بلا تغيير: الكتابة على wb_items بسياساتها القائمة.
-- التراجع: ALTER TABLE public.wb_items DROP CONSTRAINT IF EXISTS wb_items_close_sync_chk,
--          DROP COLUMN IF EXISTS closed_at, DROP COLUMN IF EXISTS closed_by,
--          DROP COLUMN IF EXISTS close_note, DROP COLUMN IF EXISTS close_sync;
-- ═══════════════════════════════════════════════════════════════
BEGIN;

ALTER TABLE public.wb_items ADD COLUMN IF NOT EXISTS closed_at timestamptz;
ALTER TABLE public.wb_items ADD COLUMN IF NOT EXISTS closed_by text;
ALTER TABLE public.wb_items ADD COLUMN IF NOT EXISTS close_note text;
ALTER TABLE public.wb_items ADD COLUMN IF NOT EXISTS close_sync text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conname = 'wb_items_close_sync_chk' AND conrelid = 'public.wb_items'::regclass) THEN
    ALTER TABLE public.wb_items ADD CONSTRAINT wb_items_close_sync_chk
      CHECK (close_sync IS NULL OR close_sync IN ('synced','pending_planner','local'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_wb_items_closed_at ON public.wb_items(closed_at) WHERE closed_at IS NOT NULL;

COMMENT ON COLUMN public.wb_items.closed_at IS 'C1: لحظة إغلاق العمل؛ null = مفتوح.';
COMMENT ON COLUMN public.wb_items.closed_by IS 'C1: من أغلق العمل.';
COMMENT ON COLUMN public.wb_items.close_note IS 'C1: ملاحظة الإغلاق.';
COMMENT ON COLUMN public.wb_items.close_sync IS 'C1: synced | pending_planner | local.';

COMMIT;

-- ─── التحقق (قراءة فقط، جملة واحدة). المتوقع: cols=4 · sync_chk=1 · idx=1 ───
-- SELECT
--   (SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='wb_items' AND column_name IN ('closed_at','closed_by','close_note','close_sync')) AS cols,
--   (SELECT count(*) FROM pg_constraint WHERE conname='wb_items_close_sync_chk') AS sync_chk,
--   (SELECT count(*) FROM pg_indexes WHERE schemaname='public' AND indexname='idx_wb_items_closed_at') AS idx;
