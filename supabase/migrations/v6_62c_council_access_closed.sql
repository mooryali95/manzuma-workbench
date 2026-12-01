-- ═══════════════════════════════════════════════════════════════
-- v6.62 · الوصول للمجالس مغلق افتراضياً (S-05)
--
-- ما يغيّره:
--   قبله: مستخدم بلا صفوف في wb_council_access يرى كل المجالس (فتح ضمني).
--   بعده: يرى المجلس فقط إن كان مالكاً، أو wb_user_roles.all_councils = true، أو له صف صريح.
--   1) عمود wb_user_roles.all_councils boolean NOT NULL DEFAULT false.
--   2) إدراج مسبق (backfill) مرة واحدة فقط، عند إضافة العمود: all_councils = true لكل
--      مستخدم غير pending (مالكاً كان أو غيره) ليس له أي صف في wb_council_access. لا يُحذف أي صف.
--   3) wb_can_see_council وwb_council_role تقرآن العلم بدل «غياب الصفوف».
--   4) دوال الحفظ (wb_set_user_council_roles، wb_set_user_councils، wb_apply_grants،
--      wb_apply_invite_on_signup) تُبقي العقد نفسه مع الواجهة: منحة فارغة = «كل المجالس»
--      فتضبط all_councils = true، ومنحة بصفوف تضبطه false.
--   أثر وحيد مقصود: حساب جديد pending يُفعَّل لاحقاً لا يرى أي مجلس حتى يُمنح نطاقاً
--   (نافذة الصلاحيات تكتب النطاق صراحة عند التفعيل).
-- المتطلبات: v6_2_council_access.sql ثم v6_18_permissions.sql ثم v6_62b_roles_baseline.sql.
-- التحقق:
--   -- لا أحد يفقد وصولاً: يجب أن يعيد صفراً مباشرة بعد التشغيل الأول (لاحقاً قد يظهر فيه
--   -- من قصر المالك نطاقه أو فُعّل دون نطاق، وهذا مقصود)
--   SELECT r.user_id FROM wb_user_roles r WHERE r.role NOT IN ('pending') AND NOT r.all_councils
--     AND NOT EXISTS (SELECT 1 FROM wb_council_access a WHERE a.user_id = r.user_id);
--   SELECT role, all_councils, count(*) FROM wb_user_roles GROUP BY 1, 2 ORDER BY 1, 2;
-- التراجع (يعيد الفتح الضمني حرفياً كما في v6_2، ويُبقي العمود دون ضرر):
--   CREATE OR REPLACE FUNCTION public.wb_can_see_council(cid text)
--   RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
--     SELECT public.wb_current_role() = 'owner'
--         OR NOT EXISTS (SELECT 1 FROM wb_council_access a WHERE a.user_id = auth.uid())
--         OR EXISTS (SELECT 1 FROM wb_council_access a WHERE a.user_id = auth.uid() AND a.council_id = cid);
--   $$;
--   ثم أعد تشغيل القسم «1) دور المجلس» و«3) الدعوات» من v6_18_permissions.sql لاستعادة
--   wb_council_role وwb_set_user_council_roles وwb_apply_grants وwb_apply_invite_on_signup،
--   والدالة wb_set_user_councils من v6_2_council_access.sql.
--   DROP TRIGGER IF EXISTS wb_owner_all_councils ON public.wb_user_roles;
--   DROP FUNCTION IF EXISTS public.wb_owner_all_councils();
-- آمن للتكرار: الإدراج المسبق لا يعمل إلا في التشغيل الذي يُضيف العمود؛ بقية الأقسام CREATE OR REPLACE.
-- ═══════════════════════════════════════════════════════════════

