-- ═══════════════════════════════════════════════════════════════
-- v6.70 — «التكلفة والقيمة والمخاطر»
--   1) صلاحية «المالية»: wb_user_roles.can_finance (المالك يملكها دائماً) و wb_invites.finance.
--   2) wb_item_finance: الميزانية والصرف والقيمة (SAR فقط). لا يقرؤها ولا يكتبها إلا من يملك «المالية».
--   3) wb_finance_pct(): النسب المشتقة بلا مبالغ لكل من يرى المجلس (SECURITY DEFINER).
--   4) wb_risks: سجل المخاطر لكل عمل، بالرؤية والكتابة نفسها للعناصر، و red_since للإشعارات.
-- المتطلبات: v6_18_permissions.sql، v6_62b_roles_baseline.sql، v6_62c_council_access_closed.sql، v6_68_push.sql.
-- آمن للتكرار: IF NOT EXISTS / CREATE OR REPLACE / DROP POLICY IF EXISTS.
-- التحقق:
--   SELECT count(*) FROM wb_item_finance;            -- بلا صلاحية المالية: 0 دائماً
--   SELECT * FROM wb_finance_pct();                  -- النسب لكل من يرى المجلس
--   SELECT id, score, red_since FROM wb_risks WHERE score >= 15 AND status <> 'closed';
-- التراجع:
--   DROP TABLE IF EXISTS public.wb_risks, public.wb_item_finance;
--   DROP FUNCTION IF EXISTS public.wb_finance_pct(), public.wb_has_finance(), public.wb_has_finance_for(uuid),
--     public.wb_set_user_finance(uuid, boolean), public.wb_invite_set_finance(text, boolean);
--   ثم أعد wb_apply_invite_on_signup من v6_62c (العمودان can_finance و finance يبقيان دون ضرر).
-- ═══════════════════════════════════════════════════════════════

-- ─── 1) الصلاحية ───
ALTER TABLE public.wb_user_roles ADD COLUMN IF NOT EXISTS can_finance boolean NOT NULL DEFAULT false;
ALTER TABLE public.wb_invites    ADD COLUMN IF NOT EXISTS finance     boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.wb_has_finance()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(public.wb_current_role() = 'owner', false)
      OR coalesce((SELECT r.can_finance FROM wb_user_roles r
                    WHERE r.user_id = auth.uid() AND r.role IS DISTINCT FROM 'pending'), false);
$$;

