\set ON_ERROR_STOP on
-- Test full previous contracts first; independent disposable database.
\ir cl360-saas-vacancies.sql
\ir ../docs/cl360-saas-interviews.sql
\ir ../docs/cl360-saas-interviews.sql
-- Open previous vacancy, create another distinct person and active application.
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
select public.cl360_saas_set_vacancy_status('00000000-0000-0000-0000-00000000000a',current_setting('test.vacancy')::uuid,'active');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
select set_config('test.interview_app',(public.cl360_saas_create_linked_application('00000000-0000-0000-0000-00000000000a',gen_random_uuid(),'Persona agenda QA',null,current_setting('test.vacancy')::uuid)->>'id'),false);
select set_config('test.start',(date_trunc('day',now())+interval '3 days 10 hours')::text,false);
select set_config('test.end',(current_setting('test.start')::timestamptz+interval '1 hour')::text,false);
select set_config('test.req','21000000-0000-0000-0000-000000000001',false);
select set_config('test.interview',(public.cl360_saas_interview_command(
 '00000000-0000-0000-0000-00000000000a',current_setting('test.interview_app')::uuid,current_setting('test.req')::uuid,'schedule',
 null,null,current_setting('test.start')::timestamptz,current_setting('test.end')::timestamptz,'in_person','Lugar de prueba')->>'id'),false);
select public.test_expect(not (public.cl360_saas_interview_command(
 '00000000-0000-0000-0000-00000000000a',current_setting('test.interview_app')::uuid,current_setting('test.req')::uuid,'schedule',
 null,null,current_setting('test.start')::timestamptz,current_setting('test.end')::timestamptz,'in_person','Lugar de prueba')->>'recorded')::boolean,'identical schedule retry does not duplicate');
do $$ begin
 begin perform public.cl360_saas_interview_command('00000000-0000-0000-0000-00000000000a',current_setting('test.interview_app')::uuid,current_setting('test.req')::uuid,'schedule',null,null,current_setting('test.start')::timestamptz,current_setting('test.end')::timestamptz,'in_person','Alterado'); raise exception 'changed request accepted'; exception when invalid_parameter_value then null; end;
 begin perform public.cl360_saas_interview_command('00000000-0000-0000-0000-00000000000a',current_setting('test.interview_app')::uuid,gen_random_uuid(),'schedule',null,null,current_setting('test.start')::timestamptz+interval '30 mins',current_setting('test.end')::timestamptz+interval '30 mins','video',null); raise exception 'overlap accepted'; exception when invalid_parameter_value then null; end;
 begin perform public.cl360_saas_interview_command('00000000-0000-0000-0000-00000000000a',current_setting('test.app')::uuid,gen_random_uuid(),'schedule',null,null,current_setting('test.start')::timestamptz,current_setting('test.end')::timestamptz,'video',null); raise exception 'hired or wrong owner allowed'; exception when insufficient_privilege or invalid_parameter_value then null; end;
 begin perform public.cl360_saas_interview_command('00000000-0000-0000-0000-00000000000a',current_setting('test.interview_app')::uuid,gen_random_uuid(),'attend',current_setting('test.interview')::uuid,1,null,null,null,null); raise exception 'future attendance accepted'; exception when invalid_parameter_value then null; end;
 begin perform public.cl360_saas_interview_command('00000000-0000-0000-0000-00000000000a',current_setting('test.interview_app')::uuid,gen_random_uuid(),'no_show',current_setting('test.interview')::uuid,1,null,null,null,null); raise exception 'future absence accepted'; exception when invalid_parameter_value then null; end;
end $$;
select public.test_expect((public.cl360_saas_interview_command('00000000-0000-0000-0000-00000000000a',current_setting('test.interview_app')::uuid,'21000000-0000-0000-0000-000000000002','confirm',current_setting('test.interview')::uuid,1,null,null,null,null)->>'status')='confirmed','confirmation recorded');
select public.test_expect(not (public.cl360_saas_interview_command('00000000-0000-0000-0000-00000000000a',current_setting('test.interview_app')::uuid,'21000000-0000-0000-0000-000000000002','confirm',current_setting('test.interview')::uuid,1,null,null,null,null)->>'recorded')::boolean,'confirmation idempotent');
select public.test_expect((public.cl360_saas_interview_command('00000000-0000-0000-0000-00000000000a',current_setting('test.interview_app')::uuid,'21000000-0000-0000-0000-000000000003','reschedule',current_setting('test.interview')::uuid,2,current_setting('test.start')::timestamptz+interval '1 day',current_setting('test.end')::timestamptz+interval '1 day','video',null)->>'status')='scheduled','reschedule preserves interview id and resets confirmation');
do $$ begin
 begin perform public.cl360_saas_interview_command('00000000-0000-0000-0000-00000000000a',current_setting('test.interview_app')::uuid,gen_random_uuid(),'cancel',current_setting('test.interview')::uuid,2,null,null,null,null); raise exception 'stale edit accepted'; exception when serialization_failure then null; end;
