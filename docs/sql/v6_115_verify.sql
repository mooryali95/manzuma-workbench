SELECT
  (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND (table_name, column_name) IN (
     ('wb_tasks','phase_id'),('wb_tasks','follow_council_id'),('wb_tasks','follow_work'),('wb_tasks','share_person_id'),
     ('wb_items','responsible_id'),('wb_items','team_ids'),('wb_items','follow_council_id'),('wb_items','follow_prev_id'),
     ('wb_councils','members_see_tasks'),('wb_individuals','job_title'),('wb_affiliation_log','org_id'),('wb_audit','shared_old'),('wb_audit','shared_new'))) = 13 AS columns_ok,
  (SELECT count(*) FROM pg_class WHERE oid IN (to_regclass('public.wb_person_accounts'), to_regclass('public.wb_person_contacts'), to_regclass('public.wb_resource_orgs_prev')) AND relrowsecurity) = 3 AS tables_ok,
  (SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename = 'wb_tasks' AND policyname IN ('wb_tasks_own','wb_tasks_shared_read','wb_tasks_finish')) = 3 AS task_policies_ok,
  (SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal AND tgenabled <> 'D' AND tgname IN (
     'trg_wb_tasks_share_guard','wb_tasks_next_for_writer','trg_wb_items_follow_guard','wb_items_follow_tasks','trg_wb_councils_share_guard',
     'wb_council_affiliation','wb_council_affiliation_del','wb_seat_affiliation','trg_wb_resource_orgs_hand','wb_resource_orgs_log',
     'wb_person_contacts_touch','wb_person_contacts_audit')) = 12 AS triggers_ok,
  (SELECT count(*) FROM pg_constraint WHERE conrelid = to_regclass('public.wb_resource_orgs') AND contype = 'f' AND confdeltype = 'c') = 2 AS purge_ok,
  (SELECT pg_get_constraintdef(oid) LIKE '%workshop%' FROM pg_constraint WHERE conrelid = to_regclass('public.wb_tasks') AND conname = 'wb_tasks_source_chk') AS sources_ok,
  has_function_privilege('authenticated', 'public.wb_add_person_in(text,text,text,text,text,text,text,text)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'public.wb_add_person_in(text,text,text,text,text,text,text,text)', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'public.wb_seat_in(text,text)', 'EXECUTE')
    AND has_function_privilege('authenticated', 'public.wb_seat_undo(text,text)', 'EXECUTE') AND NOT has_function_privilege('anon', 'public.wb_seat_undo(text,text)', 'EXECUTE') AS functions_ok,
  NOT has_table_privilege('anon', 'public.wb_person_contacts', 'SELECT') AS contacts_closed_to_anon,
  NOT has_table_privilege('anon', 'public.wb_resource_orgs_prev', 'SELECT') AND NOT has_table_privilege('authenticated', 'public.wb_resource_orgs_prev', 'SELECT') AS seat_memory_closed,
  NOT EXISTS (SELECT 1 FROM public.wb_council_seats s JOIN public.wb_councils c ON c.id = s.council_id AND c.deleted_at IS NULL AND c.org_id IS NOT NULL
     JOIN public.wb_individuals i ON i.id = s.individual_id AND i.deleted_at IS NULL
    WHERE s.status = 'confirmed' AND s.deleted_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM public.wb_resource_orgs r WHERE r.org_id = c.org_id AND r.individual_id = s.individual_id)) AS seats_ok,
  (SELECT count(*) FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND (
        (proname = 'wb_audit_fill' AND prosrc LIKE '%wb_audit_people_sharing%')
     OR (proname = 'wb_audit_shared_tasks' AND prosrc LIKE '%follow_council_id%')
     OR (proname = 'wb_audit_people' AND prosrc LIKE '%wb_person_accounts%')
     OR (proname = 'wb_audit_card' AND prosrc LIKE '%wb_audit_veil%')
     OR (proname = 'wb_audit_rows' AND prosrc LIKE '%wb_audit_rows_114%')
     OR (proname IN ('wb_audit_card_114','wb_audit_rows_114') AND prosrc NOT LIKE '%_114%'))
     AND NOT has_function_privilege('authenticated', oid, 'EXECUTE')) = 7
    AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'wb_audit_trg' AND tgrelid = to_regclass('public.wb_person_accounts') AND tgenabled <> 'D')
    AND NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'wb_audit_trg' AND tgrelid = to_regclass('public.wb_person_contacts')) AS log_ok,
  (SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename = 'wb_tasks' AND policyname NOT IN ('wb_tasks_own','wb_tasks_shared_read','wb_tasks_finish')) AS extra_task_policies,
  (SELECT count(*) FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'wb_person_contacts') AS contacts_in_realtime,
  (SELECT count(*) FROM pg_trigger WHERE tgname = 'wb_audit_trg' AND NOT tgisinternal AND tgenabled <> 'D') AS log_tables_49;
-- Expected: t | t | t | t | t | t | t | t | t | t | t | 0 | 0 | 49
-- extra_task_policies above 0 = stop and look: an unknown policy could widen who sees tasks.
-- seats_ok = f: someone holds a confirmed seat and has no membership row in that entity. Run v6_115 again.
-- log_ok = f after re-running v6_114: run v6_115 again (it is safe to repeat).
-- log_tables_49: v6_114 logged 48 tables, this migration adds wb_person_accounts. From now on docs/sql/v6_114_verify.sql shows 49 there, and that is right.
