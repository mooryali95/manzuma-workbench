-- ═══════════════════════════════════════════════════════════════
-- v6_79_caps_shadow.sql · مركز الصلاحيات، المرحلتان 1 و1b (الظل)
--
-- يضيف نموذج القدرات الموحّد دون أن تستعمله أي سياسة بعد:
--   1) wb_roles: حزم الأدوار بيانات مرجعية (قراءة للمسجّلين، لا كتابة).
--   2) wb_grants: منحة لكل (مستخدم × نطاق) بحزمة role أو قدرة مفردة cap، بأثر allow أو deny،
--      وexpires_at للمنح المؤقتة. النطاقات: platform (للتوافق مع all_councils وcan_finance) وorg وcouncil
--      وportfolio وproject. الكتابة للمالك وحده (RLS)، والمستخدم يقرأ منحه.
--   3) wb_grant_log: سجل إلحاق فقط يكتبه مشغّل؛ لا UPDATE ولا DELETE لأحد (مشغّل يمنع حتى service_role).
--   4) wb_scope_chain وwb_has_cap_for (خادمي) وwb_has_cap (للمستخدم الحالي): المنع يغلب، والتوريث نزولاً
--      project → council → org → platform (والمحفظة → مجلسها)، والكيان المحذوف يسقط من السلسلة،
--      وكل قدرة غير read تشترط read على النطاق نفسه. المالية لا تدخل حزمة عدا owner وfinance_viewer.
--   5) wb_caps_backfill(p_apply): يشتق المنح من wb_user_roles وwb_council_access وwb_org_access
--      (للمالك فقط؛ p_apply=false معاينة فقط). يعيد كذلك حالات التعارض غير القابلة للتمثيل.
-- لا يُعاد تعريف wb_can_write ولا wb_can_see_council ولا wb_has_finance (التحويل في المرحلة 2).
-- مرآة المنطق: js/caps-model.js (tests/caps-model.test.mjs). التكافؤ: scripts/check-caps-parity.sql.
-- متكرر بأمان. يُشغَّل بعد v6_18 وv6_62b وv6_62c وv6_70 وv6_71.
-- التراجع:
--   DROP FUNCTION IF EXISTS public.wb_caps_backfill(boolean), public.wb_has_cap(text, text, text),
--     public.wb_has_cap_for(uuid, text, text, text), public.wb_scope_chain(text, text),
--     public.wb_grants_log_trg(), public.wb_grant_log_append_only(), public.wb_grants_stamp();
--   DROP TABLE IF EXISTS public.wb_grant_log, public.wb_grants, public.wb_roles;
-- ═══════════════════════════════════════════════════════════════

BEGIN;

-- ─── 1) حزم الأدوار ───
CREATE TABLE IF NOT EXISTS public.wb_roles (
  key       text PRIMARY KEY,
  label_ar  text NOT NULL,
  caps      text[] NOT NULL,
  grantable boolean NOT NULL DEFAULT true
);
ALTER TABLE public.wb_roles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS wb_roles_read ON public.wb_roles;
CREATE POLICY wb_roles_read ON public.wb_roles FOR SELECT TO authenticated USING (true);
REVOKE ALL ON public.wb_roles FROM anon, authenticated;
GRANT SELECT ON public.wb_roles TO authenticated;

INSERT INTO public.wb_roles (key, label_ar, caps, grantable) VALUES
  ('owner',          'مالك',         ARRAY['read','propose','write','delete','structure','decide','finance.read','finance.link','assign','grant','admin.data'], false),
  ('admin',          'مسؤول',        ARRAY['read','propose','write','delete','structure','decide','assign'], true),
  ('editor',         'محرر',         ARRAY['read','propose','write','delete','decide'], true),
  ('pm',             'مدير مشروع',   ARRAY['read','propose','write','assign'], true),
  ('finance_viewer', 'مطّلع مالي',   ARRAY['read','finance.read'], true),
  ('contributor',    'مقترِح',       ARRAY['read','propose'], true),
  ('viewer',         'مشاهد',        ARRAY['read'], true)
