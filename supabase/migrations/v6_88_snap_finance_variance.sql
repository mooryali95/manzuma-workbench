-- ═══════════════════════════════════════════════════════════════
-- v6_88 — خطوط الأساس م4: المالية المختومة في اللقطة والقناع وعتبات التسامح (docs/BASELINE_CONCEPT.md §4، §9)
--  • wb_snap_fin       نسخة مختومة من wb_fin_snapshot (أرقام «رؤية») لكل عمل مرتبط في اللقطة، ملحقة فقط.
--  • wb_snap_fin_seal  ختم المالية لكل لقطة: بصمة SHA-256 لأسطر «item_id:hex»، وأقدم/أحدث as_of، وعدد الصفوف.
--      منفصل عن content_hash عمداً: بصمة الحوكمة (v6_85) لا تتغير، والمالية تُتحقَّق ببصمتها.
--  • wb_snap_capture_fin(...)  غلاف wb_snap_capture: الالتقاط ثم ختم المالية في المعاملة نفسها.
--      يُختم من الخادم دائماً (SECURITY DEFINER) أياً كان الملتقِط؛ القناع عند القراءة لا عند الالتقاط.
--  • wb_snap_fin_rows(snap)    المبالغ لمن يملك «المالية» (wb_has_finance) ويقرأ اللقطة، وصفر صفوف لغيره (القناع في الخادم).
--  • wb_snap_fin_meta(snap)    بلا مبالغ: هل خُتمت مالية، وعدد الصفوف، وأقدم/أحدث as_of — لكل من يقرأ اللقطة.
--  • wb_snap_fin_verify(snap)  إعادة حساب بصمة كل صف وبصمة الختم.
--  • wb_variance_tolerance     عتبات التسامح لكل مستوى (الافتراض: أخضر ≥ 0.95، أحمر < 0.85، انزياح 10% أو 30 يوماً)؛
--      الكتابة عبر wb_variance_tolerance_set للمالك وحده.
-- لا اتصال بـ«رؤية» ولا كتابة إليها: القراءة من wb_fin_snapshot المحلي (تكتبه ruya-sync).
-- يُشغَّل بعد v6_72 وv6_85. متكرر بأمان (idempotent).
-- التراجع:
--   DROP FUNCTION IF EXISTS public.wb_snap_capture_fin(text, text, text, text), public.wb_snap_fin_rows(uuid),
--     public.wb_snap_fin_meta(uuid), public.wb_snap_fin_verify(uuid),
--     public.wb_variance_tolerance_set(text, numeric, numeric, numeric, int);
--   DROP TABLE IF EXISTS public.wb_variance_tolerance, public.wb_snap_fin_seal, public.wb_snap_fin;
-- ═══════════════════════════════════════════════════════════════

BEGIN;

-- ─── 1) الجداول ───
CREATE TABLE IF NOT EXISTS public.wb_snap_fin (
  snap_id    uuid NOT NULL REFERENCES public.wb_snap(id),
  item_id    text NOT NULL,                       -- بلا مفتاح أجنبي إلى wb_items: تبقى المالية المختومة لما حُذف
  council_id text,
  as_of      timestamptz NOT NULL,
  row_hash   bytea NOT NULL CHECK (octet_length(row_hash) = 32),
  data       jsonb NOT NULL,
  PRIMARY KEY (snap_id, item_id)
);

CREATE TABLE IF NOT EXISTS public.wb_snap_fin_seal (
  snap_id   uuid PRIMARY KEY REFERENCES public.wb_snap(id),
  fin_hash  bytea NOT NULL CHECK (octet_length(fin_hash) = 32),
  n         int NOT NULL CHECK (n >= 0),
  as_of_min timestamptz,
  as_of_max timestamptz,
  sealed_at timestamptz NOT NULL DEFAULT now()
);

