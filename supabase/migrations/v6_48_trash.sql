-- ═══════════════════════════════════════════════════════════════
-- v6.48 · 🗑 المحذوفات: كل حذف يُحفظ ويُستعاد خلال 30 أو 90 يوماً ثم يُحذف نهائياً
-- آمن للتكرار. أعمدة وجدول إعدادات ودالة تنظيف ومهمة يومية.
--
-- الحذف من اللوحة يختم السجل deleted_at فينتقل إلى «🗑 المحذوفات» في تبويب الأرشيف.
-- deleted_batch يجمع ما حُذف معاً (مفهوم وأعماله) فيُستعاد معاً.
-- مدة الاحتفاظ في wb_settings (trash_retention_days = 30 أو 90)، يغيّرها المحرر من صفحة المحذوفات.
-- بلا هذا الترحيل يبقى الحذف كما كان (يُخفي المفاهيم والعناصر، ويحذف الباقي فوراً).
-- ═══════════════════════════════════════════════════════════════

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['wb_portfolios','wb_concepts','wb_items','wb_brands','wb_formations','wb_individuals','wb_entities'] LOOP
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS deleted_at timestamptz', t);
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS deleted_by text', t);
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS deleted_batch text', t);
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON public.%I(deleted_at) WHERE deleted_at IS NOT NULL', 'idx_' || t || '_deleted', t);
  END LOOP;
END $$;

-- ─── الإعدادات العامة (مفتاح ← قيمة) ───
CREATE TABLE IF NOT EXISTS public.wb_settings (
  key         text PRIMARY KEY,
  value       jsonb,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.wb_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS wb_settings_read ON public.wb_settings;
CREATE POLICY wb_settings_read ON public.wb_settings FOR SELECT TO authenticated
  USING ((select public.wb_can_read()));
DROP POLICY IF EXISTS wb_settings_write ON public.wb_settings;
CREATE POLICY wb_settings_write ON public.wb_settings FOR ALL TO authenticated
  USING ((select public.wb_can_write())) WITH CHECK ((select public.wb_can_write()));
REVOKE ALL ON public.wb_settings FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wb_settings TO authenticated;
INSERT INTO public.wb_settings(key, value) VALUES ('trash_retention_days', '30'::jsonb) ON CONFLICT (key) DO NOTHING;

-- ─── الحذف النهائي لما تجاوز مدة الاحتفاظ (الأبناء قبل الآباء) ───
CREATE OR REPLACE FUNCTION public.wb_purge_trash()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  days int := coalesce((SELECT (value #>> '{}')::int FROM public.wb_settings WHERE key = 'trash_retention_days'), 30);
  cutoff timestamptz;
  n int := 0; k int;
  t text;
BEGIN
  IF days NOT IN (30, 90) THEN days := 30; END IF;
  cutoff := now() - make_interval(days => days);
  FOREACH t IN ARRAY ARRAY['wb_items','wb_formations','wb_brands','wb_concepts','wb_individuals','wb_entities','wb_portfolios'] LOOP
    BEGIN
      EXECUTE format('DELETE FROM public.%I WHERE deleted_at IS NOT NULL AND deleted_at < $1', t) USING cutoff;
      GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'wb_purge_trash: % skipped (still referenced)', t;
    END;
  END LOOP;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.wb_purge_trash() FROM PUBLIC, anon, authenticated;

-- ─── مهمة يومية الساعة 3 فجراً (إن كان pg_cron مفعّلاً) ───
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('wb-purge-trash') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'wb-purge-trash');
    PERFORM cron.schedule('wb-purge-trash', '0 3 * * *', 'SELECT public.wb_purge_trash()');
  END IF;
END $$;
