-- CL360 SaaS 2C.3: internal follow-up tasks and candidate timeline.
-- Additive to 2C.2, no changes to legacy data or communication.
begin;
create table if not exists public.cl360_saas_followups (
 workspace_id uuid not null,id uuid not null default gen_random_uuid(),application_id uuid not null,
 kind text not null check(kind in ('call','message','documents','review','other')),
 due_at timestamptz not null check(isfinite(due_at)),
 note text check(note is null or char_length(note)<=300),
 status text not null default 'pending' check(status in ('pending','completed','cancelled')),
 version integer not null default 1 check(version>0),
 created_by uuid not null,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 outcome_by uuid,outcome_at timestamptz,
 primary key(workspace_id,id),
 foreign key(workspace_id,application_id) references public.cl360_saas_applications(workspace_id,id) on delete restrict,
 check((status in ('completed','cancelled'))=(outcome_at is not null)),check((outcome_by is null)=(outcome_at is null))
);
create unique index if not exists cl360_saas_followups_pending_slot on public.cl360_saas_followups(workspace_id,application_id,kind,due_at) where status='pending';
create index if not exists cl360_saas_followups_due_idx on public.cl360_saas_followups(workspace_id,status,due_at,id);
create table if not exists public.cl360_saas_followup_events (
 workspace_id uuid not null,id uuid not null default gen_random_uuid(),followup_id uuid not null,
 actor_user_id uuid not null,request_id uuid not null,version integer not null check(version>0),
 action text not null check(action in ('create','reschedule','complete','cancel')),
 occurred_at timestamptz not null default now(),before_state jsonb,after_state jsonb not null,request_payload jsonb not null,
 primary key(workspace_id,id),unique(workspace_id,actor_user_id,request_id),unique(workspace_id,followup_id,version),
 foreign key(workspace_id,followup_id) references public.cl360_saas_followups(workspace_id,id) on delete restrict
);
alter table public.cl360_saas_followups enable row level security;
alter table public.cl360_saas_followup_events enable row level security;
revoke all on public.cl360_saas_followups,public.cl360_saas_followup_events from public,anon,authenticated,service_role;
grant select on public.cl360_saas_followups,public.cl360_saas_followup_events to service_role;
create or replace function cl360_saas_private.followup_command(
 p_workspace uuid,p_application uuid,p_request uuid,p_action text,p_followup uuid,p_version integer,
 p_due_at timestamptz,p_kind text,p_note text
) returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare v_actor uuid:=auth.uid();v_now timestamptz;v_app public.cl360_saas_applications%rowtype;
 v_old public.cl360_saas_followups%rowtype;v_new public.cl360_saas_followups%rowtype;v_event public.cl360_saas_followup_events%rowtype;
 v_payload jsonb;v_before jsonb;v_after jsonb;v_note text:=nullif(btrim(p_note),'');v_status text;
