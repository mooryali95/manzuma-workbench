-- للمنظومة (urdgaplsjirwqovpncbn) — ليس لـ«رؤية»
-- ═══════════════════════════════════════════════════════════════
-- v6_119_card_answers.sql — بطاقة المالك: الجهة والوقت والقرار واليوم المقترح، ورأس البطاقة، وتأكيد المكتب، وموعد البوابة
-- آمن للتكرار ومعاملة واحدة. يُشغَّل بعد v6_118 (ولا يعدّله). في آخره جدول التحقق: كل خانة true.
--
--  • الأعمدة كلها اختيارية، والصفحة القديمة تعمل على القاعدة الجديدة: المفتاح الغائب لا يغيّر شيئاً.
--  • أربع دوال من v6_118 تُحفظ باسمها مع _118 ويحل محلها نص جديد: write · view · dates · undo.
--  • موعد البوابة: آخر يوم مؤكد داخل أشهرها الأصلية، وإلا موعدها الأصلي. الأصل في wb_card_gate_memo، ولا يقرؤه أحد.
-- التراجع: docs/sql/v6_119_rollback.sql (وقبل تراجع v6_118)
-- ═══════════════════════════════════════════════════════════════
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL search_path = public, extensions;
SET LOCAL search_path = public, extensions;
DO $$ BEGIN
  IF to_regclass('public.wb_card_entries') IS NULL OR to_regprocedure('public.wb_card_undo(jsonb)') IS NULL OR to_regprocedure('public.wb_card_count(public.wb_card_reqs)') IS NULL THEN
    RAISE EXCEPTION 'v6_119: طبّق v6_118 أولاً';
  END IF;
  -- ما يُملأ مرة واحدة (5 و8) لا يُعاد عند التكرار، فلا يمحو عمل المكتب
  PERFORM set_config('mw.card119_first', (NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'wb_card_entries' AND column_name = 'org'))::text, true);
END $$;

-- ─── 1) الأعمدة ───
ALTER TABLE public.wb_card_entries ADD COLUMN IF NOT EXISTS org text;              -- عضو: جهته
ALTER TABLE public.wb_card_entries ADD COLUMN IF NOT EXISTS time_text text;        -- الوقت والمكان: الوقت. والمكان في value_text
ALTER TABLE public.wb_card_entries ADD COLUMN IF NOT EXISTS choice text;           -- قرار: اختيار لا جملة
ALTER TABLE public.wb_card_entries ADD COLUMN IF NOT EXISTS offer_seen date;       -- اليوم المقترح الذي أجاب عنه، كما أرسله
ALTER TABLE public.wb_card_entries ADD COLUMN IF NOT EXISTS ok_at timestamptz;     -- «أكّده المكتب»، ويُمحى مع كل كتابة
ALTER TABLE public.wb_card_updates ADD COLUMN IF NOT EXISTS blocker_from text;     -- «ممن» بكلماته
ALTER TABLE public.wb_card_reqs    ADD COLUMN IF NOT EXISTS offer_on date;         -- اليوم الذي يقترحه المكتب
ALTER TABLE public.wb_items        ADD COLUMN IF NOT EXISTS card_partner text;     -- رأس البطاقة: الشريك أو الجهة
ALTER TABLE public.wb_items        ADD COLUMN IF NOT EXISTS card_return_on date;   -- رأس البطاقة: تُعاد في

DO $$ DECLARE c record; BEGIN   -- قيدا النوع والحالة في v6_118 بلا اسم صريح
  FOR c IN SELECT k.conrelid::regclass AS t, k.conname FROM pg_constraint k JOIN pg_attribute a ON a.attrelid = k.conrelid AND k.conkey = ARRAY[a.attnum]
            WHERE k.contype = 'c' AND (k.conrelid, a.attname) IN (('public.wb_card_reqs'::regclass, 'kind'), ('public.wb_card_entries'::regclass, 'stage')) LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', c.t, c.conname);
  END LOOP;
END $$;
ALTER TABLE public.wb_card_reqs ADD CONSTRAINT wb_card_reqs_kind_check CHECK (kind IN ('members', 'dates', 'date', 'list', 'text', 'decision', 'tick', 'place', 'docs'));
ALTER TABLE public.wb_card_entries ADD CONSTRAINT wb_card_entries_stage_check CHECK (stage IN ('named', 'approached', 'agreed', 'declined'));
ALTER TABLE public.wb_card_entries DROP CONSTRAINT IF EXISTS wb_card_entries_119_chk;
ALTER TABLE public.wb_card_entries ADD CONSTRAINT wb_card_entries_119_chk CHECK (length(org) <= 80 AND length(time_text) <= 60 AND choice IN ('accepted', 'declined', 'waiting'));
ALTER TABLE public.wb_card_updates DROP CONSTRAINT IF EXISTS wb_card_updates_from_chk;
ALTER TABLE public.wb_card_updates ADD CONSTRAINT wb_card_updates_from_chk CHECK (length(blocker_from) <= 80);
ALTER TABLE public.wb_card_reqs DROP CONSTRAINT IF EXISTS wb_card_reqs_offer_chk;
ALTER TABLE public.wb_card_reqs ADD CONSTRAINT wb_card_reqs_offer_chk CHECK (offer_on IS NULL OR kind = 'dates');
ALTER TABLE public.wb_items DROP CONSTRAINT IF EXISTS wb_items_card_partner_chk;
ALTER TABLE public.wb_items ADD CONSTRAINT wb_items_card_partner_chk CHECK (length(card_partner) <= 80);

-- ─── 2) ذاكرة موعد البوابة: جدول لا عمود، فلا يراها سجل ولا لقطة ولا نسخة ولا تحديث حي ───
CREATE TABLE IF NOT EXISTS public.wb_card_gate_memo (
  phase_id   text PRIMARY KEY REFERENCES public.wb_project_phases(id) ON DELETE CASCADE,
  orig_start date,
  orig_end   date NOT NULL,                                                       -- موعد الخطة قبل الأيام المؤكدة
  set_start  date,
  set_end    date NOT NULL,                                                       -- ما كتبته الأيام المؤكدة. إن خالفته البوابة فقد عُدّلت الخطة
  since      timestamptz NOT NULL                                                 -- ما أُكّد قبله لا يُحسب
);
ALTER TABLE public.wb_card_gate_memo ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wb_card_gate_memo FROM public, anon, authenticated, service_role;   -- بلا سياسة وبلا منح عمداً

-- ─── 3) دوال v6_118 الست تبقى باسم آخر ───
DO $$ BEGIN
  IF to_regprocedure('public.wb_card_write_118(text,text,text,jsonb,uuid)') IS NULL THEN ALTER FUNCTION public.wb_card_write(text, text, text, jsonb, uuid) RENAME TO wb_card_write_118; END IF;
  IF to_regprocedure('public.wb_card_view_118(text)') IS NULL THEN ALTER FUNCTION public.wb_card_view(text) RENAME TO wb_card_view_118; END IF;
  IF to_regprocedure('public.wb_card_dates_118(text,jsonb,text,text)') IS NULL THEN ALTER FUNCTION public.wb_card_dates(text, jsonb, text, text) RENAME TO wb_card_dates_118; END IF;
  IF to_regprocedure('public.wb_card_undo_118(jsonb)') IS NULL THEN ALTER FUNCTION public.wb_card_undo(jsonb) RENAME TO wb_card_undo_118; END IF;
  IF to_regprocedure('public.wb_card_members_118(text,jsonb)') IS NULL THEN ALTER FUNCTION public.wb_card_members(text, jsonb) RENAME TO wb_card_members_118; END IF;
  IF to_regprocedure('public.wb_card_return_118(text,text,text)') IS NULL THEN ALTER FUNCTION public.wb_card_return(text, text, text) RENAME TO wb_card_return_118; END IF;
  DROP FUNCTION IF EXISTS public.wb_card_return(text, text, text);      -- تعيدها إعادة v6_118 سهواً، وتوقيعان معاً يلتبسان على الواجهة
END $$;

/* الكتابة: جسم v6_118، ومعه الأنواع والحقول الجديدة. القيمة الفارغة "" = بلا قيمة. والمفتاح الغائب (org وtime وchoice، وon في الوثائق والقرار) يبقي ما في السطر.
   يعيد السطور المتروكة: {entry, req, why} أو {gate, why} */
