\set ON_ERROR_STOP on
\ir cl360-saas-interviews.sql
\ir ../docs/cl360-saas-calendar.sql
\ir ../docs/cl360-saas-calendar.sql
-- Two companies and two recruiters in A already exist from dependency fixture.
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
select set_config('test.cal_start',(date_trunc('day',now())+interval '10 days')::text,false);
select set_config('test.cal_end',(current_setting('test.cal_start')::timestamptz+interval '1 day')::text,false);
select set_config('test.cal_app',(public.cl360_saas_create_linked_application('00000000-0000-0000-0000-00000000000a',gen_random_uuid(),'Agenda A QA',null,current_setting('test.vacancy')::uuid)->>'id'),false);
select set_config('test.cal_app2',(public.cl360_saas_create_linked_application('00000000-0000-0000-0000-00000000000a',gen_random_uuid(),'Agenda A2 QA',null,current_setting('test.vacancy')::uuid)->>'id'),false);
select set_config('test.cal_id',(public.cl360_saas_interview_command('00000000-0000-0000-0000-00000000000a',current_setting('test.cal_app')::uuid,gen_random_uuid(),'schedule',null,null,current_setting('test.cal_start')::timestamptz+interval '10 hours',current_setting('test.cal_start')::timestamptz+interval '11 hours','in_person','Privado no se muestra en calendario')->>'id'),false);
do $$ begin
 begin perform public.cl360_saas_interview_command('00000000-0000-0000-0000-00000000000a',current_setting('test.cal_app2')::uuid,gen_random_uuid(),'schedule',null,null,current_setting('test.cal_start')::timestamptz+interval '10 hours 30 mins',current_setting('test.cal_start')::timestamptz+interval '11 hours 30 mins','phone',null); raise exception 'recruiter conflict accepted'; exception when invalid_parameter_value then null; end;
end $$;
select set_config('test.cal_id2',(public.cl360_saas_interview_command('00000000-0000-0000-0000-00000000000a',current_setting('test.cal_app2')::uuid,gen_random_uuid(),'schedule',null,null,current_setting('test.cal_start')::timestamptz+interval '11 hours',current_setting('test.cal_start')::timestamptz+interval '12 hours','phone',null)->>'id'),false);
select public.test_expect((public.cl360_saas_interview_calendar('00000000-0000-0000-0000-00000000000a',current_setting('test.cal_start')::timestamptz,current_setting('test.cal_end')::timestamptz)->>'total')::int=2,'adjacent appointments valid; calendar range count');
select public.test_expect((public.cl360_saas_interview_calendar('00000000-0000-0000-0000-00000000000a',current_setting('test.cal_start')::timestamptz+interval '11 hours',current_setting('test.cal_end')::timestamptz)->>'total')::int=1,'half-open boundary excludes interview ending at range start');
select public.test_expect((public.cl360_saas_interview_calendar('00000000-0000-0000-0000-00000000000a',current_setting('test.cal_start')::timestamptz,current_setting('test.cal_start')::timestamptz+interval '10 hours')->>'total')::int=0,'half-open boundary excludes interview starting at range end');
select public.test_expect((public.cl360_saas_interview_calendar('00000000-0000-0000-0000-00000000000a',current_setting('test.cal_start')::timestamptz+interval '10 hours 20 mins',current_setting('test.cal_start')::timestamptz+interval '10 hours 40 mins')->>'total')::int=1,'interview overlapping short range included');
select public.test_expect((public.cl360_saas_interview_calendar('00000000-0000-0000-0000-00000000000a',current_setting('test.cal_start')::timestamptz,current_setting('test.cal_end')::timestamptz)->'interviews'->0->>'id')=current_setting('test.cal_id'),'chronological order');
select public.test_expect(not (public.cl360_saas_interview_calendar('00000000-0000-0000-0000-00000000000a',current_setting('test.cal_start')::timestamptz,current_setting('test.cal_end')::timestamptz)->'interviews'->0?'location') and
 not (public.cl360_saas_interview_calendar('00000000-0000-0000-0000-00000000000a',current_setting('test.cal_start')::timestamptz,current_setting('test.cal_end')::timestamptz)->'interviews'->0?'phone'),'minimal candidate and scheduling fields');
do $$ begin
 begin perform public.cl360_saas_interview_calendar('00000000-0000-0000-0000-00000000000b',now(),now()+interval '1 day'); raise exception 'other tenant calendar accessible'; exception when insufficient_privilege then null; end;
 begin perform public.cl360_saas_interview_calendar('00000000-0000-0000-0000-00000000000a',now(),now()+interval '44 days'); raise exception 'unbounded interval'; exception when invalid_parameter_value then null; end;
 begin perform public.cl360_saas_interview_calendar('00000000-0000-0000-0000-00000000000a',now(),now()-interval '1 day'); raise exception 'reverse interval'; exception when invalid_parameter_value then null; end;
 begin perform public.cl360_saas_interview_calendar('00000000-0000-0000-0000-00000000000a',now(),'infinity'); raise exception 'infinite interval'; exception when invalid_parameter_value then null; end;
 begin perform public.cl360_saas_interview_calendar('00000000-0000-0000-0000-00000000000a',now(),now()+interval '1 day',0); raise exception 'invalid page'; exception when invalid_parameter_value then null; end;
