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
\ir ../docs/cl360-saas-client-provisioning.sql
\ir ../docs/cl360-saas-member-invitations.sql
\ir ../docs/cl360-saas-team-admin.sql
\ir ../docs/cl360-saas-recruiter-applications.sql
\ir ../docs/cl360-saas-recruiter-applications.sql
create function public.test_expect(ok boolean,label text) returns text language plpgsql security invoker as $$
begin if ok is distinct from true then raise exception 'FAIL: %',label; end if; return 'PASS: '||label; end $$;
insert into auth.users select ('10000000-0000-0000-0000-'||lpad(i::text,12,'0'))::uuid,'user'||i||'@example.invalid',now() from generate_series(1,5) i;
insert into public.profiles select id,split_part(email,'@',1),null from auth.users;
insert into public.organizations(id,name,slug,status) values
 ('00000000-0000-0000-0001-00000000000a','A','company-a','active'),('00000000-0000-0000-0001-00000000000b','B','company-b','active');
insert into public.workspaces(id,organization_id,name,slug,workspace_type,status) values
 ('00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0001-00000000000a','A jobs','a','client','active'),
 ('00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0001-00000000000b','B jobs','b','client','active');
insert into public.cl360_saas_workspaces(workspace_id,status) values ('00000000-0000-0000-0000-00000000000a','active'),('00000000-0000-0000-0000-00000000000b','active');
insert into public.workspace_members values
 ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000001','viewer','active'),
 ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000002','viewer','active'),
 ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000003','viewer','active'),
 ('00000000-0000-0000-0000-00000000000b','10000000-0000-0000-0000-000000000004','viewer','active'),
 ('00000000-0000-0000-0000-00000000000b','10000000-0000-0000-0000-000000000005','viewer','active');
insert into public.cl360_saas_memberships(workspace_id,user_id,role,status) values
 ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000001','owner','active'),
 ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000002','recruiter','active'),
 ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000003','admin','active'),
 ('00000000-0000-0000-0000-00000000000b','10000000-0000-0000-0000-000000000004','owner','active'),
 ('00000000-0000-0000-0000-00000000000b','10000000-0000-0000-0000-000000000005','recruiter','active');

-- Second recruiter in company A; first remains user2. User5 belongs to B.
insert into auth.users values('10000000-0000-0000-0000-000000000006','user6@example.invalid',now());
insert into public.profiles values('10000000-0000-0000-0000-000000000006','user6',null);
insert into public.workspace_members values('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000006','viewer','active');
insert into public.cl360_saas_memberships(workspace_id,user_id,role,status) values('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000006','recruiter','active');
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
select public.cl360_saas_create_application('00000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-000000000001','Synthetic A one','+52 1234567890','Guardia') as result \gset
select public.test_expect((:'result'::jsonb->>'created')::boolean,'new application created');
select set_config('test.application',:'result'::jsonb->>'id',false);
select public.test_expect(not (public.cl360_saas_create_application('00000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-000000000001','Synthetic A one','+521234567890','Guardia')->>'created')::boolean,'same request idempotent');
select public.test_expect((public.cl360_saas_recruiter_snapshot('00000000-0000-0000-0000-00000000000a')->>'total')::int=1,'own snapshot count');
select public.test_expect(not has_table_privilege(current_user,'public.cl360_saas_people','SELECT,INSERT,UPDATE,DELETE'),'no direct person access');
do $$ begin
 begin perform public.cl360_saas_create_application('00000000-0000-0000-0000-00000000000b',gen_random_uuid(),'Other client',null,'Guardia'); raise exception 'cross client create allowed'; exception when insufficient_privilege then null; end;
 begin perform public.cl360_saas_create_application('00000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-000000000001','Changed payload',null,'Guardia'); raise exception 'mutated replay allowed'; exception when invalid_parameter_value then null; end;
 begin perform public.cl360_saas_advance_application('00000000-0000-0000-0000-00000000000a',current_setting('test.application')::uuid,1,'hired'); raise exception 'invalid transition allowed'; exception when invalid_parameter_value then null; end;
