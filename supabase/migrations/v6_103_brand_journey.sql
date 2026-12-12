-- v6_103: البراند تحت الكيان ورحلته (U5)
-- البراند له كيان أساس (wb_brands.org_id من v6_71) وعلاقات بكيانات أخرى بنوع: تابع · Powered by · شريك · مشروع مشترك.
-- وله موطن حالي (wb_brands.portfolio_id) ورحلة مراحل (wb_brand_stages): أول مرحلة «نشأ» وآخرها «الآن».
-- والمجلس قد يُنشأ لبراند (wb_councils.brand_id).
-- الصلاحية: أنواع العلاقة يقرؤها كل من يقرأ ويكتبها المالك؛ العلاقات لمن يكتب؛ المراحل يضيفها ويحذفها (للتراجع) من أنشأها.
-- آمن للتكرار.
BEGIN;

CREATE TABLE IF NOT EXISTS public.wb_brand_relation_kinds (
  id         text PRIMARY KEY,
  label_ar   text NOT NULL CHECK (length(label_ar) BETWEEN 1 AND 80),
  label_en   text CHECK (label_en IS NULL OR length(label_en) <= 80),
  sort_order int NOT NULL DEFAULT 0
);

ALTER TABLE public.wb_brand_relation_kinds ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wb_brand_relation_kinds FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wb_brand_relation_kinds TO authenticated;

DROP POLICY IF EXISTS wb_brand_relation_kinds_read ON public.wb_brand_relation_kinds;
DROP POLICY IF EXISTS wb_brand_relation_kinds_ins  ON public.wb_brand_relation_kinds;
DROP POLICY IF EXISTS wb_brand_relation_kinds_upd  ON public.wb_brand_relation_kinds;
DROP POLICY IF EXISTS wb_brand_relation_kinds_del  ON public.wb_brand_relation_kinds;
CREATE POLICY wb_brand_relation_kinds_read ON public.wb_brand_relation_kinds FOR SELECT TO authenticated
  USING ((select public.wb_can_read()));
CREATE POLICY wb_brand_relation_kinds_ins ON public.wb_brand_relation_kinds FOR INSERT TO authenticated
  WITH CHECK ((select coalesce(public.wb_is_admin(), false)));
CREATE POLICY wb_brand_relation_kinds_upd ON public.wb_brand_relation_kinds FOR UPDATE TO authenticated
  USING ((select coalesce(public.wb_is_admin(), false))) WITH CHECK ((select coalesce(public.wb_is_admin(), false)));
CREATE POLICY wb_brand_relation_kinds_del ON public.wb_brand_relation_kinds FOR DELETE TO authenticated
  USING ((select coalesce(public.wb_is_admin(), false)));

-- مرآتها DEFAULT_RELATION_KINDS في js/brand-journey-model.js
INSERT INTO public.wb_brand_relation_kinds (id, label_ar, label_en, sort_order) VALUES
  ('subsidiary', 'تابع',        'Subsidiary', 10),
  ('powered_by', 'Powered by',  'Powered by', 20),
  ('partner',    'شريك',        'Partner',    30),
  ('joint',      'مشروع مشترك', 'Joint venture', 40)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.wb_brand_orgs (
  id            text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  brand_id      text NOT NULL REFERENCES public.wb_brands(id) ON DELETE CASCADE,
  org_id        text NOT NULL REFERENCES public.wb_orgs(id) ON DELETE CASCADE,
  relation_kind text REFERENCES public.wb_brand_relation_kinds(id) ON DELETE SET NULL,
  sort_order    int NOT NULL DEFAULT 0,
  deleted_at    timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS wb_brand_orgs_uniq ON public.wb_brand_orgs (brand_id, org_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS wb_brand_orgs_org ON public.wb_brand_orgs (org_id) WHERE deleted_at IS NULL;

ALTER TABLE public.wb_brand_orgs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wb_brand_orgs FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wb_brand_orgs TO authenticated;

DROP POLICY IF EXISTS wb_brand_orgs_read ON public.wb_brand_orgs;
DROP POLICY IF EXISTS wb_brand_orgs_ins  ON public.wb_brand_orgs;
DROP POLICY IF EXISTS wb_brand_orgs_upd  ON public.wb_brand_orgs;
DROP POLICY IF EXISTS wb_brand_orgs_del  ON public.wb_brand_orgs;
CREATE POLICY wb_brand_orgs_read ON public.wb_brand_orgs FOR SELECT TO authenticated
  USING ((select public.wb_can_read()));
CREATE POLICY wb_brand_orgs_ins ON public.wb_brand_orgs FOR INSERT TO authenticated
  WITH CHECK ((select public.wb_can_write()));
CREATE POLICY wb_brand_orgs_upd ON public.wb_brand_orgs FOR UPDATE TO authenticated
  USING ((select public.wb_can_write())) WITH CHECK ((select public.wb_can_write()));
CREATE POLICY wb_brand_orgs_del ON public.wb_brand_orgs FOR DELETE TO authenticated
  USING ((select public.wb_can_write()));

CREATE TABLE IF NOT EXISTS public.wb_brand_stages (
  id           text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  brand_id     text NOT NULL REFERENCES public.wb_brands(id) ON DELETE CASCADE,
  portfolio_id text REFERENCES public.wb_portfolios(id) ON DELETE SET NULL,
  started_on   date NOT NULL DEFAULT current_date,
  reason       text CHECK (reason IS NULL OR length(reason) <= 300),
  created_by   uuid DEFAULT auth.uid(),
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS wb_brand_stages_brand ON public.wb_brand_stages (brand_id, started_on);

ALTER TABLE public.wb_brand_stages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wb_brand_stages FROM anon;
GRANT SELECT, INSERT, DELETE ON public.wb_brand_stages TO authenticated;

DROP POLICY IF EXISTS wb_brand_stages_read ON public.wb_brand_stages;
DROP POLICY IF EXISTS wb_brand_stages_ins  ON public.wb_brand_stages;
DROP POLICY IF EXISTS wb_brand_stages_del  ON public.wb_brand_stages;
CREATE POLICY wb_brand_stages_read ON public.wb_brand_stages FOR SELECT TO authenticated
  USING ((select public.wb_can_read()));
CREATE POLICY wb_brand_stages_ins ON public.wb_brand_stages FOR INSERT TO authenticated
  WITH CHECK ((select public.wb_can_write()) AND created_by = (select auth.uid()));
CREATE POLICY wb_brand_stages_del ON public.wb_brand_stages FOR DELETE TO authenticated
  USING ((select public.wb_can_write()) AND created_by = (select auth.uid()));

-- الموطن الحالي للبراند، والمجلس المنشأ لبراند
ALTER TABLE public.wb_brands ADD COLUMN IF NOT EXISTS portfolio_id text REFERENCES public.wb_portfolios(id) ON DELETE SET NULL;
ALTER TABLE public.wb_councils ADD COLUMN IF NOT EXISTS brand_id text REFERENCES public.wb_brands(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS wb_councils_brand ON public.wb_councils (brand_id) WHERE brand_id IS NOT NULL;

COMMIT;
