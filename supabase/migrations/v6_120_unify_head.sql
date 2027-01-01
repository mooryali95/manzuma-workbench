-- للمنظومة (urdgaplsjirwqovpncbn) — ليس لـ«رؤية»
-- ═══════════════════════════════════════════════════════════════
-- v6_120_unify_head.sql — «وحّد»: عملان هما واحد، ورأس البطاقة: إضافة مطلوب وإزالته و«غيّر الموعد»، و«اطلب تعديلاً» من الرابط
-- آمن للتكرار ومعاملة واحدة. يُشغَّل بعد v6_119 (ولا يعدّله). في آخره جدول التحقق: كل خانة true.
-- إن أُعيد تشغيل v6_119 بعده فأعد تشغيل هذا الملف أيضاً: v6_119 يعيد نصوصه هو فوق الدوال الثلاث الملفوفة هنا.
--
--  • التوحيد: لا يُحذف شيء. القديم يُؤرشف ويحمل unified_into، وما تحته ينتقل، وكل خلية تغيّرت تُكتب بقيمتيها في wb_unify فيعيدها «تراجع».
--  • wb_unify لا يقرؤه أحد مباشرة (قد يحمل سطراً مالياً): الحال من wb_unify_state() وحدها.
--  • القفل: انتظار واحد فقط، الأول، ولا شيء في اليد. وما بعده NOWAIT: إما تم كله أو «المنصة مشغولة الآن».
-- التراجع: docs/sql/v6_120_rollback.sql (وقبل تراجع v6_119). الشرح: docs/UNIFY.md
-- ═══════════════════════════════════════════════════════════════
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL search_path = public, extensions;
DO $$ BEGIN
  IF to_regprocedure('public.wb_card_edit(text,jsonb,jsonb)') IS NULL THEN RAISE EXCEPTION 'v6_120: شغّل v6_119 أولاً'; END IF;
END $$;

-- ─── 1) الأعمدة والجدول ───
ALTER TABLE public.wb_items  ADD COLUMN IF NOT EXISTS unified_into text;   -- بلا مفتاح أجنبي: يحرسه wb_unify_guard
ALTER TABLE public.wb_brands ADD COLUMN IF NOT EXISTS unified_into text;
CREATE INDEX IF NOT EXISTS wb_items_unified  ON public.wb_items (unified_into)  WHERE unified_into IS NOT NULL;
CREATE INDEX IF NOT EXISTS wb_brands_unified ON public.wb_brands (unified_into) WHERE unified_into IS NOT NULL;

/* «اطلب تعديلاً» من الرابط: كل طلب ورده وحده، لا في wb_card_updates؛ فالرد على عائق لا يغلق طلباً، ورد الطلب لصاحبه وحده.
   الاسم بلا wb_card_ لأن تحقق v6_118 وv6_119 يعدّ الجداول التي تبدأ به */
CREATE TABLE IF NOT EXISTS public.wb_asks (
  id        text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  item_id   text NOT NULL REFERENCES public.wb_items(id) ON DELETE CASCADE,
  person_id text REFERENCES public.wb_individuals(id) ON DELETE SET NULL,
  channel   text NOT NULL DEFAULT 'link' CHECK (channel IN ('link', 'office')),
  send_key  uuid NOT NULL,                                     -- مفتاح الإرسال نفسه: إعادته لا تكرر الطلب
  at        timestamptz NOT NULL DEFAULT now(),
  text      text NOT NULL CHECK (char_length(text) BETWEEN 1 AND 300),
  reply     text CHECK (char_length(reply) <= 300),
  reply_by  uuid,
  reply_at  timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS wb_asks_once ON public.wb_asks (send_key, item_id);
CREATE INDEX IF NOT EXISTS wb_asks_item ON public.wb_asks (item_id, at DESC);
CREATE INDEX IF NOT EXISTS wb_asks_person ON public.wb_asks (person_id);
ALTER TABLE public.wb_asks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wb_asks FROM public, anon, authenticated;
GRANT SELECT, INSERT ON public.wb_asks TO authenticated;      -- الإدراج للاستعادة من النسخة، للمالك وحده. والكتابة من الدوال
DROP POLICY IF EXISTS wb_asks_read ON public.wb_asks;
DROP POLICY IF EXISTS wb_asks_ins  ON public.wb_asks;
CREATE POLICY wb_asks_read ON public.wb_asks FOR SELECT TO authenticated USING (public.wb_card_can(item_id, true));      -- لمن يرد عليه
CREATE POLICY wb_asks_ins  ON public.wb_asks FOR INSERT TO authenticated WITH CHECK (coalesce(public.wb_current_role() = 'owner', false));
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime' AND NOT puballtables)
     AND NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'wb_asks') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.wb_asks;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.wb_unify (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seq       bigserial NOT NULL,
  a         text NOT NULL,                                     -- done/undone: القديم · not: أصغر المعرّفين
  b         text NOT NULL,                                     -- الباقي
  state     text NOT NULL CHECK (state IN ('done', 'undone', 'not')),
  brand_a   text,
  brand_b   text,
  cells     jsonb NOT NULL DEFAULT '[]',                       -- الدفتر بترتيب الكتابة: {t, k, was, now, w} أو {t, gone}
  note      jsonb,                                             -- أعداد ما انتقل، أو {"restored": true}
  by_user   uuid,
  at        timestamptz NOT NULL DEFAULT now(),
  undone_by uuid,
  undone_at timestamptz,
  CHECK (a <> b)
);
CREATE UNIQUE INDEX IF NOT EXISTS wb_unify_done ON public.wb_unify (a) WHERE state = 'done';
CREATE UNIQUE INDEX IF NOT EXISTS wb_unify_not  ON public.wb_unify (a, b) WHERE state = 'not';
ALTER TABLE public.wb_unify ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wb_unify FROM public, anon, authenticated, service_role;   -- بلا سياسة وبلا منح عمداً
REVOKE ALL ON SEQUENCE public.wb_unify_seq_seq FROM public, anon, authenticated, service_role;

-- ─── 2) القاعدة لكل عمود: f تُختار أو تكمل · p تبقى كما في الخطة · m تنتقل مع غيرها · x أعمدة التوحيد نفسها ───
-- عمود جديد بلا قاعدة يُفشل tests/sql/unify.mjs (S3b)
CREATE OR REPLACE FUNCTION public.wb_unify_rules() RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$ SELECT '{
  "wb_items": {
    "f": ["name","description","responsible_id","orbit_owner","owner","team_ids","entity_id","client_status","entity_type","contracted_at","contracted_by","orbit_stage","orbit_stage_at","orbit_decision","orbit_decision_at",
          "linked_bot_entity_id","planner_project_id","follow_council_id","follow_prev_id","tags","ref_code","ref_code_batch","workshop_id","brand_id"],
    "p": ["id","parent_id","parent_item_id","portfolio_override_id","formation_id","sort_order","orbit_importance","plan_state","plan_lane","plan_lane_batch","import_batch","imported_from","closed_at","closed_by","close_note","close_sync",
          "card_type","card_partner","card_return_on","graduated_to_org_id","is_active","status","archived_at","archived_by","archived_batch","archived_prev_status","deleted_at","deleted_by","deleted_batch","created_at","updated_at"],
    "x": ["unified_into"] },
  "wb_brands": {
    "f": ["name","owner_individual_id","vision","audience","promise","planner_project_id"],
    "p": ["id","description","color","org_id","portfolio_id","sort_order","is_active","status","archived_at","archived_by","archived_batch","archived_prev_status","deleted_at","deleted_by","deleted_batch","created_at","updated_at"],
    "x": ["unified_into"] }
}'::jsonb $$;

