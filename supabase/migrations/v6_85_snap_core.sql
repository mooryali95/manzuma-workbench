-- ═══════════════════════════════════════════════════════════════
-- v6_85_snap_core.sql · خطوط الأساس واللقطات، المرحلة م1 «الأساس الآمن» (docs/BASELINE_CONCEPT.md §7–§9)
--
--   1) القدرات: snapshot.read · snapshot.capture · snapshot.export · snapshot.schedule · baseline.propose · baseline.approve
--      تُضاف إلى wb_roles (المالك كلها؛ الحزم الأخرى ما يلزم) وإلى قيد wb_grants.cap. مرآتها js/caps-model.js.
--   2) الجداول (ملحقة فقط): wb_snap (الرأس) · wb_snap_member (العضوية) · wb_snap_blob (كتل المحتوى بالبصمة).
--      البصمة SHA-256 لنص jsonb القانوني (extensions.digest من pgcrypto)، وبصمة الجذر لأسطر «entity:row_id:hex»
--      مرتّبة (COLLATE "C") مفصولة بسطر جديد. مرآتها js/baseline-model.js (canonical · rowHash · rootHash · rollup).
--   3) الحراسة: مشغّلات BEFORE UPDATE OR DELETE وBEFORE TRUNCATE ترفض أي تعديل أو حذف على الجداول الثلاثة
--      (لكل الجلسات، والخدمة كذلك؛ التنظيف الدوري م5 يُضاف لاحقاً بآلية صريحة).
--   4) RLS: wb_snap يُقرأ عبر wb_snap_can_read (المالك؛ أو snapshot.read بعد تفعيل مركز الصلاحيات؛ أو رؤية المجلس قبله).
--      wb_snap_member وwb_snap_blob بلا قراءة مباشرة: عبر wb_snap_rows وwb_snap_verify فقط. لا كتابة مباشرة لأي دور.
--   5) الدوال (SECURITY DEFINER · search_path ثابت · REVOKE من public/anon · GRANT لـ authenticated · فحص داخلي):
--      wb_snap_capture(scope_type, scope_id, name, note) · wb_snap_rows(snap_id, entities[]) · wb_snap_verify(snap_id).
--   لا مبالغ مالية في اللقطة (wb_item_finance وwb_fin_snapshot خارجها؛ المالية في م4 مع القناع).
--   النطاقات المدعومة الآن: org · council · portfolio · project (brand وphase محجوزة في القيد للمراحل التالية).
-- متكرر بأمان. يُشغَّل بعد v6_79 وv6_83.
-- التراجع (قبل وجود لقطات يُعتمد عليها):
--   DROP FUNCTION IF EXISTS public.wb_snap_capture(text, text, text, text), public.wb_snap_rows(uuid, text[]),
--     public.wb_snap_verify(uuid), public.wb_snap_can_read(text, text, text);
--   DROP TABLE IF EXISTS public.wb_snap_member, public.wb_snap, public.wb_snap_blob;   (المشغّلات تُحذف معها)
--   DROP FUNCTION IF EXISTS public.wb_snap_append_only();
--   ثم أعد بذرة wb_roles من v6_79 وقيد wb_grants_cap_check بقائمته القديمة.
-- ═══════════════════════════════════════════════════════════════

BEGIN;

-- ─── 0) pgcrypto في مخطط extensions (Supabase) ───
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
DO $$
BEGIN
  IF to_regprocedure('extensions.digest(bytea, text)') IS NULL THEN
    RAISE EXCEPTION 'v6_85: extensions.digest غير موجودة (pgcrypto مثبتة في مخطط آخر؟) — انقلها إلى extensions أولاً';
  END IF;
END $$;

-- ─── 1) القدرات ───
ALTER TABLE public.wb_grants DROP CONSTRAINT IF EXISTS wb_grants_cap_check;
ALTER TABLE public.wb_grants ADD CONSTRAINT wb_grants_cap_check CHECK (cap IS NULL OR cap IN (
  'read','propose','write','delete','structure','decide','finance.read','finance.link','assign','grant','admin.data',
  'snapshot.read','snapshot.capture','snapshot.export','snapshot.schedule','baseline.propose','baseline.approve'));