-- ─── 1) العمود + 2) الإدراج المسبق: مرة واحدة فقط (v6.62) ───
-- يُشغَّل الإدراج المسبق فقط إن لم يكن العمود موجوداً قبل هذا التشغيل؛ فبعد تبديل الدوال
-- «بلا صفوف» يعني «لا وصول»، وإعادة الإدراج كانت ستمنح كل المجالس لمن قُصر نطاقه.
-- المالك كغيره: يُضبط العلم له فقط إن لم تكن له صفوف، كي لا يتّسع وصوله إن خُفّض دوره لاحقاً
-- (وهو يرى الكل ما دام مالكاً عبر wb_current_role في الدوال).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'public' AND table_name = 'wb_user_roles'
                    AND column_name = 'all_councils') THEN
    ALTER TABLE public.wb_user_roles ADD COLUMN all_councils boolean NOT NULL DEFAULT false;
    UPDATE public.wb_user_roles r SET all_councils = true
     WHERE r.role IS DISTINCT FROM 'pending'
       AND NOT EXISTS (SELECT 1 FROM public.wb_council_access a WHERE a.user_id = r.user_id);
    RAISE NOTICE 'v6.62c: أُضيف all_councils وطُبّق الإدراج المسبق';
  ELSE
    RAISE NOTICE 'v6.62c: all_councils موجود؛ تخطّي الإدراج المسبق (آمن للتكرار)';
  END IF;
END $$;

