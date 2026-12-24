-- Phase 5 durable, human-controlled agenda. Requires agenda-verify-slots.sql
-- and existing CL360 interview contracts. No external transport, scheduler or
-- changes to canonical interview writer.
begin;
create table if not exists public.cl360_saas_agenda_offers(
 workspace_id uuid not null, id uuid not null, application_id uuid not null,
 actor_user_id uuid not null, version integer not null default 1 check(version>0),
 status text not null default 'offered' check(status in ('offered','accepted','scheduled','confirmed','withdrawn')),
 starts_at timestamptz not null, ends_at timestamptz not null, mode text not null check(mode in ('in_person','phone','video')),
 location text check(char_length(location)<=180), timezone text not null,
 expires_at timestamptz not null, created_at timestamptz not null default now(),
 accepted_at timestamptz, target_interview_id uuid, target_version integer,
 interview_id uuid, interview_version integer,
 schedule_request uuid not null default gen_random_uuid(), confirm_request uuid not null default gen_random_uuid(),
 primary key(workspace_id,id),
 foreign key(workspace_id,application_id) references public.cl360_saas_applications(workspace_id,id) on delete restrict,
 foreign key(workspace_id,interview_id) references public.cl360_saas_interviews(workspace_id,id) on delete restrict,
 check(ends_at>starts_at and ends_at-starts_at<=interval '8 hours' and expires_at<starts_at),
 check((target_interview_id is null)=(target_version is null)),
 check((interview_id is null)=(interview_version is null))
);
create index if not exists cl360_saas_agenda_offer_application on public.cl360_saas_agenda_offers(workspace_id,application_id,created_at desc);
create table if not exists public.cl360_saas_agenda_events(
 workspace_id uuid not null, actor_user_id uuid not null, request_id uuid not null, offer_id uuid not null,
 action text not null, payload jsonb not null, occurred_at timestamptz not null default now(),
 primary key(workspace_id,actor_user_id,request_id),
 foreign key(workspace_id,offer_id) references public.cl360_saas_agenda_offers(workspace_id,id)
);
create table if not exists public.cl360_saas_agenda_reminders(
 workspace_id uuid not null, application_id uuid not null, interview_id uuid not null, interview_version integer not null,
 due_at timestamptz not null, created_at timestamptz not null default now(), actor_user_id uuid not null,
 completed_at timestamptz, primary key(workspace_id,interview_id,interview_version),
 foreign key(workspace_id,interview_id) references public.cl360_saas_interviews(workspace_id,id)
);
alter table public.cl360_saas_agenda_offers enable row level security;
alter table public.cl360_saas_agenda_events enable row level security;
alter table public.cl360_saas_agenda_reminders enable row level security;
revoke all on public.cl360_saas_agenda_offers, public.cl360_saas_agenda_events, public.cl360_saas_agenda_reminders from public,anon,authenticated,service_role;
create or replace function cl360_saas_private.agenda_offer_command(
 p_workspace uuid,p_application uuid,p_offer uuid,p_request uuid,p_action text,p_version integer,
 p_starts_at timestamptz default null,p_ends_at timestamptz default null,p_mode text default null,p_location text default null,
 p_timezone text default null,p_expires_at timestamptz default null,p_target uuid default null,p_target_version integer default null,
 p_due_at timestamptz default null
) returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare v_actor uuid:=auth.uid(); v_app public.cl360_saas_applications%rowtype; v_offer public.cl360_saas_agenda_offers%rowtype;
 v_event public.cl360_saas_agenda_events%rowtype; v_interview public.cl360_saas_interviews%rowtype; v_payload jsonb;
 v_avail jsonb; v_receipt jsonb; v_now timestamptz:=clock_timestamp(); v_location text:=nullif(btrim(p_location),'');
