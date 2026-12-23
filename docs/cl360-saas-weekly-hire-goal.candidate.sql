-- CANDIDATE: configurable weekly hiring goals, displayed in the common SaaS recruiter panel.
-- No goal is installed or activated by this migration. No legacy rows collected or altered.
begin;
create table if not exists cl360_saas_private.recruiter_weekly_hire_goals(
 workspace_id uuid not null,recruiter_id uuid not null,effective_week date not null check(extract(isodow from effective_week)=1),
 target integer check(target between 1 and 10000), -- NULL deliberately means no active target from this week.
 updated_at timestamptz not null default clock_timestamp(),primary key(workspace_id,recruiter_id,effective_week)
);
create table if not exists cl360_saas_private.recruiter_weekly_hire_goal_audit(
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null,recruiter_id uuid not null,effective_week date not null,
 target integer,actor_id uuid,approval_reference text,recorded_at timestamptz not null default clock_timestamp()
);
alter table cl360_saas_private.recruiter_weekly_hire_goals enable row level security;
alter table cl360_saas_private.recruiter_weekly_hire_goal_audit enable row level security;
revoke all on cl360_saas_private.recruiter_weekly_hire_goals,cl360_saas_private.recruiter_weekly_hire_goal_audit from public,anon,authenticated,service_role;

