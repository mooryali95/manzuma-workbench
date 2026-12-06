-- ═══════════════════════════════════════════════════════════════
-- v6_83_caps_switch.sql · مركز الصلاحيات، المرحلة 2: التحويل بمفتاح يتحكم فيه المالك
--
-- يعيد تعريف الدوال القديمة التي تستدعيها سياسات RLS أغلفةً بالتوقيع والتطاير والأمان وsearch_path والمنح نفسها:
--   wb_can_write() · wb_council_can_write(text) · wb_can_see_council(text) · wb_can_see_council_for(uuid, text)
--   wb_has_finance() · wb_has_finance_for(uuid)
-- كل غلاف:
--   1) المالك مسموح دائماً أولاً (لا يُقفل المالك خارج المنصة مهما كان المفتاح).
--   2) المفتاح مطفأ (الافتراضي): جسم الدالة القديم حرفياً، منقولاً إلى *_legacy (غير قابلة للتنفيذ من anon/authenticated).
--   3) المفتاح مشغَّل: wb_has_cap_for على المجلس، أو «أي نطاق» للدوال العامة (wb_has_cap_any_for).
-- المفتاح: wb_settings.key = 'caps_enforce' (jsonb true/false، الافتراضي false). يُقرأ بدالة STABLE واحدة (wb_caps_enforced)
-- وهي بحث بالمفتاح الأساسي؛ الأغلفة STABLE فتُستدعى من السياسات كما كانت.
-- التغيير عبر wb_caps_set_enforce(p_on, p_reason) للمالك وحده بسبب مطلوب، ويُسجَّل في wb_grant_log وwb_audit.
-- مشغّل على wb_settings يمنع تغيير المفتاح مباشرة من الجلسات (المحرر يكتب wb_settings عامةً).
-- wb_caps_switch_preview(): فروق القديم والجديد لكل مستخدم × مجلس × (read · write · finance.read) والعامّتين، دون كتابة.
-- wb_council_can_write(NULL) (مبادرة بلا مجلس): القديم معرَّف = أعلى دور للمستخدم على أي صف وصول (أو الدور العام مع
--   all_councils)، أي «يكتب في مكان ما»؛ المكافئ المشغَّل wb_has_cap_any_for(write). wb_can_see_council(NULL): القديم
--   = المالك أو all_councils؛ المشغَّل wb_has_cap_for('council', NULL) = منحة المنصة (مقابل all_councils في الاشتقاق).
-- الكلفة لكل صف: الأغلفة SECURITY DEFINER (لا تُضمَّن inline كما كانت القديمة)؛ الإضافة بحثان بالمفتاح الأساسي
--   (wb_user_roles للمالك، wb_settings للمفتاح) قبل الجسم القديم. المشغَّل أغلى (سلسلة النطاق) ويُقاس قبل التفعيل.
-- لا يُعاد تعريف wb_is_item_pm: جسمها wb_can_see_council (مُحوَّلة هنا) وصف wb_item_members (لا مقابل له في المنح بعد).
-- ولا wb_council_role/wb_council_role_for/wb_can_read/wb_can_propose (تبقى قديمة؛ المرحلة 3).
-- متكرر بأمان. يُشغَّل بعد v6_79 وv6_80. التفاصيل: docs/PERMISSIONS.md («مفتاح التحويل»).
-- التراجع الفوري: SELECT public.wb_caps_set_enforce(false, '<السبب>');  (المالك)
--   أو طوارئ من محرر SQL (postgres/service_role): UPDATE public.wb_settings SET value = 'false' WHERE key = 'caps_enforce';
-- التراجع الكامل للمخطط: أعد تشغيل تعريفات الدوال الست من v6_62b وv6_18 وv6_71 وv6_70 (أجسامها = *_legacy هنا)، ثم:
--   DROP FUNCTION IF EXISTS public.wb_caps_switch_preview(), public.wb_caps_set_enforce(boolean, text),
--     public.wb_has_cap_any_for(uuid, text), public.wb_caps_enforced(), public.wb_can_write_legacy(),
--     public.wb_council_can_write_legacy(text), public.wb_can_see_council_legacy(text),
--     public.wb_can_see_council_for_legacy(uuid, text), public.wb_has_finance_legacy(), public.wb_has_finance_for_legacy(uuid);
--   DROP TRIGGER IF EXISTS wb_settings_caps_guard ON public.wb_settings; DROP FUNCTION IF EXISTS public.wb_settings_caps_guard();
--   DROP TRIGGER IF EXISTS wb_settings_no_truncate ON public.wb_settings; DROP TRIGGER IF EXISTS wb_settings_no_truncate ON public.wb_grants;
--   DROP FUNCTION IF EXISTS public.wb_settings_no_truncate();
-- ═══════════════════════════════════════════════════════════════

