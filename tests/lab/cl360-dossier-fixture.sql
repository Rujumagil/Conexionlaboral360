-- Disposable synthetic PGlite integration fixture; no production credentials or records.
CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE SCHEMA auth; CREATE SCHEMA cl360_saas_private; CREATE SCHEMA cl360_messages_private;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
GRANT USAGE ON SCHEMA auth,cl360_saas_private TO authenticated;
CREATE TABLE public.organizations(id uuid PRIMARY KEY,status text);
CREATE TABLE public.workspaces(id uuid PRIMARY KEY,organization_id uuid,status text,workspace_type text);
CREATE TABLE public.workspace_members(workspace_id uuid,user_id uuid,role text,status text,PRIMARY KEY(workspace_id,user_id));
CREATE TABLE public.cl360_saas_workspaces(workspace_id uuid PRIMARY KEY,status text);
CREATE TABLE public.cl360_saas_memberships(workspace_id uuid,user_id uuid,role text,status text,PRIMARY KEY(workspace_id,user_id));
CREATE TABLE public.cl360_saas_supervisor_activation(workspace_id uuid,user_id uuid,enabled boolean);
CREATE TABLE public.cl360_saas_trial_access(workspace_id uuid,user_id uuid,expires_at timestamptz,revoked_at timestamptz,internal_granted_at timestamptz);
CREATE FUNCTION cl360_saas_private.eterni_internal_grant(uuid,uuid,timestamptz,timestamptz) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
CREATE TABLE public.cl360_candidates(id uuid PRIMARY KEY,workspace_id uuid,assigned_user_id uuid,full_name text,phone text,job_slug text,consent_at timestamptz,created_at timestamptz,screening_data jsonb);
CREATE FUNCTION cl360_messages_private.gc_thay_recipient() RETURNS uuid LANGUAGE sql AS $$ SELECT '20000000-0000-4000-8000-000000000003'::uuid $$;
create table if not exists public.cl360_saas_people (
 workspace_id uuid not null references public.cl360_saas_workspaces(workspace_id) on delete restrict,
 id uuid not null default gen_random_uuid(),
 full_name text not null check(char_length(btrim(full_name)) between 2 and 120),
 phone text check(phone is null or phone ~ '^[+]?[0-9]{7,15}$'),
 created_by uuid not null, created_at timestamptz not null default now(),
 primary key(workspace_id,id)
);
create table if not exists public.cl360_saas_applications (
 workspace_id uuid not null,
 id uuid not null default gen_random_uuid(),
 person_id uuid not null,
 assigned_user_id uuid,
 created_by uuid not null,
 request_id uuid not null,
 vacancy_label text not null check(char_length(btrim(vacancy_label)) between 2 and 120),
 stage text not null default 'new' check(stage in ('new','contacted','interview','evaluation','hired','closed')),
 version integer not null default 1 check(version>0),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), hired_at timestamptz,
 primary key(workspace_id,id),
 unique(workspace_id,created_by,request_id),
 foreign key(workspace_id,person_id) references public.cl360_saas_people(workspace_id,id) on delete restrict,
 foreign key(workspace_id,assigned_user_id) references public.workspace_members(workspace_id,user_id) on delete set null (assigned_user_id),
 check ((stage='hired')=(hired_at is not null))
);
create index if not exists cl360_saas_applications_assigned_idx on public.cl360_saas_applications(workspace_id,assigned_user_id,updated_at desc);
create table if not exists public.cl360_saas_application_events (
 workspace_id uuid not null, id uuid not null default gen_random_uuid(), application_id uuid not null,
 actor_user_id uuid not null, before_stage text, after_stage text not null, version integer not null,
 occurred_at timestamptz not null default now(),
 primary key(workspace_id,id),
 unique(workspace_id,application_id,version),
 foreign key(workspace_id,application_id) references public.cl360_saas_applications(workspace_id,id) on delete restrict
);
alter table public.cl360_saas_people enable row level security;
alter table public.cl360_saas_applications enable row level security;
alter table public.cl360_saas_application_events enable row level security;
revoke all on public.cl360_saas_people,public.cl360_saas_applications,public.cl360_saas_application_events from public,anon,authenticated,service_role;
grant select on public.cl360_saas_people,public.cl360_saas_applications,public.cl360_saas_application_events to service_role;
create table if not exists public.cl360_saas_vacancies (
 workspace_id uuid not null references public.cl360_saas_workspaces(workspace_id) on delete restrict,
 id uuid not null default gen_random_uuid(), code text not null check(code ~ '^[A-Z0-9_-]{2,32}$'),
 title text not null check(char_length(btrim(title)) between 2 and 120),
 location text not null check(char_length(btrim(location)) between 2 and 120),
 target integer not null check(target between 1 and 10000),
 status text not null default 'active' check(status in ('active','closed')),
 created_by uuid not null, created_at timestamptz not null default now(),
 primary key(workspace_id,id),unique(workspace_id,code)
);
create table if not exists public.cl360_saas_vacancy_recruiters (
 workspace_id uuid not null, vacancy_id uuid not null, user_id uuid not null,
 active boolean not null default true, assigned_by uuid not null, updated_at timestamptz not null default now(),
 primary key(workspace_id,vacancy_id,user_id),
 foreign key(workspace_id,vacancy_id) references public.cl360_saas_vacancies(workspace_id,id) on delete restrict,
 foreign key(workspace_id,user_id) references public.workspace_members(workspace_id,user_id) on delete cascade
);
alter table public.cl360_saas_applications add column if not exists vacancy_id uuid;
do $$ begin
 if not exists(select 1 from pg_constraint where conrelid='public.cl360_saas_applications'::regclass and conname='cl360_app_vacancy_fk') then
 alter table public.cl360_saas_applications add constraint cl360_app_vacancy_fk foreign key(workspace_id,vacancy_id) references public.cl360_saas_vacancies(workspace_id,id) on delete restrict;
 end if;
