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
\ir ../docs/cl360-saas-team-admin.sql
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
set role service_role;
select public.cl360_saas_issue_invitation('00000000-0000-0000-0000-00000000000a','invite-a@example.invalid','recruiter') as inva \gset
select public.cl360_saas_issue_invitation('00000000-0000-0000-0000-00000000000b','invite-b@example.invalid','recruiter') as invb \gset
select public.cl360_saas_issue_invitation('00000000-0000-0000-0000-00000000000a','admin-a@example.invalid','admin') as invadmin \gset
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
select public.test_expect(jsonb_array_length(public.cl360_saas_my_workspaces())=1,'only own authorized workspace');
select public.test_expect((public.cl360_saas_team_snapshot('00000000-0000-0000-0000-00000000000a')->>'members_total')::int=3,'owner sees A team only');
select public.test_expect((public.cl360_saas_team_snapshot('00000000-0000-0000-0000-00000000000a')::text not like '%invite-b@example.invalid%') and (public.cl360_saas_team_snapshot('00000000-0000-0000-0000-00000000000a')::text not like '%token_hash%'),'B invite and token hashes excluded');
do $$ begin
 begin perform public.cl360_saas_team_snapshot('00000000-0000-0000-0000-00000000000b'); raise exception 'cross org roster allowed';
 exception when insufficient_privilege then null; end;
 begin perform public.cl360_saas_suspend_member('00000000-0000-0000-0000-00000000000b','10000000-0000-0000-0000-000000000005'); raise exception 'cross org suspend allowed';
 exception when insufficient_privilege then null; end;
 begin perform public.cl360_saas_suspend_member('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000001'); raise exception 'self suspend allowed';
 exception when insufficient_privilege then null; end;
end $$;
select 'PASS: cross org roster, mutation and self suspension denied';
select public.test_expect(not public.cl360_saas_suspend_member('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000003'),'admin protected');
select public.test_expect(not public.cl360_saas_revoke_team_invite('00000000-0000-0000-0000-00000000000a',(:'invb'::jsonb->>'id')::uuid),'cross org invitation protected');
select public.test_expect(not public.cl360_saas_revoke_team_invite('00000000-0000-0000-0000-00000000000a',(:'invadmin'::jsonb->>'id')::uuid),'admin invitation protected');
select public.test_expect(public.cl360_saas_revoke_team_invite('00000000-0000-0000-0000-00000000000a',(:'inva'::jsonb->>'id')::uuid),'own recruiter invitation revoked');
select public.test_expect(public.cl360_saas_suspend_member('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000002'),'own recruiter suspended');
select public.test_expect(not has_table_privilege(current_user,'public.cl360_saas_team_audit','SELECT,INSERT,UPDATE,DELETE'),'audit protected');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
select public.test_expect(jsonb_array_length(public.cl360_saas_my_workspaces())=0,'suspended user loses workspace immediately');
do $$ begin
 begin perform public.cl360_saas_team_snapshot('00000000-0000-0000-0000-00000000000a'); raise exception 'suspended roster allowed';
 exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000005',false);
select public.test_expect(jsonb_array_length(public.cl360_saas_my_workspaces())=1,'B recruiter unaffected');
do $$ begin
 begin perform public.cl360_saas_team_snapshot('00000000-0000-0000-0000-00000000000b'); raise exception 'recruiter roster allowed';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
select public.test_expect((select count(*)=2 and count(distinct action)=2 from public.cl360_saas_team_audit),'two successful actions audited');
select public.test_expect((select status='active' from public.workspace_members where user_id='10000000-0000-0000-0000-000000000002'),'shared membership unchanged');
set role anon;
select public.test_expect(not has_function_privilege(current_user,'public.cl360_saas_team_snapshot(uuid)','EXECUTE'),'anonymous denied');
reset role;