end $$;
select public.test_expect((public.cl360_saas_advance_application('00000000-0000-0000-0000-00000000000a',current_setting('test.application')::uuid,1,'contacted')->>'version')::int=2,'first transition');
do $$ begin
 begin perform public.cl360_saas_advance_application('00000000-0000-0000-0000-00000000000a',current_setting('test.application')::uuid,1,'interview'); raise exception 'stale write allowed'; exception when serialization_failure then null; end;
end $$;
select public.cl360_saas_advance_application('00000000-0000-0000-0000-00000000000a',current_setting('test.application')::uuid,2,'interview');
select public.cl360_saas_advance_application('00000000-0000-0000-0000-00000000000a',current_setting('test.application')::uuid,3,'evaluation');
select public.cl360_saas_advance_application('00000000-0000-0000-0000-00000000000a',current_setting('test.application')::uuid,4,'hired');
select public.test_expect((public.cl360_saas_recruiter_snapshot('00000000-0000-0000-0000-00000000000a')->'counts'->>'hired')::int=1,'hired count');
select public.test_expect(jsonb_array_length(public.cl360_saas_application_history('00000000-0000-0000-0000-00000000000a',current_setting('test.application')::uuid))=5,'full original event history');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000006',false);
select public.test_expect((public.cl360_saas_recruiter_snapshot('00000000-0000-0000-0000-00000000000a')->>'total')::int=0,'same-company recruiter cannot see another portfolio');
do $$ begin
 begin perform public.cl360_saas_application_history('00000000-0000-0000-0000-00000000000a',current_setting('test.application')::uuid); raise exception 'same org history leak'; exception when insufficient_privilege then null; end;
 begin perform public.cl360_saas_advance_application('00000000-0000-0000-0000-00000000000a',current_setting('test.application')::uuid,5,'closed'); raise exception 'same org update allowed'; exception when insufficient_privilege then null; end;
end $$;
select public.test_expect((public.cl360_saas_create_application('00000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-000000000002','Synthetic A two','+521234567890','Guardia')->>'created')::boolean,'same phone does not silently merge or expose a person');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000005',false);
select public.test_expect((public.cl360_saas_recruiter_snapshot('00000000-0000-0000-0000-00000000000b')->>'total')::int=0,'other company has no data');
do $$ begin
 begin perform public.cl360_saas_recruiter_snapshot('00000000-0000-0000-0000-00000000000a'); raise exception 'cross company read allowed'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
do $$ begin
 begin perform public.cl360_saas_recruiter_snapshot('00000000-0000-0000-0000-00000000000a'); raise exception 'owner given recruiter route'; exception when insufficient_privilege then null; end;
end $$;
select public.cl360_saas_suspend_member('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000002');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
do $$ begin
 begin perform public.cl360_saas_recruiter_snapshot('00000000-0000-0000-0000-00000000000a'); raise exception 'suspended view allowed'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select public.test_expect((select count(*)=2 from public.cl360_saas_people),'two distinct explicit person records');
select public.test_expect((select count(*)=2 from public.cl360_saas_applications),'idempotency prevents duplicate submission');
select public.test_expect((select count(*)=6 from public.cl360_saas_application_events),'only successful writes recorded');
select public.test_expect((select hired_at is not null from public.cl360_saas_applications where id=current_setting('test.application')::uuid),'real server hire timestamp');
delete from public.workspace_members where workspace_id='00000000-0000-0000-0000-00000000000a' and user_id='10000000-0000-0000-0000-000000000002';
select public.test_expect((select assigned_user_id is null from public.cl360_saas_applications where id=current_setting('test.application')::uuid),'member removal preserves application and history');
set role anon;
select public.test_expect(not has_function_privilege(current_user,'public.cl360_saas_recruiter_snapshot(uuid)','EXECUTE'),'anonymous denied');
reset role;

-- Phase 1A: reuse the isolated multi-company fixture to verify Messenger read scope.
\ir cl360-saas-recruiter-inbox.sql
