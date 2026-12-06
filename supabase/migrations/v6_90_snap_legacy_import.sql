-- ═══════════════════════════════════════════════════════════════
-- v6_90 — خطوط الأساس م6: الانتقال والتصدير ودون اتصال (docs/BASELINE_CONCEPT.md §7، §13)
--  • wb_snap_commit_tmp(...)       ختم ما في pg_temp.wb_snap_tmp لقطةً (المسار والبصمة والتجميع والكتل)
--      بوقت التقاط معطى؛ للترحيل وحده اليوم (نواة v6_89 لا تُمس).
--  • wb_snap_legacy_fill(data, c)  يبني أعضاء مجلس من نسخة wb_baselines القديمة (JSONB) كما يبنيها buildMembers.
--  • wb_snap_import_legacy()       المالك: كل خط أساس قديم ← لقطة «مُرحَّلة» (migrated) لكل مجلس فيه،
--      بتاريخها الأصلي ومرجع legacy_id؛ التكرار آمن (ما رُحّل يُتخطّى). لا يُعتمد أي منها خطَّ أساس تلقائياً.
--  • wb_snap_seal_fin_hist(snap)   ختم مالية لقطة من wb_fin_history: آخر صف لكل عمل حتى وقت اللقطة (source=history).
--  • wb_snap_backfill_fin()        المالك: يختم من السجل اللقطات التي بلا ختم ولها سجل مالي (لا ختم فارغ لغير المُرحَّلة).
--  • wb_snap_capture_queued(...)   الالتقاط المؤجّل دون اتصال: يُنفَّذ في الخادم بوقت التنفيذ مع requested_at،
--      ومفتاح العميل (client_ref) يمنع التكرار عند إعادة الطابور. لا تُرفع لقطة بناها العميل.
-- لا قراءة ولا كتابة في «رؤية»: المالية من جداول المنظومة (wb_fin_history) وحدها.
-- يُشغَّل بعد v6_85 وv6_88 وv6_89. متكرر بأمان (idempotent).
-- التراجع (اللقطات المُرحَّلة تبقى؛ الجداول ملحقة فقط):
--   DROP FUNCTION IF EXISTS public.wb_snap_capture_queued(text, text, text, text, timestamptz, text);
--   DROP FUNCTION IF EXISTS public.wb_snap_backfill_fin(); DROP FUNCTION IF EXISTS public.wb_snap_import_legacy();
--   DROP FUNCTION IF EXISTS public.wb_snap_seal_fin_hist(uuid, boolean); DROP FUNCTION IF EXISTS public.wb_snap_legacy_fill(jsonb, text, text);
--   DROP FUNCTION IF EXISTS public.wb_snap_legacy_row(jsonb); DROP FUNCTION IF EXISTS public.wb_snap_num(jsonb);
--   DROP FUNCTION IF EXISTS public.wb_snap_commit_tmp(text, text, text, text, text, jsonb, text, text, uuid, timestamptz, timestamptz);
--   DROP INDEX IF EXISTS public.wb_snap_client_ref_idx; DROP INDEX IF EXISTS public.wb_snap_legacy_idx;
-- ═══════════════════════════════════════════════════════════════

BEGIN;

-- ─── 0) فهارس البحث عن التكرار ───
CREATE INDEX IF NOT EXISTS wb_snap_legacy_idx ON public.wb_snap ((trigger_ref ->> 'legacy_id'), scope_id) WHERE kind = 'migrated';
CREATE INDEX IF NOT EXISTS wb_snap_client_ref_idx ON public.wb_snap ((trigger_ref ->> 'client_ref'), taken_by) WHERE trigger_ref ? 'client_ref';

