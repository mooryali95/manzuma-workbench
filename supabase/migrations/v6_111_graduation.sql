-- ═══════════════════════════════════════════════════════════════
-- v6.111 · N3 «تخرّج المنتج إلى كيان»
-- آمن للتكرار (idempotent): ADD COLUMN IF NOT EXISTS، والقيود والفهارس بشرط عدم الوجود.
-- المتطلبات: v6_71 (wb_orgs)، v6_105 (wb_orgs.created_by_org_id).
--  • wb_items.graduated_to_org_id: الكيان الذي تخرّج إليه المنتج (يبقى المنتج في كيانه الأم ويحمل الشارة).
--  • wb_orgs.born_from_item_id: المنتج الذي نشأ منه الكيان.
--  • wb_orgs.born_relation: نوع العلاقة بالكيان الأم (born_from نشأ من · subsidiary تابع · powered_by بدعم).
--  • wb_orgs.born_at: لحظة التخرّج (للسطر «🌱 نشأ من … · التاريخين»).
--  • الكيان الأم: يُعاد استعمال wb_orgs.created_by_org_id (v6_105) لا عمود جديد.
--  • المنتجات أعمال في wb_items (entity_type = 'منتج')، لا مفاهيم؛ فلا عمود على wb_concepts.
--  • RLS بلا تغيير: الكتابة على wb_orgs للمالك كما هي، وعلى wb_items بسياساتها القائمة.
-- التراجع: ALTER TABLE public.wb_items DROP COLUMN IF EXISTS graduated_to_org_id;
--          ALTER TABLE public.wb_orgs DROP COLUMN IF EXISTS born_from_item_id, DROP COLUMN IF EXISTS born_relation, DROP COLUMN IF EXISTS born_at;
-- ═══════════════════════════════════════════════════════════════
BEGIN;

ALTER TABLE public.wb_items ADD COLUMN IF NOT EXISTS graduated_to_org_id text
  REFERENCES public.wb_orgs(id) ON DELETE SET NULL;
ALTER TABLE public.wb_orgs ADD COLUMN IF NOT EXISTS born_from_item_id text
  REFERENCES public.wb_items(id) ON DELETE SET NULL;
ALTER TABLE public.wb_orgs ADD COLUMN IF NOT EXISTS born_relation text;
ALTER TABLE public.wb_orgs ADD COLUMN IF NOT EXISTS born_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conname = 'wb_orgs_born_relation_chk' AND conrelid = 'public.wb_orgs'::regclass) THEN
    ALTER TABLE public.wb_orgs ADD CONSTRAINT wb_orgs_born_relation_chk
      CHECK (born_relation IS NULL OR born_relation IN ('born_from','subsidiary','powered_by'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_wb_items_graduated_to ON public.wb_items(graduated_to_org_id) WHERE graduated_to_org_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_wb_orgs_born_from ON public.wb_orgs(born_from_item_id) WHERE born_from_item_id IS NOT NULL;

COMMENT ON COLUMN public.wb_items.graduated_to_org_id IS 'N3: الكيان الذي تخرّج إليه المنتج.';
COMMENT ON COLUMN public.wb_orgs.born_from_item_id IS 'N3: المنتج الذي نشأ منه الكيان.';
COMMENT ON COLUMN public.wb_orgs.born_relation IS 'N3: born_from | subsidiary | powered_by.';
COMMENT ON COLUMN public.wb_orgs.born_at IS 'N3: لحظة التخرّج.';

COMMIT;

-- ─── التحقق (قراءة فقط، جملة واحدة). المتوقع: items_col=1 · orgs_cols=3 · rel_chk=1 · idx=2 ───
-- SELECT
--   (SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='wb_items' AND column_name='graduated_to_org_id') AS items_col,
--   (SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='wb_orgs' AND column_name IN ('born_from_item_id','born_relation','born_at')) AS orgs_cols,
--   (SELECT count(*) FROM pg_constraint WHERE conname='wb_orgs_born_relation_chk') AS rel_chk,
--   (SELECT count(*) FROM pg_indexes WHERE schemaname='public' AND indexname IN ('idx_wb_items_graduated_to','idx_wb_orgs_born_from')) AS idx;
