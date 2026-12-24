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
create or replace function cl360_saas_private.lock_recruiter(p_workspace uuid)
returns void language plpgsql security definer set search_path=''
as $$
begin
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
end $$;
