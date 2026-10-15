-- ═══════════════════════════════════════════════════════════════
-- v6.30b · إغلاق دوال wb_* بصلاحية المالك عن الزوار (البند 19 في launch_check)
-- آمن للتكرار، ويُعاد بعد أي ترحيل يضيف دوال. لا يمس صلاحية المسجّلين:
-- الدوال التي يستدعيها التطبيق ممنوحة لـ authenticated صراحةً في ترحيلاتها.
-- السبب هذه المرة: wb_brief_settings_stamp (v6.27) سُحبت من anon ولم تُسحب من PUBLIC.
-- ═══════════════════════════════════════════════════════════════
DO $$
DECLARE f record;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname LIKE 'wb\_%' AND p.prosecdef
      AND has_function_privilege('anon', p.oid, 'EXECUTE')
  LOOP
    RAISE NOTICE 'إغلاق %', f.sig;
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM public, anon', f.sig);
  END LOOP;
END $$;

-- ما بقي مفتوحاً للزوار (يجب أن يكون فارغاً):
SELECT p.oid::regprocedure AS "دالة ما زالت مفتوحة"
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname LIKE 'wb\_%' AND p.prosecdef
  AND has_function_privilege('anon', p.oid, 'EXECUTE');
