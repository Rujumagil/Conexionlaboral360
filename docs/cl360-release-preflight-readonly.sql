-- Stage/production metadata preflight, scoped to one workspace. No writes.
-- Provide workspace_id as a psql variable. Does not validate a backup.
\set ON_ERROR_STOP on
\if :{?workspace_id}
\else
\echo Required: psql -v workspace_id=UUID -f this-file.sql
\quit
\endif
begin transaction read only;
set local statement_timeout='8s';
select current_setting('server_version_num')::integer/10000 as pg_major,
 to_regprocedure('auth.uid()') is not null as auth_identity_available,
 to_regclass('public.cl360_saas_platform_operators') is not null as platform_catalog,
 to_regprocedure('public.cl360_saas_platform_overview()') is not null as platform_overview,
 to_regprocedure('public.cl360_saas_supervisor_report(uuid,date)') is not null as supervisor_report,
 to_regprocedure('public.cl360_saas_support_read_access(uuid)') is not null as support_diagnostics,
 exists(
  select 1 from pg_index i cross join lateral unnest(i.indkey::smallint[]) with ordinality e(attnum,ordinality)
  join pg_attribute a on a.attrelid=i.indrelid and a.attnum=e.attnum
  where i.indrelid='public.workspace_members'::regclass and i.indisunique and i.indisvalid and i.indpred is null and e.ordinality<=i.indnkeyatts
  group by i.indexrelid having array_agg(a.attname::text order by a.attname)=array['user_id','workspace_id']
 ) as shared_membership_unique;
select w.status='active' as workspace_active,o.status='active' as organization_active,w.workspace_type='client' as client_workspace
 from public.workspaces w join public.organizations o on o.id=w.organization_id where w.id=:'workspace_id'::uuid;
select count(*) filter(where p.status='active') as existing_active_recruiters,
 count(*) filter(where p.status='active' and m.status is distinct from 'active') as active_legacy_profiles_needing_review
 from public.cl360_recruiter_profiles p
 left join public.workspace_members m on m.workspace_id=p.workspace_id and m.user_id=p.user_id
 where p.workspace_id=:'workspace_id'::uuid;
rollback;