end $$;
select set_config('test.second',(public.cl360_saas_interview_command('00000000-0000-0000-0000-00000000000a',current_setting('test.interview_app')::uuid,gen_random_uuid(),'schedule',null,null,current_setting('test.start')::timestamptz,current_setting('test.end')::timestamptz,'phone',null)->>'id'),false);
select public.test_expect((public.cl360_saas_interview_history('00000000-0000-0000-0000-00000000000a',current_setting('test.interview_app')::uuid)->>'total')::int=2,'multiple interviews same existing applicant');
select public.test_expect((public.cl360_saas_interview_history('00000000-0000-0000-0000-00000000000a',current_setting('test.interview_app')::uuid)->>'event_total')::int=4,'four audit events');
select public.test_expect(exists(select 1 from jsonb_array_elements(public.cl360_saas_interview_history('00000000-0000-0000-0000-00000000000a',current_setting('test.interview_app')::uuid)->'events') e where e->>'action'='reschedule' and (e#>>'{before_state,starts_at}')::timestamptz=current_setting('test.start')::timestamptz and e#>>'{before_state,status}'='confirmed'),'old time and prior confirmation preserved');
select public.test_expect((public.cl360_saas_interview_command('00000000-0000-0000-0000-00000000000a',current_setting('test.interview_app')::uuid,gen_random_uuid(),'cancel',current_setting('test.second')::uuid,1,null,null,null,null)->>'status')='cancelled','cancellation with audit');
select public.test_expect(not has_table_privilege(current_user,'public.cl360_saas_interviews','SELECT,INSERT,UPDATE,DELETE') and not has_table_privilege(current_user,'public.cl360_saas_interview_events','SELECT,INSERT,UPDATE,DELETE'),'no direct browser table access');
do $$ begin
 begin perform public.cl360_saas_interview_command('00000000-0000-0000-0000-00000000000a',current_setting('test.interview_app')::uuid,gen_random_uuid(),'confirm',current_setting('test.second')::uuid,2,null,null,null,null); raise exception 'terminal confirmation accepted'; exception when invalid_parameter_value then null; end;
end $$;
-- Fixture-only historical interviews seed to test real outcome guards.
reset role;
insert into public.cl360_saas_interviews(workspace_id,id,application_id,starts_at,ends_at,mode,created_by)
 values('00000000-0000-0000-0000-00000000000a','23000000-0000-0000-0000-000000000001',current_setting('test.interview_app')::uuid,now()-interval '2 days',now()-interval '2 days'+interval '1 hour','phone','10000000-0000-0000-0000-000000000002'),
 ('00000000-0000-0000-0000-00000000000a','23000000-0000-0000-0000-000000000002',current_setting('test.interview_app')::uuid,now()-interval '1 day',now()-interval '1 day'+interval '1 hour','phone','10000000-0000-0000-0000-000000000002');
set role authenticated;
select public.test_expect((public.cl360_saas_interview_command('00000000-0000-0000-0000-00000000000a',current_setting('test.interview_app')::uuid,gen_random_uuid(),'attend','23000000-0000-0000-0000-000000000001',1,null,null,null,null)->>'status')='attended','past attendance');
select public.test_expect((public.cl360_saas_interview_command('00000000-0000-0000-0000-00000000000a',current_setting('test.interview_app')::uuid,gen_random_uuid(),'no_show','23000000-0000-0000-0000-000000000002',1,null,null,null,null)->>'status')='no_show','past non-attendance');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000005',false);
do $$ begin
 begin perform public.cl360_saas_interview_history('00000000-0000-0000-0000-00000000000a',current_setting('test.interview_app')::uuid); raise exception 'foreign read accepted'; exception when insufficient_privilege then null; end;
 begin perform public.cl360_saas_interview_command('00000000-0000-0000-0000-00000000000b',current_setting('test.interview_app')::uuid,gen_random_uuid(),'cancel',current_setting('test.interview')::uuid,3,null,null,null,null); raise exception 'foreign write accepted'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000006',false);
do $$ begin
 begin perform public.cl360_saas_interview_history('00000000-0000-0000-0000-00000000000a',current_setting('test.interview_app')::uuid); raise exception 'unassigned recruiter read accepted'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
select public.test_expect(public.cl360_saas_reassign_application('00000000-0000-0000-0000-00000000000a',current_setting('test.interview_app')::uuid,1,'10000000-0000-0000-0000-000000000006'),'reassigned current application');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
do $$ begin
 begin perform public.cl360_saas_interview_history('00000000-0000-0000-0000-00000000000a',current_setting('test.interview_app')::uuid); raise exception 'former owner read accepted'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000006',false);
select public.test_expect((public.cl360_saas_interview_history('00000000-0000-0000-0000-00000000000a',current_setting('test.interview_app')::uuid)->>'total')::int=4,'new owner sees entire appointment history');
reset role;
update public.cl360_saas_memberships set status='inactive' where workspace_id='00000000-0000-0000-0000-00000000000a' and user_id='10000000-0000-0000-0000-000000000006';
set role authenticated;
do $$ begin
 begin perform public.cl360_saas_interview_history('00000000-0000-0000-0000-00000000000a',current_setting('test.interview_app')::uuid); raise exception 'revoked access'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select public.test_expect((select count(*)=2 from public.cl360_saas_people),'no extra candidate records from interviews');
select public.test_expect((select count(*)=7 from public.cl360_saas_interview_events),'no duplicates or partial audit');
select public.test_expect(not has_function_privilege('anon','public.cl360_saas_interview_history(uuid,uuid)','EXECUTE'),'anonymous endpoint denied');
select public.test_expect((select relrowsecurity from pg_class where oid='public.cl360_saas_interviews'::regclass) and (select relrowsecurity from pg_class where oid='public.cl360_saas_interview_events'::regclass),'both new tables enforce RLS');
select public.test_expect((select stage='new' from public.cl360_saas_applications where id=current_setting('test.interview_app')::uuid),'interviews do not silently modify funnel stage');
select public.test_expect((select count(*)=2 from public.cl360_saas_interviews where outcome_by='10000000-0000-0000-0000-000000000002' and status in ('attended','no_show')),'verified outcomes attributed to recording recruiter');

