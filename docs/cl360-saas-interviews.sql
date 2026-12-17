-- CL360 SaaS 2C.1: multi-interview engine. Additive; requires 2B.
-- Never apply to the legacy weekly records or create candidate identities here.
begin;
create table if not exists public.cl360_saas_interviews (
 workspace_id uuid not null, id uuid not null default gen_random_uuid(), application_id uuid not null,
 starts_at timestamptz not null, ends_at timestamptz not null,
 mode text not null check(mode in ('in_person','phone','video')),
 location text check(location is null or char_length(location)<=180),
 status text not null default 'scheduled' check(status in ('scheduled','confirmed','attended','no_show','cancelled')),
 version integer not null default 1 check(version>0),
 created_by uuid not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 outcome_by uuid, outcome_at timestamptz,
 primary key(workspace_id,id),
 foreign key(workspace_id,application_id) references public.cl360_saas_applications(workspace_id,id) on delete restrict,
 check(isfinite(starts_at) and isfinite(ends_at) and ends_at>starts_at and ends_at-starts_at<=interval '8 hours'),
 check((status in ('attended','no_show','cancelled'))=(outcome_at is not null)),
 check((outcome_by is null)=(outcome_at is null))
);
create index if not exists cl360_saas_interviews_application_idx on public.cl360_saas_interviews(workspace_id,application_id,starts_at,id);
create index if not exists cl360_saas_interviews_calendar_idx on public.cl360_saas_interviews(workspace_id,starts_at,id);
create table if not exists public.cl360_saas_interview_events (
 workspace_id uuid not null, id uuid not null default gen_random_uuid(), interview_id uuid not null,
 actor_user_id uuid not null, request_id uuid not null, version integer not null check(version>0),
 action text not null check(action in ('schedule','reschedule','confirm','attend','no_show','cancel')),
 occurred_at timestamptz not null default now(), before_state jsonb, after_state jsonb not null,
 request_payload jsonb not null,
 primary key(workspace_id,id), unique(workspace_id,actor_user_id,request_id), unique(workspace_id,interview_id,version),
 foreign key(workspace_id,interview_id) references public.cl360_saas_interviews(workspace_id,id) on delete restrict
);
alter table public.cl360_saas_interviews enable row level security;
alter table public.cl360_saas_interview_events enable row level security;
revoke all on public.cl360_saas_interviews,public.cl360_saas_interview_events from public,anon,authenticated,service_role;
grant select on public.cl360_saas_interviews,public.cl360_saas_interview_events to service_role;
-- No direct browser table grants/policies. All user actions pass the existing
-- CL360 recruiter guard and current application assignment, not a supplied actor.
create or replace function cl360_saas_private.interview_command(
 p_workspace uuid,p_application uuid,p_request uuid,p_action text,
 p_interview uuid,p_version integer,p_starts_at timestamptz,p_ends_at timestamptz,p_mode text,p_location text
) returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare
 v_actor uuid:=auth.uid(); v_now timestamptz:=statement_timestamp();
 v_app public.cl360_saas_applications%rowtype;
 v_old public.cl360_saas_interviews%rowtype; v_new public.cl360_saas_interviews%rowtype;
 v_event public.cl360_saas_interview_events%rowtype;
 v_location text:=nullif(btrim(p_location),''); v_payload jsonb; v_before jsonb; v_after jsonb; v_status text;
