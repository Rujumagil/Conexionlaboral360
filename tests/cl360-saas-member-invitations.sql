\set ON_ERROR_STOP on
-- Disposable PostgreSQL fixture only.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to authenticated;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
create table public.profiles(id uuid primary key references auth.users(id));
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
\ir ../docs/cl360-saas-member-invitations.sql
create function public.test_expect(ok boolean,label text) returns text language plpgsql security invoker as $$
begin if ok is distinct from true then raise exception 'FAIL: %',label; end if; return 'PASS: '||label; end $$;
insert into auth.users select ('10000000-0000-0000-0000-'||lpad(i::text,12,'0'))::uuid,'user'||i||'@example.invalid',case when i=3 then null else now() end from generate_series(1,9) i;
insert into public.profiles select id from auth.users;
insert into public.organizations(id,name,slug,status) values
 ('00000000-0000-0000-0001-00000000000a','Company A','company-a','active'),('00000000-0000-0000-0001-00000000000b','Company B','company-b','active');
insert into public.workspaces(id,organization_id,name,slug,workspace_type,status) values
 ('00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0001-00000000000a','A','a','client','active'),
 ('00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0001-00000000000b','B','b','client','active');
insert into public.cl360_saas_workspaces(workspace_id,status) values ('00000000-0000-0000-0000-00000000000a','active'),('00000000-0000-0000-0000-00000000000b','active');
insert into public.workspace_members values
 ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000004','viewer','inactive'),
 ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000007','viewer','active'),
 ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000009','support','active');
insert into public.cl360_saas_memberships(workspace_id,user_id,role,status) values ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000007','recruiter','inactive');
set role service_role;
select public.cl360_saas_issue_invitation('00000000-0000-0000-0000-00000000000a',' USER1@example.invalid ','recruiter') as invite1 \gset
select public.cl360_saas_issue_invitation('00000000-0000-0000-0000-00000000000a','user3@example.invalid','recruiter') as invite3 \gset
select public.cl360_saas_issue_invitation('00000000-0000-0000-0000-00000000000a','user4@example.invalid','recruiter') as invite4 \gset
select public.cl360_saas_issue_invitation('00000000-0000-0000-0000-00000000000a','user5@example.invalid','recruiter') as invite5 \gset
select public.cl360_saas_issue_invitation('00000000-0000-0000-0000-00000000000a','user6@example.invalid','recruiter') as invite6 \gset
select public.cl360_saas_issue_invitation('00000000-0000-0000-0000-00000000000a','user7@example.invalid','admin') as invite7 \gset
select public.cl360_saas_issue_invitation('00000000-0000-0000-0000-00000000000b','user8@example.invalid','recruiter') as invite8 \gset
select public.cl360_saas_issue_invitation('00000000-0000-0000-0000-00000000000a','user9@example.invalid','supervisor') as invite9 \gset
select public.test_expect((select count(*)=8 and bool_and(octet_length(token_hash)=32) from public.cl360_saas_invitations),'only hashes stored');
do $$ begin
 begin perform public.cl360_saas_issue_invitation('00000000-0000-0000-0000-00000000000a','user1@example.invalid','admin'); raise exception 'duplicate pending allowed';
 exception when unique_violation then null; end;
end $$;
select public.test_expect(not public.cl360_saas_revoke_invitation('00000000-0000-0000-0000-00000000000b',(:'invite5'::jsonb->>'id')::uuid),'wrong workspace revoke denied');
select public.test_expect(public.cl360_saas_revoke_invitation('00000000-0000-0000-0000-00000000000a',(:'invite5'::jsonb->>'id')::uuid),'correct workspace revoke succeeds');
update public.cl360_saas_invitations set expires_at=now()-interval '1 day' where id=(:'invite6'::jsonb->>'id')::uuid;
reset role;
update public.organizations set status='suspended' where slug='company-b';
set role service_role;
do $$ begin
 begin perform public.cl360_saas_issue_invitation('00000000-0000-0000-0000-00000000000b','another@example.invalid','admin'); raise exception 'suspended org issue allowed';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