-- توأم بمعرّف صريح (الموجز والإشعارات على الخادم)
CREATE OR REPLACE FUNCTION public.wb_has_finance_for(uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((SELECT r.role = 'owner' OR (r.can_finance AND r.role IS DISTINCT FROM 'pending')
                     FROM wb_user_roles r WHERE r.user_id = uid), false);
$$;

CREATE OR REPLACE FUNCTION public.wb_set_user_finance(target uuid, "on" boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public.wb_current_role() IS DISTINCT FROM 'owner' THEN RAISE EXCEPTION 'owner only'; END IF;
  UPDATE wb_user_roles SET can_finance = coalesce("on", false) WHERE user_id = target;
END $$;

CREATE OR REPLACE FUNCTION public.wb_invite_set_finance(p_email text, "on" boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public.wb_current_role() IS DISTINCT FROM 'owner' THEN RAISE EXCEPTION 'owner only'; END IF;
  UPDATE wb_invites SET finance = coalesce("on", false) WHERE email = lower(btrim(p_email));
END $$;

-- مُشغِّل الدعوة: نص v6_62c كما هو + نقل «المالية» من الدعوة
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
  NEW.can_finance := coalesce(inv.finance, false);                 -- v6.70
  PERFORM public.wb_apply_grants(NEW.user_id, inv.grants);
  UPDATE wb_invites SET accepted_at = now(), accepted_user = NEW.user_id WHERE email = e;
  RETURN NEW;
END $$;

-- ─── 2) المبالغ ───
CREATE TABLE IF NOT EXISTS public.wb_item_finance (
  item_id          text PRIMARY KEY REFERENCES public.wb_items(id) ON DELETE CASCADE,
  budget           numeric(16,2) CHECK (budget >= 0),
  spent            numeric(16,2) CHECK (spent >= 0),
  spent_updated_at timestamptz,
  spent_updated_by uuid,
  value_kind       text CHECK (value_kind IN ('amount', 'level')),
  value_amount     numeric(16,2) CHECK (value_amount >= 0),
  value_level      text CHECK (value_level IN ('high', 'medium', 'low')),
  kpi_name         text,
  kpi_target       numeric,
  kpi_actual       numeric,
  kpi_unit         text,
  currency         text NOT NULL DEFAULT 'SAR' CHECK (currency = 'SAR'),
  updated_at       timestamptz DEFAULT now(),
  updated_by       uuid DEFAULT auth.uid()
);
ALTER TABLE public.wb_item_finance ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wb_item_finance FROM anon, public;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wb_item_finance TO authenticated;

DROP POLICY IF EXISTS wb_fin_sel ON public.wb_item_finance;
DROP POLICY IF EXISTS wb_fin_ins ON public.wb_item_finance;
DROP POLICY IF EXISTS wb_fin_upd ON public.wb_item_finance;
DROP POLICY IF EXISTS wb_fin_del ON public.wb_item_finance;
CREATE POLICY wb_fin_sel ON public.wb_item_finance FOR SELECT TO authenticated
  USING (public.wb_has_finance() AND public.wb_can_see_council(public.wb_item_council(item_id)));
CREATE POLICY wb_fin_ins ON public.wb_item_finance FOR INSERT TO authenticated
  WITH CHECK (public.wb_has_finance() AND public.wb_council_can_write(public.wb_item_council(item_id)));
CREATE POLICY wb_fin_upd ON public.wb_item_finance FOR UPDATE TO authenticated
  USING (public.wb_has_finance() AND public.wb_council_can_write(public.wb_item_council(item_id)))
  WITH CHECK (public.wb_has_finance() AND public.wb_council_can_write(public.wb_item_council(item_id)));
CREATE POLICY wb_fin_del ON public.wb_item_finance FOR DELETE TO authenticated
  USING (public.wb_has_finance() AND public.wb_council_can_write(public.wb_item_council(item_id)));

CREATE OR REPLACE FUNCTION public.wb_fin_touch()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  me uuid := auth.uid();
BEGIN
  -- حقول التدقيق يحددها الخادم وحده: لا يُقبل ما يرسله العميل
  NEW.updated_at := now();
  NEW.updated_by := CASE WHEN me IS NOT NULL THEN me WHEN TG_OP = 'UPDATE' THEN OLD.updated_by ELSE NULL END;
  IF TG_OP = 'INSERT' THEN
    IF NEW.spent IS NOT NULL THEN
      NEW.spent_updated_at := now(); NEW.spent_updated_by := me;
    ELSE
      NEW.spent_updated_at := NULL; NEW.spent_updated_by := NULL;
    END IF;
  ELSIF NEW.spent IS DISTINCT FROM OLD.spent THEN
    NEW.spent_updated_at := now(); NEW.spent_updated_by := me;
  ELSE
    NEW.spent_updated_at := OLD.spent_updated_at; NEW.spent_updated_by := OLD.spent_updated_by;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS wb_fin_touch ON public.wb_item_finance;
CREATE TRIGGER wb_fin_touch BEFORE INSERT OR UPDATE ON public.wb_item_finance
  FOR EACH ROW EXECUTE FUNCTION public.wb_fin_touch();

-- ─── 3) النسب لكل من يرى المجلس (بلا مبالغ) ───
-- v6.70: budget_w = الميزانية ÷ أكبر ميزانية مرئية (0..1): وزن بلا مبلغ لنسبة المحفظة المرجّحة ومحور الكلفة
DROP FUNCTION IF EXISTS public.wb_finance_pct();
CREATE FUNCTION public.wb_finance_pct()
RETURNS TABLE(item_id text, spend_pct numeric, has_budget boolean, budget_w numeric, value_kind text, value_level text,
              kpi_name text, kpi_target numeric, kpi_actual numeric, kpi_unit text, spent_updated_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT f.item_id,
         CASE WHEN f.budget > 0 AND f.spent IS NOT NULL THEN round(f.spent * 100 / f.budget, 1) END,
         coalesce(f.budget > 0, false),
         CASE WHEN f.budget > 0 THEN round(f.budget / nullif(max(f.budget) OVER (), 0), 6) END,
         f.value_kind,
         CASE WHEN f.value_kind = 'level' THEN f.value_level END,
         f.kpi_name, f.kpi_target, f.kpi_actual, f.kpi_unit, f.spent_updated_at
    FROM wb_item_finance f
   WHERE public.wb_can_read() AND public.wb_can_see_council(public.wb_item_council(f.item_id));
$$;
REVOKE ALL ON FUNCTION public.wb_finance_pct() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_finance_pct() TO authenticated;
REVOKE ALL ON FUNCTION public.wb_has_finance() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_has_finance() TO authenticated;
REVOKE ALL ON FUNCTION public.wb_has_finance_for(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wb_has_finance_for(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.wb_set_user_finance(uuid, boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_set_user_finance(uuid, boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.wb_invite_set_finance(text, boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_invite_set_finance(text, boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.wb_fin_touch() FROM public, anon, authenticated;

-- ─── 4) سجل المخاطر ───
CREATE TABLE IF NOT EXISTS public.wb_risks (
  id            text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  item_id       text NOT NULL REFERENCES public.wb_items(id) ON DELETE CASCADE,
  title         text NOT NULL,
  likelihood    smallint NOT NULL CHECK (likelihood BETWEEN 1 AND 5),
  impact        smallint NOT NULL CHECK (impact BETWEEN 1 AND 5),
  score         smallint GENERATED ALWAYS AS (likelihood * impact) STORED,
  owner_name    text,
  mitigation    text,
  review_date   date,
  status        text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'treating', 'closed')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  created_by    uuid DEFAULT auth.uid(),
  updated_at    timestamptz DEFAULT now(),
  updated_by    uuid DEFAULT auth.uid(),
  red_since     timestamptz,
  deleted_at    timestamptz,
  deleted_by    text,
  deleted_batch text
);
CREATE INDEX IF NOT EXISTS wb_risks_item_idx ON public.wb_risks (item_id);
ALTER TABLE public.wb_risks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wb_risks FROM anon, public;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wb_risks TO authenticated;

DROP POLICY IF EXISTS wb_risks_sel ON public.wb_risks;
DROP POLICY IF EXISTS wb_risks_ins ON public.wb_risks;
DROP POLICY IF EXISTS wb_risks_upd ON public.wb_risks;
DROP POLICY IF EXISTS wb_risks_del ON public.wb_risks;
CREATE POLICY wb_risks_sel ON public.wb_risks FOR SELECT TO authenticated
  USING (public.wb_can_read() AND public.wb_can_see_council(public.wb_item_council(item_id)));
CREATE POLICY wb_risks_ins ON public.wb_risks FOR INSERT TO authenticated WITH CHECK (public.wb_can_write());
CREATE POLICY wb_risks_upd ON public.wb_risks FOR UPDATE TO authenticated USING (public.wb_can_write()) WITH CHECK (public.wb_can_write());
CREATE POLICY wb_risks_del ON public.wb_risks FOR DELETE TO authenticated USING (public.wb_can_write());

-- القيد المقيِّد بالمجلس (pg_temp لا يبقى بين الجلسات فيُعاد تعريفه هنا كما في v6_18)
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
  PERFORM pg_temp.wb_write_policies('wb_risks', 'public.wb_council_can_write(public.wb_item_council(item_id))');
END $$;

-- red_since: يُختم عند التحول إلى أحمر مفتوح، ويُمسح حين يزول (مطابق لـ redSinceFor في finance-model)
CREATE OR REPLACE FUNCTION public.wb_risk_touch()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  red_now boolean := (NEW.likelihood * NEW.impact) >= 15 AND NEW.status <> 'closed' AND NEW.deleted_at IS NULL;
  red_was boolean := TG_OP = 'UPDATE' AND (OLD.likelihood * OLD.impact) >= 15 AND OLD.status <> 'closed' AND OLD.deleted_at IS NULL;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    NEW.updated_at := now();
    NEW.updated_by := coalesce(auth.uid(), NEW.updated_by);
  END IF;
  IF NOT red_now THEN
    NEW.red_since := NULL;
  ELSIF NOT red_was THEN
    NEW.red_since := now();
  ELSE
    NEW.red_since := coalesce(OLD.red_since, now());
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS wb_risk_touch ON public.wb_risks;
CREATE TRIGGER wb_risk_touch BEFORE INSERT OR UPDATE ON public.wb_risks
  FOR EACH ROW EXECUTE FUNCTION public.wb_risk_touch();
REVOKE ALL ON FUNCTION public.wb_risk_touch() FROM public, anon, authenticated;
