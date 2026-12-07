-- ═══════════════════════════════════════════════════════════════
-- v6_91 — خطوط الأساس م7: إغلاق المسار (docs/BASELINE_CONCEPT.md §14)
--  1) إزالة wb_baselines القديم بعد ترحيله (م6): يتوقف إن وُجد فيه صف، ولا يحذف شيئاً.
--     تُزال معه wb_snap_import_legacy ومساعداتها التي لا تعمل إلا عليه.
--  2) ختم حكم الصحة في اللقطة: wb_snap_health (حكم لكل عمل) وwb_snap_health_seal (رأس الختم).
--     الحكم (itemHealthStatus) يُحسب في العميل من الخطة وPlanner، فلا يعاد بناؤه في الخادم بأمانة؛
--     لذا يختمه العميل مرة واحدة لكل لقطة خلال 36 ساعة من التقاطها، ويُسجَّل وقت الختم صراحة.
--     الحكم بلا مبالغ، فيقرؤه كل من يرى المجلس.
--  3) wb_snap_health_prev: آخر ختم لكل مجلس قرب وقت معطى (لأسهم «متأخر» و«معرّض للخطر» في اللوحة).
-- إلحاق فقط، وكل الكتابة عبر الدوال.
-- التراجع:
--   DROP FUNCTION IF EXISTS public.wb_snap_health_prev(timestamptz, int);
--   DROP FUNCTION IF EXISTS public.wb_snap_seal_health(uuid, jsonb, text);
--   DROP TABLE IF EXISTS public.wb_snap_health, public.wb_snap_health_seal;
--   (wb_baselines لا يُستعاد؛ كان فارغاً عند الإزالة)
-- ═══════════════════════════════════════════════════════════════

BEGIN;

-- ─── 1) إزالة wb_baselines ───
DO $$
DECLARE v_has boolean := false;
BEGIN
  IF to_regclass('public.wb_baselines') IS NOT NULL THEN   -- ديناميكي: الجدول قد يكون أُزيل (إعادة التشغيل آمنة)
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.wb_baselines)' INTO v_has;
  END IF;
  IF v_has THEN
    RAISE EXCEPTION 'wb_baselines ليس فارغاً: رحّله أولاً بـ SELECT wb_snap_import_legacy(); ثم احذف صفوفه بعد المراجعة';
  END IF;
END $$;

DROP FUNCTION IF EXISTS public.wb_snap_import_legacy();
DROP FUNCTION IF EXISTS public.wb_snap_legacy_fill(jsonb, text, text);
DROP FUNCTION IF EXISTS public.wb_snap_legacy_row(jsonb);
DROP FUNCTION IF EXISTS public.wb_snap_commit_tmp(text, text, text, text, text, jsonb, text, text, uuid, timestamptz, timestamptz);
DROP TABLE IF EXISTS public.wb_baselines;

-- ─── 2) ختم الحكم ───
CREATE TABLE IF NOT EXISTS public.wb_snap_health (
  snap_id    uuid NOT NULL REFERENCES public.wb_snap(id),
  item_id    text NOT NULL,
  council_id text,
  verdict    text NOT NULL CHECK (verdict IN ('late', 'at_risk', 'on_track', 'noplan', 'paused')),
  PRIMARY KEY (snap_id, item_id)
);