CREATE OR REPLACE FUNCTION public.wb_card_write(p_item text, p_person text, p_channel text, p_card jsonb, p_key uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  today date := (now() AT TIME ZONE 'Asia/Riyadh')::date;
  v_done text; v_next text; v_block text; v_with text; v_from text; v_ev text; v_no boolean;
  g wb_project_phases; v_gate_on date; v_since date; v_on date; stages jsonb := '{}'; e jsonb; q wb_card_reqs; cur wb_card_entries; old wb_card_entries;
  skipped jsonb := '[]'; recs jsonb := '[]'; touched jsonb := '{}'; k text; n int; v_st text; v_id text;
  v_rm boolean; v_why text; v_org text; v_time text; v_ch text; v_offer date;
BEGIN
  v_done  := wb_card_text(p_card ->> 'done', 300, 'تم');
  v_next  := wb_card_text(p_card ->> 'next', 300, 'القادم');
  v_block := wb_card_text(p_card -> 'blocker' ->> 'text', 300, 'العائق');
  v_no    := coalesce(nullif(p_card ->> 'no_blocker', '')::boolean, false) AND v_block IS NULL;
  v_with  := CASE WHEN v_block IS NOT NULL THEN nullif(p_card -> 'blocker' ->> 'with', '') END;
  v_from  := CASE WHEN v_block IS NOT NULL THEN wb_card_text(p_card -> 'blocker' ->> 'from', 80, 'ممن') END;
  IF v_with IS NOT NULL AND v_with NOT IN ('manager', 'office', 'entity') THEN RAISE EXCEPTION 'اختر عند من العائق' USING HINT = 'invalid'; END IF;

  IF jsonb_typeof(p_card -> 'gate') = 'object' THEN
    SELECT * INTO g FROM wb_project_phases WHERE id = p_card -> 'gate' ->> 'id' AND item_id = p_item FOR UPDATE;
    IF g.id IS NULL THEN RAISE EXCEPTION 'هذه البوابة لم تعد في البطاقة. حدّث الصفحة' USING HINT = 'stale'; END IF;
    v_gate_on := nullif(p_card -> 'gate' ->> 'on', '')::date;
    IF v_gate_on IS NULL THEN RAISE EXCEPTION 'اكتب تاريخ إغلاق البوابة' USING HINT = 'invalid'; END IF;
    IF v_gate_on > today THEN RAISE EXCEPTION 'تاريخ إغلاق البوابة لا يكون بعد اليوم' USING HINT = 'invalid'; END IF;
    IF v_gate_on < today - 366 THEN RAISE EXCEPTION 'تاريخ إغلاق البوابة أقدم من سنة. راجعه' USING HINT = 'invalid'; END IF;
    v_ev := wb_card_text(p_card -> 'gate' ->> 'evidence', 300, 'الدليل');
    IF g.status = 'completed' THEN skipped := skipped || jsonb_build_object('gate', g.id, 'why', 'closed'); g := NULL;
    ELSE
      UPDATE wb_card_updates SET gate_state = 'replaced' WHERE gate_id = g.id AND gate_state = 'pending';
      v_since := coalesce(g.reported_on, today);   -- يوم الوصول لا اليوم الذي قاله؛ وتعديل بلاغ قائم لا يؤخره
      UPDATE wb_project_phases SET reported_on = v_since, updated_at = now() WHERE id = g.id;
    END IF;
  END IF;

  IF jsonb_typeof(p_card -> 'entries') = 'array' THEN
    IF jsonb_array_length(p_card -> 'entries') > 40 THEN RAISE EXCEPTION 'أرسل 40 سطراً على الأكثر في المرة' USING HINT = 'long'; END IF;
    -- المطلوبات كلها مرة واحدة بترتيب معرّفاتها، كما يقفلها حفظ الرأس، فلا يتشابكان
    PERFORM 1 FROM wb_card_reqs WHERE item_id = p_item AND id IN (SELECT x ->> 'req' FROM jsonb_array_elements(p_card -> 'entries') x) ORDER BY id FOR UPDATE;
    FOR e IN SELECT x FROM jsonb_array_elements(p_card -> 'entries') x LOOP
      SELECT * INTO q FROM wb_card_reqs WHERE id = e ->> 'req' AND item_id = p_item AND deleted_at IS NULL FOR UPDATE;
      IF q.id IS NULL THEN RAISE EXCEPTION 'أحد المطلوبات لم يعد في البطاقة. حدّث الصفحة' USING HINT = 'stale'; END IF;
      IF q.kind = 'list' AND e ? 'closed' THEN   -- «اكتملت القائمة» أو رجوعه عنها
        UPDATE wb_card_reqs SET closed_at = CASE WHEN coalesce(nullif(e ->> 'closed', '')::boolean, false) THEN now() END WHERE id = q.id;
        touched := jsonb_set(touched, ARRAY[q.id], to_jsonb(coalesce((touched ->> q.id)::int, 0))); CONTINUE;
      END IF;
      v_id := (e ->> 'id')::uuid::text; v_rm := coalesce(nullif(e ->> 'remove', '')::boolean, false);
      SELECT * INTO cur FROM wb_card_entries WHERE id = v_id FOR UPDATE;
      -- جوابه وجهته وحدهما (بلا name): يُقبلان على سطره حتى بعد التأكيد. يقولان للمكتب، ولا يغيّران الاسم ولا المقعد
      IF q.kind = 'members' AND cur.id IS NOT NULL AND cur.req_id = q.id AND e ? 'stage' AND NOT e ? 'name' AND NOT v_rm
         AND cur.state IN ('proposed', 'returned', 'confirmed') AND (p_channel = 'office' OR cur.person_id IS NOT DISTINCT FROM p_person) THEN
        IF e ->> 'stage' IS NULL OR e ->> 'stage' NOT IN ('named', 'approached', 'agreed', 'declined') THEN RAISE EXCEPTION 'حالة العضو غير معروفة' USING HINT = 'invalid'; END IF;
        UPDATE wb_card_entries SET stage = e ->> 'stage', org = CASE WHEN e ? 'org' THEN wb_card_text(e ->> 'org', 80, 'الجهة') ELSE org END, ok_at = NULL, updated_at = now() WHERE id = v_id;
        stages := jsonb_set(stages, ARRAY[q.id], to_jsonb(coalesce((stages ->> q.id)::int, 0) + 1)); CONTINUE;
      END IF;
      -- غير المعروف يُضاف. والمعروف: لصاحبه من هذا المطلوب ولم يؤكد؛ والمكتب يعدّل كل ما لم يؤكد
      v_why := CASE WHEN cur.id IS NOT NULL AND (cur.req_id <> q.id OR (p_channel = 'link' AND cur.person_id IS DISTINCT FROM p_person)) THEN 'taken'
                    WHEN cur.state = 'confirmed' THEN 'confirmed' WHEN cur.state IN ('unchosen', 'withdrawn') THEN 'closed'
                    WHEN q.kind = 'dates' AND EXISTS (SELECT 1 FROM wb_card_entries WHERE req_id = q.id AND state = 'confirmed') THEN 'chosen' END;   -- اختار المكتب، فلا يوم جديد من هنا
      IF v_why IS NOT NULL THEN
        IF cur.state = 'withdrawn' AND v_rm THEN CONTINUE; END IF;
        skipped := skipped || jsonb_build_object('entry', v_id, 'req', q.id, 'why', v_why); CONTINUE;
      END IF;
      IF v_rm THEN
        IF cur.id IS NOT NULL THEN
          UPDATE wb_card_entries SET state = 'withdrawn', name = NULL, title = NULL, value_text = NULL, value_on = NULL, org = NULL, time_text = NULL, choice = NULL, offer_seen = NULL, ok_at = NULL, updated_at = now() WHERE id = v_id;
          touched := jsonb_set(touched, ARRAY[q.id], to_jsonb(coalesce((touched ->> q.id)::int, 0)));
        END IF;
        CONTINUE;
      END IF;
      v_on := nullif(e ->> 'on', '')::date; v_ch := NULL; v_time := NULL;
      IF q.kind = 'members' THEN
        k := wb_card_text(e ->> 'name', 80, 'الاسم');
        IF k IS NULL OR length(k) < 2 THEN RAISE EXCEPTION 'اكتب اسم العضو' USING HINT = 'invalid'; END IF;
        v_st := coalesce(nullif(e ->> 'stage', ''), 'named');
        IF v_st NOT IN ('named', 'approached', 'agreed', 'declined') THEN RAISE EXCEPTION 'حالة العضو غير معروفة' USING HINT = 'invalid'; END IF;
        v_org := CASE WHEN e ? 'org' THEN wb_card_text(e ->> 'org', 80, 'الجهة') ELSE cur.org END;
        INSERT INTO wb_card_entries (id, req_id, item_id, person_id, channel, state, name, title, stage, org)
        VALUES (v_id, q.id, p_item, p_person, p_channel, 'proposed', k, wb_card_text(e ->> 'title', 60, 'الصفة'), v_st, v_org)
        ON CONFLICT (id) DO UPDATE SET state = 'proposed', name = EXCLUDED.name, title = EXCLUDED.title, stage = EXCLUDED.stage, org = EXCLUDED.org, reason = NULL, ok_at = NULL, updated_at = now();
        touched := jsonb_set(touched, ARRAY[q.id], to_jsonb(coalesce((touched ->> q.id)::int, 0) + 1));
      ELSIF q.kind = 'dates' THEN
        IF v_on IS NULL OR v_on > '2035-12-31' THEN RAISE EXCEPTION 'اختر اليوم المقترح' USING HINT = 'invalid'; END IF;
        IF v_on < today THEN RAISE EXCEPTION 'اليوم المقترح مضى. اختر يوماً قادماً' USING HINT = 'invalid'; END IF;
        -- يُحفظ كما أُرسل ولا يُقارن: جواب عن عرض سابق سجل صحيح لا خطأ
        v_offer := CASE WHEN e ? 'offer' THEN nullif(e ->> 'offer', '')::date WHEN cur.value_on = v_on THEN cur.offer_seen END;
        INSERT INTO wb_card_entries (id, req_id, item_id, person_id, channel, state, value_on, value_text, offer_seen)
        VALUES (v_id, q.id, p_item, p_person, p_channel, 'proposed', v_on, wb_card_text(e ->> 'text', 60, 'الوقت'), v_offer)
        ON CONFLICT (id) DO UPDATE SET state = 'proposed', value_on = EXCLUDED.value_on, value_text = EXCLUDED.value_text, offer_seen = EXCLUDED.offer_seen, reason = NULL, ok_at = NULL, updated_at = now();
        touched := jsonb_set(touched, ARRAY[q.id], to_jsonb(coalesce((touched ->> q.id)::int, 0) + 1));
      ELSIF q.kind = 'list' THEN                 -- أسماء تُكتب فقط: لا يُنشأ مورد ولا جهة
        k := wb_card_text(e ->> 'name', 80, 'الاسم');
        IF k IS NULL OR length(k) < 2 THEN RAISE EXCEPTION 'اكتب الاسم' USING HINT = 'invalid'; END IF;
        INSERT INTO wb_card_entries (id, req_id, item_id, person_id, channel, state, name, value_text)
        VALUES (v_id, q.id, p_item, p_person, p_channel, 'recorded', k, wb_card_text(e ->> 'text', 200, 'الملاحظة'))
        ON CONFLICT (id) DO UPDATE SET state = 'recorded', name = EXCLUDED.name, value_text = EXCLUDED.value_text, reason = NULL, ok_at = NULL, updated_at = now();
        touched := jsonb_set(touched, ARRAY[q.id], to_jsonb(coalesce((touched ->> q.id)::int, 0) + 1));
      ELSE
        -- سطر جديد في «الوقت والمكان» أو «الوثائق» وعليه جواب قائم، له أو لغيره: ما لم يذكره يبقى منه، فقد لا تكون شاشته أظهرته. والفارغ يمحو
        old := cur;
        IF cur.id IS NULL AND q.kind IN ('place', 'docs') THEN
          SELECT * INTO old FROM wb_card_entries WHERE req_id = q.id AND state IN ('recorded', 'returned') ORDER BY updated_at DESC, id LIMIT 1; END IF;
        IF q.kind = 'decision' THEN
          v_ch := CASE WHEN e ? 'choice' THEN nullif(e ->> 'choice', '') ELSE cur.choice END;
          IF v_ch NOT IN ('accepted', 'declined', 'waiting') THEN RAISE EXCEPTION 'اختر القرار' USING HINT = 'invalid'; END IF;
          IF v_ch IS NULL OR v_ch = 'waiting' THEN v_on := NULL;                                             -- لم يُقرَّر: لا يوم
          ELSIF NOT e ? 'choice' OR (v_ch = cur.choice AND NOT e ? 'on') THEN v_on := cur.value_on;          -- لم يتغير القرار فيومه كما هو؛ والقرار الجديد لا يرث يوماً
          ELSIF v_on IS NULL THEN RAISE EXCEPTION 'اختر يوم القرار' USING HINT = 'invalid';
          ELSIF v_on > today THEN RAISE EXCEPTION 'يوم القرار لم يأتِ بعد' USING HINT = 'invalid';
          ELSIF v_on < '2026-01-01' THEN RAISE EXCEPTION 'راجع سنة القرار' USING HINT = 'invalid'; END IF;
        ELSIF q.kind = 'docs' THEN
          IF NOT e ? 'on' THEN v_on := old.value_on;
          ELSIF v_on < today AND v_on IS DISTINCT FROM old.value_on THEN RAISE EXCEPTION 'اليوم الذي تكون فيه الوثائق جاهزة مضى. اختر يوماً قادماً' USING HINT = 'invalid';
          ELSIF v_on > '2035-12-31' THEN RAISE EXCEPTION 'راجع سنة جاهزية الوثائق' USING HINT = 'invalid'; END IF;
        ELSIF q.kind = 'place' THEN
          v_on := NULL; v_time := CASE WHEN e ? 'time' THEN wb_card_text(e ->> 'time', 60, 'الوقت') ELSE old.time_text END;
        ELSIF q.kind <> 'date' THEN v_on := NULL; END IF;
        k := CASE WHEN q.kind IN ('text', 'decision', 'place', 'docs') THEN
               wb_card_text(CASE WHEN cur.id IS NULL AND NOT e ? 'text' THEN old.value_text ELSE e ->> 'text' END, 500, CASE WHEN q.kind = 'place' THEN 'المكان' WHEN q.kind = 'docs' THEN 'من يجهّزها' WHEN v_ch IS NOT NULL THEN 'الملاحظة' ELSE q.title END) END;
        IF (q.kind = 'text' OR (q.kind = 'decision' AND v_ch IS NULL)) AND k IS NULL THEN RAISE EXCEPTION 'اكتب «%»', q.title USING HINT = 'invalid'; END IF;
        IF q.kind = 'place' AND k IS NULL AND v_time IS NULL THEN RAISE EXCEPTION 'اكتب الوقت أو المكان' USING HINT = 'invalid'; END IF;
        IF q.kind = 'docs' AND k IS NULL AND v_on IS NULL THEN RAISE EXCEPTION 'اكتب من يجهّز الوثائق أو متى تكون جاهزة' USING HINT = 'invalid'; END IF;
        IF q.kind = 'date' AND (v_on IS NULL OR v_on < '2026-01-01') THEN RAISE EXCEPTION 'اختر تاريخاً صحيحاً في «%»', q.title USING HINT = 'invalid'; END IF;
        IF q.kind = 'date' AND v_on > today THEN RAISE EXCEPTION 'اليوم لم يأتِ بعد في «%»', q.title USING HINT = 'invalid'; END IF;   -- يوم حدث فعلاً، لا موعد
        -- قيمة واحدة لكل مطلوب: الأحدث يحل محل ما قبله ويُمحى ما قبله
        UPDATE wb_card_entries SET state = 'withdrawn', value_text = NULL, value_on = NULL, time_text = NULL, choice = NULL, ok_at = NULL, updated_at = now() WHERE req_id = q.id AND id <> v_id AND state IN ('recorded', 'returned');
        INSERT INTO wb_card_entries (id, req_id, item_id, person_id, channel, state, value_on, value_text, time_text, choice)
        VALUES (v_id, q.id, p_item, p_person, p_channel, 'recorded', v_on, k, v_time, v_ch)
        ON CONFLICT (id) DO UPDATE SET state = 'recorded', value_on = EXCLUDED.value_on, value_text = EXCLUDED.value_text, time_text = EXCLUDED.time_text, choice = EXCLUDED.choice, reason = NULL, ok_at = NULL, updated_at = now();
        -- يقرؤه كل من يرى العمل: اليوم للتاريخ وحده، ولا قرار ولا وقت ولا نص
        recs := recs || jsonb_strip_nulls(jsonb_build_object('req', q.id, 'title', q.title, 'kind', q.kind, 'on', CASE WHEN q.kind = 'date' THEN v_on END));
      END IF;
    END LOOP;
    FOR k, n IN SELECT key, value::int FROM jsonb_each_text(touched) LOOP
      SELECT * INTO q FROM wb_card_reqs WHERE id = k;
      IF q.kind = 'dates' THEN                   -- لكل شخص يوم إلى ثلاثة أيام مختلفة (والمكتب واحد)، فيقبل المدير وشريكه اليوم نفسه. واليوم الجديد من أي منهما يحل محل كل ما أعاده المكتب، بعد السطور كلها
        IF n > 0 THEN UPDATE wb_card_entries SET state = 'withdrawn', value_text = NULL, value_on = NULL, offer_seen = NULL, ok_at = NULL, updated_at = now() WHERE req_id = k AND state = 'returned'; END IF;
        IF EXISTS (SELECT 1 FROM wb_card_entries WHERE req_id = k AND state IN ('proposed', 'returned') GROUP BY person_id HAVING count(*) > 3) THEN RAISE EXCEPTION 'اقترح 3 أيام على الأكثر' USING HINT = 'long'; END IF;
        IF EXISTS (SELECT 1 FROM wb_card_entries WHERE req_id = k AND state IN ('proposed', 'returned') GROUP BY person_id, value_on HAVING count(*) > 1) THEN RAISE EXCEPTION 'اليوم نفسه مكتوب مرتين. اختر أياماً مختلفة' USING HINT = 'invalid'; END IF;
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

  INSERT INTO wb_card_updates (item_id, person_id, channel, by_user, nothing, done, next, no_blocker, blocker, blocker_with, blocker_from, recs, gate_id, gate_name, gate_on, gate_since, evidence, gate_state, send_key)
  VALUES (p_item, p_person, p_channel, auth.uid(),
          v_done IS NULL AND v_next IS NULL AND v_block IS NULL AND NOT v_no AND recs = '[]' AND g.id IS NULL,
          v_done, v_next, v_no, v_block, v_with, v_from, recs, g.id, left(g.name_ar, 120), CASE WHEN g.id IS NOT NULL THEN v_gate_on END, CASE WHEN g.id IS NOT NULL THEN v_since END, CASE WHEN g.id IS NOT NULL THEN v_ev END,
          CASE WHEN g.id IS NOT NULL THEN 'pending' END, p_key);
  RETURN skipped;
END $$;

/* ما يخرج في الرابط: قائمة v6_118 نفسها، ومعها الرأس واليوم المقترح وحقول الأجوبة ومفتاح إرساله هو. لا ذاكرة بوابة ولا مبلغ ولا تواصل */
CREATE OR REPLACE FUNCTION public.wb_card_view(p_person text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', i.id, 'name', coalesce(b.name, i.name), 'type', i.card_type, 'role', cp.role,
    'portfolio', (SELECT p.name_ar FROM wb_portfolios p WHERE p.id = wb_resolve_home(i) ->> 'portfolio'), 'owner', ow.name,
    'head', jsonb_build_object('who', coalesce((SELECT m.name_ar FROM wb_card_people x JOIN wb_individuals m ON m.id = x.individual_id AND m.deleted_at IS NULL WHERE x.item_id = i.id AND x.role = 'main' AND x.deleted_at IS NULL), ow.name),
               'partner', i.card_partner, 'return_on', i.card_return_on),
    'gates', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', left(g.name_ar, 120), 'start', g.start_date, 'end', g.end_date,
                'when', CASE WHEN g.import_batch LIKE 'p27-%' THEN left(g.description_ar, 60) END, 'status', g.status, 'done_on', g.done_on, 'reported_on', g.reported_on) ORDER BY g.sort_order, g.start_date, g.id), '[]')
                FROM wb_project_phases g WHERE g.item_id = i.id),
    'reqs', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'title', r.title, 'kind', r.kind, 'gate', r.phase_id,
                'needed', CASE r.kind WHEN 'members' THEN st.needed WHEN 'list' THEN r.needed END, 'closed', CASE WHEN r.kind = 'list' THEN r.closed_at IS NOT NULL END,
                'filled', CASE r.kind WHEN 'members' THEN st.filled WHEN 'list' THEN (SELECT count(*) FROM wb_card_entries l WHERE l.req_id = r.id AND l.state = 'recorded')::int END, 'fixed', CASE WHEN r.kind = 'members' THEN st.fixed END,
                'offer', CASE WHEN r.offer_on >= (now() AT TIME ZONE 'Asia/Riyadh')::date THEN r.offer_on END,   -- يوم مضى لا يُعرض
                'entries', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', e.id, 'mine', e.person_id IS NOT DISTINCT FROM p_person, 'state', e.state,
                      'name', CASE WHEN r.kind = 'members' AND e.state = 'confirmed' THEN (SELECT x.name_ar FROM wb_individuals x WHERE x.id = s.individual_id) ELSE e.name END,
                      'title', CASE WHEN e.state = 'confirmed' THEN s.title ELSE e.title END, 'stage', e.stage, 'org', e.org, 'time', e.time_text, 'choice', e.choice, 'offer', e.offer_seen,
                      'ok', CASE WHEN e.state = 'recorded' AND e.ok_at IS NOT NULL THEN true END,
                      'seat', CASE WHEN e.state = 'confirmed' THEN s.status END, 'on', e.value_on, 'text', e.value_text, 'reason', e.reason)) ORDER BY CASE WHEN r.kind = 'dates' THEN e.value_on END, e.created_at, e.id), '[]')
                    FROM wb_card_entries e LEFT JOIN wb_council_seats s ON s.id = e.seat_id AND s.deleted_at IS NULL AND s.status <> 'vacant'
                         AND (s.individual_id = e.individual_id OR EXISTS (SELECT 1 FROM wb_individuals o WHERE o.id = e.individual_id AND o.deleted_at IS NOT NULL))   -- دُمج مورده في غيره
                   WHERE e.req_id = r.id AND e.state <> 'withdrawn' AND (r.kind <> 'members' OR e.state <> 'confirmed' OR s.id IS NOT NULL)
                     AND NOT EXISTS (SELECT 1 FROM wb_card_entries d WHERE d.req_id = e.req_id AND e.state = 'confirmed' AND d.state = 'confirmed' AND d.seat_id = e.seat_id AND (d.created_at, d.id) < (e.created_at, e.id)))) ORDER BY r.sort_order, r.created_at, r.id), '[]')
               FROM wb_card_reqs r CROSS JOIN LATERAL wb_card_count(r) st WHERE r.item_id = i.id AND r.deleted_at IS NULL),
    'carries', (SELECT coalesce(jsonb_agg(jsonb_build_object('name', c.name, 'type', c.card_type) ORDER BY c.sort_order, c.id), '[]') FROM wb_items c
               WHERE i.card_type = 'brand' AND c.brand_id = i.brand_id AND c.id <> i.id AND c.card_type IS NOT NULL AND c.is_active AND c.deleted_at IS NULL AND c.archived_at IS NULL),
    'mine_at', (SELECT max(m.at) FROM wb_card_updates m WHERE m.item_id = i.id AND m.person_id = p_person),
    -- أحدث ستة، ومعها آخر جواب عن العائق إن كان أقدم منها: عائق قديم لا يختفي
    'updates', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('at', u.at, 'mine', u.mine, 'key', CASE WHEN u.mine THEN u.send_key END, 'by', w.name_ar, 'channel', u.channel,
                 'nothing', u.nothing, 'done', u.done, 'next', u.next, 'no_blocker', u.no_blocker, 'blocker', u.blocker, 'with', u.blocker_with, 'from', u.blocker_from, 'recs', u.recs,
                 'gate', u.gate_name, 'gate_on', u.gate_on, 'evidence', u.evidence, 'gate_state', CASE WHEN u.gate_state = 'pending' AND u.gate_id IS NULL THEN 'gone' ELSE u.gate_state END, 'gate_reason', u.gate_reason, 'reply', u.reply, 'reply_at', u.reply_at)) ORDER BY u.at DESC, u.id), '[]')
                 FROM (SELECT y.*, y.person_id IS NOT DISTINCT FROM p_person AND y.channel = 'link' AS mine, row_number() OVER (ORDER BY y.at DESC, y.id) AS n,
                              row_number() OVER (PARTITION BY y.blocker IS NOT NULL OR y.no_blocker ORDER BY y.at DESC, y.id) AS b FROM wb_card_updates y WHERE y.item_id = i.id AND NOT y.nothing) u
                 LEFT JOIN wb_individuals w ON w.id = u.person_id WHERE u.n <= 6 OR (u.b = 1 AND (u.blocker IS NOT NULL OR u.no_blocker)))
    ) ORDER BY i.sort_order, i.id), '[]')
  FROM wb_card_people cp JOIN wb_items i ON i.id = cp.item_id LEFT JOIN wb_brands b ON b.id = i.brand_id AND i.card_type = 'brand'
  LEFT JOIN LATERAL (SELECT o.name_ar AS name FROM wb_individuals o WHERE o.id = coalesce(b.owner_individual_id, i.responsible_id) AND o.deleted_at IS NULL) ow ON true
  WHERE cp.individual_id = p_person AND cp.deleted_at IS NULL AND i.card_type IS NOT NULL AND i.is_active AND i.deleted_at IS NULL AND i.archived_at IS NULL;