-- ─── 1) أدوات نقية ───
-- صف القديم كما تُسقطه projectRow: بلا المتطاير ولا الحقول المشتقة في العميل (_x)
CREATE OR REPLACE FUNCTION public.wb_snap_legacy_row(p jsonb)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
  SELECT coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb)
  FROM jsonb_each(CASE WHEN jsonb_typeof(p) = 'object' THEN p ELSE '{}'::jsonb END) e
  WHERE e.key NOT IN ('updated_at', 'updated_by') AND left(e.key, 1) <> '_'
$$;
REVOKE ALL ON FUNCTION public.wb_snap_legacy_row(jsonb) FROM public, anon, authenticated;

-- رقم من حمولة «رؤية» المحفوظة: العدد يبقى عدداً، والنص الرقمي يُحوَّل، وغيره null (كما في snapshotRow)
CREATE OR REPLACE FUNCTION public.wb_snap_num(p jsonb)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
  SELECT CASE WHEN jsonb_typeof(p) = 'number' THEN p
              WHEN jsonb_typeof(p) = 'string' AND btrim(p #>> '{}') ~ '^-?\d+(\.\d+)?$' THEN to_jsonb(btrim(p #>> '{}')::numeric)
              ELSE 'null'::jsonb END
$$;
REVOKE ALL ON FUNCTION public.wb_snap_num(jsonb) FROM public, anon, authenticated;

-- ─── 2) ختم ما في الجدول المؤقت لقطةً (المسار، البصمة، التجميع، الكتل، الرأس، الأعضاء) ───
-- مرآة الجزء الثاني من wb_snap_capture_core (v6_89) بوقت التقاط معطى: «اليوم» للتجميع هو يوم الالتقاط بالرياض،
-- والسابق في السلسلة آخر لقطة للنطاق حتى ذلك الوقت.
CREATE OR REPLACE FUNCTION public.wb_snap_commit_tmp(p_scope_type text, p_sid text, p_org text, p_council text,
  p_kind text, p_trigger jsonb, p_name text, p_note text, p_uid uuid, p_requested_at timestamptz, p_taken_at timestamptz)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp SET timezone = 'UTC' AS $$
DECLARE
  v_id    uuid := gen_random_uuid();
  v_at    timestamptz := coalesce(p_taken_at, now());
  v_today date := (coalesce(p_taken_at, now()) AT TIME ZONE 'Asia/Riyadh')::date;
  v_prev  bytea; v_hash bytea; v_rows int; v_new int; v_bytes bigint; v_rollup jsonb;
