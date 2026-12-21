-- Qualtia → Eterni only. Do not enable before completing docs/CL360-QUALTIA-INTAKE.md.
-- No application/recruiter impersonation: public submissions enter a private queue.
create table if not exists cl360_saas_private.qual_intake_gate (
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default false,
 notice_version text not null check(notice_version='qual-intake-v2')
);
insert into cl360_saas_private.qual_intake_gate (enabled,notice_version) values(false,'qual-intake-v2') on conflict do nothing;

create table if not exists cl360_saas_private.qual_intake_queue (
 id uuid primary key,
 workspace_id uuid not null,
 vacancy_id uuid not null,
 recruiter_id uuid not null,
 name text,
 phone text,
 dedupe text check(dedupe ~ '^[0-9a-f]{64}$'),
 notice_version text not null check(notice_version='qual-intake-v2'),
 screening jsonb,
 received_at timestamptz not null default now(),
 application_id uuid,
 taken_at timestamptz,
 check((application_id is null and taken_at is null and name is not null and phone is not null)
    or (application_id is not null and taken_at is not null and name is null and phone is null)),
 unique(workspace_id,vacancy_id,dedupe),
 foreign key(workspace_id,application_id) references public.cl360_saas_applications(workspace_id,id) on delete cascade
);
create index if not exists qual_intake_owned_idx on cl360_saas_private.qual_intake_queue(workspace_id,vacancy_id,recruiter_id,received_at) where taken_at is null;
create table if not exists cl360_saas_private.qual_intake_limits (
 key text not null check(key='global' or key ~ '^[0-9a-f]{64}$'),
 window_start timestamptz not null,
 hits integer not null check(hits>0),
 primary key(key,window_start)
);
alter table cl360_saas_private.qual_intake_gate enable row level security;
alter table cl360_saas_private.qual_intake_queue enable row level security;
alter table cl360_saas_private.qual_intake_limits enable row level security;
revoke all on cl360_saas_private.qual_intake_gate,cl360_saas_private.qual_intake_queue,cl360_saas_private.qual_intake_limits from public,anon,authenticated,service_role;

create or replace function cl360_saas_private.qual_intake_route()
returns table(workspace_id uuid,vacancy_id uuid,recruiter_id uuid)
language sql stable security invoker set search_path=''
as $qual$
 with exact as materialized (
  select t.workspace_id,t.vacancy_id,t.user_id as recruiter_id
  from public.cl360_saas_trial_access t
  join auth.users u on u.id=t.user_id
  join public.cl360_saas_vacancies v on (v.workspace_id,v.id)=(t.workspace_id,t.vacancy_id)
  join public.cl360_saas_vacancy_recruiters r on (r.workspace_id,r.vacancy_id,r.user_id)=(t.workspace_id,v.id,t.user_id)
  join public.cl360_saas_workspaces s on s.workspace_id=t.workspace_id
  join public.cl360_saas_memberships m on (m.workspace_id,m.user_id)=(t.workspace_id,t.user_id)
  join public.workspace_members wm on (wm.workspace_id,wm.user_id)=(t.workspace_id,t.user_id)
  join public.workspaces w on w.id=t.workspace_id
  join public.organizations o on o.id=w.organization_id
  where lower(u.email)='somos.eterni.mx@gmail.com' and u.email_confirmed_at is not null
   and v.code='QUALTIA-PROD' and v.title='Qualtia · Operario de producción / Ayudante general'
   and v.location='San Nicolás de los Garza, Nuevo León' and v.status='active'
   and r.active and s.status='active' and m.status='active' and m.role='recruiter'
   and wm.status='inactive' and wm.role='viewer'
   and w.workspace_type='client' and w.status='inactive' and o.status='active'
   and t.activated_at<=now() and t.revoked_at is null and now()<t.expires_at
 )
 select x.* from exact x where (select count(*) from exact)=1
$qual$;

create or replace function public.cl360_qualtia_intake_ready() returns boolean
language sql stable security definer set search_path=''
as $qual$
 select exists(select 1 from cl360_saas_private.qual_intake_gate g where g.singleton and g.enabled)
 and exists(select 1 from cl360_saas_private.qual_intake_route())
$qual$;

create or replace function public.cl360_qualtia_intake_receive(
 p_request uuid,p_name text,p_phone text,p_consent boolean,p_version text,p_dedupe text,p_limit_key text,p_screening jsonb
) returns boolean
language plpgsql security definer set search_path=''
as $qual$
declare
 r record;
 window_utc timestamptz:=date_trunc('hour',statement_timestamp(),'UTC');
 current_hits integer;
