-- للمنظومة (urdgaplsjirwqovpncbn) — ليس لـ«رؤية»
-- ═══════════════════════════════════════════════════════════════
-- v6_118_plan_cards.sql — خطة 2027، المرحلة 1: البطاقات والروابط والتحديث الأسبوعي وتسجيل الأعضاء
-- آمن للتكرار ومعاملة واحدة. يُشغَّل بعد v6_115. في آخره جدول التحقق: كل خانة true.
--
--  • البطاقة عمل قائم (wb_items.card_type) وبواباتها مراحله (wb_project_phases). لا خطة ثانية.
--  • الرابط يُبلّغ ولا يغيّر: يكتب سطر تحديث، وما طُلب تسجيله، وعلامة reported_on على البوابة. الإغلاق للمكتب.
--  • الأعضاء: أسماء مقترحة في wb_card_entries حتى يؤكدها المكتب؛ عندها يُكتب المقعد القائم (wb_council_seats) ويُمسح الاسم من هنا.
--  • الرمز في wb_card_links: لا يقرؤه أحد من الجدول، ولا يدخل السجل ولا التحديث الحي ولا النسخة الاحتياطية. المالك ينسخه بدالة.
-- التراجع: docs/sql/v6_118_rollback.sql
-- ═══════════════════════════════════════════════════════════════
BEGIN;
SET LOCAL lock_timeout = '5s';
DO $$ BEGIN
  IF to_regclass('public.wb_person_accounts') IS NULL OR to_regclass('public.wb_council_seats') IS NULL OR to_regprocedure('public.wb_item_council(text)') IS NULL THEN
    RAISE EXCEPTION 'v6_118: طبّق الترحيلات حتى v6_115 أولاً';
  END IF;
END $$;

-- ─── 1) أعمدة على العمل والمرحلة ───
ALTER TABLE public.wb_items ADD COLUMN IF NOT EXISTS card_type text;
ALTER TABLE public.wb_items DROP CONSTRAINT IF EXISTS wb_items_card_type_chk;
ALTER TABLE public.wb_items ADD CONSTRAINT wb_items_card_type_chk CHECK (card_type IS NULL OR card_type IN ('brand', 'project', 'initiative'));
ALTER TABLE public.wb_project_phases ADD COLUMN IF NOT EXISTS weight      smallint;   -- يظهر من 1.1
ALTER TABLE public.wb_project_phases ADD COLUMN IF NOT EXISTS done_on     date;       -- يوم الإغلاق الفعلي
ALTER TABLE public.wb_project_phases ADD COLUMN IF NOT EXISTS reported_on date;       -- يوم وصول البلاغ (لا اليوم الذي قاله)، حتى يؤكد المكتب
ALTER TABLE public.wb_project_phases DROP CONSTRAINT IF EXISTS wb_project_phases_weight_chk;
ALTER TABLE public.wb_project_phases ADD CONSTRAINT wb_project_phases_weight_chk CHECK (weight IS NULL OR weight BETWEEN 0 AND 100);
CREATE UNIQUE INDEX IF NOT EXISTS wb_items_one_brand_card ON public.wb_items (brand_id)
  WHERE card_type = 'brand' AND brand_id IS NOT NULL AND is_active AND deleted_at IS NULL AND archived_at IS NULL;

