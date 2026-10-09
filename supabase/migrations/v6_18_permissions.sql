-- ═══════════════════════════════════════════════════════════════
-- v6.18 · صلاحيات متعددة المستويات + الدعوات بالبريد
--
-- المستويات الثلاثة لكل مستخدم أو دعوة:
--   1) الدور العام في المنصة   wb_user_roles.role          (السقف الأعلى)
--   2) الدور داخل كل مجلس      wb_council_access.role      (يخفض ولا يرفع)
--   3) الصفحات المتاحة         wb_user_roles.allowed_views (كما هو)
--
-- قاعدة الحساب: الدور الفعلي في مجلس = الأدنى بين الدور العام ودوره في المجلس.
--   بلا صفوف في wb_council_access  ← كل المجالس بالدور العام (السلوك الحالي)
--   صف بدور NULL                    ← المجلس بالدور العام
--   صف بدور viewer                  ← قراءة فقط في ذلك المجلس ولو كان محرراً عاماً
--
-- الحماية في قاعدة البيانات عبر سياسات RESTRICTIVE للكتابة تُضاف (AND) فوق
-- السياسات القائمة دون المساس بها، فلا يرتفع أي صلاحية موجودة.
--
-- الدعوة: صف في wb_invites ببريد ودور وصفحات ومجالس. حين يُنشأ حساب بهذا
-- البريد (دعوة، رابط دخول، أو تسجيل عادي) تُطبَّق تلقائياً بدل «بانتظار التفعيل».
-- إن كان للبريد حساب قائم تُطبَّق فوراً عند الحفظ.
--
-- لا يمس جداول bot_* أو planner_* أو pm_*. آمن للتكرار.
-- ═══════════════════════════════════════════════════════════════

-- ─── 1) دور المجلس ───
ALTER TABLE public.wb_council_access ADD COLUMN IF NOT EXISTS role text;
ALTER TABLE public.wb_council_access DROP CONSTRAINT IF EXISTS wb_council_access_role_chk;
ALTER TABLE public.wb_council_access ADD CONSTRAINT wb_council_access_role_chk
  CHECK (role IS NULL OR role IN ('editor', 'contributor', 'viewer'));

-- ترتيب الأدوار: الأعلى رقماً أوسع صلاحية
CREATE OR REPLACE FUNCTION public.wb_role_rank(r text)
RETURNS int LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE r WHEN 'owner' THEN 4 WHEN 'editor' THEN 3 WHEN 'contributor' THEN 2
                WHEN 'viewer' THEN 1 ELSE 0 END;
$$;

-- الدور الفعلي للمستخدم الحالي في مجلس (NULL = لا وصول)
-- cid = NULL: سجل بلا مجلس معروف، يُحسب بأعلى دور يملكه في أي مجلس
CREATE OR REPLACE FUNCTION public.wb_council_role(cid text)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  g text := public.wb_current_role();
  has_rows boolean;
  r text;
BEGIN
  IF g IS NULL OR g = 'pending' THEN RETURN NULL; END IF;
  IF g = 'owner' THEN RETURN 'owner'; END IF;
  SELECT EXISTS (SELECT 1 FROM wb_council_access WHERE user_id = auth.uid()) INTO has_rows;
  IF NOT has_rows THEN RETURN g; END IF;
  IF cid IS NULL THEN
    SELECT coalesce(a.role, g) INTO r FROM wb_council_access a WHERE a.user_id = auth.uid()
      ORDER BY public.wb_role_rank(coalesce(a.role, g)) DESC LIMIT 1;
  ELSE
    SELECT coalesce(a.role, g) INTO r FROM wb_council_access a
      WHERE a.user_id = auth.uid() AND a.council_id = cid;
    IF NOT FOUND THEN RETURN NULL; END IF;
  END IF;
  RETURN CASE WHEN public.wb_role_rank(r) < public.wb_role_rank(g) THEN r ELSE g END;
END $$;

