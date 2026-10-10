-- ═══════════════════════════════════════════════════════════════
-- v6.20 — فحص جاهزية الإطلاق
-- قراءة فقط: لا يغيّر شيئاً. شغّله في Supabase SQL Editor.
-- كل سطر ✓ أو ✗ ومعه ما يلزم إن كان ✗.
-- ═══════════════════════════════════════════════════════════════
-- عدّاد آمن: لا يفشل الفحص كله إن غاب جدول (يُحذف تلقائياً بنهاية الجلسة)
CREATE OR REPLACE FUNCTION pg_temp.n(q text) RETURNS bigint LANGUAGE plpgsql AS
$$ DECLARE r bigint; BEGIN EXECUTE q INTO r; RETURN r; END $$;

WITH checks(ord, item, ok, fix) AS (VALUES
  (1, 'المجالس (v6.1)',
      to_regclass('public.wb_councils') IS NOT NULL,
      'شغّل migrations/v6_1_councils.sql'),
  (2, 'وصول المجالس (v6.2)',
      to_regclass('public.wb_council_access') IS NOT NULL,
      'شغّل migrations/v6_2_council_access.sql'),
  (3, 'المدار (v6.3)',
      EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_schema='public' AND column_name='orbit_stage'),
      'شغّل migrations/v6_3_orbit.sql'),
  (4, 'محطات المدار (v6.4)',
      to_regclass('public.wb_orbit_stages') IS NOT NULL,
      'شغّل migrations/v6_4_orbit_stages.sql'),
  (5, 'سجل القرارات (v6.7)',
      to_regclass('public.wb_decisions') IS NOT NULL,
      'شغّل migrations/v6_7_decisions.sql'),
  (6, 'العلامات والمهام (v6.10)',
      to_regclass('public.wb_tasks') IS NOT NULL AND to_regclass('public.wb_brands') IS NOT NULL,
      'شغّل migrations/v6_10_brands_tasks.sql'),
  (7, 'إغلاق الزوار عن جداول الورشة (v6.15ب)',
      NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
                  WHERE n.nspname='public' AND c.relkind='r' AND c.relname LIKE 'wb\_%'
                    AND has_table_privilege('anon', c.oid, 'SELECT')),
      'شغّل migrations/v6_9b_lock_anon.sql'),
  (8, 'الدعوات (v6.18)',
      to_regclass('public.wb_invites') IS NOT NULL,
      'شغّل migrations/v6_18_permissions.sql'),
  (9, 'الدور داخل كل مجلس (v6.18)',
      EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_schema='public' AND table_name='wb_council_access' AND column_name='role'),
      'شغّل migrations/v6_18_permissions.sql'),
  (10, 'حماية الكتابة حسب المجلس (v6.18)',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname='wb_council_can_write'),
      'شغّل migrations/v6_18_permissions.sql'),
  (11, 'RLS مفعّل على كل جداول الورشة',
      NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
                  WHERE n.nspname='public' AND c.relkind='r' AND c.relname LIKE 'wb\_%'
                    AND NOT c.relrowsecurity),
      'فعّل RLS على الجدول الناقص (Table Editor › RLS)'),
  (12, 'مالك واحد على الأقل',
      CASE WHEN to_regclass('public.wb_user_roles') IS NULL THEN false
           ELSE pg_temp.n('select count(*) from public.wb_user_roles where role = ''owner''') > 0 END,
      'ارفع حسابك إلى owner في wb_user_roles'),
  (13, 'المجالس الخمسة مسجّلة',
      CASE WHEN to_regclass('public.wb_councils') IS NULL THEN false
           ELSE pg_temp.n('select count(*) from public.wb_councils') >= 5 END,
      'أضف المجالس الناقصة من صفحة «المجالس» في التطبيق'),
  (14, 'المسؤول وأولوية المهام وتكرارها (v6.21)',
      EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_schema='public' AND table_name='wb_items' AND column_name='orbit_owner')
      AND EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_schema='public' AND table_name='wb_tasks' AND column_name='recur'),
      'شغّل migrations/v6_21_owners_priority.sql')
)
SELECT ord AS "#", CASE WHEN ok THEN '✓' ELSE '✗' END AS "الحال", item AS "البند",
       CASE WHEN ok THEN '' ELSE fix END AS "المطلوب"
FROM checks ORDER BY ord;
