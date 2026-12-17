-- Run in order after SaaS access, applications, vacancies and interviews.
-- Closed-by-default. No assignment, migration, invitation or channel side effect.
begin;
create or replace function cl360_saas_private.supervisor_report(p_workspace uuid,p_anchor date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_actor uuid:=auth.uid();
 v_start date; v_end date; v_from timestamptz; v_until timestamptz; v_now timestamptz:=statement_timestamp();
 v_result jsonb;
begin
 if v_actor is null or cl360_saas_private.caller_recruitment_role(p_workspace) is distinct from 'supervisor' then
   raise exception 'supervisor_report_unavailable' using errcode='42501';
 end if;
 if p_anchor is null or not isfinite(p_anchor) or p_anchor not between date '2000-01-01' and date '2099-12-31' then
   raise exception 'invalid_report_week' using errcode='22023';
 end if;
 v_start:=date_trunc('week',p_anchor::timestamp)::date;
 v_end:=v_start+6; -- Monday through Saturday, Sunday excluded; local civil days.
 v_from:=v_start::timestamp at time zone 'America/Mexico_City';
 v_until:=v_end::timestamp at time zone 'America/Mexico_City';
 with roster as materialized (
   select m.user_id,m.user_id=v_actor own,
    left(coalesce(nullif(btrim(p.display_name),''),nullif(btrim(p.full_name),''),'Sin nombre registrado'),120) as label
   from public.cl360_saas_memberships m join public.workspace_members wm using(workspace_id,user_id)
   left join public.profiles p on p.id=m.user_id
   where m.workspace_id=p_workspace and m.status='active' and wm.status='active'
   and (m.role='recruiter' or (m.user_id=v_actor and m.role='supervisor'))
 ), events as (
   select a.person_id,e.actor_user_id,e.occurred_at,e.id,
    case when e.version=1 and e.before_stage is null and e.after_stage='new' and a.created_by=e.actor_user_id then 'captured'
         when e.after_stage='contacted' and e.before_stage is not null and e.before_stage<>'contacted' then 'contacted'
         when e.after_stage='hired' and e.before_stage='evaluation' and a.stage='hired' and a.hired_at is not null then 'hired_stage' end metric
   from public.cl360_saas_application_events e
   join public.cl360_saas_applications a on (a.workspace_id,a.id)=(e.workspace_id,e.application_id)
   where e.workspace_id=p_workspace and e.occurred_at>=v_from and e.occurred_at<v_until and e.occurred_at<=v_now
   union all
   select a.person_id,e.actor_user_id,e.occurred_at,e.id,case e.action when 'schedule' then 'scheduled' else 'attended' end
   from public.cl360_saas_interview_events e
   join public.cl360_saas_interviews i on (i.workspace_id,i.id)=(e.workspace_id,e.interview_id)
   join public.cl360_saas_applications a on (a.workspace_id,a.id)=(i.workspace_id,i.application_id)
   where e.workspace_id=p_workspace and e.occurred_at>=v_from and e.occurred_at<v_until and e.occurred_at<=v_now
   and ((e.action='schedule' and e.version=1 and i.created_by=e.actor_user_id and e.after_state->>'status'='scheduled')
     or (e.action='attend' and i.status='attended' and e.after_state->>'status'='attended' and i.version=e.version
         and i.outcome_by=e.actor_user_id and i.outcome_at=e.occurred_at))
 ), once_per_stage as (
   -- Assign this person's stage once per week, to the first eligible actor who recorded it.
   select distinct on (e.person_id,e.metric) e.actor_user_id,e.metric
   from events e join roster r on r.user_id=e.actor_user_id where e.metric is not null
   order by e.person_id,e.metric,e.occurred_at,e.id,e.actor_user_id
 ), by_actor as (
   select r.user_id,r.own,r.label,
      count(*) filter(where e.metric='captured') captured,
      count(*) filter(where e.metric='contacted') contacted,
      count(*) filter(where e.metric='scheduled') scheduled,
      count(*) filter(where e.metric='attended') attended,
      count(*) filter(where e.metric='hired_stage') hired_stage,
      null::integer approved,null::integer documents,null::integer effective_hires,null::integer target
   from roster r left join once_per_stage e on e.actor_user_id=r.user_id
   group by r.user_id,r.own,r.label
 )
 select jsonb_build_object('workspace_id',p_workspace,'start_date',v_start,'end_date_exclusive',v_end,'source','saas_supervisor_aggregate_v1',
    'team',coalesce(jsonb_agg(to_jsonb(b)-'user_id'-'own' order by b.label,b.user_id) filter(where not b.own),'[]'::jsonb),
    'self',coalesce(jsonb_agg(to_jsonb(b)-'user_id'-'own') filter(where b.own),'[]'::jsonb)->0)
 into v_result from by_actor b;
 return v_result;
end $$;
revoke all on function cl360_saas_private.supervisor_report(uuid,date) from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.supervisor_report(uuid,date) to authenticated;
create or replace function public.cl360_saas_supervisor_report(p_workspace uuid,p_anchor date)
returns jsonb language sql stable security invoker set search_path='' as $$
 select cl360_saas_private.supervisor_report(p_workspace,p_anchor)
$$;
revoke all on function public.cl360_saas_supervisor_report(uuid,date) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_supervisor_report(uuid,date) to authenticated;
commit;