-- ملحقة فقط (حارس v6_85)
DROP TRIGGER IF EXISTS wb_snap_fin_ro ON public.wb_snap_fin;
CREATE TRIGGER wb_snap_fin_ro BEFORE UPDATE OR DELETE ON public.wb_snap_fin
  FOR EACH ROW EXECUTE FUNCTION public.wb_snap_append_only();
DROP TRIGGER IF EXISTS wb_snap_fin_no_truncate ON public.wb_snap_fin;
CREATE TRIGGER wb_snap_fin_no_truncate BEFORE TRUNCATE ON public.wb_snap_fin
  FOR EACH STATEMENT EXECUTE FUNCTION public.wb_snap_append_only();
DROP TRIGGER IF EXISTS wb_snap_fin_seal_ro ON public.wb_snap_fin_seal;
CREATE TRIGGER wb_snap_fin_seal_ro BEFORE UPDATE OR DELETE ON public.wb_snap_fin_seal
  FOR EACH ROW EXECUTE FUNCTION public.wb_snap_append_only();
DROP TRIGGER IF EXISTS wb_snap_fin_seal_no_truncate ON public.wb_snap_fin_seal;
CREATE TRIGGER wb_snap_fin_seal_no_truncate BEFORE TRUNCATE ON public.wb_snap_fin_seal
  FOR EACH STATEMENT EXECUTE FUNCTION public.wb_snap_append_only();

-- لا قراءة مباشرة: عبر الدوال وحدها (القناع في الخادم)
ALTER TABLE public.wb_snap_fin      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wb_snap_fin_seal ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wb_snap_fin, public.wb_snap_fin_seal FROM public, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.wb_variance_tolerance (
  level      text PRIMARY KEY CHECK (level IN ('org', 'council', 'portfolio', 'project')),
  green      numeric(4,3) NOT NULL CHECK (green > 0 AND green <= 1.5),
  red        numeric(4,3) NOT NULL CHECK (red > 0),
  slip_pct   numeric(5,2) NOT NULL CHECK (slip_pct > 0 AND slip_pct <= 100),
  slip_days  int NOT NULL CHECK (slip_days BETWEEN 1 AND 365),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  CHECK (red < green)
);
INSERT INTO public.wb_variance_tolerance (level, green, red, slip_pct, slip_days) VALUES
  ('org', 0.95, 0.85, 10, 30), ('council', 0.95, 0.85, 10, 30),
  ('portfolio', 0.95, 0.85, 10, 30), ('project', 0.95, 0.85, 10, 30)
ON CONFLICT (level) DO NOTHING;
ALTER TABLE public.wb_variance_tolerance ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wb_variance_tolerance FROM public, anon, authenticated;
GRANT SELECT ON public.wb_variance_tolerance TO authenticated;
DROP POLICY IF EXISTS wb_variance_tolerance_read ON public.wb_variance_tolerance;
CREATE POLICY wb_variance_tolerance_read ON public.wb_variance_tolerance FOR SELECT TO authenticated USING (true);