BEGIN;

-- ─── 1) المفتاح ───
INSERT INTO public.wb_settings (key, value) VALUES ('caps_enforce', 'false'::jsonb) ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.wb_caps_enforced()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((SELECT s.value = 'true'::jsonb FROM wb_settings s WHERE s.key = 'caps_enforce'), false);
$$;
REVOKE ALL ON FUNCTION public.wb_caps_enforced() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_caps_enforced() TO authenticated;

-- لا يتغير المفتاح إلا عبر wb_caps_set_enforce (أو من postgres/service_role بلا جلسة مستخدم: طوارئ)
CREATE OR REPLACE FUNCTION public.wb_settings_caps_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF (TG_OP <> 'INSERT' AND OLD.key = 'caps_enforce') OR (TG_OP <> 'DELETE' AND NEW.key = 'caps_enforce') THEN
    IF auth.uid() IS NOT NULL AND NOT (coalesce(public.wb_is_admin(), false)
                                       AND coalesce(current_setting('wb.caps_switch', true), '') = 'on') THEN
      RAISE EXCEPTION 'caps_enforce: التغيير عبر wb_caps_set_enforce للمالك وحده';
    END IF;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
REVOKE ALL ON FUNCTION public.wb_settings_caps_guard() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS wb_settings_caps_guard ON public.wb_settings;
CREATE TRIGGER wb_settings_caps_guard BEFORE INSERT OR UPDATE OR DELETE ON public.wb_settings
  FOR EACH ROW EXECUTE FUNCTION public.wb_settings_caps_guard();
-- TRUNCATE لا يمر بمشغّلات الصف ولا RLS: بلا هذا يحذف محرر صف المفتاح فيعود الجميع إلى القديم (أوسع من المنح)
REVOKE TRUNCATE ON public.wb_settings FROM public, anon, authenticated;
REVOKE TRUNCATE ON public.wb_grants   FROM public, anon, authenticated;
CREATE OR REPLACE FUNCTION public.wb_settings_no_truncate()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL THEN RAISE EXCEPTION 'TRUNCATE ممنوع من جلسات المستخدمين'; END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.wb_settings_no_truncate() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS wb_settings_no_truncate ON public.wb_settings;
CREATE TRIGGER wb_settings_no_truncate BEFORE TRUNCATE ON public.wb_settings
  FOR EACH STATEMENT EXECUTE FUNCTION public.wb_settings_no_truncate();
DROP TRIGGER IF EXISTS wb_settings_no_truncate ON public.wb_grants;
CREATE TRIGGER wb_settings_no_truncate BEFORE TRUNCATE ON public.wb_grants
  FOR EACH STATEMENT EXECUTE FUNCTION public.wb_settings_no_truncate();

-- ─── 2) الأجسام القديمة حرفياً (داخلية) ───
-- wb_can_write: جسم الإنتاج حرفياً كما قُرئ من pg_proc (لم يُنشأ من v6_62b لأن الدالة كانت موجودة قبله)؛
-- بلا coalesce: يُرجع NULL لمن لا دور له، كما هو اليوم.
CREATE OR REPLACE FUNCTION public.wb_can_write_legacy()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT wb_current_role() IN ('owner','editor');
$$;