BEGIN
  WITH RECURSIVE tr AS (
    SELECT t.k, t.k AS path FROM pg_temp.wb_snap_tmp t WHERE t.pk IS NULL
    UNION ALL
    SELECT c.k, tr.path || '/' || c.k FROM pg_temp.wb_snap_tmp c JOIN tr ON c.pk = tr.k
  )
  UPDATE pg_temp.wb_snap_tmp t SET path = tr.path FROM tr WHERE tr.k = t.k;
  DELETE FROM pg_temp.wb_snap_tmp WHERE path IS NULL;

  UPDATE pg_temp.wb_snap_tmp SET rh = extensions.digest(convert_to(data::text, 'UTF8'), 'sha256');

  SELECT count(*), coalesce(sum(octet_length(t.data::text)), 0),
         extensions.digest(convert_to(coalesce(string_agg(t.entity || ':' || t.row_id || ':' || encode(t.rh, 'hex'), E'\n'
                             ORDER BY t.entity COLLATE "C", t.row_id COLLATE "C"), ''), 'UTF8'), 'sha256')
    INTO v_rows, v_bytes, v_hash FROM pg_temp.wb_snap_tmp t;

  WITH x AS (
    SELECT split_part(t.path, '/', 2) AS ck,
           (t.entity = 'item')::int AS items, (t.entity = 'phase')::int AS phases,
           (t.entity = 'phase' AND t.data ->> 'status' = 'completed')::int AS done,
           (t.entity = 'phase' AND coalesce(t.data ->> 'status', '') <> 'completed'
              AND (t.data ->> 'end_date') ~ '^\d{4}-\d{2}-\d{2}$' AND (t.data ->> 'end_date')::date < v_today)::int AS late,
           CASE WHEN t.entity = 'phase' AND (t.data ->> 'end_date') ~ '^\d{4}-\d{2}-\d{2}$' THEN t.data ->> 'end_date' END AS e
    FROM pg_temp.wb_snap_tmp t
  )
  SELECT jsonb_build_object('method', 'count', 'items', coalesce(sum(items), 0), 'phases', coalesce(sum(phases), 0),
           'phases_done', coalesce(sum(done), 0), 'phases_late', coalesce(sum(late), 0), 'max_end', max(e),
           'children', coalesce((SELECT jsonb_agg(jsonb_build_object('key', g.ck, 'items', g.items, 'phases', g.phases,
                                   'phases_done', g.done, 'phases_late', g.late) ORDER BY g.ck COLLATE "C")
                                 FROM (SELECT ck, sum(items) AS items, sum(phases) AS phases, sum(done) AS done, sum(late) AS late
                                       FROM x WHERE ck <> '' GROUP BY ck) g), '[]'::jsonb))
    INTO v_rollup FROM x;

  SELECT s.content_hash INTO v_prev FROM wb_snap s
    WHERE s.scope_type = p_scope_type AND s.scope_id = p_sid AND s.taken_at <= v_at
    ORDER BY s.taken_at DESC, s.id DESC LIMIT 1;

  INSERT INTO wb_snap_blob (row_hash, entity, data)
  SELECT DISTINCT ON (t.rh) t.rh, t.entity, t.data FROM pg_temp.wb_snap_tmp t ORDER BY t.rh, t.k
  ON CONFLICT (row_hash) DO NOTHING;
  GET DIAGNOSTICS v_new = ROW_COUNT;

  INSERT INTO wb_snap (id, batch_id, scope_type, scope_id, org_id, council_id, kind, trigger_ref, name, note, taken_at, taken_by,
                       requested_at, schema_ver, row_count, bytes, rollup, fin_included, content_hash, prev_hash)
  VALUES (v_id, v_id, p_scope_type, p_sid, p_org, p_council, p_kind, p_trigger, p_name, p_note, v_at, p_uid,
          p_requested_at, 1, v_rows, v_bytes, v_rollup, false, v_hash, v_prev);

  INSERT INTO wb_snap_member (snap_id, entity, row_id, row_hash, parent_id, path, council_id,
                              start_date, end_date, status, health, progress)
  SELECT v_id, t.entity, t.row_id, t.rh, nullif(substr(t.pk, strpos(t.pk, ':') + 1), ''), t.path, t.council_id,
         CASE WHEN (t.data ->> 'start_date') ~ '^\d{4}-\d{2}-\d{2}$' THEN (t.data ->> 'start_date')::date END,
         CASE WHEN (t.data ->> 'end_date') ~ '^\d{4}-\d{2}-\d{2}$' THEN (t.data ->> 'end_date')::date END,
         left(t.data ->> 'status', 40), left(t.data ->> 'health', 40),
         CASE WHEN (t.data ->> 'progress') ~ '^\d{1,3}$' THEN least(100, (t.data ->> 'progress')::int)::smallint END
  FROM pg_temp.wb_snap_tmp t;

  RETURN jsonb_build_object('id', v_id, 'taken_at', v_at, 'scope_type', p_scope_type, 'scope_id', p_sid,
    'content_hash', encode(v_hash, 'hex'), 'prev_hash', encode(v_prev, 'hex'), 'row_count', v_rows,
    'new_blobs', v_new, 'unchanged', v_prev IS NOT DISTINCT FROM v_hash, 'rollup', v_rollup);
END $$;
REVOKE ALL ON FUNCTION public.wb_snap_commit_tmp(text, text, text, text, text, jsonb, text, text, uuid, timestamptz, timestamptz) FROM public, anon, authenticated;