-- ─── 3) دوال الرؤية ───
CREATE OR REPLACE FUNCTION public.wb_can_see_council(cid text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(public.wb_current_role() = 'owner', false)
      OR EXISTS (SELECT 1 FROM wb_user_roles r
                 WHERE r.user_id = auth.uid() AND r.all_councils AND r.role IS DISTINCT FROM 'pending')
      OR EXISTS (SELECT 1 FROM wb_council_access a WHERE a.user_id = auth.uid() AND a.council_id = cid);
$$;

-- الدور الفعلي في مجلس: كما في v6_18، و«بلا صفوف» صار يعني «لا وصول» ما لم يكن all_councils
CREATE OR REPLACE FUNCTION public.wb_council_role(cid text)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  g text := public.wb_current_role();
  has_rows boolean;
  all_c boolean;
  r text;
BEGIN
  IF g IS NULL OR g = 'pending' THEN RETURN NULL; END IF;
  IF g = 'owner' THEN RETURN 'owner'; END IF;
  SELECT coalesce(all_councils, false) INTO all_c FROM wb_user_roles WHERE user_id = auth.uid();
  SELECT EXISTS (SELECT 1 FROM wb_council_access WHERE user_id = auth.uid()) INTO has_rows;
  IF NOT has_rows THEN
    RETURN CASE WHEN all_c THEN g ELSE NULL END;
  END IF;
  IF cid IS NULL THEN
    SELECT coalesce(a.role, g) INTO r FROM wb_council_access a WHERE a.user_id = auth.uid()
      ORDER BY public.wb_role_rank(coalesce(a.role, g)) DESC LIMIT 1;
  ELSE
    SELECT coalesce(a.role, g) INTO r FROM wb_council_access a
      WHERE a.user_id = auth.uid() AND a.council_id = cid;
    IF NOT FOUND THEN
      IF all_c THEN RETURN g; END IF;
      RETURN NULL;
    END IF;
  END IF;
  RETURN CASE WHEN public.wb_role_rank(r) < public.wb_role_rank(g) THEN r ELSE g END;
END $$;

-- ─── 4) دوال الحفظ: منحة فارغة = «كل المجالس» صراحة ───
CREATE OR REPLACE FUNCTION public.wb_apply_grants(target uuid, grants jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM wb_council_access WHERE user_id = target;
  INSERT INTO wb_council_access (user_id, council_id, role)
  SELECT target, g->>'council_id', nullif(g->>'role', '')
  FROM jsonb_array_elements(coalesce(grants, '[]'::jsonb)) AS g
  WHERE EXISTS (SELECT 1 FROM wb_councils w WHERE w.id = g->>'council_id')
  ON CONFLICT (user_id, council_id) DO UPDATE SET role = EXCLUDED.role;
  UPDATE wb_user_roles SET all_councils = (jsonb_array_length(coalesce(grants, '[]'::jsonb)) = 0)
  WHERE user_id = target;
END $$;

CREATE OR REPLACE FUNCTION public.wb_set_user_council_roles(target uuid, grants jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public.wb_current_role() IS DISTINCT FROM 'owner' THEN RAISE EXCEPTION 'owner only'; END IF;
  PERFORM public.wb_apply_grants(target, grants);
END $$;

CREATE OR REPLACE FUNCTION public.wb_set_user_councils(target uuid, councils text[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public.wb_current_role() IS DISTINCT FROM 'owner' THEN
    RAISE EXCEPTION 'owner only';
  END IF;
  DELETE FROM wb_council_access WHERE user_id = target;
  IF councils IS NOT NULL AND array_length(councils, 1) > 0 THEN
    INSERT INTO wb_council_access (user_id, council_id)
    SELECT target, c FROM unnest(councils) AS c
    WHERE EXISTS (SELECT 1 FROM wb_councils w WHERE w.id = c);
  END IF;
  UPDATE wb_user_roles SET all_councils = (councils IS NULL OR coalesce(array_length(councils, 1), 0) = 0)
  WHERE user_id = target;
END $$;

-- مُشغِّل الدعوة (BEFORE INSERT): الصف لم يُدرج بعد، فيُضبط العلم على NEW مباشرة
CREATE OR REPLACE FUNCTION public.wb_apply_invite_on_signup()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  e text;
  inv wb_invites%ROWTYPE;
BEGIN
  IF NEW.role = 'owner' THEN NEW.all_councils := true; END IF;     -- أول مالك
  IF NEW.role IS DISTINCT FROM 'pending' THEN RETURN NEW; END IF;
  SELECT lower(u.email) INTO e FROM auth.users u WHERE u.id = NEW.user_id;
  IF e IS NULL THEN RETURN NEW; END IF;
  SELECT * INTO inv FROM wb_invites
    WHERE email = e AND accepted_at IS NULL AND expires_at > now();
  IF NOT FOUND THEN RETURN NEW; END IF;
  NEW.role := inv.role;
  NEW.allowed_views := inv.views;
  NEW.all_councils := (jsonb_array_length(coalesce(inv.grants, '[]'::jsonb)) = 0);
  PERFORM public.wb_apply_grants(NEW.user_id, inv.grants);   -- صفوف المجالس (تحديث العلم هنا لا يجد الصف بعد)
  UPDATE wb_invites SET accepted_at = now(), accepted_user = NEW.user_id WHERE email = e;
  RETURN NEW;
END $$;

-- ترقية إلى مالك لاحقاً: المالك يرى الكل في الدوال أصلاً، والعلم يُضبط للاتساق
CREATE OR REPLACE FUNCTION public.wb_owner_all_councils()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.role = 'owner' THEN
    NEW.all_councils := true;
  ELSIF OLD.role = 'owner' THEN
    -- v6.62: خفض مالك: لا يتّسع وصوله عن صفوفه الصريحة
    NEW.all_councils := NOT EXISTS (SELECT 1 FROM wb_council_access a WHERE a.user_id = NEW.user_id);
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS wb_owner_all_councils ON public.wb_user_roles;
CREATE TRIGGER wb_owner_all_councils BEFORE UPDATE OF role ON public.wb_user_roles
  FOR EACH ROW EXECUTE FUNCTION public.wb_owner_all_councils();

-- ─── 5) الصلاحيات على الدوال ───
REVOKE ALL ON FUNCTION public.wb_can_see_council(text) FROM public, anon;
REVOKE ALL ON FUNCTION public.wb_council_role(text) FROM public, anon;
REVOKE ALL ON FUNCTION public.wb_set_user_council_roles(uuid, jsonb) FROM public, anon;
REVOKE ALL ON FUNCTION public.wb_set_user_councils(uuid, text[]) FROM public, anon;
REVOKE ALL ON FUNCTION public.wb_apply_grants(uuid, jsonb) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.wb_apply_invite_on_signup() FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.wb_owner_all_councils() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wb_can_see_council(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.wb_council_role(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.wb_set_user_council_roles(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.wb_set_user_councils(uuid, text[]) TO authenticated;
