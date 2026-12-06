-- ═══════════════════════════════════════════════════════════════
-- v6_89 — خطوط الأساس م5: الأتمتة والاستبقاء (docs/BASELINE_CONCEPT.md §7، قرارات المالك في م5)
--  • wb_snap_capture_core(...)  نواة الالتقاط (جسم v6_85 منقولاً بلا فحص القدرة) مع النوع ومرجع الحدث ووقت الطلب.
--      wb_snap_capture يبقى بتوقيعه للمستخدم: يتحقق من الدخول والقدرة ثم يستدعي النواة (manual).
--  • wb_snap_seal_fin(snap)     ختم مالية «رؤية» للقطة (كما في wb_snap_capture_fin) لمسارات النظام.
--  • wb_snap_queue              طابور اللقطات التلقائية؛ wb_snap_queue_run يفرغه كل دقيقة (pg_cron)، ثلاث محاولات.
--  • الأحداث (قرار المالك): اعتماد قرار (إدراج wb_decisions) وبوابة مرحلة (تغيّر status في wb_project_phases)
--      ← لقطة حدث للعمل خلال دقيقة؛ الأرشفة ← لقطة «قبل فعل حساس» متزامنة قبل التحديث، والاستعادة ← لقطة حدث.
--      أوامر التغيير من «رؤية» لا تولّد لقطة (قرار المالك).
--  • الدورية (قرار المالك): لكل مجلس فعّال، أسبوعية (الأحد 00:05 بالرياض) وشهرية (اليوم الأول 00:10 بالرياض).
--  • الاستبقاء: wb_snap_prune يُخفي (hidden_at) الأسبوعية الأقدم من 12 أسبوعاً؛ الشهرية دائمة،
--      ولا يمس لقطة مرتبطة بخط أساس (غير مرفوض). الإخفاء وحده مسموح على الرأس (wb_snap_head_guard)؛ لا حذف.
-- يُشغَّل بعد v6_85 وv6_87 وv6_88. متكرر بأمان (idempotent).
-- التراجع:
--   SELECT cron.unschedule(j) FROM unnest(ARRAY['wb-snap-queue','wb-snap-weekly','wb-snap-monthly','wb-snap-prune']) j
--     WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = j);
--   DROP TRIGGER IF EXISTS wb_snap_on_decision ON public.wb_decisions;
--   DROP TRIGGER IF EXISTS wb_snap_on_phase_gate ON public.wb_project_phases;
--   DROP TRIGGER IF EXISTS wb_snap_on_archive ON public.wb_items; DROP TRIGGER IF EXISTS wb_snap_on_restore ON public.wb_items;
--   (ثم إعادة wb_snap_ro إلى wb_snap_append_only وإعادة جسم wb_snap_capture من v6_85)
-- ═══════════════════════════════════════════════════════════════

BEGIN;

-- ─── 1) النواة ───
-- timezone ثابت (UTC) لأن to_jsonb(timestamptz) يتبع منطقة الجلسة؛ بغيره تتغير البصمة بلا تغيير.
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