-- ─── 3) أعضاء مجلس من نسخة قديمة (مرآة buildMembers(data, 'council', c) في js/baseline-model.js) ───
-- الحي: is_active ليس false ولا deleted_at. الخط بلا مجلس ← p_default. الأعمال من products/initiatives/projects،
-- تحت خطها (parent_id) إن كان في النطاق. المراحل تحت أعمالها (item_id، أو project_id في النسخ الأقدم).
-- الجذر: صف المجلس من النسخة، وإلا الحي، وإلا {id}.
CREATE OR REPLACE FUNCTION public.wb_snap_legacy_fill(p_data jsonb, p_council text, p_default text)
RETURNS int LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp SET timezone = 'UTC' AS $$
DECLARE v_n int;
BEGIN
  DELETE FROM pg_temp.wb_snap_tmp;

  INSERT INTO pg_temp.wb_snap_tmp (k, entity, row_id, pk, council_id, data)
  SELECT 'council:' || p_council, 'council', p_council, NULL, p_council, public.wb_snap_legacy_row(coalesce(
    (SELECT e FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_data -> 'councils') = 'array' THEN p_data -> 'councils' ELSE '[]' END) e
      WHERE e ->> 'id' = p_council LIMIT 1),
    (SELECT to_jsonb(c) FROM wb_councils c WHERE c.id::text = p_council),
    jsonb_build_object('id', p_council)));

  INSERT INTO pg_temp.wb_snap_tmp (k, entity, row_id, pk, council_id, data)
  SELECT 'portfolio:' || (e ->> 'id'), 'portfolio', e ->> 'id', 'council:' || p_council, p_council, public.wb_snap_legacy_row(e)
  FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_data -> 'portfolios') = 'array' THEN p_data -> 'portfolios' ELSE '[]' END) e
  WHERE coalesce(e ->> 'id', '') <> '' AND e ->> 'deleted_at' IS NULL AND coalesce(e ->> 'council_id', p_default) = p_council
  ON CONFLICT (k) DO NOTHING;

  INSERT INTO pg_temp.wb_snap_tmp (k, entity, row_id, pk, council_id, data)
  SELECT 'concept:' || (e ->> 'id'), 'concept', e ->> 'id',
         CASE WHEN EXISTS (SELECT 1 FROM pg_temp.wb_snap_tmp t WHERE t.k = 'portfolio:' || (e ->> 'portfolio_id'))
              THEN 'portfolio:' || (e ->> 'portfolio_id') ELSE 'council:' || p_council END,
         p_council, public.wb_snap_legacy_row(e)
  FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_data -> 'concepts') = 'array' THEN p_data -> 'concepts' ELSE '[]' END) e
  WHERE coalesce(e ->> 'id', '') <> '' AND coalesce(e ->> 'is_active', 'true') <> 'false' AND e ->> 'deleted_at' IS NULL
    AND coalesce(e ->> 'council_id', p_default) = p_council
  ON CONFLICT (k) DO NOTHING;

  INSERT INTO pg_temp.wb_snap_tmp (k, entity, row_id, pk, council_id, data)
  SELECT 'item:' || (e ->> 'id'), 'item', e ->> 'id', 'concept:' || (e ->> 'parent_id'), p_council, public.wb_snap_legacy_row(e)
  FROM (SELECT x FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_data -> 'products') = 'array' THEN p_data -> 'products' ELSE '[]' END) x
        UNION ALL
        SELECT x FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_data -> 'initiatives') = 'array' THEN p_data -> 'initiatives' ELSE '[]' END) x
        UNION ALL
        SELECT x FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_data -> 'projects') = 'array' THEN p_data -> 'projects' ELSE '[]' END) x) s(e)
  WHERE coalesce(e ->> 'id', '') <> '' AND coalesce(e ->> 'is_active', 'true') <> 'false' AND e ->> 'deleted_at' IS NULL
    AND EXISTS (SELECT 1 FROM pg_temp.wb_snap_tmp t WHERE t.k = 'concept:' || (e ->> 'parent_id'))
  ON CONFLICT (k) DO NOTHING;

  INSERT INTO pg_temp.wb_snap_tmp (k, entity, row_id, pk, council_id, data)
  SELECT 'phase:' || (e ->> 'id'), 'phase', e ->> 'id', 'item:' || coalesce(e ->> 'item_id', e ->> 'project_id'), p_council,
         public.wb_snap_legacy_row(e)
  FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_data -> 'project_phases') = 'array' THEN p_data -> 'project_phases' ELSE '[]' END) e
  WHERE coalesce(e ->> 'id', '') <> ''
    AND EXISTS (SELECT 1 FROM pg_temp.wb_snap_tmp t WHERE t.k = 'item:' || coalesce(e ->> 'item_id', e ->> 'project_id'))
  ON CONFLICT (k) DO NOTHING;

  SELECT count(*) INTO v_n FROM pg_temp.wb_snap_tmp;
  RETURN v_n;
