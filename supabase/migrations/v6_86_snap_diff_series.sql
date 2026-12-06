-- ═══════════════════════════════════════════════════════════════
-- v6_86_snap_diff_series.sql · خطوط الأساس واللقطات، المرحلة م2 «المقارنة وآلة الزمن» (docs/BASELINE_CONCEPT.md §5، §7.3)
--
--   1) wb_snap_diff(a, b): ملخّص الفروق بين لقطتين لكل نوع كيان (added · removed · changed · moved)؛
--      المقارنة الأولى بالبصمة (row_hash)، والنقل = تغيّر parent_id. مرآتها diffMembers في js/baseline-model.js.
--      المقارنة مع الحالي الحي تجري في العميل (diffMembers بحقول LIVE_FIELDS) لأن الحالي مقروء أصلاً بصلاحيات القارئ.
--   2) wb_snap_series(scope_type, scope_id, from, to): سلسلة زمنية من رؤوس اللقطات (rollup) لآلة الزمن و trend-model.
--   قراءة فقط (STABLE · SECURITY DEFINER · search_path ثابت · REVOKE من public/anon · GRANT لـ authenticated)،
--   والصلاحية بـ wb_snap_can_read من v6_85 على الطرفين. اللقطة غير الموجودة وغير المسموحة بالرسالة نفسها.
--   صفوف المجالس التي لا يراها القارئ لا تدخل العدّ (كما في wb_snap_rows).
-- متكرر بأمان. يُشغَّل بعد v6_85.
-- التراجع: DROP FUNCTION IF EXISTS public.wb_snap_diff(uuid, uuid), public.wb_snap_series(text, text, timestamptz, timestamptz);
-- ═══════════════════════════════════════════════════════════════

BEGIN;

CREATE OR REPLACE FUNCTION public.wb_snap_diff(p_a uuid, p_b uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE sa record; sb record; v_owner boolean := coalesce(public.wb_current_role() = 'owner', false); v_out jsonb;
BEGIN
  SELECT w.scope_type, w.scope_id, w.council_id, w.content_hash INTO sa FROM wb_snap w WHERE w.id = p_a;
  IF NOT FOUND OR NOT public.wb_snap_can_read(sa.scope_type, sa.scope_id, sa.council_id) THEN
    RAISE EXCEPTION 'اللقطة غير موجودة أو غير مسموحة' USING ERRCODE = '42501';
  END IF;
  SELECT w.scope_type, w.scope_id, w.council_id, w.content_hash INTO sb FROM wb_snap w WHERE w.id = p_b;
  IF NOT FOUND OR NOT public.wb_snap_can_read(sb.scope_type, sb.scope_id, sb.council_id) THEN
    RAISE EXCEPTION 'اللقطة غير موجودة أو غير مسموحة' USING ERRCODE = '42501';
  END IF;

  WITH a AS (
    SELECT m.entity, m.row_id, m.row_hash, m.parent_id FROM wb_snap_member m
    WHERE m.snap_id = p_a AND (v_owner OR m.council_id IS NULL OR coalesce(public.wb_can_see_council(m.council_id), false))
  ), b AS (
    SELECT m.entity, m.row_id, m.row_hash, m.parent_id FROM wb_snap_member m
    WHERE m.snap_id = p_b AND (v_owner OR m.council_id IS NULL OR coalesce(public.wb_can_see_council(m.council_id), false))
  ), j AS (
    SELECT coalesce(a.entity, b.entity) AS entity,
           (a.row_id IS NULL)::int AS added, (b.row_id IS NULL)::int AS removed,
           (a.row_id IS NOT NULL AND b.row_id IS NOT NULL AND a.row_hash IS DISTINCT FROM b.row_hash)::int AS changed,
           (a.row_id IS NOT NULL AND b.row_id IS NOT NULL AND a.parent_id IS DISTINCT FROM b.parent_id)::int AS moved
    FROM a FULL JOIN b ON a.entity = b.entity AND a.row_id = b.row_id
  ), g AS (
    SELECT entity, sum(added) AS added, sum(removed) AS removed, sum(changed) AS changed, sum(moved) AS moved FROM j GROUP BY entity
  )
  SELECT jsonb_build_object(
    'a', p_a, 'b', p_b, 'same', sa.content_hash = sb.content_hash,
    'by_entity', coalesce((SELECT jsonb_object_agg(g.entity, jsonb_build_object('added', g.added, 'removed', g.removed,
                   'changed', g.changed, 'moved', g.moved)) FROM g), '{}'::jsonb),
    'total', (SELECT jsonb_build_object('added', coalesce(sum(added), 0), 'removed', coalesce(sum(removed), 0),
                'changed', coalesce(sum(changed), 0), 'moved', coalesce(sum(moved), 0)) FROM g))
    INTO v_out;
  RETURN v_out;
END $$;
REVOKE ALL ON FUNCTION public.wb_snap_diff(uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_snap_diff(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.wb_snap_series(p_scope_type text, p_scope_id text,
                                                 p_from timestamptz DEFAULT NULL, p_to timestamptz DEFAULT NULL)
RETURNS TABLE (id uuid, taken_at timestamptz, kind text, name text, row_count int, rollup jsonb, content_hash text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT w.id, w.taken_at, w.kind, w.name, w.row_count, w.rollup, encode(w.content_hash, 'hex')
  FROM wb_snap w
  WHERE w.scope_type = p_scope_type AND w.scope_id = p_scope_id AND w.hidden_at IS NULL
    AND (p_from IS NULL OR w.taken_at >= p_from) AND (p_to IS NULL OR w.taken_at <= p_to)
    AND public.wb_snap_can_read(w.scope_type, w.scope_id, w.council_id)
  ORDER BY w.taken_at, w.id
  LIMIT 1000;
$$;
REVOKE ALL ON FUNCTION public.wb_snap_series(text, text, timestamptz, timestamptz) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_snap_series(text, text, timestamptz, timestamptz) TO authenticated;

COMMIT;
