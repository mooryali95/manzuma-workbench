-- ═══════════════════════════════════════════════════════════════
-- v6.105 · S4 «ترتيب بياناتك»: مصدر الكيان «أنشأه»
-- آمن للتكرار (idempotent): ADD COLUMN IF NOT EXISTS، والقيد والفهرس بشرط عدم الوجود.
-- المتطلبات: v6_71 (wb_orgs).
--  • wb_orgs.created_by_org_id: الكيان الذي أنشأ هذا الكيان (الأهلية ← أنشأه منظومة، ملكة ← أنشأه CMO).
--    اختياري (NULL)، ومرجعه wb_orgs بـON DELETE SET NULL، ولا يشير الكيان إلى نفسه (CHECK).
--    منع الحلقات الأطول (أ ← ب ← أ) في الواجهة (js/data-setup-model.js creatorError).
--  • المحفظة: إن وُجد عمود wb_portfolios.org_id يُملأ من مجلسها حيث هو فارغ؛ وإلا فلا شيء
--    (كيان المحفظة يُشتق من مجلسها، ولا عمود org_id في wb_portfolios حتى v6.104).
--  • لا حذف لأي بيانات. نقل المجالس وإصلاح الأنواع وشكل الأعمال كتابات عادية من الواجهة بـ«تراجع».
-- التراجع: ALTER TABLE public.wb_orgs DROP COLUMN IF EXISTS created_by_org_id;
-- ═══════════════════════════════════════════════════════════════
BEGIN;

ALTER TABLE public.wb_orgs ADD COLUMN IF NOT EXISTS created_by_org_id text
  REFERENCES public.wb_orgs(id) ON DELETE SET NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conname = 'wb_orgs_created_by_not_self' AND conrelid = 'public.wb_orgs'::regclass) THEN
    ALTER TABLE public.wb_orgs ADD CONSTRAINT wb_orgs_created_by_not_self
      CHECK (created_by_org_id IS NULL OR created_by_org_id <> id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_wb_orgs_created_by ON public.wb_orgs(created_by_org_id) WHERE created_by_org_id IS NOT NULL;

COMMENT ON COLUMN public.wb_orgs.created_by_org_id IS 'S4: الكيان الذي أنشأ هذا الكيان (أنشأه). اختياري؛ لا يشير إلى نفسه.';

-- كيان المحفظة من مجلسها، فقط إن كان للمحفظة عمود org_id
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_schema = 'public' AND table_name = 'wb_portfolios' AND column_name = 'org_id') THEN
    EXECUTE 'UPDATE public.wb_portfolios p SET org_id = c.org_id
               FROM public.wb_councils c
              WHERE c.id = p.council_id AND p.org_id IS NULL AND c.org_id IS NOT NULL';
  END IF;
END $$;

COMMIT;