END $$;
REVOKE ALL ON FUNCTION public.wb_snap_legacy_fill(jsonb, text, text) FROM public, anon, authenticated;

-- ─── 4) ختم المالية من السجل (مرآة wb_snap_seal_fin بمصدر wb_fin_history) ───
-- لكل عمل في اللقطة: آخر صف سجل حتى وقت اللقطة، بالريال وحده. الحقول كما في الختم الحي، مع source=history.
-- p_allow_empty=false: لا يُختم ما لا سجل له (لا يُقفل بختم فارغ). اللقطة المختومة سلفاً لا تُمس.
CREATE OR REPLACE FUNCTION public.wb_snap_seal_fin_hist(p_snap uuid, p_allow_empty boolean DEFAULT true)
RETURNS int LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp SET timezone = 'UTC' AS $$
DECLARE v_at timestamptz; v_n int; v_hash bytea; v_min timestamptz; v_max timestamptz;
BEGIN
  IF EXISTS (SELECT 1 FROM wb_snap_fin_seal x WHERE x.snap_id = p_snap) THEN RETURN NULL; END IF;
  SELECT s.taken_at INTO v_at FROM wb_snap s WHERE s.id = p_snap;
  IF v_at IS NULL THEN RETURN NULL; END IF;

  CREATE TEMP TABLE IF NOT EXISTS wb_snap_fin_tmp (item_id text PRIMARY KEY, council_id text, as_of timestamptz, rh bytea, data jsonb) ON COMMIT DROP;
  DELETE FROM pg_temp.wb_snap_fin_tmp;
  INSERT INTO pg_temp.wb_snap_fin_tmp (item_id, council_id, as_of, rh, data)
  SELECT m.row_id, m.council_id, h.as_of, extensions.digest(convert_to(d.data::text, 'UTF8'), 'sha256'), d.data
  FROM wb_snap_member m
  CROSS JOIN LATERAL (SELECT hh.as_of, hh.payload, hh.ruya_project_id FROM wb_fin_history hh
                      WHERE hh.item_id = m.row_id AND hh.as_of <= v_at ORDER BY hh.as_of DESC, hh.id DESC LIMIT 1) h
  CROSS JOIN LATERAL (SELECT jsonb_build_object(
      'item_id', m.row_id, 'ruya_project_id', coalesce(h.ruya_project_id::text, h.payload ->> 'project_id'), 'currency', 'SAR',
      'contract_value', public.wb_snap_num(h.payload -> 'contract_value'),
      'effective_contract_value', public.wb_snap_num(h.payload -> 'effective_contract_value'),
      'bac', public.wb_snap_num(h.payload -> 'bac'), 'counted_expenses', public.wb_snap_num(h.payload -> 'counted_expenses'),
      'pv', public.wb_snap_num(h.payload -> 'pv'), 'ev', public.wb_snap_num(h.payload -> 'ev'),
      'cpi', public.wb_snap_num(h.payload -> 'cpi'), 'eac', public.wb_snap_num(h.payload -> 'eac'),
      'data_quality_flags', CASE WHEN jsonb_typeof(h.payload -> 'data_quality_flags') = 'array' THEN h.payload -> 'data_quality_flags' ELSE '[]'::jsonb END,
      'as_of', h.as_of, 'computed_at', coalesce(h.payload ->> 'computed_at', to_jsonb(h.as_of) #>> '{}'),
      'source', 'history') AS data) d
  WHERE m.snap_id = p_snap AND m.entity = 'item' AND coalesce(h.payload ->> 'currency', 'SAR') = 'SAR';

  SELECT count(*) INTO v_n FROM pg_temp.wb_snap_fin_tmp;
  IF v_n = 0 AND NOT p_allow_empty THEN RETURN 0; END IF;

  INSERT INTO wb_snap_fin (snap_id, item_id, council_id, as_of, row_hash, data)
  SELECT p_snap, t.item_id, t.council_id, t.as_of, t.rh, t.data FROM pg_temp.wb_snap_fin_tmp t;

  SELECT min(x.as_of), max(x.as_of),
         extensions.digest(convert_to(coalesce(string_agg(x.item_id || ':' || encode(x.row_hash, 'hex'), E'\n'
                             ORDER BY x.item_id COLLATE "C"), ''), 'UTF8'), 'sha256')
    INTO v_min, v_max, v_hash FROM wb_snap_fin x WHERE x.snap_id = p_snap;
  INSERT INTO wb_snap_fin_seal (snap_id, fin_hash, n, as_of_min, as_of_max) VALUES (p_snap, v_hash, v_n, v_min, v_max);
  RETURN v_n;
END $$;
REVOKE ALL ON FUNCTION public.wb_snap_seal_fin_hist(uuid, boolean) FROM public, anon, authenticated;

-- ─── 5) المالك وحده: من الواجهة (auth.uid مالك) أو من محرّر SQL (جلسة postgres) ───
CREATE OR REPLACE FUNCTION public.wb_snap_owner_or_console()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT CASE WHEN auth.uid() IS NOT NULL THEN coalesce(public.wb_current_role() = 'owner', false)
              ELSE session_user IN ('postgres', 'supabase_admin') END