-- ─── 2) الالتقاط مع ختم المالية ───
CREATE OR REPLACE FUNCTION public.wb_snap_capture_fin(p_scope_type text, p_scope_id text, p_name text, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp SET timezone = 'UTC' AS $$
DECLARE v jsonb; v_id uuid; v_n int; v_hash bytea; v_min timestamptz; v_max timestamptz;
BEGIN
  v := public.wb_snap_capture(p_scope_type, p_scope_id, p_name, p_note);   -- يتحقق من القدرة والنطاق
  v_id := (v ->> 'id')::uuid;

  INSERT INTO wb_snap_fin (snap_id, item_id, council_id, as_of, row_hash, data)
  SELECT v_id, m.row_id, m.council_id, f.as_of, extensions.digest(convert_to(d.data::text, 'UTF8'), 'sha256'), d.data
  FROM wb_snap_member m
  JOIN wb_fin_snapshot f ON f.item_id::text = m.row_id
  JOIN wb_finance_links l ON l.item_id = f.item_id AND l.status = 'linked' AND l.ruya_project_id = f.ruya_project_id
  CROSS JOIN LATERAL (SELECT jsonb_build_object(
      'item_id', f.item_id::text, 'ruya_project_id', f.ruya_project_id, 'currency', f.currency,
      'contract_value', f.contract_value, 'effective_contract_value', f.effective_contract_value,
      'bac', f.bac, 'counted_expenses', f.counted_expenses, 'pv', f.pv, 'ev', f.ev, 'cpi', f.cpi, 'eac', f.eac,
      'data_quality_flags', to_jsonb(f.data_quality_flags), 'as_of', f.as_of, 'computed_at', f.computed_at) AS data) d
  WHERE m.snap_id = v_id AND m.entity = 'item';

  SELECT count(*), min(x.as_of), max(x.as_of),
         extensions.digest(convert_to(coalesce(string_agg(x.item_id || ':' || encode(x.row_hash, 'hex'), E'\n'
                             ORDER BY x.item_id COLLATE "C"), ''), 'UTF8'), 'sha256')
    INTO v_n, v_min, v_max, v_hash FROM wb_snap_fin x WHERE x.snap_id = v_id;
  INSERT INTO wb_snap_fin_seal (snap_id, fin_hash, n, as_of_min, as_of_max) VALUES (v_id, v_hash, v_n, v_min, v_max);

  RETURN v || jsonb_build_object('fin_rows', v_n, 'fin_as_of_min', v_min, 'fin_as_of_max', v_max);
END $$;
REVOKE ALL ON FUNCTION public.wb_snap_capture_fin(text, text, text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_snap_capture_fin(text, text, text, text) TO authenticated;   -- wb_snap_capture يتحقق

-- ─── 3) القراءة مع القناع ───
-- اللقطة غير الموجودة وغير المسموحة بالرسالة نفسها؛ بلا «المالية»: صفر صفوف (لا خطأ، لا كشف للمبالغ)
CREATE OR REPLACE FUNCTION public.wb_snap_fin_rows(p_snap_id uuid)
RETURNS TABLE (item_id text, as_of timestamptz, row_hash text, data jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
#variable_conflict use_column
DECLARE s record; v_owner boolean := coalesce(public.wb_current_role() = 'owner', false);
BEGIN
  SELECT w.scope_type, w.scope_id, w.council_id INTO s FROM wb_snap w WHERE w.id = p_snap_id;
  IF NOT FOUND OR NOT public.wb_snap_can_read(s.scope_type, s.scope_id, s.council_id) THEN
    RAISE EXCEPTION 'اللقطة غير موجودة أو غير مسموحة' USING ERRCODE = '42501';
  END IF;
  IF NOT coalesce(public.wb_has_finance(), false) THEN RETURN; END IF;
  RETURN QUERY
  SELECT f.item_id, f.as_of, encode(f.row_hash, 'hex'), f.data
  FROM wb_snap_fin f
  WHERE f.snap_id = p_snap_id
    AND (v_owner OR f.council_id IS NULL OR coalesce(public.wb_can_see_council(f.council_id), false))
  ORDER BY f.item_id COLLATE "C";
END $$;
REVOKE ALL ON FUNCTION public.wb_snap_fin_rows(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_snap_fin_rows(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.wb_snap_fin_meta(p_snap_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE s record; x record;
BEGIN
  SELECT w.scope_type, w.scope_id, w.council_id INTO s FROM wb_snap w WHERE w.id = p_snap_id;
  IF NOT FOUND OR NOT public.wb_snap_can_read(s.scope_type, s.scope_id, s.council_id) THEN
    RAISE EXCEPTION 'اللقطة غير موجودة أو غير مسموحة' USING ERRCODE = '42501';
  END IF;
  SELECT z.n, z.as_of_min, z.as_of_max, z.sealed_at INTO x FROM wb_snap_fin_seal z WHERE z.snap_id = p_snap_id;
  RETURN jsonb_build_object('sealed', FOUND, 'n', coalesce(x.n, 0), 'as_of_min', x.as_of_min, 'as_of_max', x.as_of_max,
    'can_finance', coalesce(public.wb_has_finance(), false));
END $$;
REVOKE ALL ON FUNCTION public.wb_snap_fin_meta(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_snap_fin_meta(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.wb_snap_fin_verify(p_snap_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE s record; z record; v_rows int; v_bad int; v_root bytea;
BEGIN
  SELECT w.scope_type, w.scope_id, w.council_id INTO s FROM wb_snap w WHERE w.id = p_snap_id;
  IF NOT FOUND OR NOT public.wb_snap_can_read(s.scope_type, s.scope_id, s.council_id) THEN
    RAISE EXCEPTION 'اللقطة غير موجودة أو غير مسموحة' USING ERRCODE = '42501';
  END IF;
  SELECT q.fin_hash, q.n INTO z FROM wb_snap_fin_seal q WHERE q.snap_id = p_snap_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('sealed', false, 'ok', null); END IF;
  SELECT count(*),
         count(*) FILTER (WHERE extensions.digest(convert_to(f.data::text, 'UTF8'), 'sha256') IS DISTINCT FROM f.row_hash),
         extensions.digest(convert_to(coalesce(string_agg(f.item_id || ':' || encode(f.row_hash, 'hex'), E'\n'
                             ORDER BY f.item_id COLLATE "C"), ''), 'UTF8'), 'sha256')
    INTO v_rows, v_bad, v_root FROM wb_snap_fin f WHERE f.snap_id = p_snap_id;
  RETURN jsonb_build_object('sealed', true, 'ok', v_bad = 0 AND v_root = z.fin_hash AND v_rows = z.n,
    'rows', v_rows, 'bad_rows', v_bad, 'root_ok', v_root = z.fin_hash, 'count_ok', v_rows = z.n);
END $$;
REVOKE ALL ON FUNCTION public.wb_snap_fin_verify(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_snap_fin_verify(uuid) TO authenticated;

-- ─── 4) عتبات التسامح: المالك وحده ───
CREATE OR REPLACE FUNCTION public.wb_variance_tolerance_set(p_level text, p_green numeric, p_red numeric, p_slip_pct numeric, p_slip_days int)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT coalesce(public.wb_current_role() = 'owner', false) THEN
    RAISE EXCEPTION 'تعديل العتبات للمالك وحده' USING ERRCODE = '42501';
  END IF;
  IF p_level IS NULL OR p_level NOT IN ('org', 'council', 'portfolio', 'project') THEN
    RAISE EXCEPTION 'مستوى غير معروف' USING ERRCODE = '22023';
  END IF;
  IF p_green IS NULL OR p_red IS NULL OR p_red <= 0 OR p_green > 1.5 OR p_red >= p_green THEN
    RAISE EXCEPTION 'العتبة الحمراء يجب أن تكون أصغر من الخضراء' USING ERRCODE = '22023';
  END IF;
  IF p_slip_pct IS NULL OR p_slip_pct <= 0 OR p_slip_pct > 100 OR p_slip_days IS NULL OR p_slip_days NOT BETWEEN 1 AND 365 THEN
    RAISE EXCEPTION 'حد الانزياح خارج المدى' USING ERRCODE = '22023';
  END IF;
  UPDATE wb_variance_tolerance SET green = p_green, red = p_red, slip_pct = p_slip_pct, slip_days = p_slip_days,
    updated_at = now(), updated_by = auth.uid() WHERE level = p_level;
  RETURN jsonb_build_object('level', p_level, 'green', p_green, 'red', p_red, 'slip_pct', p_slip_pct, 'slip_days', p_slip_days);
END $$;
REVOKE ALL ON FUNCTION public.wb_variance_tolerance_set(text, numeric, numeric, numeric, int) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_variance_tolerance_set(text, numeric, numeric, numeric, int) TO authenticated;

COMMIT;