begin
 perform cl360_saas_private.lock_recruiter(p_workspace);
 if v_actor is null or p_request is null or p_offer is null or p_action is null or p_action not in
 ('offer','accept_manual','book','confirm','withdraw','reminder_create','reminder_complete')
 then raise exception 'invalid_agenda_action' using errcode='22023';end if;
 select * into v_app from public.cl360_saas_applications where workspace_id=p_workspace and id=p_application and assigned_user_id=v_actor for update;
 if not found then raise exception 'agenda_unavailable' using errcode='42501'; end if;
 v_payload:=jsonb_build_object('application',p_application,'offer',p_offer,'action',p_action,'version',p_version,'starts',p_starts_at,'ends',p_ends_at,
 'mode',p_mode,'location',v_location,'timezone',p_timezone,'expires',p_expires_at,'target',p_target,'target_version',p_target_version,'due',p_due_at);
 perform pg_advisory_xact_lock(hashtextextended('cl360-agenda:'||p_workspace::text||v_actor::text||p_request::text,0));
 select * into v_event from public.cl360_saas_agenda_events where workspace_id=p_workspace and actor_user_id=v_actor and request_id=p_request;
 if found then
  if v_event.payload is distinct from v_payload then raise exception 'agenda_request_unavailable' using errcode='22023';end if;
  select * into strict v_offer from public.cl360_saas_agenda_offers where workspace_id=p_workspace and id=p_offer and application_id=p_application and actor_user_id=v_actor;
  return jsonb_build_object('id',v_offer.id,'status',v_offer.status,'version',v_offer.version,'recorded',false);
 end if;
 v_now:=clock_timestamp();
 if p_action='offer' then
  if p_version is not null or p_due_at is not null or p_starts_at is null or p_ends_at is null
  or p_expires_at is null or p_timezone is null or not isfinite(p_starts_at) or not isfinite(p_ends_at) or not isfinite(p_expires_at)
  or p_expires_at<=v_now or p_expires_at>v_now+interval '24 hours' or p_expires_at>=p_starts_at
  or not exists(select 1 from pg_timezone_names where name=p_timezone and position('/' in name)>0)
  or (p_target is null)<>(p_target_version is null) then raise exception 'invalid_agenda_offer' using errcode='22023';end if;
  if exists(select 1 from public.cl360_saas_agenda_offers where workspace_id=p_workspace and application_id=p_application
  and actor_user_id=v_actor and status in ('offered','accepted') and expires_at>v_now) then raise exception 'open_offer_exists' using errcode='22023';end if;
  if p_target is not null and not exists(select 1 from public.cl360_saas_interviews where workspace_id=p_workspace and application_id=p_application
   and id=p_target and version=p_target_version and status in ('scheduled','confirmed')) then raise exception 'agenda_version_conflict' using errcode='40001';end if;
  -- Explicit positive slot supplied by recruiter; check same-person and staff overlaps.
  v_avail:=cl360_saas_private.agenda_verify_slots(p_workspace,p_application,jsonb_build_array(jsonb_build_object('slotId',p_offer,
   'startsAt',p_starts_at,'endsAt',p_ends_at,'mode',p_mode,'location',v_location)),p_starts_at,p_ends_at,p_target);
  if jsonb_array_length(v_avail->'declaredSlots')<>1 then raise exception 'agenda_slot_unavailable' using errcode='22023';end if;
  insert into public.cl360_saas_agenda_offers(workspace_id,id,application_id,actor_user_id,starts_at,ends_at,mode,location,timezone,expires_at,target_interview_id,target_version)
  values(p_workspace,p_offer,p_application,v_actor,p_starts_at,p_ends_at,p_mode,v_location,p_timezone,p_expires_at,p_target,p_target_version) returning * into v_offer;
 else
  if p_starts_at is not null or p_ends_at is not null or p_mode is not null or p_location is not null or p_timezone is not null
   or p_expires_at is not null or p_target is not null or p_target_version is not null
   or (p_due_at is not null and p_action<>'reminder_create') then raise exception 'invalid_agenda_action' using errcode='22023';end if;
  select * into v_offer from public.cl360_saas_agenda_offers where workspace_id=p_workspace and application_id=p_application and id=p_offer and actor_user_id=v_actor for update;
  if not found then raise exception 'agenda_unavailable' using errcode='42501';end if;
  v_now:=clock_timestamp();
  if p_version is distinct from v_offer.version then raise exception 'agenda_version_conflict' using errcode='40001';end if;
  if p_action in ('accept_manual','book') and (v_offer.expires_at<=v_now or v_offer.starts_at<=v_now or v_app.stage in ('hired','closed'))
  then raise exception 'agenda_offer_expired' using errcode='22023';end if;
  if p_action='accept_manual' and v_offer.status='offered' then
   -- Explicit recruiter attestation, never represented as direct candidate authentication.
   update public.cl360_saas_agenda_offers set status='accepted',accepted_at=v_now,version=version+1
    where workspace_id=p_workspace and id=p_offer returning * into v_offer;
  elsif p_action='withdraw' and v_offer.status in ('offered','accepted') then
   update public.cl360_saas_agenda_offers set status='withdrawn',version=version+1 where workspace_id=p_workspace and id=p_offer returning * into v_offer;
  elsif p_action='book' and v_offer.status='accepted' then
   v_receipt:=cl360_saas_private.interview_command(p_workspace,p_application,v_offer.schedule_request,
    case when v_offer.target_interview_id is null then 'schedule' else 'reschedule' end,
    v_offer.target_interview_id,v_offer.target_version,v_offer.starts_at,v_offer.ends_at,v_offer.mode,v_offer.location);
   select * into strict v_interview from public.cl360_saas_interviews where workspace_id=p_workspace and application_id=p_application and id=(v_receipt->>'id')::uuid;
   if v_interview.status<>'scheduled' or v_interview.version<>(v_receipt->>'version')::integer then raise exception 'agenda_reconcile' using errcode='22023';end if;
   update public.cl360_saas_agenda_offers set status='scheduled',interview_id=v_interview.id,interview_version=v_interview.version,version=version+1
    where workspace_id=p_workspace and id=p_offer returning * into v_offer;
  elsif p_action='confirm' and v_offer.status='scheduled' then
   v_receipt:=cl360_saas_private.interview_command(p_workspace,p_application,v_offer.confirm_request,'confirm',
    v_offer.interview_id,v_offer.interview_version,null,null,null,null);
   select * into strict v_interview from public.cl360_saas_interviews where workspace_id=p_workspace and application_id=p_application and id=v_offer.interview_id;
   if v_interview.status<>'confirmed' or v_interview.version<>(v_receipt->>'version')::integer then raise exception 'agenda_reconcile' using errcode='22023';end if;
   update public.cl360_saas_agenda_offers set status='confirmed',interview_version=v_interview.version,version=version+1 where workspace_id=p_workspace and id=p_offer returning * into v_offer;
  elsif p_action in ('reminder_create','reminder_complete') and v_offer.status='confirmed' then
   select * into v_interview from public.cl360_saas_interviews where workspace_id=p_workspace and application_id=p_application and id=v_offer.interview_id and
    version=v_offer.interview_version and status='confirmed' for update;
   if not found then raise exception 'agenda_reconcile' using errcode='22023';end if;
   if p_action='reminder_create' then
    if v_app.stage in ('hired','closed') or p_due_at is null or not isfinite(p_due_at) or p_due_at<=v_now or p_due_at>=v_interview.starts_at then raise exception 'invalid_reminder_due' using errcode='22023';end if;
    insert into public.cl360_saas_agenda_reminders(workspace_id,application_id,interview_id,interview_version,due_at,actor_user_id)
    values(p_workspace,p_application,v_interview.id,v_interview.version,p_due_at,v_actor);
   else
    update public.cl360_saas_agenda_reminders set completed_at=v_now where workspace_id=p_workspace and application_id=p_application and interview_id=v_interview.id
    and interview_version=v_interview.version and actor_user_id=v_actor and completed_at is null;
    if not found then raise exception 'agenda_reminder_unavailable' using errcode='22023';end if;
   end if;
   update public.cl360_saas_agenda_offers set version=version+1 where workspace_id=p_workspace and id=p_offer returning * into v_offer;
  else raise exception 'agenda_transition_denied' using errcode='22023';end if;
 end if;
 insert into public.cl360_saas_agenda_events(workspace_id,actor_user_id,request_id,offer_id,action,payload)
 values(p_workspace,v_actor,p_request,p_offer,p_action,v_payload);
 return jsonb_build_object('id',v_offer.id,'status',v_offer.status,'version',v_offer.version,'recorded',true);
