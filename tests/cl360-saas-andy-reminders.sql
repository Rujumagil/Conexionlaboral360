\set ON_ERROR_STOP on
\ir cl360-saas-recruiter-kpis.sql
\ir ../docs/cl360-saas-andy-reminders.sql
\ir ../docs/cl360-saas-andy-reminders.sql
-- Existing authorized task/appointment sources, simulated in disposable db.
insert into public.cl360_saas_followups(workspace_id,id,application_id,kind,due_at,created_by) values
 ('00000000-0000-0000-0000-00000000000a','28000000-0000-0000-0000-000000000001',current_setting('test.fapp')::uuid,'call',now()-interval '1 hour','10000000-0000-0000-0000-000000000002'),
 ('00000000-0000-0000-0000-00000000000a','28000000-0000-0000-0000-000000000002',current_setting('test.fapp')::uuid,'call',now()+interval '3 days','10000000-0000-0000-0000-000000000002');
insert into public.cl360_saas_interviews(workspace_id,id,application_id,starts_at,ends_at,mode,created_by) values
 ('00000000-0000-0000-0000-00000000000a','28000000-0000-0000-0000-000000000003',current_setting('test.fapp')::uuid,now()+interval '1 hour',now()+interval '2 hours','phone','10000000-0000-0000-0000-000000000006'),
 ('00000000-0000-0000-0000-00000000000a','28000000-0000-0000-0000-000000000004',current_setting('test.fapp')::uuid,now()-interval '3 hours',now()-interval '2 hours','phone','10000000-0000-0000-0000-000000000006');
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000006',false);
select public.test_expect(public.cl360_saas_andy_reminders('00000000-0000-0000-0000-00000000000a')->'enabled'='false'::jsonb and (public.cl360_saas_andy_reminders('00000000-0000-0000-0000-00000000000a')->>'total')::int=0,'no consent defaults off and no rows');
select public.test_expect((public.cl360_saas_andy_reminder_consent('00000000-0000-0000-0000-00000000000a',true,0)->>'version')::int=1,'explicit authenticated enable');
select public.test_expect(public.cl360_saas_andy_reminder_consent('00000000-0000-0000-0000-00000000000a',true,1)->'recorded'='false'::jsonb,'no duplicate consent event for retry of same setting');
select public.test_expect(exists(select 1 from jsonb_array_elements(public.cl360_saas_andy_reminders('00000000-0000-0000-0000-00000000000a')->'reminders') e where e->>'id'='28000000-0000-0000-0000-000000000001' and e->>'reason'='followup_overdue'),'overdue existing task appears');
select public.test_expect(not exists(select 1 from jsonb_array_elements(public.cl360_saas_andy_reminders('00000000-0000-0000-0000-00000000000a')->'reminders') e where e->>'id'='28000000-0000-0000-0000-000000000002'),'future followup beyond 24h excluded');
select public.test_expect(exists(select 1 from jsonb_array_elements(public.cl360_saas_andy_reminders('00000000-0000-0000-0000-00000000000a')->'reminders') e where e->>'id'='28000000-0000-0000-0000-000000000003' and e->>'reason'='interview_upcoming'),'next interview appears');
select public.test_expect(exists(select 1 from jsonb_array_elements(public.cl360_saas_andy_reminders('00000000-0000-0000-0000-00000000000a')->'reminders') e where e->>'id'='28000000-0000-0000-0000-000000000004' and e->>'reason'='interview_result'),'past unresolved interview appears');
select public.test_expect(public.cl360_saas_andy_reminders('00000000-0000-0000-0000-00000000000a')::text not like '%full_name%' and public.cl360_saas_andy_reminders('00000000-0000-0000-0000-00000000000a')::text not like '%phone%' and public.cl360_saas_andy_reminders('00000000-0000-0000-0000-00000000000a')::text not like '%Nota privada%','minimal reminders no candidate name contact or notes');
select public.test_expect((select count(*)=count(distinct concat(e->>'source',':',e->>'id',':',e->>'version')) from jsonb_array_elements(public.cl360_saas_andy_reminders('00000000-0000-0000-0000-00000000000a')->'reminders') e),'deterministic unique existing items');
do $$ begin
 begin perform public.cl360_saas_andy_reminder_consent('00000000-0000-0000-0000-00000000000a',false,0);raise exception 'stale consent accepted';exception when serialization_failure then null;end;
 begin perform public.cl360_saas_andy_reminders('00000000-0000-0000-0000-00000000000b');raise exception 'cross tenant read accepted';exception when insufficient_privilege then null;end;
 begin perform public.cl360_saas_andy_reminder_consent('00000000-0000-0000-0000-00000000000b',true,0);raise exception 'cross tenant mutation accepted';exception when insufficient_privilege then null;end;
end $$;
select public.test_expect((public.cl360_saas_andy_reminder_consent('00000000-0000-0000-0000-00000000000a',false,1)->>'version')::int=2,'withdrawal recorded');
select public.test_expect(public.cl360_saas_andy_reminders('00000000-0000-0000-0000-00000000000a')->'enabled'='false'::jsonb and (public.cl360_saas_andy_reminders('00000000-0000-0000-0000-00000000000a')->>'total')::int=0,'withdrawal hides priorities');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
select public.test_expect((public.cl360_saas_andy_reminder_consent('00000000-0000-0000-0000-00000000000a',true,0)->>'version')::int=1,'independent consent for another recruiter');
select public.test_expect(not exists(select 1 from jsonb_array_elements(public.cl360_saas_andy_reminders('00000000-0000-0000-0000-00000000000a')->'reminders') e where e->>'id'='28000000-0000-0000-0000-000000000001'),'former assignee cannot see current task');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000005',false);
select public.test_expect((public.cl360_saas_andy_reminders('00000000-0000-0000-0000-00000000000b')->>'total')::int=0,'other tenant remains off');
reset role;
select public.test_expect((select count(*)=3 from public.cl360_saas_andy_reminder_consent_events),'exact immutable consent transitions');
select public.test_expect(not has_table_privilege('authenticated','public.cl360_saas_andy_reminder_preferences','SELECT,INSERT,UPDATE,DELETE') and not has_function_privilege('anon','public.cl360_saas_andy_reminders(uuid,integer)','EXECUTE'),'direct and anonymous access denied');
update public.cl360_saas_memberships set status='inactive' where workspace_id='00000000-0000-0000-0000-00000000000a' and user_id='10000000-0000-0000-0000-000000000002';
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
do $$ begin
 begin perform public.cl360_saas_andy_reminders('00000000-0000-0000-0000-00000000000a'); raise exception 'revocation ignored'; exception when insufficient_privilege then null; end;
end $$;
reset role;
