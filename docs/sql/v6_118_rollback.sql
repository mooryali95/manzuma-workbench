-- تراجع v6_118. يحذف التحديثات والأسماء غير المؤكدة والروابط. المقاعد والأفراد والبوابات المؤكدة تبقى كما هي.
BEGIN;
SET LOCAL lock_timeout = '5s';
DROP TRIGGER IF EXISTS trg_wb_phases_done_on ON public.wb_project_phases;
DROP FUNCTION IF EXISTS public.wb_phase_done_on(), public.wb_card_undo(jsonb), public.wb_card_members(text, jsonb), public.wb_card_return(text, text, text), public.wb_card_dates(text, jsonb, text, text), public.wb_card_review(text, text, text),
  public.wb_card_office_send(text, text, uuid, jsonb), public.wb_card_gate(text), public.wb_card_link(text, text, date), public.wb_card_links_state(), public.wb_card_ties(text), public.wb_card_send(text, jsonb), public.wb_card_open(text),
  public.wb_card_page(public.wb_card_links), public.wb_card_hit(text, public.wb_card_links), public.wb_card_view(text), public.wb_card_count(public.wb_card_reqs), public.wb_card_seats(text), public.wb_card_write(text, text, text, jsonb, uuid), public.wb_card_text(text, int, text), public.wb_card_person_used(text, text), public.wb_card_heal();
DROP TABLE IF EXISTS public.wb_card_entries, public.wb_card_updates, public.wb_card_reqs, public.wb_card_people, public.wb_card_links;
DROP FUNCTION IF EXISTS public.wb_card_can(text, boolean), public.wb_card_req_lock();
DROP INDEX IF EXISTS public.wb_items_one_brand_card;
ALTER TABLE public.wb_items DROP COLUMN IF EXISTS card_type;
ALTER TABLE public.wb_project_phases DROP COLUMN IF EXISTS weight, DROP COLUMN IF EXISTS done_on, DROP COLUMN IF EXISTS reported_on;
-- دالة اللقطة كما كانت في v6_89
CREATE OR REPLACE FUNCTION public.wb_snap_capture_core(p_scope_type text, p_scope_id text, p_name text, p_note text,
  p_kind text, p_trigger jsonb, p_uid uuid, p_requested_at timestamptz)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp SET timezone = 'UTC' AS $$
DECLARE
  v_uid     uuid := p_uid;
  v_sid     text := btrim(coalesce(p_scope_id, ''));
  v_name    text := btrim(coalesce(p_name, ''));
  v_note    text := nullif(btrim(coalesce(p_note, '')), '');
  v_drop    text[] := ARRAY['updated_at', 'updated_by'];
  v_today   date := (now() AT TIME ZONE 'Asia/Riyadh')::date;
  v_council text; v_org text;
  v_id      uuid := gen_random_uuid();
  v_prev    bytea; v_hash bytea;
  v_rows    int; v_new int; v_bytes bigint; v_rollup jsonb; v_at timestamptz := now();
