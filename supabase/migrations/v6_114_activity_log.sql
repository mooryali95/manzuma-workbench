-- ═══════════════════════════════════════════════════════════════
-- v6_114_activity_log.sql · «سجل المنصة»: من فعل ماذا ومتى وأين، للمالك وحده
-- آمن للتكرار (idempotent). معاملة واحدة. المتطلبات: v6_56b وv6_73c وv6_77 وv6_82 (wb_audit) وv6_107 (موطن العمل).
--
-- يوسّع wb_audit القائم ولا ينشئ سجلاً ثانياً. الصفوف القديمة والدوال القديمة بتواقيعها كما هي.
--  1) أعمدة: ev نوع الفعل، name اسم السجل، branch والكيان والمجلس والمحفظة والعمل لحظة الكتابة،
--     subject من يخصه الحدث، op العملية الواحدة، src المصدر، err رمز تعذّر التفاصيل.
--  2) wb_audit_row تكتب الحدث، وwb_audit_fill (قبل الإدراج) تشتق ما سبق وتخزّن الحقول المتغيّرة وحدها.
--     تعذّر الاشتقاق ← يبقى الحدث بلا تفاصيل وفيه err، ولا يُحذف. تعذّر الكتابة ← يزيد العدّاد wb_audit_lost وتحذير في سجل القاعدة.
--     في الحالتين كتابة المستخدم تمضي.
--  3) الخصوصية: عنوان مهمة غير المالك لا يُخزَّن أصلاً. عند القراءة: مهمة الغير غير المشتركة = من ومتى ونوع الفعل فقط.
--     خطّافان لـv6_115: wb_audit_shared_tasks() (المهام المشتركة الآن، وتعيد اليوم لا شيء)،
--     وwb_audit_people() (اسم الشخص من بريد حسابه، من wb_individuals إن كان فيه عمود email).
--     وبيانات التواصل والنصوص الطويلة (محضر، ملخص، ملفات) يُسجَّل أنها تغيّرت بلا قيمتها.
--  4) القراءة للمالك عبر أربع دوال فقط، وسُحبت القراءة المباشرة للجدول:
--     wb_audit_summary · wb_audit_lines · wb_audit_events · wb_audit_app_event (الأخيرة لأي مستخدم: دخول وتصدير).
--  5) الاحتفاظ: سنة للتغييرات اليومية. الدائم: القرارات وسؤال القرار وسحبه، والصلاحيات، والحذف، ودمج المجالس،
--     وما تعذّرت تفاصيله. تنظيف يومي إن وُجد pg_cron.
--     wb_audit_prune لم تعد تُستدعى من التطبيق، وحدّها الأدنى 365 يوماً.
--
-- التراجع (تبقى الصفوف المسجَّلة، ويعود السلوك السابق):
--   BEGIN;
--   DO $r$ DECLARE t text; BEGIN
--     FOR t IN SELECT c.relname FROM pg_trigger g JOIN pg_class c ON c.oid = g.tgrelid WHERE g.tgname = 'wb_audit_trg'
--       AND c.relname NOT IN ('wb_items','wb_concepts','wb_portfolios','wb_brands','wb_councils','wb_decisions',
--         'wb_council_access','wb_user_roles','wb_org_access','wb_invites','wb_baseline') LOOP
--       EXECUTE format('DROP TRIGGER wb_audit_trg ON public.%I', t); END LOOP;
--     IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
--       PERFORM cron.unschedule(jobname) FROM cron.job WHERE jobname = 'wb-audit-prune'; END IF; END $r$;
--   DROP TRIGGER IF EXISTS wb_audit_fill_trg ON public.wb_audit;
--   DROP FUNCTION IF EXISTS public.wb_audit_summary(jsonb), public.wb_audit_lines(jsonb,timestamptz,bigint,int),
--     public.wb_audit_events(jsonb,text,timestamptz,bigint,int), public.wb_audit_app_event(text,text,text,int),
--     public.wb_audit_card(public.wb_audit,boolean,int,jsonb), public.wb_audit_rows(jsonb), public.wb_audit_fill(),
--     public.wb_audit_enrich(public.wb_audit,boolean), public.wb_audit_shared_tasks(), public.wb_audit_people(),
--     public.wb_audit_name(text,text), public.wb_audit_user(uuid), public.wb_audit_norm(text), public.wb_audit_rid(text),
--     public.wb_audit_cut(jsonb,int);
--   ثم نفّذ من الملفات السابقة تعريف: wb_audit_row وwb_audit_list (v6_77)، وwb_audit_prune (v6_73c)، وwb_audit_for_row (v6_82).
--   (قبل إعادة القراءة المباشرة تُحذف أحداث المهام كلها نهائياً، ومنها مهام المالك، لأنها لم تكن مقروءة هكذا قط:)
--   DELETE FROM public.wb_audit WHERE table_name = 'wb_tasks';
--   GRANT SELECT ON public.wb_audit TO authenticated;  GRANT ALL ON public.wb_audit TO service_role;
--   GRANT ALL ON SEQUENCE public.wb_audit_id_seq TO service_role;
--   COMMIT;   -- الأعمدة الجديدة تبقى فارغة بلا ضرر
-- ═══════════════════════════════════════════════════════════════
BEGIN;
SET LOCAL lock_timeout = '8s';   -- زحام على الجداول ← يفشل كله نظيفاً ويُعاد، ولا يوقف المستخدمين

-- ─── 1) الأعمدة والفهارس ───
ALTER TABLE public.wb_audit
  ADD COLUMN IF NOT EXISTS ev           text,
  ADD COLUMN IF NOT EXISTS name         text,
  ADD COLUMN IF NOT EXISTS branch       text,
  ADD COLUMN IF NOT EXISTS org_id       text,
  ADD COLUMN IF NOT EXISTS council_id   text,
  ADD COLUMN IF NOT EXISTS portfolio_id text,
  ADD COLUMN IF NOT EXISTS item_id      text,
  ADD COLUMN IF NOT EXISTS subject      uuid,
  ADD COLUMN IF NOT EXISTS op           text,
  ADD COLUMN IF NOT EXISTS src          text,
  ADD COLUMN IF NOT EXISTS err          text;

ALTER TABLE public.wb_audit DROP CONSTRAINT IF EXISTS wb_audit_action_check;
ALTER TABLE public.wb_audit ADD CONSTRAINT wb_audit_action_check CHECK (action IN ('INSERT','UPDATE','DELETE','APP'));
ALTER TABLE public.wb_audit DROP CONSTRAINT IF EXISTS wb_audit_ev_chk;
ALTER TABLE public.wb_audit ADD CONSTRAINT wb_audit_ev_chk CHECK (ev IS NULL OR ev IN
  ('add','edit','complete','move','archive','delete','restore','perm','signin','export'));

CREATE INDEX IF NOT EXISTS wb_audit_op_idx ON public.wb_audit (op);
CREATE SEQUENCE IF NOT EXISTS public.wb_audit_lost;   -- أحداث لم يمكن كتابتها (nextval لا تتراجع مع المعاملة)

COMMENT ON COLUMN public.wb_audit.ev IS 'v6.114: add edit complete move archive delete restore perm signin export';
COMMENT ON COLUMN public.wb_audit.branch IS 'v6.114: place (كيان/مجلس/محفظة/عمل) people access settings tasks none';
COMMENT ON COLUMN public.wb_audit.op IS 'v6.114: مفتاح العملية الواحدة (دفعة أو طلب أو معاملة)';
COMMENT ON COLUMN public.wb_audit.src IS 'v6.114: user service system capture invite auto(تفريغ المحذوفات بعد مدتها) app (app يرسله التطبيق ولا تكتبه القاعدة)';

