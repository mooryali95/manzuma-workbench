SELECT
  (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'wb_audit'
     AND column_name IN ('ev','name','branch','org_id','council_id','portfolio_id','item_id','subject','op','src','err')) AS cols_11,
  (SELECT count(*) FROM pg_trigger WHERE tgname = 'wb_audit_trg' AND NOT tgisinternal AND tgenabled <> 'D') AS tables_48,
  (SELECT count(*) FROM pg_trigger WHERE tgname = 'wb_audit_fill_trg' AND tgrelid = 'public.wb_audit'::regclass AND tgenabled <> 'D') AS fill_1,
  (SELECT count(*) FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
     AND p.proname IN ('wb_audit_summary','wb_audit_lines','wb_audit_events','wb_audit_app_event')
     AND has_function_privilege('authenticated', p.oid, 'EXECUTE') AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')) AS rpc_4,
  NOT has_table_privilege('authenticated', 'public.wb_audit', 'SELECT')
    AND NOT has_table_privilege('service_role', 'public.wb_audit', 'DELETE') AS table_closed,
  NOT has_function_privilege('authenticated', 'public.wb_audit_prune(int)', 'EXECUTE') AS prune_closed,
  CASE WHEN to_regclass('cron.job') IS NULL THEN 'no pg_cron'
       ELSE (xpath('/row/n/text()', query_to_xml('SELECT count(*) AS n FROM cron.job WHERE jobname = ''wb-audit-prune''', false, true, '')))[1]::text END AS cron_1,
  (SELECT count(*) FROM public.wb_audit WHERE ev IS NULL) AS old_left_0,
  (SELECT count(*) FROM public.wb_audit WHERE err IS NOT NULL) AS partial,
  (SELECT CASE WHEN is_called THEN last_value ELSE 0 END FROM public.wb_audit_lost) AS lost;
-- Expected: 11 | 48 | 1 | 4 | t | t | 1 (or "no pg_cron") | 0 | 0 | 0
-- tables_48 lower than 48 = a listed table does not exist in this database.
-- old_left_0 above 0 = run the migration file again.
-- partial above 0 right after applying = old rows that could not be read. They are kept as they were; nothing to do.