INSERT INTO public.wb_roles (key, label_ar, caps, grantable) VALUES
  ('owner',          'مالك',         ARRAY['read','propose','write','delete','structure','decide','finance.read','finance.link','assign','grant','admin.data','snapshot.read','snapshot.capture','snapshot.export','snapshot.schedule','baseline.propose','baseline.approve'], false),
  ('admin',          'مسؤول',        ARRAY['read','propose','write','delete','structure','decide','assign','snapshot.read','snapshot.capture','snapshot.export','baseline.propose'], true),
  ('editor',         'محرر',         ARRAY['read','propose','write','delete','decide','snapshot.read','snapshot.capture','snapshot.export','baseline.propose'], true),
  ('pm',             'مدير مشروع',   ARRAY['read','propose','write','assign','snapshot.read','snapshot.capture','baseline.propose'], true),
  ('finance_viewer', 'مطّلع مالي',   ARRAY['read','finance.read','snapshot.read'], true),
  ('contributor',    'مقترِح',       ARRAY['read','propose','snapshot.read'], true),
  ('viewer',         'مشاهد',        ARRAY['read','snapshot.read'], true)
ON CONFLICT (key) DO UPDATE SET label_ar = EXCLUDED.label_ar, caps = EXCLUDED.caps, grantable = EXCLUDED.grantable;

-- ─── 2) الجداول ───
CREATE TABLE IF NOT EXISTS public.wb_snap (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id     uuid NOT NULL,
  parent_snap  uuid REFERENCES public.wb_snap(id),
  scope_type   text NOT NULL CHECK (scope_type IN ('org','council','portfolio','brand','project','phase')),
  scope_id     text NOT NULL,
  org_id       text,
  council_id   text,
  kind         text NOT NULL DEFAULT 'manual' CHECK (kind IN ('manual','scheduled','event','pre_action','migrated')),
  trigger_ref  jsonb,
  name         text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 200),
  note         text CHECK (note IS NULL OR length(note) <= 2000),
  taken_at     timestamptz NOT NULL DEFAULT now(),
  taken_by     uuid,
  requested_at timestamptz,
  schema_ver   int NOT NULL,
  row_count    int NOT NULL,
  bytes        bigint NOT NULL,
  rollup       jsonb NOT NULL,
  fin_included boolean NOT NULL DEFAULT false CHECK (NOT fin_included),   -- م4 يرفع هذا القيد مع القناع
  fin_as_of    timestamptz,
  content_hash bytea NOT NULL CHECK (octet_length(content_hash) = 32),
  prev_hash    bytea CHECK (prev_hash IS NULL OR octet_length(prev_hash) = 32),
  retain_until date,
  hidden_at    timestamptz
);
CREATE INDEX IF NOT EXISTS wb_snap_scope_idx ON public.wb_snap (scope_type, scope_id, taken_at DESC);
CREATE INDEX IF NOT EXISTS wb_snap_org_idx   ON public.wb_snap (org_id, taken_at DESC);
CREATE INDEX IF NOT EXISTS wb_snap_council_idx ON public.wb_snap (council_id, taken_at DESC);

CREATE TABLE IF NOT EXISTS public.wb_snap_blob (
  row_hash bytea PRIMARY KEY CHECK (octet_length(row_hash) = 32),
  entity   text NOT NULL,
  data     jsonb NOT NULL
);

-- بلا مفتاح أجنبي إلى الجداول الحية عمداً: تبقى لقطة ما حُذف
CREATE TABLE IF NOT EXISTS public.wb_snap_member (
  snap_id    uuid NOT NULL REFERENCES public.wb_snap(id),
  entity     text NOT NULL CHECK (entity IN ('org','council','portfolio','concept','item','phase')),
  row_id     text NOT NULL,
  row_hash   bytea NOT NULL REFERENCES public.wb_snap_blob(row_hash),
  parent_id  text,
  path       text NOT NULL,
  council_id text,
  start_date date,
  end_date   date,
  status     text,
  health     text,
  progress   smallint CHECK (progress IS NULL OR progress BETWEEN 0 AND 100),
  PRIMARY KEY (snap_id, entity, row_id)
);
CREATE INDEX IF NOT EXISTS wb_snap_member_row_idx  ON public.wb_snap_member (entity, row_id, snap_id);
CREATE INDEX IF NOT EXISTS wb_snap_member_path_idx ON public.wb_snap_member (snap_id, path text_pattern_ops);
CREATE INDEX IF NOT EXISTS wb_snap_member_hash_idx ON public.wb_snap_member (row_hash);

-- ─── 3) الحراسة: ملحقة فقط ───
CREATE OR REPLACE FUNCTION public.wb_snap_append_only()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  RAISE EXCEPTION '% is append-only (اللقطات لا تُعدَّل ولا تُحذف)', TG_TABLE_NAME USING ERRCODE = '42501';
END $$;
REVOKE ALL ON FUNCTION public.wb_snap_append_only() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS wb_snap_ro ON public.wb_snap;
CREATE TRIGGER wb_snap_ro BEFORE UPDATE OR DELETE ON public.wb_snap
  FOR EACH ROW EXECUTE FUNCTION public.wb_snap_append_only();
