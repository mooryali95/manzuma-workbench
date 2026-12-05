-- ═══════════════════════════════════════════════════════════════
-- v6_73_B_prune_keep_decisions.sql · GW-09: الاحتفاظ بسجل التدقيق لا يحذف أثر القرارات
--
-- wb_audit_prune (v6_56b) كان يحذف كل صفوف التدقيق الأقدم من N يوماً، ومنها صفوف wb_decisions،
-- فيضيع أثر القرار (من أصدره ومن أبطله ومتى). الآن يستثنى wb_decisions دائماً.
-- (حذف القرارات نفسها ممنوع منذ v6_62: REVOKE DELETE.)
-- يُشغَّل بعد v6_56b. متكرر بأمان (idempotent). التراجع: أعد تعريف v6_56b.
-- ═══════════════════════════════════════════════════════════════

BEGIN;

CREATE OR REPLACE FUNCTION public.wb_audit_prune(days int DEFAULT 365)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  n bigint;
BEGIN
  IF session_user NOT IN ('postgres', 'supabase_admin')
     AND coalesce(current_setting('request.jwt.claims', true)::jsonb->>'role', '') <> 'service_role'
     AND public.wb_current_role() IS DISTINCT FROM 'owner' THEN
    RAISE EXCEPTION 'owner only';
  END IF;
  IF days IS NULL OR days < 30 THEN RAISE EXCEPTION 'days must be >= 30'; END IF;
  DELETE FROM public.wb_audit
   WHERE at < now() - make_interval(days => days)
     AND table_name <> 'wb_decisions';   /* GW-09: أثر القرارات يبقى */
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.wb_audit_prune(int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wb_audit_prune(int) TO authenticated, service_role;

COMMIT;