begin
 perform cl360_saas_private.lock_recruiter(p_workspace);
 if v_actor is null or p_request is null or p_action is null or p_action not in ('create','reschedule','complete','cancel')
 then raise exception 'invalid_followup_command' using errcode='22023'; end if;
 select * into v_app from public.cl360_saas_applications where workspace_id=p_workspace and id=p_application and assigned_user_id=v_actor for update;
 if not found then raise exception 'followup_unavailable' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended('cl360-followup:'||p_workspace::text||v_actor::text||p_request::text,0));
 v_payload:=jsonb_build_object('application',p_application,'action',p_action,'followup',p_followup,'version',p_version,
 'due_at',p_due_at,'kind',p_kind,'note',v_note);
 select * into v_event from public.cl360_saas_followup_events where workspace_id=p_workspace and actor_user_id=v_actor and request_id=p_request;
 if found then
  if v_event.request_payload is distinct from v_payload or not exists(select 1 from public.cl360_saas_followups where workspace_id=p_workspace
    and id=v_event.followup_id and application_id=p_application) then raise exception 'followup_request_unavailable' using errcode='22023'; end if;
  return jsonb_build_object('id',v_event.followup_id,'version',v_event.version,'recorded',false,'status',v_event.after_state->>'status');
 end if;
 if p_action='create' then
  if p_followup is not null or p_version is not null then raise exception 'invalid_followup_command' using errcode='22023'; end if;
 else
  select * into v_old from public.cl360_saas_followups where workspace_id=p_workspace and id=p_followup and application_id=p_application for update;
  if not found then raise exception 'followup_unavailable' using errcode='42501'; end if;
  if p_version is distinct from v_old.version then raise exception 'followup_version_conflict' using errcode='40001'; end if;
  if v_old.status<>'pending' then raise exception 'terminal_followup' using errcode='22023'; end if;
  v_before:=jsonb_build_object('due_at',v_old.due_at,'kind',v_old.kind,'status',v_old.status,'version',v_old.version);
 end if;
 v_now:=clock_timestamp();
 if p_action in ('create','reschedule') then
  if v_app.stage in ('hired','closed') or p_due_at is null or not isfinite(p_due_at) or p_due_at<=v_now or p_due_at>v_now+interval '366 days'
  or p_kind is null or p_kind not in ('call','message','documents','review','other') or char_length(coalesce(v_note,''))>300
  then raise exception 'invalid_followup_schedule' using errcode='22023'; end if;
  if exists(select 1 from public.cl360_saas_followups where workspace_id=p_workspace and application_id=p_application
   and kind=p_kind and due_at=p_due_at and status='pending' and id is distinct from p_followup)
  then raise exception 'followup_duplicate' using errcode='22023'; end if;
  if p_action='create' then
   insert into public.cl360_saas_followups(workspace_id,application_id,kind,due_at,note,created_by)
    values(p_workspace,p_application,p_kind,p_due_at,v_note,v_actor) returning * into v_new;
  else
   if (p_due_at,p_kind,v_note) is not distinct from (v_old.due_at,v_old.kind,v_old.note) then raise exception 'followup_unchanged' using errcode='22023'; end if;
   update public.cl360_saas_followups set kind=p_kind,due_at=p_due_at,note=v_note,version=v_old.version+1,updated_at=v_now
    where workspace_id=p_workspace and id=p_followup returning * into v_new;
  end if;
 else
  if p_due_at is not null or p_kind is not null or p_note is not null then raise exception 'invalid_followup_command' using errcode='22023'; end if;
  v_status:=case when p_action='complete' then 'completed' else 'cancelled' end;
  update public.cl360_saas_followups set status=v_status,version=v_old.version+1,updated_at=v_now,outcome_by=v_actor,outcome_at=v_now
   where workspace_id=p_workspace and id=p_followup returning * into v_new;
 end if;
 v_after:=jsonb_build_object('due_at',v_new.due_at,'kind',v_new.kind,'status',v_new.status,'version',v_new.version);
 insert into public.cl360_saas_followup_events(workspace_id,followup_id,actor_user_id,request_id,version,action,occurred_at,before_state,after_state,request_payload)
 values(p_workspace,v_new.id,v_actor,p_request,v_new.version,p_action,v_now,v_before,v_after,v_payload);
 return jsonb_build_object('id',v_new.id,'version',v_new.version,'recorded',true,'status',v_new.status);