ON CONFLICT (key) DO UPDATE SET label_ar = EXCLUDED.label_ar, caps = EXCLUDED.caps, grantable = EXCLUDED.grantable;

-- ─── 2) المنح ───
CREATE TABLE IF NOT EXISTS public.wb_grants (
  id         bigserial PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  scope_type text NOT NULL CHECK (scope_type IN ('platform', 'org', 'council', 'portfolio', 'project')),
  scope_id   text,
  role       text REFERENCES public.wb_roles(key),
  cap        text CHECK (cap IS NULL OR cap IN ('read','propose','write','delete','structure','decide',
                                                 'finance.read','finance.link','assign','grant','admin.data')),
  effect     text NOT NULL DEFAULT 'allow' CHECK (effect IN ('allow', 'deny')),
  expires_at timestamptz,
  source     text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'backfill')),
  reason     text,
  granted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT wb_grants_scope_chk CHECK ((scope_type = 'platform') = (scope_id IS NULL)),
  CONSTRAINT wb_grants_what_chk  CHECK (num_nonnulls(role, cap) = 1),
  CONSTRAINT wb_grants_owner_chk CHECK (role IS DISTINCT FROM 'owner'),
  -- منح الصلاحيات وإدارة البيانات للمالك وحده الآن: لا تُمنحان قدرةً مفردة
  CONSTRAINT wb_grants_owner_caps_chk CHECK (cap IS NULL OR cap NOT IN ('grant', 'admin.data')),
  CONSTRAINT wb_grants_exp_chk   CHECK (expires_at IS NULL OR expires_at > created_at)
);
CREATE UNIQUE INDEX IF NOT EXISTS wb_grants_uniq ON public.wb_grants
  (user_id, scope_type, coalesce(scope_id, ''), coalesce(role, ''), coalesce(cap, ''), effect);
CREATE INDEX IF NOT EXISTS wb_grants_scope_idx ON public.wb_grants (scope_type, scope_id);

ALTER TABLE public.wb_grants ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS wb_grants_read ON public.wb_grants;
DROP POLICY IF EXISTS wb_grants_owner_ins ON public.wb_grants;
DROP POLICY IF EXISTS wb_grants_owner_upd ON public.wb_grants;
DROP POLICY IF EXISTS wb_grants_owner_del ON public.wb_grants;
CREATE POLICY wb_grants_read ON public.wb_grants FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()) OR (select public.wb_is_admin()));
CREATE POLICY wb_grants_owner_ins ON public.wb_grants FOR INSERT TO authenticated
  WITH CHECK ((select public.wb_is_admin()));
CREATE POLICY wb_grants_owner_upd ON public.wb_grants FOR UPDATE TO authenticated
  USING ((select public.wb_is_admin())) WITH CHECK ((select public.wb_is_admin()));
CREATE POLICY wb_grants_owner_del ON public.wb_grants FOR DELETE TO authenticated
  USING ((select public.wb_is_admin()));
REVOKE ALL ON public.wb_grants FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wb_grants TO authenticated;
GRANT USAGE ON SEQUENCE public.wb_grants_id_seq TO authenticated;

-- الفاعل يُختم من الجلسة لا من الطلب
CREATE OR REPLACE FUNCTION public.wb_grants_stamp()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.granted_by := coalesce(auth.uid(), NEW.granted_by);
    NEW.created_at := now();
  ELSE
    NEW.granted_by := OLD.granted_by;
    NEW.created_at := OLD.created_at;
    NEW.user_id := OLD.user_id;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS wb_grants_stamp ON public.wb_grants;
CREATE TRIGGER wb_grants_stamp BEFORE INSERT OR UPDATE ON public.wb_grants
  FOR EACH ROW EXECUTE FUNCTION public.wb_grants_stamp();

