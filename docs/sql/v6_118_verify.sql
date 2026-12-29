-- للمنظومة (urdgaplsjirwqovpncbn) — ليس لـ«رؤية». يُشغَّل بعد v6_118. قراءة فقط: صف واحد، وكل خانة true.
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