-- ─── 3) أدوات صغيرة ───
CREATE OR REPLACE FUNCTION public.wb_unify_has(v jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
  SELECT CASE coalesce(jsonb_typeof(v), 'null') WHEN 'null' THEN false WHEN 'string' THEN btrim(v #>> '{}', E' \t\r\n') <> '' ELSE true END $$;
/* الحال الخاصة كما تقرؤها الواجهة (ownStatus) */
CREATE OR REPLACE FUNCTION public.wb_unify_own(r jsonb) RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
  SELECT CASE WHEN coalesce(r ->> 'status', 'active') = 'active' AND r ->> 'archived_at' IS NOT NULL THEN 'archived' ELSE coalesce(r ->> 'status', 'active') END $$;
CREATE OR REPLACE FUNCTION public.wb_unify_live(r jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
  SELECT r IS NOT NULL AND r ->> 'deleted_at' IS NULL AND coalesce((r ->> 'is_active')::boolean, true) AND public.wb_unify_own(r) <> 'archived' $$;
/* من أعمال الخطة: مرآة inPlan في js/council-board-model.js */
CREATE OR REPLACE FUNCTION public.wb_unify_planned(r jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
  SELECT coalesce(r ->> 'plan_lane' IN ('growth', 'foundation', 'councils', 'enablers'), false) OR coalesce(r ->> 'card_type', '') <> '' OR coalesce(r ->> 'import_batch', '') LIKE 'p27-cards%' $$;
/* المعرّف ← اسمه للعرض، وإلا المعرّف نفسه */
CREATE OR REPLACE FUNCTION public.wb_unify_name(p_kind text, p_id text) RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE n text;
BEGIN
  IF p_id IS NULL THEN RETURN NULL; END IF;
  CASE p_kind
    WHEN 'item' THEN SELECT name INTO n FROM wb_items WHERE id = p_id;
    WHEN 'brand' THEN SELECT name INTO n FROM wb_brands WHERE id = p_id;
    WHEN 'entity' THEN SELECT name_ar INTO n FROM wb_entities WHERE id = p_id;
    WHEN 'person' THEN SELECT name_ar INTO n FROM wb_individuals WHERE id = p_id;
    WHEN 'council' THEN SELECT name_ar INTO n FROM wb_councils WHERE id = p_id;
    WHEN 'portfolio' THEN SELECT name_ar INTO n FROM wb_portfolios WHERE id = p_id;
    WHEN 'org' THEN SELECT coalesce(to_jsonb(o) ->> 'name', to_jsonb(o) ->> 'name_ar') INTO n FROM wb_orgs o WHERE id = p_id;
    WHEN 'workshop' THEN SELECT title INTO n FROM wb_workshops WHERE id = p_id;
    WHEN 'stage' THEN SELECT label INTO n FROM wb_orbit_stages WHERE key = p_id;
    WHEN 'relation' THEN SELECT label_ar INTO n FROM wb_brand_relation_kinds WHERE id = p_id;
    WHEN 'bot' THEN IF to_regclass('public.bot_entities') IS NOT NULL THEN
        EXECUTE 'SELECT coalesce(to_jsonb(x) ->> ''name'', to_jsonb(x) ->> ''title'') FROM public.bot_entities x WHERE x.id::text = $1' INTO n USING p_id; END IF;
    ELSE n := p_id;
  END CASE;
  RETURN coalesce(nullif(n, ''), p_id);
END $$;
CREATE OR REPLACE FUNCTION public.wb_unify_place(i public.wb_items) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce((SELECT concat_ws(' · ', CASE WHEN c.org_id IS NOT NULL THEN wb_unify_name('org', c.org_id) END, c.name_ar, CASE WHEN h.j ->> 'portfolio' IS NOT NULL THEN wb_unify_name('portfolio', h.j ->> 'portfolio') END)
    FROM (SELECT wb_resolve_home(i) AS j) h LEFT JOIN wb_councils c ON c.id = h.j ->> 'council'), '') $$;
/* المسؤول: الفرد الحي بمعرّفه، وإلا الاسم المكتوب (js/responsible.js) */
CREATE OR REPLACE FUNCTION public.wb_unify_who(r jsonb) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce((SELECT jsonb_build_object('id', p.id, 'name', p.name_ar) FROM wb_individuals p WHERE p.id = r ->> 'responsible_id' AND p.deleted_at IS NULL),
    (SELECT jsonb_build_object('id', NULL, 'name', n.v) FROM (SELECT coalesce(nullif(btrim(r ->> 'orbit_owner'), ''), nullif(btrim(r ->> 'owner'), '')) AS v) n WHERE n.v IS NOT NULL)) $$;
/* المالية: مشروع «رؤية» مربوط، أو أي قيمة كُتبت */
CREATE OR REPLACE FUNCTION public.wb_unify_money(p_item text) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT jsonb_build_object('linked', l.y, 'has', l.y OR coalesce((SELECT coalesce(f.budget, f.spent, f.value_amount, f.kpi_target, f.kpi_actual) IS NOT NULL OR coalesce(f.value_kind, f.value_level, nullif(btrim(f.kpi_name), ''), nullif(btrim(f.kpi_unit), '')) IS NOT NULL
      FROM wb_item_finance f WHERE f.item_id = p_item), false),
    'tables', (SELECT coalesce(jsonb_agg(t.n ORDER BY t.o), '[]') FROM (SELECT 1 AS o, 'wb_finance_links' AS n WHERE EXISTS (SELECT 1 FROM wb_finance_links WHERE item_id = p_item)
      UNION ALL SELECT 2, 'wb_item_finance' WHERE EXISTS (SELECT 1 FROM wb_item_finance WHERE item_id = p_item) UNION ALL SELECT 3, 'wb_fin_snapshot' WHERE EXISTS (SELECT 1 FROM wb_fin_snapshot WHERE item_id = p_item)) t))
    FROM (SELECT EXISTS (SELECT 1 FROM wb_finance_links WHERE item_id = p_item AND status = 'linked') AS y) l $$;
/* للبراند عمل ثالث بالجهة نفسها: uq_wb_items_brand_entity يرفضه */
CREATE OR REPLACE FUNCTION public.wb_unify_third(p_from text, p_into text, p_brand text, p_entity text) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT format('للبراند «%s» عمل آخر لهذه الجهة: «%s»', wb_unify_name('brand', p_brand), t.name) FROM wb_items t
   WHERE t.brand_id = p_brand AND t.entity_id = p_entity AND t.is_active AND t.id NOT IN (p_from, p_into) ORDER BY t.id COLLATE "C" LIMIT 1 $$;

-- ─── 4) الخطة: واحدة للمعاينة والتوحيد. فيها كل قيمة تُقارن، والمعرّفات المرتبة لكل سطر سينتقل؛ فختمها (md5) يكشف أي تغيير ───
-- مرآتها planOf في js/work-merge-local.js، وtests/sql/unify.mjs يقارنهما
CREATE OR REPLACE FUNCTION public.wb_unify_plan(p_from text, p_into text, p_opts jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp SET "TimeZone" TO 'UTC' AS $$
DECLARE
  L constant jsonb := '{"name":"الاسم","description":"الوصف","responsible":"المسؤول","team":"الفريق المساند","entity":"الجهة","client":"حالة العميل والنوع","stage":"المرحلة في المدار","decision":"القرار المطلوب","bot":"ربط ClickUp",
    "planner":"خطة المخطِّط","follow":"المجلس المتابع","tags":"الوسوم","ref_code":"الرمز","workshop":"الورشة","brand":"البراند","place":"المكان","state":"الحالة","type":"النوع","importance":"الأهمية",
    "brand_name":"اسم البراند","brand_owner":"مالك البراند","brand_vision":"رؤية البراند","brand_audience":"جمهور البراند","brand_promise":"وعد البراند","brand_planner":"خطة البراند"}';
  CL constant jsonb := '{"prospect":"محتمل","contracted":"متعاقد"}'; TY constant jsonb := '{"prospect":"مبادرة","contracted":"مشروع"}';
  ST constant jsonb := '{"active":"نشط","paused":"موقوف","archived":"مؤرشف"}'; IM constant jsonb := '{"1":"عادية","2":"مهمة","3":"حرجة"}';
  o_brand boolean := coalesce((p_opts ->> 'brand')::boolean, false); o_phases boolean := coalesce((p_opts ->> 'phases')::boolean, false);
  ra wb_items; rb wb_items; a jsonb; b jsonb; ba jsonb; bb jsonb; fa jsonb; fb jsonb; wa jsonb; wb jsonb;
  stop jsonb := '[]'; ask jsonb := '[]'; fill jsonb := '[]'; stay jsonb := '[]'; move jsonb := '[]'; warn jsonb := '[]'; sets jsonb := '{}'; ids jsonb := '{}'; rel jsonb := '{}'; v_brand jsonb; v_ph jsonb; v_vals jsonb;
  b_ask jsonb := '[]'; b_fill jsonb := '[]'; merge jsonb; up jsonb; f record; r record; t text; n int; say text; say2 text; note text; cols jsonb; more text[]; why text; v_parent text; top wb_items; prod boolean; hit boolean; v_acc int; v_own int;
  x text; y text; cn text; z jsonb;
BEGIN
  SELECT * INTO ra FROM wb_items WHERE id = p_from; SELECT * INTO rb FROM wb_items WHERE id = p_into;
  IF ra.id IS NOT NULL THEN a := to_jsonb(ra) - 'updated_at'; END IF; IF rb.id IS NOT NULL THEN b := to_jsonb(rb) - 'updated_at'; END IF;
  IF a IS NULL OR b IS NULL OR ra.deleted_at IS NOT NULL OR rb.deleted_at IS NOT NULL OR NOT ra.is_active OR NOT rb.is_active OR p_from = p_into THEN
    stop := stop || to_jsonb('أحد العملين لم يعد موجوداً. حدّث الصفحة'::text);
  ELSE
    IF ra.unified_into IS NOT NULL THEN stop := stop || to_jsonb(format('وُحّد «%s» من قبل', ra.name)); END IF;
    IF rb.unified_into IS NOT NULL THEN stop := stop || to_jsonb(format('وُحّد «%s» من قبل', rb.name)); END IF;
  END IF;
  IF stop <> '[]' THEN
    RETURN jsonb_build_object('view', jsonb_build_object('from', jsonb_build_object('id', p_from, 'name', coalesce(ra.name, ''), 'type', coalesce(ra.entity_type, ''), 'place', CASE WHEN ra.id IS NULL THEN '' ELSE wb_unify_place(ra) END),
        'into', jsonb_build_object('id', p_into, 'name', coalesce(rb.name, ''), 'type', coalesce(rb.entity_type, ''), 'place', CASE WHEN rb.id IS NULL THEN '' ELSE wb_unify_place(rb) END, 'card', coalesce(rb.card_type, '') <> ''),
        'stop', stop, 'ask', '[]'::jsonb, 'fill', '[]'::jsonb, 'stay', '[]'::jsonb, 'move', '[]'::jsonb, 'phases', jsonb_build_object('n', 0, 'names', '[]'::jsonb, 'ask', false), 'brand', NULL, 'warn', '[]'::jsonb, 'access', 0),
      'vals', jsonb_build_array(a, b));
  END IF;

  IF wb_unify_own(b) = 'archived' THEN stop := stop || to_jsonb(format('«%s» مؤرشف. استرجعه أولاً', rb.name)); END IF;
  IF NOT wb_unify_planned(b) THEN stop := stop || to_jsonb(format('«%s» ليس من أعمال الخطة', rb.name)); END IF;
  IF wb_unify_planned(a) THEN stop := stop || to_jsonb(format('«%s» من أعمال الخطة، فلا يُوحَّد في غيره', ra.name)); END IF;
  SELECT name INTO t FROM wb_items WHERE unified_into = p_from ORDER BY id COLLATE "C" LIMIT 1;
  IF FOUND THEN stop := stop || to_jsonb(format('وُحّد فيه «%s» من قبل. تراجع عن ذلك أولاً', t)); END IF;
  IF ra.graduated_to_org_id IS NOT NULL OR EXISTS (SELECT 1 FROM wb_orgs WHERE born_from_item_id = p_from) THEN stop := stop || to_jsonb(format('تخرّج «%s» إلى كيان، فلا يُوحَّد', ra.name)); END IF;
  FOR t IN SELECT c.name FROM (VALUES (1, ra.parent_id), (2, rb.parent_id)) q(o, id) JOIN wb_concepts c ON c.id = q.id WHERE c.deleted_at IS NOT NULL GROUP BY c.id, c.name ORDER BY min(q.o) LOOP      -- وإلا بقي في المحذوفات لا يُفرَّغ ما دام التوحيد قائماً
    stop := stop || to_jsonb(format('مفهوم «%s» في المحذوفات. استعده أو انقل العمل أولاً', t)); END LOOP;
  fa := wb_unify_money(p_from); fb := wb_unify_money(p_into);
  IF (fa ->> 'has')::boolean AND (fb ->> 'has')::boolean THEN stop := stop || to_jsonb('للعملين بيانات مالية. أبقها في واحد منهما، ثم وحّدهما'::text); END IF;
  IF to_regclass('public.wb_proposals') IS NOT NULL THEN      -- في القاعدة الحية وحدها: أعمدته تُقرأ بالاسم لا بالافتراض
    FOR f IN SELECT * FROM (VALUES (p_from, ra.name), (p_into, rb.name)) q(id, name) LOOP
      EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.wb_proposals p WHERE to_jsonb(p) ->> ''status'' = ''pending'' AND to_jsonb(p) ->> ''record_id'' = $1)' INTO hit USING f.id;
      IF hit THEN stop := stop || to_jsonb(format('على «%s» مقترح تعديل ينتظر اعتمادك. احسمه أولاً', f.name)); END IF;
    END LOOP;
  END IF;
  FOR f IN SELECT * FROM (VALUES (p_from, ra.name), (p_into, rb.name)) q(id, name) LOOP
    IF EXISTS (SELECT 1 FROM wb_gov_change_decisions_due d WHERE d.gov_item_id = f.id) THEN stop := stop || to_jsonb(format('على «%s» قرار ينتظر وصوله إلى «رؤية». أعد بعد وصوله', f.name)); END IF;
  END LOOP;

  /* أعمدة العمل: القيمتان مختلفتان ← سؤال · القديم وحده فيه قيمة ← تكمل */
  wa := wb_unify_who(a); wb := wb_unify_who(b); prod := 'منتج' IN (ra.entity_type, rb.entity_type);
  FOR f IN SELECT * FROM (VALUES ('name', 'name', NULL, '{name}'::text[]), ('description', 'description', NULL, '{description}'), ('responsible', NULL, NULL, NULL), ('entity', 'entity_id', 'entity', '{entity_id}'), ('client', NULL, NULL, NULL),
      ('stage', 'orbit_stage', 'stage', '{orbit_stage,orbit_stage_at}'), ('decision', 'orbit_decision', NULL, '{orbit_decision,orbit_decision_at}'), ('bot', 'linked_bot_entity_id', 'bot', '{linked_bot_entity_id}'),
      ('planner', 'planner_project_id', NULL, '{planner_project_id}'), ('follow', 'follow_council_id', 'council', '{follow_council_id}')) q(key, col, kind, cols) LOOP
    note := NULL;
    IF f.key = 'responsible' THEN
      CONTINUE WHEN wa IS NULL OR (wb IS NOT NULL AND CASE WHEN wa ->> 'id' IS NOT NULL AND wb ->> 'id' IS NOT NULL THEN wa ->> 'id' = wb ->> 'id' ELSE wa ->> 'name' = wb ->> 'name' END);
      cols := jsonb_build_object('responsible_id', wa -> 'id', 'orbit_owner', wa -> 'name', 'owner', wa -> 'name'); say := wa ->> 'name'; say2 := wb ->> 'name';
    ELSIF f.key = 'client' THEN
      CONTINUE WHEN ra.client_status IS NULL OR prod OR ra.client_status IS NOT DISTINCT FROM rb.client_status;
      cols := jsonb_build_object('client_status', a -> 'client_status', 'contracted_at', a -> 'contracted_at', 'contracted_by', a -> 'contracted_by');
      say := concat_ws(' · ', CL ->> ra.client_status, TY ->> ra.client_status); say2 := concat_ws(' · ', coalesce(CL ->> rb.client_status, 'بلا حالة'), rb.entity_type);
      note := 'النوع يتبع الحالة: «متعاقد» مشروع، و«محتمل» مبادرة';
    ELSE
      CONTINUE WHEN NOT wb_unify_has(a -> f.col) OR a -> f.col = b -> f.col;
      say := CASE WHEN f.kind IS NULL THEN a ->> f.col ELSE wb_unify_name(f.kind, a ->> f.col) END;
      say2 := CASE WHEN NOT wb_unify_has(b -> f.col) THEN NULL WHEN f.kind IS NULL THEN b ->> f.col ELSE wb_unify_name(f.kind, b ->> f.col) END;
      SELECT jsonb_object_agg(k, a -> k) INTO cols FROM unnest(f.cols) k;
      IF f.key = 'follow' THEN cols := cols || '{"follow_prev_id":null}'; note := format('يتابعه «%s»، فتظهر مهامه التي تتبع العمل لأعضائه', say); IF say2 IS NULL THEN warn := warn || to_jsonb(note); END IF; END IF;
    END IF;
    sets := sets || jsonb_build_object(f.key, cols);
    IF say2 IS NULL THEN fill := fill || jsonb_build_object('key', f.key, 'label', L -> f.key, 'value', say);
    ELSE ask := ask || (jsonb_build_object('key', f.key, 'label', L -> f.key, 'old', say, 'plan', say2) || CASE WHEN note IS NULL THEN '{}' ELSE jsonb_build_object('note', note) END); END IF;
  END LOOP;
  SELECT array_agg(v ORDER BY o) INTO more FROM unnest(ra.tags) WITH ORDINALITY q(v, o) WHERE v <> ALL (rb.tags);
  IF more IS NOT NULL THEN fill := fill || jsonb_build_object('key', 'tags', 'label', L -> 'tags', 'value', array_to_string(more, '، ')); sets := sets || jsonb_build_object('tags', jsonb_build_object('tags', to_jsonb(rb.tags || more))); END IF;
  SELECT array_agg(v ORDER BY o) INTO more FROM unnest(ra.team_ids) WITH ORDINALITY q(v, o) WHERE v <> ALL (rb.team_ids) AND v IS DISTINCT FROM CASE WHEN wb IS NOT NULL THEN rb.responsible_id ELSE wa ->> 'id' END;
  IF more IS NOT NULL THEN fill := fill || jsonb_build_object('key', 'team', 'label', L -> 'team', 'value', (SELECT string_agg(wb_unify_name('person', v), '، ' ORDER BY o) FROM unnest(more) WITH ORDINALITY q(v, o))); sets := sets || jsonb_build_object('team', jsonb_build_object('team_ids', to_jsonb(more))); END IF;
  IF wb_unify_has(a -> 'ref_code') AND NOT wb_unify_has(b -> 'ref_code') THEN fill := fill || jsonb_build_object('key', 'ref_code', 'label', L -> 'ref_code', 'value', ra.ref_code); sets := sets || jsonb_build_object('ref_code', jsonb_build_object('ref_code', a -> 'ref_code', 'ref_code_batch', a -> 'ref_code_batch')); END IF;
  IF wb_unify_has(a -> 'workshop_id') AND NOT wb_unify_has(b -> 'workshop_id') THEN fill := fill || jsonb_build_object('key', 'workshop', 'label', L -> 'workshop', 'value', wb_unify_name('workshop', ra.workshop_id)); sets := sets || jsonb_build_object('workshop', jsonb_build_object('workshop_id', a -> 'workshop_id')); END IF;

  /* البراند */
  SELECT to_jsonb(q) - 'updated_at' INTO ba FROM wb_brands q WHERE q.id = ra.brand_id; SELECT to_jsonb(q) - 'updated_at' INTO bb FROM wb_brands q WHERE q.id = rb.brand_id;
  v_vals := jsonb_build_array(a, b);
  IF ba IS NOT NULL AND rb.brand_id IS NULL AND wb_unify_live(ba) THEN fill := fill || jsonb_build_object('key', 'brand', 'label', L -> 'brand', 'value', ba -> 'name'); sets := sets || jsonb_build_object('brand', jsonb_build_object('brand_id', a -> 'brand_id')); END IF;
  IF ba IS NOT NULL AND bb IS NOT NULL AND ra.brand_id <> rb.brand_id THEN
    why := NULL;
    IF NOT wb_unify_live(ba) THEN why := format('براند «%s» غير نشط', ba ->> 'name'); ELSIF NOT wb_unify_live(bb) THEN why := format('براند «%s» غير نشط', bb ->> 'name'); END IF;
    IF why IS NULL THEN SELECT format('وُحّد فيه «%s» من قبل. تراجع عن ذلك أولاً', q.name) INTO why FROM wb_brands q WHERE q.unified_into = ra.brand_id ORDER BY q.id COLLATE "C" LIMIT 1; END IF;
    IF why IS NULL AND EXISTS (SELECT 1 FROM wb_items q WHERE q.brand_id = ra.brand_id AND q.id <> p_from AND q.card_type = 'brand' AND q.deleted_at IS NULL AND q.is_active) THEN why := format('للبراند «%s» بطاقة أخرى في الخطة', ba ->> 'name'); END IF;
    IF why IS NULL THEN
      SELECT format('في البراندين عملان للجهة نفسها: «%s» و«%s». وحّدهما أولاً', q.name, w.name) INTO why FROM wb_items q JOIN LATERAL (SELECT s.name FROM wb_items s WHERE s.brand_id = rb.brand_id AND s.is_active AND s.entity_id = q.entity_id AND s.id <> p_from ORDER BY s.id COLLATE "C" LIMIT 1) w ON true
       WHERE q.brand_id = ra.brand_id AND q.id <> p_from AND q.is_active ORDER BY q.id COLLATE "C" LIMIT 1; END IF;
    IF o_brand AND why IS NOT NULL THEN stop := stop || to_jsonb(why); END IF;
    IF o_brand AND why IS NULL THEN
      merge := jsonb_build_object('a', ra.brand_id, 'b', rb.brand_id); v_vals := v_vals || ba || bb;
      FOR f IN SELECT * FROM (VALUES ('brand_name', 'name', NULL), ('brand_owner', 'owner_individual_id', 'person'), ('brand_vision', 'vision', NULL), ('brand_audience', 'audience', NULL), ('brand_promise', 'promise', NULL), ('brand_planner', 'planner_project_id', NULL)) q(key, col, kind) LOOP
        CONTINUE WHEN NOT wb_unify_has(ba -> f.col) OR ba -> f.col = bb -> f.col;
        say := CASE WHEN f.kind IS NULL THEN ba ->> f.col ELSE wb_unify_name(f.kind, ba ->> f.col) END; say2 := CASE WHEN f.kind IS NULL THEN bb ->> f.col ELSE wb_unify_name(f.kind, bb ->> f.col) END;
        IF wb_unify_has(bb -> f.col) THEN b_ask := b_ask || jsonb_build_object('key', f.key, 'label', L -> f.key, 'old', say, 'plan', say2); ELSE b_fill := b_fill || jsonb_build_object('key', f.key, 'label', L -> f.key, 'value', say); END IF;
        sets := sets || jsonb_build_object(f.key, jsonb_build_object(f.col, ba -> f.col));
      END LOOP;
      FOR r IN SELECT p.org_id, p.relation_kind AS old, q.relation_kind AS plan, q.id FROM wb_brand_orgs p JOIN wb_brand_orgs q ON q.brand_id = rb.brand_id AND q.org_id = p.org_id AND q.deleted_at IS NULL
                WHERE p.brand_id = ra.brand_id AND p.deleted_at IS NULL AND p.relation_kind IS DISTINCT FROM q.relation_kind ORDER BY p.org_id COLLATE "C" LOOP
        b_ask := b_ask || jsonb_build_object('key', 'rel:' || r.org_id, 'label', format('علاقة البراند بـ«%s»', wb_unify_name('org', r.org_id)), 'old', coalesce(wb_unify_name('relation', r.old), 'بلا نوع'), 'plan', coalesce(wb_unify_name('relation', r.plan), 'بلا نوع'));
        rel := rel || jsonb_build_object('rel:' || r.org_id, jsonb_build_array(r.id, r.old));
      END LOOP;
      ids := jsonb_build_object(
        'works', (SELECT coalesce(jsonb_agg(q.id ORDER BY q.id COLLATE "C"), '[]') FROM wb_items q WHERE q.brand_id = ra.brand_id AND q.id <> p_from),
        'councils', (SELECT coalesce(jsonb_agg(q.id ORDER BY q.id COLLATE "C"), '[]') FROM wb_councils q WHERE q.brand_id = ra.brand_id),
        'brand_orgs', (SELECT coalesce(jsonb_agg(q.id ORDER BY q.id COLLATE "C"), '[]') FROM wb_brand_orgs q WHERE q.brand_id = ra.brand_id AND (q.deleted_at IS NOT NULL OR NOT EXISTS (SELECT 1 FROM wb_brand_orgs w WHERE w.brand_id = rb.brand_id AND w.org_id = q.org_id AND w.deleted_at IS NULL))),
        'brand_orgs_gone', (SELECT coalesce(jsonb_agg(q.id ORDER BY q.id COLLATE "C"), '[]') FROM wb_brand_orgs q WHERE q.brand_id = ra.brand_id AND q.deleted_at IS NULL AND EXISTS (SELECT 1 FROM wb_brand_orgs w WHERE w.brand_id = rb.brand_id AND w.org_id = q.org_id AND w.deleted_at IS NULL)),
        'brand_stages', (SELECT coalesce(jsonb_agg(q.id ORDER BY q.id COLLATE "C"), '[]') FROM wb_brand_stages q WHERE q.brand_id = ra.brand_id),
        'brand_tasks', (SELECT coalesce(jsonb_agg(q.id ORDER BY q.id COLLATE "C"), '[]') FROM wb_tasks q WHERE q.link_level = 'brand' AND q.link_id = ra.brand_id));
    END IF;
    v_brand := jsonb_build_object('old', ba -> 'name', 'plan', bb -> 'name', 'ok', why IS NULL, 'why', why, 'works', (SELECT count(*) FROM wb_items q WHERE q.brand_id = ra.brand_id AND q.id <> p_from AND q.deleted_at IS NULL), 'ask', b_ask, 'fill', b_fill);
  END IF;
  IF NOT ask @> '[{"key":"entity"}]' THEN
    t := wb_unify_third(p_from, p_into, coalesce(rb.brand_id, CASE WHEN sets ? 'brand' THEN ra.brand_id END), coalesce(rb.entity_id, ra.entity_id)); IF t IS NOT NULL THEN stop := stop || to_jsonb(t); END IF; END IF;
  IF sets ? 'brand' AND rb.card_type = 'brand' AND EXISTS (SELECT 1 FROM wb_items q WHERE q.card_type = 'brand' AND q.deleted_at IS NULL AND q.id <> p_into AND q.brand_id = ra.brand_id) THEN stop := stop || to_jsonb(format('للبراند «%s» بطاقة أخرى في الخطة', ba ->> 'name')); END IF;

  /* ما ينتقل */
  ids := ids || jsonb_build_object(
    'children', (SELECT coalesce(jsonb_agg(q.id ORDER BY q.id COLLATE "C"), '[]') FROM wb_items q WHERE p_from IN (q.parent_item_id, q.parent_id) AND q.id <> p_into),
    'tasks', (SELECT coalesce(jsonb_agg(q.id ORDER BY q.id COLLATE "C"), '[]') FROM wb_tasks q WHERE q.link_level = 'item' AND q.link_id = p_from),
    'decisions', (SELECT coalesce(jsonb_agg(q.id ORDER BY q.id COLLATE "C"), '[]') FROM wb_decisions q WHERE q.item_id = p_from),
    'risks', (SELECT coalesce(jsonb_agg(q.id ORDER BY q.id COLLATE "C"), '[]') FROM wb_risks q WHERE q.item_id = p_from),
    'targets', (SELECT coalesce(jsonb_agg(q.id ORDER BY q.id COLLATE "C"), '[]') FROM wb_annual_targets q WHERE q.item_id = p_from),
    'meetings', (SELECT coalesce(jsonb_agg(q.id ORDER BY q.id COLLATE "C"), '[]') FROM wb_mi_meetings q WHERE q.item_id = p_from),
    'phases', (SELECT coalesce(jsonb_agg(q.id ORDER BY q.id COLLATE "C"), '[]') FROM wb_project_phases q WHERE o_phases AND q.item_id = p_from),
    'members', (SELECT coalesce(jsonb_agg(q.user_id ORDER BY q.user_id::text COLLATE "C"), '[]') FROM wb_item_members q WHERE q.item_id = p_from AND NOT EXISTS (SELECT 1 FROM wb_item_members w WHERE w.item_id = p_into AND w.user_id = q.user_id)),
    'members_up', (SELECT coalesce(jsonb_agg(q.user_id ORDER BY q.user_id::text COLLATE "C"), '[]') FROM wb_item_members q JOIN wb_item_members w ON w.item_id = p_into AND w.user_id = q.user_id AND w.role = 'member' WHERE q.item_id = p_from AND q.role = 'pm'),
    'grants', (SELECT coalesce(jsonb_agg(q.id::text ORDER BY q.id::text COLLATE "C"), '[]') FROM wb_grants q WHERE q.scope_type = 'project' AND q.scope_id = p_from AND NOT EXISTS (SELECT 1 FROM wb_grants w WHERE w.scope_type = 'project' AND w.scope_id = p_into
       AND (w.user_id, w.effect) = (q.user_id, q.effect) AND (w.role, w.cap) IS NOT DISTINCT FROM (q.role, q.cap))),
    'finance', CASE WHEN (fa ->> 'has')::boolean AND NOT (fb ->> 'has')::boolean THEN fa -> 'tables' ELSE '[]' END);
  /* الروابط: ما يصير مكرراً أو يصل العمل بنفسه يُحذف ناعماً. وما حُذف من قبل بين العملين يبقى مكانه */
  SELECT ids || jsonb_build_object('links', coalesce(jsonb_agg(q.id ORDER BY q.id COLLATE "C") FILTER (WHERE q.w = 'move'), '[]'), 'links_gone', coalesce(jsonb_agg(q.id ORDER BY q.id COLLATE "C") FILTER (WHERE q.w = 'gone'), '[]')) INTO ids FROM (
    SELECT k.id, CASE WHEN k.target_kind = 'item' AND k.i2 = k.t2 THEN CASE WHEN k.deleted_at IS NULL THEN 'gone' ELSE 'stay' END
        WHEN k.deleted_at IS NULL AND EXISTS (SELECT 1 FROM wb_item_links d WHERE d.id <> k.id AND d.deleted_at IS NULL AND (d.item_id, d.target_kind, d.target_id, d.role) = (k.i2, k.target_kind, k.t2, k.role)
             AND daterange(d.valid_from, d.valid_until, '[)') && daterange(k.valid_from, k.valid_until, '[)')) THEN 'gone' ELSE 'move' END AS w
      FROM (SELECT c.*, CASE WHEN c.item_id = p_from THEN p_into ELSE c.item_id END AS i2, CASE WHEN c.target_kind = 'item' AND c.target_id = p_from THEN p_into ELSE c.target_id END AS t2
              FROM wb_item_links c WHERE c.item_id = p_from OR (c.target_kind = 'item' AND c.target_id = p_from)) k) q;
  SELECT count(DISTINCT u) INTO v_acc FROM (SELECT jsonb_array_elements_text((ids -> 'members') || (ids -> 'members_up')) UNION ALL SELECT g.user_id::text FROM wb_grants g WHERE g.effect <> 'deny' AND ids -> 'grants' ? g.id::text) q(u);
  SELECT count(*) INTO v_own FROM wb_tasks q WHERE q.link_level = 'item' AND q.link_id = p_from AND q.owner_id = auth.uid();
  FOR f IN SELECT * FROM (VALUES (1, 'children', (SELECT count(*) FROM wb_items q WHERE ids -> 'children' ? q.id AND q.deleted_at IS NULL)), (2, 'tasks', jsonb_array_length(ids -> 'tasks')), (3, 'decisions', jsonb_array_length(ids -> 'decisions')),
      (4, 'risks', (SELECT count(*) FROM wb_risks q WHERE q.item_id = p_from AND q.deleted_at IS NULL)), (5, 'links', (SELECT count(*) FROM wb_item_links q WHERE ids -> 'links' ? q.id AND q.deleted_at IS NULL)), (6, 'members', jsonb_array_length(ids -> 'members')),
      (7, 'grants', jsonb_array_length(ids -> 'grants')), (8, 'targets', jsonb_array_length(ids -> 'targets')), (9, 'meetings', (SELECT count(*) FROM wb_mi_meetings q WHERE q.item_id = p_from AND q.deleted_at IS NULL)),
      (10, 'finance', CASE WHEN ids -> 'finance' = '[]' THEN 0 ELSE 1 END), (11, 'phases', jsonb_array_length(ids -> 'phases'))) q(o, key, n) WHERE q.n > 0 ORDER BY q.o LOOP
    move := move || (jsonb_build_object('key', f.key, 'n', f.n) || CASE WHEN f.key = 'tasks' THEN jsonb_build_object('own', v_own) ELSE '{}' END);
  END LOOP;
  SELECT jsonb_build_object('n', count(*), 'names', coalesce(jsonb_agg(q.name_ar ORDER BY coalesce(q.sort_order, 0), q.id COLLATE "C"), '[]'), 'ask', count(*) > 0) INTO v_ph FROM wb_project_phases q WHERE q.item_id = p_from;
  IF ids -> 'finance' <> '[]' AND (fa ->> 'linked')::boolean THEN warn := warn || to_jsonb('تبقى أرقام «رؤية» غير ظاهرة حتى يُحدَّث الربط فيها أيضاً'::text); END IF;

  /* الأبناء: تحت الباقي إن كان منتجاً، وإلا تحت منتجه، وإلا بلا أب وعلى مفهومهم. والباقي إن كان تحت القديم أخذ مكان القديم */
  IF p_from IN (rb.parent_item_id, rb.parent_id) THEN
    up := jsonb_build_object('parent_item_id', CASE WHEN rb.parent_item_id = p_from THEN ra.parent_item_id ELSE rb.parent_item_id END, 'parent_id', CASE WHEN rb.parent_id IS NULL OR rb.parent_id = p_from THEN ra.parent_id ELSE rb.parent_id END);
    SELECT * INTO top FROM wb_items WHERE id = ra.parent_item_id;
  ELSE SELECT * INTO top FROM wb_items WHERE id = rb.parent_item_id; END IF;
  v_parent := CASE WHEN rb.entity_type = 'منتج' THEN p_into WHEN top.id IS NOT NULL AND wb_unify_live(to_jsonb(top)) AND top.entity_type = 'منتج' THEN top.id END;
  IF EXISTS (SELECT 1 FROM wb_items q WHERE ids -> 'children' ? q.id AND q.deleted_at IS NULL AND (v_parent IS NULL OR v_parent = q.id) AND nullif(CASE WHEN q.parent_id = p_from THEN NULL ELSE q.parent_id END, '') IS NULL
       AND nullif(q.portfolio_override_id, '') IS NULL AND wb_resolve_home(q) ->> 'portfolio' IS NOT NULL)
     OR (up IS NOT NULL AND up ->> 'parent_item_id' IS NULL AND up ->> 'parent_id' IS NULL AND nullif(rb.portfolio_override_id, '') IS NULL AND wb_resolve_home(rb) ->> 'portfolio' IS NOT NULL) THEN
    stop := stop || to_jsonb(format('أعمال تحت «%s» ستبقى بلا محفظة. انقلها أولاً', ra.name)); END IF;

  /* ما يختلف ولا يُسأل عنه */
  x := wb_unify_place(rb); y := wb_unify_place(ra);
  FOR f IN SELECT * FROM (VALUES (1, 'type', L ->> 'type', rb.entity_type, ra.entity_type), (2, 'place', L ->> 'place', x, y), (3, 'state', L ->> 'state', ST ->> wb_unify_own(b), ST ->> wb_unify_own(a)),
      (4, 'importance', L ->> 'importance', IM ->> coalesce(rb.orbit_importance, 2)::text, IM ->> coalesce(ra.orbit_importance, 2)::text),
      (5, 'ref_code', L ->> 'ref_code', rb.ref_code, CASE WHEN rb.ref_code IS NULL THEN NULL ELSE coalesce(ra.ref_code, rb.ref_code) END),
      (6, 'workshop', L ->> 'workshop', wb_unify_name('workshop', rb.workshop_id), CASE WHEN rb.workshop_id IS NULL THEN NULL ELSE wb_unify_name('workshop', coalesce(ra.workshop_id, rb.workshop_id)) END),
      (7, 'client', 'حالة العميل', CASE WHEN ra.client_status IS NOT NULL AND prod THEN coalesce(CL ->> rb.client_status, 'بلا حالة') END, CASE WHEN prod THEN CL ->> ra.client_status END)) q(o, key, label, plan, old)
      WHERE coalesce(q.plan, '') <> coalesce(q.old, '') ORDER BY q.o LOOP
    stay := stay || jsonb_build_object('key', f.key, 'label', f.label, 'plan', coalesce(f.plan, ''), 'old', coalesce(f.old, ''));
  END LOOP;
  v_vals := v_vals || jsonb_build_array((SELECT coalesce(jsonb_agg(jsonb_build_array(q.id, q.phase_id, q.follow_council_id, q.follow_work) ORDER BY q.id COLLATE "C"), '[]') FROM wb_tasks q
    WHERE (q.link_level = 'item' AND (q.link_id = p_from OR (q.link_id = p_into AND q.follow_work))) OR (merge IS NOT NULL AND q.link_level = 'brand' AND q.link_id = ra.brand_id)));
  RETURN jsonb_build_object('view', jsonb_build_object('from', jsonb_build_object('id', p_from, 'name', ra.name, 'type', ra.entity_type, 'place', y),
      'into', jsonb_build_object('id', p_into, 'name', rb.name, 'type', rb.entity_type, 'place', x, 'card', coalesce(rb.card_type, '') <> ''),
      'stop', stop, 'ask', ask, 'fill', fill, 'stay', stay, 'move', move, 'phases', v_ph, 'brand', v_brand, 'warn', warn, 'access', v_acc),
    'opts', jsonb_build_object('brand', o_brand, 'phases', o_phases), 'set', sets, 'ids', ids, 'rel', rel, 'brand', merge, 'parent', v_parent, 'up', up, 'vals', v_vals);
END $$;

-- ─── 5) الكتابة والدفتر: خلايا صف واحد معاً، بقيمها قبل وبعد. الجداول والأعمدة من قائمة ثابتة ───
CREATE OR REPLACE FUNCTION public.wb_unify_put(p_cells jsonb, p_t text, p_k jsonb, p_set jsonb, p_w text, p_also text[] DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  allow constant jsonb := '{
    "wb_items": ["name","description","responsible_id","orbit_owner","owner","team_ids","entity_id","client_status","entity_type","contracted_at","contracted_by","orbit_stage","orbit_stage_at","orbit_decision","orbit_decision_at","linked_bot_entity_id",
      "planner_project_id","follow_council_id","follow_prev_id","tags","ref_code","ref_code_batch","workshop_id","brand_id","parent_item_id","parent_id","status","archived_at","archived_by","archived_batch","archived_prev_status","unified_into"],
    "wb_brands": ["name","owner_individual_id","vision","audience","promise","planner_project_id","status","archived_at","archived_by","archived_batch","archived_prev_status","unified_into"],
    "wb_tasks": ["link_id","phase_id","follow_work","follow_council_id"], "wb_project_phases": ["item_id"], "wb_risks": ["item_id"], "wb_decisions": ["item_id"], "wb_item_links": ["item_id","target_id","deleted_at"], "wb_mi_meetings": ["item_id"],
    "wb_item_members": ["item_id","role"], "wb_grants": ["scope_id"], "wb_annual_targets": ["item_id"], "wb_finance_links": ["item_id"], "wb_item_finance": ["item_id"], "wb_fin_snapshot": ["item_id"],
    "wb_councils": ["brand_id"], "wb_brand_orgs": ["brand_id","deleted_at","relation_kind"], "wb_brand_stages": ["brand_id"] }';
  stamps constant text[] := '{contracted_at,contracted_by,orbit_stage_at,orbit_decision_at,follow_prev_id}';   -- يختمها الخادم مع القيمة، فتُعاد بعدها
  cols text[]; keys text[]; part text[]; w text; r jsonb; r2 jsonb; k2 jsonb := p_k; n int; i int;
BEGIN
  SELECT array_agg(c) INTO cols FROM jsonb_object_keys(p_set) c; SELECT array_agg(c ORDER BY c) INTO keys FROM jsonb_object_keys(p_k) c;
  IF NOT allow ? p_t OR EXISTS (SELECT 1 FROM unnest(cols || p_also) c WHERE NOT allow -> p_t ? c) OR NOT keys <@ '{id,item_id,user_id}' THEN RAISE EXCEPTION 'v6_120: كتابة خارج القائمة (% %)', p_t, p_set; END IF;
  w := (SELECT string_agg(format('t.%1$I = (jsonb_populate_record(NULL::public.%2$I, $1)).%1$I', c, p_t), ' AND ') FROM unnest(keys) c);
  EXECUTE format('SELECT to_jsonb(t) FROM public.%I t WHERE %s', p_t, w) INTO r USING p_k;
  IF r IS NULL OR NOT EXISTS (SELECT 1 FROM jsonb_each(p_set) s WHERE r -> s.key IS DISTINCT FROM s.value) THEN RETURN p_cells; END IF;
  IF p_t = 'wb_decisions' THEN PERFORM set_config('wb.unify_ctx', '1', true); END IF;
  FOR i IN 1..2 LOOP
    SELECT array_agg(c ORDER BY c) INTO part FROM unnest(cols) c WHERE (c = ANY (stamps)) = (i = 2);
    CONTINUE WHEN part IS NULL;
    EXECUTE format('UPDATE public.%1$I t SET %2$s FROM jsonb_populate_record(NULL::public.%1$I, $2) s WHERE %3$s', p_t, (SELECT string_agg(format('%1$I = s.%1$I', c), ', ') FROM unnest(part) c), w) USING k2, p_set;
    GET DIAGNOSTICS n = ROW_COUNT;
    k2 := k2 || coalesce((SELECT jsonb_object_agg(c, p_set -> c) FROM unnest(keys) c WHERE p_set ? c), '{}');
  END LOOP;
  IF p_t = 'wb_decisions' THEN PERFORM set_config('wb.unify_ctx', '', true); END IF;
  EXECUTE format('SELECT to_jsonb(t) FROM public.%I t WHERE %s', p_t, w) INTO r2 USING k2;
  IF n = 0 OR r2 IS NULL THEN RETURN p_cells; END IF;      -- ردّه زناد الجدول: بقي مكانه
  RETURN p_cells || jsonb_build_object('t', p_t, 'k', k2, 'w', p_w, 'was', (SELECT jsonb_object_agg(c, r -> c) FROM unnest(cols || p_also) c), 'now', (SELECT jsonb_object_agg(c, r2 -> c) FROM unnest(cols || p_also) c));
END $$;

-- ─── 6) الأقفال: ترتيب واحد للتوحيد والتراجع. الأول وحده قد ينتظر، ولا شيء في اليد ───
CREATE OR REPLACE FUNCTION public.wb_unify_lock(p_a text, p_b text, p_brand boolean, p_phases boolean, p_run public.wb_unify DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE ba text; bb text; ia text[] := ARRAY[p_a]; ib text[]; works text[]; k text;
BEGIN
  PERFORM set_config('lock_timeout', '5s', true);
  PERFORM 1 FROM wb_items WHERE id = p_a FOR UPDATE;                     -- تنتظر من بدأ قبلنا يكتب على القديم، ويمنع من بعدنا
  PERFORM set_config('lock_timeout', '200ms', true);                     -- ما تأخذه الزنادات بعد هذا لا ينتظر طويلاً وفي يدنا أقفال
  IF p_run.id IS NOT NULL THEN
    ba := p_run.brand_a; bb := p_run.brand_b; ia := ia || p_b;           -- التراجع: الصفوف الآن على الباقي
    SELECT array_agg(DISTINCT e -> 'k' ->> 'id') INTO works FROM jsonb_array_elements(p_run.cells) e WHERE e ->> 't' = 'wb_items';
  ELSIF p_brand THEN SELECT brand_id INTO ba FROM wb_items WHERE id = p_a; SELECT brand_id INTO bb FROM wb_items WHERE id = p_b; END IF;
  ib := CASE WHEN p_run.id IS NULL THEN ARRAY[ba] ELSE ARRAY[ba, bb] END;
  PERFORM 1 FROM wb_brands WHERE id = ba FOR UPDATE NOWAIT;
  IF p_run.id IS NULL THEN SELECT array_agg(id) INTO works FROM wb_items WHERE parent_item_id = p_a OR parent_id = p_a OR brand_id = ba; END IF;
  PERFORM 1 FROM wb_items WHERE id <> p_a AND id = ANY (works || p_b) ORDER BY id FOR NO KEY UPDATE NOWAIT;   -- لا FOR UPDATE: إرسال البطاقة يمسك KEY SHARE على عملها
  PERFORM 1 FROM wb_brands WHERE id = bb FOR NO KEY UPDATE NOWAIT;
  FOR k IN WITH RECURSIVE d(id) AS (SELECT unnest(works || p_a || p_b) UNION SELECT i.id FROM wb_items i JOIN d ON i.parent_item_id = d.id OR i.parent_id = d.id) SELECT id FROM d WHERE id IS NOT NULL ORDER BY id LOOP
    IF NOT pg_try_advisory_xact_lock(hashtextextended(k, 107)) THEN RAISE EXCEPTION 'home' USING ERRCODE = '55P03'; END IF;      -- مفتاح wb_record_home
  END LOOP;
  PERFORM 1 FROM wb_finance_links WHERE item_id IN (p_a, p_b) ORDER BY item_id FOR UPDATE NOWAIT;
  PERFORM 1 FROM wb_item_finance WHERE item_id IN (p_a, p_b) ORDER BY item_id FOR UPDATE NOWAIT;
  PERFORM 1 FROM wb_fin_snapshot WHERE item_id IN (p_a, p_b) ORDER BY item_id FOR UPDATE NOWAIT;
  IF p_phases THEN PERFORM 1 FROM wb_project_phases WHERE item_id = ANY (ia) ORDER BY id FOR UPDATE NOWAIT; END IF;
  PERFORM 1 FROM wb_tasks WHERE (link_level = 'item' AND (link_id = ANY (ia) OR (link_id = p_b AND follow_work))) OR (link_level = 'brand' AND link_id = ANY (ib)) ORDER BY id FOR UPDATE NOWAIT;
  PERFORM 1 FROM wb_risks WHERE item_id = ANY (ia) ORDER BY id FOR UPDATE NOWAIT;
  PERFORM 1 FROM wb_item_links WHERE item_id = ANY (ia) OR (target_kind = 'item' AND target_id = ANY (ia)) ORDER BY id FOR UPDATE NOWAIT;
  PERFORM 1 FROM wb_item_members WHERE item_id IN (p_a, p_b) ORDER BY item_id, user_id FOR UPDATE NOWAIT;
  PERFORM 1 FROM wb_grants WHERE scope_type = 'project' AND scope_id = ANY (ia) ORDER BY id FOR UPDATE NOWAIT;
  PERFORM 1 FROM wb_annual_targets WHERE item_id = ANY (ia) ORDER BY id FOR UPDATE NOWAIT;
  PERFORM 1 FROM wb_mi_meetings WHERE item_id = ANY (ia) ORDER BY id FOR UPDATE NOWAIT;
  PERFORM 1 FROM wb_councils WHERE brand_id = ANY (ib) ORDER BY id FOR NO KEY UPDATE NOWAIT;
  PERFORM 1 FROM wb_brand_orgs WHERE brand_id IN (ba, bb) ORDER BY id FOR UPDATE NOWAIT;
  PERFORM 1 FROM wb_brand_stages WHERE brand_id = ANY (ib) ORDER BY id FOR UPDATE NOWAIT;
  PERFORM 1 FROM wb_decisions WHERE item_id = ANY (ia) ORDER BY id FOR UPDATE NOWAIT;
END $$;
CREATE OR REPLACE FUNCTION public.wb_unify_owner() RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN IF public.wb_current_role() IS DISTINCT FROM 'owner' THEN RAISE EXCEPTION 'التوحيد للمالك وحده' USING ERRCODE = '42501'; END IF; END $$;

/* توحيد أحدث يمنع التراجع عن هذا: اسم قديمه، أو null. على الباقي نفسه أو براندِه، أو وحّد ما كتبه هذا أو ما يجب أن يعيد الإشارة إليه */
CREATE OR REPLACE FUNCTION public.wb_unify_later(r public.wb_unify) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT wb_unify_name('item', u.a) FROM wb_unify u WHERE u.state = 'done' AND u.seq > r.seq
    AND (u.b = r.b OR u.brand_b = r.brand_b OR EXISTS (SELECT 1 FROM jsonb_array_elements(r.cells) c WHERE (c ->> 't' = 'wb_items' AND (c -> 'k' ->> 'id' = u.a OR u.a IN (c -> 'was' ->> 'parent_item_id', c -> 'was' ->> 'parent_id'))) OR c -> 'was' ->> 'brand_id' = u.brand_a)) ORDER BY u.seq DESC LIMIT 1 $$;
/* قيمة قديمة تشير إلى ما حُذف أو دُمج أو وُحّد بعدها: لا تُعاد، ويبقى ما على السجل الآن */
CREATE OR REPLACE FUNCTION public.wb_unify_dead(p_was jsonb, p_now jsonb) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE c record; here boolean;
BEGIN
  FOR c IN SELECT q.t, p_was ->> q.k AS id FROM (VALUES ('entity_id', 'wb_entities'), ('responsible_id', 'wb_individuals'), ('owner_individual_id', 'wb_individuals'), ('follow_council_id', 'wb_councils'), ('workshop_id', 'wb_workshops'), ('brand_id', 'wb_brands'), ('parent_item_id', 'wb_items'),
      ('parent_id', 'wb_concepts'), ('portfolio_override_id', 'wb_portfolios')) q(k, t) WHERE p_was ->> q.k IS NOT NULL AND p_was -> q.k IS DISTINCT FROM p_now -> q.k LOOP
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM public.%I x WHERE x.id = $1 AND to_jsonb(x) ->> ''deleted_at'' IS NULL AND to_jsonb(x) ->> ''unified_into'' IS NULL)', c.t) INTO here USING c.id;
    IF NOT here THEN RETURN true; END IF;
  END LOOP;
  RETURN false;