-- ─── 2) الجداول ───
CREATE TABLE IF NOT EXISTS public.wb_card_people (
  id            text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  item_id       text NOT NULL REFERENCES public.wb_items(id) ON DELETE CASCADE,
  individual_id text NOT NULL REFERENCES public.wb_individuals(id) ON DELETE CASCADE,
  role          text NOT NULL DEFAULT 'main' CHECK (role IN ('main', 'contributor')),
  created_by    uuid DEFAULT auth.uid(),
  created_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS wb_card_people_uniq ON public.wb_card_people (item_id, individual_id) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS wb_card_people_main ON public.wb_card_people (item_id) WHERE deleted_at IS NULL AND role = 'main';
CREATE INDEX IF NOT EXISTS wb_card_people_person ON public.wb_card_people (individual_id) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS public.wb_card_reqs (
  id         text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  item_id    text NOT NULL REFERENCES public.wb_items(id) ON DELETE CASCADE,
  phase_id   text REFERENCES public.wb_project_phases(id) ON DELETE SET NULL,
  kind       text NOT NULL CHECK (kind IN ('members', 'dates', 'date', 'list', 'text', 'decision', 'tick')),   -- لكل نوع طريقة رد (js/card-rules.js)
  title      text NOT NULL CHECK (length(btrim(title)) BETWEEN 2 AND 80),
  needed     smallint CHECK (needed BETWEEN 1 AND 30),                        -- الأعضاء: لقائمة أقل من المجلس وحدها («الأسماء الثلاثة»)، وإلا عدد مقاعده. القائمة: العدد المطلوب إن عُرف
  council_id text REFERENCES public.wb_councils(id) ON DELETE SET NULL,
  closed_at  timestamptz,                                                    -- القائمة بلا عدد: متى قال صاحبها «اكتملت القائمة»
  sort_order int NOT NULL DEFAULT 0,
  import_batch text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  CHECK (council_id IS NULL OR kind = 'members'),
  CHECK (needed IS NULL OR kind IN ('members', 'list')),
  CHECK (closed_at IS NULL OR kind = 'list')
);
CREATE INDEX IF NOT EXISTS wb_card_reqs_item ON public.wb_card_reqs (item_id) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS public.wb_card_updates (
  id           text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  item_id      text NOT NULL REFERENCES public.wb_items(id) ON DELETE CASCADE,
  person_id    text REFERENCES public.wb_individuals(id) ON DELETE SET NULL,
  channel      text NOT NULL CHECK (channel IN ('link', 'office')),
  by_user      uuid,                                                         -- من كتب من المكتب
  at           timestamptz NOT NULL DEFAULT now(),
  nothing      boolean NOT NULL DEFAULT false,                               -- «لا جديد»
  done         text CHECK (length(done) <= 300),
  next         text CHECK (length(next) <= 300),
  no_blocker   boolean NOT NULL DEFAULT false,                               -- قال صراحة «لا عائق»
  blocker      text CHECK (length(blocker) <= 300),
  blocker_with text CHECK (blocker_with IN ('manager', 'office', 'entity')),
  recs         jsonb NOT NULL DEFAULT '[]',                                  -- ما سُجّل: العنوان والتاريخ، والأعضاء والقوائم والأيام المقترحة بعددها؛ لا اسم ولا نص، لأن كل من يرى العمل يقرؤه
  gate_id      text REFERENCES public.wb_project_phases(id) ON DELETE SET NULL,
  gate_name    text,
  gate_on      date,                                                         -- اليوم الذي قاله؛ يصير done_on بعد التأكيد
  gate_since   date,                                                         -- يوم وصول البلاغ الأول؛ وعليه وحده يُحكم «قبل الموعد»
  evidence     text CHECK (length(evidence) <= 300),
  gate_state   text CHECK (gate_state IN ('pending', 'confirmed', 'returned', 'replaced')),
  gate_reason  text CHECK (length(gate_reason) <= 300),
  review_by    uuid,
  review_at    timestamptz,
  reply        text CHECK (length(reply) <= 300),                            -- يظهر لصاحب البطاقة
  reply_by     uuid,
  reply_at     timestamptz,
  send_key     uuid NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS wb_card_updates_once ON public.wb_card_updates (send_key, item_id);
CREATE UNIQUE INDEX IF NOT EXISTS wb_card_updates_one_pending ON public.wb_card_updates (gate_id) WHERE gate_state = 'pending';
CREATE INDEX IF NOT EXISTS wb_card_updates_item ON public.wb_card_updates (item_id, at DESC);

CREATE TABLE IF NOT EXISTS public.wb_card_entries (
  id            text PRIMARY KEY,                                            -- uuid من الجوال، فلا يتكرر السطر عند الإعادة
  req_id        text NOT NULL REFERENCES public.wb_card_reqs(id) ON DELETE CASCADE,
  item_id       text NOT NULL REFERENCES public.wb_items(id) ON DELETE CASCADE,
  person_id     text REFERENCES public.wb_individuals(id) ON DELETE SET NULL, -- من سجّله
  channel       text NOT NULL CHECK (channel IN ('link', 'office')),
  state         text NOT NULL CHECK (state IN ('proposed', 'recorded', 'confirmed', 'unchosen', 'returned', 'withdrawn')),   -- unchosen: يوم مقترح اختار المكتب غيره
  name          text CHECK (length(name) BETWEEN 2 AND 80),
  title         text CHECK (length(title) <= 60),
  stage         text CHECK (stage IN ('named', 'approached', 'agreed')),
  value_on      date,                                                        -- date: اليوم · dates: يوم مقترح
  value_text    text CHECK (length(value_text) <= 500),                      -- النص، أو ملاحظة اليوم المقترح أو اسم القائمة
  reason        text CHECK (length(reason) <= 300),
  individual_id text REFERENCES public.wb_individuals(id) ON DELETE SET NULL,
  seat_id       text REFERENCES public.wb_council_seats(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  decided_by    uuid,
  decided_at    timestamptz,
  CONSTRAINT wb_card_entries_one_store CHECK (state <> 'confirmed' OR (name IS NULL AND title IS NULL)) -- بعد التأكيد: المقعد وحده
);
CREATE INDEX IF NOT EXISTS wb_card_entries_req ON public.wb_card_entries (req_id);

CREATE TABLE IF NOT EXISTS public.wb_card_links (
  id             text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  person_id      text NOT NULL REFERENCES public.wb_individuals(id) ON DELETE CASCADE,
  token          text NOT NULL UNIQUE CHECK (token ~ '^[0-9a-f]{64}$'),
  expires_at     timestamptz NOT NULL,
  stopped_at     timestamptz,
  last_opened_at timestamptz,
  last_sent_at   timestamptz,
  wrong_at       timestamptz,                                                -- «لست فلان؟»
  min_at timestamptz, min_n int NOT NULL DEFAULT 0, day_at timestamptz, day_n int NOT NULL DEFAULT 0,
  created_by     uuid DEFAULT auth.uid(),
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS wb_card_links_live ON public.wb_card_links (person_id) WHERE stopped_at IS NULL;

-- ─── 3) الصلاحيات ───
-- NULL في مجلس العمل = للمالك وحده (wb_council_can_write(NULL) تسمح لكل كاتب، فلا يُعتمد عليها)
CREATE OR REPLACE FUNCTION public.wb_card_can(p_item text, p_write boolean)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE cid text;
BEGIN
  IF public.wb_current_role() = 'owner' THEN RETURN true; END IF;
  cid := public.wb_item_council(p_item);
  RETURN cid IS NOT NULL AND coalesce(public.wb_can_see_council(cid), false)
     AND (NOT p_write OR (coalesce(public.wb_can_write(), false) AND coalesce(public.wb_council_can_write(cid), false)));
END $$;
REVOKE ALL ON FUNCTION public.wb_card_can(text, boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_card_can(text, boolean) TO authenticated;

ALTER TABLE public.wb_card_people  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wb_card_reqs    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wb_card_updates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wb_card_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wb_card_links   ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wb_card_people, public.wb_card_reqs, public.wb_card_updates, public.wb_card_entries, public.wb_card_links FROM public, anon, authenticated;
REVOKE ALL ON public.wb_card_links FROM service_role;                        -- الدالتان وحدهما
GRANT SELECT, INSERT, UPDATE ON public.wb_card_people, public.wb_card_reqs TO authenticated;
GRANT SELECT, INSERT ON public.wb_card_updates, public.wb_card_entries TO authenticated;   -- الإدراج للاستعادة من النسخة، للمالك وحده

DROP POLICY IF EXISTS wb_card_people_read ON public.wb_card_people;
DROP POLICY IF EXISTS wb_card_people_ins  ON public.wb_card_people;
DROP POLICY IF EXISTS wb_card_people_upd  ON public.wb_card_people;
CREATE POLICY wb_card_people_read ON public.wb_card_people FOR SELECT TO authenticated USING (public.wb_card_can(item_id, false));
CREATE POLICY wb_card_people_ins  ON public.wb_card_people FOR INSERT TO authenticated WITH CHECK (public.wb_card_can(item_id, true));
CREATE POLICY wb_card_people_upd  ON public.wb_card_people FOR UPDATE TO authenticated USING (public.wb_card_can(item_id, true)) WITH CHECK (public.wb_card_can(item_id, true));
DROP POLICY IF EXISTS wb_card_reqs_read ON public.wb_card_reqs;
DROP POLICY IF EXISTS wb_card_reqs_ins  ON public.wb_card_reqs;
DROP POLICY IF EXISTS wb_card_reqs_upd  ON public.wb_card_reqs;
CREATE POLICY wb_card_reqs_read ON public.wb_card_reqs FOR SELECT TO authenticated USING (public.wb_card_can(item_id, false));
CREATE POLICY wb_card_reqs_ins  ON public.wb_card_reqs FOR INSERT TO authenticated WITH CHECK (public.wb_card_can(item_id, true));
CREATE POLICY wb_card_reqs_upd  ON public.wb_card_reqs FOR UPDATE TO authenticated USING (public.wb_card_can(item_id, true)) WITH CHECK (public.wb_card_can(item_id, true));
DROP POLICY IF EXISTS wb_card_updates_read ON public.wb_card_updates;
DROP POLICY IF EXISTS wb_card_updates_ins  ON public.wb_card_updates;
CREATE POLICY wb_card_updates_read ON public.wb_card_updates FOR SELECT TO authenticated USING (public.wb_card_can(item_id, false));
CREATE POLICY wb_card_updates_ins  ON public.wb_card_updates FOR INSERT TO authenticated WITH CHECK (coalesce(public.wb_current_role() = 'owner', false));
DROP POLICY IF EXISTS wb_card_entries_read ON public.wb_card_entries;
DROP POLICY IF EXISTS wb_card_entries_ins  ON public.wb_card_entries;
CREATE POLICY wb_card_entries_read ON public.wb_card_entries FOR SELECT TO authenticated USING (public.wb_card_can(item_id, true));  -- الأسماء قبل تأكيدها لمن يكتب
CREATE POLICY wb_card_entries_ins  ON public.wb_card_entries FOR INSERT TO authenticated WITH CHECK (coalesce(public.wb_current_role() = 'owner', false));
-- wb_card_links: بلا سياسة وبلا منح عمداً

-- ─── 4) البوابة: يوم الإغلاق من مكان واحد، من أي شاشة أُغلقت ───
CREATE OR REPLACE FUNCTION public.wb_phase_done_on()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE d date;
BEGIN
  IF NEW.status = OLD.status THEN RETURN NEW; END IF;
  IF NEW.status = 'completed' THEN
    UPDATE wb_card_updates SET gate_state = 'confirmed', review_by = auth.uid(), review_at = now() WHERE gate_id = NEW.id AND gate_state = 'pending' RETURNING gate_on INTO d;
    NEW.done_on := coalesce(CASE WHEN NEW.done_on IS DISTINCT FROM OLD.done_on THEN NEW.done_on END, d, (now() AT TIME ZONE 'Asia/Riyadh')::date);
    NEW.reported_on := NULL;
  ELSIF OLD.status = 'completed' THEN      -- أُعيد فتحها من أي شاشة: آخر بلاغ مؤكد يعود «بانتظار التأكيد»
    NEW.done_on := NULL;
    UPDATE wb_card_updates SET gate_state = 'pending', gate_reason = NULL, review_by = NULL, review_at = NULL
     WHERE id = (SELECT x.id FROM wb_card_updates x WHERE x.gate_id = NEW.id AND x.gate_state = 'confirmed' ORDER BY x.at DESC, x.id LIMIT 1)
       AND NOT EXISTS (SELECT 1 FROM wb_card_updates y WHERE y.gate_id = NEW.id AND y.gate_state = 'pending') RETURNING gate_since INTO d;
    NEW.reported_on := coalesce(d, NEW.reported_on);
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.wb_phase_done_on() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS trg_wb_phases_done_on ON public.wb_project_phases;
CREATE TRIGGER trg_wb_phases_done_on BEFORE UPDATE OF status ON public.wb_project_phases
  FOR EACH ROW EXECUTE FUNCTION public.wb_phase_done_on();

-- المطلوب بعد أن سُجّل فيه: لا ينتقل إلى بطاقة أخرى ولا يتغير نوعه
-- ومجلسه يثبت ما دام فيه مقعد حي أكده هذا المطلوب (لم يُفرّغ ولم يُعطَ لغيره، كما في seatOfEntry)؛ فإن حُذف المجلس أو دُمج في غيره اختير غيره (و«تراجع» يمر)
-- ومن لا يرى المجلس الحالي لا يستبدله: قد يكون مجلساً قائماً خارج صلاحيته
CREATE OR REPLACE FUNCTION public.wb_card_req_lock()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF (NEW.item_id <> OLD.item_id OR NEW.kind <> OLD.kind) AND EXISTS (SELECT 1 FROM wb_card_entries WHERE req_id = OLD.id) THEN
    RAISE EXCEPTION 'سُجّل في هذا المطلوب، فلا تتغير بطاقته ولا نوعه'; END IF;
  IF NEW.council_id IS DISTINCT FROM OLD.council_id AND EXISTS (SELECT 1 FROM wb_councils WHERE id = OLD.council_id AND deleted_at IS NULL) THEN
    IF auth.uid() IS NOT NULL AND NOT coalesce(wb_can_see_council(OLD.council_id), false) THEN
      RAISE EXCEPTION 'المجلس الحالي لهذه القائمة خارج صلاحيتك، فلا تغيّره' USING ERRCODE = '42501'; END IF;
    IF EXISTS (SELECT 1 FROM wb_card_entries e JOIN wb_council_seats s ON s.id = e.seat_id WHERE e.req_id = OLD.id AND e.state = 'confirmed' AND s.council_id = OLD.council_id
               AND s.deleted_at IS NULL AND s.status <> 'vacant' AND (s.individual_id = e.individual_id OR NOT EXISTS (SELECT 1 FROM wb_individuals i WHERE i.id = e.individual_id AND i.deleted_at IS NULL))) THEN
      RAISE EXCEPTION 'أُكد أعضاء في هذا المجلس، فلا يتغير من هنا'; END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.wb_card_req_lock() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS trg_wb_card_req_lock ON public.wb_card_reqs;
CREATE TRIGGER trg_wb_card_req_lock BEFORE UPDATE ON public.wb_card_reqs FOR EACH ROW EXECUTE FUNCTION public.wb_card_req_lock();

-- ─── 5) الكتابة: قلب واحد للرابط وللمكتب ───
-- نص نظيف بحدّه؛ والجوال والهاتف والبريد مرفوضة. الروابط تُرفع قبل الفحص لأن فيها أرقاماً، والتواريخ قبل وصل الأرقام
CREATE OR REPLACE FUNCTION public.wb_card_text(p text, p_max int, p_label text)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path = public, pg_temp AS $$
DECLARE v text := nullif(btrim(regexp_replace(regexp_replace(coalesce(p, ''), '[\u0001-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]', '', 'g'), '[ \t]+', ' ', 'g')), ''); d text;
BEGIN
  IF v IS NULL THEN RETURN NULL; END IF;
  IF length(v) > p_max THEN RAISE EXCEPTION '«%» أطول من % حرفاً', p_label, p_max USING HINT = 'long'; END IF;
  d := translate(v, '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789');
  -- الرقم المنسوخ من جهات الاتصال فيه مسافات وشرطات خاصة وعلامات لا تُرى
  d := regexp_replace(regexp_replace(regexp_replace(d, '[\u200b-\u200f\u2060\ufeff]', '', 'g'), '[\u00a0\u2000-\u200a\u202f]', ' ', 'g'), '[\u2010-\u2015\u2212]', '-', 'g');
  IF d !~* '(wa\.me|whatsapp\.com|tel:|mailto:)' THEN
    d := regexp_replace(d, 'https?://[^\s]+', '|', 'gi');
    d := regexp_replace(d, '(^|[^0-9])((20|14)[0-9]{2}[-/.][0-9]{1,2}[-/.][0-9]{1,2}|[0-9]{1,2}[-/.][0-9]{1,2}[-/.](20|14)[0-9]{2})(?![0-9])', '\1|', 'g');
    IF d !~ '[^\s@]+@[^\s@]+\.[^\s@]+' AND regexp_replace(d, '([0-9])[ \-()./_]+(?=[0-9])', '\1', 'g')
         !~ '(^|[^0-9])((\+|00)[0-9]{10,}|966[0-9]{8,9}|0[1-9][0-9]{8}|5[0-9]{8}|9200[0-9]{5})([^0-9]|$)' THEN RETURN v; END IF;
  END IF;
  RAISE EXCEPTION 'لا تكتب رقم جوال أو بريداً في «%»', p_label USING HINT = 'contact';
END $$;

/* بطاقة واحدة. يرمي نصاً عربياً عند الخطأ فلا يُحفظ شيء. يعيد السطور التي تُركت لأن المكتب أكدها */
CREATE OR REPLACE FUNCTION public.wb_card_write(p_item text, p_person text, p_channel text, p_card jsonb, p_key uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  today date := (now() AT TIME ZONE 'Asia/Riyadh')::date;
  v_done text; v_next text; v_block text; v_with text; v_ev text; v_no boolean;
  g wb_project_phases; v_gate_on date; v_since date; v_on date; stages jsonb := '{}'; e jsonb; q wb_card_reqs; cur wb_card_entries;
  skipped jsonb := '[]'; recs jsonb := '[]'; touched jsonb := '{}'; k text; n int; v_st text; v_id text;
BEGIN
  v_done  := wb_card_text(p_card ->> 'done', 300, 'تم');
  v_next  := wb_card_text(p_card ->> 'next', 300, 'القادم');
  v_block := wb_card_text(p_card -> 'blocker' ->> 'text', 300, 'العائق');
  v_no    := coalesce((p_card ->> 'no_blocker')::boolean, false) AND v_block IS NULL;
  v_with  := CASE WHEN v_block IS NOT NULL THEN p_card -> 'blocker' ->> 'with' END;
  IF v_with IS NOT NULL AND v_with NOT IN ('manager', 'office', 'entity') THEN RAISE EXCEPTION 'اختر عند من العائق' USING HINT = 'invalid'; END IF;

  IF jsonb_typeof(p_card -> 'gate') = 'object' THEN
    SELECT * INTO g FROM wb_project_phases WHERE id = p_card -> 'gate' ->> 'id' AND item_id = p_item FOR UPDATE;
    IF g.id IS NULL THEN RAISE EXCEPTION 'هذه البوابة لم تعد في البطاقة. حدّث الصفحة' USING HINT = 'stale'; END IF;
    v_gate_on := (p_card -> 'gate' ->> 'on')::date;
    IF v_gate_on IS NULL THEN RAISE EXCEPTION 'اكتب تاريخ إغلاق البوابة' USING HINT = 'invalid'; END IF;
    IF v_gate_on > today THEN RAISE EXCEPTION 'تاريخ إغلاق البوابة لا يكون بعد اليوم' USING HINT = 'invalid'; END IF;
    IF v_gate_on < today - 366 THEN RAISE EXCEPTION 'تاريخ إغلاق البوابة أقدم من سنة. راجعه' USING HINT = 'invalid'; END IF;
    v_ev := wb_card_text(p_card -> 'gate' ->> 'evidence', 300, 'الدليل');
    IF g.status = 'completed' THEN skipped := skipped || jsonb_build_object('gate', g.id); g := NULL;
    ELSE
      UPDATE wb_card_updates SET gate_state = 'replaced' WHERE gate_id = g.id AND gate_state = 'pending';
      v_since := coalesce(g.reported_on, today);   -- يوم الوصول لا اليوم الذي قاله؛ وتعديل بلاغ قائم لا يؤخره
      UPDATE wb_project_phases SET reported_on = v_since, updated_at = now() WHERE id = g.id;
    END IF;
  END IF;

  IF jsonb_typeof(p_card -> 'entries') = 'array' THEN
    IF jsonb_array_length(p_card -> 'entries') > 40 THEN RAISE EXCEPTION 'أرسل 40 سطراً على الأكثر في المرة' USING HINT = 'long'; END IF;
    FOR e IN SELECT x FROM jsonb_array_elements(p_card -> 'entries') x LOOP
      SELECT * INTO q FROM wb_card_reqs WHERE id = e ->> 'req' AND item_id = p_item AND deleted_at IS NULL FOR UPDATE;
      IF q.id IS NULL THEN RAISE EXCEPTION 'أحد المطلوبات لم يعد في البطاقة. حدّث الصفحة' USING HINT = 'stale'; END IF;
      IF q.kind = 'list' AND e ? 'closed' THEN   -- «اكتملت القائمة» أو رجوعه عنها
        UPDATE wb_card_reqs SET closed_at = CASE WHEN coalesce((e ->> 'closed')::boolean, false) THEN now() END WHERE id = q.id;
        touched := jsonb_set(touched, ARRAY[q.id], to_jsonb(coalesce((touched ->> q.id)::int, 0))); CONTINUE;
      END IF;
      v_id := (e ->> 'id')::uuid::text;
      SELECT * INTO cur FROM wb_card_entries WHERE id = v_id FOR UPDATE;
      -- «أين وصلنا معه؟» وحدها (بلا name): تُقبل على سطره حتى بعد التأكيد. تقول للمكتب، ولا تغيّر الاسم ولا المقعد
      IF q.kind = 'members' AND cur.id IS NOT NULL AND cur.req_id = q.id AND e ? 'stage' AND NOT e ? 'name' AND NOT coalesce((e ->> 'remove')::boolean, false)
         AND cur.state IN ('proposed', 'returned', 'confirmed') AND (p_channel = 'office' OR cur.person_id IS NOT DISTINCT FROM p_person) THEN
        IF e ->> 'stage' IS NULL OR e ->> 'stage' NOT IN ('named', 'approached', 'agreed') THEN RAISE EXCEPTION 'حالة العضو غير معروفة' USING HINT = 'invalid'; END IF;
        UPDATE wb_card_entries SET stage = e ->> 'stage', updated_at = now() WHERE id = v_id;
        stages := jsonb_set(stages, ARRAY[q.id], to_jsonb(coalesce((stages ->> q.id)::int, 0) + 1)); CONTINUE;
      END IF;
      -- غير المعروف يُضاف. والمعروف: لصاحبه من هذا المطلوب ولم يؤكد؛ والمكتب يعدّل كل ما لم يؤكد
      IF cur.id IS NOT NULL AND (cur.req_id <> q.id OR cur.state IN ('confirmed', 'unchosen', 'withdrawn')
           OR (p_channel = 'link' AND cur.person_id IS DISTINCT FROM p_person)) THEN
        IF cur.state = 'withdrawn' AND coalesce((e ->> 'remove')::boolean, false) THEN CONTINUE; END IF;
        skipped := skipped || jsonb_build_object('entry', v_id); CONTINUE;
      END IF;
      IF q.kind = 'dates' AND EXISTS (SELECT 1 FROM wb_card_entries WHERE req_id = q.id AND state = 'confirmed') THEN   -- اختار المكتب، فلا يوم جديد من هنا
        skipped := skipped || jsonb_build_object('entry', v_id); CONTINUE;
      END IF;
      IF coalesce((e ->> 'remove')::boolean, false) THEN
        IF cur.id IS NOT NULL THEN
          UPDATE wb_card_entries SET state = 'withdrawn', name = NULL, title = NULL, value_text = NULL, value_on = NULL, updated_at = now() WHERE id = v_id;
          touched := jsonb_set(touched, ARRAY[q.id], to_jsonb(coalesce((touched ->> q.id)::int, 0)));
        END IF;
        CONTINUE;
      END IF;
      IF q.kind = 'members' THEN
        k := wb_card_text(e ->> 'name', 80, 'الاسم');
        IF k IS NULL OR length(k) < 2 THEN RAISE EXCEPTION 'اكتب اسم العضو' USING HINT = 'invalid'; END IF;
        v_st := coalesce(e ->> 'stage', 'named');
        IF v_st NOT IN ('named', 'approached', 'agreed') THEN RAISE EXCEPTION 'حالة العضو غير معروفة' USING HINT = 'invalid'; END IF;
        INSERT INTO wb_card_entries (id, req_id, item_id, person_id, channel, state, name, title, stage)
        VALUES (v_id, q.id, p_item, p_person, p_channel, 'proposed', k, wb_card_text(e ->> 'title', 60, 'الصفة'), v_st)
        ON CONFLICT (id) DO UPDATE SET state = 'proposed', name = EXCLUDED.name, title = EXCLUDED.title, stage = EXCLUDED.stage, reason = NULL, updated_at = now();
        touched := jsonb_set(touched, ARRAY[q.id], to_jsonb(coalesce((touched ->> q.id)::int, 0) + 1));
      ELSIF q.kind = 'dates' THEN
        v_on := (e ->> 'on')::date;
        IF v_on IS NULL OR v_on > '2035-12-31' THEN RAISE EXCEPTION 'اختر اليوم المقترح' USING HINT = 'invalid'; END IF;
        IF v_on < today THEN RAISE EXCEPTION 'اليوم المقترح مضى. اختر يوماً قادماً' USING HINT = 'invalid'; END IF;
        INSERT INTO wb_card_entries (id, req_id, item_id, person_id, channel, state, value_on, value_text)
        VALUES (v_id, q.id, p_item, p_person, p_channel, 'proposed', v_on, wb_card_text(e ->> 'text', 60, 'الوقت'))
        ON CONFLICT (id) DO UPDATE SET state = 'proposed', value_on = EXCLUDED.value_on, value_text = EXCLUDED.value_text, reason = NULL, updated_at = now();
        touched := jsonb_set(touched, ARRAY[q.id], to_jsonb(coalesce((touched ->> q.id)::int, 0) + 1));
      ELSIF q.kind = 'list' THEN                 -- أسماء تُكتب فقط: لا يُنشأ مورد ولا جهة
        k := wb_card_text(e ->> 'name', 80, 'الاسم');
        IF k IS NULL OR length(k) < 2 THEN RAISE EXCEPTION 'اكتب الاسم' USING HINT = 'invalid'; END IF;
        INSERT INTO wb_card_entries (id, req_id, item_id, person_id, channel, state, name, value_text)
        VALUES (v_id, q.id, p_item, p_person, p_channel, 'recorded', k, wb_card_text(e ->> 'text', 200, 'الملاحظة'))
        ON CONFLICT (id) DO UPDATE SET state = 'recorded', name = EXCLUDED.name, value_text = EXCLUDED.value_text, reason = NULL, updated_at = now();
        touched := jsonb_set(touched, ARRAY[q.id], to_jsonb(coalesce((touched ->> q.id)::int, 0) + 1));
      ELSE
        k := CASE WHEN q.kind IN ('text', 'decision') THEN wb_card_text(e ->> 'text', 500, q.title) END;   -- «قرار» نص حتى تُبنى طريقته
        v_on := CASE WHEN q.kind = 'date' THEN (e ->> 'on')::date END;
        IF q.kind IN ('text', 'decision') AND k IS NULL THEN RAISE EXCEPTION 'اكتب «%»', q.title USING HINT = 'invalid'; END IF;
        IF q.kind = 'date' AND (v_on IS NULL OR v_on < '2026-01-01') THEN RAISE EXCEPTION 'اختر تاريخاً صحيحاً في «%»', q.title USING HINT = 'invalid'; END IF;
        IF q.kind = 'date' AND v_on > today THEN RAISE EXCEPTION 'اليوم لم يأتِ بعد في «%»', q.title USING HINT = 'invalid'; END IF;   -- يوم حدث فعلاً، لا موعد
        -- قيمة واحدة لكل مطلوب: الأحدث يحل محل ما قبله ويُمحى ما قبله
        UPDATE wb_card_entries SET state = 'withdrawn', value_text = NULL, value_on = NULL, updated_at = now() WHERE req_id = q.id AND id <> v_id AND state IN ('recorded', 'returned');
        INSERT INTO wb_card_entries (id, req_id, item_id, person_id, channel, state, value_on, value_text)
        VALUES (v_id, q.id, p_item, p_person, p_channel, 'recorded', v_on, k)
        ON CONFLICT (id) DO UPDATE SET state = 'recorded', value_on = EXCLUDED.value_on, value_text = EXCLUDED.value_text, reason = NULL, updated_at = now();
        recs := recs || jsonb_strip_nulls(jsonb_build_object('req', q.id, 'title', q.title, 'kind', q.kind, 'on', v_on));   -- نص المطلوب قد يكون اسم شخص، فيبقى في سطره
      END IF;
    END LOOP;
    FOR k, n IN SELECT key, value::int FROM jsonb_each_text(touched) LOOP
      SELECT * INTO q FROM wb_card_reqs WHERE id = k;
      IF q.kind = 'dates' THEN                   -- يوم إلى ثلاثة أيام مختلفة. واليوم الجديد من أي منهما يحل محل كل ما أعاده المكتب، بعد السطور كلها
        IF n > 0 THEN UPDATE wb_card_entries SET state = 'withdrawn', value_text = NULL, value_on = NULL, updated_at = now() WHERE req_id = k AND state = 'returned'; END IF;
        IF (SELECT count(*) FROM wb_card_entries WHERE req_id = k AND state IN ('proposed', 'returned')) > 3 THEN RAISE EXCEPTION 'اقترح 3 أيام على الأكثر' USING HINT = 'long'; END IF;
        IF EXISTS (SELECT 1 FROM wb_card_entries WHERE req_id = k AND state IN ('proposed', 'returned') GROUP BY value_on HAVING count(*) > 1) THEN RAISE EXCEPTION 'اليوم نفسه مكتوب مرتين. اختر أياماً مختلفة' USING HINT = 'invalid'; END IF;
      ELSIF (SELECT count(*) FROM wb_card_entries WHERE req_id = k AND state IN ('proposed', 'recorded', 'returned', 'confirmed')) > 60 THEN
        RAISE EXCEPTION 'القائمة طويلة جداً: 60 اسماً على الأكثر' USING HINT = 'long';
      END IF;
      IF q.closed_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM wb_card_entries WHERE req_id = k AND state = 'recorded') THEN
        IF q.closed_at = now() THEN RAISE EXCEPTION 'اكتب اسماً واحداً على الأقل قبل «اكتملت القائمة»' USING HINT = 'invalid'; END IF;
        UPDATE wb_card_reqs SET closed_at = NULL WHERE id = k; q.closed_at := NULL;      -- حُذف آخر اسم، فلم تعد مكتملة
      END IF;
      recs := recs || jsonb_strip_nulls(jsonb_build_object('req', q.id, 'title', q.title, 'kind', q.kind, 'n', n, 'closed', CASE WHEN q.kind = 'list' AND q.closed_at IS NOT NULL THEN true END));
    END LOOP;
    recs := recs || (SELECT coalesce(jsonb_agg(jsonb_build_object('req', r.id, 'title', r.title, 'kind', r.kind, 'stages', x.value::int)), '[]') FROM jsonb_each_text(stages) x JOIN wb_card_reqs r ON r.id = x.key);
  END IF;

  INSERT INTO wb_card_updates (item_id, person_id, channel, by_user, nothing, done, next, no_blocker, blocker, blocker_with, recs, gate_id, gate_name, gate_on, gate_since, evidence, gate_state, send_key)
  VALUES (p_item, p_person, p_channel, auth.uid(),
          v_done IS NULL AND v_next IS NULL AND v_block IS NULL AND NOT v_no AND recs = '[]' AND g.id IS NULL,
          v_done, v_next, v_no, v_block, v_with, recs, g.id, left(g.name_ar, 120), CASE WHEN g.id IS NOT NULL THEN v_gate_on END, CASE WHEN g.id IS NOT NULL THEN v_since END, CASE WHEN g.id IS NOT NULL THEN v_ev END,
          CASE WHEN g.id IS NOT NULL THEN 'pending' END, p_key);
  RETURN skipped;
END $$;

-- ─── 6) ما يخرج في الرابط: قائمة ثابتة. لا مبلغ ولا تواصل ولا قرار ولا اجتماع ولا مهمة ولا بطاقة غيره ───
CREATE OR REPLACE FUNCTION public.wb_card_seats(p_council text)
RETURNS TABLE (needed int, filled int, fixed int) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT c.seat_count::int, n.filled, n.fixed FROM wb_councils c, LATERAL (
    SELECT count(*)::int AS filled, (count(*) FILTER (WHERE s.status = 'confirmed'))::int AS fixed FROM wb_council_seats s JOIN wb_individuals i ON i.id = s.individual_id AND i.deleted_at IS NULL
     WHERE s.council_id = c.id AND s.deleted_at IS NULL AND s.status <> 'vacant' AND s.seat_no <= c.seat_count) n
   WHERE c.id = p_council AND c.deleted_at IS NULL;
$$;
/* قائمة أقل من المجلس («الأسماء الثلاثة»): يُعدّ من سُمّي فيها وحدها */
CREATE OR REPLACE FUNCTION public.wb_card_count(r public.wb_card_reqs)
RETURNS TABLE (needed int, filled int, fixed int) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce(r.needed::int, st.needed, 6), coalesce(CASE WHEN r.needed IS NULL THEN st.filled ELSE o.filled END, 0), coalesce(CASE WHEN r.needed IS NULL THEN st.fixed ELSE o.fixed END, 0)
    FROM (SELECT count(DISTINCT s.id)::int AS filled, (count(DISTINCT s.id) FILTER (WHERE s.status = 'confirmed'))::int AS fixed
            FROM wb_card_entries e JOIN wb_council_seats s ON s.id = e.seat_id AND s.deleted_at IS NULL AND s.status <> 'vacant' WHERE e.req_id = r.id AND e.state = 'confirmed') o
    LEFT JOIN LATERAL wb_card_seats(r.council_id) st ON true;
$$;

CREATE OR REPLACE FUNCTION public.wb_card_view(p_person text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', i.id, 'name', coalesce(b.name, i.name), 'type', i.card_type, 'role', cp.role,
    'portfolio', (SELECT p.name_ar FROM wb_portfolios p WHERE p.id = wb_resolve_home(i) ->> 'portfolio'),
    'owner', (SELECT o.name_ar FROM wb_individuals o WHERE o.id = coalesce(b.owner_individual_id, i.responsible_id) AND o.deleted_at IS NULL),
    'gates', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', left(g.name_ar, 120), 'start', g.start_date, 'end', g.end_date,
                'when', CASE WHEN g.import_batch LIKE 'p27-%' THEN left(g.description_ar, 60) END, 'status', g.status, 'done_on', g.done_on, 'reported_on', g.reported_on) ORDER BY g.sort_order, g.start_date, g.id), '[]')
                FROM wb_project_phases g WHERE g.item_id = i.id),
    'reqs', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'title', r.title, 'kind', r.kind, 'gate', r.phase_id,
                'needed', CASE r.kind WHEN 'members' THEN st.needed WHEN 'list' THEN r.needed END, 'closed', CASE WHEN r.kind = 'list' THEN r.closed_at IS NOT NULL END,
                'filled', CASE r.kind WHEN 'members' THEN st.filled WHEN 'list' THEN (SELECT count(*) FROM wb_card_entries l WHERE l.req_id = r.id AND l.state = 'recorded')::int END, 'fixed', CASE WHEN r.kind = 'members' THEN st.fixed END,
                'entries', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', e.id, 'mine', e.person_id IS NOT DISTINCT FROM p_person, 'state', e.state,
                      'name', CASE WHEN r.kind = 'members' AND e.state = 'confirmed' THEN (SELECT x.name_ar FROM wb_individuals x WHERE x.id = s.individual_id) ELSE e.name END,
                      'title', CASE WHEN e.state = 'confirmed' THEN s.title ELSE e.title END, 'stage', e.stage,
                      'seat', CASE WHEN e.state = 'confirmed' THEN s.status END, 'on', e.value_on, 'text', e.value_text, 'reason', e.reason)) ORDER BY CASE WHEN r.kind = 'dates' THEN e.value_on END, e.created_at, e.id), '[]')
                    FROM wb_card_entries e LEFT JOIN wb_council_seats s ON s.id = e.seat_id AND s.deleted_at IS NULL AND s.status <> 'vacant'
                         AND (s.individual_id = e.individual_id OR EXISTS (SELECT 1 FROM wb_individuals o WHERE o.id = e.individual_id AND o.deleted_at IS NOT NULL))   -- دُمج مورده في غيره
                   WHERE e.req_id = r.id AND e.state <> 'withdrawn' AND (r.kind <> 'members' OR e.state <> 'confirmed' OR s.id IS NOT NULL)
                     AND NOT EXISTS (SELECT 1 FROM wb_card_entries d WHERE d.req_id = e.req_id AND e.state = 'confirmed' AND d.state = 'confirmed' AND d.seat_id = e.seat_id AND (d.created_at, d.id) < (e.created_at, e.id)))) ORDER BY r.sort_order, r.created_at, r.id), '[]')
               FROM wb_card_reqs r CROSS JOIN LATERAL wb_card_count(r) st WHERE r.item_id = i.id AND r.deleted_at IS NULL),
    'carries', (SELECT coalesce(jsonb_agg(jsonb_build_object('name', c.name, 'type', c.card_type) ORDER BY c.sort_order, c.id), '[]') FROM wb_items c
               WHERE i.card_type = 'brand' AND c.brand_id = i.brand_id AND c.id <> i.id AND c.card_type IS NOT NULL AND c.is_active AND c.deleted_at IS NULL AND c.archived_at IS NULL),
    'mine_at', (SELECT max(m.at) FROM wb_card_updates m WHERE m.item_id = i.id AND m.person_id = p_person),
    'updates', (SELECT coalesce(jsonb_agg(z.j ORDER BY z.at DESC), '[]') FROM (
               SELECT u.at, jsonb_strip_nulls(jsonb_build_object('at', u.at, 'mine', u.person_id IS NOT DISTINCT FROM p_person AND u.channel = 'link', 'by', w.name_ar, 'channel', u.channel,
                 'nothing', u.nothing, 'done', u.done, 'next', u.next, 'no_blocker', u.no_blocker, 'blocker', u.blocker, 'with', u.blocker_with, 'recs', u.recs,
                 'gate', u.gate_name, 'gate_on', u.gate_on, 'evidence', u.evidence, 'gate_state', CASE WHEN u.gate_state = 'pending' AND u.gate_id IS NULL THEN 'gone' ELSE u.gate_state END, 'gate_reason', u.gate_reason, 'reply', u.reply, 'reply_at', u.reply_at)) AS j
                 FROM wb_card_updates u LEFT JOIN wb_individuals w ON w.id = u.person_id WHERE u.item_id = i.id AND NOT u.nothing ORDER BY u.at DESC LIMIT 6) z)
    ) ORDER BY i.sort_order, i.id), '[]')
  FROM wb_card_people cp JOIN wb_items i ON i.id = cp.item_id LEFT JOIN wb_brands b ON b.id = i.brand_id AND i.card_type = 'brand'
  WHERE cp.individual_id = p_person AND cp.deleted_at IS NULL AND i.card_type IS NOT NULL AND i.is_active AND i.deleted_at IS NULL AND i.archived_at IS NULL;
