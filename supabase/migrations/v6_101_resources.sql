-- v6_101: «الموارد» (U2): الجهة كمورد بانتمائها وأدوارها، والفرد يمثل جهة، وسجل تحولات الانتماء.
-- يُشغَّل مرة في محرر SQL للمنظومة. متكرر بأمان (IF NOT EXISTS / DROP IF EXISTS).
BEGIN;

ALTER TABLE public.wb_entities    ADD COLUMN IF NOT EXISTS affiliation    text;
ALTER TABLE public.wb_entities    ADD COLUMN IF NOT EXISTS affiliation_at timestamptz;
ALTER TABLE public.wb_entities    ADD COLUMN IF NOT EXISTS roles          text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.wb_entities    DROP CONSTRAINT IF EXISTS wb_entities_affiliation_chk;
ALTER TABLE public.wb_entities    ADD CONSTRAINT wb_entities_affiliation_chk CHECK (affiliation IS NULL OR affiliation IN ('internal', 'external'));
ALTER TABLE public.wb_entities    DROP CONSTRAINT IF EXISTS wb_entities_roles_chk;
ALTER TABLE public.wb_entities    ADD CONSTRAINT wb_entities_roles_chk CHECK (roles <@ ARRAY['donor', 'partner', 'provider', 'client', 'government']::text[]);

ALTER TABLE public.wb_individuals ADD COLUMN IF NOT EXISTS entity_id text;

CREATE TABLE IF NOT EXISTS public.wb_affiliation_log (
  id           text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  subject_kind text NOT NULL CHECK (subject_kind IN ('individual', 'entity')),
  subject_id   text NOT NULL,
  from_aff     text CHECK (from_aff IS NULL OR from_aff IN ('internal', 'external')),
  to_aff       text NOT NULL CHECK (to_aff IN ('internal', 'external')),
  reason       text CHECK (reason IS NULL OR length(reason) <= 300),
  created_by   uuid DEFAULT auth.uid(),
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS wb_affiliation_log_subject ON public.wb_affiliation_log (subject_kind, subject_id, created_at DESC);

ALTER TABLE public.wb_affiliation_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wb_affiliation_log FROM anon;
GRANT SELECT, INSERT, DELETE ON public.wb_affiliation_log TO authenticated;
DROP POLICY IF EXISTS wb_affiliation_log_read ON public.wb_affiliation_log;
DROP POLICY IF EXISTS wb_affiliation_log_ins  ON public.wb_affiliation_log;
DROP POLICY IF EXISTS wb_affiliation_log_del  ON public.wb_affiliation_log;
CREATE POLICY wb_affiliation_log_read ON public.wb_affiliation_log FOR SELECT TO authenticated USING ((select public.wb_can_read()));
CREATE POLICY wb_affiliation_log_ins  ON public.wb_affiliation_log FOR INSERT TO authenticated WITH CHECK ((select public.wb_can_write()) AND created_by = (select auth.uid()));
CREATE POLICY wb_affiliation_log_del  ON public.wb_affiliation_log FOR DELETE TO authenticated USING ((select public.wb_can_write()) AND created_by = (select auth.uid()));   /* التراجع يحذف سطر السجل */

COMMIT;
