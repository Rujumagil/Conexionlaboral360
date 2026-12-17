\set ON_ERROR_STOP on
-- Disposable PostgreSQL only. Never execute on Compás One.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create function auth.uid() returns uuid language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
grant usage on schema auth to authenticated,anon,service_role;
grant execute on function auth.uid() to authenticated,anon,service_role;
-- Minimal shared schema contract from the production inventory; intentionally
-- deny client access to these parent tables to exercise private helper.
create table public.workspaces(id uuid primary key,status text not null);
create table public.workspace_members(
 workspace_id uuid references public.workspaces(id),
 user_id uuid not null,
 role text not null default 'viewer',
 status text not null,
 primary key(workspace_id,user_id)
);
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;

\ir ../docs/cl360-saas-access-foundation.sql
\ir ../docs/cl360-saas-access-foundation.sql
-- Fixtures A, B, C=outside product, D=suspended product, E=suspended shared workspace,
-- F=pending activation. Users 1/2 A; user 3 B; user 4 A inactive shared;
-- user 5 A active shared but no product role; user 6 A revoked product;
-- user 7 A+B active (multi-workspace); user 8 C and F.
insert into public.workspaces values
 ('00000000-0000-0000-0000-00000000000a','active'),
 ('00000000-0000-0000-0000-00000000000b','active'),
 ('00000000-0000-0000-0000-00000000000c','active'),
 ('00000000-0000-0000-0000-00000000000d','active'),
 ('00000000-0000-0000-0000-00000000000e','suspended'),
 ('00000000-0000-0000-0000-00000000000f','active');
insert into public.workspace_members(workspace_id,user_id,status) values
 ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000001','active'),
 ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000002','active'),
 ('00000000-0000-0000-0000-00000000000b','10000000-0000-0000-0000-000000000003','active'),
 ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000004','inactive'),
 ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000005','active'),
 ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000006','active'),
 ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000007','active'),
 ('00000000-0000-0000-0000-00000000000b','10000000-0000-0000-0000-000000000007','active'),
 ('00000000-0000-0000-0000-00000000000c','10000000-0000-0000-0000-000000000008','active'),
 ('00000000-0000-0000-0000-00000000000d','10000000-0000-0000-0000-000000000001','active'),
 ('00000000-0000-0000-0000-00000000000e','10000000-0000-0000-0000-000000000001','active'),
 ('00000000-0000-0000-0000-00000000000f','10000000-0000-0000-0000-000000000008','active');
update public.workspace_members set role='owner' where user_id='10000000-0000-0000-0000-000000000005';
set role service_role;
insert into public.cl360_saas_workspaces(workspace_id,status) values
 ('00000000-0000-0000-0000-00000000000a','active'),
 ('00000000-0000-0000-0000-00000000000b','active'),
 ('00000000-0000-0000-0000-00000000000d','suspended'),
 ('00000000-0000-0000-0000-00000000000e','active'),
 ('00000000-0000-0000-0000-00000000000f','pending');
insert into public.cl360_saas_memberships(workspace_id,user_id,role,status) values
 ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000001','owner','active'),
 ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000002','recruiter','active'),
 ('00000000-0000-0000-0000-00000000000b','10000000-0000-0000-0000-000000000003','admin','active'),
 ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000004','recruiter','active'),
 ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000006','recruiter','inactive'),
 ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000007','supervisor','active'),
 ('00000000-0000-0000-0000-00000000000b','10000000-0000-0000-0000-000000000007','collaborator','active'),
 ('00000000-0000-0000-0000-00000000000d','10000000-0000-0000-0000-000000000001','owner','active'),
 ('00000000-0000-0000-0000-00000000000e','10000000-0000-0000-0000-000000000001','owner','active'),
 ('00000000-0000-0000-0000-00000000000f','10000000-0000-0000-0000-000000000008','recruiter','active');
reset role;