DROP TRIGGER IF EXISTS wb_snap_no_truncate ON public.wb_snap;
CREATE TRIGGER wb_snap_no_truncate BEFORE TRUNCATE ON public.wb_snap
  FOR EACH STATEMENT EXECUTE FUNCTION public.wb_snap_append_only();
DROP TRIGGER IF EXISTS wb_snap_member_ro ON public.wb_snap_member;
CREATE TRIGGER wb_snap_member_ro BEFORE UPDATE OR DELETE ON public.wb_snap_member
  FOR EACH ROW EXECUTE FUNCTION public.wb_snap_append_only();
DROP TRIGGER IF EXISTS wb_snap_member_no_truncate ON public.wb_snap_member;
CREATE TRIGGER wb_snap_member_no_truncate BEFORE TRUNCATE ON public.wb_snap_member
  FOR EACH STATEMENT EXECUTE FUNCTION public.wb_snap_append_only();
DROP TRIGGER IF EXISTS wb_snap_blob_ro ON public.wb_snap_blob;
CREATE TRIGGER wb_snap_blob_ro BEFORE UPDATE OR DELETE ON public.wb_snap_blob
  FOR EACH ROW EXECUTE FUNCTION public.wb_snap_append_only();
DROP TRIGGER IF EXISTS wb_snap_blob_no_truncate ON public.wb_snap_blob;
CREATE TRIGGER wb_snap_blob_no_truncate BEFORE TRUNCATE ON public.wb_snap_blob
  FOR EACH STATEMENT EXECUTE FUNCTION public.wb_snap_append_only();