END $$;

-- ─── 7) الدوال الست للواجهة ───
CREATE OR REPLACE FUNCTION public.wb_unify_state() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM wb_unify_owner();
  RETURN (SELECT jsonb_build_object('not', coalesce(jsonb_agg(jsonb_build_array(u.a, u.b) ORDER BY u.seq) FILTER (WHERE u.state = 'not'), '[]'),
    'done', coalesce(jsonb_agg(jsonb_build_object('from', u.a, 'into', u.b, 'at', u.at, 'run', u.id, 'brand_from', u.brand_a, 'brand_into', u.brand_b, 'later', wb_unify_later(u) IS NOT NULL) ORDER BY u.seq) FILTER (WHERE u.state = 'done'), '[]')) FROM wb_unify u);
END $$;
CREATE OR REPLACE FUNCTION public.wb_unify_preview(p_from text, p_into text, p_opts jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE p jsonb;
BEGIN PERFORM wb_unify_owner(); p := wb_unify_plan(p_from, p_into, p_opts); RETURN p -> 'view' || jsonb_build_object('seal', md5(p::text)); END $$;

CREATE OR REPLACE FUNCTION public.wb_unify_do(p_from text, p_into text, p_opts jsonb, p_pick jsonb, p_seal text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp SET "TimeZone" TO 'UTC' SET lock_timeout TO '5s' AS $$
DECLARE
  J jsonb := '[]'; p jsonb; v jsonb; i jsonb; st jsonb; pick jsonb := coalesce(p_pick, '{}'); v_run uuid := gen_random_uuid(); a wb_items; b wb_items; w wb_items; t wb_tasks; asks jsonb; use text[]; x text; y text; k text; r record; m text;
  final text; team jsonb; was jsonb; shut jsonb; nul constant jsonb := 'null'; f1 jsonb := '[]'; f2 jsonb := '[]'; f3 jsonb := '[]'; g1 jsonb; moved jsonb;
BEGIN
  PERFORM wb_unify_owner();
  PERFORM wb_unify_lock(p_from, p_into, coalesce((p_opts ->> 'brand')::boolean, false), coalesce((p_opts ->> 'phases')::boolean, false));
  SELECT * INTO a FROM wb_items WHERE id = p_from; SELECT * INTO b FROM wb_items WHERE id = p_into;
  SELECT id INTO r FROM wb_unify WHERE wb_unify.a = p_from AND wb_unify.b = p_into AND state = 'done';
  IF FOUND AND a.unified_into = p_into THEN RETURN jsonb_build_object('ok', true, 'again', true, 'run', r.id); END IF;      -- ضاع الرد الأول
  p := wb_unify_plan(p_from, p_into, p_opts); v := p -> 'view'; i := p -> 'ids'; st := p -> 'set';
  IF v -> 'stop' <> '[]' THEN RAISE EXCEPTION '%', v -> 'stop' ->> 0; END IF;
  IF md5(p::text) IS DISTINCT FROM p_seal THEN RAISE EXCEPTION 'تغيّر شيء بعد المعاينة. راجعها من جديد' USING HINT = 'stale'; END IF;
  asks := v -> 'ask' || CASE WHEN jsonb_typeof(v -> 'brand') = 'object' THEN v -> 'brand' -> 'ask' ELSE '[]' END;
  SELECT q ->> 'label' INTO m FROM jsonb_array_elements(asks) WITH ORDINALITY z(q, o) WHERE coalesce(pick ->> (q ->> 'key'), '') NOT IN ('old', 'plan') ORDER BY o LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION 'اختر قيمة «%»', m; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_object_keys(pick) q(key) WHERE NOT asks @> jsonb_build_array(jsonb_build_object('key', q.key))) THEN RAISE EXCEPTION 'في الأجوبة سؤال غير معروف. راجع المعاينة من جديد' USING HINT = 'stale'; END IF;
  SELECT coalesce(array_agg(q.key), '{}') INTO use FROM jsonb_object_keys(st) q(key) WHERE coalesce(pick ->> q.key, 'old') = 'old';      -- سؤال اختير فيه القديم، أو ناقص يكمل
  m := wb_unify_third(p_from, p_into, coalesce(b.brand_id, CASE WHEN 'brand' = ANY (use) THEN a.brand_id END), CASE WHEN 'entity' = ANY (use) THEN a.entity_id ELSE b.entity_id END);
  IF m IS NOT NULL THEN RAISE EXCEPTION '%', m; END IF;

  /* 1: الأبناء قبل الأرشفة، فلا يصير عمل بلا مكان */
  FOR x IN SELECT jsonb_array_elements_text(i -> 'children') LOOP
    SELECT * INTO w FROM wb_items WHERE id = x;
    J := wb_unify_put(J, 'wb_items', jsonb_build_object('id', x), CASE WHEN p_from IN (w.parent_item_id, w.parent_id) THEN jsonb_build_object('parent_item_id', CASE WHEN p ->> 'parent' = x THEN a.parent_item_id ELSE p ->> 'parent' END) ELSE '{}' END
      || CASE WHEN w.parent_id = p_from THEN '{"parent_id":null}' ELSE '{}'::jsonb END, 'children');
  END LOOP;
  IF jsonb_typeof(p -> 'up') = 'object' THEN J := wb_unify_put(J, 'wb_items', jsonb_build_object('id', p_into), p -> 'up', 'place'); END IF;
  /* 2 و3: القديم يُؤرشف، ثم يترك ما لا يتكرر */
  shut := jsonb_build_object('status', 'archived', 'archived_at', now(), 'archived_by', auth.uid(), 'archived_batch', 'unify-' || v_run);
  J := wb_unify_put(J, 'wb_items', jsonb_build_object('id', p_from), shut || jsonb_build_object('archived_prev_status', CASE WHEN wb_unify_own(to_jsonb(a)) = 'archived' THEN a.archived_prev_status ELSE wb_unify_own(to_jsonb(a)) END), 'state');
  J := wb_unify_put(J, 'wb_items', jsonb_build_object('id', p_from), '{"brand_id":null}', 'brand');      -- كلٌّ في خلية: براند مات لا يحبس الرمز ولا الخطة
  IF 'ref_code' = ANY (use) THEN J := wb_unify_put(J, 'wb_items', jsonb_build_object('id', p_from), '{"ref_code":null,"ref_code_batch":null}', 'ref_code'); END IF;
  IF 'planner' = ANY (use) THEN J := wb_unify_put(J, 'wb_items', jsonb_build_object('id', p_from), '{"planner_project_id":null}', 'planner'); END IF;
  /* 4: قيم الباقي */
  FOREACH k IN ARRAY ARRAY['name', 'description'] LOOP IF k = ANY (use) THEN J := wb_unify_put(J, 'wb_items', jsonb_build_object('id', p_into), st -> k, k); END IF; END LOOP;
  final := CASE WHEN 'responsible' = ANY (use) THEN st -> 'responsible' ->> 'responsible_id' ELSE b.responsible_id END;
  SELECT coalesce(jsonb_agg(q.v ORDER BY q.o), '[]') INTO team FROM (SELECT z.v, min(z.o) AS o FROM unnest(b.team_ids || a.team_ids) WITH ORDINALITY z(v, o) WHERE z.v IS DISTINCT FROM final GROUP BY z.v) q;
  was := CASE WHEN 'responsible' = ANY (use) THEN st -> 'responsible' ELSE '{}' END || CASE WHEN team <> to_jsonb(b.team_ids) THEN jsonb_build_object('team_ids', team) ELSE '{}' END;
  IF was <> '{}' THEN J := wb_unify_put(J, 'wb_items', jsonb_build_object('id', p_into), was, CASE WHEN 'responsible' = ANY (use) THEN 'responsible' ELSE 'team' END); END IF;
  FOREACH k IN ARRAY ARRAY['entity', 'client', 'stage', 'decision', 'bot', 'planner', 'tags', 'ref_code', 'workshop', 'brand'] LOOP
    IF k = ANY (use) THEN J := wb_unify_put(J, 'wb_items', jsonb_build_object('id', p_into), st -> k, k, CASE WHEN k = 'client' THEN '{entity_type}' ELSE '{}' END::text[]); END IF; END LOOP;
  IF 'follow' = ANY (use) THEN      -- زناد العمل يغيّر مهامه التي تتبعه: تُكتب في الدفتر بعده
    SELECT coalesce(jsonb_object_agg(q.id, jsonb_build_object('follow_council_id', q.follow_council_id, 'follow_work', q.follow_work)), '{}') INTO was FROM wb_tasks q WHERE q.link_level = 'item' AND q.link_id = p_into AND q.follow_work;
    J := wb_unify_put(J, 'wb_items', jsonb_build_object('id', p_into), st -> 'follow', 'follow');
    SELECT J || coalesce(jsonb_agg(jsonb_build_object('t', 'wb_tasks', 'k', jsonb_build_object('id', q.id), 'w', 'tasks', 'was', was -> q.id, 'now', n.now_) ORDER BY q.id COLLATE "C"), '[]') INTO J
      FROM wb_tasks q, LATERAL (SELECT jsonb_build_object('follow_council_id', q.follow_council_id, 'follow_work', q.follow_work) AS now_) n WHERE was ? q.id AND was -> q.id <> n.now_;
  END IF;
  /* 5: المالية: الربط ثم الأرقام ثم اللقطة. وفي الدفتر بالعكس، فيعود الربط أولاً */
  IF i -> 'finance' <> '[]' THEN
    FOREACH x IN ARRAY ARRAY['wb_fin_snapshot', 'wb_item_finance', 'wb_finance_links'] LOOP      -- سطر فارغ على الباقي يُحفظ كله
      EXECUTE format('DELETE FROM public.%1$I t WHERE t.item_id = $1 RETURNING to_jsonb(t)', x) INTO g1 USING p_into;
      IF g1 IS NOT NULL THEN J := J || jsonb_build_object('t', x, 'gone', g1); END IF;
    END LOOP;
    IF i -> 'finance' ? 'wb_finance_links' THEN f1 := wb_unify_put(f1, 'wb_finance_links', jsonb_build_object('item_id', p_from), jsonb_build_object('item_id', p_into), 'finance'); END IF;
    IF i -> 'finance' ? 'wb_item_finance' THEN f2 := wb_unify_put(f2, 'wb_item_finance', jsonb_build_object('item_id', p_from), jsonb_build_object('item_id', p_into), 'finance'); END IF;
    IF i -> 'finance' ? 'wb_fin_snapshot' THEN f3 := wb_unify_put(f3, 'wb_fin_snapshot', jsonb_build_object('item_id', p_from), jsonb_build_object('item_id', p_into), 'finance'); END IF;
    J := J || f3 || f2 || f1;
  END IF;
  FOR x IN SELECT jsonb_array_elements_text(i -> 'phases') LOOP J := wb_unify_put(J, 'wb_project_phases', jsonb_build_object('id', x), jsonb_build_object('item_id', p_into), 'phases'); END LOOP;
  SELECT follow_council_id INTO y FROM wb_items WHERE id = p_into;
  FOR t IN SELECT * FROM wb_tasks q WHERE i -> 'tasks' ? q.id ORDER BY q.id COLLATE "C" LOOP      -- من كان يقرأ المهمة يبقى، ولا يزيد: مجلسها كما هو، ولا تتبع العمل إلا إن تابعه المجلس نفسه
    J := wb_unify_put(J, 'wb_tasks', jsonb_build_object('id', t.id), jsonb_build_object('link_id', p_into) || CASE WHEN EXISTS (SELECT 1 FROM wb_project_phases q WHERE q.id = t.phase_id AND q.item_id = p_from) THEN '{"phase_id":null}' ELSE '{}'::jsonb END
      || CASE WHEN t.follow_work AND t.follow_council_id IS DISTINCT FROM y THEN '{"follow_work":false}' ELSE '{}'::jsonb END, 'tasks');
  END LOOP;
  FOR x IN SELECT jsonb_array_elements_text(i -> 'risks') LOOP J := wb_unify_put(J, 'wb_risks', jsonb_build_object('id', x), jsonb_build_object('item_id', p_into), 'risks'); END LOOP;
  FOR x IN SELECT jsonb_array_elements_text(i -> 'links_gone') LOOP J := wb_unify_put(J, 'wb_item_links', jsonb_build_object('id', x), jsonb_build_object('deleted_at', now()), 'links'); END LOOP;
  FOR r IN SELECT q.* FROM wb_item_links q WHERE i -> 'links' ? q.id ORDER BY q.id COLLATE "C" LOOP
    J := wb_unify_put(J, 'wb_item_links', jsonb_build_object('id', r.id), CASE WHEN r.item_id = p_from THEN jsonb_build_object('item_id', p_into) ELSE '{}' END || CASE WHEN r.target_kind = 'item' AND r.target_id = p_from THEN jsonb_build_object('target_id', p_into) ELSE '{}' END, 'links'); END LOOP;
  FOR x IN SELECT jsonb_array_elements_text(i -> 'members') LOOP J := wb_unify_put(J, 'wb_item_members', jsonb_build_object('item_id', p_from, 'user_id', x), jsonb_build_object('item_id', p_into), 'members'); END LOOP;
  FOR x IN SELECT jsonb_array_elements_text(i -> 'members_up') LOOP J := wb_unify_put(J, 'wb_item_members', jsonb_build_object('item_id', p_into, 'user_id', x), '{"role":"pm"}', 'members'); END LOOP;
  FOR x IN SELECT jsonb_array_elements_text(i -> 'grants') LOOP J := wb_unify_put(J, 'wb_grants', jsonb_build_object('id', x), jsonb_build_object('scope_id', p_into), 'grants'); END LOOP;
  FOR x IN SELECT jsonb_array_elements_text(i -> 'targets') LOOP J := wb_unify_put(J, 'wb_annual_targets', jsonb_build_object('id', x), jsonb_build_object('item_id', p_into), 'targets'); END LOOP;
  FOR x IN SELECT jsonb_array_elements_text(i -> 'meetings') LOOP J := wb_unify_put(J, 'wb_mi_meetings', jsonb_build_object('id', x), jsonb_build_object('item_id', p_into), 'meetings'); END LOOP;
  /* 6: البراند */
  IF jsonb_typeof(p -> 'brand') = 'object' THEN
    x := p -> 'brand' ->> 'a'; y := p -> 'brand' ->> 'b';
    SELECT jsonb_build_object('archived_prev_status', wb_unify_own(to_jsonb(q))) INTO was FROM wb_brands q WHERE q.id = x;
    J := wb_unify_put(J, 'wb_brands', jsonb_build_object('id', x), shut || was || CASE WHEN 'brand_planner' = ANY (use) THEN '{"planner_project_id":null}' ELSE '{}'::jsonb END, 'state');
    FOREACH k IN ARRAY ARRAY['brand_name', 'brand_owner', 'brand_vision', 'brand_audience', 'brand_promise', 'brand_planner'] LOOP IF k = ANY (use) THEN J := wb_unify_put(J, 'wb_brands', jsonb_build_object('id', y), st -> k, k); END IF; END LOOP;
    FOR k IN SELECT jsonb_array_elements_text(i -> 'works') LOOP J := wb_unify_put(J, 'wb_items', jsonb_build_object('id', k), jsonb_build_object('brand_id', y), 'works'); END LOOP;
    FOR k IN SELECT jsonb_array_elements_text(i -> 'councils') LOOP J := wb_unify_put(J, 'wb_councils', jsonb_build_object('id', k), jsonb_build_object('brand_id', y), 'councils'); END LOOP;
    FOR k IN SELECT jsonb_array_elements_text(i -> 'brand_orgs_gone') LOOP J := wb_unify_put(J, 'wb_brand_orgs', jsonb_build_object('id', k), jsonb_build_object('deleted_at', now()), 'brand_orgs'); END LOOP;
    FOR r IN SELECT q.key, q.value FROM jsonb_each(p -> 'rel') q ORDER BY q.key COLLATE "C" LOOP IF pick ->> r.key = 'old' THEN J := wb_unify_put(J, 'wb_brand_orgs', jsonb_build_object('id', r.value -> 0), jsonb_build_object('relation_kind', r.value -> 1), 'brand_orgs'); END IF; END LOOP;
    FOR k IN SELECT jsonb_array_elements_text(i -> 'brand_orgs') LOOP J := wb_unify_put(J, 'wb_brand_orgs', jsonb_build_object('id', k), jsonb_build_object('brand_id', y), 'brand_orgs'); END LOOP;
    FOR k IN SELECT jsonb_array_elements_text(i -> 'brand_stages') LOOP J := wb_unify_put(J, 'wb_brand_stages', jsonb_build_object('id', k), jsonb_build_object('brand_id', y), 'brand_stages'); END LOOP;
    FOR t IN SELECT * FROM wb_tasks q WHERE i -> 'brand_tasks' ? q.id ORDER BY q.id COLLATE "C" LOOP
      J := wb_unify_put(J, 'wb_tasks', jsonb_build_object('id', t.id), jsonb_build_object('link_id', y) || CASE WHEN t.follow_work THEN '{"follow_work":false}' ELSE '{}'::jsonb END, 'tasks'); END LOOP;
  END IF;
  /* 7 و8: القرارات، ثم الوسم، ثم الدفتر */
  FOR k IN SELECT jsonb_array_elements_text(i -> 'decisions') LOOP J := wb_unify_put(J, 'wb_decisions', jsonb_build_object('id', k), jsonb_build_object('item_id', p_into), 'decisions'); END LOOP;
  J := wb_unify_put(J, 'wb_items', jsonb_build_object('id', p_from), jsonb_build_object('unified_into', p_into), 'state');
  IF jsonb_typeof(p -> 'brand') = 'object' THEN J := wb_unify_put(J, 'wb_brands', jsonb_build_object('id', x), jsonb_build_object('unified_into', y), 'state'); END IF;
  SELECT coalesce(jsonb_object_agg(q ->> 'key', q -> 'n'), '{}') INTO moved FROM jsonb_array_elements(v -> 'move') q;
  INSERT INTO wb_unify (id, a, b, state, brand_a, brand_b, cells, note, by_user) VALUES (v_run, p_from, p_into, 'done', p -> 'brand' ->> 'a', p -> 'brand' ->> 'b', J, moved, auth.uid());
  RETURN jsonb_build_object('ok', true, 'run', v_run, 'into', p_into, 'moved', moved);
EXCEPTION
  WHEN lock_not_available OR deadlock_detected THEN RAISE EXCEPTION 'المنصة مشغولة الآن. أعد بعد لحظة' USING HINT = 'busy';
  WHEN unique_violation OR exclusion_violation THEN RAISE EXCEPTION 'تغيّر شيء بعد المعاينة. راجعها من جديد' USING HINT = 'stale', DETAIL = SQLERRM;
END $$;

CREATE OR REPLACE FUNCTION public.wb_unify_undo(p_from text, p_run uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp SET "TimeZone" TO 'UTC' SET lock_timeout TO '5s' AS $$
DECLARE r wb_unify; e jsonb; row_ jsonb; was jsonb; keep boolean; held text[]; kept jsonb := '{}'; m text; n int; con text; w wb_items; s wb_items;
BEGIN
  PERFORM wb_unify_owner();
  SELECT * INTO r FROM wb_unify WHERE id = p_run AND a = p_from;
  IF r.id IS NOT NULL THEN
    PERFORM wb_unify_lock(r.a, r.b, r.brand_a IS NOT NULL, r.cells @> '[{"t":"wb_project_phases"}]', r);
    SELECT * INTO r FROM wb_unify WHERE id = p_run FOR UPDATE NOWAIT;
  END IF;
  IF r.state IS DISTINCT FROM 'done' THEN RAISE EXCEPTION 'تراجعت عنه من قبل. حدّث الصفحة' USING HINT = 'stale'; END IF;
  m := wb_unify_later(r);
  IF m IS NOT NULL THEN RAISE EXCEPTION 'وُحّد «%» بعد ذلك. تراجع عن الأحدث أولاً', m; END IF;
  IF NOT EXISTS (SELECT 1 FROM wb_items WHERE id = r.b AND deleted_at IS NULL AND is_active) THEN RAISE EXCEPTION 'لم يعد السجل الموحد موجوداً'; END IF;
  /* قرار لاحق يصحّح قراراً منقولاً: سلسلته كلها تبقى */
  WITH RECURSIVE mv AS (SELECT d.id, d.supersedes_id FROM wb_decisions d WHERE d.id IN (SELECT c -> 'k' ->> 'id' FROM jsonb_array_elements(r.cells) c WHERE c ->> 't' = 'wb_decisions')),
    h(id, up) AS (SELECT mv.id, mv.supersedes_id FROM mv WHERE EXISTS (SELECT 1 FROM wb_decisions d WHERE d.supersedes_id = mv.id AND d.id NOT IN (SELECT mv2.id FROM mv mv2)) UNION SELECT mv.id, mv.supersedes_id FROM mv JOIN h ON mv.id = h.up OR mv.supersedes_id = h.id)
  SELECT coalesce(array_agg(h.id), '{}') INTO held FROM h;
  FOR e IN SELECT q.x FROM jsonb_array_elements(r.cells) WITH ORDINALITY q(x, o) ORDER BY q.o DESC LOOP
    IF e ? 'gone' THEN
      IF e ->> 't' NOT IN ('wb_finance_links', 'wb_item_finance', 'wb_fin_snapshot') THEN RAISE EXCEPTION 'v6_120: كتابة خارج القائمة'; END IF;
      EXECUTE format('INSERT INTO public.%1$I SELECT * FROM jsonb_populate_record(NULL::public.%1$I, $1) ON CONFLICT DO NOTHING', e ->> 't') USING e -> 'gone';
      GET DIAGNOSTICS n = ROW_COUNT; IF n = 0 THEN kept := jsonb_set(kept, '{finance}', to_jsonb(coalesce((kept ->> 'finance')::int, 0) + 1)); END IF;
      CONTINUE;
    END IF;
    EXECUTE format('SELECT to_jsonb(t) FROM public.%1$I t WHERE %2$s', e ->> 't', (SELECT string_agg(format('t.%1$I = (jsonb_populate_record(NULL::public.%2$I, $1)).%1$I', c, e ->> 't'), ' AND ') FROM jsonb_object_keys(e -> 'k') c)) INTO row_ USING e -> 'k';
    keep := row_ IS NULL OR EXISTS (SELECT 1 FROM jsonb_each(e -> 'now') c WHERE row_ -> c.key IS DISTINCT FROM c.value) OR (e ->> 't' = 'wb_decisions' AND e -> 'k' ->> 'id' = ANY (held))
      OR (e ->> 't' = 'wb_project_phases' AND (EXISTS (SELECT 1 FROM wb_card_reqs q WHERE q.phase_id = e -> 'k' ->> 'id') OR EXISTS (SELECT 1 FROM wb_card_updates q WHERE q.gate_id = e -> 'k' ->> 'id')))
      OR wb_unify_dead(e -> 'was', e -> 'now');
    was := e -> 'was';
    IF was ->> 'phase_id' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM wb_project_phases q WHERE q.id = was ->> 'phase_id') THEN was := was || '{"phase_id":null}'; END IF;      -- حُذفت مرحلتها: تعود المهمة بلا مرحلة
    IF NOT keep THEN
      BEGIN
        keep := wb_unify_put('[]', e ->> 't', e -> 'k', was, '') = '[]' AND was <> e -> 'now';
      EXCEPTION
        WHEN unique_violation THEN      -- يُسمّى ما منعه حقاً، لا أول قيمة في الخلية
          GET STACKED DIAGNOSTICS con = CONSTRAINT_NAME;
          IF con = 'uq_wb_items_brand_entity' THEN row_ := row_ || was;
            SELECT format('للبراند «%s» عمل آخر لهذه الجهة: «%s». غيّر أحدهما ثم أعد', wb_unify_name('brand', i.brand_id), i.name) INTO m FROM wb_items i WHERE i.brand_id = row_ ->> 'brand_id' AND i.entity_id = row_ ->> 'entity_id' AND i.is_active AND i.id <> row_ ->> 'id' ORDER BY i.id COLLATE "C" LIMIT 1;
            RAISE EXCEPTION '%', m;
          ELSIF con = 'wb_items_one_brand_card' THEN RAISE EXCEPTION 'للبراند «%» بطاقة أخرى في الخطة. غيّر أحدهما ثم أعد', wb_unify_name('brand', was ->> 'brand_id'); END IF;
          RAISE EXCEPTION 'استُعمل «%» في عمل آخر بعد التوحيد. غيّره ثم أعد', coalesce(was ->> 'ref_code', was ->> 'planner_project_id', row_ ->> 'name', '');
        WHEN check_violation OR exclusion_violation OR foreign_key_violation THEN keep := true;      -- قيمة لم تعد مقبولة: تبقى كما هي وتُعدّ
      END;
    END IF;
    IF keep THEN kept := jsonb_set(kept, ARRAY[e ->> 'w'], to_jsonb(coalesce((kept ->> (e ->> 'w'))::int, 0) + 1)); END IF;
  END LOOP;
  /* مهمة ومرحلتها افترقتا بالتراجع: المهمة على عملها بلا مرحلة ليست له */
  UPDATE wb_tasks t SET phase_id = NULL WHERE t.link_level = 'item' AND t.link_id IN (r.a, r.b) AND t.phase_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM wb_project_phases p WHERE p.id = t.phase_id AND p.item_id = t.link_id)
    AND EXISTS (SELECT 1 FROM jsonb_array_elements(r.cells) c WHERE (c ->> 't', c -> 'k' ->> 'id') IN (('wb_tasks', t.id), ('wb_project_phases', t.phase_id)));
  GET DIAGNOSTICS n = ROW_COUNT; IF n > 0 THEN kept := kept || jsonb_build_object('task_phases', n); END IF;
  /* مكان القديم كما هو الآن. فإن حُذف ما فوقه وهو مخفي أخذ مكان السجل الباقي، ولا يعود إلى محذوف */
  SELECT * INTO w FROM wb_items WHERE id = r.a; row_ := jsonb_build_object('parent_item_id', w.parent_item_id, 'parent_id', w.parent_id, 'portfolio_override_id', w.portfolio_override_id);
  SELECT jsonb_object_agg(c.key, CASE WHEN wb_unify_dead(jsonb_build_object(c.key, c.value), '{}') THEN 'null' ELSE c.value END) INTO was FROM jsonb_each(row_) c;
  IF was <> row_ THEN
    w := jsonb_populate_record(w, was);
    IF wb_resolve_home(w) ->> 'portfolio' IS NULL THEN
      SELECT * INTO s FROM wb_items WHERE id = r.b;
      SELECT jsonb_object_agg(c.key, CASE WHEN c.value = to_jsonb(r.a) OR (c.key = 'parent_item_id' AND w.entity_type = 'منتج') OR wb_unify_dead(jsonb_build_object(c.key, c.value), '{}') THEN 'null' ELSE c.value END) INTO was
        FROM jsonb_each(jsonb_build_object('parent_item_id', s.parent_item_id, 'parent_id', s.parent_id, 'portfolio_override_id', s.portfolio_override_id)) c;
      w := jsonb_populate_record(w, was);
      IF wb_resolve_home(w) ->> 'portfolio' IS NULL THEN w.portfolio_override_id := wb_resolve_home(s) ->> 'portfolio'; END IF;
    END IF;
    UPDATE wb_items SET parent_item_id = w.parent_item_id, parent_id = w.parent_id, portfolio_override_id = w.portfolio_override_id WHERE id = r.a;
    kept := jsonb_set(kept, '{place}', to_jsonb(coalesce((kept ->> 'place')::int, 0) + 1));
  END IF;
  UPDATE wb_unify SET state = 'undone', undone_by = auth.uid(), undone_at = now() WHERE id = r.id;
  RETURN jsonb_build_object('ok', true, 'kept', (SELECT coalesce(jsonb_agg(jsonb_build_object('what', c.key, 'n', c.value) ORDER BY c.key COLLATE "C"), '[]') FROM jsonb_each(kept) c))
    || CASE WHEN r.note ? 'restored' THEN jsonb_build_object('note', format('جاء التوحيد من نسخة احتياطية، فلا نعرف ما نُقل. يبقى «%s» مؤرشفاً وتستطيع استعادته', wb_unify_name('item', r.a))) ELSE '{}' END;
