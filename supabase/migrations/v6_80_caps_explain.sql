-- ═══════════════════════════════════════════════════════════════
-- v6_80_caps_explain.sql · مركز الصلاحيات، المرحلة 4 في وضع الظل
--
-- واجهة المالك لتبويب «الصلاحيات» في #admin. المنح ما زالت لا تتحكم في الوصول:
-- لا تُمس wb_can_write ولا wb_can_see_council ولا wb_has_finance ولا أي سياسة.
--   1) wb_grant_log.reason: سبب كل تغيير (يُختم من الجلسة عبر wb.grant_reason).
--   2) wb_scope_descend: النطاق وما تحته (الكيان ← مجالسه ← محافظها؛ المنصة ← الكل). داخلية.
--   3) wb_explain_cap(uid, scope_type, scope_id, cap): سلسلة القرار «لماذا يرى هذا؟» (للمالك):
--      لكل منحة على السلسلة تغطي القدرة أو القراءة صفٌّ بعمقها، ثم صف القرار (depth = -1).
--      الحكم من wb_has_cap_for نفسها (لا منطق مكرر)، والصفوف من wb_scope_chain.
--   4) wb_grant_apply(jsonb): التحقق والكتابة المشتركة (داخلية): السبب مطلوب، ولا grant/admin.data
--      ولا دور owner، ولا منحة للمالك، والانتهاء في المستقبل.
--   5) wb_grants_preview(jsonb): فرق القدرات الفعلية لكل (مستخدم × نطاق وما تحته × قدرة) دون كتابة:
--      يطبّق التغييرات داخل نقطة حفظ ويحسب بـ wb_has_cap_for ثم يتراجع عنها.
--   6) wb_grant_set(...): الكتابة للمالك وحده، تُسجَّل في wb_grant_log بالمشغّل القائم مع السبب.
-- p_scope_id نصّي كما في wb_grants.scope_id وwb_scope_chain (المعرّفات نصية في المخطط).
-- مرآة المنطق: js/caps-model.js (explainRows · validateChange · previewChanges · descendants).
-- متكرر بأمان. يُشغَّل بعد v6_79.
-- التراجع:
--   DROP FUNCTION IF EXISTS public.wb_grant_set(text, bigint, uuid, text, text, text, text, text, timestamptz, text),
--     public.wb_grants_preview(jsonb), public.wb_grant_apply(jsonb), public.wb_explain_cap(uuid, text, text, text),
--     public.wb_scope_descend(text, text);
--   ALTER TABLE public.wb_grant_log DROP COLUMN IF EXISTS reason;  (ثم أعد wb_grants_log_trg من v6_79)
-- ═══════════════════════════════════════════════════════════════

BEGIN;

-- ─── 1) سبب التغيير في السجل ───
ALTER TABLE public.wb_grant_log ADD COLUMN IF NOT EXISTS reason text;

CREATE OR REPLACE FUNCTION public.wb_grants_log_trg()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record := CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
BEGIN
  INSERT INTO wb_grant_log (actor, grant_id, user_id, scope_type, scope_id, op, before, after, reason)
  VALUES (auth.uid(), r.id, r.user_id, r.scope_type, r.scope_id,
          CASE TG_OP WHEN 'INSERT' THEN 'grant' WHEN 'UPDATE' THEN 'change' ELSE 'revoke' END,
          CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END,
          CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END,
          nullif(current_setting('wb.grant_reason', true), ''));
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.wb_grants_log_trg() FROM public, anon, authenticated;

