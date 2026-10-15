-- ═══════════════════════════════════════════════════════════════
-- v6.27 · الموجز الأسبوعي بالبريد: الإعدادات وسجل الإرسال
-- آمن للتكرار. جداول جديدة فقط، لا تعديل على أي جدول قائم.
--
-- wb_brief_settings: صف واحد (id = 1) يملكه المالك وحده: التشغيل والإيقاف،
--   أيام الإرسال وساعته، المستلمون، والحدود (المستلمون، الرسائل في الأسبوع،
--   الإرسال اليدوي في اليوم). الحدود مفروضة هنا وفي دالة الإرسال معاً.
-- wb_brief_log: كل محاولة إرسال (مجدولة، الآن، تجريبية) ونتيجتها.
--   تكتبه دالة brief-mailer وحدها (service role)، ويقرؤه المالك.
-- ═══════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.wb_brief_settings (
  id               smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  enabled          boolean  NOT NULL DEFAULT false,
  send_days        smallint[] NOT NULL DEFAULT '{0}',          -- الأحد = 0 … السبت = 6
  send_hour        smallint NOT NULL DEFAULT 7 CHECK (send_hour BETWEEN 0 AND 23),   -- بتوقيت الرياض
  recipients       text[]   NOT NULL DEFAULT '{}',
  max_recipients   smallint NOT NULL DEFAULT 15 CHECK (max_recipients BETWEEN 1 AND 50),
  max_per_week     smallint NOT NULL DEFAULT 1  CHECK (max_per_week BETWEEN 1 AND 7),
  manual_daily_cap smallint NOT NULL DEFAULT 3  CHECK (manual_daily_cap BETWEEN 0 AND 10),
  scope            text[]   NOT NULL DEFAULT '{}',              -- فارغ = كل المجالس
  skip_if_empty    boolean  NOT NULL DEFAULT true,
  subject_prefix   text     NOT NULL DEFAULT 'الموجز الأسبوعي' CHECK (length(btrim(subject_prefix)) BETWEEN 1 AND 60),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  updated_by       text,
  CONSTRAINT wb_brief_days_ok CHECK (cardinality(send_days) BETWEEN 1 AND 7
    AND send_days <@ ARRAY[0,1,2,3,4,5,6]::smallint[]),
  CONSTRAINT wb_brief_recipients_cap CHECK (cardinality(recipients) <= max_recipients),
  CONSTRAINT wb_brief_enabled_needs_recipients CHECK (NOT enabled OR cardinality(recipients) >= 1)
);

INSERT INTO public.wb_brief_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.wb_brief_log (
  id               bigserial PRIMARY KEY,
  sent_at          timestamptz NOT NULL DEFAULT now(),
  kind             text NOT NULL CHECK (kind IN ('scheduled','manual','test')),
  status           text NOT NULL CHECK (status IN ('sent','skipped','failed')),
  recipients_count smallint NOT NULL DEFAULT 0,
  detail           text CHECK (detail IS NULL OR length(detail) <= 500),
  triggered_by     text
);
CREATE INDEX IF NOT EXISTS idx_wb_brief_log_time ON public.wb_brief_log(sent_at DESC);

-- ختم وقت التعديل وصاحبه
CREATE OR REPLACE FUNCTION public.wb_brief_settings_stamp()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  NEW.updated_by := coalesce((SELECT email FROM public.wb_user_roles WHERE user_id = auth.uid()), NEW.updated_by);
  -- تنظيف المستلمين: أحرف صغيرة، بلا فراغات ولا تكرار
  NEW.recipients := coalesce((SELECT array_agg(DISTINCT lower(btrim(e))) FROM unnest(NEW.recipients) e
                              WHERE btrim(e) <> ''), '{}');
  IF EXISTS (SELECT 1 FROM unnest(NEW.recipients) e WHERE e !~ '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$') THEN
    RAISE EXCEPTION 'في قائمة المستلمين بريد غير صالح';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_wb_brief_settings_stamp ON public.wb_brief_settings;
CREATE TRIGGER trg_wb_brief_settings_stamp BEFORE INSERT OR UPDATE ON public.wb_brief_settings
  FOR EACH ROW EXECUTE FUNCTION public.wb_brief_settings_stamp();

-- RLS: المالك وحده يقرأ ويعدّل الإعدادات ويقرأ السجل
ALTER TABLE public.wb_brief_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wb_brief_log      ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS wb_brief_settings_owner_read   ON public.wb_brief_settings;
DROP POLICY IF EXISTS wb_brief_settings_owner_update ON public.wb_brief_settings;
DROP POLICY IF EXISTS wb_brief_log_owner_read        ON public.wb_brief_log;
CREATE POLICY wb_brief_settings_owner_read ON public.wb_brief_settings FOR SELECT TO authenticated
  USING ((select public.wb_current_role()) = 'owner');
CREATE POLICY wb_brief_settings_owner_update ON public.wb_brief_settings FOR UPDATE TO authenticated
  USING ((select public.wb_current_role()) = 'owner') WITH CHECK ((select public.wb_current_role()) = 'owner');
CREATE POLICY wb_brief_log_owner_read ON public.wb_brief_log FOR SELECT TO authenticated
  USING ((select public.wb_current_role()) = 'owner');

REVOKE ALL ON public.wb_brief_settings FROM anon;
REVOKE ALL ON public.wb_brief_log      FROM anon;
GRANT SELECT, UPDATE ON public.wb_brief_settings TO authenticated;
GRANT SELECT         ON public.wb_brief_log      TO authenticated;
REVOKE EXECUTE ON FUNCTION public.wb_brief_settings_stamp() FROM public, anon, authenticated;