-- ─── 3) سجل المنح (إلحاق فقط) ───
CREATE TABLE IF NOT EXISTS public.wb_grant_log (
  id         bigserial PRIMARY KEY,
  at         timestamptz NOT NULL DEFAULT now(),
  actor      uuid,
  grant_id   bigint,
  user_id    uuid,
  scope_type text,
  scope_id   text,
  op         text NOT NULL CHECK (op IN ('grant', 'change', 'revoke')),
  before     jsonb,
  after      jsonb
);
CREATE INDEX IF NOT EXISTS wb_grant_log_user_idx ON public.wb_grant_log (user_id, at DESC);
ALTER TABLE public.wb_grant_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS wb_grant_log_owner_read ON public.wb_grant_log;
CREATE POLICY wb_grant_log_owner_read ON public.wb_grant_log FOR SELECT TO authenticated
  USING ((select public.wb_is_admin()));
REVOKE ALL ON public.wb_grant_log FROM anon, authenticated;
GRANT SELECT ON public.wb_grant_log TO authenticated;     -- الكتابة عبر المشغّل فقط

CREATE OR REPLACE FUNCTION public.wb_grant_log_append_only()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RAISE EXCEPTION 'wb_grant_log is append-only';
END $$;
DROP TRIGGER IF EXISTS wb_grant_log_append_only ON public.wb_grant_log;
CREATE TRIGGER wb_grant_log_append_only BEFORE UPDATE OR DELETE ON public.wb_grant_log
  FOR EACH ROW EXECUTE FUNCTION public.wb_grant_log_append_only();
DROP TRIGGER IF EXISTS wb_grant_log_no_truncate ON public.wb_grant_log;
CREATE TRIGGER wb_grant_log_no_truncate BEFORE TRUNCATE ON public.wb_grant_log
  FOR EACH STATEMENT EXECUTE FUNCTION public.wb_grant_log_append_only();

CREATE OR REPLACE FUNCTION public.wb_grants_log_trg()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record := CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
BEGIN
  INSERT INTO wb_grant_log (actor, grant_id, user_id, scope_type, scope_id, op, before, after)
  VALUES (auth.uid(), r.id, r.user_id, r.scope_type, r.scope_id,
          CASE TG_OP WHEN 'INSERT' THEN 'grant' WHEN 'UPDATE' THEN 'change' ELSE 'revoke' END,
          CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END,
          CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END);
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS wb_grants_log ON public.wb_grants;
CREATE TRIGGER wb_grants_log AFTER INSERT OR UPDATE OR DELETE ON public.wb_grants
  FOR EACH ROW EXECUTE FUNCTION public.wb_grants_log_trg();

REVOKE ALL ON FUNCTION public.wb_grants_stamp()          FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.wb_grant_log_append_only() FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.wb_grants_log_trg()        FROM public, anon, authenticated;