EXCEPTION WHEN lock_not_available OR deadlock_detected THEN RAISE EXCEPTION 'المنصة مشغولة الآن. أعد بعد لحظة' USING HINT = 'busy';
END $$;

CREATE OR REPLACE FUNCTION public.wb_unify_not(p_a text, p_b text, p_on boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE x text := least(p_a COLLATE "C", p_b COLLATE "C"); y text := greatest(p_a COLLATE "C", p_b COLLATE "C");
BEGIN
  PERFORM wb_unify_owner();
  IF coalesce(p_a, '') = '' OR coalesce(p_b, '') = '' OR x = y THEN RAISE EXCEPTION 'اختر عملين مختلفين'; END IF;
  IF p_on THEN INSERT INTO wb_unify (a, b, state, by_user) VALUES (x, y, 'not', auth.uid()) ON CONFLICT (a, b) WHERE state = 'not' DO NOTHING;
  ELSE DELETE FROM wb_unify WHERE a = x AND b = y AND state = 'not'; END IF;
  RETURN '{"ok":true}';
END $$;

/* آخر خطوة في الاستعادة إلى قاعدة ليس فيها القديم: الوسم وحده، بدفتر فارغ إلا منه */
CREATE OR REPLACE FUNCTION public.wb_unify_mark(p_pairs jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp SET "TimeZone" TO 'UTC' AS $$
DECLARE q jsonb; t text; r jsonb; o jsonb; host uuid; bad boolean; cell jsonb; n int := 0; skipped jsonb := '[]'; f text; i text;
BEGIN
  PERFORM wb_unify_owner();
  FOR q IN SELECT x FROM jsonb_array_elements(coalesce(p_pairs, '[]')) WITH ORDINALITY z(x, k) ORDER BY (x ->> 'kind' = 'brand'), k LOOP
    t := CASE WHEN q ->> 'kind' = 'brand' THEN 'wb_brands' ELSE 'wb_items' END; f := q ->> 'from'; i := q ->> 'into'; r := NULL; o := NULL; host := NULL;
    EXECUTE format('SELECT to_jsonb(x) FROM public.%I x WHERE x.id = $1 FOR UPDATE NOWAIT', t) INTO r USING f;
    EXECUTE format('SELECT to_jsonb(x) FROM public.%I x WHERE x.id = $1 FOR NO KEY UPDATE NOWAIT', t) INTO o USING i;
    CONTINUE WHEN r ->> 'unified_into' = i;
    bad := r IS NULL OR o IS NULL OR f = i OR r ->> 'unified_into' IS NOT NULL OR o ->> 'unified_into' IS NOT NULL OR r ->> 'deleted_at' IS NOT NULL OR wb_unify_own(r) <> 'archived' OR NOT wb_unify_live(o);
    IF NOT bad AND t = 'wb_brands' THEN
      SELECT u.id INTO host FROM wb_unify u JOIN wb_items w ON w.id = u.b WHERE u.state = 'done' AND u.note ? 'restored' AND u.brand_a IS NULL AND w.brand_id = i ORDER BY u.seq LIMIT 1;
      bad := host IS NULL OR EXISTS (SELECT 1 FROM wb_brands b WHERE b.unified_into = f);
    ELSIF NOT bad THEN bad := NOT wb_unify_planned(o) OR wb_unify_planned(r) OR EXISTS (SELECT 1 FROM wb_items b WHERE b.unified_into = f); END IF;
    IF bad THEN skipped := skipped || coalesce(q -> 'from', 'null'); CONTINUE; END IF;
    cell := wb_unify_put('[]', t, jsonb_build_object('id', f), jsonb_build_object('unified_into', i), 'state');
    IF host IS NOT NULL THEN UPDATE wb_unify SET brand_a = f, brand_b = i, cells = cells || cell WHERE id = host;
    ELSE INSERT INTO wb_unify (a, b, state, cells, note, by_user) VALUES (f, i, 'done', cell, '{"restored":true}', auth.uid()); END IF;
    n := n + 1;
  END LOOP;
  RETURN jsonb_build_object('ok', true, 'marked', n, 'skipped', skipped);
EXCEPTION WHEN lock_not_available THEN RAISE EXCEPTION 'المنصة مشغولة الآن. أعد بعد لحظة' USING HINT = 'busy';
END $$;

-- ─── 8) الحراسة ───
/* اسم العمل لمن يقرأ المنصة ويرى مكانه. والحساب بلا دور يكتب إشارة فيُرفض، ولا يُقال له الاسم */
CREATE OR REPLACE FUNCTION public.wb_unify_shown(w public.wb_items) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT CASE WHEN wb_can_read() AND wb_home_allowed(w, false) THEN w.name ELSE 'سجل لا تصل إليه' END $$;
/* النص لمن يعدّل أو يحذف سجلاً موحّداً أو باقياً، أو null. ولا يسمّي سجلاً لا يراه السائل */
CREATE OR REPLACE FUNCTION public.wb_unify_said(p_what text, p_id text) RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE o text; w wb_items; n text; d text; see CONSTANT text := 'سجل لا تصل إليه';
BEGIN
  IF p_what = 'wb_brands' THEN
    SELECT CASE WHEN wb_can_read() THEN b.name END, CASE WHEN wb_can_read() THEN s.name END, b.unified_into INTO n, d, o FROM wb_brands b LEFT JOIN wb_brands s ON s.id = b.unified_into WHERE b.id = p_id;
    IF o IS NOT NULL THEN RETURN format('وُحّد «%s» في «%s». تراجع عن التوحيد أولاً', coalesce(n, see), coalesce(d, see)); END IF;
    SELECT CASE WHEN wb_can_read() THEN b.name ELSE see END INTO n FROM wb_brands b WHERE b.unified_into = p_id ORDER BY b.id LIMIT 1;
    RETURN CASE WHEN FOUND THEN format('وُحّد فيه «%s». تراجع عن التوحيد قبل الحذف', n) END;
  END IF;
  IF p_what = 'wb_concepts' THEN
    SELECT * INTO w FROM wb_items i WHERE i.parent_id = p_id AND (i.unified_into IS NOT NULL OR EXISTS (SELECT 1 FROM wb_items s WHERE s.unified_into = i.id)) ORDER BY i.id LIMIT 1;
    RETURN CASE WHEN FOUND THEN format('فيه عمل موحّد: «%s». تراجع عن التوحيد قبل الحذف', wb_unify_shown(w)) END;
  END IF;
  SELECT * INTO w FROM wb_items WHERE id = p_id;
  IF w.unified_into IS NOT NULL THEN
    n := wb_unify_shown(w); SELECT * INTO w FROM wb_items WHERE id = w.unified_into;
    RETURN format('وُحّد «%s» في «%s». تراجع عن التوحيد أولاً', n, wb_unify_shown(w));
  END IF;
  SELECT * INTO w FROM wb_items WHERE unified_into = p_id ORDER BY id LIMIT 1;
  RETURN CASE WHEN FOUND THEN format('وُحّد فيه «%s». تراجع عن التوحيد قبل الحذف', wb_unify_shown(w)) END;
END $$;
/* ليست SECURITY DEFINER عمداً: current_user يفرّق بين الواجهة ودوال القاعدة */
CREATE OR REPLACE FUNCTION public.wb_unify_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE client boolean := current_user IN ('authenticated', 'anon'); m text; ks text[];
BEGIN
  IF TG_OP = 'DELETE' THEN      -- للجميع، ومعه الحذف المتتابع. 23503 لأن التفريغ الليلي يتخطى جدوله عنده ولا يتوقف
    m := wb_unify_said(TG_TABLE_NAME, OLD.id); IF m IS NOT NULL THEN RAISE EXCEPTION '%', m USING ERRCODE = '23503', HINT = 'unified'; END IF;
    RETURN OLD;
  END IF;
  IF NOT client THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME <> 'wb_concepts' THEN
    IF TG_OP = 'INSERT' THEN NEW.unified_into := NULL; RETURN NEW; END IF;
    IF OLD.unified_into IS NOT NULL THEN      -- دمج جهتين ونقل ما فوقه (منتج أو مفهوم أو محفظة) يكتبان عليه مع أهله: الجهة والمكان وحدهما يمران، فيعود «تراجع» إلى مكان حي
      SELECT array_agg(n.key) INTO ks FROM jsonb_each(to_jsonb(NEW)) n WHERE n.key <> 'updated_at' AND n.value IS DISTINCT FROM to_jsonb(OLD) -> n.key;
      IF ks IS NOT NULL AND (NOT ks <@ '{entity_id,parent_id,parent_item_id,portfolio_override_id}' OR TG_TABLE_NAME <> 'wb_items') THEN RAISE EXCEPTION '%', wb_unify_said(TG_TABLE_NAME, OLD.id) USING HINT = 'unified'; END IF;
      RETURN NEW;
    END IF;
    IF NEW.unified_into IS NOT NULL THEN RAISE EXCEPTION 'التوحيد من زره وحده' USING HINT = 'unified'; END IF;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL THEN
    m := wb_unify_said(TG_TABLE_NAME, OLD.id); IF m IS NOT NULL THEN RAISE EXCEPTION '%', m USING HINT = 'unified'; END IF;
  END IF;
  RETURN NEW;
END $$;
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['wb_items', 'wb_brands', 'wb_concepts'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS aa_wb_unify_guard ON public.%I', t);
    EXECUTE format('CREATE TRIGGER aa_wb_unify_guard BEFORE %s ON public.%I FOR EACH ROW EXECUTE FUNCTION public.wb_unify_guard()', CASE WHEN t = 'wb_concepts' THEN 'UPDATE OF deleted_at OR DELETE' ELSE 'INSERT OR UPDATE OR DELETE' END, t);
  END LOOP;
END $$;

/* ما يشير إلى سجل موحّد: ما كتبه الناس يُحوَّل إلى الباقي، والهيكل والمال والصلاحية تُرفض. اسمه يسبق trg_wb_decisions_stamp الذي يأخذ المجلس من العمل.
   القراءة بقفل KEY SHARE: تنتظر توحيداً أو تراجعاً جارياً ثم ترى آخره */
CREATE OR REPLACE FUNCTION public.wb_unify_ref() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE n jsonb := to_jsonb(NEW); o jsonb := CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) END; c text; lvl text := to_jsonb(NEW) ->> 'link_level'; brand boolean; id_ text; dst text; here boolean; w wb_items;
BEGIN
  IF (TG_TABLE_NAME = 'wb_tasks' AND coalesce(lvl, '') NOT IN ('item', 'brand')) OR (TG_TABLE_NAME = 'wb_grants' AND n ->> 'scope_type' IS DISTINCT FROM 'project') THEN RETURN NEW; END IF;
  FOREACH c IN ARRAY TG_ARGV[1:] LOOP
    id_ := n ->> c; brand := c = 'brand_id' OR lvl IS NOT DISTINCT FROM 'brand'; dst := NULL;
    CONTINUE WHEN id_ IS NULL OR (c = 'target_id' AND n ->> 'target_kind' IS DISTINCT FROM 'item') OR (o IS NOT NULL AND o ->> c = id_ AND o -> 'link_level' IS NOT DISTINCT FROM n -> 'link_level' AND o -> 'target_kind' IS NOT DISTINCT FROM n -> 'target_kind' AND o -> 'scope_type' IS NOT DISTINCT FROM n -> 'scope_type');
    IF brand THEN SELECT b.unified_into INTO dst FROM wb_brands b WHERE b.id = id_ FOR KEY SHARE; ELSE SELECT i.unified_into INTO dst FROM wb_items i WHERE i.id = id_ FOR KEY SHARE; END IF;
    CONTINUE WHEN dst IS NULL;
    IF TG_OP = 'INSERT' THEN      -- صف قائم بالإشارة نفسها يُكتب من جديد (استعادة نسخة): ليس إشارة جديدة
      EXECUTE format('SELECT EXISTS (SELECT 1 FROM public.%I t WHERE to_jsonb(t) ->> $1 = $2 AND %s)', TG_TABLE_NAME,
        CASE WHEN TG_TABLE_NAME IN ('wb_item_finance', 'wb_finance_links') THEN 'true' WHEN TG_TABLE_NAME = 'wb_item_members' THEN 't.user_id::text = $4' ELSE 't.id::text = $3' END) INTO here USING c, id_, n ->> 'id', n ->> 'user_id';
      CONTINUE WHEN here;
    END IF;
    IF TG_ARGV[0] = 'refuse' THEN
      IF brand THEN RAISE EXCEPTION 'وُحّد «%» في «%». افتح السجل الموحد', CASE WHEN wb_can_read() THEN wb_unify_name('brand', id_) ELSE 'سجل لا تصل إليه' END, CASE WHEN wb_can_read() THEN wb_unify_name('brand', dst) ELSE 'سجل لا تصل إليه' END USING HINT = 'unified'; END IF;
      SELECT * INTO w FROM wb_items WHERE id = id_; c := wb_unify_shown(w); SELECT * INTO w FROM wb_items WHERE id = dst;
      RAISE EXCEPTION 'وُحّد «%» في «%». افتح السجل الموحد', c, wb_unify_shown(w) USING HINT = 'unified';
    END IF;
    NEW := jsonb_populate_record(NEW, jsonb_build_object(c, dst));
    IF TG_TABLE_NAME = 'wb_tasks' AND n ->> 'phase_id' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM wb_project_phases p WHERE p.id = n ->> 'phase_id' AND p.item_id = dst) THEN NEW := jsonb_populate_record(NEW, '{"phase_id":null}'); END IF;
  END LOOP;
  RETURN NEW;
