-- Phase 7-8 candidate. Read-only RPCs; no migrations to legacy tables or external actions.
-- Requires canonical SaaS access/applications/interviews/followups. Deploy only after integrated review.
begin;
create or replace function cl360_saas_private.cohort_report(p_workspace uuid,p_from date,p_until date)
returns jsonb language plpgsql stable security definer set search_path='' set timezone='UTC' as $$
declare
 v_actor uuid:=auth.uid(); v_role text:=cl360_saas_private.caller_recruitment_role(p_workspace);
 v_now timestamptz:=statement_timestamp(); v_from timestamptz; v_until timestamptz;
 v_result jsonb;
begin
 if v_actor is null or v_role is null or v_role not in ('recruiter','supervisor')
 then raise exception 'report_unavailable' using errcode='42501'; end if;
 if p_from is null or p_until is null or not isfinite(p_from) or not isfinite(p_until)
 or p_from<date '2000-01-01' or p_until>date '2100-01-01' or p_until-p_from not between 1 and 93
 then raise exception 'invalid_cohort_period' using errcode='22023'; end if;
 v_from:=p_from::timestamp at time zone 'America/Mexico_City';
 v_until:=p_until::timestamp at time zone 'America/Mexico_City';
 -- Cohort uses current authorized assignment, not historical attribution. Existing KPI RPC remains for actor productivity.
 with eligible as materialized (
  select a.* from public.cl360_saas_applications a
  where a.workspace_id=p_workspace and (v_role='supervisor' or a.assigned_user_id=v_actor)
   and a.created_at>=v_from and a.created_at<v_until and a.created_at<=v_now
 ), cohort as materialized (
  select a.* from eligible a where exists(
   select 1 from public.cl360_saas_application_events e
   where e.workspace_id=a.workspace_id and e.application_id=a.id and e.version=1
    and e.before_stage is null and e.after_stage='new' and e.actor_user_id=a.created_by
    and e.occurred_at>=v_from and e.occurred_at<v_until and e.occurred_at<=v_now)
 ), features as (
  select a.*,
   exists(select 1 from public.cl360_saas_application_events e
    where (e.workspace_id,e.application_id)=(a.workspace_id,a.id) and e.version>1 and e.version<=a.version
    and e.before_stage='new' and e.after_stage='contacted' and e.occurred_at between a.created_at and v_now) contacted,
   exists(select 1 from public.cl360_saas_interviews i join public.cl360_saas_interview_events e
    on (e.workspace_id,e.interview_id)=(i.workspace_id,i.id)
    where (i.workspace_id,i.application_id)=(a.workspace_id,a.id) and e.version=1 and e.action='schedule'
     and e.actor_user_id=i.created_by and e.after_state->>'status'='scheduled' and e.occurred_at between a.created_at and v_now) scheduled,
   exists(select 1 from public.cl360_saas_interviews i join public.cl360_saas_interview_events e
    on (e.workspace_id,e.interview_id)=(i.workspace_id,i.id)
    where (i.workspace_id,i.application_id)=(a.workspace_id,a.id) and e.version=i.version and e.action='attend'
     and i.status='attended' and e.after_state->>'status'='attended'
     and e.actor_user_id=i.outcome_by and e.occurred_at=i.outcome_at and e.occurred_at between a.created_at and v_now) attended,
   exists(select 1 from public.cl360_saas_application_events e
    where (e.workspace_id,e.application_id)=(a.workspace_id,a.id) and e.version=a.version and a.stage='hired'
     and e.before_stage='evaluation' and e.after_stage='hired' and a.hired_at is not null and a.hired_at<=v_now
     and e.occurred_at between a.created_at and v_now) hired
  from cohort a
 ), i_outcomes as (
  select i.id,i.application_id,i.status from cohort a
  join public.cl360_saas_interviews i on (i.workspace_id,i.application_id)=(a.workspace_id,a.id)
  join public.cl360_saas_interview_events e on (e.workspace_id,e.interview_id)=(i.workspace_id,i.id)
   and e.version=i.version and e.actor_user_id=i.outcome_by and e.occurred_at=i.outcome_at
  where i.status in ('attended','no_show','cancelled') and e.after_state->>'status'=i.status
   and e.action=case i.status when 'attended' then 'attend' when 'no_show' then 'no_show' else 'cancel' end
   and e.occurred_at between a.created_at and v_now
 ), q as (
  select count(*) applications,count(distinct person_id) people,
   count(*) filter(where contacted) contacted_applications,count(distinct person_id) filter(where contacted) contacted_people,
   count(*) filter(where scheduled) scheduled_applications,count(distinct person_id) filter(where scheduled) scheduled_people,
   count(*) filter(where attended) attended_applications,count(distinct person_id) filter(where attended) attended_people,
   count(*) filter(where hired) hired_stage_applications,count(distinct person_id) filter(where hired) hired_stage_people
  from features
 ), attendance as (
  select count(*) filter(where status='attended') attended_interviews,count(*) filter(where status='no_show') no_show_interviews,
   count(*) filter(where status='cancelled') cancelled_interviews from i_outcomes
 )
 select jsonb_build_object('schema_version',1,'source','canonical_saas_current_assignment_cohort',
  'workspace_id',p_workspace,'scope',case when v_role='supervisor' then 'workspace_aggregate' else 'own_current_assignment' end,
  'cohort_from',p_from,'cohort_until_exclusive',p_until,'timezone','America/Mexico_City','as_of',v_now,
  'outcome_note','Transitions recorded by authorized accounts, not validated contracts; outcomes through as_of, not restricted to cohort dates.',
  'excluded_missing_creation_evidence',(select count(*) from eligible)-(select count(*) from cohort),
  'counts',to_jsonb(q),'attendance',to_jsonb(attendance),
  'hire_stage_rate_people',case when people=0 then null else round(100.0*hired_stage_people/people,2) end,
  'attendance_rate_interviews',case when attended_interviews+no_show_interviews=0 then null else round(100.0*attended_interviews/(attended_interviews+no_show_interviews),2) end,
  'effective_contracts',null,'verified_ad_cost',null,'verified_attribution_status','unavailable',
  'current_inventory',jsonb_build_object(
   'pending_tasks',(select count(*) from public.cl360_saas_followups f join features a on (a.workspace_id,a.id)=(f.workspace_id,f.application_id) where f.status='pending'),
   'overdue_tasks',(select count(*) from public.cl360_saas_followups f join features a on (a.workspace_id,a.id)=(f.workspace_id,f.application_id) where f.status='pending' and f.due_at<v_now),
   'open_interviews',(select count(*) from public.cl360_saas_interviews i join features a on (a.workspace_id,a.id)=(i.workspace_id,i.application_id) where i.status in ('scheduled','confirmed'))))
 into v_result from q cross join attendance;
 return v_result;
