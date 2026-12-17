-- CL360 SaaS inventory (metadata only). Run as an authorized database administrator.
-- No user records, function bodies, credentials or policy text are returned.
-- A zero count of hardcoded references is NOT proof of authorization safety.
begin read only;
with
pilot as (select 'c7ab2a78-08e0-4a29-8a3b-fadaf244002f'::text as id),
tables as (
 select c.oid,c.relname,c.relrowsecurity,
 exists(select 1 from pg_attribute a where a.attrelid=c.oid and a.attname='workspace_id' and a.attnum>0 and not a.attisdropped) as has_workspace
 from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where n.nspname='public' and left(c.relname,6)='cl360_' and c.relkind in ('r','p')
),
policies as (
 select p.tablename,p.policyname, p.cmd,
 strpos(coalesce(p.qual,'')||coalesce(p.with_check,''),pilot.id)>0 as pilot_bound,
 ('anon'=any(p.roles) or 'public'=any(p.roles)) as anonymous_role
 from pg_policies p cross join pilot where p.schemaname='public' and left(p.tablename,6)='cl360_'
),
functions as (
 select n.nspname,p.proname,p.prosecdef,
 strpos(p.prosrc,pilot.id)>0 as pilot_bound
 from pg_proc p join pg_namespace n on n.oid=p.pronamespace cross join pilot
 where (n.nspname='public' and left(p.proname,6)='cl360_') or n.nspname='cl360_team_private'
),
constraints as (
 select t.relname,c.conname
 from pg_constraint c join tables t on t.oid=c.conrelid cross join pilot
 where strpos(pg_get_constraintdef(c.oid),pilot.id)>0
)
select jsonb_build_object(
 'table_count',(select count(*) from tables),
 'rls_enabled',(select count(*) from tables where relrowsecurity),
 'tables_without_rls',coalesce((select jsonb_agg(relname order by relname) from tables where not relrowsecurity),'[]'::jsonb),
 'tables_without_workspace',coalesce((select jsonb_agg(relname order by relname) from tables where not has_workspace),'[]'::jsonb),
 'tables_without_policies',coalesce((select jsonb_agg(relname order by relname) from tables t where not exists(select 1 from policies p where p.tablename=t.relname)),'[]'::jsonb),
 'policy_count',(select count(*) from policies),
 'pilot_bound_policies',coalesce((select jsonb_agg(jsonb_build_object('table',tablename,'policy',policyname,'command',cmd) order by tablename,policyname) from policies where pilot_bound),'[]'::jsonb),
 'anonymous_role_policies',coalesce((select jsonb_agg(jsonb_build_object('table',tablename,'policy',policyname) order by tablename,policyname) from policies where anonymous_role),'[]'::jsonb),
 'function_count',(select count(*) from functions),
 'security_definer_count',(select count(*) from functions where prosecdef),
 'pilot_bound_functions',coalesce((select jsonb_agg(nspname||'.'||proname order by nspname,proname) from functions where pilot_bound),'[]'::jsonb),
 'pilot_bound_constraints',coalesce((select jsonb_agg(jsonb_build_object('table',relname,'constraint',conname) order by relname,conname) from constraints),'[]'::jsonb)
) as cl360_inventory;
commit;