END $$;
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT * FROM (VALUES
      ('wb_tasks', 'forward', 'link_id', 'link_id, link_level'), ('wb_project_phases', 'forward', 'item_id', 'item_id'), ('wb_risks', 'forward', 'item_id', 'item_id'), ('wb_decisions', 'forward', 'item_id', 'item_id'),
      ('wb_item_links', 'forward', 'item_id,target_id', 'item_id, target_id, target_kind'), ('wb_mi_meetings', 'forward', 'item_id', 'item_id'),
      ('wb_items', 'refuse', 'parent_item_id,parent_id,brand_id', 'parent_item_id, parent_id, brand_id'), ('wb_councils', 'refuse', 'brand_id', 'brand_id'), ('wb_brand_orgs', 'refuse', 'brand_id', 'brand_id'), ('wb_brand_stages', 'refuse', 'brand_id', 'brand_id'),
      ('wb_item_finance', 'refuse', 'item_id', 'item_id'), ('wb_finance_links', 'refuse', 'item_id', 'item_id'), ('wb_item_members', 'refuse', 'item_id', 'item_id'), ('wb_grants', 'refuse', 'scope_id', 'scope_id, scope_type'),
      ('wb_annual_targets', 'refuse', 'item_id', 'item_id')) q(t, act, cols, ofs) LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS aa_wb_unify_ref ON public.%I', r.t);
    EXECUTE format('CREATE TRIGGER aa_wb_unify_ref BEFORE INSERT OR UPDATE OF %s ON public.%I FOR EACH ROW EXECUTE FUNCTION public.wb_unify_ref(%s)', r.ofs, r.t, (SELECT string_agg(quote_literal(x), ', ' ORDER BY o) FROM unnest(ARRAY[r.act] || string_to_array(r.cols, ',')) WITH ORDINALITY z(x, o)));
  END LOOP;