$$;

-- ─── 4) المكتب ───
/* موعد البوابة بالأيام المؤكدة: آخر يوم داخل أشهرها الأصلية، أُكّد بعد آخر تعديل للخطة، في مطلوب قائم. n = عددها. p_but: كأن هذا السطر لم يؤكد، وits: هل كان يُحسب */
CREATE OR REPLACE FUNCTION public.wb_card_gate_calc(p_gate text, p_but text DEFAULT NULL)
RETURNS TABLE (s date, e date, n int, its boolean) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT CASE WHEN c.d IS NULL THEN m.orig_start WHEN g.is_milestone THEN c.d ELSE least(m.orig_start, c.d) END, coalesce(c.d, m.orig_end), c.n, c.its
    FROM wb_card_gate_memo m JOIN wb_project_phases g ON g.id = m.phase_id, LATERAL (
      SELECT max(x.value_on) FILTER (WHERE x.id IS DISTINCT FROM p_but) AS d, (count(*) FILTER (WHERE x.id IS DISTINCT FROM p_but))::int AS n, coalesce(bool_or(x.id = p_but), false) AS its
        FROM wb_card_reqs r JOIN wb_card_entries x ON x.req_id = r.id AND x.state = 'confirmed'
       WHERE r.phase_id = g.id AND r.item_id = g.item_id AND r.kind = 'dates' AND r.deleted_at IS NULL AND x.decided_at >= m.since   -- من بطاقة البوابة نفسها وحدها
         AND x.value_on >= date_trunc('month', coalesce(m.orig_start, m.orig_end))::date AND x.value_on < (date_trunc('month', m.orig_end) + interval '1 month')::date) c
   WHERE m.phase_id = p_gate;
