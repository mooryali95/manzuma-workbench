-- ═══════════════════════════════════════════════════════════════
-- v6.28 · مراقبة الأخطاء وملاحظات الأعضاء
-- آمن للتكرار. جدول جديد ودالتان، لا تعديل على أي جدول قائم.
--
-- wb_reports: صف لكل خطأ في المتصفح أو ملاحظة من عضو.
--   الكتابة عبر wb_report وحدها (لا INSERT مباشر): تختم المرسل وتفرض الحدود
--   وتدمج الخطأ المتكرر في صف واحد يزيد عدّاده بدل أن يغرق الجدول.
--   القراءة وتغيير الحالة للمالك وحده.
-- ═══════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.wb_reports (
  id           bigserial PRIMARY KEY,
  kind         text NOT NULL CHECK (kind IN ('error','feedback')),
  status       text NOT NULL DEFAULT 'new' CHECK (status IN ('new','done')),
  message      text NOT NULL CHECK (length(btrim(message)) BETWEEN 1 AND 2000),
  detail       text CHECK (detail IS NULL OR length(detail) <= 4000),
  page         text CHECK (page IS NULL OR length(page) <= 300),
  fingerprint  text CHECK (fingerprint IS NULL OR length(fingerprint) <= 64),
  app_version  text CHECK (app_version IS NULL OR length(app_version) <= 20),
  user_agent   text CHECK (user_agent IS NULL OR length(user_agent) <= 300),
  user_id      uuid,
  email        text,
  hits         integer NOT NULL DEFAULT 1,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_seen    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_wb_reports_open ON public.wb_reports(status, last_seen DESC);
CREATE INDEX IF NOT EXISTS idx_wb_reports_fp   ON public.wb_reports(fingerprint, user_id) WHERE kind = 'error';

-- ─── الإرسال: للمسجّلين، بحدود ───
-- • خطأ له البصمة نفسها من المستخدم نفسه خلال 24 ساعة: يزيد العدّاد فقط.
-- • أقصى 30 صفاً جديداً للمستخدم في الساعة، و10 ملاحظات في اليوم.
CREATE OR REPLACE FUNCTION public.wb_report(
  p_kind text, p_message text, p_detail text DEFAULT NULL, p_page text DEFAULT NULL,
  p_fingerprint text DEFAULT NULL, p_version text DEFAULT NULL, p_agent text DEFAULT NULL)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); rid bigint;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'يلزم تسجيل الدخول'; END IF;
  IF p_kind NOT IN ('error','feedback') THEN RAISE EXCEPTION 'نوع غير معروف'; END IF;

  IF p_kind = 'error' AND p_fingerprint IS NOT NULL THEN
    UPDATE public.wb_reports SET hits = hits + 1, last_seen = now(), status = 'new'
     WHERE kind = 'error' AND fingerprint = left(p_fingerprint, 64) AND user_id = uid
       AND last_seen > now() - interval '24 hours'
    RETURNING id INTO rid;
    IF rid IS NOT NULL THEN RETURN rid; END IF;
  END IF;

  IF (SELECT count(*) FROM public.wb_reports WHERE user_id = uid AND created_at > now() - interval '1 hour') >= 30 THEN
    RETURN NULL;   -- صمت: لا نكسر الواجهة بسبب حلقة أخطاء
  END IF;
  IF p_kind = 'feedback' AND (SELECT count(*) FROM public.wb_reports
       WHERE user_id = uid AND kind = 'feedback' AND created_at > now() - interval '1 day') >= 10 THEN
    RAISE EXCEPTION 'بلغت حد الملاحظات اليوم (10). شكراً لك، أكمل غداً';
  END IF;

  INSERT INTO public.wb_reports (kind, message, detail, page, fingerprint, app_version, user_agent, user_id, email)
  VALUES (p_kind, left(btrim(p_message), 2000), left(p_detail, 4000), left(p_page, 300),
          left(p_fingerprint, 64), left(p_version, 20), left(p_agent, 300), uid,
          (SELECT email FROM public.wb_user_roles WHERE user_id = uid))
  RETURNING id INTO rid;
  RETURN rid;
END $$;

-- ─── عدد المفتوح (لشارة المالك) ───
CREATE OR REPLACE FUNCTION public.wb_reports_open_count()
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN public.wb_current_role() = 'owner'
    THEN (SELECT count(*)::int FROM public.wb_reports WHERE status = 'new') ELSE 0 END
$$;

-- ─── RLS: المالك يقرأ ويغيّر الحالة؛ لا أحد يكتب مباشرة ───
ALTER TABLE public.wb_reports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS wb_reports_owner_read   ON public.wb_reports;
DROP POLICY IF EXISTS wb_reports_owner_update ON public.wb_reports;
CREATE POLICY wb_reports_owner_read ON public.wb_reports FOR SELECT TO authenticated
  USING ((select public.wb_current_role()) = 'owner');
CREATE POLICY wb_reports_owner_update ON public.wb_reports FOR UPDATE TO authenticated
  USING ((select public.wb_current_role()) = 'owner') WITH CHECK ((select public.wb_current_role()) = 'owner');

REVOKE ALL ON public.wb_reports FROM anon;
REVOKE ALL ON SEQUENCE public.wb_reports_id_seq FROM anon;
GRANT SELECT, UPDATE (status) ON public.wb_reports TO authenticated;
REVOKE EXECUTE ON FUNCTION public.wb_report(text,text,text,text,text,text,text) FROM anon, public;
GRANT  EXECUTE ON FUNCTION public.wb_report(text,text,text,text,text,text,text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.wb_reports_open_count() FROM anon, public;
GRANT  EXECUTE ON FUNCTION public.wb_reports_open_count() TO authenticated;