-- ─── 2) أدوات صغيرة ───
-- مرآة normalizeAr في js/tasks-match.js
CREATE OR REPLACE FUNCTION public.wb_audit_norm(p text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT btrim(regexp_replace(regexp_replace(
    translate(lower(coalesce(p, '')), 'أإآٱةى', 'ااااهي'), '[ً-ْـ]', '', 'g'), '[–—\-\s]+', ' ', 'g'));
$$;

-- معرّف طويل يضعه المتصفح لا يُسقط الحدث من فهرس السجل
CREATE OR REPLACE FUNCTION public.wb_audit_rid(p text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE WHEN length(p) > 200 THEN left(p, 160) || '~' || md5(p) ELSE p END;
$$;

-- قص القيم الطويلة: 100 ألف حرف للقيمة عند التخزين، وأقل منها عند العرض
CREATE OR REPLACE FUNCTION public.wb_audit_cut(j jsonb, n int)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE WHEN j IS NULL OR jsonb_typeof(j) <> 'object' OR length(j::text) <= n THEN j ELSE
    (SELECT jsonb_object_agg(e.key, CASE WHEN length(e.value::text) > n THEN to_jsonb(left(e.value #>> '{}', n) || '…') ELSE e.value END)
       FROM jsonb_each(j) e) END;
$$;

-- الخطّاف الثاني لـv6_115: {بريد صغير: اسم الشخص} حين يحمل البريدَ شخصٌ حي واحد. العمود قد لا يوجد، فيُقرأ عبر jsonb
CREATE OR REPLACE FUNCTION public.wb_audit_people()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(jsonb_object_agg(s.e, s.nm), '{}') FROM (
    SELECT lower(btrim(j ->> 'email')) AS e, min(coalesce(j ->> 'name_ar', j ->> 'name')) AS nm
      FROM (SELECT to_jsonb(x) AS j FROM wb_individuals x) q
     WHERE btrim(coalesce(j ->> 'email', '')) <> '' AND j ->> 'deleted_at' IS NULL AND j ->> 'is_active' IS DISTINCT FROM 'false'
     GROUP BY 1 HAVING count(*) = 1) s WHERE s.nm IS NOT NULL;
$$;

-- بريد الحساب، ولو حُذف الحساب (من صف حذفه في السجل)
CREATE OR REPLACE FUNCTION public.wb_audit_user(p uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(
    (SELECT r.email FROM wb_user_roles r WHERE r.user_id = p),
    (SELECT coalesce(a.new_row, a.old_row) ->> 'email' FROM wb_audit a
      WHERE a.table_name = 'wb_user_roles' AND a.row_id = p::text
        AND coalesce(a.new_row, a.old_row) ->> 'email' IS NOT NULL ORDER BY a.at DESC LIMIT 1));
$$;

-- اسم سجل بمعرّفه: الحي أولاً، ثم آخر اسم في السجل (المحذوف نهائياً). لا تُستعمل للمهام
CREATE OR REPLACE FUNCTION public.wb_audit_name(p_table text, p_id text)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v text;
BEGIN
  IF p_id IS NULL OR p_table NOT IN ('wb_orgs','wb_councils','wb_portfolios','wb_concepts','wb_items','wb_brands','wb_entities',
      'wb_individuals','wb_formations','wb_project_phases','wb_council_reqs','wb_annual_plans','wb_annual_targets','wb_workshops','wb_mi_meetings') THEN
    RETURN NULL;
  END IF;
  EXECUTE format('SELECT left(coalesce(j->>''name_ar'', j->>''name'', j->>''title''), 160)
                  FROM (SELECT to_jsonb(x) AS j FROM public.%I x WHERE x.id::text = $1) s', p_table) INTO v USING p_id;
  RETURN coalesce(v, (SELECT coalesce(a.name, left(coalesce(a.old_row->>'name_ar', a.old_row->>'name', a.old_row->>'title'), 160)) FROM wb_audit a
    WHERE a.table_name = p_table AND a.row_id = wb_audit_rid(p_id) AND (a.name IS NOT NULL OR a.old_row IS NOT NULL) ORDER BY a.at DESC, a.id DESC LIMIT 1));
END $$;

-- الخطّاف لـv6_115: معرّفات المهام المشتركة الآن مع المالك. يُقرأ عند كل عرض، فلا يظهر نص إلا ما دامت مشتركة.
-- على v6_115 أن يعيد تعريفها وحدها، مثل: SELECT id FROM wb_tasks WHERE <شرط المشاركة الفعلي>.
CREATE OR REPLACE FUNCTION public.wb_audit_shared_tasks()
RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT NULL::text WHERE false;
$$;

-- ─── 3) الاشتقاق لحظة الكتابة ───
-- p_live=false للصفوف القديمة: يملأ الأعمدة ولا يمس صور الصفوف ولا الفاعل.
CREATE OR REPLACE FUNCTION public.wb_audit_enrich(a public.wb_audit, p_live boolean)
RETURNS public.wb_audit LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  noise CONSTANT text[] := ARRAY['updated_at','updated_by','synced_at','imported_at','last_used_at','last_ok_at','last_seen',
    'hits','fail_count','is_new','confidence','spent_updated_at','spent_updated_by','status_at'];
  t text := a.table_name;
  o jsonb := a.old_row; n jsonb := a.new_row; r jsonb := coalesce(n, o, '{}'::jsonb);
  ks text[]; k text; rule text; allow text[]; deny text[]; mask jsonb := to_jsonb('[لا يُسجَّل نصه]'::text);
  lvl text; lid text; uid uuid; jr text; hdr text; v text; own_task boolean := false;
  me uuid := a.actor; o0 jsonb := a.old_row; n0 jsonb := a.new_row; act0 text := a.action; fb text;
  it wb_items; h jsonb; c wb_concepts; bran text; prev record; home record;
  v_org text; v_cn text; v_pf text; v_it text; v_ct text; v_hp text;
BEGIN
  -- (أ) المتغيّر الفعلي؛ تحديث لا يمس إلا أعمدة الآلة لا يُسجَّل
  SELECT coalesce(array_agg(x), '{}') INTO ks FROM (
    SELECT jsonb_object_keys(coalesce(o, '{}') || coalesce(n, '{}')) AS x) s
   WHERE (a.action <> 'UPDATE' OR o -> x IS DISTINCT FROM n -> x) AND NOT x = ANY(noise);
  IF p_live AND a.action = 'UPDATE' AND ks = '{}' THEN a.ev := 'skip'; RETURN a; END IF;

  -- (ب) الفرع، والأعمدة: «+» المسموح وحده، «-» يُسجَّل تغيّره بلا قيمته
  a.branch := CASE
    WHEN t IN ('wb_user_roles','wb_council_access','wb_org_access','wb_invites','wb_item_members','wb_grants','wb_capture_tokens') THEN 'access'
    WHEN t IN ('wb_individuals','wb_entities','wb_resource_orgs','wb_assessments') THEN 'people'
    WHEN t IN ('wb_settings','wb_orbit_stages','wb_variance_tolerance','wb_council_kinds','wb_portfolio_kinds',
               'wb_brand_relation_kinds','wb_brief_settings','wb_proposals') THEN 'settings'
    WHEN t = 'wb_tasks' THEN 'tasks' ELSE 'none' END;
  IF t = 'wb_settings' AND a.row_id = 'caps_enforce' THEN a.branch := 'access'; END IF;
  rule := CASE t
    WHEN 'wb_tasks'          THEN '+done,done_at,due_date,start_date,priority,recur,link_level,link_id,assignee_individual_id,pf_kind,source'
    WHEN 'wb_workshops'      THEN '+title,held_on,org_id,council_id,status,source,mi_meeting_id,deleted_at'
    WHEN 'wb_mi_meetings'    THEN '+title,started_at,state,entity_key,council_id,portfolio_id,item_id,imported_by,ignored_at,deleted_at'
    WHEN 'wb_capture_tokens' THEN '+label,user_id'
    WHEN 'wb_proposals'      THEN '+op,status,table_name,target_table,record_id'
    WHEN 'wb_assessments'    THEN '+target_type,target_id,overall_score,comp_score,maturity_label'
    WHEN 'wb_individuals'    THEN '-phone,mobile,email,contact,notes'
    WHEN 'wb_entities'       THEN '-phone,mobile,email,contact,notes'
    WHEN 'wb_council_terms'  THEN '-roster'
    WHEN 'wb_brief_settings' THEN '-recipients' END;

  -- (ج) نوع الفعل
  a.ev := CASE
    WHEN a.branch = 'access' THEN 'perm'
    WHEN a.action = 'INSERT' THEN 'add'
    WHEN a.action = 'DELETE' THEN 'delete'
    WHEN n ? 'merged_into' THEN 'move'
    WHEN 'deleted_at' = ANY(ks) THEN CASE WHEN n ->> 'deleted_at' IS NULL THEN 'restore' ELSE 'delete' END
    WHEN 'status' = ANY(ks) AND n ->> 'status' = 'archived' THEN 'archive'
    WHEN 'status' = ANY(ks) AND o ->> 'status' = 'archived' THEN 'restore'
    WHEN 'archived_at' = ANY(ks) THEN CASE WHEN n ->> 'archived_at' IS NULL THEN 'restore' ELSE 'archive' END
    WHEN (t = 'wb_tasks' AND 'done' = ANY(ks) AND n ->> 'done' = 'true')
      OR (t = 'wb_items' AND o ->> 'closed_at' IS NULL AND n ->> 'closed_at' IS NOT NULL)
      OR (t = 'wb_decisions' AND o ->> 'action_done_at' IS NULL AND n ->> 'action_done_at' IS NOT NULL)
      OR ('status' = ANY(ks) AND (t, n ->> 'status') IN (('wb_project_phases','completed'), ('wb_council_reqs','done'), ('wb_risks','closed'))) THEN 'complete'
    WHEN t IN ('wb_items','wb_concepts','wb_portfolios','wb_councils','wb_brands','wb_formations','wb_tasks','wb_workshops','wb_mi_meetings')
      AND ks && ARRAY['parent_id','parent_item_id','portfolio_id','portfolio_override_id','council_id','org_id','concept_id','item_id','link_id','link_level'] THEN 'move'
    ELSE 'edit' END;

  -- (د) الفاعل والمصدر (الفاعل من auth.uid() وحده، أو من عمود كتبه الخادم بعد التحقق)
  IF t IN ('wb_user_roles','wb_council_access','wb_org_access','wb_item_members','wb_grants','wb_capture_tokens') THEN
    a.subject := nullif(r ->> 'user_id', '')::uuid;
  ELSIF t = 'wb_tasks' THEN a.subject := nullif(r ->> 'owner_id', '')::uuid; END IF;
  IF p_live THEN
    jr := nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role';
    a.src := CASE WHEN a.actor IS NOT NULL THEN 'user' WHEN jr = 'service_role' THEN 'service' ELSE 'system' END;
    IF a.src = 'service' AND t = 'wb_tasks' AND a.action = 'INSERT' AND n ->> 'source' IN ('siri','photo') THEN
      a.actor := a.subject; a.src := 'capture';
    ELSIF a.actor IS NULL AND t IN ('wb_user_roles','wb_council_access','wb_org_access') AND (a.action = 'INSERT' OR (a.action = 'UPDATE' AND jr = 'service_role')) THEN
      -- الداعي هو الفاعل حين تُطبَّق دعوته الآن فقط: قُبلت في هذه المعاملة، أو تُطبَّق داخل مُشغِّل التسجيل، أو أكملتها دالة invite
      SELECT i.invited_by INTO uid FROM wb_invites i
       WHERE lower(i.email) = lower(coalesce(r ->> 'email', (SELECT u.email FROM auth.users u WHERE u.id = a.subject)))
         AND ((i.accepted_user = a.subject AND (i.accepted_at = now() OR (jr = 'service_role' AND i.accepted_at > now() - interval '10 minutes')))
           OR (i.accepted_at IS NULL AND i.expires_at > now() AND (jr = 'service_role' OR pg_trigger_depth() > 2))) LIMIT 1;
      IF uid IS NOT NULL THEN a.actor := uid; a.src := 'invite'; END IF;
    ELSIF a.actor IS NULL AND t = 'wb_invites' AND a.action = 'UPDATE' AND 'accepted_at' = ANY(ks) AND n ->> 'accepted_user' IS NOT NULL THEN
      a.actor := (n ->> 'accepted_user')::uuid; a.src := 'invite';   -- قبلها صاحبها
    ELSIF a.actor IS NULL AND t = 'wb_mi_meetings' THEN
      IF a.action = 'INSERT' OR NOT 'state' = ANY(ks) THEN a.ev := 'skip'; RETURN a; END IF;   -- مزامنة الاجتماعات
      IF n ->> 'state' = 'imported' THEN   -- المستورد وحده يكتبه الخادم؛ والتجاهل لا يقول من
        SELECT u.user_id INTO a.actor FROM wb_user_roles u WHERE lower(u.email) = lower(n ->> 'imported_by') LIMIT 1;
      END IF;
    ELSIF a.actor IS NULL AND t = 'wb_finance_links' AND n ->> 'status' = 'suggested' THEN
      a.ev := 'skip'; RETURN a;   -- اقتراح آلي من «رؤية»، لا فعل
    ELSIF a.action = 'DELETE' AND o ->> 'deleted_at' IS NOT NULL AND (me IS NULL OR EXISTS (SELECT 1 FROM wb_user_roles u WHERE u.user_id = me AND u.role = 'owner') AND (o ->> 'deleted_at')::timestamptz <
      now() - make_interval(days => CASE WHEN t IN ('wb_portfolios','wb_councils','wb_orgs') THEN 90
        ELSE coalesce((SELECT (value #>> '{}')::int FROM wb_settings WHERE key = 'trash_retention_days'), 30) END)) THEN
      -- تفريغ المحذوفات بعد مدتها (المهمة اليومية، أو إقلاع جلسة أي مالك): «النظام» لا صاحب الجلسة
      PERFORM set_config('wb.audit_auto', 'on', true);
    END IF;
    IF current_setting('wb.audit_auto', true) = 'on' THEN a.actor := NULL; a.src := 'auto'; END IF;   -- ومعه ما تبعه في المعاملة نفسها
    -- إعادة كتابة الصلاحيات كاملة (حذف ثم إدراج في معاملة واحدة): يبقى الفرق الصافي وحده
    IF t IN ('wb_council_access','wb_org_access') AND a.action = 'INSERT' THEN
      SELECT x.id, x.old_row INTO prev FROM wb_audit x
       WHERE x.table_name = t AND x.row_id = a.row_id AND x.at = a.at AND x.action = 'DELETE' LIMIT 1;
      IF prev.id IS NOT NULL THEN
        DELETE FROM wb_audit WHERE id = prev.id;
        IF prev.old_row ->> 'role' IS NOT DISTINCT FROM n ->> 'role' THEN a.ev := 'skip'; RETURN a; END IF;
        a.action := 'UPDATE'; ks := ARRAY['role']; o := jsonb_build_object('role', prev.old_row -> 'role');
      END IF;
    END IF;
  END IF;

  -- (هـ) المكان: عمل ← مفهوم ← محفظة ← مجلس ← كيان
  v_org := r ->> 'org_id'; v_cn := r ->> 'council_id';
  IF t = 'wb_council_orgs' THEN v_org := NULL; END IF;   -- الكيان المربوط ليس مكان المجلس: مكانه كيانه هو
  IF t <> 'wb_brands' THEN v_pf := r ->> 'portfolio_id'; END IF;
  CASE t WHEN 'wb_orgs' THEN v_org := a.row_id; WHEN 'wb_councils' THEN v_cn := a.row_id;
         WHEN 'wb_portfolios' THEN v_pf := a.row_id; WHEN 'wb_concepts' THEN v_ct := a.row_id;
         WHEN 'wb_items' THEN v_it := a.row_id;
         ELSE IF t <> 'wb_annual_targets' THEN v_it := r ->> 'item_id'; END IF; v_ct := r ->> 'concept_id'; END CASE;
  IF t = 'wb_items' THEN v_it := coalesce(r ->> 'id', v_it); END IF;
  IF t IN ('wb_tasks','wb_grants','wb_baseline') THEN
    lvl := coalesce(r ->> 'link_level', r ->> 'scope_type'); lid := coalesce(r ->> 'link_id', r ->> 'scope_id');
    IF length(lid) > 200 THEN lid := NULL; END IF;
    CASE WHEN lvl = 'org' THEN v_org := lid; WHEN lvl = 'council' THEN v_cn := lid; WHEN lvl = 'portfolio' THEN v_pf := lid;
         WHEN lvl = 'concept' THEN v_ct := lid; WHEN lvl IN ('item','project') THEN v_it := lid; WHEN lvl = 'brand' THEN bran := lid; ELSE NULL; END CASE;
  END IF;
  IF t IN ('wb_annual_targets','wb_annual_links') AND r ? 'plan_id' THEN
    SELECT p.org_id, p.council_id, p.portfolio_id INTO v_org, v_cn, v_pf FROM wb_annual_plans p WHERE p.id::text = r ->> 'plan_id' LIMIT 1;
  ELSIF t IN ('wb_formation_members','wb_formation_entities') THEN
    SELECT f.concept_id, f.council_id INTO v_ct, v_cn FROM wb_formations f WHERE f.id::text = r ->> 'formation_id';
    IF NOT FOUND THEN   -- حُذف التشكيل قبل أعضائه: مكانه من صف حذفه
      SELECT x.council_id, x.portfolio_id INTO v_cn, v_pf FROM wb_audit x WHERE x.table_name = 'wb_formations' AND x.row_id = wb_audit_rid(r ->> 'formation_id') ORDER BY x.at DESC LIMIT 1;
    END IF;
  ELSIF t IN ('wb_brand_orgs','wb_brand_stages') THEN bran := r ->> 'brand_id'; END IF;
  -- مجلس المحفظة يغلب المجلس المكتوب على المفهوم والتشكيل (councilOf في js/components/tree-actions.js)
  IF t IN ('wb_concepts','wb_formations','wb_formation_members','wb_formation_entities') THEN fb := v_cn; v_cn := NULL; END IF;

  IF v_it IS NOT NULL THEN
    IF t = 'wb_items' AND r ? 'entity_type' THEN it := jsonb_populate_record(NULL::wb_items, r);
    ELSE SELECT * INTO it FROM wb_items WHERE id = v_it; END IF;
    IF p_live AND t = 'wb_items' AND a.action <> 'DELETE' AND (a.action = 'INSERT' OR ks && ARRAY['parent_id','parent_item_id','portfolio_override_id']) THEN
      h := wb_resolve_home(it);
      v_cn := coalesce(v_cn, h ->> 'council'); v_hp := h ->> 'portfolio';
    END IF;
    IF v_cn IS NULL OR h IS NULL THEN   -- الفترة التي تغطي وقت الحدث، وإلا الأقرب إليها؛ يبقى بعد أرشفة الأب والحذف النهائي
      SELECT w.council_id AS cn, w.portfolio_id AS pf INTO home
        FROM wb_work_homes w WHERE w.item_id = v_it AND w.council_id IS NOT NULL
       ORDER BY (w.valid_from <= a.at AND coalesce(w.valid_until > a.at, true)) DESC, abs(extract(epoch FROM w.valid_from - a.at)) LIMIT 1;
      IF FOUND THEN
        v_hp := CASE WHEN v_cn IS NULL OR v_cn = home.cn THEN coalesce(v_hp, home.pf) END; v_cn := coalesce(v_cn, home.cn);
      END IF;
    END IF;
    v_pf := coalesce(v_pf, v_hp, it.portfolio_override_id);
    IF v_pf IS NULL THEN v_ct := coalesce(v_ct, it.parent_id); END IF;
  END IF;
  IF v_ct IS NOT NULL AND v_pf IS NULL THEN
    IF t <> 'wb_concepts' THEN   -- وللمفهوم قُرئت محفظته من صفه أعلاه
      SELECT * INTO c FROM wb_concepts WHERE id = v_ct;
      v_pf := c.portfolio_id; fb := coalesce(c.council_id, fb);
    END IF;
  END IF;
  IF v_cn IS NULL AND v_pf IS NOT NULL THEN SELECT p.council_id INTO v_cn FROM wb_portfolios p WHERE p.id = v_pf; END IF;
  v_cn := coalesce(v_cn, fb);
  IF v_org IS NULL AND v_cn IS NOT NULL THEN v_org := wb_council_org(v_cn); END IF;
  IF v_org IS NULL AND v_cn IS NULL AND bran IS NOT NULL THEN SELECT b.org_id INTO v_org FROM wb_brands b WHERE b.id = bran; END IF;
  a.org_id := v_org; a.council_id := v_cn; a.portfolio_id := v_pf; a.item_id := v_it;
  IF a.branch IN ('none','tasks') AND coalesce(v_org, v_cn, v_pf) IS NOT NULL THEN a.branch := 'place'; END IF;   -- عمل بلا مجلس يبقى في فرعه ومعه item_id

  -- (و) الاسم. المهمة: يُحفظ عنوانها إن كان صاحبها مالكاً فقط
  IF t = 'wb_tasks' THEN
    own_task := EXISTS (SELECT 1 FROM wb_user_roles u WHERE u.user_id = a.subject AND u.role = 'owner');
    IF own_task THEN a.name := left(r ->> 'title', 160); rule := rule || ',title,assignee,alts,history,promoted,seat_gap_id'; END IF;
  ELSE
    a.name := left(coalesce(r ->> 'name_ar', r ->> 'name', r ->> 'title', r ->> 'outcome', r ->> 'label_ar', r ->> 'label',
      CASE WHEN t IN ('wb_council_seats','wb_resource_orgs','wb_formation_members') THEN wb_audit_name('wb_individuals', r ->> 'individual_id') END,
      CASE WHEN t = 'wb_formation_entities' THEN wb_audit_name('wb_entities', r ->> 'entity_id') END,
      CASE WHEN t = 'wb_council_orgs' THEN wb_audit_name('wb_orgs', r ->> 'org_id') END,
      CASE WHEN t IN ('wb_brand_orgs','wb_brand_stages') THEN wb_audit_name('wb_brands', r ->> 'brand_id') END,
      CASE WHEN t = 'wb_assessments' THEN wb_audit_name(CASE r ->> 'target_type' WHEN 'individual' THEN 'wb_individuals' ELSE 'wb_entities' END, r ->> 'target_id') END,
      CASE WHEN a.branch = 'access' THEN coalesce(r ->> 'email', wb_audit_user(a.subject)) END,
      CASE WHEN t = ANY(ARRAY['wb_orgs','wb_councils','wb_portfolios','wb_concepts','wb_items']) THEN wb_audit_name(t, a.row_id) END), 160);
  END IF;

  -- (ز) العملية الواحدة: معرّف من التطبيق، ثم دفعة على الصف، ثم إعادة الترتيب، ثم المعاملة
  IF NOT p_live THEN
    a.op := coalesce(a.op, 'a:' || (extract(epoch FROM a.at) * 1000000)::bigint);
    RETURN a;
  END IF;
  hdr := substring(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-client-info' FROM 'wb-op=([A-Za-z0-9_-]{6,64})');
  FOREACH k IN ARRAY ARRAY['archived_batch','deleted_batch','import_batch','plan_lane_batch','ref_code_batch'] LOOP
    IF v IS NULL AND k = ANY(ks) AND (a.action = 'UPDATE' OR (a.action = 'INSERT' AND k = 'import_batch')) THEN v := coalesce(n ->> k, o ->> k); END IF;
  END LOOP;
  IF v LIKE 'merge-%' THEN v := NULL; END IF;   -- دمج المجالس معاملة واحدة أصلاً
  a.op := CASE
    -- الأنواع الثلاثة مقيّدة بصاحب الطلب (me) وبالساعة أو الدقيقة، فلا تجمع أياماً ولا شخصين. تعتمد القراءة على حدّ الساعة
    WHEN hdr IS NOT NULL THEN 'h:' || md5(concat_ws('|', me, hdr, to_char(a.at, 'YYYYMMDDHH24')))
    WHEN v IS NOT NULL THEN 'b:' || md5(concat_ws('|', me, a.ev, v, to_char(a.at, 'YYYYMMDDHH24')))
    WHEN ks = ARRAY['sort_order'] THEN 's:' || md5(concat_ws('|', me, t, to_char(a.at, 'YYYYMMDDHH24MI')))
    ELSE 'x:' || txid_current() || '-' || extract(epoch FROM a.at)::bigint END;

  -- (ح) ما يُخزَّن: التعديل حقوله المتغيّرة وحدها، والإضافة والحذف الصف بلا الفارغ
  allow := CASE WHEN rule LIKE '+%' THEN string_to_array(substr(rule, 2), ',') END;
  deny  := CASE WHEN rule LIKE '-%' THEN string_to_array(substr(rule, 2), ',') ELSE '{}' END;
  IF a.action = 'UPDATE' THEN
    SELECT jsonb_object_agg(x, CASE WHEN ok THEN o -> x END), jsonb_object_agg(x, CASE WHEN ok THEN n -> x ELSE mask END)
      INTO a.old_row, a.new_row
      FROM (SELECT x, (allow IS NULL OR x = ANY(allow)) AND NOT x = ANY(deny) AS ok FROM unnest(ks) x) s;
  ELSE
    SELECT jsonb_object_agg(e.key, e.value) INTO r FROM jsonb_each(jsonb_strip_nulls(r)) e
     WHERE (allow IS NULL OR e.key = ANY(allow)) AND NOT e.key = ANY(deny);
    IF a.action = 'DELETE' THEN a.old_row := r; ELSE a.new_row := r; END IF;
  END IF;
  a.old_row := wb_audit_cut(a.old_row, 100000); a.new_row := wb_audit_cut(a.new_row, 100000);   -- حدّ القيمة الواحدة
  RETURN a;
EXCEPTION WHEN OTHERS THEN
  -- الحدث يبقى: من ومتى وأي سجل ونوع الفعل. الجديد بلا صور (قد يكون فيها نص خاص)، والقديم بصوره كما كانت
  a.err := SQLSTATE; a.action := act0; a.actor := me; a.name := NULL; a.item_id := NULL;
  a.org_id := NULL; a.council_id := NULL; a.portfolio_id := NULL;
  a.old_row := CASE WHEN p_live THEN NULL ELSE o0 END; a.new_row := CASE WHEN p_live THEN NULL ELSE n0 END;
  a.branch := CASE WHEN t IN ('wb_user_roles','wb_council_access','wb_org_access','wb_invites','wb_item_members','wb_grants','wb_capture_tokens')
    OR (t = 'wb_settings' AND a.row_id = 'caps_enforce') THEN 'access' WHEN t = 'wb_tasks' THEN 'tasks' ELSE 'none' END;
  a.ev := CASE WHEN a.branch = 'access' THEN 'perm' WHEN act0 = 'INSERT' THEN 'add'
    WHEN act0 = 'DELETE' OR (o0 ->> 'deleted_at' IS NULL AND n0 ->> 'deleted_at' IS NOT NULL) THEN 'delete' ELSE 'edit' END;
  a.op := coalesce(a.op, CASE WHEN p_live THEN 'x:' || txid_current() || '-' || extract(epoch FROM a.at)::bigint
                              ELSE 'a:' || (extract(epoch FROM a.at) * 1000000)::bigint END);
  IF p_live THEN a.src := CASE WHEN me IS NULL THEN 'system' ELSE 'user' END; END IF;
  RETURN a;
END $$;

-- قبل الإدراج في السجل، ومنه الإدراج اليدوي القائم (دمج المجالس، سحب القرار، مفتاح الصلاحيات)
CREATE OR REPLACE FUNCTION public.wb_audit_fill()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW := public.wb_audit_enrich(NEW, true);   -- لا ترفع خطأ: تعيد الحدث وفيه err
  IF NEW.ev = 'skip' THEN RETURN NULL; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS wb_audit_fill_trg ON public.wb_audit;
CREATE TRIGGER wb_audit_fill_trg BEFORE INSERT ON public.wb_audit
  FOR EACH ROW WHEN (NEW.ev IS NULL) EXECUTE FUNCTION public.wb_audit_fill();

CREATE OR REPLACE FUNCTION public.wb_audit_row()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  o jsonb; n jsonb; r jsonb; rid text;
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN o := to_jsonb(OLD); END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN n := to_jsonb(NEW); END IF;
  IF TG_OP = 'UPDATE' AND o IS NOT DISTINCT FROM n THEN RETURN NULL; END IF;
  r := coalesce(n, o);
  -- المعرّف: id، ثم المفتاح المركّب، ثم الشخص أو البريد أو المفتاح. لا يُستعمل token_hash أبداً
  rid := coalesce(r->>'id',
                  CASE WHEN r ? 'item_id' THEN concat_ws(':', r->>'item_id', r->>'user_id') END,
                  CASE WHEN r ? 'formation_id' THEN concat_ws(':', r->>'formation_id', r->>'individual_id', r->>'entity_id') END,
                  CASE WHEN r ? 'council_id' THEN concat_ws(':', r->>'user_id', r->>'council_id') END,
                  CASE WHEN r ? 'org_id' AND r ? 'user_id' THEN concat_ws(':', r->>'user_id', r->>'org_id') END,
                  r->>'user_id', r->>'email', r->>'key', r->>'level');
  o := public.wb_audit_redact(o);   -- v6.77: لا يُكتب رمز أو سر في السجل أبداً
  n := public.wb_audit_redact(n);
  INSERT INTO public.wb_audit (actor, table_name, row_id, action, old_row, new_row)
  VALUES (auth.uid(), TG_TABLE_NAME, public.wb_audit_rid(rid), TG_OP, o, n);
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN          -- كتابة المستخدم لا تتوقف، والفقد معدود وظاهر للمالك
  PERFORM nextval('public.wb_audit_lost');
  RAISE WARNING 'wb_audit_lost: % % (%)', TG_TABLE_NAME, TG_OP, SQLSTATE;
  RETURN NULL;
END $$;

-- ─── 4) الجداول المسجَّلة (الموجود منها). المستثنى بسببه في tests/audit-coverage.test.mjs ───
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'wb_items','wb_concepts','wb_portfolios','wb_brands','wb_councils','wb_decisions','wb_council_access','wb_user_roles',
    'wb_org_access','wb_invites','wb_baseline',
    'wb_tasks','wb_project_phases','wb_risks','wb_item_finance','wb_finance_links','wb_item_links','wb_item_members',
    'wb_orgs','wb_individuals','wb_entities','wb_resource_orgs','wb_council_orgs','wb_council_seats','wb_council_terms',
    'wb_council_reqs','wb_req_templates','wb_brand_orgs','wb_brand_stages','wb_brand_relation_kinds','wb_formations',
    'wb_formation_members','wb_formation_entities','wb_annual_plans','wb_annual_targets','wb_annual_links','wb_workshops',
    'wb_mi_meetings','wb_settings','wb_orbit_stages','wb_variance_tolerance','wb_council_kinds','wb_portfolio_kinds',
    'wb_brief_settings','wb_assessments','wb_proposals','wb_grants','wb_capture_tokens'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = to_regclass('public.' || t) AND tgname = 'wb_audit_trg') THEN
      EXECUTE format('CREATE TRIGGER wb_audit_trg AFTER INSERT OR UPDATE OR DELETE ON public.%I '
                     'FOR EACH ROW EXECUTE FUNCTION public.wb_audit_row()', t);
    END IF;
  END LOOP;
END $$;

-- ─── 5) الصفوف القديمة: نوع الفعل والاسم والمكان حيث أمكن، وصورها كما هي ───
-- صف قديم لا يُفهم يأخذ err وتبقى صوره، ولا يوقف الترحيل. الأحدث أولاً وبحد 20 ألفاً في المرة (نحو 5 ثوانٍ)، كي لا يطول القفل. إن أعاد التحقق old_left > 0 فأعد تشغيل الملف.
UPDATE public.wb_audit w
   SET (ev, name, branch, org_id, council_id, portfolio_id, item_id, subject, op, err) =
       (SELECT e.ev, e.name, e.branch, e.org_id, e.council_id, e.portfolio_id, e.item_id, e.subject, e.op, e.err
          FROM public.wb_audit_enrich(w, false) e)
 WHERE w.id IN (SELECT x.id FROM public.wb_audit x WHERE x.ev IS NULL ORDER BY x.id DESC LIMIT 20000);

-- ─── 6) القراءة ───
-- النواة: صفوف الفترة بعد الترشيح، بلا صور. الشكل: {from,to,who:[uuid|'system'],ev:[…],q,node:{b,o,c,p,w}}
-- مفتاح غائب في node = الكل، وقيمة null = «على هذا المستوى نفسه». {w:معرّف} وحده = العمل أينما كان.
-- البحث: اسم السجل والعمل، واسم الفاعل وبريده، وللصلاحيات أيضاً صاحبها ومجلسها وكيانها.
CREATE OR REPLACE FUNCTION public.wb_audit_rows(f jsonb)
RETURNS TABLE (id bigint, at timestamptz, actor uuid, ev text, tbl text, op text, b text, o text, c text, p text, w text,
               hidden boolean, in_node boolean, pri int)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE
  v_from timestamptz := coalesce((f ->> 'from')::timestamptz, now() - interval '7 days');
  v_to   timestamptz := coalesce((f ->> 'to')::timestamptz, 'infinity');
  v_who  text[] := (SELECT array_agg(x) FROM jsonb_array_elements_text(nullif(f -> 'who', 'null')) x);
  v_ev   text[] := (SELECT array_agg(x) FROM jsonb_array_elements_text(nullif(f -> 'ev', 'null')) x);
  v_q    text[] := (SELECT array_agg('%' || replace(replace(replace(x, '\', '\\'), '%', '\%'), '_', '\_') || '%')
                      FROM unnest(string_to_array(public.wb_audit_norm(left(f ->> 'q', 80)), ' ')) x WHERE x <> '');
  nd     jsonb := coalesce(nullif(f -> 'node', 'null'), '{}');
  me     uuid := auth.uid();
  ppl    jsonb := CASE WHEN f ->> 'q' <> '' THEN public.wb_audit_people() END;
BEGIN
  RETURN QUERY
  SELECT s.id, s.at, s.actor, s.ev, s.tbl, s.op, s.b, s.o, s.c, s.p, s.w, s.hidden,
         (NOT nd ? 'b' OR s.b = nd ->> 'b')
           AND (NOT nd ? 'o' OR s.o IS NOT DISTINCT FROM nd ->> 'o') AND (NOT nd ? 'c' OR s.c IS NOT DISTINCT FROM nd ->> 'c')
           AND (NOT nd ? 'p' OR s.p IS NOT DISTINCT FROM nd ->> 'p') AND (NOT nd ? 'w' OR s.w IS NOT DISTINCT FROM nd ->> 'w'),
         s.pri
  FROM (
    SELECT a.id, a.at, a.actor, coalesce(a.ev, 'edit') AS ev, a.table_name AS tbl, coalesce(a.op, 'i:' || a.id) AS op,
           CASE WHEN h.hidden THEN 'tasks' ELSE coalesce(a.branch, 'none') END AS b,
           -- مكان المهمة المخفية لا يخرج ولا يُرشَّح به؛ ومكان الصلاحية يخرج، فيُسأل عنه بـ{b:access,c:…}
           CASE WHEN NOT h.hidden THEN a.org_id END AS o, CASE WHEN NOT h.hidden THEN a.council_id END AS c,
           CASE WHEN NOT h.hidden THEN a.portfolio_id END AS p, CASE WHEN NOT h.hidden THEN a.item_id END AS w, h.hidden,
           CASE WHEN a.new_row ?| ARRAY['merged_into','withdrawn_reason','reason'] THEN 0
                WHEN a.table_name = 'wb_decisions' AND a.ev = 'add' THEN 1
                ELSE coalesce(array_position(ARRAY['wb_orgs','wb_user_roles','wb_councils','wb_portfolios','wb_concepts','wb_items','wb_decisions','wb_brands'], a.table_name), 9) END AS pri,
           a.name, i.name AS item_name, t.title, u.email, u.role, ppl ->> lower(u.email) AS person,
           CASE WHEN a.branch = 'access' THEN concat_ws(' ', su.email, ppl ->> lower(su.email), cn.name_ar, og.name_ar) END AS grant_text
    FROM wb_audit a
    LEFT JOIN (SELECT DISTINCT q.t FROM wb_audit_shared_tasks() q(t)) sh(tid) ON a.table_name = 'wb_tasks' AND sh.tid = a.row_id
    CROSS JOIN LATERAL (SELECT a.table_name = 'wb_tasks' AND a.subject IS DISTINCT FROM me AND sh.tid IS NULL AS hidden) h
    LEFT JOIN wb_items i ON i.id = a.item_id AND v_q IS NOT NULL AND NOT h.hidden
    LEFT JOIN wb_tasks t ON a.table_name = 'wb_tasks' AND t.id = a.row_id AND v_q IS NOT NULL AND NOT h.hidden
    LEFT JOIN wb_user_roles u ON u.user_id = a.actor AND v_q IS NOT NULL
    LEFT JOIN wb_user_roles su ON a.branch = 'access' AND su.user_id = a.subject AND v_q IS NOT NULL
    LEFT JOIN wb_councils cn ON a.branch = 'access' AND cn.id = a.council_id AND v_q IS NOT NULL
    LEFT JOIN wb_orgs og ON a.branch = 'access' AND og.id = a.org_id AND v_q IS NOT NULL
    WHERE a.at >= v_from AND a.at < v_to
      AND (v_who IS NULL OR coalesce(a.actor::text, 'system') = ANY(v_who))
      AND (v_ev IS NULL OR coalesce(a.ev, 'edit') = ANY(v_ev))
  ) s
  WHERE v_q IS NULL OR public.wb_audit_norm(concat_ws(' ', CASE WHEN NOT s.hidden THEN s.name END, s.item_name, s.title, s.email, s.person, s.grant_text,
                                                     CASE WHEN s.role = 'owner' THEN 'المالك' END)) LIKE ALL(v_q);
END $$;

-- بطاقة حدث واحد: كل ما يحتاجه السطر والتفصيل، والمخفي منها من ومتى ونوع الفعل فقط
CREATE OR REPLACE FUNCTION public.wb_audit_card(a public.wb_audit, p_hidden boolean, p_cut int, p_ppl jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  j jsonb; d jsonb := '{}'; refs jsonb := '{}'; k text; vo jsonb; vn jsonb; tb text; x text; y text;
  who text := wb_audit_user(a.actor); cut text[] := '{}'; tr jsonb;
  o jsonb := public.wb_audit_redact(a.old_row); n jsonb := public.wb_audit_redact(a.new_row);
BEGIN
  j := jsonb_build_object('id', a.id, 'at', a.at, 'actor', a.actor, 'who', who, 'person', p_ppl ->> lower(who),
    'owner', EXISTS (SELECT 1 FROM wb_user_roles u WHERE u.user_id = a.actor AND u.role = 'owner'),
    'ev', coalesce(a.ev, 'edit'), 'table', a.table_name, 'src', a.src, 'err', a.err, 'hidden', p_hidden);
  IF p_hidden THEN RETURN j; END IF;
  FOR k IN SELECT DISTINCT jsonb_object_keys(coalesce(o, '{}') || coalesce(n, '{}')) LOOP
    vo := o -> k; vn := n -> k;
    CONTINUE WHEN k IN ('updated_at','updated_by') OR (a.action = 'UPDATE' AND vo IS NOT DISTINCT FROM vn);
    vo := nullif(vo, 'null'); vn := nullif(vn, 'null');
    CONTINUE WHEN a.action <> 'UPDATE' AND coalesce(vo, vn, '""') IN ('""', '[]', '{}');
    IF length(vo::text) > p_cut + 2 THEN vo := to_jsonb(left(vo #>> '{}', p_cut) || '…'); cut := cut || k; END IF;
    IF length(vn::text) > p_cut + 2 THEN vn := to_jsonb(left(vn #>> '{}', p_cut) || '…'); cut := cut || k; END IF;
    d := d || jsonb_build_object(k, jsonb_build_array(vo, vn));
    -- أسماء المعرّفات (حتى المحذوفة نهائياً)
    x := o ->> k; y := n ->> k;
    tb := CASE
      WHEN k = 'parent_id' THEN 'wb_concepts' WHEN k IN ('parent_item_id','item_id','born_from_item_id') THEN 'wb_items'
      WHEN k IN ('portfolio_id','portfolio_override_id') THEN 'wb_portfolios' WHEN k IN ('council_id','target_council_id','merged_into') THEN 'wb_councils'
      WHEN k IN ('org_id','created_by_org_id','graduated_to_org_id') THEN 'wb_orgs' WHEN k = 'brand_id' THEN 'wb_brands'
      WHEN k = 'entity_id' THEN 'wb_entities' WHEN k = 'concept_id' THEN 'wb_concepts' WHEN k = 'formation_id' THEN 'wb_formations'
      WHEN k IN ('individual_id','assignee_individual_id','owner_individual_id') THEN 'wb_individuals'
      WHEN k = 'depends_on_phase_id' THEN 'wb_project_phases'
      WHEN k IN ('user_id','granted_by','created_by','invited_by','accepted_user','action_owner_id','proposed_by','approved_by','rejected_by','decided_by') THEN 'user'
      WHEN k IN ('link_id','scope_id','target_id') THEN 'any' WHEN k = 'orbit_stage' THEN 'stage' END;
    IF tb = 'user' THEN
      x := CASE WHEN x ~ '^[0-9a-f-]{36}$' THEN wb_audit_user(x::uuid) END; y := CASE WHEN y ~ '^[0-9a-f-]{36}$' THEN wb_audit_user(y::uuid) END;
    ELSIF tb = 'stage' THEN
      x := (SELECT s.label FROM wb_orbit_stages s WHERE s.key = x); y := (SELECT s.label FROM wb_orbit_stages s WHERE s.key = y);
    ELSIF tb = 'any' THEN
      SELECT max(wb_audit_name(z, x)), max(wb_audit_name(z, y)) INTO x, y
        FROM unnest(ARRAY['wb_items','wb_councils','wb_portfolios','wb_concepts','wb_brands','wb_orgs','wb_individuals',
          'wb_entities','wb_annual_targets']) z;
    ELSIF tb IS NOT NULL THEN x := wb_audit_name(tb, x); y := wb_audit_name(tb, y);
    ELSE CONTINUE; END IF;
    IF coalesce(x, y) IS NOT NULL THEN refs := refs || jsonb_build_object(k, jsonb_build_array(x, y)); END IF;
  END LOOP;
  IF a.action = 'DELETE' AND o ->> 'deleted_at' IS NOT NULL THEN   -- الحذف النهائي: من نقله إلى المحذوفات ومتى
    SELECT jsonb_build_object('at', z.at, 'who', z.w, 'person', p_ppl ->> lower(z.w), 'owner',
             EXISTS (SELECT 1 FROM wb_user_roles u WHERE u.user_id = z.actor AND u.role = 'owner')) INTO tr
      FROM (SELECT q.at, q.actor, wb_audit_user(q.actor) AS w FROM wb_audit q WHERE q.table_name = a.table_name AND q.row_id = a.row_id
               AND q.action = 'UPDATE' AND q.ev = 'delete' AND q.at <= a.at ORDER BY q.at DESC LIMIT 1) z;
  END IF;
  x := CASE WHEN a.branch = 'access' THEN coalesce(wb_audit_user(a.subject), o ->> 'email', n ->> 'email', CASE WHEN a.table_name = 'wb_invites' THEN a.row_id END) END;
  RETURN j || jsonb_build_object('action', a.action, 'cut', to_jsonb(cut), 'trashed', tr, 'subject', x, 'subject_person', p_ppl ->> lower(x), 'row', a.row_id, 'branch', coalesce(a.branch, 'none'), 'd', d, 'refs', refs,
    'name', coalesce(CASE WHEN a.table_name = 'wb_tasks' THEN (SELECT left(t.title, 160) FROM wb_tasks t WHERE t.id = a.row_id) END, a.name),
    'org', a.org_id, 'council', a.council_id, 'portfolio', a.portfolio_id, 'item', a.item_id,
    'place', jsonb_build_array(wb_audit_name('wb_orgs', a.org_id), wb_audit_name('wb_councils', a.council_id),
                               wb_audit_name('wb_portfolios', a.portfolio_id), wb_audit_name('wb_items', a.item_id)));
END $$;

-- عدّادات الشجرة والأشخاص والأيام للفترة، بقراءة واحدة
CREATE OR REPLACE FUNCTION public.wb_audit_summary(p_filter jsonb DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE j jsonb; ppl jsonb;
BEGIN
  IF auth.uid() IS NULL OR public.wb_current_role() IS DISTINCT FROM 'owner' THEN
    RAISE EXCEPTION 'owner only' USING ERRCODE = '42501';
  END IF;
  ppl := wb_audit_people();
  WITH r AS MATERIALIZED (SELECT * FROM wb_audit_rows(p_filter)),
  g AS (SELECT b, o, c, p, w, count(*) AS n FROM r GROUP BY 1, 2, 3, 4, 5),
  ids AS (SELECT 'wb_orgs' AS t, o AS id FROM g UNION SELECT 'wb_councils', c FROM g UNION SELECT 'wb_portfolios', p FROM g UNION SELECT 'wb_items', w FROM g)
  SELECT jsonb_build_object(
    'tree',   coalesce((SELECT jsonb_agg(jsonb_build_array(b, o, c, p, w, n)) FROM g), '[]'),
    'names',  coalesce((SELECT jsonb_object_agg(t || ':' || id, wb_audit_name(t, id)) FROM ids WHERE id IS NOT NULL), '{}'),
    'people', coalesce((SELECT jsonb_agg(jsonb_build_object('actor', q.actor, 'who', q.who, 'person', ppl ->> lower(q.who),
                            'owner', EXISTS (SELECT 1 FROM wb_user_roles u WHERE u.user_id = q.actor AND u.role = 'owner'), 'n', q.n, 'last', q.last) ORDER BY q.n DESC)
                          FROM (SELECT z.*, wb_audit_user(z.actor) AS who FROM (SELECT actor, count(*) AS n, max(at) AS last FROM r WHERE in_node GROUP BY actor) z) q), '[]'),
    'days',   coalesce((SELECT jsonb_object_agg(q.day, q.n) FROM (SELECT (at AT TIME ZONE 'Asia/Riyadh')::date::text AS day, count(*) AS n
                          FROM r WHERE in_node GROUP BY 1) q), '{}'),
    'total',  (SELECT count(*) FROM r WHERE in_node),
    'since',  (SELECT min(x.at) FROM wb_audit x WHERE x.src IS NOT NULL),
    'partial', (SELECT count(*) FROM wb_audit x WHERE x.err IS NOT NULL AND x.at > now() - interval '30 days'),
    'lost',   (SELECT CASE WHEN s.is_called THEN s.last_value ELSE 0 END FROM wb_audit_lost s)) INTO j;
  RETURN j;
END $$;

-- الأسطر: سطر لكل عملية، الأحدث أولاً، بصفحات المفتاح (at وcur_id: آخر وقت ومعرّف في العملية بعد الترشيح).
-- تُقرأ الفترة نافذة فنافذة من الأحدث (7 أيام ثم 56 …) كي لا تقرأ صفحةٌ واحدة سنة كاملة. حدود النوافذ على الساعة، والعملية لا تتجاوزها.
CREATE OR REPLACE FUNCTION public.wb_audit_lines(p_filter jsonb DEFAULT '{}', p_before timestamptz DEFAULT NULL,
                                                 p_before_id bigint DEFAULT NULL, p_limit int DEFAULT 50)
RETURNS SETOF jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  lim int := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_from timestamptz := greatest(coalesce((p_filter ->> 'from')::timestamptz, now() - interval '7 days'), '2020-01-01');
  v_top timestamptz := least(coalesce((p_filter ->> 'to')::timestamptz, 'infinity'), coalesce(date_trunc('hour', p_before), now()) + interval '1 hour');
  lo timestamptz; step interval := '7 days'; res jsonb[]; ppl jsonb;
BEGIN
  IF auth.uid() IS NULL OR public.wb_current_role() IS DISTINCT FROM 'owner' THEN
    RAISE EXCEPTION 'owner only' USING ERRCODE = '42501';
  END IF;
  ppl := wb_audit_people();
  LOOP
    lo := greatest(v_from, date_trunc('hour', v_top - step));
    res := ARRAY(
      WITH r AS MATERIALIZED (SELECT * FROM wb_audit_rows(coalesce(p_filter, '{}') || jsonb_build_object('from', lo, 'to', v_top)) x WHERE x.in_node),
      g AS MATERIALIZED (SELECT op, max(at) AS at, max(id) AS last_id, count(*) AS n FROM r GROUP BY op
            HAVING p_before IS NULL OR (max(at), max(id)) < (p_before, coalesce(p_before_id, 0))
             ORDER BY 2 DESC, 3 DESC LIMIT lim),
      -- يمثّل العملية: الدمج والسحب بسببهما، ثم الصلاحية فالحذف فالأرشفة (لا يختفي حذف خلف تعديل)، ثم الأعلى في الهيكل
      m AS MATERIALIZED (SELECT DISTINCT ON (r.op) r.op, r.id, r.hidden FROM r JOIN g USING (op)
            ORDER BY r.op, r.pri = 0 DESC, r.hidden, CASE r.ev WHEN 'perm' THEN 0 WHEN 'delete' THEN 1 WHEN 'archive' THEN 2 ELSE 3 END, r.pri, r.id),
      t AS MATERIALIZED (SELECT q.op, jsonb_object_agg(q.tbl, q.n) AS kinds FROM
             (SELECT r.op, r.tbl, count(*) AS n FROM r JOIN g USING (op) GROUP BY r.op, r.tbl) q GROUP BY q.op),
      e AS MATERIALIZED (SELECT q.op, jsonb_object_agg(q.ev, q.n) AS evs FROM
             (SELECT r.op, r.ev, count(*) AS n FROM r JOIN g USING (op) GROUP BY r.op, r.ev) q GROUP BY q.op)
      SELECT wb_audit_card(a, m.hidden, 200, ppl) || jsonb_build_object('at', g.at, 'op', g.op, 'n', g.n, 'cur_id', g.last_id,
               'n_all', CASE WHEN g.op LIKE 'i:%' THEN 1 ELSE (SELECT count(*) FROM wb_audit z WHERE z.op = g.op) END,
               'kinds', CASE WHEN g.n > 1 THEN t.kinds END, 'evs', CASE WHEN g.n > 1 THEN e.evs END)
        FROM g JOIN m ON m.op = g.op JOIN t ON t.op = g.op JOIN e ON e.op = g.op JOIN wb_audit a ON a.id = m.id
       ORDER BY g.at DESC, g.last_id DESC);
    EXIT WHEN cardinality(res) >= lim OR lo <= v_from;
    step := step * 8;
  END LOOP;
  RETURN QUERY SELECT unnest(res);
END $$;

-- الأحداث واحداً واحداً: تفصيل عملية (p_op) كاملةً أياً كان الترشيح، أو كل المرشّح للتصدير
CREATE OR REPLACE FUNCTION public.wb_audit_events(p_filter jsonb DEFAULT '{}', p_op text DEFAULT NULL, p_before timestamptz DEFAULT NULL,
                                                  p_before_id bigint DEFAULT NULL, p_limit int DEFAULT 100)
RETURNS SETOF jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  lim int := least(greatest(coalesce(p_limit, 100), 1), 200);
  v_from timestamptz := greatest(coalesce((p_filter ->> 'from')::timestamptz, now() - interval '7 days'), '2020-01-01');
  v_top timestamptz := least(coalesce((p_filter ->> 'to')::timestamptz, 'infinity'), coalesce(p_before + interval '1 microsecond', now() + interval '1 hour'));
  lo timestamptz; step interval := '7 days'; ids bigint[]; hid boolean[]; ppl jsonb;
BEGIN
  IF auth.uid() IS NULL OR public.wb_current_role() IS DISTINCT FROM 'owner' THEN
    RAISE EXCEPTION 'owner only' USING ERRCODE = '42501';
  END IF;
  ppl := wb_audit_people();
  IF p_op IS NOT NULL THEN
    RETURN QUERY
    SELECT wb_audit_card(a, a.table_name = 'wb_tasks' AND a.subject IS DISTINCT FROM auth.uid()
             AND NOT EXISTS (SELECT 1 FROM wb_audit_shared_tasks() s(tid) WHERE s.tid = a.row_id), 20000, ppl)
      FROM wb_audit a
     WHERE (a.op = p_op OR (p_op LIKE 'i:%' AND a.op IS NULL AND 'i:' || a.id = p_op))
       AND (p_before IS NULL OR (a.at, a.id) < (p_before, coalesce(p_before_id, 0)))
     ORDER BY a.at DESC, a.id DESC LIMIT lim;
    RETURN;
  END IF;
  LOOP
    lo := greatest(v_from, v_top - step);
    SELECT array_agg(q.id ORDER BY q.at DESC, q.id DESC), array_agg(q.hidden ORDER BY q.at DESC, q.id DESC) INTO ids, hid
      FROM (SELECT x.id, x.at, x.hidden FROM wb_audit_rows(coalesce(p_filter, '{}') || jsonb_build_object('from', lo, 'to', v_top)) x
             WHERE x.in_node AND (p_before IS NULL OR (x.at, x.id) < (p_before, coalesce(p_before_id, 0)))
             ORDER BY x.at DESC, x.id DESC LIMIT lim) q;
    EXIT WHEN cardinality(ids) >= lim OR lo <= v_from;
    step := step * 8;
  END LOOP;
  RETURN QUERY SELECT wb_audit_card(a, u.h, 2000, ppl) FROM unnest(ids, hid) WITH ORDINALITY u(id, h, k) JOIN wb_audit a ON a.id = u.id ORDER BY u.k;
END $$;

-- ─── 7) ما يرسله التطبيق: دخول وتصدير فقط. الفاعل والوقت من الخادم، والقيم رموز قصيرة لا نص حر ───
CREATE OR REPLACE FUNCTION public.wb_audit_app_event(p_kind text, p_what text DEFAULT NULL, p_format text DEFAULT NULL, p_rows int DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid();
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'sign in required' USING ERRCODE = '42501'; END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('signin', 'export') OR coalesce(p_what, 'x') !~ '^[a-z0-9_]{1,24}$'
     OR coalesce(p_format, 'csv') NOT IN ('csv', 'json', 'print') THEN
    RAISE EXCEPTION 'invalid event' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(me::text, 114));
  IF (SELECT count(*) FROM wb_audit a WHERE a.actor = me AND a.table_name = 'app' AND a.at > now() - interval '1 hour') >= 60
     OR (p_kind = 'signin' AND EXISTS (SELECT 1 FROM wb_audit a WHERE a.actor = me AND a.ev = 'signin' AND a.at > now() - interval '1 minute')) THEN
    RETURN false;
  END IF;
  INSERT INTO wb_audit (actor, table_name, action, ev, branch, subject, op, src, new_row)
  VALUES (me, 'app', 'APP', p_kind, 'access', me, 'x:' || txid_current() || '-' || extract(epoch FROM now())::bigint, 'app',
          jsonb_strip_nulls(jsonb_build_object('what', p_what, 'format', p_format, 'rows', CASE WHEN p_rows BETWEEN 0 AND 1000000 THEN p_rows END)));
  RETURN true;
END $$;

-- ─── 8) الدالتان القديمتان بالتوقيع نفسه: مهام الغير بلا صور، والقيم حتى 20 ألف حرف ───
CREATE OR REPLACE FUNCTION public.wb_audit_list(
  p_table  text        DEFAULT NULL,
  p_actor  uuid        DEFAULT NULL,
  p_from   timestamptz DEFAULT NULL,
  p_to     timestamptz DEFAULT NULL,
  p_limit  int         DEFAULT 50,
  p_offset int         DEFAULT 0)
RETURNS TABLE (id bigint, at timestamptz, actor uuid, actor_email text, table_name text,
               row_id text, action text, old_row jsonb, new_row jsonb, total bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  lim int := least(greatest(coalesce(p_limit, 50), 1), 200);
  off int := least(greatest(coalesce(p_offset, 0), 0), 100000);
BEGIN
  IF auth.uid() IS NULL OR public.wb_current_role() IS DISTINCT FROM 'owner' THEN
    RAISE EXCEPTION 'owner only' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  WITH f AS (
    SELECT a.*, (a.table_name <> 'wb_tasks' OR a.subject IS NOT DISTINCT FROM auth.uid()) AS seen FROM public.wb_audit a
    WHERE (p_table IS NULL OR a.table_name = p_table)
      AND (p_actor IS NULL OR a.actor = p_actor)
      AND (p_from  IS NULL OR a.at >= p_from)
      AND (p_to    IS NULL OR a.at <  p_to)
  )
  SELECT f.id, f.at, f.actor, ur.email, f.table_name, CASE WHEN f.seen THEN f.row_id END, f.action,
         CASE WHEN f.seen THEN public.wb_audit_cut(public.wb_audit_redact(f.old_row), 20000) END,
         CASE WHEN f.seen THEN public.wb_audit_cut(public.wb_audit_redact(f.new_row), 20000) END,
         count(*) OVER ()
  FROM f LEFT JOIN public.wb_user_roles ur ON ur.user_id = f.actor
  ORDER BY f.at DESC, f.id DESC
  LIMIT lim OFFSET off;
END $$;

CREATE OR REPLACE FUNCTION public.wb_audit_for_row(
  p_table     text,
  p_row_id    text,
  p_before    timestamptz DEFAULT NULL,
  p_limit     int         DEFAULT 20,
  p_before_id bigint      DEFAULT NULL)
RETURNS TABLE (id bigint, at timestamptz, actor uuid, actor_email text, table_name text,
               row_id text, action text, old_row jsonb, new_row jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  lim int := least(greatest(coalesce(p_limit, 20), 1), 200);
BEGIN
  IF auth.uid() IS NULL OR public.wb_current_role() IS DISTINCT FROM 'owner' THEN
    RAISE EXCEPTION 'owner only' USING ERRCODE = '42501';
  END IF;
  IF p_table IS NULL OR p_row_id IS NULL OR length(p_row_id) = 0 OR length(p_row_id) > 200 THEN
    RETURN;
  END IF;
  RETURN QUERY
  SELECT a.id, a.at, a.actor, ur.email, a.table_name, a.row_id, a.action,
         public.wb_audit_cut(public.wb_audit_redact(a.old_row), 20000), public.wb_audit_cut(public.wb_audit_redact(a.new_row), 20000)
  FROM public.wb_audit a
  LEFT JOIN public.wb_user_roles ur ON ur.user_id = a.actor
  WHERE a.table_name = p_table
    AND a.row_id = p_row_id
    AND (a.table_name <> 'wb_tasks' OR a.subject IS NOT DISTINCT FROM auth.uid())
    AND (p_before IS NULL
         OR a.at < p_before
         OR (p_before_id IS NOT NULL AND a.at = p_before AND a.id < p_before_id))
  ORDER BY a.at DESC, a.id DESC
  LIMIT lim;
END $$;

-- ─── 9) الاحتفاظ: سنة، والدائم مستثنى سطراً سطراً ───
CREATE OR REPLACE FUNCTION public.wb_audit_prune(days int DEFAULT 365)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  n bigint;
BEGIN
  IF session_user NOT IN ('postgres', 'supabase_admin')
     AND coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') <> 'service_role' THEN
    RAISE EXCEPTION 'scheduled job only' USING ERRCODE = '42501';
  END IF;
  IF days IS NULL OR days < 365 THEN RAISE EXCEPTION 'days must be >= 365'; END IF;
  DELETE FROM public.wb_audit
   WHERE at < now() - make_interval(days => days)
     AND table_name <> 'wb_decisions'                -- GW-09: أثر القرارات يبقى
     AND action <> 'DELETE' AND ev NOT IN ('perm', 'delete')   -- ev الفارغ لا يُحذف
     AND err IS NULL                                 -- ما تعذّرت تفاصيله قد يكون من الدائم
     AND NOT coalesce(new_row ?| ARRAY['withdrawn_reason', 'merged_into'], false)   -- سبب سحب القرار ووجهة الدمج
     AND NOT (table_name = 'wb_items' AND old_row ->> 'orbit_decision' IS DISTINCT FROM new_row ->> 'orbit_decision');   -- سؤال القرار
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('wb-audit-prune') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'wb-audit-prune');
    PERFORM cron.schedule('wb-audit-prune', '40 21 * * *', 'SELECT public.wb_audit_prune(365)');   -- 00:40 بالرياض
  END IF;
END $$;

-- ─── 10) المنح: لا قراءة ولا كتابة مباشرة للسجل من المنصة ───
REVOKE ALL ON public.wb_audit FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON SEQUENCE public.wb_audit_lost, public.wb_audit_id_seq FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.wb_audit_norm(text), public.wb_audit_user(uuid), public.wb_audit_name(text, text),
  public.wb_audit_shared_tasks(), public.wb_audit_people(), public.wb_audit_rid(text), public.wb_audit_cut(jsonb, int), public.wb_audit_enrich(public.wb_audit, boolean), public.wb_audit_fill(), public.wb_audit_row(),
  public.wb_audit_rows(jsonb), public.wb_audit_card(public.wb_audit, boolean, int, jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.wb_audit_prune(int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wb_audit_prune(int) TO service_role;
REVOKE ALL ON FUNCTION public.wb_audit_summary(jsonb), public.wb_audit_lines(jsonb, timestamptz, bigint, int),
  public.wb_audit_events(jsonb, text, timestamptz, bigint, int), public.wb_audit_app_event(text, text, text, int),
  public.wb_audit_list(text, uuid, timestamptz, timestamptz, int, int), public.wb_audit_for_row(text, text, timestamptz, int, bigint)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wb_audit_summary(jsonb), public.wb_audit_lines(jsonb, timestamptz, bigint, int),
  public.wb_audit_events(jsonb, text, timestamptz, bigint, int), public.wb_audit_app_event(text, text, text, int),
  public.wb_audit_list(text, uuid, timestamptz, timestamptz, int, int), public.wb_audit_for_row(text, text, timestamptz, int, bigint)
  TO authenticated;

COMMIT;