begin
 if p_request is null or p_consent is distinct from true or p_version is distinct from 'qual-intake-v2'
 or char_length(btrim(coalesce(p_name,''))) not between 3 and 120
 or coalesce(p_phone,'') !~ '^[0-9]{10}$'
 or coalesce(p_dedupe,'') !~ '^[0-9a-f]{64}$'
 or coalesce(p_limit_key,'') !~ '^[0-9a-f]{64}
  raise exception 'invalid_intake' using errcode='22023';
 end if;
 -- Closing the gate locks against an in-flight receipt; lock never acquired by browsers.
 perform 1 from cl360_saas_private.qual_intake_gate g where g.singleton and g.enabled and g.notice_version=p_version for share;
 if not found then raise exception 'intake_closed' using errcode='42501'; end if;
 select * into r from cl360_saas_private.qual_intake_route();
 if not found then raise exception 'intake_closed' using errcode='42501'; end if;
 perform 1 from public.cl360_saas_trial_access t
 where (t.workspace_id,t.vacancy_id,t.user_id)=(r.workspace_id,r.vacancy_id,r.recruiter_id)
 and t.revoked_at is null and clock_timestamp()<t.expires_at for share;
 if not found then raise exception 'intake_closed' using errcode='42501'; end if;
 -- Per-request retries or the exact same name + contact receive an indistinguishable response.
 if exists(select 1 from cl360_saas_private.qual_intake_queue q where (q.workspace_id,q.vacancy_id,q.recruiter_id)=(r.workspace_id,r.vacancy_id,r.recruiter_id)
 and (q.id=p_request or q.dedupe=p_dedupe)) then return true; end if;
 insert into cl360_saas_private.qual_intake_limits(key,window_start,hits)
 values(p_limit_key,window_utc,1) on conflict (key,window_start) do update
 set hits=cl360_saas_private.qual_intake_limits.hits+1 where cl360_saas_private.qual_intake_limits.hits<6 returning hits into current_hits;
 if current_hits is null then raise exception 'intake_limit' using errcode='54000'; end if;
 insert into cl360_saas_private.qual_intake_limits(key,window_start,hits)
 values('global',window_utc,1) on conflict (key,window_start) do update
 set hits=cl360_saas_private.qual_intake_limits.hits+1 where cl360_saas_private.qual_intake_limits.hits<80 returning hits into current_hits;
 if current_hits is null then raise exception 'intake_limit' using errcode='54000'; end if;
 if (select count(*) from cl360_saas_private.qual_intake_queue q where q.workspace_id=r.workspace_id and q.vacancy_id=r.vacancy_id and q.taken_at is null)>=250
 then raise exception 'intake_limit' using errcode='54000'; end if;
 insert into cl360_saas_private.qual_intake_queue(id,workspace_id,vacancy_id,recruiter_id,name,phone,dedupe,notice_version,screening)
 values(p_request,r.workspace_id,r.vacancy_id,r.recruiter_id,btrim(p_name),p_phone,p_dedupe,p_version,
 jsonb_build_object('traslado',p_screening->>'traslado','experiencia',p_screening->>'experiencia','disponibilidad',p_screening->>'disponibilidad'))
 on conflict do nothing;
 return true;
end
$qual$;

create or replace function public.cl360_qualtia_intake_my(p_workspace uuid,p_vacancy uuid)
returns table(id uuid,name text,received_at timestamptz,screening jsonb,taken boolean)
language sql stable security definer set search_path=''
as $qual$
 select q.id,coalesce(q.name,p.full_name),q.received_at,q.screening,q.taken_at is not null
 from cl360_saas_private.qual_intake_queue q
 left join public.cl360_saas_applications a on (a.workspace_id,a.id,a.assigned_user_id)=(q.workspace_id,q.application_id,q.recruiter_id)
 left join public.cl360_saas_people p on (p.workspace_id,p.id)=(a.workspace_id,a.person_id)
 join cl360_saas_private.qual_intake_route() r on (q.workspace_id,q.vacancy_id,q.recruiter_id)=(r.workspace_id,r.vacancy_id,r.recruiter_id)
 where q.workspace_id=p_workspace and q.vacancy_id=p_vacancy and q.recruiter_id=auth.uid()
  and (q.taken_at is null or p.id is not null) and q.screening is not null and q.received_at>now()-interval '30 days'
 order by (q.taken_at is null) desc,q.received_at desc,q.id limit 40
$qual$;

