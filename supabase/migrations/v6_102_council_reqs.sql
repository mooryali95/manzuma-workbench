-- v6_102: متطلبات المجلس ومهامه (U4)
-- قوالب متطلبات مبنية للكيان: org_id (فارغ = لكل الكيانات) × council_kind (فارغ = لكل الأنواع)؛ الأخص يغلب.
-- لكل مجلس قائمة متطلبات (من القوالب أو مخصصة) بحالة: لم يبدأ ← جارٍ ← منجز، أو «لا ينطبق».
-- المتطلب يُسند بمهمة (task_id) فيتبع اكتمالها؛ ومتطلب «المقاعد» (auto_kind='seats') محسوب من مقاعد المجلس.
-- الصلاحية: القوالب يقرؤها كل من يقرأ ويكتبها المالك؛ متطلبات المجلس كمقاعده.
-- آمن للتكرار.
BEGIN;

CREATE TABLE IF NOT EXISTS public.wb_req_templates (
  id           text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  org_id       text REFERENCES public.wb_orgs(id) ON DELETE CASCADE,
  council_kind text REFERENCES public.wb_council_kinds(id) ON DELETE CASCADE,
  title        text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  auto_kind    text CHECK (auto_kind IS NULL OR auto_kind IN ('seats')),
  sort_order   int NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now(),
  deleted_at   timestamptz
);
CREATE INDEX IF NOT EXISTS wb_req_templates_scope ON public.wb_req_templates (org_id, council_kind) WHERE deleted_at IS NULL;

ALTER TABLE public.wb_req_templates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wb_req_templates FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wb_req_templates TO authenticated;

DROP POLICY IF EXISTS wb_req_templates_read ON public.wb_req_templates;
DROP POLICY IF EXISTS wb_req_templates_ins  ON public.wb_req_templates;
DROP POLICY IF EXISTS wb_req_templates_upd  ON public.wb_req_templates;
DROP POLICY IF EXISTS wb_req_templates_del  ON public.wb_req_templates;
CREATE POLICY wb_req_templates_read ON public.wb_req_templates FOR SELECT TO authenticated
  USING ((select public.wb_can_read()));
CREATE POLICY wb_req_templates_ins ON public.wb_req_templates FOR INSERT TO authenticated
  WITH CHECK ((select coalesce(public.wb_is_admin(), false)));
CREATE POLICY wb_req_templates_upd ON public.wb_req_templates FOR UPDATE TO authenticated
  USING ((select coalesce(public.wb_is_admin(), false))) WITH CHECK ((select coalesce(public.wb_is_admin(), false)));
CREATE POLICY wb_req_templates_del ON public.wb_req_templates FOR DELETE TO authenticated
  USING ((select coalesce(public.wb_is_admin(), false)));

CREATE TABLE IF NOT EXISTS public.wb_council_reqs (
  id                  text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  council_id          text NOT NULL REFERENCES public.wb_councils(id) ON DELETE CASCADE,
  template_id         text REFERENCES public.wb_req_templates(id) ON DELETE SET NULL,
  title               text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  status              text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'doing', 'done', 'na')),
  due_on              date,
  owner_individual_id text REFERENCES public.wb_individuals(id) ON DELETE SET NULL,
  task_id             text,
  note                text CHECK (note IS NULL OR length(note) <= 500),
  sort_order          int NOT NULL DEFAULT 0,
  auto_kind           text CHECK (auto_kind IS NULL OR auto_kind IN ('seats')),
  created_by          uuid DEFAULT auth.uid(),
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  deleted_at          timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS wb_council_reqs_tpl_uniq ON public.wb_council_reqs (council_id, template_id)
  WHERE deleted_at IS NULL AND template_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS wb_council_reqs_council ON public.wb_council_reqs (council_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS wb_council_reqs_task ON public.wb_council_reqs (task_id) WHERE deleted_at IS NULL AND task_id IS NOT NULL;

ALTER TABLE public.wb_council_reqs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wb_council_reqs FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wb_council_reqs TO authenticated;

DROP POLICY IF EXISTS wb_council_reqs_read ON public.wb_council_reqs;
DROP POLICY IF EXISTS wb_council_reqs_ins  ON public.wb_council_reqs;
DROP POLICY IF EXISTS wb_council_reqs_upd  ON public.wb_council_reqs;
DROP POLICY IF EXISTS wb_council_reqs_del  ON public.wb_council_reqs;
CREATE POLICY wb_council_reqs_read ON public.wb_council_reqs FOR SELECT TO authenticated
  USING ((select public.wb_can_see_council(council_id)));
CREATE POLICY wb_council_reqs_ins ON public.wb_council_reqs FOR INSERT TO authenticated
  WITH CHECK ((select public.wb_can_write()) AND (select public.wb_council_can_write(council_id)));
CREATE POLICY wb_council_reqs_upd ON public.wb_council_reqs FOR UPDATE TO authenticated
  USING ((select public.wb_can_write()) AND (select public.wb_council_can_write(council_id)))
  WITH CHECK ((select public.wb_can_write()) AND (select public.wb_council_can_write(council_id)));
CREATE POLICY wb_council_reqs_del ON public.wb_council_reqs FOR DELETE TO authenticated
  USING ((select public.wb_can_write()) AND (select public.wb_council_can_write(council_id)));

-- القوالب الافتراضية (لكل الكيانات والأنواع) — مرآتها DEFAULT_REQ_TEMPLATES في js/reqs-model.js
INSERT INTO public.wb_req_templates (id, org_id, council_kind, title, auto_kind, sort_order) VALUES
  ('rqt_seats',   NULL, NULL, 'اكتمال المقاعد',              'seats', 10),
  ('rqt_charter', NULL, NULL, 'الميثاق أو اللائحة',           NULL,    20),
  ('rqt_first',   NULL, NULL, 'الاجتماع الأول',               NULL,    30),
  ('rqt_plan',    NULL, NULL, 'اعتماد الخطة',                 NULL,    40),
  ('rqt_sec',     NULL, NULL, 'تعيين أمين السر',              NULL,    50),
  ('rqt_fin',     NULL, NULL, 'اعتماد الصلاحيات المالية',     NULL,    60),
  ('rqt_report',  NULL, NULL, 'التقرير الدوري الأول',         NULL,    70)
ON CONFLICT (id) DO NOTHING;

COMMIT;