BEGIN
  IF p_kind IS NULL OR p_kind NOT IN ('manual', 'scheduled', 'event', 'pre_action') THEN
    RAISE EXCEPTION 'نوع لقطة غير معروف' USING ERRCODE = '22023';
  END IF;
  IF p_scope_type IS NULL OR p_scope_type NOT IN ('org', 'council', 'portfolio', 'project') OR v_sid = '' THEN
    RAISE EXCEPTION 'اختر نطاقاً واحداً (كياناً أو مجلساً أو محفظة أو عملاً)' USING ERRCODE = '22023';
  END IF;
  IF v_name = '' THEN RAISE EXCEPTION 'اسم اللقطة مطلوب' USING ERRCODE = '22023'; END IF;
  IF length(v_name) > 200 THEN RAISE EXCEPTION 'الاسم أطول من 200 حرف' USING ERRCODE = '22023'; END IF;
  IF length(coalesce(v_note, '')) > 2000 THEN RAISE EXCEPTION 'الملاحظة أطول من 2000 حرف' USING ERRCODE = '22023'; END IF;

  -- القدرة يتحقق منها المستدعي (wb_snap_capture للمستخدم؛ الطابور والمجدول والمشغّلات للنظام)

  -- النطاق حيّ؟ ومجلسه وكيانه
  IF p_scope_type = 'org' THEN
    PERFORM 1 FROM wb_orgs o WHERE o.id::text = v_sid AND (to_jsonb(o) ->> 'deleted_at') IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'النطاق غير موجود' USING ERRCODE = '22023'; END IF;
    v_org := v_sid;
  ELSIF p_scope_type = 'council' THEN
    PERFORM 1 FROM wb_councils c WHERE c.id::text = v_sid AND (to_jsonb(c) ->> 'deleted_at') IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'النطاق غير موجود' USING ERRCODE = '22023'; END IF;
    v_council := v_sid;
  ELSIF p_scope_type = 'portfolio' THEN
    SELECT p.council_id::text INTO v_council FROM wb_portfolios p
      WHERE p.id::text = v_sid AND (to_jsonb(p) ->> 'deleted_at') IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'النطاق غير موجود' USING ERRCODE = '22023'; END IF;
  ELSE
    PERFORM 1 FROM wb_items i WHERE i.id::text = v_sid AND i.is_active AND (to_jsonb(i) ->> 'deleted_at') IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'النطاق غير موجود' USING ERRCODE = '22023'; END IF;
    v_council := public.wb_item_council(v_sid);
  END IF;
  IF v_council IS NOT NULL THEN v_org := public.wb_council_org(v_council); END IF;

  -- تسلسل الالتقاط لكل نطاق (سلسلة prev_hash متّسقة)
  PERFORM pg_advisory_xact_lock(hashtextextended('wb_snap:' || p_scope_type || ':' || v_sid, 0));

  CREATE TEMP TABLE IF NOT EXISTS wb_snap_tmp (
    k text PRIMARY KEY, entity text NOT NULL, row_id text NOT NULL, pk text, council_id text,
    data jsonb NOT NULL, rh bytea, path text) ON COMMIT DROP;
  DELETE FROM pg_temp.wb_snap_tmp;

  -- الجذر وما تحته مباشرة
  IF p_scope_type = 'org' THEN
    INSERT INTO pg_temp.wb_snap_tmp (k, entity, row_id, pk, council_id, data)
    SELECT 'org:' || o.id, 'org', o.id::text, NULL, NULL, to_jsonb(o) - v_drop FROM wb_orgs o WHERE o.id::text = v_sid;
    INSERT INTO pg_temp.wb_snap_tmp (k, entity, row_id, pk, council_id, data)
    SELECT 'council:' || c.id, 'council', c.id::text, 'org:' || v_sid, c.id::text, to_jsonb(c) - v_drop
    FROM wb_councils c WHERE c.org_id::text = v_sid AND (to_jsonb(c) ->> 'deleted_at') IS NULL;
  ELSIF p_scope_type = 'council' THEN
    INSERT INTO pg_temp.wb_snap_tmp (k, entity, row_id, pk, council_id, data)
    SELECT 'council:' || c.id, 'council', c.id::text, NULL, c.id::text, to_jsonb(c) - v_drop
    FROM wb_councils c WHERE c.id::text = v_sid;
  ELSIF p_scope_type = 'portfolio' THEN
    INSERT INTO pg_temp.wb_snap_tmp (k, entity, row_id, pk, council_id, data)
    SELECT 'portfolio:' || p.id, 'portfolio', p.id::text, NULL, p.council_id::text, to_jsonb(p) - v_drop
    FROM wb_portfolios p WHERE p.id::text = v_sid;
    INSERT INTO pg_temp.wb_snap_tmp (k, entity, row_id, pk, council_id, data)
    SELECT 'concept:' || k.id, 'concept', k.id::text, 'portfolio:' || v_sid, k.council_id::text, to_jsonb(k) - v_drop
    FROM wb_concepts k WHERE k.portfolio_id::text = v_sid AND k.is_active AND (to_jsonb(k) ->> 'deleted_at') IS NULL;
  ELSE
    INSERT INTO pg_temp.wb_snap_tmp (k, entity, row_id, pk, council_id, data)
    SELECT 'item:' || i.id, 'item', i.id::text, NULL, v_council, to_jsonb(i) - v_drop FROM wb_items i WHERE i.id::text = v_sid;
  END IF;

  -- المحافظ والخطوط تحت المجالس (الخط تحت محفظته إن كانت في النطاق، وإلا تحت مجلسه)
  IF p_scope_type IN ('org', 'council') THEN
    INSERT INTO pg_temp.wb_snap_tmp (k, entity, row_id, pk, council_id, data)
    SELECT 'portfolio:' || p.id, 'portfolio', p.id::text, 'council:' || p.council_id, p.council_id::text, to_jsonb(p) - v_drop
    FROM wb_portfolios p
    WHERE (to_jsonb(p) ->> 'deleted_at') IS NULL
      AND EXISTS (SELECT 1 FROM pg_temp.wb_snap_tmp t WHERE t.entity = 'council' AND t.row_id = p.council_id::text);
    INSERT INTO pg_temp.wb_snap_tmp (k, entity, row_id, pk, council_id, data)
    SELECT 'concept:' || k.id, 'concept', k.id::text,
           CASE WHEN EXISTS (SELECT 1 FROM pg_temp.wb_snap_tmp t WHERE t.k = 'portfolio:' || k.portfolio_id)
                THEN 'portfolio:' || k.portfolio_id ELSE 'council:' || k.council_id END,
           k.council_id::text, to_jsonb(k) - v_drop
    FROM wb_concepts k
    WHERE k.is_active AND (to_jsonb(k) ->> 'deleted_at') IS NULL
      AND EXISTS (SELECT 1 FROM pg_temp.wb_snap_tmp t WHERE t.entity = 'council' AND t.row_id = k.council_id::text);
  END IF;

  -- الأعمال: تحت خطها؛ وفي نطاق المحفظة: المحفظة الفعلية = التجاوز ?? محفظة الخط (التسطيح v6_56)
  IF p_scope_type <> 'project' THEN
    INSERT INTO pg_temp.wb_snap_tmp (k, entity, row_id, pk, council_id, data)
    SELECT 'item:' || i.id, 'item', i.id::text,
           CASE WHEN EXISTS (SELECT 1 FROM pg_temp.wb_snap_tmp t WHERE t.k = 'concept:' || k.id)
                THEN 'concept:' || k.id ELSE 'portfolio:' || v_sid END,
           k.council_id::text, to_jsonb(i) - v_drop
    FROM wb_items i JOIN wb_concepts k ON k.id::text = i.parent_id::text
    WHERE i.is_active AND (to_jsonb(i) ->> 'deleted_at') IS NULL
      AND CASE WHEN p_scope_type = 'portfolio'
               THEN coalesce(to_jsonb(i) ->> 'portfolio_override_id', k.portfolio_id::text) = v_sid
               ELSE EXISTS (SELECT 1 FROM pg_temp.wb_snap_tmp t WHERE t.k = 'concept:' || k.id) END;
  END IF;

  -- المراحل تحت أعمالها
  INSERT INTO pg_temp.wb_snap_tmp (k, entity, row_id, pk, council_id, data)
  SELECT 'phase:' || ph.id, 'phase', ph.id::text, 'item:' || ph.item_id, t.council_id, to_jsonb(ph) - v_drop
  FROM wb_project_phases ph JOIN pg_temp.wb_snap_tmp t ON t.entity = 'item' AND t.row_id = ph.item_id::text;

  -- المسار من الجذر؛ ما لا يصل إلى الجذر لا يدخل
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

  -- التجميع: المجاميع + الأبناء المباشرون للجذر (مرآة rollup في js/baseline-model.js)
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
    WHERE s.scope_type = p_scope_type AND s.scope_id = v_sid ORDER BY s.taken_at DESC, s.id DESC LIMIT 1;

  -- الكتل (إزالة التكرار بالبصمة)
  INSERT INTO wb_snap_blob (row_hash, entity, data)
  SELECT DISTINCT ON (t.rh) t.rh, t.entity, t.data FROM pg_temp.wb_snap_tmp t ORDER BY t.rh, t.k
  ON CONFLICT (row_hash) DO NOTHING;
  GET DIAGNOSTICS v_new = ROW_COUNT;

  INSERT INTO wb_snap (id, batch_id, scope_type, scope_id, org_id, council_id, kind, trigger_ref, name, note, taken_at, taken_by,
                       requested_at, schema_ver, row_count, bytes, rollup, fin_included, content_hash, prev_hash)
  VALUES (v_id, v_id, p_scope_type, v_sid, v_org, v_council, p_kind, p_trigger, v_name, v_note, v_at, v_uid,
          p_requested_at, 1, v_rows, v_bytes, v_rollup, false, v_hash, v_prev);

  INSERT INTO wb_snap_member (snap_id, entity, row_id, row_hash, parent_id, path, council_id,
                              start_date, end_date, status, health, progress)
  SELECT v_id, t.entity, t.row_id, t.rh, nullif(substr(t.pk, strpos(t.pk, ':') + 1), ''), t.path, t.council_id,
         CASE WHEN (t.data ->> 'start_date') ~ '^\d{4}-\d{2}-\d{2}$' THEN (t.data ->> 'start_date')::date END,
         CASE WHEN (t.data ->> 'end_date') ~ '^\d{4}-\d{2}-\d{2}$' THEN (t.data ->> 'end_date')::date END,
         left(t.data ->> 'status', 40), left(t.data ->> 'health', 40),
         CASE WHEN (t.data ->> 'progress') ~ '^\d{1,3}$' THEN least(100, (t.data ->> 'progress')::int)::smallint END
  FROM pg_temp.wb_snap_tmp t;

  RETURN jsonb_build_object('id', v_id, 'taken_at', v_at, 'scope_type', p_scope_type, 'scope_id', v_sid,
    'content_hash', encode(v_hash, 'hex'), 'prev_hash', encode(v_prev, 'hex'), 'row_count', v_rows,
    'new_blobs', v_new, 'unchanged', v_prev IS NOT DISTINCT FROM v_hash, 'rollup', v_rollup);
END $$;
REVOKE ALL ON FUNCTION public.wb_snap_capture_core(text, text, text, text, text, jsonb, uuid, timestamptz) FROM public, anon, authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
