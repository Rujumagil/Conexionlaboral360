\set ON_ERROR_STOP on
-- Disposable PostgreSQL only. Minimal schema with synthetic data; not a production mirror.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
grant usage on schema auth to authenticated;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,deleted_at timestamptz,banned_until timestamptz);
create table auth.sessions(id uuid primary key,user_id uuid not null,aal text,not_after timestamptz,factor_id uuid,created_at timestamptz,oauth_client_id uuid);
create table auth.mfa_factors(id uuid primary key,user_id uuid,status text,factor_type text);
create schema cl360_saas_private;
revoke all on schema cl360_saas_private from public;
grant usage on schema cl360_saas_private to authenticated;
create table public.cl360_saas_platform_operators(user_id uuid primary key,active boolean);
create table public.cl360_saas_platform_access_events(id bigint generated always as identity primary key,actor_id uuid,workspace_id uuid,previous_status text,next_status text,occurred_at timestamptz default now());
create table public.organizations(id uuid primary key,name text,status text);
create table public.workspaces(id uuid primary key,organization_id uuid,name text,workspace_type text,status text);
create table public.cl360_saas_workspaces(workspace_id uuid primary key,status text);
create table public.cl360_saas_memberships(workspace_id uuid,user_id uuid,status text,role text);
create table public.workspace_members(workspace_id uuid,user_id uuid,status text,role text);
create table public.cl360_saas_vacancies(workspace_id uuid,status text);
create table public.cl360_saas_applications(workspace_id uuid,stage text,created_at timestamptz,hired_at timestamptz);
create table public.conversations(workspace_id uuid,id uuid,channel text,metadata jsonb);
create table public.conversation_messages(workspace_id uuid,conversation_id uuid,direction text,external_message_id text,body text);
create table cl360_saas_private.thay_tenant_egress_leases(workspace_id uuid,conversation_id uuid,sender_kind text,state text,provider_mid text,created_at timestamptz);
create table public.cl360_saas_trial_intake(user_id uuid primary key,received_at timestamptz);
create table public.cl360_saas_trial_preparation(user_id uuid primary key);
create table public.cl360_saas_trial_access(user_id uuid primary key,expires_at timestamptz,revoked_at timestamptz,workspace_id uuid unique,internal_granted_at timestamptz);
create function cl360_saas_private.eterni_internal_grant(p_workspace uuid,p_user uuid,p_grant timestamptz,p_at timestamptz) returns boolean language sql stable as $$select p_workspace='40000000-0000-0000-0000-000000000005' and p_grant is not null and p_grant<=p_at$$;
create function public.test_expect(ok boolean,label text) returns text language plpgsql security invoker as $$begin if ok is distinct from true then raise exception 'FAIL: %',label; end if;raise notice 'PASS: %',label;return label;end$$;
\ir ../docs/cl360-saas-commercial-overview.candidate.sql
\ir ../docs/cl360-saas-commercial-overview.candidate.sql
select public.test_expect((select count(*) from cl360_saas_private.commercial_owner)=0,'owner catalog empty on install');
select public.test_expect(not has_function_privilege('anon','public.cl360_saas_commercial_overview(uuid)','execute'),'anonymous execute blocked');
select public.test_expect(not has_function_privilege('anon','public.cl360_saas_commercial_owner_state()','execute') and not has_function_privilege('anon','public.cl360_saas_commercial_set_availability(uuid,text,text)','execute'),'anonymous gate and writer blocked');
select public.test_expect(not has_function_privilege('service_role','public.cl360_saas_commercial_set_availability(uuid,text,text)','execute'),'service writer blocked');
select public.test_expect(not has_function_privilege('service_role','public.cl360_saas_commercial_overview(uuid)','execute'),'service role query blocked');
select public.test_expect(not has_table_privilege('authenticated','cl360_saas_private.commercial_owner','insert') and not has_table_privilege('authenticated','cl360_saas_private.commercial_owner','select'),'no client owner grant or direct read');
select public.test_expect(not has_table_privilege('service_role','cl360_saas_private.commercial_owner','insert'),'no API service owner grant');
insert into auth.users values ('10000000-0000-0000-0000-000000000001','owner@example.invalid',now(),null,null),('10000000-0000-0000-0000-000000000002','operator@example.invalid',now(),null,null),('10000000-0000-0000-0000-000000000003','recruiter@example.invalid',now(),null,null);
insert into auth.sessions values ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','aal2',now()+interval '1 day','60000000-0000-0000-0000-000000000001',now()),('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','aal2',null,'60000000-0000-0000-0000-000000000002',now());
insert into auth.mfa_factors values ('60000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','verified','totp'),('60000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','verified','totp');
insert into public.cl360_saas_platform_operators values ('10000000-0000-0000-0000-000000000001',true),('10000000-0000-0000-0000-000000000002',true);
insert into cl360_saas_private.commercial_owner(user_id,active) values ('10000000-0000-0000-0000-000000000001',true);
do $$begin
 insert into cl360_saas_private.commercial_owner(user_id,active) values ('10000000-0000-0000-0000-000000000002',true);
 raise exception 'FAIL singleton allows second owner';
