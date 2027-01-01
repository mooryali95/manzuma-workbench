-- للمنظومة (urdgaplsjirwqovpncbn) — ليس لـ«رؤية». يُشغَّل بعد v6_120. قراءة فقط: صف واحد، وكل خانة true.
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
