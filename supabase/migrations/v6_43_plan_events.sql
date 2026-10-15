-- ═══════════════════════════════════════════════════════════════
-- v6.43 · إشعارات الخطط
-- آمن للتكرار. يُشغَّل مرة واحدة في SQL Editor لمشروع طاولة العمل.
--
-- wb_plan_events: ما تغيّر في خطط المخطِّط، بكاتبه ووقته. تكتبه الدالتان
-- planner-sync (تعديلات المخطِّط) وplan-edit (تعديلات اللوحة)، ويقرؤه جرس
-- الإشعارات. الكتابة للدوال وحدها (service role).
-- ═══════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.wb_plan_events (
  id         bigserial PRIMARY KEY,
  plan_id    text NOT NULL,
  at         timestamptz NOT NULL,
  by         text NOT NULL DEFAULT '',
  kind       text NOT NULL CHECK (kind IN ('change', 'comment', 'add', 'remove')),
  task_id    text NOT NULL DEFAULT '',
  task_name  text NOT NULL DEFAULT '',
  label      text NOT NULL DEFAULT '',
  from_txt   text NOT NULL DEFAULT '',
  to_txt     text NOT NULL DEFAULT '',
  via        text NOT NULL DEFAULT 'planner' CHECK (via IN ('planner', 'dash')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (plan_id, task_id, at, kind, label)
);
CREATE INDEX IF NOT EXISTS idx_wb_plan_events_at ON public.wb_plan_events (at DESC);

ALTER TABLE public.wb_plan_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS wb_plan_events_read ON public.wb_plan_events;
CREATE POLICY wb_plan_events_read ON public.wb_plan_events FOR SELECT TO authenticated USING ((select public.wb_can_read()));
REVOKE ALL ON public.wb_plan_events FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.wb_plan_events FROM authenticated;
GRANT SELECT ON public.wb_plan_events TO authenticated;

-- تنظيف: ما مضى عليه 90 يوماً يُحذف يومياً
CREATE EXTENSION IF NOT EXISTS pg_cron;
SELECT cron.unschedule('wb-plan-events-prune') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'wb-plan-events-prune');
SELECT cron.schedule('wb-plan-events-prune', '17 3 * * *', $$DELETE FROM public.wb_plan_events WHERE at < now() - interval '90 days'$$);

-- للتحقق: SELECT * FROM public.wb_plan_events ORDER BY at DESC LIMIT 20;

-- التحديث الفوري في المتصفح: الجرس وصفحة المشروع يستمعان لهذين الجدولين
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'wb_plan_events') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.wb_plan_events;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'wb_plans') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.wb_plans;
  END IF;
END $$;
