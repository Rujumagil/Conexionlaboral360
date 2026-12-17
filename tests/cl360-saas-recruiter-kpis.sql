\set ON_ERROR_STOP on
\ir cl360-saas-followups.sql
\ir ../docs/cl360-saas-recruiter-kpis.sql
\ir ../docs/cl360-saas-recruiter-kpis.sql
-- The prior fixture has reassigned the interviews/followups; historical credit stays with actor 2.
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
select set_config('test.kpi',public.cl360_saas_recruiter_kpis('00000000-0000-0000-0000-00000000000a',(now() at time zone 'UTC')::date,'month','UTC')::text,false);
select public.test_expect((current_setting('test.kpi')::jsonb#>>'{interviews,attended}')::int=1 and (current_setting('test.kpi')::jsonb#>>'{interviews,no_show}')::int=1,'historical attendance still attributed to event actor');
select public.test_expect((current_setting('test.kpi')::jsonb->>'attendance_rate')::numeric=50,'attendance denominator excludes cancelled');
select public.test_expect((current_setting('test.kpi')::jsonb#>>'{interviews,scheduled}')::int=4 and (current_setting('test.kpi')::jsonb#>>'{interviews,rescheduled}')::int=1 and (current_setting('test.kpi')::jsonb#>>'{interviews,cancelled}')::int=1,'schedule and result counts exclude retries and unaudited bulk rows');
select public.test_expect((current_setting('test.kpi')::jsonb#>>'{followups,completed}')::int=1 and (current_setting('test.kpi')::jsonb#>>'{followups,cancelled}')::int=1,'historical followup completion and cancellation');
select public.test_expect((current_setting('test.kpi')::jsonb#>>'{applications,hires}')::int=0,'hire not credited to original recruiter');
select public.test_expect((current_setting('test.kpi')::jsonb#>>'{current,pending_followups}')::int=0,'current queue not historical credit');
select public.test_expect(current_setting('test.kpi') not like '%Synthetic%' and current_setting('test.kpi') not like '%Nota privada%' and current_setting('test.kpi') not like '%application_id%','aggregate excludes candidate details');
select public.test_expect(public.cl360_saas_recruiter_kpis('00000000-0000-0000-0000-00000000000a','2025-03-09','day','America/New_York')->>'start_date'='2025-03-09' and
 ((public.cl360_saas_recruiter_kpis('00000000-0000-0000-0000-00000000000a','2025-03-09','day','America/New_York')->>'until')::timestamptz-
 (public.cl360_saas_recruiter_kpis('00000000-0000-0000-0000-00000000000a','2025-03-09','day','America/New_York')->>'from')::timestamptz)=interval '23 hours','civil day across DST');
select public.test_expect(public.cl360_saas_recruiter_kpis('00000000-0000-0000-0000-00000000000a','2025-01-01','week','UTC')->>'start_date'='2024-12-30' and public.cl360_saas_recruiter_kpis('00000000-0000-0000-0000-00000000000a','2025-01-01','week','UTC')->>'end_date_exclusive'='2025-01-06','week Monday through Sunday crossing year');
select public.test_expect(public.cl360_saas_recruiter_kpis('00000000-0000-0000-0000-00000000000a','2024-02-17','month','UTC')->>'end_date_exclusive'='2024-03-01','leap month exclusive boundary');
select public.test_expect((public.cl360_saas_recruiter_kpis('00000000-0000-0000-0000-00000000000a','2025-02-01','month','UTC')->'attendance_rate')='null'::jsonb,'zero denominator null');
do $$ begin
 begin perform public.cl360_saas_recruiter_kpis('00000000-0000-0000-0000-00000000000b',current_date,'month','UTC'); raise exception 'cross tenant allowed'; exception when insufficient_privilege then null; end;
 begin perform public.cl360_saas_recruiter_kpis('00000000-0000-0000-0000-00000000000a',current_date,'year','UTC'); raise exception 'invalid period allowed'; exception when invalid_parameter_value then null; end;
 begin perform public.cl360_saas_recruiter_kpis('00000000-0000-0000-0000-00000000000a',current_date,'month','Bogus/Zone'); raise exception 'invalid zone allowed'; exception when invalid_parameter_value then null; end;
 begin perform public.cl360_saas_recruiter_kpis('00000000-0000-0000-0000-00000000000a','infinity','month','UTC'); raise exception 'invalid anchor allowed'; exception when invalid_parameter_value then null; end;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000005',false);
select public.test_expect((public.cl360_saas_recruiter_kpis('00000000-0000-0000-0000-00000000000b',current_date,'month','UTC')#>>'{interviews,attended}')::int=0,'other workspace zero not A results');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000006',false);
do $$ begin
 begin perform public.cl360_saas_recruiter_kpis('00000000-0000-0000-0000-00000000000a',current_date,'month','UTC'); raise exception 'revoked allowed'; exception when insufficient_privilege then null; end;
end $$;
reset role;
update public.cl360_saas_memberships set status='active' where workspace_id='00000000-0000-0000-0000-00000000000a' and user_id='10000000-0000-0000-0000-000000000006';
set role authenticated;
select public.test_expect((public.cl360_saas_recruiter_kpis('00000000-0000-0000-0000-00000000000a',current_date,'month','UTC')#>>'{interviews,attended}')::int=0 and (public.cl360_saas_recruiter_kpis('00000000-0000-0000-0000-00000000000a',current_date,'month','UTC')#>>'{followups,completed}')::int=0,'new assignee cannot claim prior recruiter outcomes');
select public.test_expect((public.cl360_saas_recruiter_kpis('00000000-0000-0000-0000-00000000000a',current_date,'month','UTC')#>>'{applications,hires}')::int=1,'hire attributed to recruiter who recorded transition');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
do $$ begin
 begin perform public.cl360_saas_recruiter_kpis('00000000-0000-0000-0000-00000000000a',current_date,'month','UTC'); raise exception 'admin self metrics allowed'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select public.test_expect(not has_function_privilege('anon','public.cl360_saas_recruiter_kpis(uuid,date,text,text)','EXECUTE') and not has_function_privilege('service_role','public.cl360_saas_recruiter_kpis(uuid,date,text,text)','EXECUTE'),'no anon or service direct RPC');
-- Isolate boundary tests by inserting synthetic audit rows for one existing person.
insert into public.cl360_saas_applications(workspace_id,id,person_id,assigned_user_id,created_by,request_id,vacancy_label)
 select workspace_id,x.id,person_id,'10000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002',gen_random_uuid(),'QA boundary'
 from public.cl360_saas_applications cross join (values ('27000000-0000-0000-0000-000000000001'::uuid),('27000000-0000-0000-0000-000000000002'::uuid),('27000000-0000-0000-0000-000000000003'::uuid)) x(id)
 where cl360_saas_applications.id=current_setting('test.fapp')::uuid;
insert into public.cl360_saas_application_events(workspace_id,application_id,actor_user_id,after_stage,version,occurred_at)
 values ('00000000-0000-0000-0000-00000000000a','27000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','new',1,'2025-01-01 06:00Z'),
 ('00000000-0000-0000-0000-00000000000a','27000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','new',1,'2025-02-01 06:00Z'),
 ('00000000-0000-0000-0000-00000000000a','27000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000002','new',1,'2025-01-01 05:59:59Z');
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
select public.test_expect((public.cl360_saas_recruiter_kpis('00000000-0000-0000-0000-00000000000a','2025-01-15','month','America/Mexico_City')#>>'{applications,applications_created}')::int=1,'inclusive lower exclusive upper civil month');
reset role;
