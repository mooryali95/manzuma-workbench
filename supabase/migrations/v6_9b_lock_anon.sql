-- ═══════════════════════════════════════════════════════════════
-- v6.15 (ب) — إغلاق ما كشفه security_audit.sql في الإنتاج (2026-10-09)
-- آمن للتكرار. لا يغيّر أي بيانات. لا يمس جداول البوت والمخطِّط
-- (bot_* و planner_* و pm_*) لأن تطبيقات أخرى تعتمد عليها.
--
-- 1) maturity_history: سياسة «Allow read for authenticated» كانت ممنوحة
--    لـ public، أي لأي زائر يحمل المفتاح العام دون تسجيل دخول. اسمها يقول
--    إن المقصود المسجّلون، فتُعاد بالشرط نفسه لكن لـ authenticated.
-- 2) جداول wb_* كلها خلف تسجيل الدخول، وRLS يمنع anon أصلاً. سحب صلاحيات
--    anon عنها طبقة ثانية: لو أُضيفت يوماً سياسة لـ public بالخطأ لا تنكشف.
-- ═══════════════════════════════════════════════════════════════

-- ─── 1) maturity_history: للمسجّلين فقط ───
DO $$
DECLARE pol record;
BEGIN
  SELECT p.qual INTO pol FROM pg_policies p
  WHERE p.schemaname = 'public' AND p.tablename = 'maturity_history'
    AND p.policyname = 'Allow read for authenticated';
  IF FOUND THEN
    DROP POLICY "Allow read for authenticated" ON public.maturity_history;
    EXECUTE format('CREATE POLICY "Allow read for authenticated" ON public.maturity_history '
                   'FOR SELECT TO authenticated USING (%s)', coalesce(pol.qual, 'true'));
  END IF;
END $$;
REVOKE ALL ON public.maturity_history FROM anon;

-- ─── 2) لا صلاحيات لـ anon على جداول الورشة ───
DO $$
DECLARE t record;
BEGIN
  FOR t IN
    SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r','v','m','p') AND c.relname LIKE 'wb\_%'
  LOOP
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t.relname);
  END LOOP;
END $$;
