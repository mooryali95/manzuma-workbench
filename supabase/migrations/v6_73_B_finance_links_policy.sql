-- ═══════════════════════════════════════════════════════════════
-- v6_73_B_finance_links_policy.sql · R9 / SEC-1: قراءة الربط بـ«رؤية» لمن يملك «المالية» فقط
--
-- كانت wb_finance_links_read تفحص رؤية المجلس وحدها (v6_72:79-80)، فيرى كل من يرى المجلس
-- معرّف مشروع «رؤية» ونسبة المطابقة. الآن: الجدول لمن يملك «المالية» (wb_has_finance()) ويرى المجلس،
-- وغيره يرى «الحالة فقط» (item_id, status) عبر wb_finance_link_status() دون المعرّف أو النسبة.
-- يُشغَّل بعد v6_72. متكرر بأمان (idempotent).
-- التراجع:
--   DROP FUNCTION IF EXISTS public.wb_finance_link_status();
--   (ثم أعد سياسة v6_72:79-80)
-- ═══════════════════════════════════════════════════════════════

BEGIN;

DROP POLICY IF EXISTS wb_finance_links_read ON public.wb_finance_links;
CREATE POLICY wb_finance_links_read ON public.wb_finance_links FOR SELECT TO authenticated
  USING (public.wb_has_finance() AND public.wb_can_see_council(public.wb_item_council(item_id)));

-- «الحالة فقط»: مرتبط · مقترح · بلا مالية، لمن يرى المجلس، بلا معرّف «رؤية» ولا نسبة
CREATE OR REPLACE FUNCTION public.wb_finance_link_status()
RETURNS TABLE (item_id text, status text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT l.item_id, l.status FROM public.wb_finance_links l
   WHERE auth.uid() IS NOT NULL
     AND public.wb_can_see_council(public.wb_item_council(l.item_id));
$$;
REVOKE ALL ON FUNCTION public.wb_finance_link_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wb_finance_link_status() TO authenticated;

COMMIT;

-- تحقق (بحساب بلا «المالية»):
--   SELECT count(*) FROM wb_finance_links;          -- 0
--   SELECT * FROM wb_finance_link_status();          -- الحالة فقط
