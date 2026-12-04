-- ═══════════════════════════════════════════════════════════════
-- v6.71 · طبقة الكيانات (المرحلة 1 من التصور الموحّد)
-- آمن للتكرار (idempotent): IF NOT EXISTS / CREATE OR REPLACE / ON CONFLICT DO NOTHING / DROP POLICY IF EXISTS.
-- المتطلبات: v6_1، v6_2، v6_18، v6_62b، v6_62c، v6_64، v6_68.
--
--  • wb_orgs: «الكيان (Entity)». الاسم wb_entities محجوز منذ v6_29 لـ«الجهة» (الأطراف الخارجية،
--    wb_items.entity_id، مفتاح الفلتر f_e)؛ فاخترنا wb_orgs كي لا يتصادم أي معرّف أو مفتاح رابط.
--  • wb_council_kinds / wb_portfolio_kinds: قوائم مُدارة (تنفيذي ↔ نمو، تأسيس ↔ تأسيس، أمناء ↔ رؤية).
--  • wb_councils.org_id + kind، wb_portfolios.kind، wb_brands.org_id.
--  • wb_org_access: منحة على مستوى الكيان تشمل كل مجالسه؛ wb_can_see_council وتوائمها تحترمها.
--  • المالية (مصدر واحد للحقيقة): لا يُحذف شيء. wb_item_finance يبقى كما هو للتشغيل الموازي في المرحلة 2،
--    والواجهة لم تعد تعرض المبالغ أو تحرّرها.
-- المنحة على كيان محذوف (deleted_at) لا تمنح شيئاً؛ الكيان المؤرشف يبقى مرئياً للقراءة كالمجلس المؤرشف.
-- التراجع: DROP TABLE wb_org_access, wb_orgs CASCADE؛ ثم أعد تشغيل القسم 3 من v6_62c والتوأمين من v6_68.
-- ═══════════════════════════════════════════════════════════════

-- ─── 1) الجداول ───
CREATE TABLE IF NOT EXISTS public.wb_orgs (
  id text PRIMARY KEY,
  name_ar text NOT NULL,
  name_en text,
  kind text NOT NULL DEFAULT 'company',
  has_finance boolean NOT NULL DEFAULT false,
  ruya_company_id text,                 -- محجوز للمرحلة 2 (الربط بـ«رؤية»)
  sort_order int NOT NULL DEFAULT 0,
  deleted_at timestamptz,
  deleted_by text,
  deleted_batch text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'wb_orgs_kind_chk') THEN
    ALTER TABLE public.wb_orgs ADD CONSTRAINT wb_orgs_kind_chk
      CHECK (kind IN ('company','nonprofit','brand_house','other'));
  END IF;
END $$;