end $$;
revoke all on function cl360_saas_private.cohort_report(uuid,date,date) from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.cohort_report(uuid,date,date) to authenticated;
create or replace function public.cl360_saas_cohort_report(p_workspace uuid,p_from date,p_until date)
returns jsonb language sql stable security invoker set search_path='' as $$
 select cl360_saas_private.cohort_report(p_workspace,p_from,p_until)
$$;
revoke all on function public.cl360_saas_cohort_report(uuid,date,date) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_cohort_report(uuid,date,date) to authenticated;

create or replace function cl360_saas_private.andy_operational_attention(p_workspace uuid)
returns jsonb language plpgsql stable security definer set search_path='' set timezone='UTC' as $$
declare v_actor uuid:=auth.uid(); v_role text:=cl360_saas_private.caller_recruitment_role(p_workspace);
 v_now timestamptz:=statement_timestamp(); v_result jsonb;
begin
 if v_actor is null or v_role is null or v_role not in ('recruiter','supervisor')
 then raise exception 'attention_unavailable' using errcode='42501'; end if;
 -- Only own application worklist; team supervision gets counts through aggregate report, not dossier IDs.
 with own as materialized (
  select a.workspace_id,a.id,a.version from public.cl360_saas_applications a
  where a.workspace_id=p_workspace and a.assigned_user_id=v_actor and a.stage not in ('hired','closed')
 ), issues as (
  select a.id application_id,f.id evidence_id,f.version evidence_version,f.due_at deadline,
    case when f.due_at<v_now then 'OVERDUE_FOLLOWUP' else 'UPCOMING_FOLLOWUP' end reason,
    case when f.due_at<v_now then 1 else 3 end priority
  from own a join public.cl360_saas_followups f on (f.workspace_id,f.application_id)=(a.workspace_id,a.id)
  where f.status='pending' and f.due_at<=v_now+interval '24 hours'
  union all
  select a.id,i.id,i.version,case when i.ends_at<v_now then i.ends_at else i.starts_at end,
   case when i.ends_at<v_now then 'INTERVIEW_OUTCOME_NEEDED' else 'UPCOMING_INTERVIEW' end,
   case when i.ends_at<v_now then 1 else 2 end
  from own a join public.cl360_saas_interviews i on (i.workspace_id,i.application_id)=(a.workspace_id,a.id)
  where i.status in ('scheduled','confirmed') and i.starts_at<=v_now+interval '24 hours'
 ), limited as (
  select * from issues order by priority,deadline,reason,evidence_id limit 100
 )
 select jsonb_build_object('schema_version',1,'source','canonical_saas_operational_attention','workspace_id',p_workspace,'as_of',v_now,
  'scope','own_current_assignment','total',(select count(*) from issues),'returned',(select count(*) from limited),
  'read_only',true,'items',coalesce((select jsonb_agg(to_jsonb(l) order by priority,deadline,reason,evidence_id) from limited l),'[]'::jsonb))
 into v_result;
 return v_result;
end $$;
revoke all on function cl360_saas_private.andy_operational_attention(uuid) from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.andy_operational_attention(uuid) to authenticated;
create or replace function public.cl360_saas_andy_operational_attention(p_workspace uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select cl360_saas_private.andy_operational_attention(p_workspace)
$$;
revoke all on function public.cl360_saas_andy_operational_attention(uuid) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_andy_operational_attention(uuid) to authenticated;
commit;