end $$;
revoke all on function cl360_saas_private.agenda_offer_command(uuid,uuid,uuid,uuid,text,integer,timestamptz,timestamptz,text,text,text,timestamptz,uuid,integer,timestamptz) from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.agenda_offer_command(uuid,uuid,uuid,uuid,text,integer,timestamptz,timestamptz,text,text,text,timestamptz,uuid,integer,timestamptz) to authenticated;
create or replace function public.cl360_saas_agenda_offer_command(
 p_workspace uuid,p_application uuid,p_offer uuid,p_request uuid,p_action text,p_version integer,
 p_starts_at timestamptz default null,p_ends_at timestamptz default null,p_mode text default null,p_location text default null,
 p_timezone text default null,p_expires_at timestamptz default null,p_target uuid default null,p_target_version integer default null,p_due_at timestamptz default null
) returns jsonb language sql security invoker set search_path='' as $$
 select cl360_saas_private.agenda_offer_command(p_workspace,p_application,p_offer,p_request,p_action,p_version,p_starts_at,p_ends_at,p_mode,p_location,p_timezone,p_expires_at,p_target,p_target_version,p_due_at)
$$;
revoke all on function public.cl360_saas_agenda_offer_command(uuid,uuid,uuid,uuid,text,integer,timestamptz,timestamptz,text,text,text,timestamptz,uuid,integer,timestamptz) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_agenda_offer_command(uuid,uuid,uuid,uuid,text,integer,timestamptz,timestamptz,text,text,text,timestamptz,uuid,integer,timestamptz) to authenticated;