END $$;

-- ─── 9) ختم القرار (نص v6_62) مع استثناء واحد: نقل العمل أثناء التوحيد ───
CREATE OR REPLACE FUNCTION public.wb_decisions_stamp()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.council_id := public.wb_decision_council(NEW.item_id);
    NEW.decided_by := coalesce(auth.jwt() ->> 'email', NEW.decided_by);
    NEW.decided_at := now();
    NEW.voided_at := NULL; NEW.void_reason := NULL; NEW.voided_by := NULL;
    IF NEW.supersedes_id IS NOT NULL AND NOT EXISTS (
         SELECT 1 FROM wb_decisions d WHERE d.id = NEW.supersedes_id AND d.item_id = NEW.item_id) THEN
      RAISE EXCEPTION 'القرار المصحَّح يجب أن يكون على المبادرة نفسها';
    END IF;
    NEW.outcome := btrim(NEW.outcome);
  ELSE
    -- v6.62: جوهر القرار ثابت بعد الإدراج
    -- v6_120: التوحيد وحده ينقل القرار بين العملين، من دالة القاعدة لا من الواجهة. وما عداه كما كان
    IF coalesce(current_setting('wb.unify_ctx', true), '') <> '1' OR current_user IN ('authenticated', 'anon') THEN
      NEW.item_id     := OLD.item_id;
    END IF;
    NEW.council_id    := OLD.council_id;
    NEW.decided_by    := OLD.decided_by;
    NEW.decided_at    := OLD.decided_at;
    NEW.outcome       := OLD.outcome;
    NEW.question      := OLD.question;
    NEW.supersedes_id := OLD.supersedes_id;
    -- الإبطال لا يكون إلا عبر wb_void_decision، ولا يُرجَع عنه
    IF coalesce(current_setting('wb.void_ctx', true), '') <> '1' OR OLD.voided_at IS NOT NULL
       OR public.wb_current_role() IS DISTINCT FROM 'owner' THEN
      NEW.voided_at   := OLD.voided_at;
      NEW.void_reason := OLD.void_reason;
      NEW.voided_by   := OLD.voided_by;
    END IF;
  END IF;
  NEW.action       := nullif(btrim(NEW.action), '');
  NEW.action_owner := nullif(btrim(NEW.action_owner), '');
  NEW.updated_at   := now();
  RETURN NEW;