set role anon;
select public.test_expect(not has_function_privilege(current_user,'public.cl360_saas_accept_invitation(uuid)','EXECUTE'),'anonymous accept denied');
reset role;
set role authenticated;
select public.test_expect(not has_function_privilege(current_user,'public.cl360_saas_issue_invitation(uuid,text,text)','EXECUTE'),'browser cannot issue');
select public.test_expect(not has_function_privilege(current_user,'public.cl360_saas_revoke_invitation(uuid,uuid)','EXECUTE'),'browser cannot revoke');
select public.test_expect(not has_table_privilege(current_user,'public.cl360_saas_invitations','SELECT,INSERT,UPDATE,DELETE'),'browser cannot read or modify invitation catalog');
select set_config('cl360.test_token',:'invite1'::jsonb->>'token',false);
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
do $$ begin
 begin perform public.cl360_saas_accept_invitation(current_setting('cl360.test_token')::uuid); raise exception 'wrong recipient accepted';
 exception when insufficient_privilege then null; end;
end $$;
select 'PASS: wrong recipient rejected';
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
select public.test_expect((public.cl360_saas_accept_invitation((:'invite1'::jsonb->>'token')::uuid)->>'accepted')::boolean,'verified matching recipient accepted');
select public.test_expect((select count(*)=1 and min(role)='recruiter' from public.cl360_saas_memberships),'recipient gets assigned CL360 role only');
do $$ begin
 begin perform public.cl360_saas_accept_invitation(current_setting('cl360.test_token')::uuid); raise exception 'replay accepted';
 exception when insufficient_privilege then null; end;
end $$;
select 'PASS: consumed token rejected';
-- Reuse a test helper only in fixture to exercise each denied case.
reset role;
create function public.expect_denied(token uuid,label text) returns text language plpgsql security invoker as $$
begin
 begin perform public.cl360_saas_accept_invitation(token); raise exception 'FAIL: %',label;
 exception when insufficient_privilege then return 'PASS: '||label; end;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
select public.expect_denied((:'invite3'::jsonb->>'token')::uuid,'unverified email');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000004',false);
select public.expect_denied((:'invite4'::jsonb->>'token')::uuid,'inactive shared membership');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000005',false);
select public.expect_denied((:'invite5'::jsonb->>'token')::uuid,'revoked token');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000006',false);
select public.expect_denied((:'invite6'::jsonb->>'token')::uuid,'expired token');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000007',false);
select public.expect_denied((:'invite7'::jsonb->>'token')::uuid,'existing inactive CL360 role cannot be reactivated or upgraded');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000008',false);
select public.expect_denied((:'invite8'::jsonb->>'token')::uuid,'suspended parent organization');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000009',false);
select public.test_expect((public.cl360_saas_accept_invitation((:'invite9'::jsonb->>'token')::uuid)->>'role')='supervisor','existing active shared member gets product-specific role');
reset role;
select public.test_expect((select role='viewer' from public.workspace_members where user_id='10000000-0000-0000-0000-000000000001'),'new shared membership viewer only');
select public.test_expect((select role='support' from public.workspace_members where user_id='10000000-0000-0000-0000-000000000009'),'existing shared role preserved');
select public.test_expect((select status='inactive' from public.workspace_members where user_id='10000000-0000-0000-0000-000000000004'),'inactive shared remains unchanged');
select public.test_expect((select status='inactive' and role='recruiter' from public.cl360_saas_memberships where user_id='10000000-0000-0000-0000-000000000007'),'inactive product role unchanged');
select public.test_expect((select count(*)=2 from public.cl360_saas_invitations where status='accepted'),'only two valid acceptances');
update public.organizations set status='suspended' where slug='company-a';
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
select public.test_expect((select count(*)=0 from public.cl360_saas_memberships),'parent suspension immediately denies existing member');
reset role;