CREATE TABLE IF NOT EXISTS public.wb_snap_health_seal (
  snap_id   uuid PRIMARY KEY REFERENCES public.wb_snap(id),
  n         int NOT NULL CHECK (n >= 0),
  rule      text NOT NULL,                     -- إصدار قاعدة الحكم في العميل (APP.health)
  sealed_by uuid,
  sealed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS wb_snap_health_seal_at_idx ON public.wb_snap_health_seal (sealed_at);

DROP TRIGGER IF EXISTS wb_snap_health_ro ON public.wb_snap_health;
CREATE TRIGGER wb_snap_health_ro BEFORE UPDATE OR DELETE ON public.wb_snap_health
  FOR EACH ROW EXECUTE FUNCTION public.wb_snap_append_only();
DROP TRIGGER IF EXISTS wb_snap_health_no_truncate ON public.wb_snap_health;
CREATE TRIGGER wb_snap_health_no_truncate BEFORE TRUNCATE ON public.wb_snap_health
  FOR EACH STATEMENT EXECUTE FUNCTION public.wb_snap_append_only();
DROP TRIGGER IF EXISTS wb_snap_health_seal_ro ON public.wb_snap_health_seal;
CREATE TRIGGER wb_snap_health_seal_ro BEFORE UPDATE OR DELETE ON public.wb_snap_health_seal
  FOR EACH ROW EXECUTE FUNCTION public.wb_snap_append_only();
DROP TRIGGER IF EXISTS wb_snap_health_seal_no_truncate ON public.wb_snap_health_seal;
CREATE TRIGGER wb_snap_health_seal_no_truncate BEFORE TRUNCATE ON public.wb_snap_health_seal
  FOR EACH STATEMENT EXECUTE FUNCTION public.wb_snap_append_only();

ALTER TABLE public.wb_snap_health      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wb_snap_health_seal ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wb_snap_health, public.wb_snap_health_seal FROM public, anon, authenticated;

-- الختم: مرة واحدة لكل لقطة، خلال 36 ساعة من التقاطها، لمن يملك التقاط النطاق. الأحكام لأعمال اللقطة وحدها.
CREATE OR REPLACE FUNCTION public.wb_snap_seal_health(p_snap_id uuid, p_rows jsonb, p_rule text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp SET timezone = 'UTC' AS $$
DECLARE v_uid uuid := auth.uid(); s record; v_n int; v_at timestamptz;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'تسجيل الدخول مطلوب' USING ERRCODE = '42501'; END IF;
  IF coalesce(p_rule, '') !~ '^[a-z0-9._-]{1,40}$' THEN RAISE EXCEPTION 'إصدار القاعدة غير صالح' USING ERRCODE = '22023'; END IF;
  IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' THEN RAISE EXCEPTION 'الأحكام يجب أن تكون مصفوفة' USING ERRCODE = '22023'; END IF;
  SELECT w.id, w.scope_type, w.scope_id, w.council_id, w.taken_at, w.kind INTO s FROM wb_snap w WHERE w.id = p_snap_id;
  IF NOT FOUND OR NOT public.wb_snap_can_read(s.scope_type, s.scope_id, s.council_id) THEN
    RAISE EXCEPTION 'اللقطة غير موجودة أو غير مسموحة' USING ERRCODE = '42501';
  END IF;
  IF NOT (coalesce(public.wb_current_role() = 'owner', false)
          OR coalesce(public.wb_has_cap(s.scope_type, s.scope_id, 'snapshot.capture'), false)) THEN
    RAISE EXCEPTION 'لا صلاحية لختم أحكام هذه اللقطة' USING ERRCODE = '42501';
  END IF;
  IF s.kind = 'migrated' OR s.taken_at < now() - interval '36 hours' THEN
    RAISE EXCEPTION 'لا يُختم الحكم إلا للقطة حديثة (36 ساعة)؛ الحكم المتأخر لا يمثّل وقت اللقطة' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('wb_snap_health:' || p_snap_id::text, 0));
  SELECT z.n, z.sealed_at INTO v_n, v_at FROM wb_snap_health_seal z WHERE z.snap_id = p_snap_id;
  IF FOUND THEN RETURN jsonb_build_object('sealed', false, 'exists', true, 'n', v_n, 'sealed_at', v_at); END IF;

  INSERT INTO wb_snap_health (snap_id, item_id, council_id, verdict)
  SELECT DISTINCT ON (m.row_id) p_snap_id, m.row_id, m.council_id, e ->> 'verdict'
  FROM jsonb_array_elements(p_rows) WITH ORDINALITY AS x(e, ord)
  JOIN wb_snap_member m ON m.snap_id = p_snap_id AND m.entity = 'item' AND m.row_id = (e ->> 'item_id')
  WHERE (e ->> 'verdict') IN ('late', 'at_risk', 'on_track', 'noplan', 'paused')
  ORDER BY m.row_id, x.ord;   -- العمل المكرر: أول حكم له
  GET DIAGNOSTICS v_n = ROW_COUNT;
  INSERT INTO wb_snap_health_seal (snap_id, n, rule, sealed_by) VALUES (p_snap_id, v_n, p_rule, v_uid)
    RETURNING sealed_at INTO v_at;
  RETURN jsonb_build_object('sealed', true, 'exists', false, 'n', v_n, 'sealed_at', v_at);
END $$;
REVOKE ALL ON FUNCTION public.wb_snap_seal_health(uuid, jsonb, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_snap_seal_health(uuid, jsonb, text) TO authenticated;

-- ─── 3) الحكم السابق: لكل مجلس مرئي أقرب ختم (للقطة مجلس) إلى p_at ضمن ±p_days ───
CREATE OR REPLACE FUNCTION public.wb_snap_health_prev(p_at timestamptz, p_days int DEFAULT 2)
RETURNS TABLE (council_id text, snap_id uuid, taken_at timestamptz, sealed_at timestamptz, item_id text, verdict text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
#variable_conflict use_column
DECLARE v_owner boolean := coalesce(public.wb_current_role() = 'owner', false);
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'تسجيل الدخول مطلوب' USING ERRCODE = '42501'; END IF;
  IF p_at IS NULL OR p_days IS NULL OR p_days NOT BETWEEN 1 AND 7 THEN
    RAISE EXCEPTION 'المدى بين يوم وسبعة أيام' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
  WITH pick AS (
    SELECT DISTINCT ON (w.scope_id) w.scope_id AS cid, w.id, w.taken_at, z.sealed_at
    FROM wb_snap w JOIN wb_snap_health_seal z ON z.snap_id = w.id
    WHERE w.scope_type = 'council' AND w.hidden_at IS NULL
      AND z.sealed_at BETWEEN p_at - make_interval(days => p_days) AND p_at + make_interval(days => p_days)
      AND public.wb_snap_can_read(w.scope_type, w.scope_id, w.council_id)
    ORDER BY w.scope_id, abs(extract(epoch FROM z.sealed_at - p_at)), z.sealed_at DESC
  )
  SELECT p.cid, p.id, p.taken_at, p.sealed_at, h.item_id, h.verdict
  FROM pick p JOIN wb_snap_health h ON h.snap_id = p.id
  WHERE v_owner OR h.council_id IS NULL OR coalesce(public.wb_can_see_council(h.council_id), false)
  ORDER BY p.cid, h.item_id COLLATE "C";
END $$;
REVOKE ALL ON FUNCTION public.wb_snap_health_prev(timestamptz, int) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_snap_health_prev(timestamptz, int) TO authenticated;

COMMIT;