begin
 perform cl360_saas_private.lock_recruiter(p_workspace);
 if v_actor is null or p_request is null or p_action is null
 or p_action not in ('schedule','reschedule','confirm','attend','no_show','cancel')
 then raise exception 'invalid_interview_command' using errcode='22023'; end if;
 select * into v_app from public.cl360_saas_applications where workspace_id=p_workspace and id=p_application
 and assigned_user_id=v_actor for update;
 if not found then raise exception 'interview_unavailable' using errcode='42501'; end if;
 -- Lock the existing canonical person, serializing interviews across that
 -- person's applications without creating or matching any identity by phone.
 perform 1 from public.cl360_saas_people where workspace_id=p_workspace and id=v_app.person_id for update;
 if not found then raise exception 'interview_unavailable' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended('cl360-interview:'||p_workspace::text||v_actor::text||p_request::text,0));
 v_payload:=jsonb_build_object('application',p_application,'action',p_action,'interview',p_interview,'version',p_version,
 'starts_at',p_starts_at,'ends_at',p_ends_at,'mode',p_mode,'location',v_location);
 select * into v_event from public.cl360_saas_interview_events where workspace_id=p_workspace
 and actor_user_id=v_actor and request_id=p_request;
 if found then
  if v_event.request_payload is distinct from v_payload or not exists(select 1 from public.cl360_saas_interviews
   where workspace_id=p_workspace and id=v_event.interview_id and application_id=p_application)
  then raise exception 'interview_request_unavailable' using errcode='22023'; end if;
  return jsonb_build_object('id',v_event.interview_id,'version',v_event.version,'recorded',false,'status',v_event.after_state->>'status');
 end if;
 v_now:=clock_timestamp();
 if p_action='schedule' then
  if p_interview is not null or p_version is not null then raise exception 'invalid_interview_command' using errcode='22023'; end if;
 else
  select * into v_old from public.cl360_saas_interviews where workspace_id=p_workspace and id=p_interview and application_id=p_application for update;
  if not found then raise exception 'interview_unavailable' using errcode='42501'; end if;
  if v_old.version is distinct from p_version then raise exception 'interview_version_conflict' using errcode='40001'; end if;
  if v_old.status not in ('scheduled','confirmed') then raise exception 'terminal_interview' using errcode='22023'; end if;
  v_before:=jsonb_build_object('starts_at',v_old.starts_at,'ends_at',v_old.ends_at,'mode',v_old.mode,'location',v_old.location,'status',v_old.status,'version',v_old.version);
 end if;
 if p_action in ('schedule','reschedule') then
  if v_app.stage in ('hired','closed') or p_starts_at is null or p_ends_at is null
  or not isfinite(p_starts_at) or not isfinite(p_ends_at) or p_starts_at<=v_now
  or p_starts_at>v_now+interval '366 days' or p_ends_at<=p_starts_at or p_ends_at-p_starts_at>interval '8 hours'
  or p_mode is null or p_mode not in ('in_person','phone','video') or char_length(coalesce(v_location,''))>180
  then raise exception 'invalid_interview_schedule' using errcode='22023'; end if;
  if p_action='reschedule' and (p_starts_at,p_ends_at,p_mode,v_location) is not distinct from (v_old.starts_at,v_old.ends_at,v_old.mode,v_old.location)
  then raise exception 'interview_unchanged' using errcode='22023'; end if;
  -- Same known person or currently assigned recruiter cannot have overlapping
  -- open appointments. Serialize the recruiter even across distinct people.
  -- Never disclose the other interview or candidate.
  perform pg_advisory_xact_lock(hashtextextended('cl360-recruiter-calendar:'||p_workspace::text||v_actor::text,0));
  if p_starts_at<=clock_timestamp() then raise exception 'invalid_interview_schedule' using errcode='22023'; end if;
  if exists(select 1 from public.cl360_saas_interviews i join public.cl360_saas_applications a
    on (a.workspace_id,a.id)=(i.workspace_id,i.application_id)
    where i.workspace_id=p_workspace and (a.person_id=v_app.person_id or a.assigned_user_id=v_actor) and i.status in ('scheduled','confirmed')
    and i.id is distinct from p_interview and i.starts_at<p_ends_at and i.ends_at>p_starts_at)
  then raise exception 'interview_time_conflict' using errcode='22023'; end if;
  if p_action='schedule' then
   insert into public.cl360_saas_interviews(workspace_id,application_id,starts_at,ends_at,mode,location,created_by)
   values(p_workspace,p_application,p_starts_at,p_ends_at,p_mode,v_location,v_actor) returning * into v_new;
  else
   update public.cl360_saas_interviews set starts_at=p_starts_at,ends_at=p_ends_at,mode=p_mode,location=v_location,
    status='scheduled',version=v_old.version+1,updated_at=v_now
   where workspace_id=p_workspace and id=p_interview returning * into v_new;
  end if;
 else
  if p_starts_at is not null or p_ends_at is not null or p_mode is not null or p_location is not null
  then raise exception 'invalid_interview_command' using errcode='22023'; end if;
  if p_action='confirm' then
   if v_old.status<>'scheduled' or v_app.stage in ('hired','closed') or v_old.starts_at<=v_now then
    raise exception 'invalid_interview_confirmation' using errcode='22023'; end if;
   v_status:='confirmed';
  elsif p_action='attend' then
   if v_old.starts_at>v_now then raise exception 'interview_not_started' using errcode='22023'; end if;
   v_status:='attended';
  elsif p_action='no_show' then
   if v_old.ends_at>v_now then raise exception 'interview_not_finished' using errcode='22023'; end if;
   v_status:='no_show';
  else v_status:='cancelled'; end if;
  update public.cl360_saas_interviews set status=v_status,version=v_old.version+1,updated_at=v_now,
   outcome_by=case when v_status in ('attended','no_show','cancelled') then v_actor else null end,
   outcome_at=case when v_status in ('attended','no_show','cancelled') then v_now else null end
   where workspace_id=p_workspace and id=p_interview returning * into v_new;
 end if;
 v_after:=jsonb_build_object('starts_at',v_new.starts_at,'ends_at',v_new.ends_at,'mode',v_new.mode,'location',v_new.location,
 'status',v_new.status,'version',v_new.version);
 insert into public.cl360_saas_interview_events(workspace_id,interview_id,actor_user_id,request_id,version,action,occurred_at,before_state,after_state,request_payload)
 values(p_workspace,v_new.id,v_actor,p_request,v_new.version,p_action,v_now,v_before,v_after,v_payload);
 return jsonb_build_object('id',v_new.id,'version',v_new.version,'recorded',true,'status',v_new.status);