exception when unique_violation then raise notice 'PASS: singleton denies second owner'; end$$;
insert into public.organizations values ('30000000-0000-0000-0000-000000000001','Empresa Alfa','active'),('30000000-0000-0000-0000-000000000002','Empresa Beta','inactive');
insert into public.workspaces values
('40000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','Reclutamiento A','client','active'),
('40000000-0000-0000-0000-000000000002','30000000-0000-0000-0000-000000000002','Reclutamiento B','client','active'),
('40000000-0000-0000-0000-000000000003','30000000-0000-0000-0000-000000000001','Otro producto','client','active'),
('40000000-0000-0000-0000-000000000004','30000000-0000-0000-0000-000000000001','Interno','internal','active'),
('40000000-0000-0000-0000-000000000005','30000000-0000-0000-0000-000000000001','Prueba interna','client','inactive');
insert into public.cl360_saas_workspaces values ('40000000-0000-0000-0000-000000000001','active'),('40000000-0000-0000-0000-000000000002','active'),('40000000-0000-0000-0000-000000000004','active'),('40000000-0000-0000-0000-000000000005','active');
insert into public.cl360_saas_memberships values
('40000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','active','recruiter'),
('40000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000003','active','recruiter'),
('40000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','active','recruiter'),
('40000000-0000-0000-0000-000000000005','10000000-0000-0000-0000-000000000002','active','recruiter');
insert into public.workspace_members values
('40000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','active','viewer'),
('40000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000003','inactive','viewer'),
('40000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','active','viewer'),
('40000000-0000-0000-0000-000000000005','10000000-0000-0000-0000-000000000002','inactive','viewer');
insert into public.cl360_saas_vacancies values ('40000000-0000-0000-0000-000000000001','active'),('40000000-0000-0000-0000-000000000001','closed'),('40000000-0000-0000-0000-000000000003','active');
insert into public.cl360_saas_applications values
('40000000-0000-0000-0000-000000000001','hired',now(),now()),('40000000-0000-0000-0000-000000000001','new',now(),null),('40000000-0000-0000-0000-000000000001','hired',now()-interval '2 months',now()-interval '2 months'),('40000000-0000-0000-0000-000000000003','hired',now(),now());
insert into public.conversations values
('40000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001','messenger','{"page_id":"111"}'),
('40000000-0000-0000-0000-000000000002','50000000-0000-0000-0000-000000000002','messenger','{"page_id":"222"}');
insert into public.conversation_messages values
('40000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001','outgoing','111:mid-1','private body'),
('40000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001','outgoing','111:mid-2','private body'),
('40000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001','outgoing','mid-2','duplicate body'),
('40000000-0000-0000-0000-000000000002','50000000-0000-0000-0000-000000000002','outgoing','mid-3','other workspace body');
insert into cl360_saas_private.thay_tenant_egress_leases values
('40000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001','thay','recorded','mid-1',now()),
('40000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001','thay','recorded','mid-2',now()),
('40000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001','thay','recorded','mid-3',now()),
('40000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001','thay','dispatching',null,now()),
('40000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001','thay','review',null,now()),
('40000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001','human','recorded','mid-1',now()),
('40000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001','thay','recorded','mid-1',now()-interval '2 months');
insert into public.cl360_saas_trial_intake values ('10000000-0000-0000-0000-000000000002',now()),('10000000-0000-0000-0000-000000000003',now()-interval '2 months');
insert into public.cl360_saas_trial_preparation values ('10000000-0000-0000-0000-000000000002');
insert into public.cl360_saas_trial_access values ('10000000-0000-0000-0000-000000000002',now()-interval '1 day',null,'40000000-0000-0000-0000-000000000005',now()-interval '1 month');
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
select set_config('request.jwt.claims','{"aal":"aal2","session_id":"20000000-0000-0000-0000-000000000001"}',false);
do $$declare r jsonb; a jsonb;begin
 perform public.test_expect(public.cl360_saas_commercial_owner_state()='authorized','owner session + exact factor authorized');
 r:=public.cl360_saas_commercial_overview();a:=r->'clients'->0;
 perform public.test_expect(jsonb_array_length(r->'clients')=3,'non-CL360 and internal spaces excluded');
 perform public.test_expect(a->>'company'='Empresa Alfa' and (r->'clients'->1->>'status')='unavailable','effective access status');
 perform public.test_expect(a->>'can_pause'='true' and a->>'can_resume'='false' and r->'clients'->1->>'can_pause'='false','eligible actions only');
 perform public.test_expect((r->'clients'->2->>'active_memberships')::int=1 and r->'clients'->2->>'status'='active' and r->'clients'->2->>'access_mode'='trial_or_internal' and r->'clients'->2->>'can_pause'='false','trial/internal grant exact runtime count and no writer');
 perform public.test_expect(jsonb_array_length(r->'recent_access')=0,'empty audit exact');
 perform public.test_expect((a->>'active_memberships')::int=1 and (r->'clients'->1->>'active_memberships')::int=0,'effective member access, no identities');
 perform public.test_expect((a->>'vacancies')::int=1 and (a->>'application_records')::int=2 and (a->>'hiring_records')::int=1,'exact ATS period and vacancy counts');
 perform public.test_expect((a->>'thay_reservations')::int=5 and (a->>'thay_confirmed')::int=1 and (a->>'thay_unreconciled')::int=4,'unique outgoing confirmation only; duplicate and foreign send excluded');
 perform public.test_expect(r->'trials'='{"received":1,"prepared":1,"activated":1,"current":0}'::jsonb,'unique trial records in period');
 perform public.test_expect(r->>'billing_configured'='false' and r->>'monetary_usage_attributed'='false' and r->>'candidate_quality_certified'='false','no fabricated commercial metrics');
 perform public.test_expect(not regexp_like(r::text,'private body|duplicate body|mid-|sender_kind|user_id|conversation_id|Otro producto|Interno'),'no PII, body, provider identifiers or shared product');
 perform public.test_expect(jsonb_array_length(public.cl360_saas_commercial_overview('40000000-0000-0000-0000-000000000001')->'clients')=2,'keyset pagination');
