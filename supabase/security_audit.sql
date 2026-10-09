-- ═══════════════════════════════════════════════════════════════
-- فحص أمني للقراءة فقط (v6.9). لا يغيّر شيئاً.
-- شغّله في Supabase › SQL Editor. كل جدول يجب أن يعود فارغاً،
-- وأي صف يظهر هو ثغرة تحتاج معالجة.
-- ═══════════════════════════════════════════════════════════════

-- 1) جداول في public بلا RLS (أي شخص بالمفتاح العام يقرؤها)
SELECT '1 جدول بلا RLS' AS check, c.relname AS name, NULL AS detail
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity

UNION ALL
-- 2) سياسات مفتوحة USING (true) لغير جداول المرجع
SELECT '2 سياسة مفتوحة', tablename || '.' || policyname, cmd || ' to ' || array_to_string(roles, ',')
FROM pg_policies
WHERE schemaname = 'public' AND permissive = 'PERMISSIVE'
  AND (qual = 'true' OR with_check = 'true')

UNION ALL
-- 3) جداول الورشة الممنوحة لـ anon (Supabase يمنح anon كل جدول افتراضياً؛
--    RLS يحجبه، لكن جداول الورشة كلها خلف الدخول فلا داعي للمنح).
--    جداول البوت والمخطِّط تُترك لأصحابها: البند 7 يكشف خطرها الفعلي.
SELECT '3 جدول ورشة متاح لـ anon', table_name, string_agg(privilege_type, ',')
FROM information_schema.role_table_grants
WHERE table_schema = 'public' AND grantee = 'anon' AND table_name LIKE 'wb\_%'
GROUP BY table_name

UNION ALL
-- 7) سياسات تسمح لزائر غير مسجّل (anon أو public) بقراءة أو كتابة صفوف.
--    هذه هي الثغرة الفعلية: منح + سياسة مفتوحة له.
SELECT '7 سياسة تفتح للزوار', tablename || '.' || policyname, cmd || ' to ' || array_to_string(roles, ',')
FROM pg_policies
WHERE schemaname = 'public' AND permissive = 'PERMISSIVE'
  AND (roles && ARRAY['anon','public']::name[])
  AND coalesce(qual, with_check, '') !~ '(auth\.uid|auth\.role|wb_current_role|wb_can_read|wb_can_write|wb_is_admin|authenticated)'

UNION ALL
-- 4) دوال بصلاحية المالك يستطيع anon تنفيذها
SELECT '4 دالة مالك متاحة لـ anon', p.oid::regprocedure::text, NULL
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.prosecdef
  AND p.prorettype <> 'trigger'::regtype
  AND has_function_privilege('anon', p.oid, 'EXECUTE')

UNION ALL
-- 5) دوال بصلاحية المالك بلا search_path ثابت
SELECT '5 دالة بلا search_path', p.oid::regprocedure::text, NULL
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.prosecdef
  AND NOT EXISTS (SELECT 1 FROM unnest(coalesce(p.proconfig, '{}')) c WHERE c LIKE 'search_path=%')

UNION ALL
-- 6) دوال بصلاحية المالك لا تفحص الدور ولا المستخدم:
--    يستطيع تنفيذها حساب «بانتظار التفعيل». راجع كل صف يدوياً.
SELECT '6 دالة مالك بلا فحص دور', p.oid::regprocedure::text, NULL
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.prosecdef
  AND p.prorettype <> 'trigger'::regtype
  AND p.prosrc !~ '(wb_current_role|wb_can_read|wb_can_write|wb_is_admin|auth\.uid)'
  AND has_function_privilege('authenticated', p.oid, 'EXECUTE')

ORDER BY 1, 2;