$$;

/* الأيام المقترحة: كما في v6_118، والبوابة بقاعدتها أعلاه. ما كان على الشاشة وتغيّر ونحن ننتظر القفل يُقرأ من جديد. يزيد gate_on: موعد البوابة بعد التثبيت */
CREATE OR REPLACE FUNCTION public.wb_card_dates(p_req text, p_seen jsonb, p_pick text DEFAULT NULL, p_reason text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE q wb_card_reqs; q2 wb_card_reqs; g wb_project_phases; m wb_card_gate_memo; v_s date; v_e date; d date; why text; back jsonb; r text := wb_card_text(p_reason, 300, 'السبب');
BEGIN
  SELECT * INTO q FROM wb_card_reqs WHERE id = p_req AND kind = 'dates' AND deleted_at IS NULL;
  IF q.id IS NULL THEN RAISE EXCEPTION 'المطلوب غير موجود'; END IF;
  PERFORM wb_card_gate(q.item_id);
  SELECT * INTO g FROM wb_project_phases WHERE id = q.phase_id AND item_id = q.item_id FOR UPDATE;       -- البوابة أولاً كما في الكتابة، ثم المطلوب
  SELECT * INTO q2 FROM wb_card_reqs WHERE id = q.id FOR UPDATE;                                         -- مكتبان معاً يتتابعان، والإرسال من الرابط ينتظر
  IF q2.id IS NULL OR q2.deleted_at IS NOT NULL OR (q2.item_id, q2.kind) IS DISTINCT FROM (q.item_id, q.kind) OR q2.phase_id IS DISTINCT FROM q.phase_id THEN
    RAISE EXCEPTION 'تغيّر المطلوب. حدّث الصفحة' USING HINT = 'stale'; END IF;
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
  IF g.end_date IS NOT NULL THEN
    SELECT * INTO m FROM wb_card_gate_memo WHERE phase_id = g.id;
    IF m.phase_id IS NULL OR (m.set_start, m.set_end) IS DISTINCT FROM (g.start_date, g.end_date) THEN   -- أول يوم يؤكد، أو عُدّلت الخطة بعد آخر يوم: موعدها الآن هو الأصل
      m := ROW(g.id, g.start_date, g.end_date, g.start_date, g.end_date, now()); END IF;
  END IF;
  why := CASE WHEN g.id IS NULL THEN 'no_gate' WHEN g.status = 'completed' THEN 'done' WHEN g.end_date IS NULL THEN 'no_dates'
              WHEN d >= date_trunc('month', coalesce(m.orig_start, m.orig_end))::date AND d < (date_trunc('month', m.orig_end) + interval '1 month')::date THEN 'fixed' ELSE 'outside' END;
  back := jsonb_build_object('kind', 'dates', 'req', q.id, 'entry', p_pick);
  UPDATE wb_card_entries SET state = CASE WHEN id = p_pick THEN 'confirmed' ELSE 'unchosen' END, decided_by = auth.uid(), decided_at = now() WHERE req_id = q.id AND state = 'proposed';
  IF why = 'fixed' THEN
    back := back || jsonb_build_object('gate', g.id, 'start', g.start_date, 'end', g.end_date);
    m.since := least(m.since, now());      -- now() بداية المعاملة: من بدأ قبل مكتب آخر وانتظر بعده يُحسب يومه أيضاً
    INSERT INTO wb_card_gate_memo SELECT m.* ON CONFLICT (phase_id) DO UPDATE SET orig_start = EXCLUDED.orig_start, orig_end = EXCLUDED.orig_end, set_start = EXCLUDED.set_start, set_end = EXCLUDED.set_end, since = EXCLUDED.since;
    SELECT c.s, c.e INTO v_s, v_e FROM wb_card_gate_calc(g.id) c;
    UPDATE wb_project_phases SET start_date = v_s, end_date = v_e, updated_at = now() WHERE id = g.id AND (start_date, end_date) IS DISTINCT FROM (v_s, v_e);
    UPDATE wb_card_gate_memo SET set_start = v_s, set_end = v_e WHERE phase_id = g.id;
  END IF;
  RETURN jsonb_build_object('ok', true, 'on', d, 'why', why, 'gate', g.id, 'undo', back) || CASE WHEN why = 'fixed' THEN jsonb_build_object('gate_on', v_e) ELSE '{}' END;
END $$;

/* «تأكيد» الإجابات (وقت ومكان، وثائق، قرار، تاريخ، نص، علامة، قائمة) أو إعادة واحدة منها بسبب.
   p_rows: [{ entry, seen: { name, on, text, time, choice, org } }] من مطلوب واحد، وseen كما ظهر على الشاشة بلا الفارغ */
CREATE OR REPLACE FUNCTION public.wb_card_decide(p_rows jsonb, p_reason text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE ids text[]; q wb_card_reqs; q2 wb_card_reqs; e wb_card_entries; x jsonb; done text[]; r text := wb_card_text(p_reason, 300, 'السبب');
BEGIN
  IF jsonb_typeof(p_rows) = 'array' THEN SELECT array_agg(DISTINCT y ->> 'entry') INTO ids FROM jsonb_array_elements(p_rows) y; END IF;
  SELECT * INTO q FROM wb_card_reqs WHERE id = (SELECT min(z.req_id) FROM wb_card_entries z WHERE z.id = ANY (ids));
  IF q.id IS NOT NULL THEN PERFORM wb_card_gate(q.item_id); END IF;
  SELECT * INTO q2 FROM wb_card_reqs WHERE id = q.id FOR UPDATE;                     -- المطلوب ثم السطور، كما في الكتابة
  IF q2.id IS NULL OR q2.deleted_at IS NOT NULL OR (q2.item_id, q2.kind) IS DISTINCT FROM (q.item_id, q.kind) OR q2.kind IN ('members', 'dates')
     OR jsonb_array_length(p_rows) > 60 OR cardinality(ids) <> jsonb_array_length(p_rows) THEN RAISE EXCEPTION 'تغيّر المطلوب. حدّث الصفحة' USING HINT = 'stale'; END IF;
  IF p_reason IS NOT NULL AND r IS NULL THEN RAISE EXCEPTION 'اكتب سبب الإعادة'; END IF;
  IF r IS NOT NULL AND cardinality(ids) <> 1 THEN RAISE EXCEPTION 'أعد إجابة واحدة في المرة' USING HINT = 'invalid'; END IF;
  PERFORM 1 FROM wb_card_entries WHERE id = ANY (ids) ORDER BY id FOR UPDATE;
  FOR x IN SELECT y FROM jsonb_array_elements(p_rows) y LOOP
    SELECT * INTO e FROM wb_card_entries WHERE id = x ->> 'entry' AND req_id = q.id AND state = 'recorded';
    IF e.id IS NULL OR jsonb_strip_nulls(jsonb_build_object('name', e.name, 'on', e.value_on, 'text', e.value_text, 'time', e.time_text, 'choice', e.choice, 'org', e.org))
         IS DISTINCT FROM jsonb_strip_nulls(x -> 'seen') THEN RAISE EXCEPTION 'تغيّر المطلوب. حدّث الصفحة' USING HINT = 'stale'; END IF;
    IF r IS NULL AND e.choice = 'waiting' THEN RAISE EXCEPTION 'لم يُقرَّر بعد، فلا يؤكد' USING HINT = 'invalid'; END IF;
  END LOOP;
  IF r IS NOT NULL THEN   -- ok_at يبقى: «تراجع» عن الإعادة يعيد «أكّده المكتب»، وأي كتابة بعدها تمحوه
    UPDATE wb_card_entries SET state = 'returned', reason = r, decided_by = auth.uid(), decided_at = now() WHERE id = e.id;
    RETURN jsonb_build_object('kind', 'entry_return', 'entry', e.id, 'state', 'recorded');
  END IF;
  WITH u AS (UPDATE wb_card_entries SET ok_at = now(), decided_by = auth.uid(), decided_at = now() WHERE id = ANY (ids) AND ok_at IS NULL RETURNING id)
  SELECT coalesce(array_agg(u.id ORDER BY u.id), '{}') INTO done FROM u;
  RETURN jsonb_build_object('kind', 'decide', 'rows', to_jsonb(done));
END $$;

/* رأس البطاقة وما يُعرض فيها: الشريك، وتُعاد في، واليوم المقترح لكل موعد، وعدد المقاعد لكل قائمة أعضاء. يعيد كائن «تراجع».
   p_back: تراجع، فالقيم كانت موجودة ولا يُفحص أنها مضت */
CREATE OR REPLACE FUNCTION public.wb_card_head(p_item text, p_patch jsonb, p_seen jsonb, p_back boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  today date := (now() AT TIME ZONE 'Asia/Riyadh')::date; stale CONSTANT text := 'تغيّر المطلوب. حدّث الصفحة';
  i wb_items; q wb_card_reqs; k text; v_set jsonb := '{}'; v_was jsonb := '{}'; t text; d date; n int; n0 int; full_n int;
  off jsonb := coalesce(nullif(p_patch -> 'offers', 'null'), '{}'); sts jsonb := coalesce(nullif(p_patch -> 'seats', 'null'), '{}');
  off_s jsonb := coalesce(nullif(p_seen -> 'offers', 'null'), '{}'); sts_s jsonb := coalesce(nullif(p_seen -> 'seats', 'null'), '{}');
BEGIN
  PERFORM wb_card_gate(p_item);
  -- NO KEY: إرسال جارٍ يمسك مفتاح العمل وينتظر المطلوب، فلا يتشابكان
  SELECT * INTO i FROM wb_items WHERE id = p_item AND card_type IS NOT NULL AND is_active AND deleted_at IS NULL AND archived_at IS NULL FOR NO KEY UPDATE;
  IF i.id IS NULL THEN RAISE EXCEPTION 'البطاقة غير موجودة'; END IF;
  IF jsonb_typeof(p_patch) IS DISTINCT FROM 'object' OR jsonb_typeof(p_seen) IS DISTINCT FROM 'object' OR p_patch - ARRAY['partner', 'return_on', 'offers', 'seats'] <> '{}'
     OR p_patch ? 'partner' <> (p_seen ? 'partner') OR p_patch ? 'return_on' <> (p_seen ? 'return_on')
     OR off - ARRAY(SELECT jsonb_object_keys(off_s)) <> '{}' OR off_s - ARRAY(SELECT jsonb_object_keys(off)) <> '{}'
     OR sts - ARRAY(SELECT jsonb_object_keys(sts_s)) <> '{}' OR sts_s - ARRAY(SELECT jsonb_object_keys(sts)) <> '{}' THEN RAISE EXCEPTION '%', stale USING HINT = 'stale'; END IF;

  IF p_patch ? 'partner' THEN
    IF nullif(p_seen ->> 'partner', '') IS DISTINCT FROM i.card_partner THEN RAISE EXCEPTION '%', stale USING HINT = 'stale'; END IF;
    t := wb_card_text(p_patch ->> 'partner', 80, 'الشريك أو الجهة');
    v_set := v_set || jsonb_build_object('partner', t); v_was := v_was || jsonb_build_object('partner', i.card_partner); i.card_partner := t;
  END IF;
  IF p_patch ? 'return_on' THEN
    IF nullif(p_seen ->> 'return_on', '')::date IS DISTINCT FROM i.card_return_on THEN RAISE EXCEPTION '%', stale USING HINT = 'stale'; END IF;
    d := nullif(p_patch ->> 'return_on', '')::date;
    IF d < today AND NOT p_back THEN RAISE EXCEPTION 'يوم الإعادة مضى. اختر يوماً قادماً' USING HINT = 'invalid'; END IF;
    IF d > '2035-12-31' THEN RAISE EXCEPTION 'راجع سنة يوم الإعادة' USING HINT = 'invalid'; END IF;
    v_set := v_set || jsonb_build_object('return_on', d); v_was := v_was || jsonb_build_object('return_on', i.card_return_on); i.card_return_on := d;
  END IF;
  IF p_patch ? 'partner' OR p_patch ? 'return_on' THEN UPDATE wb_items SET card_partner = i.card_partner, card_return_on = i.card_return_on, updated_at = now() WHERE id = i.id; END IF;

  IF p_patch ? 'offers' THEN v_set := v_set || '{"offers":{}}'; v_was := v_was || '{"offers":{}}'; END IF;
  IF p_patch ? 'seats' THEN v_set := v_set || '{"seats":{}}'; v_was := v_was || '{"seats":{}}'; END IF;
  FOR k IN SELECT jsonb_object_keys(off || sts) ORDER BY 1 LOOP
    -- الدالة تتجاوز سياسات الصفوف، فهذا وحده حارسها: المطلوب من هذه البطاقة
    SELECT * INTO q FROM wb_card_reqs WHERE id = k FOR UPDATE;
    IF q.id IS NULL OR q.item_id <> p_item OR q.deleted_at IS NOT NULL OR (off ? k AND q.kind <> 'dates') OR (sts ? k AND q.kind <> 'members') THEN RAISE EXCEPTION '%', stale USING HINT = 'stale'; END IF;
    IF off ? k THEN
      IF EXISTS (SELECT 1 FROM wb_card_entries WHERE req_id = k AND state = 'confirmed') THEN RAISE EXCEPTION 'اختير يوم من قبل. حدّث الصفحة' USING HINT = 'stale'; END IF;
      IF nullif(off_s ->> k, '')::date IS DISTINCT FROM q.offer_on THEN RAISE EXCEPTION '%', stale USING HINT = 'stale'; END IF;
      d := nullif(off ->> k, '')::date;
      IF d < today AND NOT p_back THEN RAISE EXCEPTION 'اليوم المقترح مضى. اختر يوماً قادماً' USING HINT = 'invalid'; END IF;
      IF d > '2035-12-31' THEN RAISE EXCEPTION 'راجع سنة اليوم المقترح' USING HINT = 'invalid'; END IF;
      v_set := jsonb_set(v_set, ARRAY['offers', k], coalesce(to_jsonb(d), 'null')); v_was := jsonb_set(v_was, ARRAY['offers', k], coalesce(to_jsonb(q.offer_on), 'null'));
      UPDATE wb_card_reqs SET offer_on = d WHERE id = k;
    ELSE
      full_n := (SELECT s.needed FROM wb_card_seats(q.council_id) s);
      n0 := coalesce(q.needed::int, full_n, 6); n := nullif(sts ->> k, '')::int;
      IF coalesce(nullif(sts_s ->> k, '')::int, full_n, 6) <> n0 THEN RAISE EXCEPTION '%', stale USING HINT = 'stale'; END IF;
      IF coalesce(n, full_n, 6) = n0 THEN n := q.needed;                                  -- لم يتغير: لا يُرفض، فلا يضيع معه ما غيّره في الرأس
      ELSE
        IF full_n IS NOT NULL AND NOT coalesce(wb_can_see_council(q.council_id), false) THEN RAISE EXCEPTION 'المجلس الحالي لهذه القائمة خارج صلاحيتك، فلا تغيّره' USING ERRCODE = '42501'; END IF;
        IF n NOT BETWEEN 1 AND 30 THEN RAISE EXCEPTION 'عدد المقاعد بين 1 و30' USING HINT = 'invalid'; END IF;
        IF n > full_n AND NOT p_back THEN
          RAISE EXCEPTION 'للمجلس %. غيّر عددها من صفحة المجلس', CASE WHEN full_n = 1 THEN 'مقعد واحد' WHEN full_n = 2 THEN 'مقعدان' WHEN full_n <= 10 THEN full_n || ' مقاعد' ELSE full_n || ' مقعداً' END USING HINT = 'invalid'; END IF;
        -- قائمة تعدّ المجلس كله: إنقاصها يُخرج من العدّ مقعداً شُغل من خارجها. والجزئية لم تعدّه من قبل
        IF n < full_n AND n0 >= full_n AND NOT p_back AND EXISTS (SELECT 1 FROM wb_council_seats s JOIN wb_individuals p ON p.id = s.individual_id AND p.deleted_at IS NULL
             WHERE s.council_id = q.council_id AND s.deleted_at IS NULL AND s.status <> 'vacant' AND s.seat_no <= full_n
               AND NOT EXISTS (SELECT 1 FROM wb_card_entries z WHERE z.req_id = k AND z.state = 'confirmed' AND z.seat_id = s.id)) THEN
          RAISE EXCEPTION 'في المجلس مقاعد من خارج هذه القائمة. غيّر عددها من صفحة المجلس' USING HINT = 'invalid'; END IF;
      END IF;
      IF n = coalesce(full_n, 6) THEN n := NULL; END IF;                                  -- عدد المجلس نفسه: يبقى العدّ على مقاعده كلها
      v_set := jsonb_set(v_set, ARRAY['seats', k], coalesce(to_jsonb(n), 'null')); v_was := jsonb_set(v_was, ARRAY['seats', k], coalesce(to_jsonb(q.needed), 'null'));
      UPDATE wb_card_reqs SET needed = n WHERE id = k;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('kind', 'head', 'item', p_item, 'set', v_set, 'was', v_was);
END $$;
CREATE OR REPLACE FUNCTION public.wb_card_edit(p_item text, p_patch jsonb, p_seen jsonb)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$ SELECT public.wb_card_head(p_item, p_patch, p_seen, false); $$;

/* الأعضاء: التأكيد والإعادة كما في v6_118، ومعهما مقارنة الجهة والجواب إن أرسلتهما الشاشة (org وstage؛ الفارغ قيمة، والغائب لا يُقارن).
   p_seen في الإعادة للاسم كما كان، والجديد p_seen_more: { org, stage } */
CREATE OR REPLACE FUNCTION public.wb_card_members(p_req text, p_rows jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE q wb_card_reqs; r record; res jsonb; rest jsonb; out_rows jsonb := '[]'; gone int[] := '{}'; n int := 0;
BEGIN
  SELECT * INTO q FROM wb_card_reqs WHERE id = p_req AND kind = 'members' AND deleted_at IS NULL;
  IF q.id IS NULL OR jsonb_typeof(p_rows) IS DISTINCT FROM 'array' OR jsonb_array_length(p_rows) > 40 THEN RETURN wb_card_members_118(p_req, p_rows); END IF;
  PERFORM wb_card_gate(q.item_id);
  PERFORM 1 FROM wb_councils WHERE id = q.council_id FOR UPDATE;      -- المجلس كما في v6_118، ثم المطلوب ثم السطور كما في الكتابة، فلا يتشابك إرسال وتأكيد
  PERFORM 1 FROM wb_card_reqs WHERE id = q.id FOR UPDATE;
  PERFORM 1 FROM wb_card_entries WHERE req_id = q.id AND id IN (SELECT x ->> 'entry' FROM jsonb_array_elements(p_rows) x) ORDER BY id FOR UPDATE;
  SELECT coalesce(array_agg(z.o::int), '{}') INTO gone FROM jsonb_array_elements(p_rows) WITH ORDINALITY z(x, o) JOIN wb_card_entries e ON e.id = z.x ->> 'entry' AND e.req_id = q.id
   WHERE (z.x ? 'org' AND nullif(z.x ->> 'org', '') IS DISTINCT FROM e.org) OR (z.x ? 'stage' AND nullif(z.x ->> 'stage', '') IS DISTINCT FROM e.stage);
  SELECT coalesce(jsonb_agg(z.x ORDER BY z.o), '[]') INTO rest FROM jsonb_array_elements(p_rows) WITH ORDINALITY z(x, o) WHERE z.o <> ALL (gone);
  res := wb_card_members_118(p_req, rest);
  IF gone = '{}' OR NOT (res ->> 'ok')::boolean THEN RETURN res; END IF;
  FOR r IN SELECT z.x, z.o FROM jsonb_array_elements(p_rows) WITH ORDINALITY z(x, o) ORDER BY z.o LOOP      -- النتائج بترتيب ما أُرسل
    IF r.o = ANY (gone) THEN out_rows := out_rows || jsonb_build_object('entry', r.x ->> 'entry', 'ok', false, 'code', 'gone');
    ELSE out_rows := out_rows || (res -> 'rows' -> n); n := n + 1; END IF;
  END LOOP;
  RETURN res || jsonb_build_object('rows', out_rows);
END $$;
CREATE OR REPLACE FUNCTION public.wb_card_return(p_entry text, p_reason text, p_seen text, p_seen_more jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE e wb_card_entries;
BEGIN
  IF p_seen_more IS NOT NULL THEN
    SELECT * INTO e FROM wb_card_entries WHERE id = p_entry FOR UPDATE;
    IF e.id IS NOT NULL THEN PERFORM wb_card_gate(e.item_id); END IF;
    IF e.id IS NOT NULL AND ((p_seen_more ? 'org' AND nullif(p_seen_more ->> 'org', '') IS DISTINCT FROM e.org) OR (p_seen_more ? 'stage' AND nullif(p_seen_more ->> 'stage', '') IS DISTINCT FROM e.stage)) THEN
      RAISE EXCEPTION 'تغيّر المطلوب. حدّث الصفحة' USING HINT = 'stale'; END IF;
  END IF;
  RETURN wb_card_return_118(p_entry, p_reason, p_seen);
END $$;

/* «تراجع»: ما في v6_118، ومعه decide وhead. وdates من الذاكرة لا من التواريخ التي في p، فتعود كما كانت قبل ذلك التأكيد أياً كان الترتيب */
CREATE OR REPLACE FUNCTION public.wb_card_undo(p jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE q wb_card_reqs; q2 wb_card_reqs; g wb_project_phases; m wb_card_gate_memo; b record; e wb_card_entries; ids text[]; n int;
BEGIN
  IF p ->> 'kind' = 'head' THEN PERFORM wb_card_head(p ->> 'item', p -> 'was', p -> 'set', true); RETURN; END IF;
  IF p ->> 'kind' = 'decide' THEN
    IF jsonb_typeof(p -> 'rows') = 'array' THEN SELECT array_agg(DISTINCT x) INTO ids FROM jsonb_array_elements_text(p -> 'rows') x; END IF;
    IF ids IS NULL THEN RAISE EXCEPTION 'لا شيء للتراجع عنه'; END IF;
    PERFORM wb_card_gate(z.item_id) FROM (SELECT DISTINCT x.item_id FROM wb_card_entries x WHERE x.id = ANY (ids)) z;
    PERFORM 1 FROM wb_card_reqs WHERE id IN (SELECT x.req_id FROM wb_card_entries x WHERE x.id = ANY (ids)) ORDER BY id FOR UPDATE;
    UPDATE wb_card_entries SET ok_at = NULL, decided_by = NULL, decided_at = NULL
     WHERE id = ANY (ids) AND state = 'recorded' AND ok_at IS NOT NULL AND decided_by = auth.uid() AND decided_at >= now() - interval '1 hour';
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n <> cardinality(ids) THEN RAISE EXCEPTION 'تغيّر السطر بعد فعلك'; END IF;      -- كلها أو لا شيء
    RETURN;
  END IF;
  IF p ->> 'kind' = 'members' AND jsonb_typeof(p -> 'rows') = 'array' THEN      -- المطلوب قبل السطور هنا أيضاً
    PERFORM 1 FROM wb_card_reqs WHERE id IN (SELECT x.req_id FROM wb_card_entries x JOIN jsonb_array_elements(p -> 'rows') y ON y ->> 'entry' = x.id) ORDER BY id FOR UPDATE; END IF;
  IF p ->> 'kind' IS DISTINCT FROM 'dates' THEN PERFORM wb_card_undo_118(p); RETURN; END IF;

  SELECT * INTO q FROM wb_card_reqs WHERE id = p ->> 'req' AND kind = 'dates' AND deleted_at IS NULL;
  IF q.id IS NULL THEN RAISE EXCEPTION 'المطلوب غير موجود'; END IF;
  PERFORM wb_card_gate(q.item_id);
  SELECT * INTO g FROM wb_project_phases WHERE id = q.phase_id AND item_id = q.item_id FOR UPDATE;
  SELECT * INTO q2 FROM wb_card_reqs WHERE id = q.id FOR UPDATE;
  IF q2.id IS NULL OR q2.deleted_at IS NOT NULL OR (q2.item_id, q2.kind) IS DISTINCT FROM (q.item_id, q.kind) OR q2.phase_id IS DISTINCT FROM q.phase_id
     OR (p ->> 'gate' IS NOT NULL AND p ->> 'gate' IS DISTINCT FROM q2.phase_id) THEN RAISE EXCEPTION 'تغيّر المطلوب. حدّث الصفحة' USING HINT = 'stale'; END IF;
  SELECT * INTO e FROM wb_card_entries WHERE id = p ->> 'entry' AND req_id = q.id FOR UPDATE;
  IF e.id IS NULL OR e.state <> 'confirmed' OR e.decided_by IS DISTINCT FROM auth.uid() OR e.decided_at < now() - interval '1 hour' THEN RAISE EXCEPTION 'تغيّر اختيار اليوم بعد فعلك'; END IF;
  SELECT * INTO m FROM wb_card_gate_memo WHERE phase_id = g.id;
  IF m.phase_id IS NULL THEN
    IF p ->> 'gate' IS NOT NULL THEN RAISE EXCEPTION 'تغيّرت البوابة بعد فعلك، فلا يمكن التراجع من هنا'; END IF;
  ELSE
    SELECT * INTO b FROM wb_card_gate_calc(g.id, e.id);
    -- يوم لم يُحسب على البوابة (خارج الأشهر، أو قبل تعديل الخطة) لا يحرّكها برجوعه
    IF b.its AND (b.s, b.e) IS DISTINCT FROM (m.set_start, m.set_end) THEN
      IF g.status = 'completed' OR (g.start_date, g.end_date) IS DISTINCT FROM (m.set_start, m.set_end) THEN RAISE EXCEPTION 'تغيّرت البوابة بعد فعلك، فلا يمكن التراجع من هنا'; END IF;
      UPDATE wb_project_phases SET start_date = b.s, end_date = b.e, updated_at = now() WHERE id = g.id;
      UPDATE wb_card_gate_memo SET set_start = b.s, set_end = b.e WHERE phase_id = g.id;
    END IF;
    IF b.n = 0 THEN DELETE FROM wb_card_gate_memo WHERE phase_id = g.id; END IF;           -- لم يبقَ يوم: البوابة على أصلها
  END IF;
  UPDATE wb_card_entries SET state = 'proposed', decided_by = NULL, decided_at = NULL WHERE req_id = q.id AND (id = e.id OR (state = 'unchosen' AND decided_at = e.decided_at));
END $$;

/* من اعتذر لا يُؤكد: تقف الدفعة كلها ويُذكر اسمه */
CREATE OR REPLACE FUNCTION public.wb_card_declined()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'اعتذر %، فلا يؤكد. حدّث الصفحة', OLD.name USING HINT = 'invalid';
END $$;
DROP TRIGGER IF EXISTS trg_wb_card_declined ON public.wb_card_entries;
CREATE TRIGGER trg_wb_card_declined BEFORE UPDATE OF state ON public.wb_card_entries
  FOR EACH ROW WHEN (OLD.state = 'proposed' AND NEW.state = 'confirmed' AND OLD.stage = 'declined') EXECUTE FUNCTION public.wb_card_declined();

REVOKE ALL ON FUNCTION public.wb_card_write(text, text, text, jsonb, uuid), public.wb_card_view(text), public.wb_card_dates(text, jsonb, text, text), public.wb_card_undo(jsonb),
  public.wb_card_write_118(text, text, text, jsonb, uuid), public.wb_card_view_118(text), public.wb_card_dates_118(text, jsonb, text, text), public.wb_card_undo_118(jsonb),
  public.wb_card_members(text, jsonb), public.wb_card_return(text, text, text, jsonb), public.wb_card_members_118(text, jsonb), public.wb_card_return_118(text, text, text),
  public.wb_card_decide(jsonb, text), public.wb_card_edit(text, jsonb, jsonb), public.wb_card_head(text, jsonb, jsonb, boolean), public.wb_card_gate_calc(text, text), public.wb_card_declined() FROM public, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.wb_card_dates(text, jsonb, text, text), public.wb_card_undo(jsonb), public.wb_card_decide(jsonb, text), public.wb_card_edit(text, jsonb, jsonb),
  public.wb_card_members(text, jsonb), public.wb_card_return(text, text, text, jsonb) TO authenticated;

-- ─── 5) البوابات التي ثبّتتها أيام أُكّدت بـv6_118: أصلها من سجل المنصة. لا يتحرك هنا موعد بوابة ───
-- رجوعاً في السجل من موعدها الآن: ما كتبه تأكيد يوم قائم يُطوى، وتأكيد تبعه تراجعه يُتخطى، وما عداهما تعديل خطة يقف عنده.
DO $$ DECLARE g record; a record; z record; m wb_card_gate_memo; v_s date; v_e date; t timestamptz; lim bigint; BEGIN
  IF current_setting('mw.card119_first', true) IS DISTINCT FROM 'true' THEN RETURN; END IF;
  FOR g IN SELECT p.id, p.item_id, p.start_date, p.end_date FROM wb_project_phases p WHERE p.end_date IS NOT NULL
             AND (EXISTS (SELECT 1 FROM wb_card_gate_memo x WHERE x.phase_id = p.id) OR EXISTS (SELECT 1 FROM wb_card_reqs r JOIN wb_card_entries x ON x.req_id = r.id WHERE r.phase_id = p.id AND r.item_id = p.item_id AND r.kind = 'dates' AND x.state = 'confirmed')) LOOP
    v_s := g.start_date; v_e := g.end_date; t := '-infinity'; lim := 9223372036854775807;
    SELECT * INTO m FROM wb_card_gate_memo WHERE phase_id = g.id;       -- ذاكرة أبقاها تراجع سابق
    LOOP
      IF (m.set_start, m.set_end) IS NOT DISTINCT FROM (v_s, v_e) THEN v_s := m.orig_start; v_e := m.orig_end; t := m.since; EXIT; END IF;
      SELECT l.id, l.at, l.old_row AS o, l.new_row AS w INTO a FROM wb_audit l
       WHERE l.table_name = 'wb_project_phases' AND l.row_id = wb_audit_rid(g.id) AND l.action = 'UPDATE' AND l.id < lim AND l.new_row ?| ARRAY['start_date', 'end_date']
         AND (l.old_row -> 'start_date', l.old_row -> 'end_date') IS DISTINCT FROM (l.new_row -> 'start_date', l.new_row -> 'end_date') ORDER BY l.id DESC LIMIT 1;
      EXIT WHEN NOT FOUND;
      IF EXISTS (SELECT 1 FROM wb_card_reqs r JOIN wb_card_entries x ON x.req_id = r.id WHERE r.phase_id = g.id AND r.item_id = g.item_id AND r.kind = 'dates' AND x.state = 'confirmed' AND x.decided_at = a.at AND x.value_on = v_e) THEN
        IF a.o ? 'start_date' THEN v_s := (a.o ->> 'start_date')::date; END IF;
        IF a.o ? 'end_date' THEN v_e := (a.o ->> 'end_date')::date; END IF;
        lim := a.id; CONTINUE;
      END IF;
      SELECT l.id INTO z FROM wb_audit l
       WHERE l.table_name = 'wb_project_phases' AND l.row_id = wb_audit_rid(g.id) AND l.action = 'UPDATE' AND l.id < a.id
         AND (l.old_row -> 'start_date', l.old_row -> 'end_date', l.new_row -> 'start_date', l.new_row -> 'end_date') IS NOT DISTINCT FROM (a.w -> 'start_date', a.w -> 'end_date', a.o -> 'start_date', a.o -> 'end_date')
         AND EXISTS (SELECT 1 FROM wb_card_reqs r JOIN wb_card_entries x ON x.req_id = r.id WHERE r.phase_id = g.id AND r.item_id = g.item_id AND r.kind = 'dates' AND x.value_on = coalesce((l.new_row ->> 'end_date')::date, v_e)) ORDER BY l.id DESC LIMIT 1;
      IF NOT FOUND THEN t := a.at; EXIT; END IF;
      lim := z.id;
    END LOOP;
    DELETE FROM wb_card_gate_memo WHERE phase_id = g.id;
    CONTINUE WHEN v_e IS NULL;
    INSERT INTO wb_card_gate_memo VALUES (g.id, v_s, v_e, g.start_date, g.end_date, t);
    -- تبقى إن كان موعد البوابة الآن يوماً مؤكداً يُحسب
    DELETE FROM wb_card_gate_memo d WHERE d.phase_id = g.id AND NOT EXISTS (SELECT 1 FROM wb_card_reqs r JOIN wb_card_entries x ON x.req_id = r.id AND x.state = 'confirmed' AND x.value_on = g.end_date
       WHERE r.phase_id = g.id AND r.item_id = g.item_id AND r.deleted_at IS NULL AND (SELECT c.its FROM wb_card_gate_calc(g.id, x.id) c));
  END LOOP;
END $$;

-- ─── 6) البطاقات القائمة: رأس وقسمان بلا إدخال يدوي. المسؤول من الأساسي، والشريك وتُعاد في يبقيان فارغين (الصفحة تشتقهما) ───
ALTER TABLE public.wb_card_reqs DISABLE TRIGGER trg_wb_card_req_lock;      -- يرفض تغيير نوع ما سُجّل فيه، وهنا يعود نوع ما حوّله التراجع
DO $$ DECLARE today date := (now() AT TIME ZONE 'Asia/Riyadh')::date; a int; b int; BEGIN
  IF current_setting('mw.card119_first', true) IS DISTINCT FROM 'true' THEN RETURN; END IF;
  -- اليوم المقترح: يوم البوابة في الخطة (من الذاكرة إن ثبّتها يوم مؤكد) إن كان يوماً محدداً قادماً ولم يقترح أحد بعد. والشهر كاملاً لا يُعرض آخره يوماً، ولا يوم مجلس آخر
  UPDATE wb_card_reqs r SET offer_on = o.e
    FROM wb_items i, (SELECT g.id, g.item_id, CASE WHEN m.phase_id IS NULL THEN g.start_date ELSE m.orig_start END AS s, coalesce(m.orig_end, g.end_date) AS e FROM wb_project_phases g LEFT JOIN wb_card_gate_memo m ON m.phase_id = g.id
       WHERE g.status <> 'completed' AND (m.phase_id IS NOT NULL OR NOT EXISTS (SELECT 1 FROM wb_card_reqs z JOIN wb_card_entries x ON x.req_id = z.id
         WHERE z.phase_id = g.id AND z.item_id = g.item_id AND z.kind = 'dates' AND x.state = 'confirmed' AND x.value_on = g.end_date))) o
   WHERE o.id = r.phase_id AND o.item_id = r.item_id AND i.id = r.item_id AND r.kind = 'dates' AND r.deleted_at IS NULL AND r.offer_on IS NULL
     AND i.card_type IS NOT NULL AND i.is_active AND i.deleted_at IS NULL AND i.archived_at IS NULL AND o.e BETWEEN today AND '2035-12-31'
     AND NOT (extract(day FROM coalesce(o.s, date_trunc('month', o.e))) = 1 AND extract(day FROM o.e + 1) = 1)
     AND NOT EXISTS (SELECT 1 FROM wb_card_entries e WHERE e.req_id = r.id AND e.state IN ('proposed', 'returned', 'confirmed'));
  GET DIAGNOSTICS a = ROW_COUNT;
  -- «الوقت والمكان» و«الوثائق» لكل بطاقة فيها أعضاء، إلا مجلساً انعقد. وما حوّله التراجع إلى نص يعود نوعه
  UPDATE wb_card_reqs SET kind = CASE WHEN id LIKE 'c119-place-%' THEN 'place' ELSE 'docs' END WHERE kind = 'text' AND (id LIKE 'c119-place-%' OR id LIKE 'c119-docs-%');
  INSERT INTO wb_card_reqs (id, item_id, phase_id, kind, title, sort_order, import_batch)
  SELECT 'c119-' || k.kind || '-' || i.id, i.id, g.id, k.kind, k.title, CASE k.kind WHEN 'place' THEN h.sort_order ELSE mb.sort_order END, 'v6_119'
    FROM wb_items i
    JOIN LATERAL (SELECT r.sort_order FROM wb_card_reqs r WHERE r.item_id = i.id AND r.kind = 'members' AND r.deleted_at IS NULL ORDER BY r.sort_order, r.created_at, r.id LIMIT 1) mb ON true
    JOIN LATERAL (SELECT r.id, r.phase_id, r.sort_order FROM wb_card_reqs r WHERE r.item_id = i.id AND r.kind IN ('dates', 'members') AND r.deleted_at IS NULL
                   ORDER BY r.kind = 'dates' DESC, r.sort_order, r.created_at, r.id LIMIT 1) h ON true
    LEFT JOIN wb_project_phases g ON g.id = h.phase_id AND g.item_id = i.id
    CROSS JOIN (VALUES ('place', 'الوقت والمكان'), ('docs', 'الوثائق')) k(kind, title)
   WHERE i.card_type IS NOT NULL AND i.is_active AND i.deleted_at IS NULL AND i.archived_at IS NULL AND g.status IS DISTINCT FROM 'completed'
     AND NOT EXISTS (SELECT 1 FROM wb_card_reqs x WHERE x.item_id = i.id AND x.kind = k.kind AND x.deleted_at IS NULL)
     AND NOT EXISTS (SELECT 1 FROM wb_card_entries e WHERE e.req_id = h.id AND e.state = 'confirmed' AND e.value_on < today)
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS b = ROW_COUNT;
  RAISE NOTICE 'v6_119: يوم مقترح في % موعد، و% قسم جديد (الوقت والمكان، الوثائق)', a, b;
END $$;
ALTER TABLE public.wb_card_reqs ENABLE TRIGGER trg_wb_card_req_lock;

NOTIFY pgrst, 'reload schema';
COMMIT;

-- التحقق: صف واحد، وكل خانة true (وهو نفسه docs/sql/v6_119_verify.sql)
SELECT
  (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND (table_name, column_name) IN
     (('wb_card_entries','org'),('wb_card_entries','time_text'),('wb_card_entries','choice'),('wb_card_entries','offer_seen'),('wb_card_entries','ok_at'),
      ('wb_card_updates','blocker_from'),('wb_card_reqs','offer_on'),('wb_items','card_partner'),('wb_items','card_return_on'))) = 9 AS columns_ok,
  EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.wb_card_reqs'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%''place''%''docs''%')
    AND EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.wb_card_entries'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%stage%''agreed''%''declined''%') AS kinds_ok,
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.wb_card_gate_memo'::regclass)
    AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'wb_card_gate_memo')
    AND NOT has_table_privilege('anon', 'public.wb_card_gate_memo', 'SELECT') AND NOT has_table_privilege('authenticated', 'public.wb_card_gate_memo', 'SELECT')
    AND NOT has_table_privilege('service_role', 'public.wb_card_gate_memo', 'SELECT')
    AND NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'wb_card_gate_memo')
    AND NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.wb_card_gate_memo'::regclass AND tgname = 'wb_audit_trg') AS memo_closed,
  (SELECT bool_and(has_function_privilege('authenticated', f, 'EXECUTE') AND NOT has_function_privilege('anon', f, 'EXECUTE')) FROM unnest(ARRAY[
     'public.wb_card_decide(jsonb,text)', 'public.wb_card_edit(text,jsonb,jsonb)', 'public.wb_card_dates(text,jsonb,text,text)', 'public.wb_card_undo(jsonb)',
     'public.wb_card_members(text,jsonb)', 'public.wb_card_return(text,text,text,jsonb)']) f)
    AND (SELECT NOT bool_or(has_function_privilege(r, f, 'EXECUTE')) FROM unnest(ARRAY['anon', 'authenticated', 'service_role']) r, unnest(ARRAY[
     'public.wb_card_write(text,text,text,jsonb,uuid)', 'public.wb_card_view(text)', 'public.wb_card_head(text,jsonb,jsonb,boolean)', 'public.wb_card_gate_calc(text,text)',
     'public.wb_card_write_118(text,text,text,jsonb,uuid)', 'public.wb_card_view_118(text)', 'public.wb_card_dates_118(text,jsonb,text,text)', 'public.wb_card_undo_118(jsonb)',
     'public.wb_card_members_118(text,jsonb)', 'public.wb_card_return_118(text,text,text)']) f)
    AND (SELECT count(*) FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname IN ('wb_card_members', 'wb_card_return', 'wb_card_dates', 'wb_card_undo', 'wb_card_decide', 'wb_card_edit')) = 6 AS functions_ok,
  (SELECT bool_and(has_function_privilege('service_role', f, 'EXECUTE') AND NOT has_function_privilege('authenticated', f, 'EXECUTE') AND NOT has_function_privilege('anon', f, 'EXECUTE'))
     FROM unnest(ARRAY['public.wb_card_open(text)', 'public.wb_card_send(text,jsonb)']) f) AS link_ok,
  (SELECT bool_and(position(k IN pg_get_functiondef('public.wb_card_view(text)'::regprocedure)) > 0) FROM unnest(ARRAY['''head''', '''offer''', '''key''']) k) AS view_ok,
  (SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal AND tgenabled <> 'D' AND tgname IN ('trg_wb_card_declined', 'trg_wb_card_req_lock')) = 2 AS triggers_ok,
  NOT EXISTS (SELECT 1 FROM public.wb_card_reqs r LEFT JOIN public.wb_project_phases g ON g.id = r.phase_id WHERE r.import_batch = 'v6_119' AND (r.kind NOT IN ('place', 'docs') OR g.item_id <> r.item_id))
    AND NOT EXISTS (SELECT 1 FROM public.wb_card_reqs WHERE import_batch = 'v6_119' AND deleted_at IS NULL GROUP BY item_id, kind HAVING count(*) > 1) AS sections_ok,
  NOT EXISTS (SELECT 1 FROM public.wb_card_gate_memo m LEFT JOIN public.wb_project_phases g ON g.id = m.phase_id WHERE m.set_end IS NULL OR g.id IS NULL) AS memo_ok,
  (SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename LIKE 'wb\_card\_%') = 10
    AND (NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime' AND NOT puballtables)
      OR (SELECT count(*) FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename LIKE 'wb\_card\_%') = 4) AS old_policies_ok;