end$$;
select public.test_expect(public.cl360_saas_commercial_set_availability('40000000-0000-0000-0000-000000000001','active','suspended')='suspended','pause established CL360 workspace only');
select public.test_expect(public.cl360_saas_commercial_overview()->'clients'->0->>'can_resume'='true','resume available after pause');
do $$begin perform public.cl360_saas_commercial_set_availability('40000000-0000-0000-0000-000000000001','active','suspended');raise exception 'FAIL stale action';exception when serialization_failure then raise notice 'PASS: stale action denied';end$$;
do $$begin perform public.cl360_saas_commercial_set_availability('40000000-0000-0000-0000-000000000003','active','suspended');raise exception 'FAIL other product change';exception when insufficient_privilege then raise notice 'PASS: other product action denied';end$$;
do $$begin perform public.cl360_saas_commercial_set_availability('40000000-0000-0000-0000-000000000005','active','suspended');raise exception 'FAIL trial change';exception when insufficient_privilege then raise notice 'PASS: trial/internal action denied';end$$;
do $$begin perform public.cl360_saas_commercial_set_availability('40000000-0000-0000-0000-000000000004','active','suspended');raise exception 'FAIL internal change';exception when insufficient_privilege then raise notice 'PASS: internal action denied';end$$;
do $$begin perform public.cl360_saas_commercial_set_availability('40000000-0000-0000-0000-000000000002','active','suspended');raise exception 'FAIL unavailable change';exception when insufficient_privilege then raise notice 'PASS: unavailable organization action denied';end$$;
do $$begin perform public.cl360_saas_commercial_set_availability('40000000-0000-0000-0000-000000000001','pending','active');raise exception 'FAIL pending activation';exception when invalid_parameter_value then raise notice 'PASS: first activation denied';end$$;
select public.test_expect(public.cl360_saas_commercial_set_availability('40000000-0000-0000-0000-000000000001','suspended','active')='active','resume established CL360 workspace');
select public.test_expect(jsonb_array_length(public.cl360_saas_commercial_overview()->'recent_access')=2,'exact two confirmed audited changes');
do $$declare a jsonb:=public.cl360_saas_commercial_overview()->'recent_access';begin perform public.test_expect(not regexp_like(a::text,'actor_id|event_id|workspace_id|10000000'),'audit no personal or internal identifiers');end$$;
select set_config('request.jwt.claims','{"aal":"aal1","session_id":"20000000-0000-0000-0000-000000000001"}',false);
do $$begin perform public.cl360_saas_commercial_overview();raise exception 'FAIL aal1';exception when insufficient_privilege then raise notice 'PASS: aal1 denied';end$$;
do $$begin perform public.cl360_saas_commercial_set_availability('40000000-0000-0000-0000-000000000001','active','suspended');raise exception 'FAIL aal1 writer';exception when insufficient_privilege then raise notice 'PASS: aal1 writer denied';end$$;
select set_config('request.jwt.claims','{"aal":"aal2","session_id":"20000000-0000-0000-0000-000000000002"}',false);
do $$begin perform public.cl360_saas_commercial_overview();raise exception 'FAIL wrong session';exception when insufficient_privilege then raise notice 'PASS: wrong session denied';end$$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
do $$begin perform public.cl360_saas_commercial_overview();raise exception 'FAIL other active operator';exception when insufficient_privilege then raise notice 'PASS: other active operator denied';end$$;
select public.test_expect(public.cl360_saas_commercial_owner_state()='denied','other operator cannot enter enrollment');
do $$begin perform public.cl360_saas_commercial_set_availability('40000000-0000-0000-0000-000000000001','active','suspended');raise exception 'FAIL other writer';exception when insufficient_privilege then raise notice 'PASS: other operator writer denied';end$$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
do $$begin perform public.cl360_saas_commercial_overview();raise exception 'FAIL other recruiter';exception when insufficient_privilege then raise notice 'PASS: other recruiter denied';end$$;
reset role;
update auth.mfa_factors set status='unverified' where user_id='10000000-0000-0000-0000-000000000001';
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
select set_config('request.jwt.claims','{"aal":"aal2","session_id":"20000000-0000-0000-0000-000000000001"}',false);
do $$begin perform public.cl360_saas_commercial_overview();raise exception 'FAIL revoked factor';exception when insufficient_privilege then raise notice 'PASS: revoked factor denied';end$$;
reset role;
update auth.mfa_factors set status='verified' where user_id='10000000-0000-0000-0000-000000000001';
update auth.sessions set not_after=now()-interval '1 day' where user_id='10000000-0000-0000-0000-000000000001';
set role authenticated;
do $$begin perform public.cl360_saas_commercial_overview();raise exception 'FAIL expired session';exception when insufficient_privilege then raise notice 'PASS: expired session denied';end$$;
reset role;
update auth.sessions set not_after=null where user_id='10000000-0000-0000-0000-000000000001';
update cl360_saas_private.commercial_owner set active=false;
set role authenticated;
do $$begin perform public.cl360_saas_commercial_overview();raise exception 'FAIL revoked commercial owner';exception when insufficient_privilege then raise notice 'PASS: revoked commercial owner denied';end$$;
reset role;
update cl360_saas_private.commercial_owner set active=true;
update public.cl360_saas_platform_operators set active=false where user_id='10000000-0000-0000-0000-000000000001';
set role authenticated;
select public.test_expect(jsonb_array_length(public.cl360_saas_commercial_overview()->'clients')=3,'no platform operator permission needed for commercial read-only owner');
reset role;