create or replace function public.cl360_qualtia_intake_take(p_workspace uuid,p_vacancy uuid,p_request uuid)
returns boolean language plpgsql security definer set search_path=''
as $qual$
declare q cl360_saas_private.qual_intake_queue%rowtype; saved jsonb; created_id uuid;
begin
 if auth.uid() is null then raise exception 'intake_unavailable' using errcode='42501'; end if;
 select i.* into q from cl360_saas_private.qual_intake_queue i
 join cl360_saas_private.qual_intake_route() r on (i.workspace_id,i.vacancy_id,i.recruiter_id)=(r.workspace_id,r.vacancy_id,r.recruiter_id)
 where i.id=p_request and i.workspace_id=p_workspace and i.vacancy_id=p_vacancy and i.recruiter_id=auth.uid()
 and i.received_at>now()-interval '30 days' for update of i;
 if not found then raise exception 'intake_unavailable' using errcode='42501'; end if;
 if q.taken_at is not null then return true; end if;
 -- The real authenticated recruiter is preserved. Existing SQL locks membership and
 -- active exact assigned vacancy and owns application creation/audit; we never change JWT.
 saved:=public.cl360_saas_create_linked_application(q.workspace_id,q.id,q.name,q.phone,q.vacancy_id);
 created_id:=(saved->>'id')::uuid;
 if created_id is null then raise exception 'intake_unavailable' using errcode='42501'; end if;
 update cl360_saas_private.qual_intake_queue
 set application_id=created_id,taken_at=now(),name=null,phone=null
 where id=q.id;
 return true;
end
$qual$;

create or replace function cl360_saas_private.qual_intake_prune() returns void
language plpgsql security definer set search_path=''
as $qual$
begin
 delete from cl360_saas_private.qual_intake_limits where window_start<now()-interval '48 hours';
 delete from cl360_saas_private.qual_intake_queue where taken_at is null and received_at<=now()-interval '30 days';
 -- The accepted application's consent receipt stays linked during its lifetime.
 -- The short-lived duplicate hash is cleared; names and phones were cleared at take.
 update cl360_saas_private.qual_intake_queue set dedupe=null,screening=null
 where taken_at is not null and (dedupe is not null or screening is not null) and received_at<=now()-interval '30 days';
end
$qual$;

