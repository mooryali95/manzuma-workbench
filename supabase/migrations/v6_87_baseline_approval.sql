-- ═══════════════════════════════════════════════════════════════
-- v6_87_baseline_approval.sql · خطوط الأساس واللقطات، المرحلة م3 «خطوط الأساس وإعادة التأسيس» (docs/BASELINE_CONCEPT.md §7.2، §8)
--
--   1) wb_baseline: خط أساس = لقطة معتمدة لنطاق. seq يبدأ من 0 (BL0) لكل نطاق.
--      الحالات: proposed → approved | rejected؛ approved → superseded (عند اعتماد خط أحدث). خط ساري واحد لكل نطاق
--      (فهرس فريد جزئي WHERE state = 'approved'). السابق يبقى superseded وقابلاً للمقارنة.
--   2) الحارس wb_baseline_transition_guard: لا حذف، ولا تغيير لأي عمود سوى أعمدة الانتقال، وبالانتقالات المسموحة فقط.
--   3) الدوال (SECURITY DEFINER · search_path ثابت · REVOKE من public/anon · GRANT لـ authenticated · فحص داخلي):
--      wb_baseline_propose(snap_id, reason_code, reason)  ← baseline.propose على النطاق؛ السبب إلزامي؛ اللقطة سليمة البصمة
--      wb_baseline_approve(id, decision_id)               ← baseline.approve؛ يعيد التحقق من البصمة (الفشل يمنع الاعتماد)؛
--                                                          self_approved = المقترح نفسه (يُسجَّل صراحة، §8)
--      wb_baseline_reject(id, reason)                     ← baseline.approve؛ السبب إلزامي
--   4) الربط بالقرارات اختياري بقرار قائم (wb_decisions مربوط بعمل: item_id NOT NULL)؛ في نطاق «العمل» يجب أن يخص العمل نفسه،
--      وفي غيره أن يكون في مجلس النطاق. القرار المُبطَل لا يُقبل.
--   5) القراءة: RLS بـ wb_snap_can_read (v6_85)؛ لا كتابة مباشرة. التدقيق: wb_audit_row على الجدول.
--   wb_plan_set_baseline (v6_31) لا يتغير: يثبّت تواريخ مهام خطط «المخطِّط» (wb_plans) المرآة، لا نطاقات الحوكمة.
-- متكرر بأمان. يُشغَّل بعد v6_85 وv6_86.
-- التراجع (قبل وجود خطوط يُعتمد عليها):
--   DROP FUNCTION IF EXISTS public.wb_baseline_propose(uuid, text, text), public.wb_baseline_approve(uuid, text),
--     public.wb_baseline_reject(uuid, text);
--   DROP TABLE IF EXISTS public.wb_baseline;   DROP FUNCTION IF EXISTS public.wb_baseline_transition_guard();
-- ═══════════════════════════════════════════════════════════════

BEGIN;

CREATE TABLE IF NOT EXISTS public.wb_baseline (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope_type    text NOT NULL CHECK (scope_type IN ('org','council','portfolio','brand','project','phase')),
  scope_id      text NOT NULL,
  council_id    text,
  snap_id       uuid NOT NULL REFERENCES public.wb_snap(id),
  seq           int  NOT NULL CHECK (seq >= 0),
  state         text NOT NULL DEFAULT 'proposed' CHECK (state IN ('proposed','approved','rejected','superseded')),
  reason_code   text NOT NULL CHECK (reason_code IN ('initial','scope_change','council_decision','ruya_change_order','external','data_fix','other')),
  reason        text NOT NULL CHECK (length(btrim(reason)) BETWEEN 3 AND 2000),
  decision_id   text REFERENCES public.wb_decisions(id) ON DELETE RESTRICT,
  self_approved boolean,
  proposed_by   uuid NOT NULL,
  proposed_at   timestamptz NOT NULL DEFAULT now(),
  approved_by   uuid,
  approved_at   timestamptz,
  rejected_by   uuid,
  rejected_at   timestamptz,
  reject_reason text CHECK (reject_reason IS NULL OR length(btrim(reject_reason)) BETWEEN 3 AND 2000),
  superseded_by uuid REFERENCES public.wb_baseline(id),
  superseded_at timestamptz,
  UNIQUE (scope_type, scope_id, seq)
);
CREATE UNIQUE INDEX IF NOT EXISTS wb_baseline_one_active ON public.wb_baseline (scope_type, scope_id) WHERE state = 'approved';
CREATE INDEX IF NOT EXISTS wb_baseline_snap_idx ON public.wb_baseline (snap_id);