$$;
REVOKE ALL ON FUNCTION public.wb_snap_owner_or_console() FROM public, anon, authenticated;

-- ─── 6) الترحيل ───
CREATE OR REPLACE FUNCTION public.wb_snap_import_legacy()
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp SET timezone = 'UTC' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_default text; b record; c text; v jsonb; v_fin int;
  v_imported int := 0; v_skipped int := 0; v_empty int := 0; v_legacy int := 0; v_fin_rows int := 0;
BEGIN
  IF NOT public.wb_snap_owner_or_console() THEN
    RAISE EXCEPTION 'الترحيل للمالك وحده' USING ERRCODE = '42501';
  END IF;
  IF to_regclass('public.wb_baselines') IS NULL THEN
    RETURN jsonb_build_object('legacy', 0, 'imported', 0, 'skipped', 0, 'empty', 0, 'fin_rows', 0);
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('wb_snap_import_legacy', 0));

  SELECT coalesce((SELECT c0.id::text FROM wb_councils c0 WHERE c0.id::text = 'council_manzuma'),
                  (SELECT c1.id::text FROM wb_councils c1 ORDER BY (to_jsonb(c1) ->> 'created_at') NULLS LAST, c1.id LIMIT 1),
                  'council_manzuma')
    INTO v_default;

  CREATE TEMP TABLE IF NOT EXISTS wb_snap_tmp (
    k text PRIMARY KEY, entity text NOT NULL, row_id text NOT NULL, pk text, council_id text,
    data jsonb NOT NULL, rh bytea, path text) ON COMMIT DROP;

  FOR b IN EXECUTE 'SELECT id::text AS id, name, description, created_at, snapshot_data FROM public.wb_baselines ORDER BY created_at, id' LOOP
    v_legacy := v_legacy + 1;
    IF jsonb_typeof(b.snapshot_data) <> 'object' THEN v_empty := v_empty + 1; CONTINUE; END IF;
    FOR c IN
      SELECT DISTINCT x.cid FROM (
        SELECT e ->> 'id' AS cid
        FROM jsonb_array_elements(CASE WHEN jsonb_typeof(b.snapshot_data -> 'councils') = 'array' THEN b.snapshot_data -> 'councils' ELSE '[]' END) e
        WHERE e ->> 'deleted_at' IS NULL
        UNION
        SELECT coalesce(e ->> 'council_id', v_default)
        FROM jsonb_array_elements(CASE WHEN jsonb_typeof(b.snapshot_data -> 'concepts') = 'array' THEN b.snapshot_data -> 'concepts' ELSE '[]' END) e
      ) x WHERE coalesce(x.cid, '') <> '' ORDER BY x.cid
    LOOP
      IF EXISTS (SELECT 1 FROM wb_snap s WHERE s.kind = 'migrated' AND (s.trigger_ref ->> 'legacy_id') = b.id AND s.scope_id = c) THEN
        v_skipped := v_skipped + 1; CONTINUE;
      END IF;
      PERFORM public.wb_snap_legacy_fill(b.snapshot_data, c, v_default);
      IF NOT EXISTS (SELECT 1 FROM pg_temp.wb_snap_tmp t WHERE t.entity <> 'council') THEN
        v_empty := v_empty + 1; CONTINUE;   -- مجلس بلا محتوى في هذه النسخة: لا لقطة فارغة
      END IF;
      v := public.wb_snap_commit_tmp('council', c, public.wb_council_org(c), c, 'migrated',
             jsonb_build_object('legacy_id', b.id, 'legacy_name', left(coalesce(b.name, ''), 200)),
             left('مُرحَّلة: ' || coalesce(nullif(btrim(b.name), ''), b.id), 200),
             nullif(left(btrim(coalesce(b.description, '')), 2000), ''), v_uid, NULL, coalesce(b.created_at, now()));
      v_fin := public.wb_snap_seal_fin_hist((v ->> 'id')::uuid, true);
      v_fin_rows := v_fin_rows + coalesce(v_fin, 0);
      v_imported := v_imported + 1;
    END LOOP;
  END LOOP;

  RETURN jsonb_build_object('legacy', v_legacy, 'imported', v_imported, 'skipped', v_skipped, 'empty', v_empty, 'fin_rows', v_fin_rows);
