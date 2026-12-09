-- LifeCare V145 read-only hosted security gate. Catalog metadata only.
-- Run on the approved test project. Does not access application records.
WITH private_tables AS (
 SELECT c.oid,c.relname,c.relrowsecurity
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='lifecare_private' AND c.relkind IN ('r','p')
), api_functions AS (
 SELECT p.oid,p.proname,p.prosecdef,p.proconfig,n.nspname
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='public' AND p.proname LIKE 'lifecare\_%' ESCAPE '\'
), private_functions AS (
 SELECT p.oid,p.proname,p.proconfig
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='lifecare_private'
), roles AS (
 SELECT unnest(ARRAY['anon','authenticated','service_role']) AS role_name
), required_functions AS (
 SELECT unnest(ARRAY[
 'lifecare_tally_read_v46','lifecare_tally_commit_v46','lifecare_tally_rate_v48',
 'lifecare_tally_read_v51','lifecare_tally_commit_v51','lifecare_tally_event_read_v52',
 'lifecare_tally_event_commit_v52','lifecare_admin_attempt_v54','lifecare_workspace_read_v55',
 'lifecare_workspace_init_v55','lifecare_workspace_commit_v55','lifecare_diagnostic_record_v55',
 'lifecare_diagnostic_recent_v55','lifecare_workspace_restore_empty_v56',
 'lifecare_diagnostic_hour_count_v57','lifecare_alert_accept_v62',
 'lifecare_alert_status_v62','lifecare_alert_history_v62'
 ]) AS name
)
SELECT
 (SELECT count(*) FROM private_tables) AS private_table_count,
 (SELECT count(*) FROM private_tables WHERE relrowsecurity) AS rls_table_count,
 (SELECT count(*) FROM private_tables CROSS JOIN roles WHERE
 has_table_privilege(role_name,oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')) AS direct_table_grants,
 (SELECT count(*) FROM roles WHERE has_schema_privilege(role_name,'lifecare_private','USAGE,CREATE')) AS direct_schema_grants,
 (SELECT count(*) FROM api_functions) AS public_rpc_count,
 (SELECT count(*) FROM required_functions r WHERE NOT EXISTS (SELECT 1 FROM api_functions a WHERE a.proname=r.name)) AS missing_required_rpc,
 (SELECT count(*) FROM api_functions WHERE
 has_function_privilege('anon',oid,'EXECUTE') OR has_function_privilege('authenticated',oid,'EXECUTE') OR NOT has_function_privilege('service_role',oid,'EXECUTE')) AS rpc_permission_violations,
 (SELECT count(*) FROM private_functions) AS private_function_count,
 (SELECT count(*) FROM private_functions CROSS JOIN roles WHERE has_function_privilege(role_name,oid,'EXECUTE')) AS private_function_grants,
 (SELECT count(*) FROM api_functions WHERE NOT prosecdef OR NOT EXISTS (SELECT 1 FROM unnest(proconfig) s WHERE s LIKE 'search_path=%')) AS rpc_configuration_violations,
 false AS production_approved;