-- ─── الحارس ───
CREATE OR REPLACE FUNCTION public.wb_baseline_transition_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'خطوط الأساس لا تُحذف' USING ERRCODE = '42501'; END IF;
  IF (NEW.id, NEW.scope_type, NEW.scope_id, NEW.council_id, NEW.snap_id, NEW.seq, NEW.reason_code, NEW.reason,
      NEW.proposed_by, NEW.proposed_at)
     IS DISTINCT FROM (OLD.id, OLD.scope_type, OLD.scope_id, OLD.council_id, OLD.snap_id, OLD.seq, OLD.reason_code, OLD.reason,
      OLD.proposed_by, OLD.proposed_at) THEN
    RAISE EXCEPTION 'لا تعديل على بيانات الاقتراح' USING ERRCODE = '42501';
  END IF;
  IF NOT ((OLD.state = 'proposed' AND NEW.state IN ('approved', 'rejected'))
       OR (OLD.state = 'approved' AND NEW.state = 'superseded')) THEN
    RAISE EXCEPTION 'انتقال غير مسموح: % ← %', OLD.state, NEW.state USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.wb_baseline_transition_guard() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS wb_baseline_guard ON public.wb_baseline;
CREATE TRIGGER wb_baseline_guard BEFORE UPDATE OR DELETE ON public.wb_baseline
  FOR EACH ROW EXECUTE FUNCTION public.wb_baseline_transition_guard();
DROP TRIGGER IF EXISTS wb_baseline_no_truncate ON public.wb_baseline;
CREATE TRIGGER wb_baseline_no_truncate BEFORE TRUNCATE ON public.wb_baseline
  FOR EACH STATEMENT EXECUTE FUNCTION public.wb_snap_append_only();
DROP TRIGGER IF EXISTS wb_audit_trg ON public.wb_baseline;
CREATE TRIGGER wb_audit_trg AFTER INSERT OR UPDATE OR DELETE ON public.wb_baseline
  FOR EACH ROW EXECUTE FUNCTION public.wb_audit_row();

-- ─── القراءة ───
ALTER TABLE public.wb_baseline ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS wb_baseline_read ON public.wb_baseline;
CREATE POLICY wb_baseline_read ON public.wb_baseline FOR SELECT TO authenticated
  USING (public.wb_snap_can_read(scope_type, scope_id, council_id));
REVOKE ALL ON public.wb_baseline FROM public, anon, authenticated;
GRANT SELECT ON public.wb_baseline TO authenticated;