-- ─── 2) النطاق وما تحته ───
CREATE OR REPLACE FUNCTION public.wb_scope_descend(p_scope_type text, p_scope_id text)
RETURNS TABLE (scope_type text, scope_id text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_scope_type, CASE WHEN p_scope_type = 'platform' THEN NULL ELSE p_scope_id END
  UNION ALL
  SELECT 'org', g.id::text FROM wb_orgs g
   WHERE p_scope_type = 'platform' AND g.deleted_at IS NULL
  UNION ALL
  SELECT 'council', c.id::text FROM wb_councils c
   WHERE p_scope_type = 'platform' OR (p_scope_type = 'org' AND c.org_id::text = p_scope_id)
  UNION ALL
  SELECT 'portfolio', p.id::text FROM wb_portfolios p JOIN wb_councils c ON c.id::text = p.council_id::text
   WHERE p_scope_type = 'platform' OR (p_scope_type = 'org' AND c.org_id::text = p_scope_id)
      OR (p_scope_type = 'council' AND c.id::text = p_scope_id);
$$;
REVOKE ALL ON FUNCTION public.wb_scope_descend(text, text) FROM public, anon, authenticated;

-- ─── 3) «لماذا يرى هذا؟» ───
CREATE OR REPLACE FUNCTION public.wb_explain_cap(p_user uuid, p_scope_type text, p_scope_id text, p_cap text)
RETURNS TABLE (depth int, scope_type text, scope_id text, grant_id bigint, role text, cap text, effect text,
               expires_at timestamptz, reason text, granted_by uuid, created_at timestamptz, active boolean, covers text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$   -- VOLATILE: جدول مؤقت
#variable_conflict use_column
DECLARE g text; ok boolean; code text;
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(public.wb_is_admin(), false) THEN RAISE EXCEPTION 'owner only'; END IF;
  IF p_cap IS NULL OR p_scope_type IS NULL OR p_scope_type NOT IN ('platform', 'org', 'council', 'portfolio', 'project')
     OR NOT EXISTS (SELECT 1 FROM wb_roles WHERE key = 'owner' AND p_cap = ANY (caps)) THEN
    RAISE EXCEPTION 'نطاق أو قدرة غير معروفة';
  END IF;

  CREATE TEMP TABLE IF NOT EXISTS pg_temp.caps_ex (depth int, scope_type text, scope_id text, grant_id bigint, role text,
    cap text, effect text, expires_at timestamptz, reason text, granted_by uuid, created_at timestamptz,
    active boolean, covers text) ON COMMIT DROP;
  TRUNCATE pg_temp.caps_ex;
  INSERT INTO pg_temp.caps_ex
  SELECT (ch.n - 1)::int, ch.st, ch.sid, gr.id, gr.role, gr.cap, gr.effect, gr.expires_at, gr.reason, gr.granted_by,
         gr.created_at, (gr.expires_at IS NULL OR gr.expires_at > now()),
         CASE WHEN p_cap = ANY (x.caps) AND 'read' = ANY (x.caps) THEN 'both'
              WHEN p_cap = ANY (x.caps) THEN 'cap' ELSE 'read' END
  FROM public.wb_scope_chain(p_scope_type, p_scope_id) WITH ORDINALITY AS ch(st, sid, n)
  JOIN wb_grants gr ON gr.user_id = p_user AND gr.scope_type = ch.st AND gr.scope_id IS NOT DISTINCT FROM ch.sid
  LEFT JOIN wb_roles ro ON ro.key = gr.role
  CROSS JOIN LATERAL (SELECT CASE WHEN gr.cap IS NOT NULL THEN ARRAY[gr.cap] ELSE ro.caps END AS caps) x
  WHERE p_cap = ANY (x.caps) OR 'read' = ANY (x.caps);

  -- الحكم من الدالة المركزية نفسها؛ والرمز يشرحه فقط
  SELECT r.role INTO g FROM wb_user_roles r WHERE r.user_id = p_user;
  ok := public.wb_has_cap_for(p_user, p_scope_type, p_scope_id, p_cap);
  code := CASE
    WHEN g IS NULL OR g = 'pending' THEN 'pending'
    WHEN g = 'owner' THEN 'owner'
    WHEN ok THEN 'allowed'
    WHEN EXISTS (SELECT 1 FROM pg_temp.caps_ex e WHERE e.active AND e.effect = 'deny') THEN 'denied'
    WHEN NOT EXISTS (SELECT 1 FROM pg_temp.caps_ex e WHERE e.active AND e.effect = 'allow' AND e.covers IN ('cap', 'both')) THEN 'no-grant'
    ELSE 'no-read' END;

  RETURN QUERY SELECT * FROM pg_temp.caps_ex e ORDER BY e.depth, e.grant_id;
  RETURN QUERY SELECT -1, 'decision'::text, code, NULL::bigint, g, p_cap,
    CASE WHEN ok THEN 'allow' ELSE 'deny' END, NULL::timestamptz, code, NULL::uuid, NULL::timestamptz, ok, NULL::text;
END $$;
REVOKE ALL ON FUNCTION public.wb_explain_cap(uuid, text, text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_explain_cap(uuid, text, text, text) TO authenticated;   -- تتحقق من المالك

-- ─── 4) التحقق والكتابة المشتركة (داخلية) ───
-- p: { op: grant|change|revoke, id, user_id, scope_type, scope_id, role, cap, effect, expires_at, reason }
CREATE OR REPLACE FUNCTION public.wb_grant_apply(p jsonb)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  op text := p->>'op';
  rsn text := btrim(coalesce(p->>'reason', ''));
  cur wb_grants%ROWTYPE;
  v_user uuid; v_st text; v_sid text; v_role text; v_cap text; v_eff text; v_exp timestamptz;
  tr text; new_id bigint;
BEGIN
  IF op IS NULL OR op NOT IN ('grant', 'change', 'revoke') THEN RAISE EXCEPTION 'عملية غير معروفة'; END IF;
  IF rsn = '' THEN RAISE EXCEPTION 'السبب مطلوب'; END IF;
  IF op <> 'grant' THEN
    SELECT * INTO cur FROM wb_grants WHERE id = (p->>'id')::bigint;
    IF NOT FOUND THEN RAISE EXCEPTION 'المنحة غير موجودة'; END IF;
  END IF;
  PERFORM set_config('wb.grant_reason', rsn, true);

  IF op = 'revoke' THEN
    DELETE FROM wb_grants WHERE id = cur.id;
    RETURN cur.id;
  END IF;

  IF op = 'grant' THEN
    v_user := (p->>'user_id')::uuid; v_st := p->>'scope_type';
    v_sid := CASE WHEN v_st = 'platform' THEN NULL ELSE nullif(p->>'scope_id', '') END;
    v_role := nullif(p->>'role', ''); v_cap := nullif(p->>'cap', '');
    v_eff := coalesce(nullif(p->>'effect', ''), 'allow');
    v_exp := nullif(p->>'expires_at', '')::timestamptz;
  ELSE
    v_user := cur.user_id; v_st := cur.scope_type; v_sid := cur.scope_id;
    v_role := cur.role; v_cap := cur.cap; v_eff := cur.effect; v_exp := cur.expires_at;
    IF nullif(p->>'role', '') IS NOT NULL THEN v_role := p->>'role'; v_cap := NULL; END IF;
    IF nullif(p->>'cap', '') IS NOT NULL THEN v_cap := p->>'cap'; v_role := NULL; END IF;
    IF nullif(p->>'effect', '') IS NOT NULL THEN v_eff := p->>'effect'; END IF;
    IF p ? 'expires_at' THEN v_exp := nullif(p->>'expires_at', '')::timestamptz; END IF;
  END IF;

  SELECT r.role INTO tr FROM wb_user_roles r WHERE r.user_id = v_user;
  IF tr IS NULL THEN RAISE EXCEPTION 'المستخدم غير موجود'; END IF;
  IF tr = 'owner' THEN RAISE EXCEPTION 'المالك يملك كل القدرات؛ لا منحة له'; END IF;
  IF v_st IS NULL OR v_st NOT IN ('platform', 'org', 'council', 'portfolio', 'project') THEN RAISE EXCEPTION 'نطاق غير معروف'; END IF;
  IF (v_st = 'platform') <> (v_sid IS NULL) THEN RAISE EXCEPTION 'النطاق غير مكتمل'; END IF;
  IF num_nonnulls(v_role, v_cap) <> 1 THEN RAISE EXCEPTION 'اختر دوراً أو قدرة واحدة'; END IF;
  IF v_role = 'owner' OR v_cap IN ('grant', 'admin.data') THEN RAISE EXCEPTION 'منح الصلاحيات وإدارة البيانات للمالك وحده'; END IF;
  IF v_cap IS NOT NULL AND NOT EXISTS (SELECT 1 FROM wb_roles WHERE key = 'owner' AND v_cap = ANY (caps)) THEN RAISE EXCEPTION 'قدرة غير معروفة'; END IF;
  IF v_role IS NOT NULL AND NOT EXISTS (SELECT 1 FROM wb_roles WHERE key = v_role AND grantable) THEN RAISE EXCEPTION 'دور غير معروف'; END IF;
  IF v_eff NOT IN ('allow', 'deny') THEN RAISE EXCEPTION 'أثر غير معروف'; END IF;
  IF v_exp IS NOT NULL AND v_exp <= now() THEN RAISE EXCEPTION 'تاريخ الانتهاء يجب أن يكون في المستقبل'; END IF;

  IF op = 'grant' THEN
    INSERT INTO wb_grants (user_id, scope_type, scope_id, role, cap, effect, expires_at, source, reason)
    VALUES (v_user, v_st, v_sid, v_role, v_cap, v_eff, v_exp, 'manual', rsn)
    RETURNING id INTO new_id;
    RETURN new_id;
  END IF;
  UPDATE wb_grants SET role = v_role, cap = v_cap, effect = v_eff, expires_at = v_exp, reason = rsn WHERE id = cur.id;
  RETURN cur.id;
END $$;
REVOKE ALL ON FUNCTION public.wb_grant_apply(jsonb) FROM public, anon, authenticated;

-- ─── 5) المعاينة دون كتابة ───
CREATE OR REPLACE FUNCTION public.wb_grants_preview(p_changes jsonb)
RETURNS TABLE (user_id uuid, scope_type text, scope_id text, cap text, before boolean, after boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE ch jsonb; res jsonb := '[]'::jsonb; u uuid; st text; sid text;
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(public.wb_is_admin(), false) THEN RAISE EXCEPTION 'owner only'; END IF;
  IF jsonb_typeof(p_changes) <> 'array' THEN RAISE EXCEPTION 'التغييرات يجب أن تكون مصفوفة'; END IF;
  IF jsonb_array_length(p_changes) > 50 THEN RAISE EXCEPTION 'تغييرات كثيرة في معاينة واحدة'; END IF;

  CREATE TEMP TABLE IF NOT EXISTS pg_temp.gp_before (user_id uuid, scope_type text, scope_id text, cap text, v boolean) ON COMMIT DROP;
  TRUNCATE pg_temp.gp_before;
  FOR ch IN SELECT * FROM jsonb_array_elements(p_changes) LOOP
    IF ch->>'op' = 'grant' THEN
      u := (ch->>'user_id')::uuid; st := ch->>'scope_type'; sid := nullif(ch->>'scope_id', '');
    ELSE
      SELECT g.user_id, g.scope_type, g.scope_id INTO u, st, sid FROM wb_grants g WHERE g.id = (ch->>'id')::bigint;
    END IF;
    IF u IS NULL OR st IS NULL THEN CONTINUE; END IF;
    INSERT INTO pg_temp.gp_before
    SELECT u, d.scope_type, d.scope_id, c.cap, public.wb_has_cap_for(u, d.scope_type, d.scope_id, c.cap)
    FROM public.wb_scope_descend(st, sid) d
    CROSS JOIN unnest((SELECT caps FROM wb_roles WHERE key = 'owner')) AS c(cap)
    WHERE NOT EXISTS (SELECT 1 FROM pg_temp.gp_before b WHERE b.user_id = u AND b.scope_type = d.scope_type
                        AND b.scope_id IS NOT DISTINCT FROM d.scope_id AND b.cap = c.cap);
  END LOOP;

  -- التطبيق داخل نقطة حفظ ثم التراجع: الحساب بالدالة المركزية نفسها، ولا يبقى أثر ولا سجل
  BEGIN
    FOR ch IN SELECT * FROM jsonb_array_elements(p_changes) LOOP
      PERFORM public.wb_grant_apply(ch);
    END LOOP;
    SELECT coalesce(jsonb_agg(jsonb_build_object('user_id', b.user_id, 'scope_type', b.scope_type, 'scope_id', b.scope_id,
             'cap', b.cap, 'before', b.v, 'after', NOT b.v)), '[]'::jsonb)
      INTO res
      FROM pg_temp.gp_before b
     WHERE public.wb_has_cap_for(b.user_id, b.scope_type, b.scope_id, b.cap) IS DISTINCT FROM b.v;
    RAISE EXCEPTION 'wb_preview_rollback';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'wb_preview_rollback' THEN RAISE; END IF;
  END;

  RETURN QUERY SELECT x.user_id, x.scope_type, x.scope_id, x.cap, x.before, x.after
    FROM jsonb_to_recordset(res) AS x(user_id uuid, scope_type text, scope_id text, cap text, before boolean, after boolean);
END $$;
REVOKE ALL ON FUNCTION public.wb_grants_preview(jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_grants_preview(jsonb) TO authenticated;   -- تتحقق من المالك

-- ─── 6) الكتابة للمالك ───
CREATE OR REPLACE FUNCTION public.wb_grant_set(p_op text, p_id bigint DEFAULT NULL, p_user uuid DEFAULT NULL,
  p_scope_type text DEFAULT NULL, p_scope_id text DEFAULT NULL, p_role text DEFAULT NULL, p_cap text DEFAULT NULL,
  p_effect text DEFAULT NULL, p_expires_at timestamptz DEFAULT NULL, p_reason text DEFAULT NULL)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(public.wb_is_admin(), false) THEN RAISE EXCEPTION 'owner only'; END IF;
  p := jsonb_strip_nulls(jsonb_build_object('op', p_op, 'id', p_id, 'user_id', p_user, 'scope_type', p_scope_type,
         'scope_id', p_scope_id, 'role', p_role, 'cap', p_cap, 'effect', p_effect, 'reason', p_reason));
  -- الانتهاء صراحةً (حتى الفارغ) كي يمحو التعديلُ انتهاءً سابقاً
  p := p || jsonb_build_object('expires_at', p_expires_at);
  RETURN public.wb_grant_apply(p);
END $$;
REVOKE ALL ON FUNCTION public.wb_grant_set(text, bigint, uuid, text, text, text, text, text, timestamptz, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_grant_set(text, bigint, uuid, text, text, text, text, text, timestamptz, text) TO authenticated;

COMMIT;
