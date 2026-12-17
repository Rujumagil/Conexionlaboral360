\set ON_ERROR_STOP on
\ir cl360-saas-calendar.sql
\ir ../docs/cl360-saas-followups.sql
\ir ../docs/cl360-saas-followups.sql
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
-- Reuse the second authorized existing candidate in calendar fixture; no identity creation.
select set_config('test.fapp',current_setting('test.cal_app2'),false);
select set_config('test.fdue',(now()+interval '4 days')::text,false);
select set_config('test.fid',(public.cl360_saas_followup_command('00000000-0000-0000-0000-00000000000a',current_setting('test.fapp')::uuid,'24000000-0000-0000-0000-000000000001','create',null,null,current_setting('test.fdue')::timestamptz,'documents','Nota privada QA')->>'id'),false);
select public.test_expect(not (public.cl360_saas_followup_command('00000000-0000-0000-0000-00000000000a',current_setting('test.fapp')::uuid,'24000000-0000-0000-0000-000000000001','create',null,null,current_setting('test.fdue')::timestamptz,'documents','Nota privada QA')->>'recorded')::boolean,'followup retry no duplicate');
do $$ begin
 begin perform public.cl360_saas_followup_command('00000000-0000-0000-0000-00000000000a',current_setting('test.fapp')::uuid,'24000000-0000-0000-0000-000000000001','create',null,null,current_setting('test.fdue')::timestamptz,'documents','Changed'); raise exception 'modified replay accepted'; exception when invalid_parameter_value then null; end;
 begin perform public.cl360_saas_followup_command('00000000-0000-0000-0000-00000000000a',current_setting('test.fapp')::uuid,gen_random_uuid(),'create',null,null,current_setting('test.fdue')::timestamptz,'documents',null); raise exception 'duplicate active followup accepted'; exception when invalid_parameter_value then null; end;
 begin perform public.cl360_saas_followup_command('00000000-0000-0000-0000-00000000000a',current_setting('test.fapp')::uuid,gen_random_uuid(),'create',null,null,now()-interval '1 day','call',null); raise exception 'past due accepted'; exception when invalid_parameter_value then null; end;
 begin perform public.cl360_saas_followup_command('00000000-0000-0000-0000-00000000000a',current_setting('test.cal_app')::uuid,gen_random_uuid(),'create',null,null,current_setting('test.fdue')::timestamptz,'call',null); raise exception 'former assignee allowed'; exception when insufficient_privilege then null; end;
end $$;
select public.test_expect((public.cl360_saas_followup_snapshot('00000000-0000-0000-0000-00000000000a','pending')->>'total')::int=1,'workspace pending exact');
select public.test_expect((public.cl360_saas_followup_snapshot('00000000-0000-0000-0000-00000000000a','overdue')->>'total')::int=0,'future not overdue');
select public.test_expect((public.cl360_saas_followup_command('00000000-0000-0000-0000-00000000000a',current_setting('test.fapp')::uuid,gen_random_uuid(),'reschedule',current_setting('test.fid')::uuid,1,current_setting('test.fdue')::timestamptz+interval '1 day','documents','Nota privada QA')->>'version')::int=2,'reschedule preserves followup identity');
do $$ begin
 begin perform public.cl360_saas_followup_command('00000000-0000-0000-0000-00000000000a',current_setting('test.fapp')::uuid,gen_random_uuid(),'complete',current_setting('test.fid')::uuid,1,null,null,null); raise exception 'stale version accepted'; exception when serialization_failure then null; end;
end $$;
-- Simulate a prior pending task whose deadline passed; no fictitious live data.
reset role;
insert into public.cl360_saas_followups(workspace_id,id,application_id,kind,due_at,created_by) values
 ('00000000-0000-0000-0000-00000000000a','25000000-0000-0000-0000-000000000001',current_setting('test.fapp')::uuid,'call',now()-interval '3 hours','10000000-0000-0000-0000-000000000002');
