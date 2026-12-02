-- ═══════════════════════════════════════════════════════════════
-- v6.62 · خط أساس الأدوار (wb_user_roles ودوال الصلاحية)
--
-- ما يغيّره: لا شيء في الإنتاج. أُنشئت هذه الكائنات أصلاً بترحيلات Supabase قديمة
--   (wb_v44_auth_rls، wb_v441_fix_signup، wb_v48_user_views، wb_v56_proposals) غير
--   موجودة في المستودع. هذا الملف يعيد بناءها كي تقوم قاعدة جديدة من المستودع وحده:
--   - الجدول بـ CREATE TABLE IF NOT EXISTS، والأعمدة بـ ADD COLUMN IF NOT EXISTS.
--   - كل دالة تُنشأ فقط إن لم تكن موجودة (فحص to_regprocedure)، فلا يُستبدل جسم إنتاجي.
--   - مُشغِّل الحساب الجديد يُنشأ فقط إن لم يوجد مُشغِّل على auth.users يكتب في wb_user_roles.
--   - المستخدم الجديد: owner إن لم يوجد مالك بعد، وإلا pending (ثم تطبّق wb_apply_invite دعوته).
-- المتطلبات: لا شيء. يُشغَّل قبل v6_62c_council_access_closed.sql.
-- ترتيب التشغيل (v6.62):
--   * قاعدة الإنتاج القائمة: بترتيب الأسماء المعتاد (بعد v6_62_decision_integrity.sql).
--   * قاعدة جديدة فارغة: استثناء من ترتيب الأسماء — شغّل هذا الملف أولاً قبل كل
--     ترحيلات v6_* (v6_1 وv6_2 وما بعدهما تستدعي wb_current_role)، ثم بقية الترحيلات بالترتيب،
--     ثم أعد تشغيله في موضعه (آمن للتكرار). التفصيل في docs/PERMISSIONS.md.
-- التحقق:
--   SELECT to_regclass('public.wb_user_roles'), to_regprocedure('public.wb_current_role()'),
--          to_regprocedure('public.wb_can_propose()');
--   SELECT tgname FROM pg_trigger WHERE tgrelid = 'auth.users'::regclass AND NOT tgisinternal;
-- التراجع: الملف لا يغيّر كائناً موجوداً، فلا تراجع في الإنتاج. على قاعدة جديدة:
--   DROP TRIGGER wb_on_auth_user_created ON auth.users; DROP FUNCTION public.wb_handle_new_user();
--   (ولا تحذف wb_user_roles إن كانت فيه بيانات).
-- آمن للتكرار.
-- ═══════════════════════════════════════════════════════════════

-- ─── 1) الجدول ───
DO $$
BEGIN
  CREATE TABLE IF NOT EXISTS public.wb_user_roles (
    user_id       uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email         text,
    role          text NOT NULL DEFAULT 'pending'
                  CHECK (role IN ('owner', 'editor', 'contributor', 'viewer', 'pending')),
    allowed_views jsonb,                         -- NULL = كل الصفحات (v4.8)
    created_at    timestamptz NOT NULL DEFAULT now()
  );
  ALTER TABLE public.wb_user_roles ADD COLUMN IF NOT EXISTS email text;
  ALTER TABLE public.wb_user_roles ADD COLUMN IF NOT EXISTS allowed_views jsonb;
  ALTER TABLE public.wb_user_roles ENABLE ROW LEVEL SECURITY;

END $$;
REVOKE ALL ON public.wb_user_roles FROM anon;
GRANT SELECT ON public.wb_user_roles TO authenticated;   -- الكتابة عبر الدوال فقط