-- الالتقاط اليدوي: التوقيع والرسائل كما في v6_85
CREATE OR REPLACE FUNCTION public.wb_snap_capture(p_scope_type text, p_scope_id text, p_name text, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp SET timezone = 'UTC' AS $$
DECLARE v_uid uuid := auth.uid(); v_sid text := btrim(coalesce(p_scope_id, ''));
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'تسجيل الدخول مطلوب' USING ERRCODE = '42501'; END IF;
  IF p_scope_type IS NULL OR p_scope_type NOT IN ('org', 'council', 'portfolio', 'project') OR v_sid = '' THEN
    RAISE EXCEPTION 'اختر نطاقاً واحداً (كياناً أو مجلساً أو محفظة أو عملاً)' USING ERRCODE = '22023';
  END IF;
  IF NOT (coalesce(public.wb_current_role() = 'owner', false)
          OR coalesce(public.wb_has_cap(p_scope_type, v_sid, 'snapshot.capture'), false)) THEN
    RAISE EXCEPTION 'لا صلاحية لالتقاط لقطة لهذا النطاق' USING ERRCODE = '42501';
  END IF;
  RETURN public.wb_snap_capture_core(p_scope_type, v_sid, p_name, p_note, 'manual', NULL, v_uid, NULL);
END $$;
REVOKE ALL ON FUNCTION public.wb_snap_capture(text, text, text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_snap_capture(text, text, text, text) TO authenticated;

-- ─── 2) ختم المالية لمسارات النظام (مرآة wb_snap_capture_fin في v6_88) ───
CREATE OR REPLACE FUNCTION public.wb_snap_seal_fin(p_snap uuid)
RETURNS int LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp SET timezone = 'UTC' AS $$
DECLARE v_n int; v_hash bytea; v_min timestamptz; v_max timestamptz;
BEGIN
  INSERT INTO wb_snap_fin (snap_id, item_id, council_id, as_of, row_hash, data)
  SELECT p_snap, m.row_id, m.council_id, f.as_of, extensions.digest(convert_to(d.data::text, 'UTF8'), 'sha256'), d.data
  FROM wb_snap_member m
  JOIN wb_fin_snapshot f ON f.item_id::text = m.row_id
  JOIN wb_finance_links l ON l.item_id = f.item_id AND l.status = 'linked' AND l.ruya_project_id = f.ruya_project_id
  CROSS JOIN LATERAL (SELECT jsonb_build_object(
      'item_id', f.item_id::text, 'ruya_project_id', f.ruya_project_id, 'currency', f.currency,
      'contract_value', f.contract_value, 'effective_contract_value', f.effective_contract_value,
      'bac', f.bac, 'counted_expenses', f.counted_expenses, 'pv', f.pv, 'ev', f.ev, 'cpi', f.cpi, 'eac', f.eac,
      'data_quality_flags', to_jsonb(f.data_quality_flags), 'as_of', f.as_of, 'computed_at', f.computed_at) AS data) d
  WHERE m.snap_id = p_snap AND m.entity = 'item';
  SELECT count(*), min(x.as_of), max(x.as_of),
         extensions.digest(convert_to(coalesce(string_agg(x.item_id || ':' || encode(x.row_hash, 'hex'), E'\n'
                             ORDER BY x.item_id COLLATE "C"), ''), 'UTF8'), 'sha256')
    INTO v_n, v_min, v_max, v_hash FROM wb_snap_fin x WHERE x.snap_id = p_snap;
  INSERT INTO wb_snap_fin_seal (snap_id, fin_hash, n, as_of_min, as_of_max) VALUES (p_snap, v_hash, v_n, v_min, v_max);
  RETURN v_n;
END $$;
REVOKE ALL ON FUNCTION public.wb_snap_seal_fin(uuid) FROM public, anon, authenticated;

-- ─── 3) الرأس: الإخفاء وحده مسموح (للاستبقاء)، ولا حذف ───
CREATE OR REPLACE FUNCTION public.wb_snap_head_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.hidden_at IS NULL AND NEW.hidden_at IS NOT NULL
     AND (to_jsonb(NEW) - 'hidden_at') = (to_jsonb(OLD) - 'hidden_at') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION '% is append-only (اللقطات لا تُعدَّل ولا تُحذف؛ الإخفاء للاستبقاء وحده)', TG_TABLE_NAME USING ERRCODE = '42501';
END $$;
REVOKE ALL ON FUNCTION public.wb_snap_head_guard() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS wb_snap_ro ON public.wb_snap;
CREATE TRIGGER wb_snap_ro BEFORE UPDATE OR DELETE ON public.wb_snap
  FOR EACH ROW EXECUTE FUNCTION public.wb_snap_head_guard();

-- ─── 4) الطابور ───
CREATE TABLE IF NOT EXISTS public.wb_snap_queue (
  id           bigserial PRIMARY KEY,
  scope_type   text NOT NULL CHECK (scope_type IN ('org', 'council', 'portfolio', 'project')),
  scope_id     text NOT NULL,
  kind         text NOT NULL CHECK (kind IN ('scheduled', 'event')),
  name         text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 200),
  trigger_ref  jsonb NOT NULL DEFAULT '{}'::jsonb,
  requested_at timestamptz NOT NULL DEFAULT now(),
  requested_by uuid,
  attempts     int NOT NULL DEFAULT 0,
  done_at      timestamptz,
  snap_id      uuid REFERENCES public.wb_snap(id),
  error        text
);
-- طلب واحد معلّق لكل نطاق ومرجع (لا تكرار من مشغّلين متتاليين أو دورة مجدول مكررة)
CREATE UNIQUE INDEX IF NOT EXISTS wb_snap_queue_pending ON public.wb_snap_queue (scope_type, scope_id, kind, trigger_ref) WHERE done_at IS NULL;
CREATE INDEX IF NOT EXISTS wb_snap_queue_todo ON public.wb_snap_queue (id) WHERE done_at IS NULL;
ALTER TABLE public.wb_snap_queue ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wb_snap_queue FROM public, anon, authenticated;
GRANT SELECT ON public.wb_snap_queue TO authenticated;
DROP POLICY IF EXISTS wb_snap_queue_owner_read ON public.wb_snap_queue;
CREATE POLICY wb_snap_queue_owner_read ON public.wb_snap_queue FOR SELECT TO authenticated
  USING (coalesce(public.wb_current_role() = 'owner', false));