-- Additional owner enrollment, revocation and identity tests.
update auth.sessions set oauth_client_id='70000000-0000-0000-0000-000000000001' where user_id='10000000-0000-0000-0000-000000000001';
set role authenticated;
select public.test_expect(public.cl360_saas_commercial_owner_state()='denied','delegated OAuth client session blocked');
reset role;
update auth.sessions set oauth_client_id=null where user_id='10000000-0000-0000-0000-000000000001';
update auth.sessions set factor_id='60000000-0000-0000-0000-000000000002' where user_id='10000000-0000-0000-0000-000000000001';
set role authenticated;
select public.test_expect(public.cl360_saas_commercial_owner_state()='denied','session linked to another account factor blocked');
reset role;
update auth.sessions set factor_id='60000000-0000-0000-0000-000000000001' where user_id='10000000-0000-0000-0000-000000000001';
update auth.users set banned_until=now()+interval '1 day' where id='10000000-0000-0000-0000-000000000001';
set role authenticated;
select public.test_expect(public.cl360_saas_commercial_owner_state()='denied','banned owner blocked');
do $$begin perform public.cl360_saas_commercial_set_availability('40000000-0000-0000-0000-000000000001','active','suspended');raise exception 'FAIL banned owner writer';exception when insufficient_privilege then raise notice 'PASS: banned owner writer blocked';end$$;
reset role;
update auth.users set banned_until=null where id='10000000-0000-0000-0000-000000000001';
update auth.sessions set aal='aal1',factor_id=null,created_at=now() where user_id='10000000-0000-0000-0000-000000000001';
set role authenticated;
select set_config('request.jwt.claims','{"aal":"aal1","session_id":"20000000-0000-0000-0000-000000000001"}',false);
select public.test_expect(public.cl360_saas_commercial_owner_state()='challenge','active owner aal1 can only challenge existing TOTP');
reset role;
delete from auth.mfa_factors where user_id='10000000-0000-0000-0000-000000000001';
set role authenticated;
select public.test_expect(public.cl360_saas_commercial_owner_state()='recovery_required','active owner without verified factor cannot auto enroll');
reset role;
update cl360_saas_private.commercial_owner set active=false,enrollment_session_id='20000000-0000-0000-0000-000000000001',enrollment_expires_at=now()+interval '5 minutes';
set role authenticated;
select public.test_expect(public.cl360_saas_commercial_owner_state()='enroll','explicit inactive owner fresh exact session may enroll');
do $$begin perform public.cl360_saas_commercial_overview();raise exception 'FAIL inactive owner sees data';exception when insufficient_privilege then raise notice 'PASS: enrollment eligibility does not expose data';end$$;
do $$begin perform public.cl360_saas_commercial_set_availability('40000000-0000-0000-0000-000000000001','active','suspended');raise exception 'FAIL inactive enrollment writer';exception when insufficient_privilege then raise notice 'PASS: enrollment eligibility does not allow access changes';end$$;
reset role;
update cl360_saas_private.commercial_owner set enrollment_session_id='20000000-0000-0000-0000-000000000002';
set role authenticated;
select public.test_expect(public.cl360_saas_commercial_owner_state()='pending','enrollment tied to exact session, no alternate login');
reset role;
update cl360_saas_private.commercial_owner set enrollment_session_id='20000000-0000-0000-0000-000000000001',enrollment_expires_at=now()+interval '25 minutes';
set role authenticated;
select public.test_expect(public.cl360_saas_commercial_owner_state()='pending','overlong enrollment grant denied');
reset role;
update cl360_saas_private.commercial_owner set enrollment_expires_at=now()-interval '1 minute';
set role authenticated;
select public.test_expect(public.cl360_saas_commercial_owner_state()='pending','expired enrollment grant denied');
reset role;
update auth.sessions set created_at=now()-interval '30 minutes' where user_id='10000000-0000-0000-0000-000000000001';
update cl360_saas_private.commercial_owner set enrollment_expires_at=now()+interval '5 minutes';
set role authenticated;
select public.test_expect(public.cl360_saas_commercial_owner_state()='pending','old aal1 session cannot enroll');
reset role;
update auth.sessions set aal='aal2',factor_id='60000000-0000-0000-0000-000000000001',created_at=now() where user_id='10000000-0000-0000-0000-000000000001';
insert into auth.mfa_factors values ('60000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','verified','totp');
set role authenticated;
select set_config('request.jwt.claims','{"aal":"aal2","session_id":"20000000-0000-0000-0000-000000000001"}',false);
select public.test_expect(public.cl360_saas_commercial_owner_state()='awaiting_activation','verified factor alone cannot activate commercial owner');
do $$begin perform public.cl360_saas_commercial_set_availability('40000000-0000-0000-0000-000000000001','active','suspended');raise exception 'FAIL verified inactive writer';exception when insufficient_privilege then raise notice 'PASS: verified inactive writer denied';end$$;
reset role;
select public.test_expect((select count(*) from public.cl360_saas_platform_access_events)=2,'all denied writes leave audit and access unchanged');
select public.test_expect((select status from public.cl360_saas_workspaces where workspace_id='40000000-0000-0000-0000-000000000001')='active','expected final active state');