$$;

-- ─── 7) دالتا الرابط: للخادم وحده ───
CREATE OR REPLACE FUNCTION public.wb_card_hit(p_token text, INOUT l public.wb_card_links DEFAULT NULL, OUT err jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  SELECT x.* INTO l FROM wb_card_links x JOIN wb_individuals i ON i.id = x.person_id AND i.deleted_at IS NULL
   WHERE x.token = p_token AND x.stopped_at IS NULL AND x.expires_at > now() FOR UPDATE OF x;
  IF l.id IS NULL THEN   -- جواب واحد: غير معروف أو موقوف أو منتهٍ
    err := jsonb_build_object('ok', false, 'code', 'link', 'error', 'هذا الرابط لم يعد يعمل. اطلب رابطاً جديداً من المكتب.'); RETURN; END IF;
  UPDATE wb_card_links SET min_n = CASE WHEN min_at > now() - interval '1 minute' THEN min_n + 1 ELSE 1 END, min_at = CASE WHEN min_at > now() - interval '1 minute' THEN min_at ELSE now() END,
         day_n = CASE WHEN day_at > now() - interval '1 day' THEN day_n + 1 ELSE 1 END, day_at = CASE WHEN day_at > now() - interval '1 day' THEN day_at ELSE now() END
   WHERE id = l.id RETURNING * INTO l;
  IF l.min_n > 20 THEN err := jsonb_build_object('ok', false, 'code', 'rate', 'error', 'محاولات كثيرة. انتظر دقيقة ثم أعد.');
  ELSIF l.day_n > 300 THEN err := jsonb_build_object('ok', false, 'code', 'rate', 'error', 'وصل الرابط حد اليوم. أعد غداً أو كلّم المكتب.'); END IF;
END $$;

CREATE OR REPLACE FUNCTION public.wb_card_page(l public.wb_card_links)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT jsonb_build_object('ok', true, 'person', (SELECT name_ar FROM wb_individuals WHERE id = l.person_id), 'today', (now() AT TIME ZONE 'Asia/Riyadh')::date,
    'until', ((l.expires_at - interval '1 second') AT TIME ZONE 'Asia/Riyadh')::date, 'cards', wb_card_view(l.person_id));
$$;

CREATE OR REPLACE FUNCTION public.wb_card_open(p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE h record; k wb_card_links;
BEGIN
  SELECT * INTO h FROM wb_card_hit(p_token); IF h.err IS NOT NULL THEN RETURN h.err; END IF;
  k := h.l;
  UPDATE wb_card_links SET last_opened_at = now() WHERE id = k.id;
  RETURN wb_card_page(k);
END $$;

CREATE OR REPLACE FUNCTION public.wb_card_send(p_token text, p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE h record; k wb_card_links; v_key uuid; c jsonb; skipped jsonb := '[]'; again boolean := false; v_msg text; v_hint text; mine text[];
BEGIN
  SELECT * INTO h FROM wb_card_hit(p_token); IF h.err IS NOT NULL THEN RETURN h.err; END IF;
  k := h.l;   -- صف الرابط مقفل: إرسالان معاً يتتابعان
  IF p -> 'wrong' = 'true' THEN UPDATE wb_card_links SET wrong_at = now() WHERE id = k.id; RETURN jsonb_build_object('ok', true); END IF;
  BEGIN
    v_key := (p ->> 'key')::uuid;
    IF v_key IS NULL OR jsonb_typeof(p -> 'cards') IS DISTINCT FROM 'array' OR jsonb_array_length(p -> 'cards') > 30 THEN RAISE EXCEPTION 'الطلب ناقص' USING HINT = 'invalid'; END IF;
    again := EXISTS (SELECT 1 FROM wb_card_updates WHERE send_key = v_key AND person_id = k.person_id AND channel = 'link');
    IF NOT again THEN
      SELECT coalesce(array_agg(x ->> 'id'), '{}') INTO mine FROM jsonb_array_elements(wb_card_view(k.person_id)) x;
      FOR c IN SELECT x FROM jsonb_array_elements(p -> 'cards') x LOOP
        IF NOT coalesce((c ->> 'id') = ANY (mine), false) THEN RAISE EXCEPTION 'تغيّرت بطاقاتك. حدّث الصفحة ثم أرسل' USING HINT = 'stale'; END IF;
        skipped := skipped || wb_card_write(c ->> 'id', k.person_id, 'link', c, v_key);
      END LOOP;
      UPDATE wb_card_links SET last_sent_at = now() WHERE id = k.id;
    END IF;
  EXCEPTION
    WHEN raise_exception THEN GET STACKED DIAGNOSTICS v_msg = MESSAGE_TEXT, v_hint = PG_EXCEPTION_HINT;
      RETURN jsonb_build_object('ok', false, 'code', coalesce(nullif(v_hint, ''), 'invalid'), 'error', v_msg);
    WHEN data_exception OR integrity_constraint_violation THEN
      RETURN jsonb_build_object('ok', false, 'code', 'invalid', 'error', 'في الإرسال قيمة غير صحيحة. راجع ما كتبت ثم أعد.');
  END;
  RETURN wb_card_page(k) || jsonb_build_object('again', again, 'skipped', skipped, 'sent_at', now());
END $$;

-- ─── 8) المكتب والمالك ───
/* حالة الروابط بلا الرمز، لمن يكتب في بطاقة من بطاقات الشخص */
CREATE OR REPLACE FUNCTION public.wb_card_links_state()
RETURNS TABLE (person_id text, state text, until date, last_opened_at timestamptz, last_sent_at timestamptz, wrong_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT DISTINCT ON (l.person_id) l.person_id, CASE WHEN l.stopped_at IS NOT NULL THEN 'stopped' WHEN l.expires_at <= now() THEN 'expired' ELSE 'live' END,
         ((l.expires_at - interval '1 second') AT TIME ZONE 'Asia/Riyadh')::date, l.last_opened_at, l.last_sent_at, l.wrong_at
    FROM wb_card_links l
   WHERE coalesce(wb_current_role() = 'owner', false) OR EXISTS (SELECT 1 FROM wb_card_people p WHERE p.individual_id = l.person_id AND p.deleted_at IS NULL AND wb_card_can(p.item_id, true))
   ORDER BY l.person_id, (l.stopped_at IS NULL) DESC, l.created_at DESC;
$$;

/* قبل دمج فرد أو حذفه: هل يحدّث بطاقة حية؟ وهل له رابط يعمل؟ جوابان بلا أسماء، ولو كانت البطاقة أو الرابط خارج ما يراه السائل.
   لمن يكتب وحده. الشرط نفسه في cardItems (js/cards-model.js) */
CREATE OR REPLACE FUNCTION public.wb_card_ties(p_person text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT coalesce(wb_can_write(), false) THEN RAISE EXCEPTION 'لا تملك صلاحية الكتابة' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'cards', EXISTS (SELECT 1 FROM wb_card_people p JOIN wb_items i ON i.id = p.item_id WHERE p.individual_id = p_person AND p.deleted_at IS NULL
                       AND i.card_type IS NOT NULL AND i.is_active AND i.deleted_at IS NULL AND i.archived_at IS NULL),
    'link', EXISTS (SELECT 1 FROM wb_card_links l WHERE l.person_id = p_person AND l.stopped_at IS NULL AND l.expires_at > now()));
END $$;

/* المالك: copy (الرمز الحي) · new (رمز جديد، والقديم يقف) · stop */
CREATE OR REPLACE FUNCTION public.wb_card_link(p_action text, p_person text, p_until date DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE k wb_card_links; today date := (now() AT TIME ZONE 'Asia/Riyadh')::date;
BEGIN
  IF wb_current_role() IS DISTINCT FROM 'owner' THEN RAISE EXCEPTION 'الروابط للمالك وحده' USING ERRCODE = '42501'; END IF;
  PERFORM 1 FROM wb_individuals WHERE id = p_person AND deleted_at IS NULL FOR NO KEY UPDATE;   -- يتتابع المالكان؛ ولا يتعارض مع قفل المفتاح في إرسال جارٍ من الرابط نفسه (كان تشابكاً يُسقط الإيقاف)
  IF NOT FOUND THEN RAISE EXCEPTION 'الشخص غير موجود'; END IF;
  IF p_action = 'new' THEN
    IF p_until IS NULL OR p_until < today OR p_until > today + 200 THEN RAISE EXCEPTION 'اختر يوم انتهاء خلال 200 يوم'; END IF;
    UPDATE wb_card_links SET stopped_at = now() WHERE person_id = p_person AND stopped_at IS NULL;
    INSERT INTO wb_card_links (person_id, token, expires_at)
    VALUES (p_person, replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), (p_until + 1)::timestamp AT TIME ZONE 'Asia/Riyadh') RETURNING * INTO k;
  ELSIF p_action = 'stop' THEN
    UPDATE wb_card_links SET stopped_at = now() WHERE person_id = p_person AND stopped_at IS NULL; RETURN jsonb_build_object('state', 'stopped');
  ELSIF p_action = 'copy' THEN
    SELECT * INTO k FROM wb_card_links WHERE person_id = p_person AND stopped_at IS NULL AND expires_at > now();
    IF k.id IS NULL THEN RETURN jsonb_build_object('state', 'none'); END IF;
  ELSE RAISE EXCEPTION 'فعل غير معروف'; END IF;
  RETURN jsonb_build_object('state', 'live', 'id', k.id, 'token', k.token, 'until', ((k.expires_at - interval '1 second') AT TIME ZONE 'Asia/Riyadh')::date);
END $$;

CREATE OR REPLACE FUNCTION public.wb_card_gate(p_item text)
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT wb_card_can(p_item, true) THEN RAISE EXCEPTION 'لا تملك صلاحية الكتابة في هذه البطاقة' USING ERRCODE = '42501'; END IF;
END $$;

/* «حدّث نيابة عنه»: القلب نفسه بقناة المكتب */
CREATE OR REPLACE FUNCTION public.wb_card_office_send(p_item text, p_person text, p_key uuid, p_card jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM wb_card_gate(p_item);
  IF NOT EXISTS (SELECT 1 FROM wb_items WHERE id = p_item AND card_type IS NOT NULL AND is_active AND deleted_at IS NULL AND archived_at IS NULL) THEN RAISE EXCEPTION 'البطاقة غير موجودة'; END IF;
  IF p_person IS NOT NULL AND NOT EXISTS (SELECT 1 FROM wb_card_people WHERE item_id = p_item AND individual_id = p_person AND deleted_at IS NULL) THEN RAISE EXCEPTION 'الشخص ليس على هذه البطاقة'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('wb_card:' || p_key::text));
  IF EXISTS (SELECT 1 FROM wb_card_updates WHERE send_key = p_key AND item_id = p_item) THEN RETURN jsonb_build_object('again', true, 'skipped', '[]'::jsonb); END IF;
  RETURN jsonb_build_object('again', false, 'skipped', wb_card_write(p_item, p_person, 'office', p_card, p_key));
END $$;

/* البوابة: confirm · return (بسبب)؛ والرد: reply. يعيد ما يلزم «تراجع» */
CREATE OR REPLACE FUNCTION public.wb_card_review(p_update text, p_action text, p_text text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE u wb_card_updates; g wb_project_phases;
BEGIN
  SELECT * INTO u FROM wb_card_updates WHERE id = p_update;
  IF u.id IS NULL THEN RAISE EXCEPTION 'التحديث غير موجود'; END IF;
  PERFORM wb_card_gate(u.item_id);
  IF p_action = 'reply' THEN
    UPDATE wb_card_updates SET reply = wb_card_text(p_text, 300, 'الرد'), reply_by = auth.uid(), reply_at = now() WHERE id = u.id;
    RETURN jsonb_build_object('kind', 'reply', 'update', u.id, 'reply', u.reply);
  END IF;
  SELECT * INTO g FROM wb_project_phases WHERE id = u.gate_id FOR UPDATE;      -- المرحلة أولاً كما في الكتابة
  SELECT * INTO u FROM wb_card_updates WHERE id = p_update FOR UPDATE;
  IF u.gate_state IS DISTINCT FROM 'pending' OR g.id IS NULL THEN RAISE EXCEPTION 'لم يعد هذا البلاغ بانتظار التأكيد. حدّث الصفحة'; END IF;
  IF g.status = 'completed' THEN RAISE EXCEPTION 'هذه البوابة مغلقة. حدّث الصفحة'; END IF;
  IF p_action = 'confirm' THEN
    UPDATE wb_project_phases SET status = 'completed', progress = 100, done_on = u.gate_on, updated_at = now() WHERE id = g.id;   -- والزناد يختم البلاغ
    RETURN jsonb_build_object('kind', 'gate', 'update', u.id, 'status', g.status, 'progress', g.progress);
  ELSIF p_action = 'return' THEN
    IF wb_card_text(p_text, 300, 'السبب') IS NULL THEN RAISE EXCEPTION 'اكتب سبب الإعادة'; END IF;
    UPDATE wb_project_phases SET reported_on = NULL, updated_at = now() WHERE id = g.id;
    UPDATE wb_card_updates SET gate_state = 'returned', gate_reason = wb_card_text(p_text, 300, 'السبب'), review_by = auth.uid(), review_at = now() WHERE id = u.id;
    RETURN jsonb_build_object('kind', 'gate_return', 'update', u.id);
  END IF;
  RAISE EXCEPTION 'فعل غير معروف';
END $$;

/* أعِد ما سُجّل (عضو أو تاريخ أو نص) بسبب. p_seen: الاسم أو القيمة كما رآها المكتب؛ إن تغيّرت بعدها وقف الفعل */
CREATE OR REPLACE FUNCTION public.wb_card_return(p_entry text, p_reason text, p_seen text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE e wb_card_entries; r text := wb_card_text(p_reason, 300, 'السبب');
BEGIN
  SELECT * INTO e FROM wb_card_entries WHERE id = p_entry FOR UPDATE;
  IF e.id IS NULL THEN RAISE EXCEPTION 'السطر غير موجود'; END IF;
  PERFORM wb_card_gate(e.item_id);
  IF r IS NULL THEN RAISE EXCEPTION 'اكتب سبب الإعادة'; END IF;
  IF EXISTS (SELECT 1 FROM wb_card_reqs WHERE id = e.req_id AND kind = 'dates') THEN RAISE EXCEPTION 'الأيام المقترحة تُعاد كلها معاً'; END IF;
  IF e.state NOT IN ('proposed', 'recorded') OR coalesce(p_seen, '') <> coalesce(e.name, e.value_text, e.value_on::text, '') THEN RAISE EXCEPTION 'تغيّر هذا السطر. حدّث الصفحة'; END IF;
  UPDATE wb_card_entries SET state = 'returned', reason = r, decided_by = auth.uid(), decided_at = now() WHERE id = e.id;
  RETURN jsonb_build_object('kind', 'entry_return', 'entry', e.id, 'state', e.state);
END $$;

/* تأكيد الأعضاء. p_rows: [{ entry, name, title, person? | new?, seat? }]
   name وtitle: كما ظهرا على شاشة المكتب؛ إن عدّلهما صاحب البطاقة بعدها فالجواب gone · person: مورد اختاره المكتب · new: «شخص جديد» صراحة · seat: رقم مقعد شاغر
   المقعد «مقترح» أو «مدعو» دائماً؛ التثبيت بزره القائم وحده
   النتيجة لكل سطر: ok مع undo، أو code: gone · same_name · full · choose_seat · taken. لا يُستبدل شاغل مقعد أبداً */
CREATE OR REPLACE FUNCTION public.wb_card_members(p_req text, p_rows jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  q wb_card_reqs; c wb_councils; e wb_card_entries; s wb_council_seats; r jsonb; res jsonb := '[]'; undo jsonb := '[]';
  who text; made text; no int; free jsonb; st text; dup int;
BEGIN
  SELECT * INTO q FROM wb_card_reqs WHERE id = p_req AND kind = 'members' AND deleted_at IS NULL;
  IF q.id IS NULL THEN RAISE EXCEPTION 'قائمة الأعضاء غير موجودة'; END IF;
  PERFORM wb_card_gate(q.item_id);
  SELECT * INTO c FROM wb_councils WHERE id = q.council_id AND deleted_at IS NULL AND status IS DISTINCT FROM 'archived' FOR UPDATE;   -- يتتابع المؤكدون
  IF c.id IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'no_council', 'error', 'اختر المجلس أولاً، ثم أكّد الأعضاء.'); END IF;
  IF NOT coalesce(wb_council_can_write(c.id), false) THEN RAISE EXCEPTION 'لا تملك صلاحية الكتابة في هذا المجلس' USING ERRCODE = '42501'; END IF;
  IF jsonb_array_length(p_rows) > 40 THEN RAISE EXCEPTION 'أكّد 40 اسماً على الأكثر في المرة'; END IF;

  FOR r IN SELECT x FROM jsonb_array_elements(p_rows) x LOOP
    SELECT * INTO e FROM wb_card_entries WHERE id = r ->> 'entry' AND req_id = q.id FOR UPDATE;
    IF e.id IS NULL OR e.state <> 'proposed' OR r ->> 'name' IS DISTINCT FROM e.name OR nullif(r ->> 'title', '') IS DISTINCT FROM e.title THEN res := res || jsonb_build_object('entry', r ->> 'entry', 'ok', false, 'code', 'gone'); CONTINUE; END IF;
    who := nullif(r ->> 'person', ''); made := NULL; no := NULL; s := NULL;
    IF who IS NOT NULL AND NOT EXISTS (SELECT 1 FROM wb_individuals WHERE id = who AND deleted_at IS NULL) THEN res := res || jsonb_build_object('entry', e.id, 'ok', false, 'code', 'gone'); CONTINUE; END IF;
    IF who IS NULL AND NOT coalesce((r ->> 'new')::boolean, false) THEN   -- الاسم نفسه موجود: يُسأل ولا يُربط
      SELECT count(*) INTO dup FROM wb_individuals i WHERE i.deleted_at IS NULL AND wb_audit_norm(i.name_ar) = wb_audit_norm(e.name);
      IF dup > 0 THEN res := res || jsonb_build_object('entry', e.id, 'ok', false, 'code', 'same_name'); CONTINUE; END IF;
    END IF;
    IF who IS NOT NULL THEN SELECT * INTO s FROM wb_council_seats WHERE council_id = c.id AND individual_id = who AND deleted_at IS NULL AND status <> 'vacant'; END IF;
    IF s.id IS NOT NULL THEN   -- له مقعد هنا من قبل: يُربط السطر به ولا يتغير المقعد
      UPDATE wb_card_entries SET state = 'confirmed', name = NULL, title = NULL, individual_id = who, seat_id = s.id, reason = NULL, decided_by = auth.uid(), decided_at = now() WHERE id = e.id;
      res := res || jsonb_build_object('entry', e.id, 'ok', true, 'seat', s.seat_no, 'already', true);
      undo := undo || jsonb_build_object('entry', e.id, 'name', e.name, 'title', e.title, 'already', true);
      CONTINUE;
    END IF;
    SELECT coalesce(jsonb_agg(jsonb_build_object('no', n, 'title', v.title) ORDER BY (btrim(v.title) = e.title) DESC NULLS LAST, (nullif(btrim(v.title), '') IS NULL) DESC, n), '[]') INTO free
      FROM generate_series(1, c.seat_count) n
      LEFT JOIN wb_council_seats v ON v.council_id = c.id AND v.seat_no = n AND v.deleted_at IS NULL
      LEFT JOIN wb_individuals vi ON vi.id = v.individual_id AND vi.deleted_at IS NULL
     WHERE v.id IS NULL OR v.status = 'vacant' OR vi.id IS NULL;
    IF free = '[]' THEN res := res || jsonb_build_object('entry', e.id, 'ok', false, 'code', 'full', 'seats', c.seat_count); CONTINUE; END IF;
    IF r ->> 'seat' IS NOT NULL THEN
      no := (r ->> 'seat')::int;
      IF NOT free @> jsonb_build_array(jsonb_build_object('no', no)) THEN res := res || jsonb_build_object('entry', e.id, 'ok', false, 'code', 'taken', 'free', free); CONTINUE; END IF;
    ELSIF nullif(btrim(free -> 0 ->> 'title'), '') IS NOT NULL AND btrim(free -> 0 ->> 'title') IS DISTINCT FROM e.title THEN   -- لم يبقَ إلا مقاعد بصفة: لا تُعطى بلا اختيار
      res := res || jsonb_build_object('entry', e.id, 'ok', false, 'code', 'choose_seat', 'free', free); CONTINUE;
    ELSE no := (free -> 0 ->> 'no')::int; END IF;

    -- المقعد يُقفل ويُعاد فحصه قبل إنشاء أحد: صفحة المجلس تكتب المقاعد مباشرة
    INSERT INTO wb_council_seats (council_id, seat_no, status) VALUES (c.id, no, 'vacant') ON CONFLICT DO NOTHING;
    SELECT * INTO s FROM wb_council_seats WHERE council_id = c.id AND seat_no = no AND deleted_at IS NULL FOR UPDATE;
    IF s.id IS NULL OR (s.status <> 'vacant' AND EXISTS (SELECT 1 FROM wb_individuals WHERE id = s.individual_id AND deleted_at IS NULL)) THEN
      res := res || jsonb_build_object('entry', e.id, 'ok', false, 'code', 'taken'); CONTINUE; END IF;
    IF who IS NULL THEN
      made := 'ind_' || replace(gen_random_uuid()::text, '-', ''); who := made;
      IF c.org_id IS NOT NULL THEN PERFORM wb_add_person_in(c.org_id, who, e.name);
      ELSE INSERT INTO wb_individuals (id, name_ar, affiliation, affiliation_at) VALUES (who, e.name, 'external', now()); END IF;
    END IF;
    st := CASE WHEN e.stage IN ('approached', 'agreed') THEN 'invited' ELSE 'proposed' END;
    undo := undo || jsonb_build_object('entry', e.id, 'name', e.name, 'title', e.title, 'made', made, 'seat_title', s.title, 'status', st);
    UPDATE wb_council_seats SET individual_id = who, status = st, title = coalesce(nullif(btrim(title), ''), e.title), status_at = now(), updated_at = now() WHERE id = s.id RETURNING * INTO s;
    UPDATE wb_card_entries SET state = 'confirmed', name = NULL, title = NULL, individual_id = who, seat_id = s.id, reason = NULL, decided_by = auth.uid(), decided_at = now() WHERE id = e.id;
    res := res || jsonb_build_object('entry', e.id, 'ok', true, 'seat', no, 'status', st, 'person', who, 'made', made IS NOT NULL);
  END LOOP;
  RETURN jsonb_build_object('ok', true, 'rows', res, 'undo', jsonb_build_object('kind', 'members', 'rows', undo));
END $$;

/* الأيام المقترحة: المكتب يختار يوماً واحداً (p_pick) أو يعيدها كلها بسبب (p_reason).
   p_seen: [{ id, on, text }] كل الخيارات كما ظهرت على شاشة المكتب؛ إن تغيّر أحدها بعدها فالجواب gone، وإن اختار زميل قبله فالجواب chosen.
   اليوم داخل أشهر البوابة يُثبَّت عليها: end_date هو اليوم، والبداية كما هي (فالتأخر من اليوم التالي، والتثبيت داخل الشهر ليس تحركاً). وخارجها لا يتحرك شيء في الخطة.
   why: fixed · outside · no_gate · no_dates · done */
CREATE OR REPLACE FUNCTION public.wb_card_dates(p_req text, p_seen jsonb, p_pick text DEFAULT NULL, p_reason text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE q wb_card_reqs; g wb_project_phases; d date; why text; back jsonb; r text := wb_card_text(p_reason, 300, 'السبب');
BEGIN
  SELECT * INTO q FROM wb_card_reqs WHERE id = p_req AND kind = 'dates' AND deleted_at IS NULL;
  IF q.id IS NULL THEN RAISE EXCEPTION 'المطلوب غير موجود'; END IF;
  PERFORM wb_card_gate(q.item_id);
  SELECT * INTO g FROM wb_project_phases WHERE id = q.phase_id AND item_id = q.item_id FOR UPDATE;       -- البوابة أولاً كما في الكتابة، ثم المطلوب
  PERFORM 1 FROM wb_card_reqs WHERE id = q.id FOR UPDATE;                                               -- مكتبان معاً يتتابعان، والإرسال من الرابط ينتظر
  IF EXISTS (SELECT 1 FROM wb_card_entries WHERE req_id = q.id AND state = 'confirmed') THEN RETURN jsonb_build_object('ok', false, 'code', 'chosen', 'error', 'اختير يوم من قبل. حدّث الصفحة'); END IF;
  IF jsonb_typeof(p_seen) IS DISTINCT FROM 'array' OR p_seen = '[]'
     OR (SELECT jsonb_object_agg(e.id, jsonb_build_array(e.value_on::text, coalesce(e.value_text, ''))) FROM wb_card_entries e WHERE e.req_id = q.id AND e.state = 'proposed')
        IS DISTINCT FROM (SELECT jsonb_object_agg(coalesce(x ->> 'id', ''), jsonb_build_array(x ->> 'on', coalesce(x ->> 'text', ''))) FROM jsonb_array_elements(p_seen) x) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'gone', 'error', 'تغيّرت الأيام المقترحة. راجعها ثم اختر'); END IF;
  IF p_pick IS NULL THEN
    IF r IS NULL THEN RAISE EXCEPTION 'اكتب سبب الإعادة'; END IF;
    UPDATE wb_card_entries SET state = 'returned', reason = r, decided_by = auth.uid(), decided_at = now() WHERE req_id = q.id AND state = 'proposed';
    RETURN jsonb_build_object('ok', true, 'undo', jsonb_build_object('kind', 'dates_return', 'req', q.id));
  END IF;
  SELECT value_on INTO d FROM wb_card_entries WHERE id = p_pick AND req_id = q.id AND state = 'proposed';
  IF d IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'gone', 'error', 'تغيّرت الأيام المقترحة. راجعها ثم اختر'); END IF;
  IF d < (now() AT TIME ZONE 'Asia/Riyadh')::date THEN RETURN jsonb_build_object('ok', false, 'code', 'past', 'error', 'مضى هذا اليوم. اختر غيره أو أعد الأيام بسبب'); END IF;
  why := CASE WHEN g.id IS NULL THEN 'no_gate' WHEN g.status = 'completed' THEN 'done' WHEN g.end_date IS NULL THEN 'no_dates'
              WHEN d >= date_trunc('month', coalesce(g.start_date, g.end_date))::date AND d < (date_trunc('month', g.end_date) + interval '1 month')::date THEN 'fixed' ELSE 'outside' END;
  back := jsonb_build_object('kind', 'dates', 'req', q.id, 'entry', p_pick);
  IF why = 'fixed' THEN
    back := back || jsonb_build_object('gate', g.id, 'start', g.start_date, 'end', g.end_date);
    UPDATE wb_project_phases SET start_date = CASE WHEN is_milestone THEN d ELSE least(start_date, d) END, end_date = d, updated_at = now() WHERE id = g.id;
  END IF;
  UPDATE wb_card_entries SET state = CASE WHEN id = p_pick THEN 'confirmed' ELSE 'unchosen' END, decided_by = auth.uid(), decided_at = now() WHERE req_id = q.id AND state = 'proposed';
  RETURN jsonb_build_object('ok', true, 'on', d, 'why', why, 'gate', g.id, 'undo', back);
END $$;

/* هل استُعمل الفرد في أي جدول يشير إليه؟ من فهرس العلاقات نفسه، فيدخل كل جدول لاحق. المقعد والانتماء إلى كيان المجلس لا يُحسبان،
   ولا بطاقة رُفع منها، ولا رابط أُوقف */
CREATE OR REPLACE FUNCTION public.wb_card_person_used(p_id text, p_org text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE k record; hit boolean;
BEGIN
  IF EXISTS (SELECT 1 FROM wb_council_seats WHERE individual_id = p_id AND deleted_at IS NULL) OR EXISTS (SELECT 1 FROM wb_items WHERE p_id = ANY (team_ids))
     OR EXISTS (SELECT 1 FROM wb_formation_members WHERE individual_id = p_id)
     OR EXISTS (SELECT 1 FROM wb_card_people WHERE individual_id = p_id AND deleted_at IS NULL) OR EXISTS (SELECT 1 FROM wb_card_links WHERE person_id = p_id AND stopped_at IS NULL)
     OR EXISTS (SELECT 1 FROM wb_resource_orgs WHERE individual_id = p_id AND deleted_at IS NULL AND org_id IS DISTINCT FROM p_org) THEN RETURN true; END IF;
  FOR k IN SELECT c.conrelid::regclass AS t, a.attname AS col FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
            WHERE c.contype = 'f' AND c.confrelid = 'public.wb_individuals'::regclass AND c.conrelid NOT IN ('public.wb_council_seats'::regclass, 'public.wb_resource_orgs'::regclass, 'public.wb_card_people'::regclass, 'public.wb_card_links'::regclass) LOOP
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM %s WHERE %I = $1)', k.t, k.col) INTO hit USING p_id;
    IF hit THEN RETURN true; END IF;
  END LOOP;
  RETURN false;
END $$;

/* بعد استعادة نسخة احتياطية: علامة البوابة من بلاغها المنتظر وحده. للمالك */
CREATE OR REPLACE FUNCTION public.wb_card_heal()
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE n int;
BEGIN
  IF wb_current_role() IS DISTINCT FROM 'owner' THEN RAISE EXCEPTION 'للمالك وحده' USING ERRCODE = '42501'; END IF;
  UPDATE wb_card_updates u SET gate_state = 'confirmed' FROM wb_project_phases g WHERE g.id = u.gate_id AND u.gate_state = 'pending' AND g.status = 'completed';
  UPDATE wb_project_phases g SET reported_on = x.since FROM (SELECT p.id, u.gate_since AS since FROM wb_project_phases p LEFT JOIN wb_card_updates u ON u.gate_id = p.id AND u.gate_state = 'pending') x
   WHERE x.id = g.id AND g.reported_on IS DISTINCT FROM x.since;
  GET DIAGNOSTICS n = ROW_COUNT; RETURN n;
END $$;

/* «تراجع» لصاحب الفعل خلال ساعة. ما تغيّر بعده يُوقف التراجع كله */
CREATE OR REPLACE FUNCTION public.wb_card_undo(p jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE u wb_card_updates; e wb_card_entries; s wb_council_seats; q wb_card_reqs; g wb_project_phases; r jsonb; who text; g_st text; v_at timestamptz;
BEGIN
  IF p ->> 'kind' IN ('gate', 'gate_return', 'reply') THEN
    SELECT * INTO u FROM wb_card_updates WHERE id = p ->> 'update';
    IF u.id IS NULL THEN RAISE EXCEPTION 'التحديث غير موجود'; END IF;
    PERFORM wb_card_gate(u.item_id);
    IF p ->> 'kind' = 'reply' THEN
      IF u.reply_by IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'كتب غيرك رداً بعدك'; END IF;
      UPDATE wb_card_updates SET reply = wb_card_text(p ->> 'reply', 300, 'الرد'), reply_at = CASE WHEN p ->> 'reply' IS NULL THEN NULL ELSE now() END WHERE id = u.id; RETURN;
    END IF;
    SELECT status INTO g_st FROM wb_project_phases WHERE id = u.gate_id FOR UPDATE;
    SELECT * INTO u FROM wb_card_updates WHERE id = u.id FOR UPDATE;
    IF u.review_by IS DISTINCT FROM auth.uid() OR u.review_at < now() - interval '1 hour' OR u.gate_id IS NULL
       OR u.gate_state IS DISTINCT FROM (CASE p ->> 'kind' WHEN 'gate' THEN 'confirmed' ELSE 'returned' END)
       OR (p ->> 'kind' = 'gate_return' AND g_st = 'completed')
       OR EXISTS (SELECT 1 FROM wb_card_updates x WHERE x.gate_id = u.gate_id AND x.gate_state = 'pending') THEN RAISE EXCEPTION 'تغيّرت البوابة بعد فعلك، فلا يمكن التراجع من هنا'; END IF;
    IF p ->> 'kind' = 'gate' THEN
      IF p ->> 'status' NOT IN ('not_started', 'in_progress', 'blocked') THEN RAISE EXCEPTION 'حالة غير صالحة'; END IF;
      UPDATE wb_project_phases SET status = p ->> 'status', progress = coalesce((p ->> 'progress')::int, 0), updated_at = now() WHERE id = u.gate_id AND status = 'completed';
      IF NOT FOUND THEN RAISE EXCEPTION 'تغيّرت البوابة بعد فعلك، فلا يمكن التراجع من هنا'; END IF;
    END IF;
    UPDATE wb_project_phases SET reported_on = u.gate_since, updated_at = now() WHERE id = u.gate_id;
    UPDATE wb_card_updates SET gate_state = 'pending', gate_reason = NULL, review_by = NULL, review_at = NULL WHERE id = u.id;
  ELSIF p ->> 'kind' = 'entry_return' THEN
    SELECT * INTO e FROM wb_card_entries WHERE id = p ->> 'entry' FOR UPDATE;
    IF e.id IS NULL OR e.state <> 'returned' OR e.decided_by IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'تغيّر السطر بعد فعلك'; END IF;
    PERFORM wb_card_gate(e.item_id);
    UPDATE wb_card_entries SET state = CASE WHEN EXISTS (SELECT 1 FROM wb_card_reqs WHERE id = e.req_id AND kind = 'members') THEN 'proposed' ELSE 'recorded' END, reason = NULL, decided_by = NULL, decided_at = NULL WHERE id = e.id;
  ELSIF p ->> 'kind' IN ('dates', 'dates_return') THEN
    SELECT * INTO q FROM wb_card_reqs WHERE id = p ->> 'req' AND kind = 'dates' AND deleted_at IS NULL;
    IF q.id IS NULL THEN RAISE EXCEPTION 'المطلوب غير موجود'; END IF;
    PERFORM wb_card_gate(q.item_id);
    IF p ->> 'gate' IS NOT NULL THEN SELECT * INTO g FROM wb_project_phases WHERE id = p ->> 'gate' AND item_id = q.item_id FOR UPDATE; END IF;
    PERFORM 1 FROM wb_card_reqs WHERE id = q.id FOR UPDATE;
    IF p ->> 'kind' = 'dates_return' THEN
      SELECT max(decided_at) INTO v_at FROM wb_card_entries WHERE req_id = q.id AND state = 'returned' AND decided_by = auth.uid() AND decided_at > now() - interval '1 hour';
      IF v_at IS NULL OR EXISTS (SELECT 1 FROM wb_card_entries WHERE req_id = q.id AND state IN ('proposed', 'confirmed')) THEN RAISE EXCEPTION 'تغيّرت الأيام المقترحة بعد فعلك'; END IF;
      UPDATE wb_card_entries SET state = 'proposed', reason = NULL, decided_by = NULL, decided_at = NULL WHERE req_id = q.id AND state = 'returned' AND decided_at = v_at; RETURN;
    END IF;
    SELECT * INTO e FROM wb_card_entries WHERE id = p ->> 'entry' AND req_id = q.id FOR UPDATE;
    IF e.id IS NULL OR e.state <> 'confirmed' OR e.decided_by IS DISTINCT FROM auth.uid() OR e.decided_at < now() - interval '1 hour' THEN RAISE EXCEPTION 'تغيّر اختيار اليوم بعد فعلك'; END IF;
    IF p ->> 'gate' IS NOT NULL THEN
      IF g.id IS NULL OR g.status = 'completed' OR g.end_date IS DISTINCT FROM e.value_on
         OR g.start_date IS DISTINCT FROM (CASE WHEN g.is_milestone THEN e.value_on ELSE least((p ->> 'start')::date, e.value_on) END) OR (p ->> 'end') IS NULL OR (p ->> 'start')::date > (p ->> 'end')::date THEN RAISE EXCEPTION 'تغيّرت البوابة بعد فعلك، فلا يمكن التراجع من هنا'; END IF;
      UPDATE wb_project_phases SET start_date = (p ->> 'start')::date, end_date = (p ->> 'end')::date, updated_at = now() WHERE id = g.id;
    END IF;
    UPDATE wb_card_entries SET state = 'proposed', decided_by = NULL, decided_at = NULL WHERE req_id = q.id AND (id = e.id OR (state = 'unchosen' AND decided_at = e.decided_at));
  ELSIF p ->> 'kind' = 'members' THEN
    FOR r IN SELECT x FROM jsonb_array_elements(p -> 'rows') WITH ORDINALITY z(x, n) ORDER BY n DESC LOOP   -- الأحدث أولاً
      SELECT * INTO e FROM wb_card_entries WHERE id = r ->> 'entry' FOR UPDATE;
      IF e.id IS NULL OR e.state <> 'confirmed' OR e.decided_by IS DISTINCT FROM auth.uid() OR e.decided_at < now() - interval '1 hour' THEN RAISE EXCEPTION 'تغيّر السطر بعد فعلك'; END IF;
      PERFORM wb_card_gate(e.item_id);
      who := e.individual_id;
      IF NOT coalesce((r ->> 'already')::boolean, false) THEN
        SELECT * INTO s FROM wb_council_seats WHERE id = e.seat_id FOR UPDATE;
        IF s.id IS NULL OR s.deleted_at IS NOT NULL OR s.individual_id IS DISTINCT FROM who OR s.status IS DISTINCT FROM r ->> 'status' OR s.updated_at > e.decided_at
           OR EXISTS (SELECT 1 FROM wb_card_entries o WHERE o.seat_id = s.id AND o.id <> e.id AND o.state = 'confirmed') THEN RAISE EXCEPTION 'تغيّر المقعد بعد التأكيد. فرّغه من صفحة المجلس'; END IF;
        IF NOT coalesce(wb_council_can_write(s.council_id), false) THEN RAISE EXCEPTION 'لا تملك صلاحية الكتابة في هذا المجلس' USING ERRCODE = '42501'; END IF;
        UPDATE wb_council_seats SET status = 'vacant', individual_id = NULL, title = wb_card_text(r ->> 'seat_title', 60, 'الصفة'), status_at = now(), updated_at = now() WHERE id = s.id;
      END IF;
      UPDATE wb_card_entries SET state = 'proposed', name = wb_card_text(r ->> 'name', 80, 'الاسم'), title = wb_card_text(r ->> 'title', 60, 'الصفة'), individual_id = NULL, seat_id = NULL,
             decided_by = NULL, decided_at = NULL WHERE id = e.id;
      -- الفرد الذي أنشأه التأكيد يُحذف حذفاً ليّناً إن لم يُستعمل في مكان آخر
      IF r ->> 'made' = who AND who LIKE 'ind\_%' AND EXISTS (SELECT 1 FROM wb_individuals i WHERE i.id = who AND i.created_at > now() - interval '2 hours')
         AND NOT wb_card_person_used(who, (SELECT c.org_id FROM wb_councils c WHERE c.id = s.council_id)) THEN
        UPDATE wb_resource_orgs SET deleted_at = now() WHERE individual_id = who AND deleted_at IS NULL;
        UPDATE wb_individuals SET deleted_at = now(), updated_at = now() WHERE id = who;
      END IF;
    END LOOP;
  ELSIF p ->> 'kind' = 'person_link' THEN   -- «رابط لشخص»: الرابط الذي أنشأه الفعل يقف، ومن أضافه الفعل يُحذف حذفاً ليّناً إن لم يُستعمل. يُعاد بأمان
    IF wb_current_role() IS DISTINCT FROM 'owner' THEN RAISE EXCEPTION 'الروابط للمالك وحده' USING ERRCODE = '42501'; END IF;
    who := p ->> 'person';
    PERFORM 1 FROM wb_individuals WHERE id = who FOR NO KEY UPDATE;
    UPDATE wb_card_links SET stopped_at = now() WHERE id::text = p ->> 'link' AND person_id = who AND stopped_at IS NULL;
    IF coalesce((p ->> 'made')::boolean, false) AND EXISTS (SELECT 1 FROM wb_individuals i WHERE i.id = who AND i.deleted_at IS NULL AND i.created_at > now() - interval '2 hours')
       AND NOT wb_card_person_used(who, p ->> 'org') THEN
      UPDATE wb_resource_orgs SET deleted_at = now() WHERE individual_id = who AND deleted_at IS NULL;
      UPDATE wb_individuals SET deleted_at = now(), updated_at = now() WHERE id = who;
    END IF;
  ELSE RAISE EXCEPTION 'لا شيء للتراجع عنه'; END IF;
END $$;

-- الدوال الداخلية لا يستدعيها أحد، ودالتا الرابط للخادم وحده، والباقي للحسابات
REVOKE ALL ON FUNCTION public.wb_card_text(text, int, text), public.wb_card_write(text, text, text, jsonb, uuid), public.wb_card_seats(text), public.wb_card_view(text),
  public.wb_card_hit(text, public.wb_card_links), public.wb_card_page(public.wb_card_links), public.wb_card_gate(text), public.wb_card_open(text), public.wb_card_send(text, jsonb),
  public.wb_card_links_state(), public.wb_card_ties(text), public.wb_card_link(text, text, date), public.wb_card_office_send(text, text, uuid, jsonb), public.wb_card_review(text, text, text),
  public.wb_card_return(text, text, text), public.wb_card_dates(text, jsonb, text, text), public.wb_card_members(text, jsonb), public.wb_card_undo(jsonb), public.wb_card_count(public.wb_card_reqs), public.wb_card_person_used(text, text), public.wb_card_heal() FROM public, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.wb_card_open(text), public.wb_card_send(text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.wb_card_links_state(), public.wb_card_ties(text), public.wb_card_link(text, text, date), public.wb_card_office_send(text, text, uuid, jsonb), public.wb_card_review(text, text, text),
  public.wb_card_return(text, text, text), public.wb_card_dates(text, jsonb, text, text), public.wb_card_members(text, jsonb), public.wb_card_undo(jsonb), public.wb_card_heal() TO authenticated;

-- ─── 8ب) اللقطة: البوابة التي أُبلغ بإغلاقها في موعدها لا تُعدّ متأخرة، كما في latePhase (js/metrics.js) ───
-- جسم v6_89 كما هو، والشرط الأخير في late وحده جديد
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
              AND (t.data ->> 'end_date') ~ '^\d{4}-\d{2}-\d{2}$' AND (t.data ->> 'end_date')::date < v_today
              AND NOT coalesce((t.data ->> 'reported_on')::date <= (t.data ->> 'end_date')::date, false))::int AS late,   -- أُبلغ بإغلاقها في موعدها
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

-- ─── 9) السجل: من يحدّث، والمطلوبات. التحديثات سجل نفسها، والأسماء المقترحة والروابط مستثناة ───
DROP TRIGGER IF EXISTS wb_audit_trg ON public.wb_card_people;
CREATE TRIGGER wb_audit_trg AFTER INSERT OR UPDATE OR DELETE ON public.wb_card_people FOR EACH ROW EXECUTE FUNCTION public.wb_audit_row();
DROP TRIGGER IF EXISTS wb_audit_trg ON public.wb_card_reqs;
CREATE TRIGGER wb_audit_trg AFTER INSERT OR UPDATE OR DELETE ON public.wb_card_reqs FOR EACH ROW EXECUTE FUNCTION public.wb_audit_row();

-- ─── 10) التحديث الحي (بلا الروابط) ───
DO $$ DECLARE t text; BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime' AND NOT puballtables) THEN
    FOREACH t IN ARRAY ARRAY['wb_card_people', 'wb_card_reqs', 'wb_card_updates', 'wb_card_entries'] LOOP
      IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
      END IF;
    END LOOP;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;

-- التحقق: صف واحد، وكل خانة true (وهو نفسه docs/sql/v6_118_verify.sql)
SELECT
  (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND (table_name, column_name) IN
     (('wb_items','card_type'),('wb_project_phases','weight'),('wb_project_phases','done_on'),('wb_project_phases','reported_on'))) = 4 AS columns_ok,
  (SELECT count(*) FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relrowsecurity
     AND relname IN ('wb_card_people','wb_card_reqs','wb_card_updates','wb_card_entries','wb_card_links')) = 5 AS tables_ok,
  (SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename LIKE 'wb\_card\_%') = 10 AS policies_ok,
  NOT has_table_privilege('authenticated', 'public.wb_card_links', 'SELECT') AND NOT has_table_privilege('anon', 'public.wb_card_links', 'SELECT')
    AND NOT has_table_privilege('service_role', 'public.wb_card_links', 'SELECT') AS links_closed,
  has_function_privilege('service_role', 'public.wb_card_open(text)', 'EXECUTE') AND NOT has_function_privilege('authenticated', 'public.wb_card_open(text)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'public.wb_card_send(text,jsonb)', 'EXECUTE') AND has_function_privilege('authenticated', 'public.wb_card_members(text,jsonb)', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'public.wb_card_write(text,text,text,jsonb,uuid)', 'EXECUTE') AS functions_ok,
  has_function_privilege('authenticated', 'public.wb_card_ties(text)', 'EXECUTE') AND NOT has_function_privilege('anon', 'public.wb_card_ties(text)', 'EXECUTE') AS ties_ok,
  position('reported_on' IN pg_get_functiondef('public.wb_snap_capture_core(text,text,text,text,text,jsonb,uuid,timestamptz)'::regprocedure)) > 0
    AND NOT has_function_privilege('authenticated', 'public.wb_snap_capture_core(text,text,text,text,text,jsonb,uuid,timestamptz)', 'EXECUTE') AS snapshot_ok,
  (SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal AND tgenabled <> 'D' AND ((tgname = 'wb_audit_trg' AND tgrelid IN ('public.wb_card_people'::regclass, 'public.wb_card_reqs'::regclass))
     OR tgname IN ('trg_wb_phases_done_on', 'trg_wb_card_req_lock'))) = 4 AS triggers_ok,
  NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE schemaname = 'public' AND tablename = 'wb_card_links') AS links_not_live,
  NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime' AND NOT puballtables)
    OR (SELECT count(*) FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename LIKE 'wb\_card\_%') = 4 AS live_ok;