-- أعمدة دورة الحياة كما في v6_64 حرفياً
DO $$
DECLARE t text := 'wb_orgs';
BEGIN
  EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT %L', t, 'active');
  EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS archived_at timestamptz', t);
  EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS archived_by text', t);
  EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS archived_batch text', t);
  EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS archived_prev_status text', t);
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conname = t || '_status_chk' AND conrelid = ('public.' || t)::regclass) THEN
    EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (status IN (''active'',''paused'',''archived''))', t, t || '_status_chk');
  END IF;
  EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON public.%I(id) WHERE status <> ''archived''', t || '_live_idx', t);
END $$;

CREATE TABLE IF NOT EXISTS public.wb_council_kinds (
  id text PRIMARY KEY,
  label_ar text NOT NULL,
  label_en text,
  color text,                           -- اسم رمز من css/tokens.css (مثل accent)
  sort_order int NOT NULL DEFAULT 0,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.wb_portfolio_kinds (
  id text PRIMARY KEY,
  label_ar text NOT NULL,
  label_en text,
  color text,
  sort_order int NOT NULL DEFAULT 0,
  paired_council_kind text REFERENCES public.wb_council_kinds(id) ON DELETE SET NULL,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.wb_council_kinds (id, label_ar, label_en, color, sort_order) VALUES
  ('exec',     'تنفيذي', 'Executive', 'accent',  1),
  ('founding', 'تأسيس',  'Founding',  'warn',    2),
  ('trustees', 'أمناء',  'Trustees',  'info',    3)
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.wb_portfolio_kinds (id, label_ar, label_en, color, sort_order, paired_council_kind) VALUES
  ('growth',   'نمو',   'Growth',   'good',     1, 'exec'),
  ('founding', 'تأسيس', 'Founding', 'warn',   2, 'founding'),
  ('vision',   'رؤية',  'Vision',   'info',   3, 'trustees')
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.wb_councils   ADD COLUMN IF NOT EXISTS org_id text REFERENCES public.wb_orgs(id) ON DELETE RESTRICT;
ALTER TABLE public.wb_councils   ADD COLUMN IF NOT EXISTS kind text REFERENCES public.wb_council_kinds(id) ON DELETE SET NULL;
ALTER TABLE public.wb_portfolios ADD COLUMN IF NOT EXISTS kind text REFERENCES public.wb_portfolio_kinds(id) ON DELETE SET NULL;
ALTER TABLE public.wb_brands     ADD COLUMN IF NOT EXISTS org_id text REFERENCES public.wb_orgs(id) ON DELETE RESTRICT;
-- محو الكيان لا يفكّ ربط مجالسه أو براندته بصمت: RESTRICT (ويُصحَّح أي قيد أُنشئ سابقاً بـSET NULL)
DO $$
DECLARE t text; c text;
BEGIN
  FOREACH t IN ARRAY ARRAY['wb_councils','wb_brands'] LOOP
    FOR c IN SELECT conname FROM pg_constraint
              WHERE conrelid = ('public.' || t)::regclass AND contype = 'f'
                AND confrelid = 'public.wb_orgs'::regclass AND confdeltype <> 'r' LOOP
      EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I', t, c);
      EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (org_id) REFERENCES public.wb_orgs(id) ON DELETE RESTRICT', t, c);
    END LOOP;
  END LOOP;
END $$;
-- رابط «رؤية» فريد: شركة واحدة لا تُربط بكيانين (لا عدّ مزدوج للمالية في المرحلة 2)
CREATE UNIQUE INDEX IF NOT EXISTS wb_orgs_ruya_company_uidx ON public.wb_orgs(ruya_company_id)
  WHERE ruya_company_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_wb_councils_org ON public.wb_councils(org_id);
CREATE INDEX IF NOT EXISTS idx_wb_brands_org   ON public.wb_brands(org_id);

CREATE TABLE IF NOT EXISTS public.wb_org_access (
  user_id uuid NOT NULL,
  org_id text NOT NULL REFERENCES public.wb_orgs(id) ON DELETE CASCADE,
  role text,
  PRIMARY KEY (user_id, org_id)
);

-- ─── 2) دوال الرؤية ───
CREATE OR REPLACE FUNCTION public.wb_council_org(cid text)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT org_id FROM wb_councils WHERE id = cid;
$$;

-- الفروع الثلاثة من v6_62c + منحة الكيان
CREATE OR REPLACE FUNCTION public.wb_can_see_council(cid text)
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

CREATE OR REPLACE FUNCTION public.wb_can_see_council_for(uid uuid, cid text)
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

-- الدور في مجلس: صف المجلس أولاً، ثم صف كيانه؛ مع الحد الأعلى للدور العام (كما في v6_62c)
CREATE OR REPLACE FUNCTION public.wb_council_role_for(uid uuid, cid text)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  g text;
  has_rows boolean;
  all_c boolean;
  r text;
BEGIN
  SELECT role, coalesce(all_councils, false) INTO g, all_c FROM wb_user_roles WHERE user_id = uid;
  IF g IS NULL OR g = 'pending' THEN RETURN NULL; END IF;
  IF g = 'owner' THEN RETURN 'owner'; END IF;
  SELECT EXISTS (SELECT 1 FROM wb_council_access WHERE user_id = uid)
      OR EXISTS (SELECT 1 FROM wb_org_access o JOIN wb_orgs og ON og.id = o.org_id AND og.deleted_at IS NULL
                 WHERE o.user_id = uid) INTO has_rows;
  IF NOT has_rows THEN
    RETURN CASE WHEN all_c THEN g ELSE NULL END;
  END IF;
  IF cid IS NULL THEN
    SELECT x.ro INTO r FROM (
      SELECT coalesce(a.role, g) AS ro FROM wb_council_access a WHERE a.user_id = uid
      UNION ALL
      SELECT coalesce(o.role, g) FROM wb_org_access o JOIN wb_orgs og ON og.id = o.org_id AND og.deleted_at IS NULL
        WHERE o.user_id = uid
    ) x ORDER BY public.wb_role_rank(x.ro) DESC LIMIT 1;
  ELSE
    SELECT coalesce(a.role, g) INTO r FROM wb_council_access a
      WHERE a.user_id = uid AND a.council_id = cid;
    IF NOT FOUND THEN
      SELECT coalesce(o.role, g) INTO r FROM wb_org_access o JOIN wb_councils c ON c.org_id = o.org_id
        JOIN wb_orgs og ON og.id = o.org_id AND og.deleted_at IS NULL
        WHERE o.user_id = uid AND c.id = cid;
      IF NOT FOUND THEN
        IF all_c THEN RETURN g; END IF;
        RETURN NULL;
      END IF;
    END IF;
  END IF;
  RETURN CASE WHEN public.wb_role_rank(r) < public.wb_role_rank(g) THEN r ELSE g END;
END $$;

CREATE OR REPLACE FUNCTION public.wb_council_role(cid text)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  g text := public.wb_current_role();
BEGIN
  IF g IS NULL OR g = 'pending' THEN RETURN NULL; END IF;
  IF g = 'owner' THEN RETURN 'owner'; END IF;
  RETURN public.wb_council_role_for(auth.uid(), cid);
END $$;

CREATE OR REPLACE FUNCTION public.wb_can_see_org(oid text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(public.wb_current_role() = 'owner', false)
      OR EXISTS (SELECT 1 FROM wb_user_roles r
                 WHERE r.user_id = auth.uid() AND r.all_councils AND r.role IS DISTINCT FROM 'pending')
      OR EXISTS (SELECT 1 FROM wb_org_access o JOIN wb_orgs og ON og.id = o.org_id AND og.deleted_at IS NULL
                 WHERE o.user_id = auth.uid() AND o.org_id = oid)
      OR EXISTS (SELECT 1 FROM wb_council_access a JOIN wb_councils c ON c.id = a.council_id
                 WHERE a.user_id = auth.uid() AND c.org_id = oid);
$$;

-- ─── 3) الحفظ: المنحة تقبل {council_id, role} أو {org_id, role} ───
CREATE OR REPLACE FUNCTION public.wb_apply_grants(target uuid, grants jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM wb_council_access WHERE user_id = target;
  DELETE FROM wb_org_access WHERE user_id = target;
  INSERT INTO wb_council_access (user_id, council_id, role)
  SELECT target, g->>'council_id', nullif(g->>'role', '')
  FROM jsonb_array_elements(coalesce(grants, '[]'::jsonb)) AS g
  WHERE g ? 'council_id' AND EXISTS (SELECT 1 FROM wb_councils w WHERE w.id = g->>'council_id')
  ON CONFLICT (user_id, council_id) DO UPDATE SET role = EXCLUDED.role;
  INSERT INTO wb_org_access (user_id, org_id, role)
  SELECT target, g->>'org_id', nullif(g->>'role', '')
  FROM jsonb_array_elements(coalesce(grants, '[]'::jsonb)) AS g
  WHERE g ? 'org_id' AND EXISTS (SELECT 1 FROM wb_orgs o WHERE o.id = g->>'org_id')
  ON CONFLICT (user_id, org_id) DO UPDATE SET role = EXCLUDED.role;
  UPDATE wb_user_roles SET all_councils = (jsonb_array_length(coalesce(grants, '[]'::jsonb)) = 0)
  WHERE user_id = target;
END $$;

-- الواجهة القديمة (قائمة مجالس فقط) تمسح منح الكيان أيضاً، وإلا بقيت المنحة القديمة سارية بعد التضييق
CREATE OR REPLACE FUNCTION public.wb_set_user_councils(target uuid, councils text[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public.wb_current_role() IS DISTINCT FROM 'owner' THEN
    RAISE EXCEPTION 'owner only';
  END IF;
  PERFORM public.wb_apply_grants(target,
    coalesce((SELECT jsonb_agg(jsonb_build_object('council_id', c)) FROM unnest(councils) AS c), '[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.wb_set_user_councils(uuid, text[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_set_user_councils(uuid, text[]) TO authenticated;

-- ربط المجلس/البراند بكيان ونوع المجلس يحدّد من يرى ماذا: للمالك وحده (الخادم يفرض، لا الواجهة)
CREATE OR REPLACE FUNCTION public.wb_org_link_owner_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR public.wb_current_role() = 'owner' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.org_id IS NOT NULL OR (TG_TABLE_NAME = 'wb_councils' AND (to_jsonb(NEW)->>'kind') IS NOT NULL) THEN
      RAISE EXCEPTION 'owner only: org link' USING ERRCODE = '42501';
    END IF;
  ELSIF NEW.org_id IS DISTINCT FROM OLD.org_id
     OR (TG_TABLE_NAME = 'wb_councils' AND (to_jsonb(NEW)->>'kind') IS DISTINCT FROM (to_jsonb(OLD)->>'kind')) THEN
    RAISE EXCEPTION 'owner only: org link' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_wb_councils_org_guard ON public.wb_councils;
CREATE TRIGGER trg_wb_councils_org_guard BEFORE INSERT OR UPDATE OF org_id, kind ON public.wb_councils
  FOR EACH ROW EXECUTE FUNCTION public.wb_org_link_owner_guard();
DROP TRIGGER IF EXISTS trg_wb_brands_org_guard ON public.wb_brands;
CREATE TRIGGER trg_wb_brands_org_guard BEFORE INSERT OR UPDATE OF org_id ON public.wb_brands
  FOR EACH ROW EXECUTE FUNCTION public.wb_org_link_owner_guard();

-- ─── 4) أمان الصفوف ───
ALTER TABLE public.wb_orgs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wb_council_kinds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wb_portfolio_kinds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wb_org_access ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS wb_orgs_sel ON public.wb_orgs;
DROP POLICY IF EXISTS wb_orgs_write ON public.wb_orgs;
CREATE POLICY wb_orgs_sel ON public.wb_orgs FOR SELECT TO authenticated
  USING (public.wb_can_read() AND public.wb_can_see_org(id));
CREATE POLICY wb_orgs_write ON public.wb_orgs FOR ALL TO authenticated
  USING (public.wb_current_role() = 'owner') WITH CHECK (public.wb_current_role() = 'owner');

DROP POLICY IF EXISTS wb_ckinds_sel ON public.wb_council_kinds;
DROP POLICY IF EXISTS wb_ckinds_write ON public.wb_council_kinds;
CREATE POLICY wb_ckinds_sel ON public.wb_council_kinds FOR SELECT TO authenticated USING (public.wb_can_read());
CREATE POLICY wb_ckinds_write ON public.wb_council_kinds FOR ALL TO authenticated
  USING (public.wb_current_role() = 'owner') WITH CHECK (public.wb_current_role() = 'owner');

DROP POLICY IF EXISTS wb_pkinds_sel ON public.wb_portfolio_kinds;
DROP POLICY IF EXISTS wb_pkinds_write ON public.wb_portfolio_kinds;
CREATE POLICY wb_pkinds_sel ON public.wb_portfolio_kinds FOR SELECT TO authenticated USING (public.wb_can_read());
CREATE POLICY wb_pkinds_write ON public.wb_portfolio_kinds FOR ALL TO authenticated
  USING (public.wb_current_role() = 'owner') WITH CHECK (public.wb_current_role() = 'owner');

-- منح الكيان: يرى المستخدم صفوفه، والمالك الكل؛ الكتابة عبر الدوال فقط
DROP POLICY IF EXISTS wb_org_access_sel ON public.wb_org_access;
CREATE POLICY wb_org_access_sel ON public.wb_org_access FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.wb_current_role() = 'owner');

REVOKE ALL ON public.wb_orgs, public.wb_council_kinds, public.wb_portfolio_kinds, public.wb_org_access FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wb_orgs, public.wb_council_kinds, public.wb_portfolio_kinds TO authenticated;
REVOKE ALL ON public.wb_org_access FROM authenticated;
GRANT SELECT ON public.wb_org_access TO authenticated;

REVOKE ALL ON FUNCTION public.wb_council_org(text) FROM public, anon;
REVOKE ALL ON FUNCTION public.wb_can_see_council(text) FROM public, anon;
REVOKE ALL ON FUNCTION public.wb_council_role(text) FROM public, anon;
REVOKE ALL ON FUNCTION public.wb_can_see_org(text) FROM public, anon;
REVOKE ALL ON FUNCTION public.wb_apply_grants(uuid, jsonb) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.wb_can_see_council_for(uuid, text) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.wb_council_role_for(uuid, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wb_council_org(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.wb_can_see_council(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.wb_council_role(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.wb_can_see_org(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.wb_can_see_council_for(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.wb_council_role_for(uuid, text) TO service_role;

-- ─── 5) المحذوفات والمحو: الكيان يُمحى بعد 90 يوماً (المالك وحده) ───
DO $$
BEGIN
  IF to_regprocedure('public.wb_purge_owner_guard()') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS wb_orgs_purge_guard ON public.wb_orgs;
    DROP TRIGGER IF EXISTS trg_wb_orgs_purge_guard ON public.wb_orgs;
    CREATE TRIGGER trg_wb_orgs_purge_guard BEFORE DELETE ON public.wb_orgs
      FOR EACH ROW EXECUTE FUNCTION public.wb_purge_owner_guard();
  END IF;
  IF to_regprocedure('public.wb_soft_delete_owner_guard()') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS wb_orgs_soft_delete_guard ON public.wb_orgs;
    DROP TRIGGER IF EXISTS trg_wb_orgs_soft_delete_guard ON public.wb_orgs;
    CREATE TRIGGER trg_wb_orgs_soft_delete_guard BEFORE UPDATE OF deleted_at ON public.wb_orgs
      FOR EACH ROW EXECUTE FUNCTION public.wb_soft_delete_owner_guard();
  END IF;
END $$;
DROP POLICY IF EXISTS wb_orgs_delete_owner ON public.wb_orgs;
CREATE POLICY wb_orgs_delete_owner ON public.wb_orgs AS RESTRICTIVE FOR DELETE TO authenticated
  USING ((select public.wb_current_role()) = 'owner');

CREATE OR REPLACE FUNCTION public.wb_purge_trash()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  days int := coalesce((SELECT (value #>> '{}')::int FROM public.wb_settings WHERE key = 'trash_retention_days'), 30);
  n int := 0; k int;
  t text;
  d int;
BEGIN
  IF days NOT IN (30, 90) THEN days := 30; END IF;
  FOREACH t IN ARRAY ARRAY['wb_items','wb_formations','wb_brands','wb_concepts','wb_individuals','wb_entities','wb_portfolios','wb_councils','wb_orgs'] LOOP
    d := CASE WHEN t IN ('wb_portfolios','wb_councils','wb_orgs') THEN 90 ELSE days END;
    BEGIN
      -- الكيان لا يُمحى ما دام مجلس أو براند يشير إليه (لا فكّ ربط صامت)
      EXECUTE format('DELETE FROM public.%I x WHERE x.deleted_at IS NOT NULL AND x.deleted_at < $1', t)
        || CASE WHEN t = 'wb_orgs' THEN
             ' AND NOT EXISTS (SELECT 1 FROM public.wb_councils c WHERE c.org_id = x.id)'
             || ' AND NOT EXISTS (SELECT 1 FROM public.wb_brands b WHERE b.org_id = x.id)' ELSE '' END
        USING now() - make_interval(days => d);
      GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'wb_purge_trash: % skipped (still referenced)', t;
    END;
  END LOOP;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.wb_purge_trash() FROM PUBLIC, anon, authenticated;

-- ─── 6) المالية: بيانات قديمة للقراءة في التشغيل الموازي (لا حذف، لا تغيير سياسات) ───
DO $$
BEGIN
  IF to_regclass('public.wb_item_finance') IS NOT NULL THEN
    COMMENT ON TABLE public.wb_item_finance IS
      'v6.71: مصدر الأرقام المالية «رؤية». البيانات هنا محفوظة للتشغيل الموازي في المرحلة 2؛ الواجهة لا تعرضها ولا تحرّرها.';
  END IF;
END $$;
