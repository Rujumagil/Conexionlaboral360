\set ON_ERROR_STOP on
\ir cl360-saas-platform-admin.sql
\ir ../docs/cl360-saas-platform-overview.sql
\ir ../docs/cl360-saas-platform-overview.sql
select public.test_expect(not has_function_privilege('anon','public.cl360_saas_platform_overview()','execute'),'anonymous cannot view overview');
update public.cl360_saas_platform_operators set active=true;
insert into public.workspaces(id,organization_id,name,slug,workspace_type,status) values
 ('00000000-0000-0000-0000-00000000000d','00000000-0000-0000-0001-00000000000a','Second A recruiting','second','client','inactive');
insert into public.cl360_saas_workspaces values ('00000000-0000-0000-0000-00000000000d','active',now());
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
select public.cl360_saas_platform_overview() as result \gset
select public.test_expect(:'result'::jsonb->'counts'='{"companies":2,"spaces":3,"active":1,"pending":1,"suspended":0,"unavailable":1}'::jsonb,'distinct companies and effective workspace states');
select public.test_expect(jsonb_array_length(:'result'::jsonb->'recent')=2 and (:'result'::jsonb->'recent'->0->>'by_me')='true','recent changes and own actor label');
select public.test_expect(not regexp_like(:'result','actor_id|candidate|email|phone|user_id|Other product'),'overview omits personal and other product data');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
do $$begin
 perform public.cl360_saas_platform_overview();raise exception 'FAIL coordinator gets overview';
exception when insufficient_privilege then null; end $$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
do $$begin
 perform public.cl360_saas_platform_overview();raise exception 'FAIL recruiter gets overview';
exception when insufficient_privilege then null; end $$;
reset role;
update public.cl360_saas_platform_operators set active=false;
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
do $$begin
 perform public.cl360_saas_platform_overview();raise exception 'FAIL revoked operator gets overview';
exception when insufficient_privilege then null; end $$;
reset role;
