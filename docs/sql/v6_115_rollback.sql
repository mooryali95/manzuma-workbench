-- docs/sql/v6_115_rollback.sql — التراجع عن v6_115 كاملاً في معاملة واحدة. يدوي، وعند الحاجة وحدها.
-- يحذف ما خُزّن من مشاركة ومسؤولين وربط حسابات وبيانات تواصل، ولا يمس المهام ولا الأفراد. حذف الكيان أو الفرد يبقى يحذف انتماءاته (ON DELETE CASCADE).
-- إن أعاد ترحيل أحدث تعريف إحدى الدالتين في آخره فخذ تعريفه بدل هذا.
BEGIN;
DROP POLICY IF EXISTS wb_tasks_shared_read ON public.wb_tasks; DROP POLICY IF EXISTS wb_tasks_finish ON public.wb_tasks;
DROP TRIGGER IF EXISTS trg_wb_tasks_share_guard ON public.wb_tasks; DROP TRIGGER IF EXISTS wb_tasks_next_for_writer ON public.wb_tasks;
DROP TRIGGER IF EXISTS trg_wb_items_follow_guard ON public.wb_items; DROP TRIGGER IF EXISTS wb_items_follow_tasks ON public.wb_items;
DROP TRIGGER IF EXISTS trg_wb_councils_share_guard ON public.wb_councils;
DROP TRIGGER IF EXISTS wb_council_affiliation ON public.wb_councils; DROP TRIGGER IF EXISTS wb_council_affiliation_del ON public.wb_councils;
DROP TRIGGER IF EXISTS wb_seat_affiliation ON public.wb_council_seats;
DROP TRIGGER IF EXISTS trg_wb_resource_orgs_hand ON public.wb_resource_orgs; DROP TRIGGER IF EXISTS wb_resource_orgs_log ON public.wb_resource_orgs;
DROP POLICY IF EXISTS wb_affiliation_log_org_ins ON public.wb_affiliation_log; DROP POLICY IF EXISTS wb_affiliation_log_org_del ON public.wb_affiliation_log;
DELETE FROM public.wb_affiliation_log WHERE org_id IS NOT NULL OR to_aff IS NULL;
DROP POLICY IF EXISTS wb_affiliation_log_read ON public.wb_affiliation_log;
CREATE POLICY wb_affiliation_log_read ON public.wb_affiliation_log FOR SELECT TO authenticated USING ((select public.wb_can_read()));
ALTER TABLE public.wb_affiliation_log DROP CONSTRAINT IF EXISTS wb_affiliation_log_to_chk, ALTER COLUMN to_aff SET NOT NULL, DROP COLUMN org_id;
UPDATE public.wb_tasks SET source = 'manual' WHERE source IN ('mi','workshop');
ALTER TABLE public.wb_tasks DROP CONSTRAINT wb_tasks_source_chk, ADD CONSTRAINT wb_tasks_source_check CHECK (source IN ('manual','siri','photo')),
  DROP COLUMN phase_id, DROP COLUMN follow_council_id, DROP COLUMN follow_work, DROP COLUMN share_person_id;
ALTER TABLE public.wb_items DROP CONSTRAINT IF EXISTS wb_items_team_chk, DROP COLUMN responsible_id, DROP COLUMN team_ids,
  DROP COLUMN follow_council_id, DROP COLUMN follow_prev_id;