revoke all on function cl360_saas_private.qual_intake_route(),cl360_saas_private.qual_intake_prune() from public,anon,authenticated,service_role;
revoke all on function public.cl360_qualtia_intake_ready(),public.cl360_qualtia_intake_receive(uuid,text,text,boolean,text,text,text,jsonb),public.cl360_qualtia_intake_my(uuid,uuid),public.cl360_qualtia_intake_take(uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.cl360_qualtia_intake_ready() to anon,authenticated;
grant execute on function public.cl360_qualtia_intake_receive(uuid,text,text,boolean,text,text,text,jsonb) to service_role;
grant execute on function public.cl360_qualtia_intake_my(uuid,uuid),public.cl360_qualtia_intake_take(uuid,uuid,uuid) to authenticated;

 or jsonb_typeof(p_screening) is distinct from 'object'
 or octet_length(coalesce(p_screening::text,''))>180
 or coalesce(p_screening->>'traslado','') not in ('si','revisar')
 or coalesce(p_screening->>'experiencia','') not in ('si','no','comentar')
 or coalesce(p_screening->>'disponibilidad','') not in ('disponible','confirmar') then
  raise exception 'invalid_intake' using errcode='22023';
 end if;
 -- Closing the gate locks against an in-flight receipt; lock never acquired by browsers.
 perform 1 from cl360_saas_private.qual_intake_gate g where g.singleton and g.enabled and g.notice_version=p_version for share;
 if not found then raise exception 'intake_closed' using errcode='42501'; end if;
 select * into r from cl360_saas_private.qual_intake_route();
 if not found then raise exception 'intake_closed' using errcode='42501'; end if;
 perform 1 from public.cl360_saas_trial_access t
 where (t.workspace_id,t.vacancy_id,t.user_id)=(r.workspace_id,r.vacancy_id,r.recruiter_id)
 and t.revoked_at is null and clock_timestamp()<t.expires_at for share;
 if not found then raise exception 'intake_closed' using errcode='42501'; end if;
 -- Per-request retries or the exact same name + contact receive an indistinguishable response.
 if exists(select 1 from cl360_saas_private.qual_intake_queue q where (q.workspace_id,q.vacancy_id,q.recruiter_id)=(r.workspace_id,r.vacancy_id,r.recruiter_id)
 and (q.id=p_request or q.dedupe=p_dedupe)) then return true; end if;
 insert into cl360_saas_private.qual_intake_limits(key,window_start,hits)
 values(p_limit_key,window_utc,1) on conflict (key,window_start) do update
 set hits=cl360_saas_private.qual_intake_limits.hits+1 where cl360_saas_private.qual_intake_limits.hits<6 returning hits into current_hits;
 if current_hits is null then raise exception 'intake_limit' using errcode='54000'; end if;
 insert into cl360_saas_private.qual_intake_limits(key,window_start,hits)
 values('global',window_utc,1) on conflict (key,window_start) do update
 set hits=cl360_saas_private.qual_intake_limits.hits+1 where cl360_saas_private.qual_intake_limits.hits<80 returning hits into current_hits;
 if current_hits is null then raise exception 'intake_limit' using errcode='54000'; end if;
 if (select count(*) from cl360_saas_private.qual_intake_queue q where q.workspace_id=r.workspace_id and q.vacancy_id=r.vacancy_id and q.taken_at is null)>=250
 then raise exception 'intake_limit' using errcode='54000'; end if;
 insert into cl360_saas_private.qual_intake_queue(id,workspace_id,vacancy_id,recruiter_id,name,phone,dedupe,notice_version)
 values(p_request,r.workspace_id,r.vacancy_id,r.recruiter_id,btrim(p_name),p_phone,p_dedupe,p_version)
 on conflict do nothing;
 return true;
end
$qual$;

create or replace function public.cl360_qualtia_intake_my(p_workspace uuid,p_vacancy uuid)
returns table(id uuid,name text,received_at timestamptz)
language sql stable security definer set search_path=''
as $qual$
 select q.id,q.name,q.received_at
 from cl360_saas_private.qual_intake_queue q
 join cl360_saas_private.qual_intake_route() r on (q.workspace_id,q.vacancy_id,q.recruiter_id)=(r.workspace_id,r.vacancy_id,r.recruiter_id)
 where q.workspace_id=p_workspace and q.vacancy_id=p_vacancy and q.recruiter_id=auth.uid()
  and q.taken_at is null and q.received_at>now()-interval '30 days'
 order by q.received_at,q.id limit 40
$qual$;

create or replace function public.cl360_qualtia_intake_take(p_workspace uuid,p_vacancy uuid,p_request uuid)
returns boolean language plpgsql security definer set search_path=''
as $qual$
declare q cl360_saas_private.qual_intake_queue%rowtype; saved jsonb; created_id uuid;
begin
 if auth.uid() is null then raise exception 'intake_unavailable' using errcode='42501'; end if;
 select i.* into q from cl360_saas_private.qual_intake_queue i
 join cl360_saas_private.qual_intake_route() r on (i.workspace_id,i.vacancy_id,i.recruiter_id)=(r.workspace_id,r.vacancy_id,r.recruiter_id)
 where i.id=p_request and i.workspace_id=p_workspace and i.vacancy_id=p_vacancy and i.recruiter_id=auth.uid()
 and i.received_at>now()-interval '30 days' for update of i;
 if not found then raise exception 'intake_unavailable' using errcode='42501'; end if;
 if q.taken_at is not null then return true; end if;
 -- The real authenticated recruiter is preserved. Existing SQL locks membership and
 -- active exact assigned vacancy and owns application creation/audit; we never change JWT.
 saved:=public.cl360_saas_create_linked_application(q.workspace_id,q.id,q.name,q.phone,q.vacancy_id);
 created_id:=(saved->>'id')::uuid;
 if created_id is null then raise exception 'intake_unavailable' using errcode='42501'; end if;
 update cl360_saas_private.qual_intake_queue
 set application_id=created_id,taken_at=now(),name=null,phone=null
 where id=q.id;
 return true;
end
$qual$;

create or replace function cl360_saas_private.qual_intake_prune() returns void
language plpgsql security definer set search_path=''
as $qual$
begin
 delete from cl360_saas_private.qual_intake_limits where window_start<now()-interval '48 hours';
 delete from cl360_saas_private.qual_intake_queue where taken_at is null and received_at<=now()-interval '30 days';
 -- The accepted application's consent receipt stays linked during its lifetime.
 -- The short-lived duplicate hash is cleared; names and phones were cleared at take.
 update cl360_saas_private.qual_intake_queue set dedupe=null
 where taken_at is not null and dedupe is not null and received_at<=now()-interval '30 days';
end
$qual$;

revoke all on function cl360_saas_private.qual_intake_route(),cl360_saas_private.qual_intake_prune() from public,anon,authenticated,service_role;
revoke all on function public.cl360_qualtia_intake_ready(),public.cl360_qualtia_intake_receive(uuid,text,text,boolean,text,text,text,jsonb),public.cl360_qualtia_intake_my(uuid,uuid),public.cl360_qualtia_intake_take(uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.cl360_qualtia_intake_ready() to anon,authenticated;
grant execute on function public.cl360_qualtia_intake_receive(uuid,text,text,boolean,text,text,text,jsonb) to service_role;
grant execute on function public.cl360_qualtia_intake_my(uuid,uuid),public.cl360_qualtia_intake_take(uuid,uuid,uuid) to authenticated;
