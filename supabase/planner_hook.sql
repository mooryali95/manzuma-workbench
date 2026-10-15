-- ═══════════════════════════════════════════════════════════════
-- v6.43 · التحديث الفوري من المخطِّط
-- يُشغَّل مرة واحدة في SQL Editor لمشروع **المخطِّط** (eormhcupwgwpllhrfxxg)،
-- لا في طاولة العمل. آمن للتكرار، ولا قيم تستبدلها.
--
-- عند كل حفظ لخطة (أو لملخصها) ينبّه المخطِّط دالة planner-sync في طاولة العمل
-- لتجلب تلك الخطة وحدها، فتصل التعديلات خلال ثوانٍ بدل 15 دقيقة. المؤقت يبقى
-- شبكة أمان. السر يُولَّد هنا ويُحفظ في Vault، وتقرؤه الدالة بمفتاح الخدمة.
-- ═══════════════════════════════════════════════════════════════

CREATE EXTENSION IF NOT EXISTS pg_net;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'planner_hook_secret') THEN
    PERFORM vault.create_secret(md5(random()::text || clock_timestamp()::text) || md5(random()::text || txid_current()::text), 'planner_hook_secret');
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.planner_hook_secret()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'planner_hook_secret';
$$;
REVOKE EXECUTE ON FUNCTION public.planner_hook_secret() FROM anon, authenticated, public;
GRANT  EXECUTE ON FUNCTION public.planner_hook_secret() TO service_role;

CREATE OR REPLACE FUNCTION public.planner_notify_workbench()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE pid text := CASE WHEN TG_TABLE_NAME = 'planner_plan_summaries' THEN NEW.project_id ELSE NEW.id END;
BEGIN
  PERFORM net.http_post(
    url     := 'https://urdgaplsjirwqovpncbn.supabase.co/functions/v1/planner-sync',
    headers := jsonb_build_object('Content-Type', 'application/json',
                 'x-planner-hook', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'planner_hook_secret')),
    body    := jsonb_build_object('mode', 'push', 'planId', pid),
    timeout_milliseconds := 20000);
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RETURN NULL;   -- التنبيه لا يُسقط حفظ الخطة أبداً
END $$;
REVOKE EXECUTE ON FUNCTION public.planner_notify_workbench() FROM anon, authenticated, public;

DROP TRIGGER IF EXISTS planner_projects_notify_wb ON public.planner_projects;
CREATE TRIGGER planner_projects_notify_wb AFTER INSERT OR UPDATE OF data, updated, name ON public.planner_projects
  FOR EACH ROW EXECUTE FUNCTION public.planner_notify_workbench();

DROP TRIGGER IF EXISTS planner_summaries_notify_wb ON public.planner_plan_summaries;
CREATE TRIGGER planner_summaries_notify_wb AFTER INSERT OR UPDATE ON public.planner_plan_summaries
  FOR EACH ROW EXECUTE FUNCTION public.planner_notify_workbench();

-- للتحقق بعد حفظ أي خطة في المخطِّط:
--   SELECT id, status_code, created FROM net._http_response ORDER BY created DESC LIMIT 5;   -- 200 = وصل