create function public.test_expect(ok boolean,label text) returns text language plpgsql security invoker as $$
begin if ok is distinct from true then raise exception 'FAIL: %',label; end if; return 'PASS: '||label; end $$;
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
select public.test_expect((select count(*)=1 and min(role)='owner' from public.cl360_saas_memberships),'A owner only sees own active A membership; D/E blocked');
select public.test_expect((select count(*)=0 from public.cl360_saas_memberships where workspace_id='00000000-0000-0000-0000-00000000000b'),'A cannot list B even with explicit ID');
select public.test_expect(cl360_saas_private.caller_product_role('00000000-0000-0000-0000-00000000000b') is null,'A cannot resolve B role');
select public.test_expect(not has_table_privilege(current_user,'public.cl360_saas_workspaces','SELECT'),'activation catalog not exposed');
select public.test_expect(not has_table_privilege(current_user,'public.cl360_saas_memberships','INSERT,UPDATE,DELETE'),'no client write grants');
do $$ begin
 begin update public.cl360_saas_memberships set role='admin'; raise exception 'unexpected update allowed';
 exception when insufficient_privilege then null; end;
 begin insert into public.cl360_saas_memberships(workspace_id,user_id,role,status) values ('00000000-0000-0000-0000-00000000000b','10000000-0000-0000-0000-000000000001','owner','active'); raise exception 'unexpected insert allowed';
 exception when insufficient_privilege then null; end;
 begin delete from public.cl360_saas_memberships; raise exception 'unexpected delete allowed';
 exception when insufficient_privilege then null; end;
 begin update public.cl360_saas_workspaces set status='active'; raise exception 'unexpected activation allowed';
 exception when insufficient_privilege then null; end;
end $$;
select 'PASS: direct UPDATE/INSERT/DELETE and activation denied';
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
select public.test_expect((select count(*)=1 and min(role)='recruiter' from public.cl360_saas_memberships),'A recruiter sees only own role');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
select public.test_expect((select count(*)=1 and min(workspace_id::text)='00000000-0000-0000-0000-00000000000b' from public.cl360_saas_memberships),'B sees B only');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000004',false);
select public.test_expect((select count(*)=0 from public.cl360_saas_memberships),'inactive underlying membership denied');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000005',false);
select public.test_expect((select count(*)=0 from public.cl360_saas_memberships),'global owner without CL360 role denied');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000006',false);
select public.test_expect((select count(*)=0 from public.cl360_saas_memberships),'inactive CL360 role denied');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000007',false);
select public.test_expect((select count(*)=2 and count(distinct role)=2 from public.cl360_saas_memberships),'multiworkspace user gets only own two roles');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000008',false);
select public.test_expect((select count(*)=0 from public.cl360_saas_memberships),'unactivated C and pending F denied');
select set_config('request.jwt.claim.sub','',false);
select public.test_expect((select count(*)=0 from public.cl360_saas_memberships),'missing identity denied');
reset role;
set role anon;
select public.test_expect(not has_table_privilege(current_user,'public.cl360_saas_memberships','SELECT'),'anonymous cannot read');
select public.test_expect(not has_schema_privilege(current_user,'cl360_saas_private','USAGE'),'anonymous cannot use private schema');
reset role;
set role service_role;
do $$ begin
 begin insert into public.cl360_saas_memberships(workspace_id,user_id,role,status) values ('00000000-0000-0000-0000-00000000000b','10000000-0000-0000-0000-000000000002','recruiter','active'); raise exception 'unexpected cross membership';
 exception when foreign_key_violation then null; end;
 begin update public.cl360_saas_memberships set role='sales'; raise exception 'unexpected global role';
 exception when check_violation then null; end;
end $$;
select 'PASS: composite membership FK and role check';
update public.cl360_saas_workspaces set status='suspended' where workspace_id='00000000-0000-0000-0000-00000000000a';
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000007',false);
select public.test_expect((select count(*)=1 and min(role)='collaborator' from public.cl360_saas_memberships),'live suspension blocks A without JWT refresh');
reset role;
update public.workspace_members set status='inactive' where workspace_id='00000000-0000-0000-0000-00000000000b' and user_id='10000000-0000-0000-0000-000000000007';
set role authenticated;
select public.test_expect((select count(*)=0 from public.cl360_saas_memberships),'live shared revocation immediately blocks remaining access');
reset role;
delete from public.workspace_members where workspace_id='00000000-0000-0000-0000-00000000000b' and user_id='10000000-0000-0000-0000-000000000007';
select public.test_expect((select count(*)=0 from public.cl360_saas_memberships where workspace_id='00000000-0000-0000-0000-00000000000b' and user_id='10000000-0000-0000-0000-000000000007'),'membership removal cascades product role');
