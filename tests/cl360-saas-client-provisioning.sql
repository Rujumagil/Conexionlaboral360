\set ON_ERROR_STOP on
-- Isolated fixture; NEVER run on an existing Compás environment.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create function auth.uid() returns uuid language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to authenticated;
create table public.organizations(id uuid primary key default gen_random_uuid(), name text not null, slug text not null unique, status text not null);
create table public.workspaces(id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id), name text not null, slug text not null, business_name text, workspace_type text not null, status text not null, unique(organization_id,slug));
create table public.workspace_members(workspace_id uuid not null references public.workspaces(id),user_id uuid not null,role text not null,status text not null,unique(workspace_id,user_id));
alter table public.organizations enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
grant select,insert,update on public.organizations,public.workspaces,public.workspace_members to service_role;
\ir ../docs/cl360-saas-access-foundation.sql
\ir ../docs/cl360-saas-client-provisioning.sql
\ir ../docs/cl360-saas-client-provisioning.sql
create function public.test_expect(ok boolean,label text) returns text language plpgsql security invoker as $$
begin if ok is distinct from true then raise exception 'FAIL: %',label; end if; return 'PASS: '||label; end $$;
insert into public.organizations(name,slug,status) values('Existing customer','existing','active');
insert into public.workspaces(organization_id,name,slug,workspace_type,status) select id,'Existing pilot','pilot','client','active' from public.organizations where slug='existing';

set role authenticated;
select public.test_expect(not has_function_privilege(current_user,'public.cl360_saas_register_client(uuid,text,text,text,text)','EXECUTE'),'authenticated cannot call provisioning');
do $$ begin
 begin perform public.cl360_saas_register_client(gen_random_uuid(),'Other client','other-client','Recruiting','recruiting'); raise exception 'unexpected call';
 exception when insufficient_privilege then null; end;
end $$;
select public.test_expect(not has_table_privilege(current_user,'public.cl360_saas_provisioning_requests','SELECT,INSERT,UPDATE,DELETE'),'registry inaccessible to browser');
reset role;
set role anon;
select public.test_expect(not has_function_privilege(current_user,'public.cl360_saas_register_client(uuid,text,text,text,text)','EXECUTE'),'anonymous cannot call');
reset role;
set role service_role;
select public.test_expect((public.cl360_saas_register_client('10000000-0000-0000-0000-000000000001','Test company A','test-company-a','Recruiting','recruiting')->>'created')::boolean,'first registration created');
select public.test_expect((select count(*)=1 from public.cl360_saas_workspaces s join public.workspaces w on w.id=s.workspace_id join public.organizations o on o.id=w.organization_id where s.status='pending' and w.status='inactive' and w.workspace_type='client' and o.slug='test-company-a'),'new organization with inactive workspace and pending activation');
select public.test_expect((select count(*)=0 from public.workspace_members),'no shared membership created');
select public.test_expect((select count(*)=0 from public.cl360_saas_memberships),'no CL360 role created');
select public.test_expect(not (public.cl360_saas_register_client('10000000-0000-0000-0000-000000000001','Test company A','test-company-a','Recruiting','recruiting')->>'created')::boolean,'identical retry idempotent');
select public.test_expect((select count(*)=1 from public.cl360_saas_provisioning_requests),'exactly one provisioning record');
do $$ begin
 begin perform public.cl360_saas_register_client('10000000-0000-0000-0000-000000000001','Different','test-company-a','Recruiting','recruiting'); raise exception 'unexpected modified replay';
 exception when invalid_parameter_value then null; end;
 begin perform public.cl360_saas_register_client('10000000-0000-0000-0000-000000000002','Other','existing','Recruiting','recruiting'); raise exception 'unexpected existing slug adoption';
 exception when unique_violation then null; end;
 begin perform public.cl360_saas_register_client('10000000-0000-0000-0000-000000000003','Other','INVALID SLUG','Recruiting','recruiting'); raise exception 'unexpected invalid slug';
 exception when invalid_parameter_value then null; end;
end $$;
select 'PASS: mutated replay, existing organization adoption, invalid input denied';
select public.test_expect((select count(*)=1 from public.workspaces where slug='pilot' and status='active'),'existing pilot unchanged');
select public.test_expect((public.cl360_saas_register_client('10000000-0000-0000-0000-000000000004','Test company B','test-company-b','Recruiting','recruiting')->>'created')::boolean,'second company created independently');
select public.test_expect((select count(distinct organization_id)=2 and count(distinct workspace_id)=2 from public.cl360_saas_provisioning_requests),'separate identifiers per client');
update public.cl360_saas_workspaces set status='suspended' where workspace_id=(select workspace_id from public.cl360_saas_provisioning_requests where request_id='10000000-0000-0000-0000-000000000001');
select public.cl360_saas_register_client('10000000-0000-0000-0000-000000000001','Test company A','test-company-a','Recruiting','recruiting');
select public.test_expect((select s.status='suspended' from public.cl360_saas_workspaces s join public.cl360_saas_provisioning_requests p using(workspace_id) where p.request_id='10000000-0000-0000-0000-000000000001'),'retry does not reactivate suspended client');
reset role;
-- Simulate a shared insert trigger or constraint failure: prove atomic rollback.
alter table public.workspaces add constraint test_failure check (name <> 'Fail workspace');
set role service_role;
do $$ begin
 begin perform public.cl360_saas_register_client('10000000-0000-0000-0000-000000000005','Fail company','fail-company','Fail workspace','recruiting'); raise exception 'unexpected constraint pass';
 exception when check_violation then null; end;
end $$;
select public.test_expect((select count(*)=0 from public.organizations where slug='fail-company'),'failed workspace insertion rolls organization back');
select public.test_expect((select count(*)=2 from public.cl360_saas_provisioning_requests),'failed call leaves no registration');
reset role;
