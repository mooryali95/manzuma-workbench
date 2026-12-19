-- Read only. No application records are retrieved.
WITH expected(name) AS (
 VALUES ('wb_resource_orgs'),('wb_council_orgs'),('wb_council_terms'),
        ('wb_annual_plans'),('wb_annual_targets'),('wb_annual_links')
)
SELECT e.name, c.oid IS NOT NULL AS present, c.relrowsecurity AS rls,
 has_table_privilege('anon',c.oid,'SELECT') AS anon_read,
 has_table_privilege('authenticated',c.oid,'SELECT') AS member_read,
 (SELECT count(*) FROM pg_policy p WHERE p.polrelid=c.oid) AS policies
FROM expected e LEFT JOIN pg_class c ON c.relnamespace='public'::regnamespace
 AND c.relname=e.name AND c.relkind='r'
ORDER BY e.name;