set role authenticated;
select public.test_expect((public.cl360_saas_followup_snapshot('00000000-0000-0000-0000-00000000000a','pending')->'counts'->>'pending')::int=2 and
 (public.cl360_saas_followup_snapshot('00000000-0000-0000-0000-00000000000a','pending')->'counts'->>'overdue')::int=1,'pending count includes overdue once');
select public.test_expect((public.cl360_saas_followup_snapshot('00000000-0000-0000-0000-00000000000a','overdue')->'followups'->0->>'id')='25000000-0000-0000-0000-000000000001','overdue based on server now');
select public.test_expect((public.cl360_saas_followup_command('00000000-0000-0000-0000-00000000000a',current_setting('test.fapp')::uuid,'24000000-0000-0000-0000-000000000002','complete','25000000-0000-0000-0000-000000000001',1,null,null,null)->>'status')='completed','complete overdue manually');
select public.test_expect(not (public.cl360_saas_followup_command('00000000-0000-0000-0000-00000000000a',current_setting('test.fapp')::uuid,'24000000-0000-0000-0000-000000000002','complete','25000000-0000-0000-0000-000000000001',1,null,null,null)->>'recorded')::boolean,'completion replay preserved');
select public.test_expect((public.cl360_saas_followup_snapshot('00000000-0000-0000-0000-00000000000a','overdue')->>'total')::int=0 and (public.cl360_saas_followup_snapshot('00000000-0000-0000-0000-00000000000a','completed')->>'total')::int=1,'completed removed from overdue');
select public.test_expect((public.cl360_saas_followup_command('00000000-0000-0000-0000-00000000000a',current_setting('test.fapp')::uuid,gen_random_uuid(),'cancel',current_setting('test.fid')::uuid,2,null,null,null)->>'status')='cancelled','cancellation preserves history');
select public.test_expect(exists(select 1 from jsonb_array_elements(public.cl360_saas_candidate_timeline('00000000-0000-0000-0000-00000000000a',current_setting('test.fapp')::uuid)->'events') x where x->>'source'='followup' and x->>'action'='reschedule' and (x#>>'{before_state,due_at}')::timestamptz=current_setting('test.fdue')::timestamptz),'timeline preserves original deadline');
select public.test_expect(exists(select 1 from jsonb_array_elements(public.cl360_saas_candidate_timeline('00000000-0000-0000-0000-00000000000a',current_setting('test.fapp')::uuid)->'events') x where x->>'source'='interview') and
 exists(select 1 from jsonb_array_elements(public.cl360_saas_candidate_timeline('00000000-0000-0000-0000-00000000000a',current_setting('test.fapp')::uuid)->'events') x where x->>'source'='application'),'timeline combines actual interview and application events');
select public.test_expect(public.cl360_saas_candidate_timeline('00000000-0000-0000-0000-00000000000a',current_setting('test.fapp')::uuid)::text not like '%Nota privada QA%','timeline excludes free text and raw request');
select public.test_expect(not has_table_privilege(current_user,'public.cl360_saas_followups','SELECT,INSERT,UPDATE,DELETE') and not has_table_privilege(current_user,'public.cl360_saas_followup_events','SELECT,INSERT,UPDATE,DELETE'),'both tables denied for direct access');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000005',false);
select public.test_expect((public.cl360_saas_followup_snapshot('00000000-0000-0000-0000-00000000000b','all')->>'total')::int=0,'other company has no A followups');
do $$ begin
 begin perform public.cl360_saas_candidate_timeline('00000000-0000-0000-0000-00000000000a',current_setting('test.fapp')::uuid); raise exception 'foreign timeline accepted'; exception when insufficient_privilege then null; end;
 begin perform public.cl360_saas_followup_command('00000000-0000-0000-0000-00000000000b',current_setting('test.fapp')::uuid,gen_random_uuid(),'cancel',current_setting('test.fid')::uuid,3,null,null,null); raise exception 'foreign mutation accepted'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000006',false);
select public.test_expect((public.cl360_saas_followup_snapshot('00000000-0000-0000-0000-00000000000a','all')->>'total')::int=0,'same tenant different recruiter sees no tasks');
do $$ begin
 begin perform public.cl360_saas_candidate_timeline('00000000-0000-0000-0000-00000000000a',current_setting('test.fapp')::uuid); raise exception 'unassigned timeline accepted'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
select public.test_expect(public.cl360_saas_reassign_application('00000000-0000-0000-0000-00000000000a',current_setting('test.fapp')::uuid,1,'10000000-0000-0000-0000-000000000006'),'reassign followup context');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
select public.test_expect((public.cl360_saas_followup_snapshot('00000000-0000-0000-0000-00000000000a','all')->>'total')::int=0,'former recruiter loses task list');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000006',false);
select public.test_expect((public.cl360_saas_followup_snapshot('00000000-0000-0000-0000-00000000000a','all')->>'total')::int=2,'new recruiter sees history');
select public.test_expect(exists(select 1 from jsonb_array_elements(public.cl360_saas_candidate_timeline('00000000-0000-0000-0000-00000000000a',current_setting('test.fapp')::uuid)->'events') x where x->>'source'='assignment'),'reassignment timeline recorded');
reset role;
select public.test_expect((select count(*)=4 from public.cl360_saas_followup_events),'exact event count no duplicates');
select public.test_expect((select count(*)=4 from public.cl360_saas_people),'followup did not create candidate identities');
select public.test_expect((select relrowsecurity from pg_class where oid='public.cl360_saas_followups'::regclass) and (select relrowsecurity from pg_class where oid='public.cl360_saas_followup_events'::regclass),'followup and audit RLS enabled');
select public.test_expect(not has_function_privilege('anon','public.cl360_saas_candidate_timeline(uuid,uuid,integer)','EXECUTE'),'anonymous timeline revoked');
-- Same known person can have multiple applications. Timeline must include
-- only those currently assigned to actor 6, never another recruiter's events.
insert into public.cl360_saas_applications(workspace_id,id,person_id,assigned_user_id,created_by,request_id,vacancy_label)
 select workspace_id,'26000000-0000-0000-0000-000000000001',person_id,'10000000-0000-0000-0000-000000000006','10000000-0000-0000-0000-000000000006',gen_random_uuid(),'Misma identidad autorizada'
 from public.cl360_saas_applications where id=current_setting('test.fapp')::uuid;
insert into public.cl360_saas_applications(workspace_id,id,person_id,assigned_user_id,created_by,request_id,vacancy_label)
 select workspace_id,'26000000-0000-0000-0000-000000000002',person_id,'10000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002',gen_random_uuid(),'Misma identidad ajena'
 from public.cl360_saas_applications where id=current_setting('test.fapp')::uuid;
insert into public.cl360_saas_application_events(workspace_id,application_id,actor_user_id,after_stage,version)
 select workspace_id,id,assigned_user_id,'new',1 from public.cl360_saas_applications where id in ('26000000-0000-0000-0000-000000000001','26000000-0000-0000-0000-000000000002');
set role authenticated;
select public.test_expect(exists(select 1 from jsonb_array_elements(public.cl360_saas_candidate_timeline('00000000-0000-0000-0000-00000000000a',current_setting('test.fapp')::uuid)->'events') e where e->>'application_id'='26000000-0000-0000-0000-000000000001')
 and not exists(select 1 from jsonb_array_elements(public.cl360_saas_candidate_timeline('00000000-0000-0000-0000-00000000000a',current_setting('test.fapp')::uuid)->'events') e where e->>'application_id'='26000000-0000-0000-0000-000000000002'),'timeline groups canonical person only within assigned applications');
reset role;
update public.cl360_saas_memberships set status='inactive' where workspace_id='00000000-0000-0000-0000-00000000000a' and user_id='10000000-0000-0000-0000-000000000006';
set role authenticated;
do $$ begin
 begin perform public.cl360_saas_followup_snapshot('00000000-0000-0000-0000-00000000000a','all'); raise exception 'revoked followup read accepted'; exception when insufficient_privilege then null; end;
 begin perform public.cl360_saas_candidate_timeline('00000000-0000-0000-0000-00000000000a',current_setting('test.fapp')::uuid); raise exception 'revoked timeline read accepted'; exception when insufficient_privilege then null; end;
end $$;
reset role;
