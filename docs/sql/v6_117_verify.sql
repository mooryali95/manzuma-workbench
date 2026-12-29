-- docs/sql/v6_117_verify.sql: بعد تطبيق v6_117_mi_workshops_owner.sql. قراءة فقط، صف واحد. المتوقع: t
-- f: الحماية ناقصة أو بلا أثر. أعد تشغيل v6_117؛ وإن بقيت f فتوقف وراجع سياسات wb_workshops.
SELECT
  coalesce((SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.wb_workshops'))
    AND (SELECT count(*) = 1 AND bool_and(cmd = 'ALL' AND qual LIKE '%owner%' AND with_check LIKE '%owner%') FROM pg_policies WHERE schemaname = 'public' AND tablename = 'wb_workshops' AND policyname = 'wb_workshops_mi_owner' AND permissive = 'RESTRICTIVE'), false) AS mi_workshops_owner_only;