end $$;
-- Prior recruiter still revoked after phase 2C.1; cannot query calendar.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000006',false);
do $$ begin
 begin perform public.cl360_saas_interview_calendar('00000000-0000-0000-0000-00000000000a',now(),now()+interval '1 day'); raise exception 'revoked calendar accessible'; exception when insufficient_privilege then null; end;
end $$;
reset role;
update public.cl360_saas_memberships set status='active' where workspace_id='00000000-0000-0000-0000-00000000000a' and user_id='10000000-0000-0000-0000-000000000006';
set role authenticated;
select public.test_expect((public.cl360_saas_interview_calendar('00000000-0000-0000-0000-00000000000a',current_setting('test.cal_start')::timestamptz,current_setting('test.cal_end')::timestamptz)->>'total')::int=0,'same-company different recruiter sees no A appointments');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
do $$ begin
 begin perform public.cl360_saas_interview_calendar('00000000-0000-0000-0000-00000000000a',now(),now()+interval '1 day'); raise exception 'owner implicitly accesses recruiter calendar'; exception when insufficient_privilege then null; end;
end $$;
select public.test_expect(public.cl360_saas_reassign_application('00000000-0000-0000-0000-00000000000a',current_setting('test.cal_app')::uuid,1,'10000000-0000-0000-0000-000000000006'),'calendar reassignment');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
select public.test_expect((public.cl360_saas_interview_calendar('00000000-0000-0000-0000-00000000000a',current_setting('test.cal_start')::timestamptz,current_setting('test.cal_end')::timestamptz)->>'total')::int=1,'former owner loses calendar row');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000006',false);
select public.test_expect((public.cl360_saas_interview_calendar('00000000-0000-0000-0000-00000000000a',current_setting('test.cal_start')::timestamptz,current_setting('test.cal_end')::timestamptz)->'interviews'->0->>'id')=current_setting('test.cal_id'),'new owner sees assigned interview');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000005',false);
select public.test_expect((public.cl360_saas_interview_calendar('00000000-0000-0000-0000-00000000000b',current_setting('test.cal_start')::timestamptz,current_setting('test.cal_end')::timestamptz)->>'total')::int=0,'foreign workspace no A interviews');
reset role;
-- Synthetic bulk cancelled rows are read fixtures solely for paging.
insert into public.cl360_saas_interviews(workspace_id,application_id,starts_at,ends_at,mode,status,created_by,outcome_by,outcome_at)
 select '00000000-0000-0000-0000-00000000000a',current_setting('test.cal_app2')::uuid,
 current_setting('test.cal_start')::timestamptz+interval '1 minute'*g,current_setting('test.cal_start')::timestamptz+interval '1 minute'*g+interval '1 hour',
 'phone','cancelled','10000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002',now() from generate_series(0,200) g;
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
select public.test_expect((public.cl360_saas_interview_calendar('00000000-0000-0000-0000-00000000000a',current_setting('test.cal_start')::timestamptz,current_setting('test.cal_end')::timestamptz,1)->>'total')::int=202
 and jsonb_array_length(public.cl360_saas_interview_calendar('00000000-0000-0000-0000-00000000000a',current_setting('test.cal_start')::timestamptz,current_setting('test.cal_end')::timestamptz,1)->'interviews')=200,'bounded first page and exact total');
select public.test_expect(jsonb_array_length(public.cl360_saas_interview_calendar('00000000-0000-0000-0000-00000000000a',current_setting('test.cal_start')::timestamptz,current_setting('test.cal_end')::timestamptz,2)->'interviews')=2,'second page returns remaining rows');
select public.test_expect(not exists(select 1 from jsonb_array_elements(public.cl360_saas_interview_calendar('00000000-0000-0000-0000-00000000000a',current_setting('test.cal_start')::timestamptz,current_setting('test.cal_end')::timestamptz,1)->'interviews') a join jsonb_array_elements(public.cl360_saas_interview_calendar('00000000-0000-0000-0000-00000000000a',current_setting('test.cal_start')::timestamptz,current_setting('test.cal_end')::timestamptz,2)->'interviews') b on a->>'id'=b->>'id'),'deterministic pages do not overlap');
select public.test_expect(not has_function_privilege('anon','public.cl360_saas_interview_calendar(uuid,timestamptz,timestamptz,integer)','EXECUTE'),'anon calendar denied');
reset role;