CREATE OR REPLACE FUNCTION public.wb_council_can_write(cid text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(public.wb_council_role(cid) IN ('owner', 'editor'), false);
$$;

-- مجلس المفهوم والعنصر والتشكيل (للسياسات)
CREATE OR REPLACE FUNCTION public.wb_concept_council(concept_id text)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT council_id FROM wb_concepts WHERE id::text = concept_id;
$$;
CREATE OR REPLACE FUNCTION public.wb_item_council(item_id text)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT c.council_id FROM wb_items i JOIN wb_concepts c ON c.id::text = i.parent_id::text
  WHERE i.id::text = item_id;
$$;
CREATE OR REPLACE FUNCTION public.wb_formation_council(formation_id text)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT council_id FROM wb_formations WHERE id::text = formation_id;
$$;

-- حفظ مجالس مستخدم بأدوارها: grants = [{"council_id":"…","role":"viewer"|null}, …]
-- مصفوفة فارغة = كل المجالس بالدور العام
CREATE OR REPLACE FUNCTION public.wb_set_user_council_roles(target uuid, grants jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public.wb_current_role() IS DISTINCT FROM 'owner' THEN RAISE EXCEPTION 'owner only'; END IF;
  DELETE FROM wb_council_access WHERE user_id = target;
  INSERT INTO wb_council_access (user_id, council_id, role)
  SELECT target, g->>'council_id', nullif(g->>'role', '')
  FROM jsonb_array_elements(coalesce(grants, '[]'::jsonb)) AS g
  WHERE EXISTS (SELECT 1 FROM wb_councils w WHERE w.id = g->>'council_id')
  ON CONFLICT (user_id, council_id) DO UPDATE SET role = EXCLUDED.role;
END $$;

-- ─── 2) سياسات الكتابة بحسب دور المجلس (RESTRICTIVE) ───
-- تُنشأ لكل عملية كتابة على حدة؛ القراءة تبقى لسياسة wb_council_scope القائمة.
CREATE OR REPLACE FUNCTION pg_temp.wb_write_policies(tbl text, expr text)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF to_regclass('public.' || tbl) IS NULL THEN RETURN; END IF;
  EXECUTE format('DROP POLICY IF EXISTS wb_council_write_ins ON public.%I', tbl);
  EXECUTE format('DROP POLICY IF EXISTS wb_council_write_upd ON public.%I', tbl);
  EXECUTE format('DROP POLICY IF EXISTS wb_council_write_del ON public.%I', tbl);
  EXECUTE format('CREATE POLICY wb_council_write_ins ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (%s)', tbl, expr);
  EXECUTE format('CREATE POLICY wb_council_write_upd ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING (%s) WITH CHECK (%s)', tbl, expr, expr);
  EXECUTE format('CREATE POLICY wb_council_write_del ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING (%s)', tbl, expr);
END $$;

DO $$ BEGIN
  PERFORM pg_temp.wb_write_policies('wb_councils',   'public.wb_council_can_write(id)');
  PERFORM pg_temp.wb_write_policies('wb_portfolios', 'public.wb_council_can_write(council_id)');
  PERFORM pg_temp.wb_write_policies('wb_concepts',   'public.wb_council_can_write(council_id)');
  PERFORM pg_temp.wb_write_policies('wb_formations', 'public.wb_council_can_write(council_id)');
  PERFORM pg_temp.wb_write_policies('wb_items',
    'public.wb_council_can_write(public.wb_concept_council(parent_id::text))');
  PERFORM pg_temp.wb_write_policies('wb_project_phases',
    'public.wb_council_can_write(public.wb_item_council(item_id::text))');
  PERFORM pg_temp.wb_write_policies('wb_formation_members',
    'public.wb_council_can_write(public.wb_formation_council(formation_id::text))');
  PERFORM pg_temp.wb_write_policies('wb_formation_entities',
    'public.wb_council_can_write(public.wb_formation_council(formation_id::text))');
  -- سجل القرارات (v6.7) إن وُجد
  PERFORM pg_temp.wb_write_policies('wb_decisions',
    'public.wb_council_can_write(public.wb_item_council(item_id::text))');
END $$;

-- ─── 3) الدعوات ───
CREATE TABLE IF NOT EXISTS public.wb_invites (
  email       text PRIMARY KEY CHECK (email = lower(btrim(email)) AND email LIKE '%_@_%'),
  role        text NOT NULL CHECK (role IN ('editor', 'contributor', 'viewer')),
  views       jsonb,                              -- NULL = كل الصفحات
  grants      jsonb NOT NULL DEFAULT '[]'::jsonb,  -- [{"council_id","role"}]، فارغة = كل المجالس
  note        text,
  invited_by  uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL DEFAULT now() + interval '30 days',
  accepted_at timestamptz,
  accepted_user uuid REFERENCES auth.users(id) ON DELETE SET NULL
);
ALTER TABLE public.wb_invites ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS wb_invites_owner_read ON public.wb_invites;
CREATE POLICY wb_invites_owner_read ON public.wb_invites FOR SELECT TO authenticated
  USING ((select public.wb_current_role()) = 'owner');
REVOKE ALL ON public.wb_invites FROM anon, authenticated;
GRANT SELECT ON public.wb_invites TO authenticated;   -- الكتابة عبر الدوال فقط

