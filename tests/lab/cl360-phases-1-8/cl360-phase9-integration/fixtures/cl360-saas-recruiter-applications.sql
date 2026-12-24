-- CL360 SaaS 2A: personal recruitment workspace. Depends on 1C.
-- Separate from legacy/pilot data. Do not migrate or provision real candidates here.
begin;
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
-- Writes only via narrow authenticated RPC, no direct client table grants.
create or replace function cl360_saas_private.caller_recruitment_role(p_workspace uuid)
returns text language sql stable security definer set search_path=''
as $$
 select case when r.role='recruiter' then 'recruiter'
 when r.role='supervisor' and exists(
   select 1 from public.cl360_saas_supervisor_activation e
   where e.workspace_id=p_workspace and e.user_id=auth.uid() and e.enabled
 ) then 'supervisor' else null end
 from (select cl360_saas_private.caller_product_role(p_workspace) as role) r
 join public.workspaces w on w.id=p_workspace
 join public.organizations o on o.id=w.organization_id and o.status='active'
$$;
revoke all on function cl360_saas_private.caller_recruitment_role(uuid) from public,anon,authenticated,service_role;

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
create or replace function cl360_saas_private.create_application(p_workspace uuid,p_request uuid,p_name text,p_phone text,p_vacancy text)
returns jsonb language plpgsql security definer set search_path=''
as $$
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
end $$;
create or replace function cl360_saas_private.advance_application(p_workspace uuid,p_application uuid,p_version integer,p_stage text)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid(); v_old public.cl360_saas_applications%rowtype; v_allowed boolean;
begin
 perform cl360_saas_private.lock_recruiter(p_workspace);
 select * into v_old from public.cl360_saas_applications where workspace_id=p_workspace and id=p_application and assigned_user_id=v_actor for update;
 if not found then raise exception 'application_unavailable' using errcode='42501'; end if;
 if p_version is distinct from v_old.version then raise exception 'application_version_conflict' using errcode='40001'; end if;
 v_allowed:=case v_old.stage when 'new' then p_stage in ('contacted','closed') when 'contacted' then p_stage in ('interview','evaluation','closed') when 'interview' then p_stage in ('contacted','evaluation','closed') when 'evaluation' then p_stage in ('interview','hired','closed') else false end;
 if v_allowed is distinct from true then raise exception 'invalid_stage_transition' using errcode='22023'; end if;
 update public.cl360_saas_applications set stage=p_stage,version=v_old.version+1,updated_at=clock_timestamp(),hired_at=case when p_stage='hired' then clock_timestamp() else null end where workspace_id=p_workspace and id=p_application;
 insert into public.cl360_saas_application_events(workspace_id,application_id,actor_user_id,before_stage,after_stage,version)
 values(p_workspace,p_application,v_actor,v_old.stage,p_stage,v_old.version+1);
 return jsonb_build_object('id',p_application,'stage',p_stage,'version',v_old.version+1);
end $$;
create or replace function cl360_saas_private.recruiter_snapshot(p_workspace uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid();
begin
 if cl360_saas_private.caller_recruitment_role(p_workspace) is null then raise exception 'recruitment_access_denied' using errcode='42501'; end if;
 return jsonb_build_object('workspace_id',p_workspace,'total',(select count(*) from public.cl360_saas_applications where workspace_id=p_workspace and assigned_user_id=v_actor),
 'counts',coalesce((select jsonb_object_agg(stage,n) from (select stage,count(*) n from public.cl360_saas_applications where workspace_id=p_workspace and assigned_user_id=v_actor group by stage) x),'{}'::jsonb),
 'applications',coalesce((select jsonb_agg(to_jsonb(r) order by r.updated_at desc,r.id) from (
 select a.id,p.full_name,p.phone,a.vacancy_label,a.stage,a.version,a.updated_at,a.hired_at
 from public.cl360_saas_applications a join public.cl360_saas_people p on (p.workspace_id,p.id)=(a.workspace_id,a.person_id)
 where a.workspace_id=p_workspace and a.assigned_user_id=v_actor order by a.updated_at desc,a.id limit 200
 ) r),'[]'::jsonb));
end $$;
create or replace function cl360_saas_private.application_history(p_workspace uuid,p_application uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
begin
 if cl360_saas_private.caller_recruitment_role(p_workspace) is null
 or not exists(select 1 from public.cl360_saas_applications where workspace_id=p_workspace and id=p_application and assigned_user_id=auth.uid())
 then raise exception 'application_unavailable' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(to_jsonb(r) order by r.version desc) from (
 select before_stage,after_stage,occurred_at,version from public.cl360_saas_application_events
 where workspace_id=p_workspace and application_id=p_application order by version desc limit 100
 ) r),'[]'::jsonb);
end $$;
revoke all on function cl360_saas_private.lock_recruiter(uuid) from public,anon,authenticated,service_role;
revoke all on function cl360_saas_private.create_application(uuid,uuid,text,text,text),cl360_saas_private.advance_application(uuid,uuid,integer,text),cl360_saas_private.recruiter_snapshot(uuid),cl360_saas_private.application_history(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.create_application(uuid,uuid,text,text,text),cl360_saas_private.advance_application(uuid,uuid,integer,text),cl360_saas_private.recruiter_snapshot(uuid),cl360_saas_private.application_history(uuid,uuid) to authenticated;
create or replace function public.cl360_saas_create_application(p_workspace uuid,p_request uuid,p_name text,p_phone text,p_vacancy text) returns jsonb language sql security invoker set search_path='' as $$ select cl360_saas_private.create_application(p_workspace,p_request,p_name,p_phone,p_vacancy) $$;
create or replace function public.cl360_saas_advance_application(p_workspace uuid,p_application uuid,p_version integer,p_stage text) returns jsonb language sql security invoker set search_path='' as $$ select cl360_saas_private.advance_application(p_workspace,p_application,p_version,p_stage) $$;
create or replace function public.cl360_saas_recruiter_snapshot(p_workspace uuid) returns jsonb language sql stable security invoker set search_path='' as $$ select cl360_saas_private.recruiter_snapshot(p_workspace) $$;
create or replace function public.cl360_saas_application_history(p_workspace uuid,p_application uuid) returns jsonb language sql stable security invoker set search_path='' as $$ select cl360_saas_private.application_history(p_workspace,p_application) $$;
revoke all on function public.cl360_saas_create_application(uuid,uuid,text,text,text),public.cl360_saas_advance_application(uuid,uuid,integer,text),public.cl360_saas_recruiter_snapshot(uuid),public.cl360_saas_application_history(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_create_application(uuid,uuid,text,text,text),public.cl360_saas_advance_application(uuid,uuid,integer,text),public.cl360_saas_recruiter_snapshot(uuid),public.cl360_saas_application_history(uuid,uuid) to authenticated;
commit;

