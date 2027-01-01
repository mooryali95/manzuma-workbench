-- للمنظومة (urdgaplsjirwqovpncbn) — ليس لـ«رؤية». يُشغَّل بعد v6_119. قراءة فقط: صف واحد، وكل خانة true.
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
