-- CL360 SaaS 2C.4: aggregate evidence only; no legacy changes.
begin;
create index if not exists cl360_saas_app_events_actor_period on public.cl360_saas_application_events(workspace_id,actor_user_id,occurred_at);
create index if not exists cl360_saas_interview_events_actor_period on public.cl360_saas_interview_events(workspace_id,actor_user_id,occurred_at);
create index if not exists cl360_saas_followup_events_actor_period on public.cl360_saas_followup_events(workspace_id,actor_user_id,occurred_at);
create or replace function cl360_saas_private.recruiter_kpis(p_workspace uuid,p_anchor date,p_period text,p_zone text)
returns jsonb language plpgsql stable security definer set search_path='' set timezone='UTC' as $$
declare
 v_actor uuid:=auth.uid(); v_now timestamptz:=statement_timestamp();
 v_start date; v_end date; v_from timestamptz; v_until timestamptz;
 v_apps jsonb; v_interviews jsonb; v_followups jsonb; v_current jsonb;
 v_attended bigint; v_absent bigint;
begin
 if v_actor is null or cl360_saas_private.caller_product_role(p_workspace) is distinct from 'recruiter'
 then raise exception 'kpis_unavailable' using errcode='42501'; end if;
 if p_anchor is null or not isfinite(p_anchor) or p_anchor not between date '2000-01-01' and date '2099-12-31'
 or p_period is null or p_period not in ('day','week','month') or p_zone is null or length(p_zone)>100
 or not exists(select 1 from pg_catalog.pg_timezone_names where name=p_zone)
 then raise exception 'invalid_kpi_period' using errcode='22023'; end if;
 v_start:=case p_period when 'day' then p_anchor when 'week' then date_trunc('week',p_anchor::timestamp)::date else date_trunc('month',p_anchor::timestamp)::date end;
 v_end:=case p_period when 'day' then v_start+1 when 'week' then v_start+7 else (v_start+interval '1 month')::date end;
 v_from:=v_start::timestamp at time zone p_zone; v_until:=v_end::timestamp at time zone p_zone;
 -- Outcome attribution comes from the recording actor, not today's assignee.
 select jsonb_build_object('applications_created',count(*) filter(where e.version=1 and e.before_stage is null and e.after_stage='new' and a.created_by=v_actor),
 'hires',count(distinct a.id) filter(where e.after_stage='hired' and e.before_stage='evaluation' and a.stage='hired' and a.hired_at is not null))
 into v_apps
 from public.cl360_saas_application_events e join public.cl360_saas_applications a on (a.workspace_id,a.id)=(e.workspace_id,e.application_id)
 where e.workspace_id=p_workspace and e.actor_user_id=v_actor and e.occurred_at>=v_from and e.occurred_at<v_until and e.occurred_at<=v_now;
 with evidence as (
 select e.action from public.cl360_saas_interview_events e join public.cl360_saas_interviews i on (i.workspace_id,i.id)=(e.workspace_id,e.interview_id)
 where e.workspace_id=p_workspace and e.actor_user_id=v_actor and e.occurred_at>=v_from and e.occurred_at<v_until and e.occurred_at<=v_now
 and ((e.action='schedule' and e.version=1 and i.created_by=v_actor and e.after_state->>'status'='scheduled')
 or (e.action='reschedule' and e.after_state->>'status'='scheduled')
 or (e.action='confirm' and e.after_state->>'status'='confirmed')
 or (e.action in ('attend','no_show','cancel') and e.version=i.version and e.actor_user_id=i.outcome_by and e.occurred_at=i.outcome_at
 and i.status=case e.action when 'attend' then 'attended' when 'no_show' then 'no_show' else 'cancelled' end and e.after_state->>'status'=i.status))
 )
 select jsonb_build_object('scheduled',count(*) filter(where action='schedule'),'rescheduled',count(*) filter(where action='reschedule'),
 'confirmed',count(*) filter(where action='confirm'),'attended',count(*) filter(where action='attend'),
 'no_show',count(*) filter(where action='no_show'),'cancelled',count(*) filter(where action='cancel')),
 count(*) filter(where action='attend'),count(*) filter(where action='no_show')
 into v_interviews,v_attended,v_absent from evidence;
 select jsonb_build_object('completed',count(*) filter(where e.action='complete' and f.status='completed'),
 'cancelled',count(*) filter(where e.action='cancel' and f.status='cancelled'))
 into v_followups
 from public.cl360_saas_followup_events e join public.cl360_saas_followups f on (f.workspace_id,f.id)=(e.workspace_id,e.followup_id)
 where e.workspace_id=p_workspace and e.actor_user_id=v_actor and e.occurred_at>=v_from and e.occurred_at<v_until and e.occurred_at<=v_now
 and e.version=f.version and e.actor_user_id=f.outcome_by and e.occurred_at=f.outcome_at and e.after_state->>'status'=f.status;
 -- Current inventory is deliberately separate from period results.
 select jsonb_build_object('pending_followups',count(*) filter(where f.status='pending'),
 'overdue_followups',count(*) filter(where f.status='pending' and f.due_at<v_now))
 into v_current
 from public.cl360_saas_followups f join public.cl360_saas_applications a on (a.workspace_id,a.id)=(f.workspace_id,f.application_id)
 where f.workspace_id=p_workspace and a.assigned_user_id=v_actor;
 v_current:=v_current||jsonb_build_object('open_interviews_in_period',(
 select count(*) from public.cl360_saas_interviews i join public.cl360_saas_applications a on (a.workspace_id,a.id)=(i.workspace_id,i.application_id)
 where i.workspace_id=p_workspace and a.assigned_user_id=v_actor and i.status in ('scheduled','confirmed') and i.starts_at>=v_from and i.starts_at<v_until));
 return jsonb_build_object('workspace_id',p_workspace,'recruiter_id',v_actor,'anchor',p_anchor,'period',p_period,'zone',p_zone,
 'start_date',v_start,'end_date_exclusive',v_end,'from',v_from,'until',v_until,'as_of',v_now,'source','saas_recorded_events_v1',
 'applications',v_apps,'interviews',v_interviews,'followups',v_followups,'current',v_current,
 'attendance_rate',case when v_attended+v_absent=0 then null else round(100.0*v_attended/(v_attended+v_absent),2) end);
end $$;
revoke all on function cl360_saas_private.recruiter_kpis(uuid,date,text,text) from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.recruiter_kpis(uuid,date,text,text) to authenticated;
create or replace function public.cl360_saas_recruiter_kpis(p_workspace uuid,p_anchor date,p_period text,p_zone text)
returns jsonb language sql stable security invoker set search_path='' as $$
 select cl360_saas_private.recruiter_kpis(p_workspace,p_anchor,p_period,p_zone)
$$;
revoke all on function public.cl360_saas_recruiter_kpis(uuid,date,text,text) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_recruiter_kpis(uuid,date,text,text) to authenticated;
commit;
