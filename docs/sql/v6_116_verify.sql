-- docs/sql/v6_116_verify.sql: بعد تطبيق v6_116_person_names.sql. قراءة فقط، صف واحد.
-- المتوقع: t | t | t | t | t | t | 0 | 49
-- owner_only = f: على الجدول سياسة أخرى. توقف وراجعها قبل استعمال الصفحة.
-- log_tables_49 غير 49: لم يُطبَّق v6_115، أو رُبط جدول بالمشغّل الخطأ.
-- mi_workshops_owner_only يخص القسم 3 من الترحيل وحده (ورش اجتماعات MI للمالك).
SELECT
  (SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.wb_person_names')) AS table_ok,
  (SELECT count(*) = 1 AND bool_and(cmd = 'ALL' AND qual LIKE '%owner%' AND with_check LIKE '%owner%') FROM pg_policies WHERE schemaname = 'public' AND tablename = 'wb_person_names') AS owner_only,
  NOT has_table_privilege('anon', 'public.wb_person_names', 'SELECT') AS closed_to_anon,
  (SELECT count(*) = 1 AND bool_and(confdeltype = 'c') FROM pg_constraint WHERE conrelid = to_regclass('public.wb_person_names') AND contype = 'f') AS purge_ok,
  EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = to_regclass('public.wb_person_names') AND tgname = 'wb_person_names_audit' AND tgenabled <> 'D')
    AND NOT has_function_privilege('authenticated', 'public.wb_person_names_audit()', 'EXECUTE') AS log_ok,
  (SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.wb_workshops'))
    AND (SELECT count(*) = 1 AND bool_and(cmd = 'ALL' AND qual LIKE '%owner%' AND with_check LIKE '%owner%') FROM pg_policies WHERE schemaname = 'public' AND tablename = 'wb_workshops' AND policyname = 'wb_workshops_mi_owner' AND permissive = 'RESTRICTIVE') AS mi_workshops_owner_only,
  (SELECT count(*) FROM pg_publication_tables WHERE tablename = 'wb_person_names') AS names_in_realtime,
  (SELECT count(*) FROM pg_trigger WHERE tgname = 'wb_audit_trg' AND NOT tgisinternal AND tgenabled <> 'D') AS log_tables_49;