END $function$;

-- ─── 10) رأس البطاقة: أضف، أزل، المزال، غيّر الموعد ───
DO $$ BEGIN
  IF to_regprocedure('public.wb_card_write_119(text,text,text,jsonb,uuid)') IS NULL THEN ALTER FUNCTION public.wb_card_write(text, text, text, jsonb, uuid) RENAME TO wb_card_write_119; END IF;
  IF to_regprocedure('public.wb_card_view_119(text)') IS NULL THEN ALTER FUNCTION public.wb_card_view(text) RENAME TO wb_card_view_119; END IF;
  IF to_regprocedure('public.wb_card_undo_119(jsonb)') IS NULL THEN ALTER FUNCTION public.wb_card_undo(jsonb) RENAME TO wb_card_undo_119; END IF;
END $$;

/* 1 إلى 4 مطلوبات بمعرّفات من المتصفح: النداء المكرر يعيد الجواب نفسه ولا يضيف ثانية */
CREATE OR REPLACE FUNCTION public.wb_card_req_add(p_item text, p_rows jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE today date := (now() AT TIME ZONE 'Asia/Riyadh')::date; stale CONSTANT text := 'تغيّر المطلوب. حدّث الصفحة'; ids text[]; e jsonb; t text; g text; c wb_councils; d date; n int; v_sort int; here int; mine int;
BEGIN
  PERFORM wb_card_gate(p_item);
  IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' OR jsonb_array_length(p_rows) NOT BETWEEN 1 AND 4 THEN RAISE EXCEPTION '%', stale USING HINT = 'stale'; END IF;
  SELECT array_agg(x ->> 'id' ORDER BY o) INTO ids FROM jsonb_array_elements(p_rows) WITH ORDINALITY z(x, o);
  IF EXISTS (SELECT 1 FROM unnest(ids) x WHERE length(coalesce(x, '')) NOT BETWEEN 8 AND 64) OR (SELECT count(DISTINCT x) FROM unnest(ids) x) <> cardinality(ids) THEN RAISE EXCEPTION '%', stale USING HINT = 'stale'; END IF;
  PERFORM 1 FROM wb_items WHERE id = p_item AND card_type IS NOT NULL AND is_active AND deleted_at IS NULL AND archived_at IS NULL FOR NO KEY UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'البطاقة غير موجودة'; END IF;
  SELECT count(*), count(*) FILTER (WHERE item_id = p_item) INTO here, mine FROM wb_card_reqs WHERE id = ANY (ids);
  IF here > 0 THEN
    IF here = cardinality(ids) AND mine = here AND NOT EXISTS (      -- هو نفسه كما أُرسل. وتعديل بعد رد ضائع لا يُبتلع صامتاً
      SELECT 1 FROM jsonb_array_elements(p_rows) x JOIN wb_card_reqs r ON r.id = x ->> 'id' LEFT JOIN wb_councils k ON k.id = r.council_id
       WHERE r.deleted_at IS NOT NULL OR (r.kind, r.title, r.phase_id, r.council_id, r.offer_on) IS DISTINCT FROM (x ->> 'kind', wb_card_text(x ->> 'title', 80, 'العنوان'), nullif(x ->> 'gate', ''), nullif(x ->> 'council', ''), nullif(x ->> 'offer', '')::date)
          OR r.needed::int IS DISTINCT FROM nullif(nullif(x ->> 'needed', '')::int, CASE WHEN r.needed IS NULL THEN coalesce(k.seat_count, 6) END)) THEN RETURN jsonb_build_object('kind', 'req_add', 'item', p_item, 'ids', to_jsonb(ids)); END IF;
    RAISE EXCEPTION '%', stale USING HINT = 'stale';
  END IF;
  PERFORM 1 FROM wb_project_phases WHERE item_id = p_item AND id IN (SELECT x ->> 'gate' FROM jsonb_array_elements(p_rows) x) ORDER BY id FOR KEY SHARE;
  SELECT coalesce(max(sort_order), 0) INTO v_sort FROM wb_card_reqs WHERE item_id = p_item; v_sort := greatest(v_sort, 0);
  FOR e IN SELECT x FROM jsonb_array_elements(p_rows) WITH ORDINALITY z(x, o) ORDER BY o LOOP
    IF coalesce(e ->> 'kind', '') NOT IN ('members', 'dates', 'place', 'docs') THEN RAISE EXCEPTION 'نوع المطلوب غير معروف' USING HINT = 'invalid'; END IF;
    t := wb_card_text(e ->> 'title', 80, 'العنوان');
    IF length(coalesce(t, '')) < 2 THEN RAISE EXCEPTION 'اكتب العنوان' USING HINT = 'invalid'; END IF;
    g := nullif(e ->> 'gate', '');
    IF g IS NOT NULL AND NOT EXISTS (SELECT 1 FROM wb_project_phases WHERE id = g AND item_id = p_item) THEN RAISE EXCEPTION 'هذه البوابة لم تعد في البطاقة. حدّث الصفحة' USING HINT = 'stale'; END IF;
    IF e ->> 'kind' <> 'members' AND (coalesce(e ->> 'council', '') <> '' OR coalesce(e ->> 'needed', '') <> '') OR e ->> 'kind' <> 'dates' AND coalesce(e ->> 'offer', '') <> '' THEN RAISE EXCEPTION '%', stale USING HINT = 'stale'; END IF;
    c := NULL;
    IF nullif(e ->> 'council', '') IS NOT NULL THEN
      SELECT * INTO c FROM wb_councils WHERE id = e ->> 'council' AND deleted_at IS NULL AND status IS DISTINCT FROM 'archived';
      IF c.id IS NULL THEN RAISE EXCEPTION 'المجلس غير موجود. حدّث الصفحة' USING HINT = 'stale'; END IF;
      IF NOT coalesce(wb_can_see_council(c.id), false) THEN RAISE EXCEPTION 'هذا المجلس خارج صلاحيتك' USING ERRCODE = '42501'; END IF;      -- وإلا كشف العدّ مقاعده
      IF EXISTS (SELECT 1 FROM wb_card_reqs WHERE item_id = p_item AND council_id = c.id AND deleted_at IS NULL) THEN RAISE EXCEPTION 'لهذا المجلس قائمة في البطاقة' USING HINT = 'invalid'; END IF;
    END IF;
    IF EXISTS (SELECT 1 FROM wb_card_reqs WHERE item_id = p_item AND title = t AND deleted_at IS NULL) THEN RAISE EXCEPTION 'في البطاقة «%» من قبل', t USING HINT = 'invalid'; END IF;
    n := nullif(e ->> 'needed', '')::int;
    IF n NOT BETWEEN 1 AND 30 THEN RAISE EXCEPTION 'عدد المقاعد بين 1 و30' USING HINT = 'invalid'; END IF;
    IF n > c.seat_count THEN
      RAISE EXCEPTION 'للمجلس %. غيّر عددها من صفحة المجلس', CASE WHEN c.seat_count = 1 THEN 'مقعد واحد' WHEN c.seat_count = 2 THEN 'مقعدان' WHEN c.seat_count <= 10 THEN c.seat_count || ' مقاعد' ELSE c.seat_count || ' مقعداً' END USING HINT = 'invalid'; END IF;
    IF n = coalesce(c.seat_count, 6) THEN n := NULL; END IF;      -- عدد المجلس نفسه: يبقى العدّ على مقاعده كلها
    d := nullif(e ->> 'offer', '')::date;
    IF d < today THEN RAISE EXCEPTION 'اليوم المقترح مضى. اختر يوماً قادماً' USING HINT = 'invalid'; END IF;
    IF d > '2035-12-31' THEN RAISE EXCEPTION 'راجع سنة اليوم المقترح' USING HINT = 'invalid'; END IF;
    v_sort := v_sort + 1;
    INSERT INTO wb_card_reqs (id, item_id, phase_id, kind, title, needed, council_id, offer_on, sort_order, created_by) VALUES (e ->> 'id', p_item, g, e ->> 'kind', t, n, c.id, d, v_sort, auth.uid());
  END LOOP;
  RETURN jsonb_build_object('kind', 'req_add', 'item', p_item, 'ids', to_jsonb(ids));
END $$;

/* ما رآه المكتب يُقارن كله. ما كُتب يبقى، والمقاعد المؤكدة تبقى في المجلس */
CREATE OR REPLACE FUNCTION public.wb_card_req_remove(p_req text, p_seen jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE q wb_card_reqs; ids text[]; was text[];
BEGIN
  SELECT * INTO q FROM wb_card_reqs WHERE id = p_req AND deleted_at IS NULL;
  IF q.id IS NULL THEN RAISE EXCEPTION 'المطلوب غير موجود'; END IF;
  PERFORM wb_card_gate(q.item_id);
  SELECT * INTO q FROM wb_card_reqs WHERE id = p_req AND deleted_at IS NULL FOR UPDATE;
  IF q.id IS NULL THEN RAISE EXCEPTION 'المطلوب غير موجود'; END IF;
  PERFORM wb_card_gate(q.item_id);
  SELECT coalesce(array_agg(e.id ORDER BY e.id COLLATE "C"), '{}') INTO ids FROM wb_card_entries e WHERE e.req_id = q.id AND e.state <> 'withdrawn';
  SELECT coalesce(array_agg(x ORDER BY x COLLATE "C"), '{}') INTO was FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(p_seen -> 'entries') = 'array' THEN p_seen -> 'entries' ELSE '[]' END) x;
  IF (q.title, q.offer_on, q.needed::int, q.council_id, q.phase_id, ids) IS DISTINCT FROM (coalesce(p_seen ->> 'title', ''), nullif(p_seen ->> 'offer_on', '')::date, nullif(p_seen ->> 'needed', '')::int, nullif(p_seen ->> 'council_id', ''), nullif(p_seen ->> 'phase_id', ''), was) THEN
    RAISE EXCEPTION 'تغيّر المطلوب. حدّث الصفحة' USING HINT = 'stale'; END IF;
  IF q.kind = 'dates' AND EXISTS (SELECT 1 FROM wb_card_entries e WHERE e.req_id = q.id AND e.state = 'confirmed') THEN RAISE EXCEPTION 'اختير يوم لهذا الموعد. غيّر الموعد أولاً، ثم أزله' USING HINT = 'invalid'; END IF;
  UPDATE wb_card_reqs SET deleted_at = now() WHERE id = q.id;
  RETURN jsonb_build_object('kind', 'req_remove', 'req', q.id);
END $$;
CREATE OR REPLACE FUNCTION public.wb_card_removed(p_item text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM wb_card_gate(p_item);
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'title', r.title, 'council', r.council_id, 'offer_on', r.offer_on, 'at', r.deleted_at,
    'n', (SELECT count(*) FROM wb_card_entries e WHERE e.req_id = r.id AND e.state <> 'withdrawn')) ORDER BY r.deleted_at DESC, r.id COLLATE "C"), '[]') FROM wb_card_reqs r WHERE r.item_id = p_item AND r.deleted_at IS NOT NULL);
END $$;