CREATE OR REPLACE FUNCTION public.wb_snap_enqueue(p_scope_type text, p_scope_id text, p_kind text, p_name text, p_ref jsonb)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF p_scope_id IS NULL OR btrim(p_scope_id) = '' THEN RETURN; END IF;
  INSERT INTO wb_snap_queue (scope_type, scope_id, kind, name, trigger_ref, requested_by)
  VALUES (p_scope_type, p_scope_id, p_kind, left(coalesce(nullif(btrim(p_name), ''), 'لقطة تلقائية'), 200), coalesce(p_ref, '{}'::jsonb), auth.uid())
  ON CONFLICT DO NOTHING;
END $$;
REVOKE ALL ON FUNCTION public.wb_snap_enqueue(text, text, text, text, jsonb) FROM public, anon, authenticated;

-- يفرغ الطابور: كل طلب في كتلة مستقلة (فشل واحد لا يوقف الباقي)، ثلاث محاولات ثم يُغلق بخطئه
CREATE OR REPLACE FUNCTION public.wb_snap_queue_run(p_limit int DEFAULT 20)
RETURNS int LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE q record; v jsonb; n int := 0;
BEGIN
  FOR q IN SELECT * FROM wb_snap_queue WHERE done_at IS NULL ORDER BY id LIMIT greatest(1, least(p_limit, 200)) FOR UPDATE SKIP LOCKED LOOP
    BEGIN
      v := public.wb_snap_capture_core(q.scope_type, q.scope_id, q.name, NULL, q.kind, q.trigger_ref, q.requested_by, q.requested_at);
      PERFORM public.wb_snap_seal_fin((v ->> 'id')::uuid);
      UPDATE wb_snap_queue SET done_at = now(), snap_id = (v ->> 'id')::uuid, attempts = attempts + 1, error = NULL WHERE id = q.id;
      n := n + 1;
    EXCEPTION WHEN OTHERS THEN
      UPDATE wb_snap_queue SET attempts = attempts + 1, error = left(SQLERRM, 500),
        done_at = CASE WHEN attempts + 1 >= 3 THEN now() END WHERE id = q.id;
    END;
  END LOOP;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.wb_snap_queue_run(int) FROM public, anon, authenticated;

-- ─── 5) الأحداث ───
CREATE OR REPLACE FUNCTION public.wb_snap_on_decision()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM public.wb_snap_enqueue('project', NEW.item_id::text, 'event', 'قرار: ' || left(NEW.outcome, 120),
    jsonb_build_object('event', 'decision', 'decision_id', NEW.id::text));
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.wb_snap_on_decision() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS wb_snap_on_decision ON public.wb_decisions;
CREATE TRIGGER wb_snap_on_decision AFTER INSERT ON public.wb_decisions
  FOR EACH ROW EXECUTE FUNCTION public.wb_snap_on_decision();

CREATE OR REPLACE FUNCTION public.wb_snap_on_phase_gate()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM public.wb_snap_enqueue('project', NEW.item_id::text, 'event',
    'بوابة مرحلة: ' || left(coalesce(NEW.name, ''), 80) || ' (' || coalesce(OLD.status, '—') || ' ← ' || coalesce(NEW.status, '—') || ')',
    jsonb_build_object('event', 'phase_gate', 'phase_id', NEW.id::text, 'from', OLD.status, 'to', NEW.status));
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.wb_snap_on_phase_gate() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS wb_snap_on_phase_gate ON public.wb_project_phases;
CREATE TRIGGER wb_snap_on_phase_gate AFTER UPDATE OF status ON public.wb_project_phases
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION public.wb_snap_on_phase_gate();

-- الأرشفة: لقطة متزامنة قبل التحديث (الحالة قبل الفعل)؛ فشلها لا يمنع الأرشفة ويُسجَّل في الطابور
CREATE OR REPLACE FUNCTION public.wb_snap_on_archive()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp SET timezone = 'UTC' AS $$
DECLARE v jsonb;
BEGIN
  BEGIN
    v := public.wb_snap_capture_core('project', OLD.id::text, 'قبل الأرشفة: ' || left(coalesce(OLD.name, OLD.id::text), 120), NULL,
      'pre_action', jsonb_build_object('event', 'archive', 'item_id', OLD.id::text), auth.uid(), now());
    PERFORM public.wb_snap_seal_fin((v ->> 'id')::uuid);
  EXCEPTION WHEN OTHERS THEN
    INSERT INTO wb_snap_queue (scope_type, scope_id, kind, name, trigger_ref, requested_by, attempts, done_at, error)
    VALUES ('project', OLD.id::text, 'event', 'قبل الأرشفة (تعذّرت)', jsonb_build_object('event', 'archive', 'item_id', OLD.id::text, 'at', now()),
      auth.uid(), 1, now(), left(SQLERRM, 500));
  END;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.wb_snap_on_archive() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS wb_snap_on_archive ON public.wb_items;
