-- v6_84: مساعد دائم لسياسات الكتابة المقيِّدة بالمجلس (DI-2)
-- يطابق جسم pg_temp.wb_write_policies في v6_18_permissions.sql و v6_70_finance_risk.sql
-- (النسختان متطابقتان؛ لا فرق دلالي بينهما). للترحيلات القادمة فقط: لا يُستدعى هنا على أي جدول.
-- SECURITY INVOKER (الافتراضي): ينفّذه مالك الترحيل؛ لا حاجة لـ SECURITY DEFINER.
BEGIN;

CREATE OR REPLACE FUNCTION public.wb_apply_write_policies(tbl text, expr text)
RETURNS void LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF to_regclass('public.' || tbl) IS NULL THEN RETURN; END IF;
  EXECUTE format('DROP POLICY IF EXISTS wb_council_write_ins ON public.%I', tbl);
  EXECUTE format('DROP POLICY IF EXISTS wb_council_write_upd ON public.%I', tbl);
  EXECUTE format('DROP POLICY IF EXISTS wb_council_write_del ON public.%I', tbl);
  EXECUTE format('CREATE POLICY wb_council_write_ins ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (%s)', tbl, expr);
  EXECUTE format('CREATE POLICY wb_council_write_upd ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING (%s) WITH CHECK (%s)', tbl, expr, expr);
  EXECUTE format('CREATE POLICY wb_council_write_del ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING (%s)', tbl, expr);
END $$;

REVOKE ALL ON FUNCTION public.wb_apply_write_policies(text, text) FROM public, anon, authenticated;

COMMIT;