create or replace function cl360_saas_private.agenda_offer_snapshot(p_workspace uuid,p_application uuid)
returns jsonb language plpgsql stable security definer set search_path='' set timezone='UTC' as $$
declare v_actor uuid:=auth.uid(); v_rows jsonb; v_total bigint;
begin
 if v_actor is null or cl360_saas_private.caller_recruitment_role(p_workspace) is null or not exists
 (select 1 from public.cl360_saas_applications where workspace_id=p_workspace and id=p_application and assigned_user_id=v_actor)
 then raise exception 'agenda_unavailable' using errcode='42501';end if;
 with visible as (
 select o.id,o.version,o.status,o.starts_at,o.ends_at,o.mode,o.location,o.timezone,o.expires_at,o.created_at,o.accepted_at,
 o.target_interview_id,o.interview_id,o.interview_version,i.version as canonical_version,i.status as canonical_status,
 case when i.version=o.interview_version and i.status='confirmed' then r.due_at end as reminder_due_at,
 case when i.version=o.interview_version and i.status='confirmed' then r.completed_at end as reminder_completed_at
 from public.cl360_saas_agenda_offers o
 left join public.cl360_saas_interviews i on (i.workspace_id,i.id,i.application_id)=(o.workspace_id,o.interview_id,o.application_id)
 left join public.cl360_saas_agenda_reminders r on (r.workspace_id,r.interview_id,r.interview_version)=(o.workspace_id,o.interview_id,o.interview_version)
 where o.workspace_id=p_workspace and o.application_id=p_application and o.actor_user_id=v_actor
 ), rows as (select * from visible order by created_at desc,id limit 100)
 select (select count(*) from visible),(select coalesce(jsonb_agg(to_jsonb(rows) order by created_at desc,id),'[]'::jsonb) from rows) into v_total,v_rows;
 return jsonb_build_object('workspace_id',p_workspace,'application_id',p_application,'total',v_total,'offers',v_rows);
end $$;
revoke all on function cl360_saas_private.agenda_offer_snapshot(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.agenda_offer_snapshot(uuid,uuid) to authenticated;
create or replace function public.cl360_saas_agenda_offer_snapshot(p_workspace uuid,p_application uuid)
returns jsonb language sql stable security invoker set search_path='' as $$ select cl360_saas_private.agenda_offer_snapshot(p_workspace,p_application) $$;
revoke all on function public.cl360_saas_agenda_offer_snapshot(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_agenda_offer_snapshot(uuid,uuid) to authenticated;

create or replace function cl360_saas_private.agenda_reminder_snapshot(p_workspace uuid)
returns jsonb language plpgsql stable security definer set search_path='' set timezone='UTC' as $$
declare v_actor uuid:=auth.uid(); v_now timestamptz:=statement_timestamp(); v_rows jsonb; v_total bigint;
begin
 if v_actor is null or cl360_saas_private.caller_recruitment_role(p_workspace) is null
 then raise exception 'agenda_unavailable' using errcode='42501';end if;
 with visible as (
 select r.interview_id,r.application_id,r.due_at,i.starts_at,a.stage,p.full_name
 from public.cl360_saas_agenda_reminders r
 join public.cl360_saas_interviews i on (i.workspace_id,i.id,i.version,i.application_id)=(r.workspace_id,r.interview_id,r.interview_version,r.application_id)
 join public.cl360_saas_applications a on (a.workspace_id,a.id)=(r.workspace_id,r.application_id)
 join public.cl360_saas_people p on (p.workspace_id,p.id)=(a.workspace_id,a.person_id)
 where r.workspace_id=p_workspace and r.actor_user_id=v_actor and a.assigned_user_id=v_actor
 and a.stage not in ('hired','closed') and r.completed_at is null and i.status='confirmed' and i.starts_at>v_now
 ), rows as (select * from visible order by due_at,interview_id limit 100)
 select (select count(*) from visible),(select coalesce(jsonb_agg(to_jsonb(rows) order by due_at,interview_id),'[]'::jsonb) from rows) into v_total,v_rows;
 return jsonb_build_object('workspace_id',p_workspace,'total',v_total,'reminders',v_rows);
end $$;
revoke all on function cl360_saas_private.agenda_reminder_snapshot(uuid) from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.agenda_reminder_snapshot(uuid) to authenticated;
create or replace function public.cl360_saas_agenda_reminder_snapshot(p_workspace uuid)
returns jsonb language sql stable security invoker set search_path='' as $$ select cl360_saas_private.agenda_reminder_snapshot(p_workspace) $$;
revoke all on function public.cl360_saas_agenda_reminder_snapshot(uuid) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_agenda_reminder_snapshot(uuid) to authenticated;
commit;
