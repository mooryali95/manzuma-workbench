-- ═══════════════════════════════════════════════════════════════
-- v6.62 · سحب مفاتيح الالتقاط عند خفض الدور (S-01)
--
-- ما يغيّره:
--   مُشغِّل على wb_user_roles يحذف مفاتيح wb_capture_tokens لمستخدم إذا انخفض دوره إلى
--   viewer أو pending، أو أُزيل صفه. ودالة الالتقاط ترفض أيضاً (403) من ليس owner/editor/contributor.
--   لا يحذف أي مفتاح قائم عند التطبيق: الحذف يحدث فقط عند تغيّر لاحق في الدور، فلا يتغيّر
--   وصول أحد اليوم. (مفاتيح من هم الآن viewer/pending تُرفض في الدالة ولا تُحذف هنا.)
--
-- المتطلبات: v6_10_brands_tasks (wb_capture_tokens) و v6_62b_roles_baseline (wb_user_roles).
--
-- التحقق:
--   SELECT tgname FROM pg_trigger WHERE tgname = 'wb_user_roles_capture_revoke';
--   -- ثم خفّض دور مستخدم تجريبي له مفتاح إلى viewer وتأكد أن مفاتيحه حُذفت.
--
-- التراجع:
--   DROP TRIGGER IF EXISTS wb_user_roles_capture_revoke ON public.wb_user_roles;
--   DROP FUNCTION IF EXISTS public.wb_capture_revoke_on_role();
--
-- آمن للتكرار.
-- ═══════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.wb_capture_revoke_on_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.wb_capture_tokens WHERE user_id = OLD.user_id;
    RETURN OLD;
  END IF;
  -- UPDATE: الدور الجديد لا يحق له الالتقاط، أو تغيّر صاحب الصف
  IF NEW.role NOT IN ('owner', 'editor', 'contributor') THEN
    DELETE FROM public.wb_capture_tokens WHERE user_id = NEW.user_id;
  END IF;
  IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    DELETE FROM public.wb_capture_tokens WHERE user_id = OLD.user_id;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.wb_capture_revoke_on_role() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF to_regclass('public.wb_user_roles') IS NULL OR to_regclass('public.wb_capture_tokens') IS NULL THEN
    RAISE NOTICE 'v6_62d: wb_user_roles أو wb_capture_tokens غير موجود — شغّل v6_10 و v6_62b أولاً';
    RETURN;
  END IF;
  DROP TRIGGER IF EXISTS wb_user_roles_capture_revoke ON public.wb_user_roles;
  CREATE TRIGGER wb_user_roles_capture_revoke
    AFTER UPDATE OF role, user_id OR DELETE ON public.wb_user_roles
    FOR EACH ROW EXECUTE FUNCTION public.wb_capture_revoke_on_role();
END $$;