end $$;
create index if not exists cl360_app_vacancy_idx on public.cl360_saas_applications(workspace_id,vacancy_id,stage);
create table if not exists public.cl360_saas_vacancy_audit (
 workspace_id uuid not null, id uuid not null default gen_random_uuid(), vacancy_id uuid not null,
 actor_user_id uuid not null, action text not null check(action in ('created','status','assignment','reassignment')),
 details jsonb not null, occurred_at timestamptz not null default clock_timestamp(),
 primary key(workspace_id,id),foreign key(workspace_id,vacancy_id) references public.cl360_saas_vacancies(workspace_id,id) on delete restrict
);
alter table public.cl360_saas_vacancies enable row level security;
alter table public.cl360_saas_vacancy_recruiters enable row level security;
alter table public.cl360_saas_vacancy_audit enable row level security;
revoke all on public.cl360_saas_vacancies,public.cl360_saas_vacancy_recruiters,public.cl360_saas_vacancy_audit from public,anon,authenticated,service_role;
grant select on public.cl360_saas_vacancies,public.cl360_saas_vacancy_recruiters,public.cl360_saas_vacancy_audit to service_role;


CREATE OR REPLACE FUNCTION cl360_saas_private.caller_product_role(p_workspace uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select a.role from public.cl360_saas_memberships a
 join public.cl360_saas_workspaces s on s.workspace_id=a.workspace_id
 join public.workspace_members m on m.workspace_id=a.workspace_id and m.user_id=a.user_id
 join public.workspaces w on w.id=a.workspace_id
 join public.organizations o on o.id=w.organization_id
 left join public.cl360_saas_trial_access t on t.workspace_id=a.workspace_id
 where a.workspace_id=p_workspace and a.user_id=(select auth.uid())
 and a.status='active' and s.status='active' and o.status='active'
 and ((t.workspace_id is null and m.status='active' and w.status='active')
  or (t.user_id=a.user_id and a.role='recruiter' and m.role='viewer' and m.status='inactive'
   and w.status='inactive' and w.workspace_type='client' and t.revoked_at is null and (statement_timestamp()<t.expires_at or cl360_saas_private.eterni_internal_grant(t.workspace_id,t.user_id,t.internal_granted_at,statement_timestamp()))))
$function$
;
CREATE OR REPLACE FUNCTION cl360_saas_private.caller_recruitment_role(p_workspace uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select case when r.role='recruiter' then 'recruiter'
 when r.role='supervisor' and exists(
   select 1 from public.cl360_saas_supervisor_activation e
   where e.workspace_id=p_workspace and e.user_id=auth.uid() and e.enabled
 ) then 'supervisor' else null end
 from (select cl360_saas_private.caller_product_role(p_workspace) as role) r
 join public.workspaces w on w.id=p_workspace
 join public.organizations o on o.id=w.organization_id and o.status='active'
$function$
;
CREATE OR REPLACE FUNCTION cl360_saas_private.create_application(p_workspace uuid, p_request uuid, p_name text, p_phone text, p_vacancy text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_actor uuid:=auth.uid(); v_person uuid; v_app uuid; v_name text:=btrim(p_name);
 v_phone text:=nullif(regexp_replace(btrim(coalesce(p_phone,'')),'[ ()-]','','g'),''); v_vacancy text:=btrim(p_vacancy); v_old record;
begin
 perform cl360_saas_private.lock_recruiter(p_workspace);
 if p_request is null or v_name is null or char_length(v_name) not between 2 and 120
 or v_vacancy is null or char_length(v_vacancy) not between 2 and 120
 or (v_phone is not null and v_phone !~ '^[+]?[0-9]{7,15}$')
 then raise exception 'invalid_application' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_workspace::text||v_actor::text||p_request::text,0));
 select a.id,a.assigned_user_id,a.vacancy_label,p.full_name,p.phone into v_old
 from public.cl360_saas_applications a join public.cl360_saas_people p on (p.workspace_id,p.id)=(a.workspace_id,a.person_id)
 where a.workspace_id=p_workspace and a.created_by=v_actor and a.request_id=p_request;
 if found then
  if v_old.assigned_user_id is distinct from v_actor or (v_old.vacancy_label,v_old.full_name,v_old.phone) is distinct from (v_vacancy,v_name,v_phone)
  then raise exception 'application_request_unavailable' using errcode='22023'; end if;
  return jsonb_build_object('id',v_old.id,'created',false);
 end if;
 -- New explicit person record. Phone similarity is NOT proof of identity.
 insert into public.cl360_saas_people(workspace_id,full_name,phone,created_by)
 values(p_workspace,v_name,v_phone,v_actor) returning id into v_person;
 insert into public.cl360_saas_applications(workspace_id,person_id,assigned_user_id,created_by,request_id,vacancy_label)
 values(p_workspace,v_person,v_actor,v_actor,p_request,v_vacancy) returning id into v_app;
 insert into public.cl360_saas_application_events(workspace_id,application_id,actor_user_id,after_stage,version)
 values(p_workspace,v_app,v_actor,'new',1);
 return jsonb_build_object('id',v_app,'created',true);
end $function$
;
CREATE OR REPLACE FUNCTION cl360_saas_private.create_linked_application(p_workspace uuid, p_request uuid, p_name text, p_phone text, p_vacancy_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_title text; v_result jsonb; v_id uuid; v_prior uuid;
begin
 perform cl360_saas_private.lock_recruiter(p_workspace);
 select v.title into v_title from public.cl360_saas_vacancies v join public.cl360_saas_vacancy_recruiters r on (v.workspace_id,v.id)=(r.workspace_id,r.vacancy_id)
 where v.workspace_id=p_workspace and v.id=p_vacancy_id and v.status='active' and r.active and r.user_id=auth.uid() for share of v,r;
 if not found then raise exception 'vacancy_unavailable' using errcode='42501'; end if;
 v_result:=cl360_saas_private.create_application(p_workspace,p_request,p_name,p_phone,v_title);
 v_id:=(v_result->>'id')::uuid;
 select vacancy_id into v_prior from public.cl360_saas_applications where workspace_id=p_workspace and id=v_id for update;
 if (v_result->>'created')::boolean then
 update public.cl360_saas_applications set vacancy_id=p_vacancy_id where workspace_id=p_workspace and id=v_id;
 elsif v_prior is distinct from p_vacancy_id then raise exception 'application_request_unavailable' using errcode='22023';
 end if;
 return v_result;
end $function$
;
CREATE OR REPLACE FUNCTION cl360_saas_private.lock_recruiter(p_workspace uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 -- Trial operations are scoped to the owner and one CL360 space. Shared membership stays inactive.
 if exists(select 1 from public.cl360_saas_trial_access t where t.workspace_id=p_workspace) then
  perform 1 from public.cl360_saas_trial_access t
  join public.cl360_saas_workspaces s on s.workspace_id=t.workspace_id
  join public.workspaces w on w.id=t.workspace_id
  join public.organizations o on o.id=w.organization_id
  join public.cl360_saas_memberships m on m.workspace_id=t.workspace_id and m.user_id=t.user_id
  join public.workspace_members wm on wm.workspace_id=t.workspace_id and wm.user_id=t.user_id
  where t.workspace_id=p_workspace and t.user_id=auth.uid() and m.role='recruiter'
  and m.status='active' and wm.status='inactive' and wm.role='viewer' and s.status='active'
  and w.workspace_type='client' and w.status='inactive' and o.status='active'
  for share of t,s,w,o,m,wm;
  if not found or not exists(select 1 from public.cl360_saas_trial_access t
    where t.workspace_id=p_workspace and t.revoked_at is null and (clock_timestamp()<t.expires_at or cl360_saas_private.eterni_internal_grant(t.workspace_id,t.user_id,t.internal_granted_at,clock_timestamp())))
  then raise exception 'recruitment_access_denied' using errcode='42501'; end if;
  return;
 end if;
 perform 1 from public.cl360_saas_workspaces s join public.workspaces w on w.id=s.workspace_id
 join public.organizations o on o.id=w.organization_id
 where s.workspace_id=p_workspace and s.status='active' and w.status='active' and o.status='active'
 for share of s,w,o;
 if not found then raise exception 'recruitment_access_denied' using errcode='42501'; end if;
 perform 1 from public.cl360_saas_memberships m join public.workspace_members wm using(workspace_id,user_id)
 where m.workspace_id=p_workspace and m.user_id=auth.uid() and m.status='active'
 and wm.status='active' and (m.role='recruiter' or (m.role='supervisor' and exists(select 1 from public.cl360_saas_supervisor_activation e where e.workspace_id=m.workspace_id and e.user_id=m.user_id and e.enabled))) for share of m,wm;
 if not found then raise exception 'recruitment_access_denied' using errcode='42501'; end if;
 if exists(select 1 from public.cl360_saas_memberships m where m.workspace_id=p_workspace and m.user_id=auth.uid() and m.role='supervisor') then
  perform 1 from public.cl360_saas_supervisor_activation e where e.workspace_id=p_workspace and e.user_id=auth.uid() and e.enabled for share;
  if not found then raise exception 'recruitment_access_denied' using errcode='42501'; end if;
 end if;
end $function$
;

create or replace function public.cl360_saas_create_linked_application(p_workspace uuid,p_request uuid,p_name text,p_phone text,p_vacancy_id uuid) returns jsonb language sql security invoker set search_path='' as $$ select cl360_saas_private.create_linked_application(p_workspace,p_request,p_name,p_phone,p_vacancy_id) $$;
REVOKE ALL ON FUNCTION public.cl360_saas_create_linked_application(uuid,uuid,text,text,uuid) FROM PUBLIC,anon,service_role; GRANT EXECUTE ON FUNCTION public.cl360_saas_create_linked_application(uuid,uuid,text,text,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION cl360_saas_private.create_linked_application(uuid,uuid,text,text,uuid) TO authenticated;
CREATE TABLE cl360_saas_private.qual_intake_queue(id uuid PRIMARY KEY,workspace_id uuid NOT NULL,vacancy_id uuid NOT NULL,recruiter_id uuid NOT NULL,name text,phone text,notice_version text NOT NULL,received_at timestamptz NOT NULL DEFAULT now(),application_id uuid,taken_at timestamptz,screening jsonb,FOREIGN KEY(workspace_id,application_id) REFERENCES public.cl360_saas_applications(workspace_id,id) ON DELETE CASCADE, CHECK((application_id IS NULL AND taken_at IS NULL AND name IS NOT NULL AND phone IS NOT NULL) OR (application_id IS NOT NULL AND taken_at IS NOT NULL AND name IS NULL AND phone IS NULL)));
CREATE TABLE cl360_saas_private.lvp_intake_queue(id uuid PRIMARY KEY,workspace_id uuid NOT NULL,vacancy_id uuid NOT NULL,recruiter_id uuid NOT NULL,name text,phone text,notice_version text NOT NULL,received_at timestamptz NOT NULL DEFAULT now(),application_id uuid,taken_at timestamptz,screening jsonb,FOREIGN KEY(workspace_id,application_id) REFERENCES public.cl360_saas_applications(workspace_id,id) ON DELETE CASCADE, CHECK((application_id IS NULL AND taken_at IS NULL AND name IS NOT NULL AND phone IS NOT NULL) OR (application_id IS NOT NULL AND taken_at IS NOT NULL AND name IS NULL AND phone IS NULL)));
CREATE TABLE cl360_saas_private.eterni_web_queue(id uuid PRIMARY KEY,workspace_id uuid NOT NULL,vacancy_id uuid NOT NULL,recruiter_id uuid NOT NULL,name text,phone text,notice_version text NOT NULL,received_at timestamptz NOT NULL DEFAULT now(),application_id uuid,taken_at timestamptz,screening jsonb,FOREIGN KEY(workspace_id,application_id) REFERENCES public.cl360_saas_applications(workspace_id,id) ON DELETE CASCADE, CHECK((application_id IS NULL AND taken_at IS NULL AND name IS NOT NULL AND phone IS NOT NULL) OR (application_id IS NOT NULL AND taken_at IS NOT NULL AND name IS NULL AND phone IS NULL)));
-- Fixture only: route mapping constrained by test vacancy/recruiter. Full gate/notice/retention route rehearsal follows in staging.
CREATE FUNCTION cl360_saas_private.qual_intake_route() RETURNS TABLE(workspace_id uuid,vacancy_id uuid,recruiter_id uuid) LANGUAGE sql AS $$ SELECT v.workspace_id,v.id,r.user_id FROM public.cl360_saas_vacancies v JOIN public.cl360_saas_vacancy_recruiters r ON (r.workspace_id,r.vacancy_id)=(v.workspace_id,v.id) WHERE v.code='QUALTIA-PROD' AND v.status='active' AND r.active $$;
CREATE FUNCTION cl360_saas_private.lvp_intake_route() RETURNS TABLE(workspace_id uuid,vacancy_id uuid,recruiter_id uuid) LANGUAGE sql AS $$ SELECT v.workspace_id,v.id,r.user_id FROM public.cl360_saas_vacancies v JOIN public.cl360_saas_vacancy_recruiters r ON (r.workspace_id,r.vacancy_id)=(v.workspace_id,v.id) WHERE v.code='LIVERPOOL-AYUDANTE-CHOFER' AND v.status='active' AND r.active $$;
CREATE FUNCTION cl360_saas_private.eterni_web_route(ref text) RETURNS TABLE(workspace_id uuid,vacancy_id uuid,recruiter_id uuid) LANGUAGE sql AS $$ SELECT v.workspace_id,v.id,r.user_id FROM public.cl360_saas_vacancies v JOIN public.cl360_saas_vacancy_recruiters r ON (r.workspace_id,r.vacancy_id)=(v.workspace_id,v.id) WHERE v.code='SPCE-VAC-'||substring(ref from 4) AND v.status='active' AND r.active $$;
CREATE TABLE public.retention_test_events(source text,receipt uuid,app uuid);
CREATE FUNCTION cl360_saas_private.qual_retention_mark(uuid,uuid) RETURNS void LANGUAGE sql AS $$ INSERT INTO public.retention_test_events VALUES('qual',$1,$2) $$;
CREATE FUNCTION cl360_saas_private.lvp_retention_mark(uuid,uuid) RETURNS void LANGUAGE sql AS $$ INSERT INTO public.retention_test_events VALUES('lvp',$1,$2) $$;
CREATE TABLE public.cl360_saas_messenger_thread_access(workspace_id uuid,conversation_id uuid,enabled boolean,PRIMARY KEY(workspace_id,conversation_id));
CREATE TABLE public.conversations(workspace_id uuid,id uuid,contact_id uuid,status text,channel text,assigned_user_id uuid,PRIMARY KEY(workspace_id,id));
CREATE TABLE public.contacts(workspace_id uuid,id uuid,PRIMARY KEY(workspace_id,id));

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
 if created_id is null or (saved->>'created')::boolean is distinct from true then raise exception 'intake_unavailable' using errcode='42501'; end if;
 update cl360_saas_private.qual_intake_queue
 set application_id=created_id,taken_at=now(),name=null,phone=null
 where id=q.id;
 perform cl360_saas_private.qual_retention_mark(q.id,created_id);
 return true;
end
$qual$;
create or replace function public.cl360_liverpool_intake_take(p_workspace uuid,p_vacancy uuid,p_request uuid)
returns boolean language plpgsql security definer set search_path=''
as $qual$
declare q cl360_saas_private.lvp_intake_queue%rowtype; saved jsonb; created_id uuid;
begin
 if auth.uid() is null then raise exception 'intake_unavailable' using errcode='42501'; end if;
 select i.* into q from cl360_saas_private.lvp_intake_queue i
 join cl360_saas_private.lvp_intake_route() r on (i.workspace_id,i.vacancy_id,i.recruiter_id)=(r.workspace_id,r.vacancy_id,r.recruiter_id)
 where i.id=p_request and i.workspace_id=p_workspace and i.vacancy_id=p_vacancy and i.recruiter_id=auth.uid()
 and i.received_at>now()-interval '30 days' for update of i;
 if not found then raise exception 'intake_unavailable' using errcode='42501'; end if;
 if q.taken_at is not null then return true; end if;
 -- The real authenticated recruiter is preserved. Existing SQL locks membership and
 -- active exact assigned vacancy and owns application creation/audit; we never change JWT.
 saved:=public.cl360_saas_create_linked_application(q.workspace_id,q.id,q.name,q.phone,q.vacancy_id);
 created_id:=(saved->>'id')::uuid;
 if created_id is null or (saved->>'created')::boolean is distinct from true then raise exception 'intake_unavailable' using errcode='42501'; end if;
 update cl360_saas_private.lvp_intake_queue
 set application_id=created_id,taken_at=now(),name=null,phone=null
 where id=q.id;
 perform cl360_saas_private.lvp_retention_mark(q.id,created_id);
 return true;
end
$qual$;
create function public.cl360_eterni_web_take(p_workspace uuid,p_vacancy uuid,p_request uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare q cl360_saas_private.eterni_web_queue%rowtype; saved jsonb; new_id uuid; ref text;
begin
 if auth.uid() is null then raise exception 'intake_unavailable' using errcode='42501';end if;
 select i.* into q from cl360_saas_private.eterni_web_queue i where i.id=p_request and i.workspace_id=p_workspace and i.vacancy_id=p_vacancy and i.recruiter_id=auth.uid()
 and i.received_at>now()-interval '30 days' for update;
 if not found then raise exception 'intake_unavailable' using errcode='42501';end if;
 select 'ET-'||substring(v.code from 10) into ref from public.cl360_saas_vacancies v where (v.workspace_id,v.id)=(q.workspace_id,q.vacancy_id) and v.code ~ '^SPCE-VAC-[0-9]{3}$';
 if not exists(select 1 from cl360_saas_private.eterni_web_route(ref) r where (r.workspace_id,r.vacancy_id,r.recruiter_id)=(q.workspace_id,q.vacancy_id,q.recruiter_id)) then raise exception 'intake_unavailable' using errcode='42501';end if;
 if q.taken_at is not null then return true;end if;
 saved:=public.cl360_saas_create_linked_application(q.workspace_id,q.id,q.name,q.phone,q.vacancy_id);
 new_id:=(saved->>'id')::uuid;
 if new_id is null or (saved->>'created')::boolean is distinct from true then raise exception 'intake_unavailable' using errcode='42501';end if;
 update cl360_saas_private.eterni_web_queue set application_id=new_id,taken_at=clock_timestamp(),name=null,phone=null where id=q.id;
 return true;
end $$;
REVOKE ALL ON FUNCTION public.cl360_qualtia_intake_take(uuid,uuid,uuid),public.cl360_liverpool_intake_take(uuid,uuid,uuid),public.cl360_eterni_web_take(uuid,uuid,uuid) FROM PUBLIC,anon,service_role; GRANT EXECUTE ON FUNCTION public.cl360_qualtia_intake_take(uuid,uuid,uuid),public.cl360_liverpool_intake_take(uuid,uuid,uuid),public.cl360_eterni_web_take(uuid,uuid,uuid) TO authenticated;
-- CL360 Phase 1B: explicitly link an enrolled Messenger thread to an existing
-- SaaS application. Requires 1A and SaaS 2A. No live provider actions.
begin;
create table if not exists public.cl360_saas_messenger_application_links (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null,
 conversation_id uuid not null,
 contact_id uuid not null,
 application_id uuid not null,
 confirmed_by uuid not null,
 confirmed_at timestamptz not null default clock_timestamp(),
 revoked_by uuid,
 revoked_at timestamptz,
 foreign key(workspace_id,conversation_id) references public.cl360_saas_messenger_thread_access(workspace_id,conversation_id) on delete cascade,
 foreign key(workspace_id,application_id) references public.cl360_saas_applications(workspace_id,id) on delete cascade,
 check ((revoked_by is null)=(revoked_at is null))
);
create unique index if not exists cl360_saas_messenger_one_active_link
 on public.cl360_saas_messenger_application_links(workspace_id,conversation_id) where revoked_at is null;
create index if not exists cl360_saas_messenger_link_application
 on public.cl360_saas_messenger_application_links(workspace_id,application_id);
alter table public.cl360_saas_messenger_application_links enable row level security;
revoke all on public.cl360_saas_messenger_application_links from public,anon,authenticated,service_role;

-- The current actor, contact and BOTH assignments must still match.
create or replace function cl360_saas_private.messenger_application_link(p_workspace uuid,p_conversation uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid(); v_id uuid;
begin
 if actor is null or cl360_saas_private.caller_recruitment_role(p_workspace) is distinct from 'recruiter' then
  raise exception 'saas_inbox_unavailable' using errcode='42501';
 end if;
 if not exists (
 select 1 from public.conversations c join public.cl360_saas_messenger_thread_access e
 on e.workspace_id=c.workspace_id and e.conversation_id=c.id and e.enabled
 where c.workspace_id=p_workspace and c.id=p_conversation and c.assigned_user_id=actor and c.channel='messenger'
 ) then raise exception 'saas_inbox_unavailable' using errcode='42501';end if;
 select l.application_id into v_id from public.cl360_saas_messenger_application_links l
 join public.conversations c on c.workspace_id=l.workspace_id and c.id=l.conversation_id and c.contact_id=l.contact_id
 join public.contacts k on k.workspace_id=c.workspace_id and k.id=c.contact_id
 join public.cl360_saas_messenger_thread_access e on e.workspace_id=c.workspace_id and e.conversation_id=c.id and e.enabled
 join public.cl360_saas_applications a on a.workspace_id=l.workspace_id and a.id=l.application_id
 where l.workspace_id=p_workspace and l.conversation_id=p_conversation and l.revoked_at is null
 and c.channel='messenger' and c.assigned_user_id=actor and a.assigned_user_id=actor;
 return jsonb_build_object('application_id',v_id);
end $$;

-- Serializes enrollment/assignment/target and active-link writes. A true
-- confirmation records the recruiter attestation; it is not proof of consent.
create or replace function cl360_saas_private.messenger_application_link_command(p_workspace uuid,p_conversation uuid,p_application uuid,p_action text,p_confirm boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); v_contact uuid; v_link public.cl360_saas_messenger_application_links%rowtype; v_status text;
begin
 perform cl360_saas_private.lock_recruiter(p_workspace);
 if actor is null or cl360_saas_private.caller_recruitment_role(p_workspace) is distinct from 'recruiter' then
  raise exception 'saas_inbox_unavailable' using errcode='42501';
 end if;
 if p_confirm is distinct from true or p_action is null or p_action not in ('link','unlink')
 or p_conversation is null or p_application is null then
  raise exception 'explicit_link_confirmation_required' using errcode='22023';
 end if;
 select c.contact_id,c.status::text into v_contact,v_status
 from public.conversations c
 join public.cl360_saas_messenger_thread_access e on e.workspace_id=c.workspace_id and e.conversation_id=c.id and e.enabled
 join public.contacts k on k.workspace_id=c.workspace_id and k.id=c.contact_id
 where c.workspace_id=p_workspace and c.id=p_conversation and c.channel='messenger' and c.assigned_user_id=actor
 for update of c for share of e,k;
 if not found then raise exception 'saas_inbox_unavailable' using errcode='42501';end if;
 perform 1 from public.cl360_saas_applications a where a.workspace_id=p_workspace and a.id=p_application
 and a.assigned_user_id=actor for share;
 if not found then raise exception 'application_unavailable' using errcode='42501';end if;
 select * into v_link from public.cl360_saas_messenger_application_links
 where workspace_id=p_workspace and conversation_id=p_conversation and revoked_at is null for update;
 if found then
  if v_link.application_id is distinct from p_application or v_link.contact_id is distinct from v_contact then
   raise exception 'link_conflict_review_required' using errcode='23505';
  end if;
  if p_action='link' then return jsonb_build_object('application_id',p_application,'changed',false);end if;
  update public.cl360_saas_messenger_application_links set revoked_by=actor,revoked_at=clock_timestamp() where id=v_link.id;
  return jsonb_build_object('application_id',null,'changed',true);
 end if;
 if p_action='unlink' then return jsonb_build_object('application_id',null,'changed',false);end if;
 if v_status is null or v_status not in ('open','pending') then raise exception 'conversation_not_active' using errcode='22023';end if;
 insert into public.cl360_saas_messenger_application_links(workspace_id,conversation_id,contact_id,application_id,confirmed_by)
 values(p_workspace,p_conversation,v_contact,p_application,actor);
 return jsonb_build_object('application_id',p_application,'changed',true);
end $$;

revoke all on function cl360_saas_private.messenger_application_link(uuid,uuid),cl360_saas_private.messenger_application_link_command(uuid,uuid,uuid,text,boolean) from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.messenger_application_link(uuid,uuid),cl360_saas_private.messenger_application_link_command(uuid,uuid,uuid,text,boolean) to authenticated;
create or replace function public.cl360_saas_messenger_application_link(p_workspace uuid,p_conversation uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select cl360_saas_private.messenger_application_link(p_workspace,p_conversation)
$$;
create or replace function public.cl360_saas_messenger_application_link_command(p_workspace uuid,p_conversation uuid,p_application uuid,p_action text,p_confirm boolean)
returns jsonb language sql security invoker set search_path='' as $$
 select cl360_saas_private.messenger_application_link_command(p_workspace,p_conversation,p_application,p_action,p_confirm)
$$;
revoke all on function public.cl360_saas_messenger_application_link(uuid,uuid),public.cl360_saas_messenger_application_link_command(uuid,uuid,uuid,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_messenger_application_link(uuid,uuid),public.cl360_saas_messenger_application_link_command(uuid,uuid,uuid,text,boolean) to authenticated;
commit;