-- ─── 4) السلسلة والدالة المركزية ───
-- من النطاق صعوداً إلى المنصة. العمل يمر بمفهومه إلى مجلسه (wb_item_council). الكيان المحذوف يسقط.
CREATE OR REPLACE FUNCTION public.wb_scope_chain(p_scope_type text, p_scope_id text)
RETURNS TABLE (scope_type text, scope_id text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE c text; o text;
BEGIN
  IF p_scope_type = 'project' THEN
    scope_type := 'project'; scope_id := p_scope_id; RETURN NEXT;
    c := public.wb_item_council(p_scope_id);
  ELSIF p_scope_type = 'portfolio' THEN
    scope_type := 'portfolio'; scope_id := p_scope_id; RETURN NEXT;
    SELECT p.council_id INTO c FROM wb_portfolios p WHERE p.id::text = p_scope_id;
  ELSIF p_scope_type = 'council' THEN
    c := p_scope_id;
  ELSIF p_scope_type = 'org' THEN
    o := p_scope_id;
  END IF;
  IF c IS NOT NULL THEN
    scope_type := 'council'; scope_id := c; RETURN NEXT;
    o := public.wb_council_org(c);
  END IF;
  IF o IS NOT NULL AND EXISTS (SELECT 1 FROM wb_orgs g WHERE g.id = o AND g.deleted_at IS NULL) THEN
    scope_type := 'org'; scope_id := o; RETURN NEXT;
  END IF;
  scope_type := 'platform'; scope_id := NULL; RETURN NEXT;
END $$;

-- خادمي فقط (service_role): لاختبار التكافؤ والموجز لاحقاً
CREATE OR REPLACE FUNCTION public.wb_has_cap_for(p_uid uuid, p_scope_type text, p_scope_id text, p_cap text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE g text; ok boolean;
BEGIN
  IF p_uid IS NULL OR p_cap IS NULL
     OR p_scope_type NOT IN ('platform', 'org', 'council', 'portfolio', 'project') THEN RETURN false; END IF;
  SELECT r.role INTO g FROM wb_user_roles r WHERE r.user_id = p_uid;
  IF g IS NULL OR g = 'pending' THEN RETURN false; END IF;
  IF g = 'owner' THEN
    RETURN EXISTS (SELECT 1 FROM wb_roles WHERE key = 'owner' AND p_cap = ANY (caps));
  END IF;
  -- كل قدرة تشترط read؛ والمنع على أي عقدة في السلسلة يغلب
  WITH chain AS (SELECT * FROM public.wb_scope_chain(p_scope_type, p_scope_id)),
  live AS (
    SELECT gr.effect, CASE WHEN gr.cap IS NOT NULL THEN ARRAY[gr.cap] ELSE ro.caps END AS caps
    FROM wb_grants gr
    JOIN chain ch ON ch.scope_type = gr.scope_type AND ch.scope_id IS NOT DISTINCT FROM gr.scope_id
    LEFT JOIN wb_roles ro ON ro.key = gr.role
    WHERE gr.user_id = p_uid AND (gr.expires_at IS NULL OR gr.expires_at > now())
  ),
  need AS (SELECT DISTINCT unnest(ARRAY[p_cap, 'read']) AS cap)
  SELECT bool_and(
           EXISTS (SELECT 1 FROM live l WHERE l.effect = 'allow' AND n.cap = ANY (l.caps))
       AND NOT EXISTS (SELECT 1 FROM live l WHERE l.effect = 'deny' AND n.cap = ANY (l.caps)))
    INTO ok FROM need n;
  RETURN coalesce(ok, false);
END $$;

CREATE OR REPLACE FUNCTION public.wb_has_cap(p_scope_type text, p_scope_id text, p_cap text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN auth.uid() IS NULL THEN false
              ELSE public.wb_has_cap_for(auth.uid(), p_scope_type, p_scope_id, p_cap) END;
$$;

-- السلسلة داخلية لـ wb_has_cap_for (تعمل بصلاحية مالكها)؛ لا حاجة للعميل إليها
REVOKE ALL ON FUNCTION public.wb_scope_chain(text, text) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.wb_has_cap_for(uuid, text, text, text) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.wb_has_cap(text, text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_has_cap(text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.wb_has_cap_for(uuid, text, text, text) TO service_role;

-- ─── 5) الاشتقاق من النموذج القديم (للمالك) ───
-- يطابق wb_council_role_for: صف المجلس أولاً، ثم صف كيانه، ثم all_councils؛ والكل مقصوص بالدور العام.
-- يمثَّل «صف أضيق من الموروث» بمنع صريح للفرق. التعارض الوحيد غير القابل للتمثيل: مجلس أوسع من
-- كيانه حين يُمنع الكيان تحت منحة المنصة؛ يُعاد بـ note = 'conflict' ولا يُحل تلقائياً.
CREATE OR REPLACE FUNCTION public.wb_caps_backfill(p_apply boolean DEFAULT false)
RETURNS TABLE (user_id uuid, scope_type text, scope_id text, role text, cap text, effect text, note text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  u record; o record; a record;
  rk_g int; r text; inh text; o_role text;
BEGIN
  IF NOT coalesce(public.wb_is_admin(), false) THEN RAISE EXCEPTION 'owner only'; END IF;
  CREATE TEMP TABLE IF NOT EXISTS pg_temp.caps_bf (user_id uuid, scope_type text, scope_id text,
    role text, cap text, effect text, note text) ON COMMIT DROP;
  TRUNCATE pg_temp.caps_bf;

  FOR u IN SELECT ur.user_id AS uid, ur.role AS g, coalesce(ur.all_councils, false) AS all_c,
                  coalesce(ur.can_finance, false) AS fin
           FROM wb_user_roles ur WHERE ur.role IN ('editor', 'contributor', 'viewer') LOOP
    rk_g := public.wb_role_rank(u.g);
    IF u.all_c THEN INSERT INTO pg_temp.caps_bf VALUES (u.uid, 'platform', NULL, u.g, NULL, 'allow', NULL); END IF;
    IF u.fin   THEN INSERT INTO pg_temp.caps_bf VALUES (u.uid, 'platform', NULL, NULL, 'finance.read', 'allow', NULL); END IF;

    FOR o IN SELECT x.org_id, x.role FROM wb_org_access x JOIN wb_orgs og ON og.id = x.org_id AND og.deleted_at IS NULL
             WHERE x.user_id = u.uid LOOP
      r := CASE WHEN public.wb_role_rank(coalesce(o.role, u.g)) < rk_g THEN o.role ELSE u.g END;
      INSERT INTO pg_temp.caps_bf VALUES (u.uid, 'org', o.org_id, r, NULL, 'allow', NULL);
      IF u.all_c AND public.wb_role_rank(r) < rk_g THEN
        INSERT INTO pg_temp.caps_bf
        SELECT u.uid, 'org', o.org_id, NULL, c, 'deny', NULL
        FROM unnest((SELECT caps FROM wb_roles WHERE key = u.g)) c
        WHERE NOT EXISTS (SELECT 1 FROM wb_roles w WHERE w.key = r AND c = ANY (w.caps));
      END IF;
    END LOOP;

    FOR a IN SELECT x.council_id, x.role FROM wb_council_access x WHERE x.user_id = u.uid LOOP
      r := CASE WHEN public.wb_role_rank(coalesce(a.role, u.g)) < rk_g THEN a.role ELSE u.g END;
      INSERT INTO pg_temp.caps_bf VALUES (u.uid, 'council', a.council_id, r, NULL, 'allow', NULL);
      o_role := NULL;
      SELECT CASE WHEN public.wb_role_rank(coalesce(x.role, u.g)) < rk_g THEN x.role ELSE u.g END INTO o_role
      FROM wb_org_access x JOIN wb_councils c ON c.org_id = x.org_id
        JOIN wb_orgs og ON og.id = x.org_id AND og.deleted_at IS NULL
      WHERE x.user_id = u.uid AND c.id = a.council_id;
      inh := coalesce(o_role, CASE WHEN u.all_c THEN u.g END);
      IF inh IS NOT NULL AND public.wb_role_rank(inh) > public.wb_role_rank(r) THEN
        INSERT INTO pg_temp.caps_bf
        SELECT u.uid, 'council', a.council_id, NULL, c, 'deny', NULL
        FROM unnest((SELECT caps FROM wb_roles WHERE key = inh)) c
        WHERE NOT EXISTS (SELECT 1 FROM wb_roles w WHERE w.key = r AND c = ANY (w.caps));
      END IF;
      IF o_role IS NOT NULL AND u.all_c AND public.wb_role_rank(o_role) < rk_g
         AND public.wb_role_rank(r) > public.wb_role_rank(o_role) THEN
        INSERT INTO pg_temp.caps_bf VALUES (u.uid, 'council', a.council_id, r, NULL, 'allow', 'conflict');
      END IF;
    END LOOP;
  END LOOP;

  IF p_apply THEN
    DELETE FROM wb_grants gr WHERE gr.source = 'backfill';
    INSERT INTO wb_grants (user_id, scope_type, scope_id, role, cap, effect, source, reason)
    SELECT DISTINCT b.user_id, b.scope_type, b.scope_id, b.role, b.cap, b.effect, 'backfill', 'v6_79 backfill'
    FROM pg_temp.caps_bf b WHERE b.note IS NULL
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN QUERY SELECT DISTINCT b.user_id, b.scope_type, b.scope_id, b.role, b.cap, b.effect, b.note
               FROM pg_temp.caps_bf b ORDER BY 1, 2, 3, 6, 4, 5;
END $$;
REVOKE ALL ON FUNCTION public.wb_caps_backfill(boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_caps_backfill(boolean) TO authenticated;   -- الدالة تتحقق من المالك

COMMIT;
