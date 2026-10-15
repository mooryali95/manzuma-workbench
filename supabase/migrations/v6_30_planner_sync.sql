-- ═══════════════════════════════════════════════════════════════
-- v6.30 · مزامنة المخطِّط
-- آمن للتكرار. يُشغَّل مرة واحدة، **بعد** نشر دالة planner-sync.
-- لا يحتاج أي قيمة تستبدلها يدوياً: معرّف المشروع ثابت أدناه، وسر المؤقت
-- يُولَّد هنا ويُحفظ في Vault، والدالة تقرؤه من القاعدة نفسها.
--
-- المخطِّط على قاعدة أخرى (eormhcupwgwpllhrfxxg). الدالة تقرأ خططه بمفتاح
-- PLANNER_SERVICE_KEY وتكتب نسخة هنا في wb_plans. لا كتابة في المخطِّط.
-- ═══════════════════════════════════════════════════════════════

-- ─── 1) نسخة الخطط ───
CREATE TABLE IF NOT EXISTS public.wb_plans (
  id              text PRIMARY KEY,               -- معرّف الخطة في المخطِّط
  name            text NOT NULL DEFAULT '',
  data            jsonb NOT NULL,                 -- الخطة بعد التطبيع (plan-normalize.js)
  task_count      integer NOT NULL DEFAULT 0,
  overall_pct     numeric NOT NULL DEFAULT 0,
  health          text,
  dates_source    text,                           -- stored | summary | computed | none
  planner_updated text,                           -- ختم آخر تعديل في المخطِّط
  synced_at       timestamptz NOT NULL DEFAULT now(),
  is_deleted      boolean NOT NULL DEFAULT false  -- حُذفت من المخطِّط (تبقى للربط القائم)
);
CREATE INDEX IF NOT EXISTS idx_wb_plans_name ON public.wb_plans(name) WHERE NOT is_deleted;

-- ─── 2) حال آخر مزامنة (صف واحد) ───
CREATE TABLE IF NOT EXISTS public.wb_plan_sync (
  id           smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  last_run     timestamptz,
  last_ok      timestamptz,
  ok           boolean,
  plans_count  integer NOT NULL DEFAULT 0,
  changed      integer NOT NULL DEFAULT 0,
  detail       text CHECK (detail IS NULL OR length(detail) <= 500),
  triggered_by text
);
INSERT INTO public.wb_plan_sync (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- ─── 3) القراءة لكل الأعضاء، والكتابة للدالة وحدها (service role) ───
ALTER TABLE public.wb_plans     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wb_plan_sync ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS wb_plans_read     ON public.wb_plans;
DROP POLICY IF EXISTS wb_plan_sync_read ON public.wb_plan_sync;
CREATE POLICY wb_plans_read     ON public.wb_plans     FOR SELECT TO authenticated USING ((select public.wb_can_read()));
CREATE POLICY wb_plan_sync_read ON public.wb_plan_sync FOR SELECT TO authenticated USING ((select public.wb_can_read()));
REVOKE ALL ON public.wb_plans, public.wb_plan_sync FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.wb_plans, public.wb_plan_sync FROM authenticated;
GRANT SELECT ON public.wb_plans, public.wb_plan_sync TO authenticated;

-- ─── 4) قائمة الخطط للربط (يحل محل نسخة v5.9 التي قرأت planner_projects محلياً) ───
DROP FUNCTION IF EXISTS public.wb_list_plans();
CREATE FUNCTION public.wb_list_plans()
RETURNS TABLE (id text, name text, task_count integer, overall_pct numeric, health text, synced_at timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT p.id, p.name, p.task_count, p.overall_pct, p.health, p.synced_at
  FROM public.wb_plans p WHERE NOT p.is_deleted ORDER BY p.name;
$$;
REVOKE EXECUTE ON FUNCTION public.wb_list_plans() FROM anon, public;
GRANT  EXECUTE ON FUNCTION public.wb_list_plans() TO authenticated;

-- ─── 5) سر المؤقت: يُولَّد مرة ويُحفظ في Vault، والدالة تقارنه عبر هذه الدالة ───
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'planner_sync_secret') THEN
    PERFORM vault.create_secret(md5(random()::text || clock_timestamp()::text) || md5(random()::text || txid_current()::text), 'planner_sync_secret');
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.wb_planner_sync_secret()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'planner_sync_secret';
$$;
REVOKE EXECUTE ON FUNCTION public.wb_planner_sync_secret() FROM anon, authenticated, public;
GRANT  EXECUTE ON FUNCTION public.wb_planner_sync_secret() TO service_role;

-- ─── 6) المؤقت: كل 15 دقيقة ───
SELECT cron.unschedule('wb-planner-sync') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'wb-planner-sync');
SELECT cron.schedule('wb-planner-sync', '*/15 * * * *', $job$
  SELECT net.http_post(
    url     := 'https://urdgaplsjirwqovpncbn.supabase.co/functions/v1/planner-sync',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'planner_sync_secret')),
    body    := '{"mode":"cron"}'::jsonb,
    timeout_milliseconds := 60000);
$job$);

-- للتحقق بعد دقائق:
--   SELECT * FROM public.wb_plan_sync;
--   SELECT id, name, task_count, overall_pct, dates_source FROM public.wb_plans ORDER BY synced_at DESC LIMIT 10;