-- ─── 2) الدوال (تُنشأ إن غابت فقط) ───
DO $$
BEGIN
  IF to_regprocedure('public.wb_current_role()') IS NULL THEN
    EXECUTE $f$CREATE FUNCTION public.wb_current_role()
      RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $b$
        SELECT role FROM wb_user_roles WHERE user_id = auth.uid();
      $b$
      $f$;
  END IF;
  IF to_regprocedure('public.wb_can_read()') IS NULL THEN
    EXECUTE $f$CREATE FUNCTION public.wb_can_read()
      RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $b$
        SELECT coalesce(public.wb_current_role() IN ('owner', 'editor', 'contributor', 'viewer'), false);
      $b$
      $f$;
  END IF;
  IF to_regprocedure('public.wb_can_write()') IS NULL THEN
    EXECUTE $f$CREATE FUNCTION public.wb_can_write()
      RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $b$
        SELECT coalesce(public.wb_current_role() IN ('owner', 'editor'), false);
      $b$
      $f$;
  END IF;
  IF to_regprocedure('public.wb_can_propose()') IS NULL THEN
    EXECUTE $f$CREATE FUNCTION public.wb_can_propose()
      RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $b$
        SELECT coalesce(public.wb_current_role() IN ('owner', 'editor', 'contributor'), false);
      $b$
      $f$;
  END IF;
  IF to_regprocedure('public.wb_is_admin()') IS NULL THEN
    EXECUTE $f$CREATE FUNCTION public.wb_is_admin()
      RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $b$
        SELECT coalesce(public.wb_current_role() = 'owner', false);
      $b$
      $f$;
  END IF;
END $$;

REVOKE ALL ON FUNCTION public.wb_current_role() FROM public, anon;
REVOKE ALL ON FUNCTION public.wb_can_read()     FROM public, anon;
REVOKE ALL ON FUNCTION public.wb_can_write()    FROM public, anon;
REVOKE ALL ON FUNCTION public.wb_can_propose()  FROM public, anon;
REVOKE ALL ON FUNCTION public.wb_is_admin()     FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_current_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.wb_can_read()     TO authenticated;
GRANT EXECUTE ON FUNCTION public.wb_can_write()    TO authenticated;
GRANT EXECUTE ON FUNCTION public.wb_can_propose()  TO authenticated;
GRANT EXECUTE ON FUNCTION public.wb_is_admin()     TO authenticated;

-- سياسة القراءة تُنشأ فقط إن لم تكن على الجدول أي سياسة (قاعدة جديدة)؛ سياسات الإنتاج لا تُمس
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'wb_user_roles') THEN
    EXECUTE $p$CREATE POLICY wb_user_roles_read ON public.wb_user_roles FOR SELECT TO authenticated
      USING (user_id = (select auth.uid()) OR (select public.wb_current_role()) = 'owner')$p$;
  END IF;
END $$;

-- ─── 3) مُشغِّل الحساب الجديد (إن لم يوجد مُشغِّل يكتب في wb_user_roles) ───
DO $$
DECLARE has_trigger boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM pg_trigger t JOIN pg_proc p ON p.oid = t.tgfoid
    WHERE t.tgrelid = 'auth.users'::regclass AND NOT t.tgisinternal
      AND p.prosrc ILIKE '%wb_user_roles%'
  ) INTO has_trigger;
  IF has_trigger THEN RETURN; END IF;

  EXECUTE $f$CREATE OR REPLACE FUNCTION public.wb_handle_new_user()
    RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $b$
    BEGIN
      -- أول حساب يصبح مالكاً؛ البقية pending حتى يفعّلهم المالك أو تُطبَّق دعوتهم (wb_apply_invite)
      INSERT INTO wb_user_roles (user_id, email, role)
      VALUES (NEW.id, lower(NEW.email),
              CASE WHEN EXISTS (SELECT 1 FROM wb_user_roles WHERE role = 'owner')
                   THEN 'pending' ELSE 'owner' END)
      ON CONFLICT (user_id) DO NOTHING;
      RETURN NEW;
    END $b$
      $f$;
  EXECUTE 'REVOKE ALL ON FUNCTION public.wb_handle_new_user() FROM public, anon, authenticated';
  EXECUTE 'DROP TRIGGER IF EXISTS wb_on_auth_user_created ON auth.users';
  EXECUTE 'CREATE TRIGGER wb_on_auth_user_created AFTER INSERT ON auth.users
             FOR EACH ROW EXECUTE FUNCTION public.wb_handle_new_user()';
END $$;