END $$;
REVOKE ALL ON FUNCTION public.wb_snap_import_legacy() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_snap_import_legacy() TO authenticated;   -- يتحقق من المالك داخلها

-- استكمال المالية من السجل للقطات بلا ختم (السابقة لـ م4)
CREATE OR REPLACE FUNCTION public.wb_snap_backfill_fin()
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp SET timezone = 'UTC' AS $$
DECLARE s record; v int; v_snaps int := 0; v_rows int := 0;
BEGIN
  IF NOT public.wb_snap_owner_or_console() THEN
    RAISE EXCEPTION 'استكمال المالية للمالك وحده' USING ERRCODE = '42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('wb_snap_backfill_fin', 0));
  FOR s IN SELECT w.id FROM wb_snap w WHERE NOT EXISTS (SELECT 1 FROM wb_snap_fin_seal x WHERE x.snap_id = w.id)
           ORDER BY w.taken_at, w.id LOOP
    v := public.wb_snap_seal_fin_hist(s.id, false);
    IF coalesce(v, 0) > 0 THEN v_snaps := v_snaps + 1; v_rows := v_rows + v; END IF;
  END LOOP;
  RETURN jsonb_build_object('snaps', v_snaps, 'fin_rows', v_rows);
END $$;
REVOKE ALL ON FUNCTION public.wb_snap_backfill_fin() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_snap_backfill_fin() TO authenticated;   -- يتحقق من المالك داخلها