end $$;
create or replace function cl360_saas_private.interview_history(p_workspace uuid,p_application uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_actor uuid:=auth.uid(); v_total bigint; v_event_total bigint;
begin
 if cl360_saas_private.caller_product_role(p_workspace) is distinct from 'recruiter'
 or not exists(select 1 from public.cl360_saas_applications where workspace_id=p_workspace and id=p_application and assigned_user_id=v_actor)
 then raise exception 'interview_unavailable' using errcode='42501'; end if;
 select count(*) into v_total from public.cl360_saas_interviews where workspace_id=p_workspace and application_id=p_application;
 select count(*) into v_event_total from public.cl360_saas_interview_events e join public.cl360_saas_interviews i
 on (e.workspace_id,e.interview_id)=(i.workspace_id,i.id) where i.workspace_id=p_workspace and i.application_id=p_application;
 return jsonb_build_object('workspace_id',p_workspace,'application_id',p_application,'total',v_total,'event_total',v_event_total,
 'interviews',coalesce((select jsonb_agg(to_jsonb(r) order by r.starts_at desc,r.id) from (
 select id,starts_at,ends_at,mode,location,status,version,outcome_at
 from public.cl360_saas_interviews where workspace_id=p_workspace and application_id=p_application
 order by starts_at desc,id limit 200) r),'[]'::jsonb),
 'events',coalesce((select jsonb_agg(to_jsonb(r) order by r.occurred_at desc,r.interview_id,r.version desc) from (
 select e.interview_id,e.version,e.action,e.occurred_at,e.before_state,e.after_state from public.cl360_saas_interview_events e
 join public.cl360_saas_interviews i on (e.workspace_id,e.interview_id)=(i.workspace_id,i.id)
 where i.workspace_id=p_workspace and i.application_id=p_application order by e.occurred_at desc,e.interview_id,e.version desc limit 500) r),'[]'::jsonb));
end $$;
revoke all on function cl360_saas_private.interview_command(uuid,uuid,uuid,text,uuid,integer,timestamptz,timestamptz,text,text),
 cl360_saas_private.interview_history(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.interview_command(uuid,uuid,uuid,text,uuid,integer,timestamptz,timestamptz,text,text),
 cl360_saas_private.interview_history(uuid,uuid) to authenticated;
create or replace function public.cl360_saas_interview_command(
 p_workspace uuid,p_application uuid,p_request uuid,p_action text,p_interview uuid,p_version integer,
 p_starts_at timestamptz,p_ends_at timestamptz,p_mode text,p_location text
) returns jsonb language sql security invoker set search_path='' as $$
 select cl360_saas_private.interview_command(p_workspace,p_application,p_request,p_action,p_interview,p_version,p_starts_at,p_ends_at,p_mode,p_location) $$;
create or replace function public.cl360_saas_interview_history(p_workspace uuid,p_application uuid)
returns jsonb language sql stable security invoker set search_path='' as $$ select cl360_saas_private.interview_history(p_workspace,p_application) $$;
revoke all on function public.cl360_saas_interview_command(uuid,uuid,uuid,text,uuid,integer,timestamptz,timestamptz,text,text),
 public.cl360_saas_interview_history(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_interview_command(uuid,uuid,uuid,text,uuid,integer,timestamptz,timestamptz,text,text),
 public.cl360_saas_interview_history(uuid,uuid) to authenticated;
commit;