-- ─── 4) القراءة ───
-- المالك دائماً؛ بعد تفعيل مركز الصلاحيات: snapshot.read على النطاق؛ قبله: لقطات الكيان بمنحة snapshot.read صريحة،
-- وغيرها برؤية المجلس المختوم في الرأس (wb_can_see_council، كقراءة الجداول الحية).
CREATE OR REPLACE FUNCTION public.wb_snap_can_read(p_scope_type text, p_scope_id text, p_council_id text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL THEN false
    WHEN coalesce(public.wb_current_role() = 'owner', false) THEN true
    WHEN p_scope_type NOT IN ('org', 'council', 'portfolio', 'project') THEN false
    WHEN public.wb_caps_enforced() OR p_scope_type = 'org'
      THEN coalesce(public.wb_has_cap(p_scope_type, p_scope_id, 'snapshot.read'), false)
    ELSE p_council_id IS NOT NULL AND coalesce(public.wb_can_see_council(p_council_id), false) END;
$$;
REVOKE ALL ON FUNCTION public.wb_snap_can_read(text, text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_snap_can_read(text, text, text) TO authenticated;

ALTER TABLE public.wb_snap        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wb_snap_member ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wb_snap_blob   ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS wb_snap_read ON public.wb_snap;
CREATE POLICY wb_snap_read ON public.wb_snap FOR SELECT TO authenticated
  USING (public.wb_snap_can_read(scope_type, scope_id, council_id));
-- العضوية والكتل: لا سياسة = لا قراءة مباشرة
REVOKE ALL ON public.wb_snap, public.wb_snap_member, public.wb_snap_blob FROM public, anon, authenticated;
GRANT SELECT ON public.wb_snap TO authenticated;

-- ─── 5) الالتقاط ───
-- timezone ثابت (UTC) لأن to_jsonb(timestamptz) يتبع منطقة الجلسة؛ بغيره تتغير البصمة بلا تغيير.
CREATE OR REPLACE FUNCTION public.wb_snap_capture(p_scope_type text, p_scope_id text, p_name text, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp SET timezone = 'UTC' AS $$
DECLARE
  v_uid     uuid := auth.uid();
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
  IF v_uid IS NULL THEN RAISE EXCEPTION 'تسجيل الدخول مطلوب' USING ERRCODE = '42501'; END IF;
  IF p_scope_type IS NULL OR p_scope_type NOT IN ('org', 'council', 'portfolio', 'project') OR v_sid = '' THEN
    RAISE EXCEPTION 'اختر نطاقاً واحداً (كياناً أو مجلساً أو محفظة أو عملاً)' USING ERRCODE = '22023';
  END IF;
  IF v_name = '' THEN RAISE EXCEPTION 'اسم اللقطة مطلوب' USING ERRCODE = '22023'; END IF;
  IF length(v_name) > 200 THEN RAISE EXCEPTION 'الاسم أطول من 200 حرف' USING ERRCODE = '22023'; END IF;
  IF length(coalesce(v_note, '')) > 2000 THEN RAISE EXCEPTION 'الملاحظة أطول من 2000 حرف' USING ERRCODE = '22023'; END IF;

  -- القدرة أولاً (قبل كشف وجود النطاق): المالك أو snapshot.capture على النطاق (تشترط read عليه)
  IF NOT (coalesce(public.wb_current_role() = 'owner', false)
          OR coalesce(public.wb_has_cap(p_scope_type, v_sid, 'snapshot.capture'), false)) THEN
    RAISE EXCEPTION 'لا صلاحية لالتقاط لقطة لهذا النطاق' USING ERRCODE = '42501';
  END IF;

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

  INSERT INTO wb_snap (id, batch_id, scope_type, scope_id, org_id, council_id, kind, name, note, taken_at, taken_by,
                       schema_ver, row_count, bytes, rollup, fin_included, content_hash, prev_hash)
  VALUES (v_id, v_id, p_scope_type, v_sid, v_org, v_council, 'manual', v_name, v_note, v_at, v_uid,
          1, v_rows, v_bytes, v_rollup, false, v_hash, v_prev);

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
REVOKE ALL ON FUNCTION public.wb_snap_capture(text, text, text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_snap_capture(text, text, text, text) TO authenticated;   -- تتحقق من القدرة

-- ─── 6) قراءة المحتوى ───
-- اللقطة غير الموجودة وغير المسموحة بالرسالة نفسها (لا كشف للوجود). صفوف المجالس التي لا يراها القارئ تُحجب
-- (لقطة الكيان تشمل مجالس عدة).
CREATE OR REPLACE FUNCTION public.wb_snap_rows(p_snap_id uuid, p_entities text[] DEFAULT NULL)
RETURNS TABLE (entity text, row_id text, parent_id text, path text, start_date date, end_date date,
               status text, health text, progress smallint, row_hash text, data jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
#variable_conflict use_column
DECLARE s record; v_owner boolean := coalesce(public.wb_current_role() = 'owner', false);
BEGIN
  SELECT w.scope_type, w.scope_id, w.council_id INTO s FROM wb_snap w WHERE w.id = p_snap_id;
  IF NOT FOUND OR NOT public.wb_snap_can_read(s.scope_type, s.scope_id, s.council_id) THEN
    RAISE EXCEPTION 'اللقطة غير موجودة أو غير مسموحة' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT m.entity, m.row_id, m.parent_id, m.path, m.start_date, m.end_date, m.status, m.health, m.progress,
         encode(m.row_hash, 'hex'), b.data
  FROM wb_snap_member m JOIN wb_snap_blob b ON b.row_hash = m.row_hash
  WHERE m.snap_id = p_snap_id
    AND (p_entities IS NULL OR m.entity = ANY (p_entities))
    AND (v_owner OR m.council_id IS NULL OR coalesce(public.wb_can_see_council(m.council_id), false))
  ORDER BY m.path COLLATE "C";
END $$;
REVOKE ALL ON FUNCTION public.wb_snap_rows(uuid, text[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_snap_rows(uuid, text[]) TO authenticated;

-- ─── 7) التحقق: إعادة حساب بصمة كل كتلة وبصمة الجذر ───
CREATE OR REPLACE FUNCTION public.wb_snap_verify(p_snap_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE s record; v_rows int; v_bad int; v_root bytea;
BEGIN
  SELECT w.scope_type, w.scope_id, w.council_id, w.content_hash, w.row_count INTO s FROM wb_snap w WHERE w.id = p_snap_id;
  IF NOT FOUND OR NOT public.wb_snap_can_read(s.scope_type, s.scope_id, s.council_id) THEN
    RAISE EXCEPTION 'اللقطة غير موجودة أو غير مسموحة' USING ERRCODE = '42501';
  END IF;
  SELECT count(*),
         count(*) FILTER (WHERE extensions.digest(convert_to(b.data::text, 'UTF8'), 'sha256') IS DISTINCT FROM m.row_hash),
         extensions.digest(convert_to(coalesce(string_agg(m.entity || ':' || m.row_id || ':' || encode(m.row_hash, 'hex'), E'\n'
                             ORDER BY m.entity COLLATE "C", m.row_id COLLATE "C"), ''), 'UTF8'), 'sha256')
    INTO v_rows, v_bad, v_root
  FROM wb_snap_member m LEFT JOIN wb_snap_blob b ON b.row_hash = m.row_hash
  WHERE m.snap_id = p_snap_id;
  RETURN jsonb_build_object('ok', v_bad = 0 AND v_root = s.content_hash AND v_rows = s.row_count,
    'rows', v_rows, 'bad_rows', v_bad, 'root_ok', v_root = s.content_hash, 'count_ok', v_rows = s.row_count,
    'content_hash', encode(s.content_hash, 'hex'));
END $$;
REVOKE ALL ON FUNCTION public.wb_snap_verify(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_snap_verify(uuid) TO authenticated;

COMMIT;