/* موعد البوابة من أيامها المؤكدة الآن: فقط إن كانت مفتوحة وموعدها ما كتبناه نحن. true إن تغيّر. والذاكرة لا تُحذف هنا، فالتراجع يحتاجها */
CREATE OR REPLACE FUNCTION public.wb_card_gate_again(p_gate text, p_but text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE g wb_project_phases; m wb_card_gate_memo; b record;
BEGIN
  SELECT * INTO g FROM wb_project_phases WHERE id = p_gate; SELECT * INTO m FROM wb_card_gate_memo WHERE phase_id = p_gate;
  IF m.phase_id IS NULL OR g.status = 'completed' OR (g.start_date, g.end_date) IS DISTINCT FROM (m.set_start, m.set_end) THEN RETURN false; END IF;
  SELECT * INTO b FROM wb_card_gate_calc(p_gate, p_but);
  IF (b.s, b.e) IS NOT DISTINCT FROM (g.start_date, g.end_date) THEN RETURN false; END IF;
  UPDATE wb_project_phases SET start_date = b.s, end_date = b.e, updated_at = now() WHERE id = p_gate;
  UPDATE wb_card_gate_memo SET set_start = b.s, set_end = b.e WHERE phase_id = p_gate;
  RETURN true;
END $$;

/* «غيّر الموعد»: اليوم المؤكد يعود إلى صاحب البطاقة بسبب يعرفه. الأقفال: البوابة ثم المطلوب ثم السطر، كما في wb_card_dates */
CREATE OR REPLACE FUNCTION public.wb_card_reopen(p_req text, p_entry text, p_offer date)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE q wb_card_reqs; q2 wb_card_reqs; g wb_project_phases; e wb_card_entries; memo jsonb; moved boolean := false; stale CONSTANT text := 'تغيّر المطلوب. حدّث الصفحة'; today date := (now() AT TIME ZONE 'Asia/Riyadh')::date;
BEGIN
  SELECT * INTO q FROM wb_card_reqs WHERE id = p_req AND kind = 'dates' AND deleted_at IS NULL;
  IF q.id IS NULL THEN RAISE EXCEPTION 'المطلوب غير موجود'; END IF;
  PERFORM wb_card_gate(q.item_id);
  IF p_offer < today THEN RAISE EXCEPTION 'اليوم المقترح مضى. اختر يوماً قادماً' USING HINT = 'invalid'; END IF;
  IF p_offer > '2035-12-31' THEN RAISE EXCEPTION 'راجع سنة اليوم المقترح' USING HINT = 'invalid'; END IF;
  SELECT * INTO g FROM wb_project_phases WHERE id = q.phase_id AND item_id = q.item_id FOR UPDATE;
  SELECT * INTO q2 FROM wb_card_reqs WHERE id = q.id FOR UPDATE;
  SELECT * INTO e FROM wb_card_entries WHERE id = p_entry AND req_id = q.id FOR UPDATE;
  IF q2.id IS NULL OR q2.deleted_at IS NOT NULL OR (q2.item_id, q2.kind) IS DISTINCT FROM (q.item_id, q.kind) OR q2.phase_id IS DISTINCT FROM q.phase_id OR e.state IS DISTINCT FROM 'confirmed' THEN RAISE EXCEPTION '%', stale USING HINT = 'stale'; END IF;
  SELECT jsonb_build_object('orig_start', m.orig_start, 'orig_end', m.orig_end, 'since', m.since) INTO memo FROM wb_card_gate_memo m WHERE m.phase_id = g.id;      -- تراجع آخر قد يمحو الذاكرة قبل تراجع هذا
  IF g.id IS NOT NULL THEN moved := wb_card_gate_again(g.id, e.id); SELECT * INTO g FROM wb_project_phases WHERE id = g.id; END IF;
  UPDATE wb_card_entries SET state = 'returned', reason = 'تغيّر الموعد. اختر من جديد', decided_by = auth.uid(), decided_at = now() WHERE id = e.id;
  UPDATE wb_card_reqs SET offer_on = p_offer WHERE id = q.id;
  RETURN jsonb_build_object('gate', CASE WHEN g.id IS NULL THEN NULL WHEN moved THEN 'moved' ELSE 'kept' END, 'gate_on', g.end_date,
    'undo', jsonb_build_object('kind', 'reopen', 'req', q.id, 'entry', e.id, 'decided_at', e.decided_at, 'offer', p_offer, 'offer_was', q2.offer_on, 'memo', memo));
END $$;

CREATE OR REPLACE FUNCTION public.wb_card_undo(p jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE q wb_card_reqs; g text; e wb_card_entries; ids text[]; k wb_asks;
BEGIN
  IF coalesce(p ->> 'kind', '') NOT IN ('req_add', 'req_remove', 'reopen', 'ask_reply') THEN PERFORM wb_card_undo_119(p); RETURN; END IF;
  IF p ->> 'kind' = 'ask_reply' THEN
    SELECT * INTO k FROM wb_asks WHERE id = p ->> 'ask';
    IF k.id IS NULL THEN RAISE EXCEPTION 'الطلب غير موجود'; END IF;
    PERFORM wb_card_gate(k.item_id);
    UPDATE wb_asks SET reply = wb_card_text(p ->> 'reply', 300, 'الرد'), reply_by = CASE WHEN p ->> 'reply' IS NULL THEN NULL ELSE auth.uid() END, reply_at = CASE WHEN p ->> 'reply' IS NULL THEN NULL ELSE least(coalesce((p ->> 'reply_at')::timestamptz, now()), now()) END
     WHERE id = k.id AND reply_by = auth.uid() AND reply = p ->> 'said';
    IF NOT FOUND THEN RAISE EXCEPTION 'تغيّر الرد بعدك'; END IF;
    RETURN;
  END IF;
  IF p ->> 'kind' = 'req_add' THEN
    PERFORM wb_card_gate(p ->> 'item');
    SELECT array_agg(z.id) INTO ids FROM (SELECT r.id FROM wb_card_reqs r WHERE r.item_id = p ->> 'item' AND p -> 'ids' ? r.id AND r.deleted_at IS NULL ORDER BY r.id FOR UPDATE) z;
    IF ids IS NULL THEN RAISE EXCEPTION 'لا شيء للتراجع عنه'; END IF;
    IF EXISTS (SELECT 1 FROM wb_card_entries x WHERE x.req_id = ANY (ids)) THEN RAISE EXCEPTION 'كُتب فيه بعد إضافته، فلم نُزله'; END IF;
    UPDATE wb_card_reqs SET deleted_at = now() WHERE id = ANY (ids);
    RETURN;
  END IF;
  SELECT * INTO q FROM wb_card_reqs WHERE id = p ->> 'req';
  IF q.id IS NULL THEN RAISE EXCEPTION 'المطلوب غير موجود'; END IF;
  PERFORM wb_card_gate(q.item_id);
  IF p ->> 'kind' = 'req_remove' THEN
    PERFORM 1 FROM wb_items WHERE id = q.item_id FOR NO KEY UPDATE;      -- كالإضافة: قائمتان لمجلس واحد لا تدخلان معاً
    SELECT * INTO q FROM wb_card_reqs WHERE id = q.id FOR UPDATE;
    IF q.deleted_at IS NULL THEN RETURN; END IF;
    IF q.council_id IS NOT NULL AND EXISTS (SELECT 1 FROM wb_card_reqs r WHERE r.item_id = q.item_id AND r.council_id = q.council_id AND r.deleted_at IS NULL) THEN RAISE EXCEPTION 'لهذا المجلس قائمة في البطاقة' USING HINT = 'invalid'; END IF;
    UPDATE wb_card_reqs SET deleted_at = NULL WHERE id = q.id;
    RETURN;
  END IF;
  SELECT x.id INTO g FROM wb_project_phases x WHERE x.id = q.phase_id AND x.item_id = q.item_id FOR UPDATE;
  SELECT * INTO q FROM wb_card_reqs WHERE id = q.id FOR UPDATE;
  SELECT * INTO e FROM wb_card_entries WHERE id = p ->> 'entry' AND req_id = q.id FOR UPDATE;
  IF q.deleted_at IS NOT NULL OR e.state IS DISTINCT FROM 'returned' OR e.decided_by IS DISTINCT FROM auth.uid() OR e.decided_at < now() - interval '1 hour'
     OR EXISTS (SELECT 1 FROM wb_card_entries x WHERE x.req_id = q.id AND x.id <> e.id AND (x.state IN ('proposed', 'confirmed') OR x.created_at > e.decided_at)) THEN RAISE EXCEPTION 'تغيّر الموعد بعد فعلك'; END IF;
  UPDATE wb_card_entries SET state = 'confirmed', reason = NULL, decided_at = least(coalesce((p ->> 'decided_at')::timestamptz, now()), now()) WHERE id = e.id;
  UPDATE wb_card_reqs SET offer_on = nullif(p ->> 'offer_was', '')::date WHERE id = q.id AND offer_on IS NOT DISTINCT FROM nullif(p ->> 'offer', '')::date;
  IF jsonb_typeof(p -> 'memo') = 'object' THEN      -- تراجع آخر أعاد البوابة إلى أصلها ومحا ذاكرتها: تُكتب من جديد إن كانت على الأصل نفسه
    INSERT INTO wb_card_gate_memo (phase_id, orig_start, orig_end, set_start, set_end, since)
      SELECT x.id, x.start_date, x.end_date, x.start_date, x.end_date, least((p -> 'memo' ->> 'since')::timestamptz, (SELECT y.decided_at FROM wb_card_entries y WHERE y.id = e.id)) FROM wb_project_phases x
       WHERE x.id = g AND x.end_date IS NOT NULL AND x.status IS DISTINCT FROM 'completed' AND (x.start_date, x.end_date) IS NOT DISTINCT FROM ((p -> 'memo' ->> 'orig_start')::date, (p -> 'memo' ->> 'orig_end')::date) ON CONFLICT (phase_id) DO NOTHING;
  END IF;
  IF g IS NOT NULL THEN PERFORM wb_card_gate_again(g, NULL); END IF;
END $$;

-- ─── 11) «اطلب تعديلاً»: في جدوله، من الإرسال نفسه. الملفوفتان نصّهما في v6_119 ───
/* رد المكتب على طلب: لصاحبه وحده. ولا يُكتب فوق رد زميل لم يره */
CREATE OR REPLACE FUNCTION public.wb_card_ask_reply(p_ask text, p_text text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE k wb_asks; said text := wb_card_text(p_text, 300, 'الرد');
BEGIN
  SELECT * INTO k FROM wb_asks WHERE id = p_ask;
  IF k.id IS NULL THEN RAISE EXCEPTION 'الطلب غير موجود'; END IF;
  PERFORM wb_card_gate(k.item_id);
  IF said IS NULL THEN RAISE EXCEPTION 'اكتب الرد' USING HINT = 'invalid'; END IF;
  SELECT * INTO k FROM wb_asks WHERE id = p_ask FOR UPDATE;
  IF k.reply IS NOT NULL AND k.reply_by IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'رد زميلك على هذا الطلب. حدّث الصفحة' USING HINT = 'stale'; END IF;
  UPDATE wb_asks SET reply = said, reply_by = auth.uid(), reply_at = now() WHERE id = k.id;
  RETURN jsonb_build_object('kind', 'ask_reply', 'ask', k.id, 'said', said, 'reply', k.reply, 'reply_at', k.reply_at);
END $$;
CREATE OR REPLACE FUNCTION public.wb_card_write(p_item text, p_person text, p_channel text, p_card jsonb, p_key uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_ask text := CASE WHEN p_channel = 'link' THEN wb_card_text(p_card ->> 'ask', 300, 'الطلب') END; r jsonb := '[]';
BEGIN
  IF v_ask IS NULL OR p_card - 'ask' - 'id' <> '{}' THEN r := wb_card_write_119(p_item, p_person, p_channel, p_card - 'ask', p_key); END IF;      -- طلب وحده ليس تحديث الأسبوع، فلا سطر «لا جديد»
  IF v_ask IS NOT NULL AND NOT EXISTS (SELECT 1 FROM wb_asks q WHERE q.item_id = p_item AND q.person_id = p_person AND q.text = v_ask AND q.reply IS NULL) THEN      -- ضاع الرد فأُعيد: طلب واحد ينتظر
    INSERT INTO wb_asks (item_id, person_id, channel, send_key, text) VALUES (p_item, p_person, 'link', p_key, v_ask) ON CONFLICT (send_key, item_id) DO NOTHING;
  END IF;
  RETURN r;
END $$;
/* asks: طلباته هو وحده برد كل منها، أحدث خمسة. ولا تظهر في updates */
CREATE OR REPLACE FUNCTION public.wb_card_view(p_person text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce(jsonb_agg(c.x || jsonb_build_object(
    'asks', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('at', u.at, 'key', u.send_key, 'text', u.text, 'reply', u.reply, 'reply_at', u.reply_at)) ORDER BY u.at DESC, u.id), '[]')
               FROM (SELECT * FROM wb_asks y WHERE y.item_id = c.x ->> 'id' AND y.person_id = p_person AND y.channel = 'link' ORDER BY y.at DESC, y.id LIMIT 5) u)
    ) ORDER BY c.o), '[]')
  FROM jsonb_array_elements(wb_card_view_119(p_person)) WITH ORDINALITY c(x, o);      -- 'head' و'offer' من هناك كما هما: تحقق v6_119 يبحث عنهما وعن 'key' في هذا النص
$$;

-- ─── 12) الصلاحيات ───
DO $$ DECLARE f regprocedure; BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND (p.proname LIKE 'wb\_unify\_%' OR p.proname IN ('wb_card_write', 'wb_card_view', 'wb_card_undo', 'wb_card_write_119', 'wb_card_view_119', 'wb_card_undo_119',
      'wb_card_req_add', 'wb_card_req_remove', 'wb_card_removed', 'wb_card_reopen', 'wb_card_gate_again', 'wb_card_ask_reply')) LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM public, anon, authenticated, service_role', f);
  END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION public.wb_unify_state(), public.wb_unify_preview(text, text, jsonb), public.wb_unify_do(text, text, jsonb, jsonb, text), public.wb_unify_undo(text, uuid), public.wb_unify_not(text, text, boolean), public.wb_unify_mark(jsonb),
  public.wb_card_undo(jsonb), public.wb_card_req_add(text, jsonb), public.wb_card_req_remove(text, jsonb), public.wb_card_removed(text), public.wb_card_reopen(text, text, date), public.wb_card_ask_reply(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.wb_unify_said(text, text) TO authenticated, service_role;      -- نص الحراسة: يستدعيه زناد يعمل بصلاحية الكاتب، ولا يسمّي ما لا يراه

NOTIFY pgrst, 'reload schema';
COMMIT;

-- التحقق: صف واحد، وكل خانة true (وهو نفسه docs/sql/v6_120_verify.sql)
SELECT
  (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND (table_name, column_name) IN (('wb_items','unified_into'),('wb_brands','unified_into'))) = 2 AS columns_ok,
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.wb_unify'::regclass)
    AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'wb_unify')
    AND NOT has_table_privilege('anon', 'public.wb_unify', 'SELECT,INSERT,UPDATE,DELETE') AND NOT has_table_privilege('authenticated', 'public.wb_unify', 'SELECT,INSERT,UPDATE,DELETE')
    AND NOT has_table_privilege('service_role', 'public.wb_unify', 'SELECT,INSERT,UPDATE,DELETE')
    AND NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'wb_unify')
    AND NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.wb_unify'::regclass AND tgname = 'wb_audit_trg') AS unify_closed,
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.wb_asks'::regclass)
    AND (SELECT count(*) = 2 AND bool_and((cmd = 'SELECT' AND position('wb_card_can(item_id, true)' IN qual) > 0) OR (cmd = 'INSERT' AND position('owner' IN with_check) > 0)) FROM pg_policies WHERE schemaname = 'public' AND tablename = 'wb_asks')
    AND NOT has_table_privilege('anon', 'public.wb_asks', 'SELECT,INSERT,UPDATE,DELETE') AND has_table_privilege('authenticated', 'public.wb_asks', 'SELECT') AND NOT has_table_privilege('authenticated', 'public.wb_asks', 'UPDATE,DELETE')
    AND (NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime' AND NOT puballtables) OR EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'wb_asks')) AS asks_ok,
  (SELECT count(*) FROM pg_indexes WHERE schemaname = 'public' AND indexname IN ('wb_items_unified', 'wb_brands_unified', 'wb_unify_done', 'wb_unify_not')) = 4 AS indexes_ok,
  (SELECT bool_and(has_function_privilege('authenticated', f, 'EXECUTE') AND NOT has_function_privilege('anon', f, 'EXECUTE') AND NOT has_function_privilege('service_role', f, 'EXECUTE')) FROM unnest(ARRAY[
     'public.wb_unify_state()', 'public.wb_unify_preview(text,text,jsonb)', 'public.wb_unify_do(text,text,jsonb,jsonb,text)', 'public.wb_unify_undo(text,uuid)', 'public.wb_unify_not(text,text,boolean)', 'public.wb_unify_mark(jsonb)',
     'public.wb_card_undo(jsonb)', 'public.wb_card_req_add(text,jsonb)', 'public.wb_card_req_remove(text,jsonb)', 'public.wb_card_removed(text)', 'public.wb_card_reopen(text,text,date)', 'public.wb_card_ask_reply(text,text)']) f)
    AND (SELECT NOT bool_or(has_function_privilege(r, f, 'EXECUTE')) FROM unnest(ARRAY['anon', 'authenticated', 'service_role']) r, unnest(ARRAY[
     'public.wb_unify_plan(text,text,jsonb)', 'public.wb_unify_put(jsonb,text,jsonb,jsonb,text,text[])', 'public.wb_unify_lock(text,text,boolean,boolean,public.wb_unify)', 'public.wb_unify_name(text,text)', 'public.wb_unify_money(text)',
     'public.wb_unify_who(jsonb)', 'public.wb_unify_third(text,text,text,text)', 'public.wb_unify_place(public.wb_items)', 'public.wb_unify_ref()', 'public.wb_unify_guard()', 'public.wb_unify_shown(public.wb_items)', 'public.wb_unify_later(public.wb_unify)', 'public.wb_unify_dead(jsonb,jsonb)',
     'public.wb_card_write(text,text,text,jsonb,uuid)', 'public.wb_card_view(text)', 'public.wb_card_write_119(text,text,text,jsonb,uuid)', 'public.wb_card_view_119(text)', 'public.wb_card_undo_119(jsonb)', 'public.wb_card_gate_again(text,text)']) f) AS functions_ok,
  (SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal AND tgenabled <> 'D' AND tgname = 'aa_wb_unify_guard') = 3
    AND (SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal AND tgenabled <> 'D' AND tgname = 'aa_wb_unify_ref') = 15 AS guards_ok,
  position('wb.unify_ctx' IN pg_get_functiondef('public.wb_decisions_stamp()'::regprocedure)) > 0 AND NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.wb_decisions_stamp()'::regprocedure) AS decisions_ok,
  position('''asks''' IN pg_get_functiondef('public.wb_card_view(text)'::regprocedure)) > 0 AND position('wb_asks' IN pg_get_functiondef('public.wb_card_write(text,text,text,jsonb,uuid)'::regprocedure)) > 0
    AND position('ask_reply' IN pg_get_functiondef('public.wb_card_undo(jsonb)'::regprocedure)) > 0 AS wrappers_ok,
  NOT EXISTS (SELECT 1 FROM public.wb_items i WHERE i.unified_into IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.wb_items p WHERE p.id = i.unified_into AND p.unified_into IS NULL))
    AND NOT EXISTS (SELECT 1 FROM public.wb_brands i WHERE i.unified_into IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.wb_brands p WHERE p.id = i.unified_into AND p.unified_into IS NULL))
    AND NOT EXISTS (SELECT 1 FROM public.wb_unify u LEFT JOIN public.wb_items i ON i.id = u.a WHERE u.state = 'done' AND i.unified_into IS DISTINCT FROM u.b) AS pairs_ok;