end $$;
create or replace function cl360_saas_private.followup_snapshot(p_workspace uuid,p_filter text,p_page integer default 1,p_application uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' set timezone='UTC' as $$
declare v_actor uuid:=auth.uid();v_now timestamptz:=statement_timestamp();v_total bigint;v_rows jsonb;v_counts jsonb;
begin
 if v_actor is null or cl360_saas_private.caller_product_role(p_workspace) is distinct from 'recruiter'
 then raise exception 'followup_unavailable' using errcode='42501'; end if;
 if p_application is not null and not exists(select 1 from public.cl360_saas_applications where workspace_id=p_workspace and id=p_application and assigned_user_id=v_actor)
 then raise exception 'followup_unavailable' using errcode='42501'; end if;
 if p_filter is null or p_filter not in ('pending','overdue','completed','cancelled','all') or p_page is null or p_page not between 1 and 10000
 then raise exception 'invalid_followup_filter' using errcode='22023'; end if;
 with visible as materialized (
  select f.id,f.application_id,f.kind,f.due_at,f.note,f.status,f.version,f.outcome_at,
   a.stage,a.vacancy_label,p.full_name,(f.status='pending' and f.due_at<v_now) overdue
  from public.cl360_saas_followups f join public.cl360_saas_applications a on (f.workspace_id,f.application_id)=(a.workspace_id,a.id)
  join public.cl360_saas_people p on (a.workspace_id,a.person_id)=(p.workspace_id,p.id)
  where f.workspace_id=p_workspace and a.assigned_user_id=v_actor and (p_application is null or a.id=p_application)
 ), filtered as materialized (
  select * from visible where p_filter='all' or (p_filter='overdue' and overdue) or (p_filter<>'overdue' and status=p_filter)
 ), page_rows as (
  select * from filtered order by case when status='pending' then 0 else 1 end,
    case when status='pending' then due_at end asc, outcome_at desc nulls last,id limit 200 offset ((p_page::bigint-1)*200)
 )
 select (select count(*) from filtered),
  coalesce((select jsonb_agg(to_jsonb(r) order by case when r.status='pending' then 0 else 1 end,
   case when r.status='pending' then r.due_at end asc,r.outcome_at desc nulls last,r.id) from page_rows r),'[]'::jsonb),
  (select jsonb_build_object('pending',count(*) filter(where status='pending'),'overdue',count(*) filter(where overdue),
   'completed',count(*) filter(where status='completed'),'cancelled',count(*) filter(where status='cancelled')) from visible)
 into v_total,v_rows,v_counts;
 return jsonb_build_object('workspace_id',p_workspace,'application_id',p_application,'filter',p_filter,'page',p_page,'page_size',200,
  'total',v_total,'counts',v_counts,'as_of',v_now,'followups',v_rows);
end $$;
-- Timeline across explicitly linked canonical person applications only when
-- currently assigned to this recruiter in the same workspace. No identity
-- inference, phone matching, other recruiters' applications or free-text notes.
create or replace function cl360_saas_private.candidate_timeline(p_workspace uuid,p_application uuid,p_page integer default 1)
returns jsonb language plpgsql stable security definer set search_path='' set timezone='UTC' as $$
declare v_actor uuid:=auth.uid();v_person uuid;v_total bigint;v_rows jsonb;
begin
 if v_actor is null or cl360_saas_private.caller_product_role(p_workspace) is distinct from 'recruiter'
 then raise exception 'timeline_unavailable' using errcode='42501'; end if;
 select person_id into v_person from public.cl360_saas_applications where workspace_id=p_workspace and id=p_application and assigned_user_id=v_actor;
 if not found then raise exception 'timeline_unavailable' using errcode='42501'; end if;
 if p_page is null or p_page not between 1 and 10000 then raise exception 'invalid_timeline_page' using errcode='22023'; end if;
 with apps as materialized (
  select id,vacancy_label from public.cl360_saas_applications where workspace_id=p_workspace and person_id=v_person and assigned_user_id=v_actor
 ), activity as materialized (
  select e.id,a.id application_id,a.vacancy_label,'application'::text source,'stage'::text action,e.occurred_at,e.version,
   jsonb_build_object('status',e.before_stage) before_state,jsonb_build_object('status',e.after_stage) after_state
  from apps a join public.cl360_saas_application_events e on e.application_id=a.id and e.workspace_id=p_workspace
  union all
  select e.id,a.id,a.vacancy_label,'interview',e.action,e.occurred_at,e.version,
   jsonb_build_object('status',e.before_state->>'status','starts_at',e.before_state->>'starts_at'),
   jsonb_build_object('status',e.after_state->>'status','starts_at',e.after_state->>'starts_at')
  from apps a join public.cl360_saas_interviews i on i.workspace_id=p_workspace and i.application_id=a.id
  join public.cl360_saas_interview_events e on (e.workspace_id,e.interview_id)=(i.workspace_id,i.id)
  union all
  select e.id,a.id,a.vacancy_label,'followup',e.action,e.occurred_at,e.version,
   jsonb_build_object('status',e.before_state->>'status','due_at',e.before_state->>'due_at','kind',e.before_state->>'kind'),
   jsonb_build_object('status',e.after_state->>'status','due_at',e.after_state->>'due_at','kind',e.after_state->>'kind')
  from apps a join public.cl360_saas_followups f on f.workspace_id=p_workspace and f.application_id=a.id
  join public.cl360_saas_followup_events e on (e.workspace_id,e.followup_id)=(f.workspace_id,f.id)
  union all
  select e.id,a.id,a.vacancy_label,'assignment','reassignment',e.occurred_at,null::int,null::jsonb,null::jsonb
  from apps a join public.cl360_saas_vacancy_audit e on e.workspace_id=p_workspace and e.action='reassignment'
   and e.details->>'application_id'=a.id::text
 ), page_rows as (
  select * from activity order by occurred_at desc,source,id limit 200 offset ((p_page::bigint-1)*200)
 )
 select (select count(*) from activity),coalesce((select jsonb_agg(to_jsonb(r) order by r.occurred_at desc,r.source,r.id) from page_rows r),'[]'::jsonb)
 into v_total,v_rows;
 return jsonb_build_object('workspace_id',p_workspace,'application_id',p_application,'page',p_page,'page_size',200,
 'total',v_total,'events',v_rows);
end $$;
revoke all on function cl360_saas_private.followup_command(uuid,uuid,uuid,text,uuid,integer,timestamptz,text,text),
 cl360_saas_private.followup_snapshot(uuid,text,integer,uuid),cl360_saas_private.candidate_timeline(uuid,uuid,integer)
 from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.followup_command(uuid,uuid,uuid,text,uuid,integer,timestamptz,text,text),
 cl360_saas_private.followup_snapshot(uuid,text,integer,uuid),cl360_saas_private.candidate_timeline(uuid,uuid,integer) to authenticated;
create or replace function public.cl360_saas_followup_command(p_workspace uuid,p_application uuid,p_request uuid,p_action text,p_followup uuid,p_version integer,p_due_at timestamptz,p_kind text,p_note text)
returns jsonb language sql security invoker set search_path='' as $$ select cl360_saas_private.followup_command(p_workspace,p_application,p_request,p_action,p_followup,p_version,p_due_at,p_kind,p_note) $$;
create or replace function public.cl360_saas_followup_snapshot(p_workspace uuid,p_filter text,p_page integer default 1,p_application uuid default null)
returns jsonb language sql stable security invoker set search_path='' as $$ select cl360_saas_private.followup_snapshot(p_workspace,p_filter,p_page,p_application) $$;
create or replace function public.cl360_saas_candidate_timeline(p_workspace uuid,p_application uuid,p_page integer default 1)
returns jsonb language sql stable security invoker set search_path='' as $$ select cl360_saas_private.candidate_timeline(p_workspace,p_application,p_page) $$;
revoke all on function public.cl360_saas_followup_command(uuid,uuid,uuid,text,uuid,integer,timestamptz,text,text),
 public.cl360_saas_followup_snapshot(uuid,text,integer,uuid),public.cl360_saas_candidate_timeline(uuid,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_followup_command(uuid,uuid,uuid,text,uuid,integer,timestamptz,text,text),
 public.cl360_saas_followup_snapshot(uuid,text,integer,uuid),public.cl360_saas_candidate_timeline(uuid,uuid,integer) to authenticated;
commit;
