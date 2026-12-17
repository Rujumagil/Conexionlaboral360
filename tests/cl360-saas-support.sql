\set ON_ERROR_STOP on
\ir cl360-saas-platform-admin.sql
\ir ../docs/cl360-saas-support.sql
\ir ../docs/cl360-saas-support.sql
update public.cl360_saas_platform_operators set active=true;
insert into public.cl360_saas_support_contacts values ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000001');
insert into auth.users values ('10000000-0000-0000-0000-000000000004','unassigned@example.invalid',now());
select public.test_expect(not has_function_privilege('anon','public.cl360_saas_support_feed()','execute'),'anonymous denied');
select public.test_expect(not has_table_privilege('authenticated','public.cl360_saas_support_grants','select'),'grants have no direct browser access');

set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000004',false);
do $$begin
 perform public.cl360_saas_support_feed();raise exception 'FAIL unassigned support';
exception when insufficient_privilege then null;end $$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
select public.test_expect(jsonb_array_length(public.cl360_saas_support_feed()->'tickets')=0,'operator has no unsolicited support');
do $$begin
 perform public.cl360_saas_support_request('00000000-0000-0000-0000-00000000000a','access');raise exception 'FAIL self authorization';
exception when insufficient_privilege then null;end $$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
do $$begin
 perform public.cl360_saas_support_request('00000000-0000-0000-0000-00000000000a','access');raise exception 'FAIL recruiter authorization';
exception when insufficient_privilege then null;end $$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
do $$begin
 perform public.cl360_saas_support_request('00000000-0000-0000-0000-00000000000b','access');raise exception 'FAIL wrong workspace';
exception when insufficient_privilege then null;end $$;
select public.cl360_saas_support_request('00000000-0000-0000-0000-00000000000a','access') as first \gset
select set_config('cl360_test.ticket', :'first',false);
select public.test_expect(public.cl360_saas_support_request('00000000-0000-0000-0000-00000000000a','access')=:'first'::uuid,'same authorization replayed without duplicate');
do $$begin
 perform public.cl360_saas_support_read_access(current_setting('cl360_test.ticket')::uuid);raise exception 'FAIL coordinator reads as operator';
exception when insufficient_privilege then null;end $$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
select public.test_expect(jsonb_array_length(public.cl360_saas_support_feed()->'tickets')=1,'operator sees only enabled grant');
select public.cl360_saas_support_read_access(:'first'::uuid) as reading \gset
select public.test_expect((:'reading'::jsonb->>'recruiters_active')::int=1 and (:'reading'::jsonb->>'coordinators_active')::int=1,'aggregate counters only');
select public.test_expect(not regexp_like(:'reading','candidate|example.invalid|phone|profile_id'),'diagnostics omit personal records');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
select public.test_expect(public.cl360_saas_support_revoke(:'first'::uuid),'coordinator revokes');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
do $$begin
 perform public.cl360_saas_support_read_access(current_setting('cl360_test.ticket')::uuid);raise exception 'FAIL read after revoked';
exception when insufficient_privilege then null;end $$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
select public.cl360_saas_support_request('00000000-0000-0000-0000-00000000000a','configuration') as second \gset
select set_config('cl360_test.ticket', :'second',false);
reset role;
update public.cl360_saas_support_grants set valid_until=clock_timestamp()-interval '1 minute' where id=:'second'::uuid;
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
do $$begin
 perform public.cl360_saas_support_read_access(current_setting('cl360_test.ticket')::uuid);raise exception 'FAIL expired';
exception when insufficient_privilege then null;end $$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
select public.cl360_saas_support_request('00000000-0000-0000-0000-00000000000a','permissions') as third \gset
select set_config('cl360_test.ticket', :'third',false);
reset role;
update public.cl360_saas_memberships set status='inactive' where user_id='10000000-0000-0000-0000-000000000002';
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
do $$begin
 perform public.cl360_saas_support_read_access(current_setting('cl360_test.ticket')::uuid);raise exception 'FAIL stale approving role';
exception when insufficient_privilege then null;end $$;
reset role;
select public.test_expect((select count(*) from public.cl360_saas_support_events)=5,'one audit event per authorization, allowed read or revocation');
select public.test_expect((select count(*) from public.cl360_saas_memberships where user_id='10000000-0000-0000-0000-000000000003' and status='active')=1,'recruiter assignment untouched');