ALTER TABLE public.wb_councils DROP COLUMN members_see_tasks; ALTER TABLE public.wb_individuals DROP COLUMN job_title;
-- ما أنشأه المقعد يُحذف لا يُختم: ختمه يمنع الترحيل من إعادته إن طُبّق ثانية. وكذلك ما أنهاه حذف مجلسه (ended)، فيعود إن استُعيد المجلس. وما أزاله المالك بيده يبقى مزالاً
DELETE FROM public.wb_resource_orgs r USING public.wb_resource_orgs_prev m WHERE m.id = r.id AND m.prev = 'none' AND (r.deleted_at IS NULL OR m.ended);
UPDATE public.wb_resource_orgs r SET affiliation = 'external' FROM public.wb_resource_orgs_prev m WHERE m.id = r.id AND m.prev = 'external' AND r.deleted_at IS NULL;
DROP TABLE public.wb_resource_orgs_prev;
DROP TABLE public.wb_person_contacts, public.wb_person_accounts;
DROP FUNCTION public.wb_tasks_share_guard(), public.wb_tasks_next_for_writer(), public.wb_items_follow_guard(), public.wb_items_follow_tasks(),
  public.wb_councils_share_guard(), public.wb_council_affiliation(), public.wb_seat_affiliation(), public.wb_seat_in(text,text),
  public.wb_seat_restore(text,text), public.wb_seat_undo(text,text), public.wb_seat_out(text,text,text), public.wb_add_person_in(text,text,text,text,text,text,text,text), public.wb_resource_orgs_hand(),
  public.wb_resource_orgs_log(), public.wb_person_contacts_audit(), public.wb_my_task_councils(boolean), public.wb_my_person();
-- «سجل المنصة»: نص ما كان مشاركاً لا يُعرف بعد حذف أعمدة المشاركة، والخطّافان يعودان كما في v6_114 فتعود مهام الغير مخفية
CREATE OR REPLACE FUNCTION public.wb_audit_shared_tasks()
RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT NULL::text WHERE false;
$$;
CREATE OR REPLACE FUNCTION public.wb_audit_people()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(jsonb_object_agg(s.e, s.nm), '{}') FROM (
    SELECT lower(btrim(j ->> 'email')) AS e, min(coalesce(j ->> 'name_ar', j ->> 'name')) AS nm
      FROM (SELECT to_jsonb(x) AS j FROM wb_individuals x) q
     WHERE btrim(coalesce(j ->> 'email', '')) <> '' AND j ->> 'deleted_at' IS NULL AND j ->> 'is_active' IS DISTINCT FROM 'false'
     GROUP BY 1 HAVING count(*) = 1) s WHERE s.nm IS NOT NULL;
$$;
CREATE OR REPLACE FUNCTION public.wb_audit_fill()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW := public.wb_audit_enrich(NEW, true);   -- لا ترفع خطأ: تعيد الحدث وفيه err
  IF NEW.ev = 'skip' THEN RETURN NULL; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.wb_audit_shared_tasks(), public.wb_audit_people(), public.wb_audit_fill() FROM PUBLIC, anon, authenticated, service_role;
DROP FUNCTION IF EXISTS public.wb_audit_people_sharing(public.wb_audit, jsonb, jsonb), public.wb_task_shared(jsonb);
-- القراءة: نص v6_114 المحفوظ باسم _114 يعود إلى اسمه (أو هو في مكانه إن أُعيد تشغيل v6_114 بعد v6_115)
DO $$ BEGIN
  IF (SELECT prosrc LIKE '%wb_audit_card_114%' FROM pg_proc WHERE oid = 'public.wb_audit_card(public.wb_audit,boolean,int,jsonb)'::regprocedure) THEN
    DROP FUNCTION public.wb_audit_card(public.wb_audit, boolean, int, jsonb);
    ALTER FUNCTION public.wb_audit_card_114(public.wb_audit, boolean, int, jsonb) RENAME TO wb_audit_card;
  END IF;
  IF (SELECT prosrc LIKE '%wb_audit_rows_114%' FROM pg_proc WHERE oid = 'public.wb_audit_rows(jsonb)'::regprocedure) THEN
    DROP FUNCTION public.wb_audit_rows(jsonb);
    ALTER FUNCTION public.wb_audit_rows_114(jsonb) RENAME TO wb_audit_rows;
  END IF;