-- ─── 7) الالتقاط المؤجّل (طابور العميل دون اتصال) ───
-- يُنفَّذ بالحالة وقت التنفيذ؛ requested_at وقت الطلب (لا يسبق 30 يوماً ولا يتجاوز الآن بأكثر من 5 دقائق).
-- إعادة الطابور بالمفتاح نفسه تعيد اللقطة نفسها (لا تكرار).
CREATE OR REPLACE FUNCTION public.wb_snap_capture_queued(p_scope_type text, p_scope_id text, p_name text, p_note text,
  p_requested_at timestamptz, p_client_ref text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp SET timezone = 'UTC' AS $$
DECLARE v_uid uuid := auth.uid(); v_sid text := btrim(coalesce(p_scope_id, '')); v_ref text := btrim(coalesce(p_client_ref, ''));
        v jsonb; s record;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'تسجيل الدخول مطلوب' USING ERRCODE = '42501'; END IF;
  IF v_ref !~ '^[A-Za-z0-9_-]{6,64}$' THEN RAISE EXCEPTION 'مفتاح الطلب غير صالح' USING ERRCODE = '22023'; END IF;
  IF p_requested_at IS NULL OR p_requested_at > now() + interval '5 minutes' OR p_requested_at < now() - interval '30 days' THEN
    RAISE EXCEPTION 'وقت الطلب خارج المدى المقبول (30 يوماً)' USING ERRCODE = '22023';
  END IF;
  IF p_scope_type IS NULL OR p_scope_type NOT IN ('org', 'council', 'portfolio', 'project') OR v_sid = '' THEN
    RAISE EXCEPTION 'اختر نطاقاً واحداً (كياناً أو مجلساً أو محفظة أو عملاً)' USING ERRCODE = '22023';
  END IF;
  IF NOT (coalesce(public.wb_current_role() = 'owner', false)
          OR coalesce(public.wb_has_cap(p_scope_type, v_sid, 'snapshot.capture'), false)) THEN
    RAISE EXCEPTION 'لا صلاحية لالتقاط لقطة لهذا النطاق' USING ERRCODE = '42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('wb_snap_q:' || v_uid::text || ':' || v_ref, 0));
  SELECT w.id, w.taken_at, w.content_hash, w.prev_hash, w.row_count, w.rollup INTO s FROM wb_snap w
    WHERE (w.trigger_ref ->> 'client_ref') = v_ref AND w.trigger_ref ? 'client_ref' AND w.taken_by = v_uid LIMIT 1;
  IF FOUND THEN
    RETURN jsonb_build_object('id', s.id, 'taken_at', s.taken_at, 'scope_type', p_scope_type, 'scope_id', v_sid,
      'content_hash', encode(s.content_hash, 'hex'), 'prev_hash', encode(s.prev_hash, 'hex'), 'row_count', s.row_count,
      'rollup', s.rollup, 'replayed', true);
  END IF;
  v := public.wb_snap_capture_core(p_scope_type, v_sid, p_name, p_note, 'manual',
         jsonb_build_object('client_ref', v_ref, 'queued', true), v_uid, p_requested_at);
  PERFORM public.wb_snap_seal_fin((v ->> 'id')::uuid);
  RETURN v || jsonb_build_object('requested_at', p_requested_at, 'replayed', false);
END $$;
REVOKE ALL ON FUNCTION public.wb_snap_capture_queued(text, text, text, text, timestamptz, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_snap_capture_queued(text, text, text, text, timestamptz, text) TO authenticated;

COMMIT;