CREATE OR REPLACE FUNCTION public.wb_council_can_write_legacy(cid text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(public.wb_council_role(cid) IN ('owner', 'editor'), false);
$$;

CREATE OR REPLACE FUNCTION public.wb_can_see_council_legacy(cid text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(public.wb_current_role() = 'owner', false)
      OR EXISTS (SELECT 1 FROM wb_user_roles r
                 WHERE r.user_id = auth.uid() AND r.all_councils AND r.role IS DISTINCT FROM 'pending')
      OR EXISTS (SELECT 1 FROM wb_council_access a WHERE a.user_id = auth.uid() AND a.council_id = cid)
      OR EXISTS (SELECT 1 FROM wb_org_access o JOIN wb_councils c ON c.org_id = o.org_id
                   JOIN wb_orgs og ON og.id = o.org_id AND og.deleted_at IS NULL
                   JOIN wb_user_roles r ON r.user_id = o.user_id
                 WHERE o.user_id = auth.uid() AND c.id = cid AND r.role IS DISTINCT FROM 'pending');
$$;

CREATE OR REPLACE FUNCTION public.wb_can_see_council_for_legacy(uid uuid, cid text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM wb_user_roles r WHERE r.user_id = uid AND r.role = 'owner')
      OR EXISTS (SELECT 1 FROM wb_user_roles r
                 WHERE r.user_id = uid AND r.all_councils AND r.role IS DISTINCT FROM 'pending')
      OR EXISTS (SELECT 1 FROM wb_council_access a JOIN wb_user_roles r ON r.user_id = a.user_id
                 WHERE a.user_id = uid AND a.council_id = cid AND r.role IS DISTINCT FROM 'pending')
      OR EXISTS (SELECT 1 FROM wb_org_access o JOIN wb_councils c ON c.org_id = o.org_id
                   JOIN wb_orgs og ON og.id = o.org_id AND og.deleted_at IS NULL
                   JOIN wb_user_roles r ON r.user_id = o.user_id
                 WHERE o.user_id = uid AND c.id = cid AND r.role IS DISTINCT FROM 'pending');
$$;

CREATE OR REPLACE FUNCTION public.wb_has_finance_legacy()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(public.wb_current_role() = 'owner', false)
      OR coalesce((SELECT r.can_finance FROM wb_user_roles r
                    WHERE r.user_id = auth.uid() AND r.role IS DISTINCT FROM 'pending'), false);
$$;

CREATE OR REPLACE FUNCTION public.wb_has_finance_for_legacy(uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((SELECT r.role = 'owner' OR (r.can_finance AND r.role IS DISTINCT FROM 'pending')
                     FROM wb_user_roles r WHERE r.user_id = uid), false);
$$;

-- «القدرة على أي نطاق» للدوال العامة: wb_has_cap_for صادقة على نطاق واحد على الأقل من نطاقات منح المستخدم.
-- يكفي فحص نطاقات المنح: إن صدقت على نطاق S فهي تصدق على أعمق عقدة في سلسلة S تحمل منحة (المنح المؤثرة نفسها).
CREATE OR REPLACE FUNCTION public.wb_has_cap_any_for(p_uid uuid, p_cap text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_uid IS NOT NULL AND EXISTS (
    SELECT 1 FROM (SELECT DISTINCT gr.scope_type, gr.scope_id FROM wb_grants gr
                   WHERE gr.user_id = p_uid AND (gr.expires_at IS NULL OR gr.expires_at > now())) s
    WHERE public.wb_has_cap_for(p_uid, s.scope_type, s.scope_id, p_cap));
$$;

REVOKE ALL ON FUNCTION public.wb_can_write_legacy()                  FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.wb_council_can_write_legacy(text)      FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.wb_can_see_council_legacy(text)        FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.wb_can_see_council_for_legacy(uuid, text) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.wb_has_finance_legacy()                FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.wb_has_finance_for_legacy(uuid)        FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.wb_has_cap_any_for(uuid, text)         FROM public, anon, authenticated;

-- ─── 2ب) حارس التطابق مع الإنتاج ───
-- قبل استبدال أي دالة: إن لم تكن غلافاً بعد (أول تشغيل)، يجب أن يطابق جسمها الحالي في القاعدة (مطبّعاً بالمسافات)
-- وتطايرها وأمانها وsearch_path جسمَ *_legacy المنسوخ أعلاه؛ وإلا يُلغى الترحيل كله (لا تحويل على جسم لم نتحقق منه).
-- هذا يضمن أن «المفتاح مطفأ» = سلوك الإنتاج الفعلي حرفياً، لا آخر نسخة في المستودع فقط.
DO $$
DECLARE
  f text; cur record; leg record;
  norm text := '\s+';
BEGIN
  FOREACH f IN ARRAY ARRAY['wb_can_write()', 'wb_council_can_write(text)', 'wb_can_see_council(text)',
                           'wb_can_see_council_for(uuid,text)', 'wb_has_finance()', 'wb_has_finance_for(uuid)'] LOOP
    SELECT p.prosrc, p.provolatile, p.prosecdef, p.proconfig INTO cur FROM pg_proc p
      WHERE p.oid = to_regprocedure('public.' || f);
    IF NOT FOUND THEN RAISE EXCEPTION 'v6_83: % غير موجودة؛ شغّل الترحيلات السابقة أولاً', f; END IF;
    IF position('wb_caps_enforced()' IN cur.prosrc) > 0 THEN CONTINUE; END IF;   -- غلاف من تشغيل سابق
    SELECT p.prosrc, p.provolatile, p.prosecdef, p.proconfig INTO leg FROM pg_proc p
      WHERE p.oid = to_regprocedure('public.' || replace(f, '(', '_legacy('));
    IF btrim(regexp_replace(cur.prosrc, norm, ' ', 'g')) IS DISTINCT FROM btrim(regexp_replace(leg.prosrc, norm, ' ', 'g'))
       OR cur.provolatile IS DISTINCT FROM leg.provolatile OR cur.prosecdef IS DISTINCT FROM leg.prosecdef
       OR cur.proconfig IS DISTINCT FROM leg.proconfig THEN
      RAISE EXCEPTION 'v6_83: جسم % في القاعدة يختلف عن *_legacy؛ لا تحويل. الجسم الحالي: %', f, cur.prosrc;
    END IF;
  END LOOP;
END $$;

-- ─── 3) الأغلفة (التوقيعات القديمة نفسها) ───
CREATE OR REPLACE FUNCTION public.wb_can_write()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN coalesce(public.wb_current_role() = 'owner', false) THEN true
    WHEN public.wb_caps_enforced() THEN public.wb_has_cap_any_for(auth.uid(), 'write')
    ELSE public.wb_can_write_legacy() END;
$$;

CREATE OR REPLACE FUNCTION public.wb_council_can_write(cid text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN coalesce(public.wb_current_role() = 'owner', false) THEN true
    WHEN public.wb_caps_enforced() THEN
      CASE WHEN cid IS NULL THEN public.wb_has_cap_any_for(auth.uid(), 'write')
           ELSE coalesce(public.wb_has_cap_for(auth.uid(), 'council', cid, 'write'), false) END
    ELSE public.wb_council_can_write_legacy(cid) END;
$$;

CREATE OR REPLACE FUNCTION public.wb_can_see_council(cid text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN coalesce(public.wb_current_role() = 'owner', false) THEN true
    WHEN public.wb_caps_enforced() THEN coalesce(public.wb_has_cap_for(auth.uid(), 'council', cid, 'read'), false)
    ELSE public.wb_can_see_council_legacy(cid) END;
$$;

CREATE OR REPLACE FUNCTION public.wb_can_see_council_for(uid uuid, cid text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN EXISTS (SELECT 1 FROM wb_user_roles r WHERE r.user_id = uid AND r.role = 'owner') THEN true
    WHEN public.wb_caps_enforced() THEN coalesce(public.wb_has_cap_for(uid, 'council', cid, 'read'), false)
    ELSE public.wb_can_see_council_for_legacy(uid, cid) END;
$$;

CREATE OR REPLACE FUNCTION public.wb_has_finance()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN coalesce(public.wb_current_role() = 'owner', false) THEN true
    WHEN public.wb_caps_enforced() THEN public.wb_has_cap_any_for(auth.uid(), 'finance.read')
    ELSE public.wb_has_finance_legacy() END;
$$;

CREATE OR REPLACE FUNCTION public.wb_has_finance_for(uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN EXISTS (SELECT 1 FROM wb_user_roles r WHERE r.user_id = uid AND r.role = 'owner') THEN true
    WHEN public.wb_caps_enforced() THEN public.wb_has_cap_any_for(uid, 'finance.read')
    ELSE public.wb_has_finance_for_legacy(uid) END;
$$;

-- المنح كما كانت (v6_62b · v6_18 · v6_71 · v6_70)
REVOKE ALL ON FUNCTION public.wb_can_write()                    FROM public, anon;
REVOKE ALL ON FUNCTION public.wb_council_can_write(text)        FROM public, anon;
REVOKE ALL ON FUNCTION public.wb_can_see_council(text)          FROM public, anon;
REVOKE ALL ON FUNCTION public.wb_has_finance()                  FROM public, anon;
REVOKE ALL ON FUNCTION public.wb_can_see_council_for(uuid, text) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.wb_has_finance_for(uuid)          FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wb_can_write()                 TO authenticated;
GRANT EXECUTE ON FUNCTION public.wb_council_can_write(text)     TO authenticated;
GRANT EXECUTE ON FUNCTION public.wb_can_see_council(text)       TO authenticated;
GRANT EXECUTE ON FUNCTION public.wb_has_finance()               TO authenticated;
GRANT EXECUTE ON FUNCTION public.wb_can_see_council_for(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.wb_has_finance_for(uuid)       TO service_role;

-- ─── 4) معاينة الأثر (للمالك، قراءة فقط) ───
-- كل صف فرقٌ بين القديم (المفتاح مطفأ) والجديد (مشغّل). القائمة الفارغة = التشغيل لا يغيّر شيئاً.
CREATE OR REPLACE FUNCTION public.wb_caps_switch_preview()
RETURNS TABLE (user_id uuid, email text, role text, scope_type text, scope_id text, cap text, legacy boolean, caps boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(public.wb_is_admin(), false) THEN RAISE EXCEPTION 'owner only'; END IF;
  RETURN QUERY
  WITH u AS (SELECT r.user_id AS uid, r.email::text AS em, r.role AS ro FROM wb_user_roles r
             WHERE r.role IS DISTINCT FROM 'owner' AND r.role IS DISTINCT FROM 'pending'),
  x AS (
    SELECT u.uid, u.em, u.ro, 'council'::text AS st, c.id::text AS sid, k.cap AS kc,
      CASE k.cap
        WHEN 'read'  THEN public.wb_can_see_council_for_legacy(u.uid, c.id)
        WHEN 'write' THEN coalesce(public.wb_council_role_for(u.uid, c.id) IN ('owner', 'editor'), false)
        ELSE public.wb_has_finance_for_legacy(u.uid) AND public.wb_can_see_council_for_legacy(u.uid, c.id) END AS lv,
      coalesce(public.wb_has_cap_for(u.uid, 'council', c.id, k.cap), false) AS nv
    FROM u CROSS JOIN wb_councils c CROSS JOIN (VALUES ('read'), ('write'), ('finance.read')) k(cap)
    UNION ALL
    SELECT u.uid, u.em, u.ro, 'platform', NULL, k.cap,
      CASE k.cap WHEN 'write' THEN coalesce(u.ro IN ('owner', 'editor'), false)
                 ELSE public.wb_has_finance_for_legacy(u.uid) END,
      public.wb_has_cap_any_for(u.uid, k.cap)
    FROM u CROSS JOIN (VALUES ('write'), ('finance.read')) k(cap)
  )
  SELECT x.uid, x.em, x.ro, x.st, x.sid, x.kc, x.lv, x.nv FROM x
  WHERE x.lv IS DISTINCT FROM x.nv
  ORDER BY x.em, x.st, x.sid, x.kc;
END $$;
REVOKE ALL ON FUNCTION public.wb_caps_switch_preview() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_caps_switch_preview() TO authenticated;   -- تتحقق من المالك

-- ─── 5) المفتاح (للمالك وحده، بسبب، مسجَّل) ───
CREATE OR REPLACE FUNCTION public.wb_caps_set_enforce(p_on boolean, p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE prev boolean; rsn text := btrim(coalesce(p_reason, ''));
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(public.wb_is_admin(), false) THEN RAISE EXCEPTION 'owner only'; END IF;
  IF p_on IS NULL THEN RAISE EXCEPTION 'قيمة غير صالحة'; END IF;
  IF rsn = '' THEN RAISE EXCEPTION 'السبب مطلوب'; END IF;
  prev := public.wb_caps_enforced();
  PERFORM set_config('wb.caps_switch', 'on', true);
  INSERT INTO wb_settings (key, value, updated_at) VALUES ('caps_enforce', to_jsonb(p_on), now())
  ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now();
  PERFORM set_config('wb.caps_switch', '', true);
  INSERT INTO wb_grant_log (actor, grant_id, user_id, scope_type, scope_id, op, before, after, reason)
  VALUES (auth.uid(), NULL, NULL, 'platform', NULL, 'change',
          jsonb_build_object('caps_enforce', prev), jsonb_build_object('caps_enforce', p_on), rsn);
  INSERT INTO wb_audit (actor, table_name, row_id, action, old_row, new_row)
  VALUES (auth.uid(), 'wb_settings', 'caps_enforce', 'UPDATE',
          jsonb_build_object('key', 'caps_enforce', 'value', prev),
          jsonb_build_object('key', 'caps_enforce', 'value', p_on, 'reason', rsn));
  RETURN jsonb_build_object('enforce', p_on, 'previous', prev);
END $$;
REVOKE ALL ON FUNCTION public.wb_caps_set_enforce(boolean, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_caps_set_enforce(boolean, text) TO authenticated;   -- تتحقق من المالك

COMMIT;