END $$;
DROP FUNCTION IF EXISTS public.wb_audit_card_114(public.wb_audit, boolean, int, jsonb), public.wb_audit_rows_114(jsonb), public.wb_audit_veil(public.wb_audit);
ALTER TABLE public.wb_audit DROP COLUMN shared_old, DROP COLUMN shared_new;
-- ثم تعريف wb_merge_councils من v6_64 وwb_tasks_org_guard من v6_110 كما هما
-- v6_64 حرفياً
CREATE OR REPLACE FUNCTION public.wb_merge_councils(src text, dst text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  n int := 0; k int;
  who text := coalesce(auth.jwt() ->> 'email', 'system');
BEGIN
  IF public.wb_current_role() IS DISTINCT FROM 'owner' THEN
    RAISE EXCEPTION 'owner only' USING ERRCODE = '42501';
  END IF;
  IF src IS NULL OR dst IS NULL OR src = dst THEN
    RAISE EXCEPTION 'اختر مجلساً مختلفاً للدمج';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM wb_councils WHERE id = src AND deleted_at IS NULL) THEN
    RAISE EXCEPTION 'المجلس المصدر غير موجود أو محذوف';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM wb_councils WHERE id = dst AND deleted_at IS NULL) THEN
    RAISE EXCEPTION 'المجلس الهدف غير موجود أو محذوف';
  END IF;
  IF EXISTS (SELECT 1 FROM wb_councils WHERE id = dst AND status = 'archived') THEN
    RAISE EXCEPTION 'المجلس الهدف مؤرشف؛ استعده أولاً';
  END IF;

  UPDATE wb_portfolios SET council_id = dst WHERE council_id = src; GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  UPDATE wb_concepts   SET council_id = dst WHERE council_id = src; GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  UPDATE wb_formations SET council_id = dst WHERE council_id = src; GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  IF to_regclass('public.wb_decisions') IS NOT NULL THEN
    ALTER TABLE public.wb_decisions DISABLE TRIGGER trg_wb_decisions_stamp;
    UPDATE wb_decisions SET council_id = dst WHERE council_id = src; GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
    ALTER TABLE public.wb_decisions ENABLE TRIGGER trg_wb_decisions_stamp;
  END IF;

  IF to_regclass('public.wb_council_access') IS NOT NULL THEN
    -- من له وصول إلى المجلسين يأخذ الأعلى من دوريه (NULL = يرث دوره العام، وهو أعلى ما يُمنح هنا)
    -- فلا يُخفَّض أحد صامتاً؛ ومن له وصول إلى المصدر وحده يُنقل كما هو.
    UPDATE wb_council_access d SET role = CASE
        WHEN d.role IS NULL OR s.role IS NULL THEN NULL
        WHEN public.wb_role_rank(s.role) > public.wb_role_rank(d.role) THEN s.role ELSE d.role END
      FROM wb_council_access s
     WHERE s.council_id = src AND d.council_id = dst AND d.user_id = s.user_id;
    INSERT INTO wb_council_access SELECT * FROM (
      SELECT (jsonb_populate_record(NULL::wb_council_access, to_jsonb(a) || jsonb_build_object('council_id', dst))).*
        FROM wb_council_access a WHERE a.council_id = src
         AND NOT EXISTS (SELECT 1 FROM wb_council_access b WHERE b.council_id = dst AND b.user_id = a.user_id)) x
    ON CONFLICT DO NOTHING;
    DELETE FROM wb_council_access WHERE council_id = src;
  END IF;

  UPDATE wb_councils SET deleted_at = now(), deleted_by = who, deleted_batch = 'merge-' || src, is_active = false
   WHERE id = src;

  INSERT INTO wb_audit(table_name, row_id, action, old_row, new_row)
  VALUES ('wb_councils', src, 'UPDATE', jsonb_build_object('merge_src', src),
          jsonb_build_object('merged_into', dst, 'moved', n, 'by', who));
  RETURN n;
END $$;
-- v6_110 حرفياً
CREATE OR REPLACE FUNCTION public.wb_tasks_org_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.link_level = 'org'
     AND (TG_OP = 'INSERT' OR OLD.link_level IS DISTINCT FROM 'org' OR OLD.link_id IS DISTINCT FROM NEW.link_id)
     AND NOT coalesce(public.wb_can_task_org(NEW.link_id), false) THEN
    RAISE EXCEPTION 'لا صلاحية لإضافة مهمة على هذا الكيان' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
NOTIFY pgrst, 'reload schema';
COMMIT;