-- تطبيق دعوة على مستخدم (داخلي)
CREATE OR REPLACE FUNCTION public.wb_apply_grants(target uuid, grants jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM wb_council_access WHERE user_id = target;
  INSERT INTO wb_council_access (user_id, council_id, role)
  SELECT target, g->>'council_id', nullif(g->>'role', '')
  FROM jsonb_array_elements(coalesce(grants, '[]'::jsonb)) AS g
  WHERE EXISTS (SELECT 1 FROM wb_councils w WHERE w.id = g->>'council_id')
  ON CONFLICT (user_id, council_id) DO UPDATE SET role = EXCLUDED.role;
END $$;

-- حفظ دعوة (المالك). يعيد 'applied' إن كان للبريد حساب قائم وطُبّقت فوراً، وإلا 'pending'
CREATE OR REPLACE FUNCTION public.wb_invite_save(p_email text, p_role text, p_views jsonb,
                                                 p_grants jsonb, p_note text DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  e text := lower(btrim(p_email));
  uid uuid;
  cur text;
BEGIN
  IF public.wb_current_role() IS DISTINCT FROM 'owner' THEN RAISE EXCEPTION 'owner only'; END IF;
  IF p_role NOT IN ('editor', 'contributor', 'viewer') THEN RAISE EXCEPTION 'invalid role'; END IF;

  SELECT u.id INTO uid FROM auth.users u WHERE lower(u.email) = e LIMIT 1;
  IF uid IS NOT NULL THEN
    SELECT role INTO cur FROM wb_user_roles WHERE user_id = uid;
    IF cur = 'owner' THEN RAISE EXCEPTION 'cannot change an owner by invite'; END IF;
    UPDATE wb_user_roles SET role = p_role, allowed_views = p_views WHERE user_id = uid;
    PERFORM public.wb_apply_grants(uid, p_grants);
  END IF;

  INSERT INTO wb_invites AS i (email, role, views, grants, note, invited_by, created_at, expires_at,
                               accepted_at, accepted_user)
  VALUES (e, p_role, p_views, coalesce(p_grants, '[]'::jsonb), p_note, auth.uid(), now(),
          now() + interval '30 days',
          CASE WHEN uid IS NOT NULL THEN now() END, uid)
  ON CONFLICT (email) DO UPDATE SET role = EXCLUDED.role, views = EXCLUDED.views,
    grants = EXCLUDED.grants, note = EXCLUDED.note, invited_by = EXCLUDED.invited_by,
    expires_at = EXCLUDED.expires_at,
    accepted_at = coalesce(EXCLUDED.accepted_at, i.accepted_at),
    accepted_user = coalesce(EXCLUDED.accepted_user, i.accepted_user);

  RETURN CASE WHEN uid IS NOT NULL THEN 'applied' ELSE 'pending' END;
END $$;

CREATE OR REPLACE FUNCTION public.wb_invite_revoke(p_email text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public.wb_current_role() IS DISTINCT FROM 'owner' THEN RAISE EXCEPTION 'owner only'; END IF;
  DELETE FROM wb_invites WHERE email = lower(btrim(p_email)) AND accepted_at IS NULL;
END $$;

-- عند إنشاء صف الدور لحساب جديد: إن وُجدت دعوة سارية لبريده تُطبَّق بدل pending
CREATE OR REPLACE FUNCTION public.wb_apply_invite_on_signup()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  e text;
  inv wb_invites%ROWTYPE;
BEGIN
  IF NEW.role IS DISTINCT FROM 'pending' THEN RETURN NEW; END IF;   -- أول مالك أو دور محدد سلفاً
  SELECT lower(u.email) INTO e FROM auth.users u WHERE u.id = NEW.user_id;
  IF e IS NULL THEN RETURN NEW; END IF;
  SELECT * INTO inv FROM wb_invites
    WHERE email = e AND accepted_at IS NULL AND expires_at > now();
  IF NOT FOUND THEN RETURN NEW; END IF;
  NEW.role := inv.role;
  NEW.allowed_views := inv.views;
  PERFORM public.wb_apply_grants(NEW.user_id, inv.grants);
  UPDATE wb_invites SET accepted_at = now(), accepted_user = NEW.user_id WHERE email = e;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS wb_apply_invite ON public.wb_user_roles;
CREATE TRIGGER wb_apply_invite BEFORE INSERT ON public.wb_user_roles
  FOR EACH ROW EXECUTE FUNCTION public.wb_apply_invite_on_signup();

-- ─── 4) الصلاحيات على الدوال ───
REVOKE ALL ON FUNCTION public.wb_role_rank(text) FROM public, anon;
REVOKE ALL ON FUNCTION public.wb_council_role(text) FROM public, anon;
REVOKE ALL ON FUNCTION public.wb_council_can_write(text) FROM public, anon;
REVOKE ALL ON FUNCTION public.wb_concept_council(text) FROM public, anon;
REVOKE ALL ON FUNCTION public.wb_item_council(text) FROM public, anon;
REVOKE ALL ON FUNCTION public.wb_formation_council(text) FROM public, anon;
REVOKE ALL ON FUNCTION public.wb_set_user_council_roles(uuid, jsonb) FROM public, anon;
REVOKE ALL ON FUNCTION public.wb_apply_grants(uuid, jsonb) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.wb_invite_save(text, text, jsonb, jsonb, text) FROM public, anon;
REVOKE ALL ON FUNCTION public.wb_invite_revoke(text) FROM public, anon;
REVOKE ALL ON FUNCTION public.wb_apply_invite_on_signup() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wb_role_rank(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.wb_council_role(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.wb_council_can_write(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.wb_concept_council(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.wb_item_council(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.wb_formation_council(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.wb_set_user_council_roles(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.wb_invite_save(text, text, jsonb, jsonb, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.wb_invite_revoke(text) TO authenticated;

-- ─── تحقق سريع بعد التشغيل ───
-- SELECT tablename, policyname, cmd FROM pg_policies WHERE policyname LIKE 'wb_council_write%' ORDER BY 1, 3;
-- SELECT public.wb_council_role('council_manzuma');   -- للمالك: owner