-- ─── الصلاحية على النطاق (المالك دائماً) ───
CREATE OR REPLACE FUNCTION public.wb_baseline_can(p_scope_type text, p_scope_id text, p_cap text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT auth.uid() IS NOT NULL AND (coalesce(public.wb_current_role() = 'owner', false)
      OR coalesce(public.wb_has_cap(p_scope_type, p_scope_id, p_cap), false));
$$;
REVOKE ALL ON FUNCTION public.wb_baseline_can(text, text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_baseline_can(text, text, text) TO authenticated;

-- ─── الاقتراح ───
CREATE OR REPLACE FUNCTION public.wb_baseline_propose(p_snap uuid, p_reason_code text, p_reason text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE s record; v_reason text := btrim(coalesce(p_reason, '')); v_seq int; v_id uuid := gen_random_uuid(); v_ver jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'تسجيل الدخول مطلوب' USING ERRCODE = '42501'; END IF;
  SELECT w.scope_type, w.scope_id, w.council_id INTO s FROM wb_snap w WHERE w.id = p_snap;
  IF NOT FOUND OR NOT public.wb_snap_can_read(s.scope_type, s.scope_id, s.council_id) THEN
    RAISE EXCEPTION 'اللقطة غير موجودة أو غير مسموحة' USING ERRCODE = '42501';
  END IF;
  IF NOT public.wb_baseline_can(s.scope_type, s.scope_id, 'baseline.propose') THEN
    RAISE EXCEPTION 'لا صلاحية لاقتراح خط أساس لهذا النطاق' USING ERRCODE = '42501';
  END IF;
  IF p_reason_code IS NULL OR p_reason_code NOT IN ('initial','scope_change','council_decision','ruya_change_order','external','data_fix','other') THEN
    RAISE EXCEPTION 'اختر سبب الاقتراح' USING ERRCODE = '22023';
  END IF;
  IF length(v_reason) < 3 THEN RAISE EXCEPTION 'اكتب سبب الاقتراح' USING ERRCODE = '22023'; END IF;
  IF length(v_reason) > 2000 THEN RAISE EXCEPTION 'السبب أطول من 2000 حرف' USING ERRCODE = '22023'; END IF;
  v_ver := public.wb_snap_verify(p_snap);
  IF NOT coalesce((v_ver ->> 'ok')::boolean, false) THEN
    RAISE EXCEPTION 'لم تُطابق بصمة اللقطة؛ لا اقتراح' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('wb_baseline:' || s.scope_type || ':' || s.scope_id, 0));
  IF EXISTS (SELECT 1 FROM wb_baseline b WHERE b.snap_id = p_snap AND b.state IN ('proposed', 'approved')) THEN
    RAISE EXCEPTION 'هذه اللقطة مقترحة أو معتمدة خطاً بالفعل' USING ERRCODE = '22023';
  END IF;
  SELECT coalesce(max(b.seq) + 1, 0) INTO v_seq FROM wb_baseline b WHERE b.scope_type = s.scope_type AND b.scope_id = s.scope_id;
  INSERT INTO wb_baseline (id, scope_type, scope_id, council_id, snap_id, seq, state, reason_code, reason, proposed_by)
  VALUES (v_id, s.scope_type, s.scope_id, s.council_id, p_snap, v_seq, 'proposed', p_reason_code, v_reason, auth.uid());
  RETURN jsonb_build_object('id', v_id, 'seq', v_seq, 'state', 'proposed');
END $$;
REVOKE ALL ON FUNCTION public.wb_baseline_propose(uuid, text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_baseline_propose(uuid, text, text) TO authenticated;

-- ─── الاعتماد ───
CREATE OR REPLACE FUNCTION public.wb_baseline_approve(p_id uuid, p_decision_id text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE b record; d record; v_prev uuid; v_ver jsonb; v_dec text := nullif(btrim(coalesce(p_decision_id, '')), '');
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'تسجيل الدخول مطلوب' USING ERRCODE = '42501'; END IF;
  SELECT * INTO b FROM wb_baseline x WHERE x.id = p_id;
  IF NOT FOUND OR NOT public.wb_snap_can_read(b.scope_type, b.scope_id, b.council_id) THEN
    RAISE EXCEPTION 'الخط غير موجود أو غير مسموح' USING ERRCODE = '42501';
  END IF;
  IF NOT public.wb_baseline_can(b.scope_type, b.scope_id, 'baseline.approve') THEN
    RAISE EXCEPTION 'لا صلاحية لاعتماد خط أساس لهذا النطاق' USING ERRCODE = '42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('wb_baseline:' || b.scope_type || ':' || b.scope_id, 0));
  SELECT * INTO b FROM wb_baseline x WHERE x.id = p_id FOR UPDATE;
  IF b.state <> 'proposed' THEN RAISE EXCEPTION 'الخط ليس مقترحاً (%)', b.state USING ERRCODE = '22023'; END IF;
  v_ver := public.wb_snap_verify(b.snap_id);
  IF NOT coalesce((v_ver ->> 'ok')::boolean, false) THEN
    RAISE EXCEPTION 'لم تُطابق بصمة اللقطة؛ لا اعتماد' USING ERRCODE = '22023';
  END IF;
  IF v_dec IS NOT NULL THEN
    SELECT x.id, x.item_id, x.council_id, x.voided_at INTO d FROM wb_decisions x WHERE x.id = v_dec;
    IF NOT FOUND OR d.voided_at IS NOT NULL THEN RAISE EXCEPTION 'القرار غير موجود أو مُبطَل' USING ERRCODE = '22023'; END IF;
    IF b.scope_type = 'project' AND d.item_id IS DISTINCT FROM b.scope_id THEN
      RAISE EXCEPTION 'القرار لا يخص هذا العمل' USING ERRCODE = '22023';
    END IF;
    IF b.scope_type IN ('council', 'portfolio') AND d.council_id IS DISTINCT FROM b.council_id THEN
      RAISE EXCEPTION 'القرار من مجلس آخر' USING ERRCODE = '22023';
    END IF;
    IF NOT coalesce(public.wb_current_role() = 'owner', false) AND NOT coalesce(public.wb_can_see_council(d.council_id), false) THEN
      RAISE EXCEPTION 'القرار غير موجود أو مُبطَل' USING ERRCODE = '22023';
    END IF;
  END IF;
  SELECT x.id INTO v_prev FROM wb_baseline x WHERE x.scope_type = b.scope_type AND x.scope_id = b.scope_id AND x.state = 'approved';
  IF v_prev IS NOT NULL THEN
    UPDATE wb_baseline SET state = 'superseded', superseded_by = p_id, superseded_at = now() WHERE id = v_prev;
  END IF;
  UPDATE wb_baseline SET state = 'approved', approved_by = auth.uid(), approved_at = now(),
         self_approved = (proposed_by = auth.uid()), decision_id = v_dec
   WHERE id = p_id;
  RETURN jsonb_build_object('id', p_id, 'state', 'approved', 'superseded', v_prev, 'self_approved', b.proposed_by = auth.uid());
END $$;
REVOKE ALL ON FUNCTION public.wb_baseline_approve(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_baseline_approve(uuid, text) TO authenticated;

-- ─── الرفض ───
CREATE OR REPLACE FUNCTION public.wb_baseline_reject(p_id uuid, p_reason text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE b record; v_reason text := btrim(coalesce(p_reason, ''));
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'تسجيل الدخول مطلوب' USING ERRCODE = '42501'; END IF;
  SELECT * INTO b FROM wb_baseline x WHERE x.id = p_id;
  IF NOT FOUND OR NOT public.wb_snap_can_read(b.scope_type, b.scope_id, b.council_id) THEN
    RAISE EXCEPTION 'الخط غير موجود أو غير مسموح' USING ERRCODE = '42501';
  END IF;
  IF NOT public.wb_baseline_can(b.scope_type, b.scope_id, 'baseline.approve') THEN
    RAISE EXCEPTION 'لا صلاحية لرفض خط أساس لهذا النطاق' USING ERRCODE = '42501';
  END IF;
  IF length(v_reason) < 3 THEN RAISE EXCEPTION 'اكتب سبب الرفض' USING ERRCODE = '22023'; END IF;
  IF length(v_reason) > 2000 THEN RAISE EXCEPTION 'السبب أطول من 2000 حرف' USING ERRCODE = '22023'; END IF;
  SELECT * INTO b FROM wb_baseline x WHERE x.id = p_id FOR UPDATE;
  IF b.state <> 'proposed' THEN RAISE EXCEPTION 'الخط ليس مقترحاً (%)', b.state USING ERRCODE = '22023'; END IF;
  UPDATE wb_baseline SET state = 'rejected', rejected_by = auth.uid(), rejected_at = now(), reject_reason = v_reason WHERE id = p_id;
  RETURN jsonb_build_object('id', p_id, 'state', 'rejected');
END $$;
REVOKE ALL ON FUNCTION public.wb_baseline_reject(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_baseline_reject(uuid, text) TO authenticated;

COMMIT;