create or replace function cl360_saas_private.record_weekly_hire_goal(p_workspace uuid,p_recruiter uuid,p_week date,p_target integer,p_approval text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 -- Internal writer; caller must hold the workspace lock and validate actor authorization.
 if p_workspace is null or p_recruiter is null or p_week is null or not isfinite(p_week) or extract(isodow from p_week)<>1 or (p_target is not null and p_target not between 1 and 10000)
 then raise exception 'invalid_hire_goal' using errcode='22023';end if;
 insert into cl360_saas_private.recruiter_weekly_hire_goals as g(workspace_id,recruiter_id,effective_week,target)
 values(p_workspace,p_recruiter,p_week,p_target)
 on conflict(workspace_id,recruiter_id,effective_week) do update set target=excluded.target,updated_at=clock_timestamp()
 where g.target is distinct from excluded.target;
 if not found then return false;end if;
 insert into cl360_saas_private.recruiter_weekly_hire_goal_audit(workspace_id,recruiter_id,effective_week,target,actor_id,approval_reference)
 values(p_workspace,p_recruiter,p_week,p_target,auth.uid(),p_approval);
 return true;
end $$;

-- Any legitimate SaaS owner/admin may configure their current/future week goals;
-- the existing team-admin lock remains intact. No cross-tenant or own-role expansion.
create or replace function public.cl360_saas_set_weekly_hire_goal(p_workspace uuid,p_recruiter uuid,p_week date,p_target integer)
returns boolean language plpgsql security definer set search_path='' as $$
declare current_week date:=date_trunc('week',statement_timestamp() at time zone 'America/Mexico_City')::date;
begin
 perform cl360_saas_private.lock_team_admin(p_workspace);
 if p_week is null or p_week<current_week or p_week>current_week+364 then raise exception 'hire_goal_week_out_of_range' using errcode='22023';end if;
 perform 1 from public.cl360_saas_memberships m join public.workspace_members wm using(workspace_id,user_id)
 where m.workspace_id=p_workspace and m.user_id=p_recruiter and m.status='active' and wm.status='active'
 and (m.role='recruiter' or (m.role='supervisor' and exists(select 1 from public.cl360_saas_supervisor_activation s where s.workspace_id=m.workspace_id and s.user_id=m.user_id and s.enabled)))
 for share of m,wm;
 if not found then raise exception 'recruiter_unavailable' using errcode='42501';end if;
 return cl360_saas_private.record_weekly_hire_goal(p_workspace,p_recruiter,p_week,p_target,null);
end $$;

-- Exact initial G&C goal approved by Junior: 5 hires per week starting 21 Dec 2026.
-- No arbitrary target, actor, workspace or date; separate service-only one-off provisioning.
create or replace function public.cl360_gc_weekly_hire_goal_provision(p_approval_reference text)
returns boolean language plpgsql security definer set search_path='' as $$
declare ws constant uuid:='055b611b-aefe-4f3b-a80e-74042f7ff166';uid constant uuid:='757925c7-5dc1-4a29-bdd8-f96e5d2dda0e';
begin
 if p_approval_reference is null or length(btrim(p_approval_reference)) not between 6 and 160 then raise exception 'hire_goal_approval_required' using errcode='22023';end if;
 perform 1 from public.cl360_saas_workspaces s join public.workspaces w on w.id=s.workspace_id join public.organizations o on o.id=w.organization_id
 where s.workspace_id=ws and s.status='active' and w.status='active' and o.status='active' for update of s for share of w,o;
 if not found then raise exception 'hire_goal_denied' using errcode='42501';end if;
 perform 1 from public.cl360_saas_memberships m join public.workspace_members wm using(workspace_id,user_id)
 where m.workspace_id=ws and m.user_id=uid and m.role='recruiter' and wm.role='chat_agent' and m.status='active' and wm.status='active' for share of m,wm;
 if not found then raise exception 'hire_goal_denied' using errcode='42501';end if;
 if exists(select 1 from cl360_saas_private.recruiter_weekly_hire_goals g where g.workspace_id=ws and g.recruiter_id=uid and g.effective_week=date '2026-12-21' and g.target is distinct from 5)
 then raise exception 'hire_goal_existing_conflict' using errcode='22023';end if;
 return cl360_saas_private.record_weekly_hire_goal(ws,uid,date '2026-12-21',5,btrim(p_approval_reference));
end $$;

-- Same attribution as existing validated KPI: actual transition recorded by current actor,
-- linked to a canonical application with confirmed hired state. No historical CRM summation.
create or replace function public.cl360_saas_my_weekly_hire_goal(p_workspace uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_uid uuid:=auth.uid();v_asof timestamptz:=statement_timestamp();v_week date:=date_trunc('week',v_asof at time zone 'America/Mexico_City')::date;
 v_target integer;v_kpis jsonb;v_hires integer;
begin
 if v_uid is null or cl360_saas_private.caller_recruitment_role(p_workspace) is null then raise exception 'hire_goal_denied' using errcode='42501';end if;
 select g.target into v_target from cl360_saas_private.recruiter_weekly_hire_goals g where g.workspace_id=p_workspace and g.recruiter_id=v_uid and g.effective_week<=v_week order by g.effective_week desc limit 1;
 v_kpis:=cl360_saas_private.recruiter_kpis(p_workspace,v_week,'week','America/Mexico_City');
 if v_kpis->>'workspace_id' is distinct from p_workspace::text or v_kpis->>'recruiter_id' is distinct from v_uid::text or v_kpis->>'start_date' is distinct from v_week::text
 or v_kpis->>'zone' is distinct from 'America/Mexico_City' or coalesce(v_kpis#>>'{applications,hires}','')!~'^[0-9]+$'
 then raise exception 'hire_goal_evidence_unavailable';end if;
 v_hires:=(v_kpis#>>'{applications,hires}')::integer;
 return jsonb_build_object('workspace_id',p_workspace,'recruiter_id',v_uid,'zone','America/Mexico_City','week_start',v_week,'week_end_exclusive',v_week+7,
 'as_of',v_asof,'source','saas_recorded_events_v1','target',v_target,'confirmed_hires',v_hires,
 'remaining',case when v_target is null then null else greatest(0,v_target-v_hires) end,
 'percent',case when v_target is null then null else round(100.0*v_hires/v_target,1) end);
end $$;

revoke all on function cl360_saas_private.record_weekly_hire_goal(uuid,uuid,date,integer,text),
 public.cl360_saas_set_weekly_hire_goal(uuid,uuid,date,integer),public.cl360_gc_weekly_hire_goal_provision(text),public.cl360_saas_my_weekly_hire_goal(uuid) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_set_weekly_hire_goal(uuid,uuid,date,integer),public.cl360_saas_my_weekly_hire_goal(uuid) to authenticated;
grant execute on function public.cl360_gc_weekly_hire_goal_provision(text) to service_role;
commit;