CREATE TRIGGER wb_snap_on_archive BEFORE UPDATE OF status ON public.wb_items
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM 'archived' AND NEW.status = 'archived') EXECUTE FUNCTION public.wb_snap_on_archive();

CREATE OR REPLACE FUNCTION public.wb_snap_on_restore()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM public.wb_snap_enqueue('project', NEW.id::text, 'event', 'بعد الاستعادة: ' || left(coalesce(NEW.name, NEW.id::text), 120),
    jsonb_build_object('event', 'restore', 'item_id', NEW.id::text, 'at', now()));
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.wb_snap_on_restore() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS wb_snap_on_restore ON public.wb_items;
CREATE TRIGGER wb_snap_on_restore AFTER UPDATE OF status ON public.wb_items
  FOR EACH ROW WHEN (OLD.status = 'archived' AND NEW.status IS DISTINCT FROM 'archived') EXECUTE FUNCTION public.wb_snap_on_restore();

-- ─── 6) الدورية: لكل مجلس فعّال، بتوقيت الرياض ───
CREATE OR REPLACE FUNCTION public.wb_snap_schedule_run(p_cadence text)
RETURNS int LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_day date := (now() AT TIME ZONE 'Asia/Riyadh')::date; v_period text; v_label text; n int := 0; c record;
BEGIN
  IF p_cadence = 'weekly' THEN
    v_period := to_char(v_day, 'IYYY-"W"IW'); v_label := 'دورية أسبوعية ' || v_period;
  ELSIF p_cadence = 'monthly' THEN
    IF extract(day FROM v_day) <> 1 THEN RETURN 0; END IF;   -- تُستدعى يومياً وتعمل في اليوم الأول فقط
    v_period := to_char(v_day, 'YYYY-MM'); v_label := 'دورية شهرية ' || v_period;
  ELSE
    RAISE EXCEPTION 'إيقاع غير معروف' USING ERRCODE = '22023';
  END IF;
  FOR c IN SELECT w.id::text AS id FROM wb_councils w
           WHERE (to_jsonb(w) ->> 'deleted_at') IS NULL AND coalesce(to_jsonb(w) ->> 'status', 'active') = 'active' LOOP
    PERFORM public.wb_snap_enqueue('council', c.id, 'scheduled', v_label,
      jsonb_build_object('cadence', p_cadence, 'period', v_period));
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.wb_snap_schedule_run(text) FROM public, anon, authenticated;

-- ─── 7) الاستبقاء: الأسبوعية 12 أسبوعاً، والشهرية دائمة، وما تحت خط أساس لا يُمس ───
CREATE OR REPLACE FUNCTION public.wb_snap_prune()
RETURNS int LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE n int;
BEGIN
  UPDATE wb_snap s SET hidden_at = now()
  WHERE s.hidden_at IS NULL AND s.kind = 'scheduled' AND s.trigger_ref ->> 'cadence' = 'weekly'
    AND s.taken_at < now() - interval '12 weeks'
    AND NOT EXISTS (SELECT 1 FROM wb_baseline b WHERE b.snap_id = s.id AND b.state <> 'rejected');
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.wb_snap_prune() FROM public, anon, authenticated;

-- ─── 8) المهام (إن كان pg_cron مفعّلاً). أوقات UTC: الرياض = UTC+3 ───
DO $$
DECLARE j record;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    FOR j IN SELECT * FROM (VALUES
        ('wb-snap-queue',   '* * * * *',  'SELECT public.wb_snap_queue_run(20)'),
        ('wb-snap-weekly',  '5 21 * * 6', 'SELECT public.wb_snap_schedule_run(''weekly'')'),     -- الأحد 00:05 بالرياض
        ('wb-snap-monthly', '10 21 * * *', 'SELECT public.wb_snap_schedule_run(''monthly'')'),   -- يومياً 00:10 بالرياض، يعمل في اليوم الأول
        ('wb-snap-prune',   '20 21 * * *', 'SELECT public.wb_snap_prune()')) AS t(name, sched, cmd) LOOP
      PERFORM cron.unschedule(j.name) WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = j.name);
      PERFORM cron.schedule(j.name, j.sched, j.cmd);
    END LOOP;
  END IF;
END $$;

COMMIT;
