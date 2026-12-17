\set ON_ERROR_STOP on
-- Disposable PostgreSQL only.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to authenticated;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
create table public.profiles(id uuid primary key references auth.users(id),display_name text,full_name text);
create table public.organizations(id uuid primary key default gen_random_uuid(),name text not null,slug text not null unique,status text not null);
create table public.workspaces(id uuid primary key default gen_random_uuid(),organization_id uuid not null references public.organizations(id),name text not null,slug text not null,business_name text,workspace_type text not null,status text not null,unique(organization_id,slug));
create table public.workspace_members(workspace_id uuid not null references public.workspaces(id),user_id uuid not null references public.profiles(id),role text not null,status text not null,unique(workspace_id,user_id));
alter table public.organizations enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
grant select,insert,update on public.organizations,public.workspaces,public.workspace_members to service_role;
\ir ../docs/cl360-saas-access-foundation.sql
\ir ../docs/cl360-saas-platform-admin.sql
\ir ../docs/cl360-saas-platform-admin.sql
create function public.test_expect(ok boolean,label text) returns text language plpgsql security invoker as $$
begin if ok is distinct from true then raise exception 'FAIL: %',label; end if; return 'PASS: '||label; end $$;
insert into auth.users values ('10000000-0000-0000-0000-000000000001','operator@example.invalid',now()),('10000000-0000-0000-0000-000000000002','coordinator@example.invalid',now()),('10000000-0000-0000-0000-000000000003','recruiter@example.invalid',now());
insert into public.profiles(id) select id from auth.users;
insert into public.organizations(id,name,slug,status) values ('00000000-0000-0000-0001-00000000000a','A','company-a','active'),('00000000-0000-0000-0001-00000000000b','B','company-b','active');
insert into public.workspaces(id,organization_id,name,slug,workspace_type,status) values
 ('00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0001-00000000000a','A recruiting','recruiting','client','active'),
 ('00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0001-00000000000b','B recruiting','recruiting','client','active'),
 ('00000000-0000-0000-0000-00000000000c','00000000-0000-0000-0001-00000000000b','Other product','external','client','active');
insert into public.cl360_saas_workspaces values ('00000000-0000-0000-0000-00000000000a','active',now()),('00000000-0000-0000-0000-00000000000b','pending',now());
insert into public.workspace_members values
 ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000002','viewer','active'),
 ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000003','viewer','active');
insert into public.cl360_saas_memberships(workspace_id,user_id,role,status) values
 ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000002','supervisor','active'),
 ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000003','recruiter','active');
insert into public.cl360_saas_platform_operators values ('10000000-0000-0000-0000-000000000001',true);
select public.test_expect(not has_function_privilege('anon','public.cl360_saas_platform_companies(uuid)','execute'),'anonymous cannot call platform');
select public.test_expect(not has_table_privilege('authenticated','public.cl360_saas_platform_operators','select'),'operator catalog is not exposed');
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
select public.test_expect(jsonb_array_length(public.cl360_saas_platform_companies())=2,'only registered CL360 companies appear');
select public.test_expect(jsonb_array_length(public.cl360_saas_platform_companies('00000000-0000-0000-0000-00000000000a'))=1,'keyset cursor');
select public.test_expect((select count(*) from public.cl360_saas_memberships)=0,'global operator receives no recruitment membership');
select public.test_expect(not regexp_like(public.cl360_saas_platform_companies()::text,'candidate|email|phone|recruiter_id'),'no personal details in response');
do $$begin
 perform public.cl360_saas_platform_set_availability('00000000-0000-0000-0000-00000000000b','pending','active');
 raise exception 'FAIL pending activation';
exception when invalid_parameter_value then null; end $$;
select public.test_expect(public.cl360_saas_platform_set_availability('00000000-0000-0000-0000-00000000000a','active','suspended')='suspended','operator suspends already active CL360');
do $$begin
 perform public.cl360_saas_platform_set_availability('00000000-0000-0000-0000-00000000000a','active','suspended');
 raise exception 'FAIL stale change';
exception when serialization_failure then null; end $$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
select public.test_expect((select count(*) from public.cl360_saas_memberships)=0,'paused product hides access');
do $$begin
 perform public.cl360_saas_platform_companies();
 raise exception 'FAIL supervisor catalog';
exception when insufficient_privilege then null; end $$;
do $$begin
 perform public.cl360_saas_platform_set_availability('00000000-0000-0000-0000-00000000000a','suspended','active');
 raise exception 'FAIL supervisor changes company';
exception when insufficient_privilege then null; end $$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
select public.test_expect(public.cl360_saas_platform_set_availability('00000000-0000-0000-0000-00000000000a','suspended','active')='active','operator restores product without changing members');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
select public.test_expect((select count(*) from public.cl360_saas_memberships)=1,'recruiter retains own access');
do $$begin
 perform public.cl360_saas_platform_companies();
 raise exception 'FAIL recruiter catalog';
exception when insufficient_privilege then null; end $$;
reset role;
select public.test_expect((select count(*) from public.cl360_saas_platform_access_events)=2,'only confirmed transitions audited');
select public.test_expect((select count(*) from public.cl360_saas_memberships)=2,'original memberships unchanged');
update public.cl360_saas_platform_operators set active=false;
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
do $$begin
 perform public.cl360_saas_platform_companies();
 raise exception 'FAIL revoked role';
exception when insufficient_privilege then null; end $$;
reset role;
