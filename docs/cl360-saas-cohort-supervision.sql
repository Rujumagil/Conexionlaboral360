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
  'workspace_id',p_workspace,'recruiter_id',v_actor,'scope',case when v_role='supervisor' then 'workspace_aggregate' else 'own_current_assignment' end,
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
 select jsonb_build_object('schema_version',1,'source','canonical_saas_operational_attention','workspace_id',p_workspace,'recruiter_id',v_actor,'as_of',v_now,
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

-- Read the existing private portfolio. No configured amounts are treated as money received.
-- Existing role/scope helper intentionally excludes supervisors and inactive vacancy assignments.
create or replace function cl360_saas_private.freelance_portfolio_report(p_workspace uuid,p_from date,p_until date)
returns jsonb language plpgsql stable security definer set search_path='' set timezone='UTC' as $$
declare v_actor uuid:=auth.uid(); v_now timestamptz:=statement_timestamp(); v_from timestamptz; v_until timestamptz; v_result jsonb;
begin
 if v_actor is null or cl360_saas_private.caller_recruitment_role(p_workspace) is distinct from 'recruiter'
 then raise exception 'portfolio_unavailable' using errcode='42501'; end if;
 if p_from is null or p_until is null or not isfinite(p_from) or not isfinite(p_until)
 or p_from<date '2000-01-01' or p_until>date '2100-01-01' or p_until-p_from not between 1 and 93 then raise exception 'invalid_portfolio_period' using errcode='22023'; end if;
 v_from:=p_from::timestamp at time zone 'America/Mexico_City';v_until:=p_until::timestamp at time zone 'America/Mexico_City';
 with scopes as materialized (
   select s.workspace_id,s.vacancy_id,s.recruiter_id,s.template,v.code
   from cl360_saas_private.freelance_pipeline_access(p_workspace) s
   join public.cl360_saas_vacancies v on (v.workspace_id,v.id)=(s.workspace_id,s.vacancy_id)
 ), apps as materialized (
   select a.id,a.workspace_id,a.vacancy_id,a.person_id,s.recruiter_id,a.hired_at,a.created_at,
    a.stage='hired' and a.hired_at is not null and a.hired_at<=v_now and exists(
      select 1 from public.cl360_saas_application_events e where (e.workspace_id,e.application_id)=(a.workspace_id,a.id)
       and e.version=a.version and e.before_stage='evaluation' and e.after_stage='hired'
       and e.occurred_at between a.created_at and v_now) canonical_hired
   from scopes s join public.cl360_saas_applications a
    on (a.workspace_id,a.vacancy_id,a.assigned_user_id)=(s.workspace_id,s.vacancy_id,s.recruiter_id)
   where a.created_at<=v_now and exists(select 1 from public.cl360_saas_application_events e
     where (e.workspace_id,e.application_id)=(a.workspace_id,a.id) and e.version=1 and e.before_stage is null
     and e.after_stage='new' and e.actor_user_id=a.created_by and e.occurred_at<=v_now)
 ), evt as materialized (
   select e.* from apps a join cl360_saas_private.freelance_pipeline_events e
    on (e.workspace_id,e.application_id,e.vacancy_id,e.actor_id)=(a.workspace_id,a.id,a.vacancy_id,a.recruiter_id)
   where e.recorded_at between a.created_at and v_now
 ), record_by_app as (
   select a.*,exists(select 1 from evt e where e.workspace_id=a.workspace_id and e.application_id=a.id and e.command='advance'
        and e.milestone='hired' and e.recorded_at>=a.hired_at) milestone_hired,
    exists(select 1 from evt e where e.workspace_id=a.workspace_id and e.application_id=a.id and e.command='advance'
        and e.milestone='day3' and (e.recorded_at at time zone 'America/Mexico_City')::date >= (a.hired_at at time zone 'America/Mexico_City')::date+3) milestone3,
    exists(select 1 from evt e where e.workspace_id=a.workspace_id and e.application_id=a.id and e.command='advance'
        and e.milestone='day7' and (e.recorded_at at time zone 'America/Mexico_City')::date >= (a.hired_at at time zone 'America/Mexico_City')::date+7) milestone7,
    exists(select 1 from evt e where e.workspace_id=a.workspace_id and e.application_id=a.id and e.command='advance'
        and e.milestone='day15' and (e.recorded_at at time zone 'America/Mexico_City')::date >= (a.hired_at at time zone 'America/Mexico_City')::date+15) milestone15
   from apps a
 ), payable_markers as (
   -- Markers with recorded amount only; historical records can have null amount.
   -- Exclude ambiguous duplicates and events without both canonical and explicit pipeline evidence.
   select e.workspace_id,e.application_id,e.vacancy_id,e.command,(select count(*) from evt x where (x.workspace_id,x.application_id,x.command)=(e.workspace_id,e.application_id,e.command)) marker_count,
    min(e.amount_mxn) amount_mxn,min(e.recorded_at) recorded_at
   from evt e join record_by_app a on (a.workspace_id,a.id)=(e.workspace_id,e.application_id)
    where a.canonical_hired and a.milestone_hired and e.recorded_at>=a.hired_at and e.command in('paid_entry','paid_retention')
     and (e.command='paid_entry' or a.milestone15)
     and exists(select 1 from evt m where (m.workspace_id,m.application_id)=(e.workspace_id,e.application_id)
       and m.command='advance' and m.milestone=case e.command when 'paid_entry' then 'hired' else 'day15' end
       and m.version<e.version and m.recorded_at<=e.recorded_at
       and case e.command when 'paid_entry' then m.recorded_at>=a.hired_at else (m.recorded_at at time zone 'America/Mexico_City')::date >= (a.hired_at at time zone 'America/Mexico_City')::date+15 end)
   group by e.workspace_id,e.application_id,e.vacancy_id,e.command
 ), pipeline_rows as (
   select s.vacancy_id,s.code,s.template,
    (select count(*) from record_by_app a where a.vacancy_id=s.vacancy_id) applications,
    (select count(distinct a.person_id) from record_by_app a where a.vacancy_id=s.vacancy_id) people,
    (select count(*) from record_by_app a where a.vacancy_id=s.vacancy_id and a.canonical_hired and a.milestone_hired) hired_stage,
    (select count(*) from record_by_app a where a.vacancy_id=s.vacancy_id and a.canonical_hired and a.milestone_hired and (v_now at time zone 'America/Mexico_City')::date >= (a.hired_at at time zone 'America/Mexico_City')::date+3) due3,
    (select count(*) from record_by_app a where a.vacancy_id=s.vacancy_id and a.canonical_hired and a.milestone_hired and a.milestone3) verified3,
    (select count(*) from record_by_app a where a.vacancy_id=s.vacancy_id and a.canonical_hired and a.milestone_hired and (v_now at time zone 'America/Mexico_City')::date >= (a.hired_at at time zone 'America/Mexico_City')::date+7) due7,
    (select count(*) from record_by_app a where a.vacancy_id=s.vacancy_id and a.canonical_hired and a.milestone_hired and a.milestone7) verified7,
    (select count(*) from record_by_app a where a.vacancy_id=s.vacancy_id and a.canonical_hired and a.milestone_hired and (v_now at time zone 'America/Mexico_City')::date >= (a.hired_at at time zone 'America/Mexico_City')::date+15) due15,
    (select count(*) from record_by_app a where a.vacancy_id=s.vacancy_id and a.canonical_hired and a.milestone_hired and a.milestone15) verified15,
    (select count(*) from payable_markers m where m.vacancy_id=s.vacancy_id and m.marker_count=1 and m.recorded_at>=v_from and m.recorded_at<v_until) recorded_markers,
    (select count(*) from payable_markers m where m.vacancy_id=s.vacancy_id and m.marker_count=1 and m.recorded_at>=v_from and m.recorded_at<v_until and m.amount_mxn is null) markers_without_amount,
    (select count(*) from payable_markers m where m.vacancy_id=s.vacancy_id and m.marker_count>1) ambiguous_markers,
    (select count(*) from evt e where e.vacancy_id=s.vacancy_id and e.command in ('paid_entry','paid_retention') and e.recorded_at>=v_from and e.recorded_at<v_until) -
     (select count(*) from payable_markers m where m.vacancy_id=s.vacancy_id and m.marker_count=1 and m.recorded_at>=v_from and m.recorded_at<v_until) unverified_markers,
    (select sum(m.amount_mxn) from payable_markers m where m.vacancy_id=s.vacancy_id and m.marker_count=1 and m.recorded_at>=v_from and m.recorded_at<v_until) recorded_amount_mxn,
    (select sum(m.amount_mxn) from payable_markers m where m.vacancy_id=s.vacancy_id and m.marker_count=1 and m.command='paid_entry' and m.recorded_at>=v_from and m.recorded_at<v_until) recorded_entry_mxn,
    (select sum(m.amount_mxn) from payable_markers m where m.vacancy_id=s.vacancy_id and m.marker_count=1 and m.command='paid_retention' and m.recorded_at>=v_from and m.recorded_at<v_until) recorded_retention_mxn
   from scopes s
 )
 select jsonb_build_object('schema_version',1,'source','private_freelance_pipeline_recorded_v1','workspace_id',p_workspace,'recruiter_id',v_actor,
  'as_of',v_now,'timezone','America/Mexico_City','from_date',p_from,'until_exclusive',p_until,
  'scope_count',(select count(*) from scopes),'distinct_people',(select count(distinct person_id) from apps),
  'effective_contracts',null,'verified_bank_receipts_mxn',null,
  'pipelines',coalesce((select jsonb_agg(to_jsonb(p) order by p.code,p.vacancy_id) from pipeline_rows p),'[]'::jsonb))
 into v_result;
 return v_result;
end $$;
revoke all on function cl360_saas_private.freelance_portfolio_report(uuid,date,date) from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.freelance_portfolio_report(uuid,date,date) to authenticated;
create or replace function public.cl360_saas_freelance_portfolio_report(p_workspace uuid,p_from date,p_until date)
returns jsonb language sql stable security invoker set search_path='' as $$
 select cl360_saas_private.freelance_portfolio_report(p_workspace,p_from,p_until)
$$;
revoke all on function public.cl360_saas_freelance_portfolio_report(uuid,date,date) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_freelance_portfolio_report(uuid,date,date) to authenticated;
commit;
