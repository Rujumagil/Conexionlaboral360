-- CL360 2B. Apply after 2A; do not run against pilot until release review.
begin;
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

create or replace function cl360_saas_private.create_vacancy(p_workspace uuid,p_code text,p_title text,p_location text,p_target integer)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
 perform cl360_saas_private.lock_team_admin(p_workspace);
 insert into public.cl360_saas_vacancies(workspace_id,code,title,location,target,created_by)
 values(p_workspace,upper(btrim(p_code)),btrim(p_title),btrim(p_location),p_target,auth.uid()) returning id into v_id;
 insert into public.cl360_saas_vacancy_audit(workspace_id,vacancy_id,actor_user_id,action,details) values(p_workspace,v_id,auth.uid(),'created',jsonb_build_object('code',upper(btrim(p_code)),'target',p_target));
 return v_id;
end $$;
create or replace function cl360_saas_private.set_vacancy_status(p_workspace uuid,p_vacancy uuid,p_status text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 perform cl360_saas_private.lock_team_admin(p_workspace);
 if p_status is null or p_status not in ('active','closed') then raise exception 'invalid_vacancy_status' using errcode='22023'; end if;
 update public.cl360_saas_vacancies set status=p_status where workspace_id=p_workspace and id=p_vacancy and status<>p_status;
 if not found then return false; end if;
 insert into public.cl360_saas_vacancy_audit(workspace_id,vacancy_id,actor_user_id,action,details) values(p_workspace,p_vacancy,auth.uid(),'status',jsonb_build_object('status',p_status));
 return true;
end $$;
create or replace function cl360_saas_private.set_vacancy_recruiter(p_workspace uuid,p_vacancy uuid,p_user uuid,p_active boolean)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 perform cl360_saas_private.lock_team_admin(p_workspace);
 if p_active is null or not exists(select 1 from public.cl360_saas_vacancies where workspace_id=p_workspace and id=p_vacancy) then raise exception 'vacancy_unavailable' using errcode='42501'; end if;
 if p_active then
 perform 1 from public.cl360_saas_memberships m join public.workspace_members wm using(workspace_id,user_id)
 where m.workspace_id=p_workspace and m.user_id=p_user and (m.role='recruiter' or (m.role='supervisor' and exists(select 1 from public.cl360_saas_supervisor_activation e where e.workspace_id=m.workspace_id and e.user_id=m.user_id and e.enabled))) and m.status='active' and wm.status='active' for share of m,wm;
 if not found then raise exception 'recruiter_unavailable' using errcode='42501'; end if;
 insert into public.cl360_saas_vacancy_recruiters(workspace_id,vacancy_id,user_id,active,assigned_by) values(p_workspace,p_vacancy,p_user,true,auth.uid())
 on conflict(workspace_id,vacancy_id,user_id) do update set active=true,assigned_by=excluded.assigned_by,updated_at=clock_timestamp() where not public.cl360_saas_vacancy_recruiters.active;
 else
 update public.cl360_saas_vacancy_recruiters set active=false,assigned_by=auth.uid(),updated_at=clock_timestamp() where workspace_id=p_workspace and vacancy_id=p_vacancy and user_id=p_user and active;
 end if;
 if not found then return false; end if;
 insert into public.cl360_saas_vacancy_audit(workspace_id,vacancy_id,actor_user_id,action,details) values(p_workspace,p_vacancy,auth.uid(),'assignment',jsonb_build_object('user_id',p_user,'active',p_active));
 return true;
end $$;
create or replace function cl360_saas_private.my_vacancies(p_workspace uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if cl360_saas_private.caller_recruitment_role(p_workspace) is null then raise exception 'vacancy_access_denied' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'code',v.code,'title',v.title,'location',v.location) order by v.title,v.code)
 from public.cl360_saas_vacancies v join public.cl360_saas_vacancy_recruiters r on (v.workspace_id,v.id)=(r.workspace_id,r.vacancy_id)
 where v.workspace_id=p_workspace and v.status='active' and r.active and r.user_id=auth.uid()),'[]'::jsonb);
end $$;
create or replace function cl360_saas_private.create_linked_application(p_workspace uuid,p_request uuid,p_name text,p_phone text,p_vacancy_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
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
end $$;
-- Previous text-only endpoint becomes inaccessible; previous records are retained unchanged.
revoke all on function public.cl360_saas_create_application(uuid,uuid,text,text,text),cl360_saas_private.create_application(uuid,uuid,text,text,text) from public,anon,authenticated,service_role;

create or replace function cl360_saas_private.reassign_application(p_workspace uuid,p_application uuid,p_version integer,p_user uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_app public.cl360_saas_applications%rowtype;
begin
 perform cl360_saas_private.lock_team_admin(p_workspace);
 select * into v_app from public.cl360_saas_applications where workspace_id=p_workspace and id=p_application for update;
 if not found or v_app.vacancy_id is null then raise exception 'application_unavailable' using errcode='42501'; end if;
 if v_app.version is distinct from p_version then raise exception 'application_version_conflict' using errcode='40001'; end if;
 if v_app.stage in ('closed','hired') then raise exception 'terminal_application' using errcode='22023'; end if;
 perform 1 from public.cl360_saas_memberships m join public.workspace_members wm using(workspace_id,user_id)
 join public.cl360_saas_vacancy_recruiters r using(workspace_id,user_id)
 where m.workspace_id=p_workspace and m.user_id=p_user and (m.role='recruiter' or (m.role='supervisor' and exists(select 1 from public.cl360_saas_supervisor_activation e where e.workspace_id=m.workspace_id and e.user_id=m.user_id and e.enabled))) and m.status='active' and wm.status='active' and r.active and r.vacancy_id=v_app.vacancy_id for share of m,wm,r;
 if not found then raise exception 'recruiter_unavailable' using errcode='42501'; end if;
 if v_app.assigned_user_id=p_user then return false; end if;
 update public.cl360_saas_applications set assigned_user_id=p_user,version=version+1,updated_at=clock_timestamp() where workspace_id=p_workspace and id=p_application;
 insert into public.cl360_saas_vacancy_audit(workspace_id,vacancy_id,actor_user_id,action,details)
 values(p_workspace,v_app.vacancy_id,auth.uid(),'reassignment',jsonb_build_object('application_id',p_application,'previous_user',v_app.assigned_user_id,'new_user',p_user,'version',v_app.version+1));
 return true;
end $$;
create or replace function cl360_saas_private.vacancy_snapshot(p_workspace uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_role text:=cl360_saas_private.caller_product_role(p_workspace);
begin
 if v_role is null or v_role not in ('owner','admin','supervisor') then raise exception 'vacancy_access_denied' using errcode='42501'; end if;
 return jsonb_build_object('workspace_id',p_workspace,'role',v_role,
 'vacancies',coalesce((select jsonb_agg(to_jsonb(v) order by v.code) from (
 select j.id,j.code,j.title,j.location,j.target,j.status,
 (select count(*) from public.cl360_saas_applications a where a.workspace_id=p_workspace and a.vacancy_id=j.id) applications,
 (select count(*) from public.cl360_saas_applications a where a.workspace_id=p_workspace and a.vacancy_id=j.id and a.stage='hired') hired,
 (select count(*) from public.cl360_saas_applications a where a.workspace_id=p_workspace and a.vacancy_id=j.id and a.stage not in ('hired','closed')) in_progress,
 coalesce((select jsonb_agg(r.user_id) from public.cl360_saas_vacancy_recruiters r join public.cl360_saas_memberships m using(workspace_id,user_id) join public.workspace_members wm using(workspace_id,user_id) where r.workspace_id=p_workspace and r.vacancy_id=j.id and r.active and (m.role='recruiter' or (m.role='supervisor' and exists(select 1 from public.cl360_saas_supervisor_activation e where e.workspace_id=m.workspace_id and e.user_id=m.user_id and e.enabled))) and m.status='active' and wm.status='active'),'[]'::jsonb) recruiters
 from public.cl360_saas_vacancies j where j.workspace_id=p_workspace
 ) v),'[]'::jsonb),
 'recruiters',coalesce((select jsonb_agg(jsonb_build_object('id',m.user_id,'name',coalesce(nullif(btrim(p.display_name),''),nullif(btrim(p.full_name),''),'Usuario sin nombre'),
 'assigned',(select count(*) from public.cl360_saas_applications a where a.workspace_id=p_workspace and a.assigned_user_id=m.user_id and a.vacancy_id is not null),
 'hired',(select count(*) from public.cl360_saas_applications a where a.workspace_id=p_workspace and a.assigned_user_id=m.user_id and a.vacancy_id is not null and a.stage='hired')) order by m.user_id)
 from public.cl360_saas_memberships m join public.workspace_members wm using(workspace_id,user_id) left join public.profiles p on p.id=m.user_id
 where m.workspace_id=p_workspace and (m.role='recruiter' or (m.role='supervisor' and exists(select 1 from public.cl360_saas_supervisor_activation e where e.workspace_id=m.workspace_id and e.user_id=m.user_id and e.enabled))) and m.status='active' and wm.status='active'),'[]'::jsonb),
 'applications',case when v_role in ('owner','admin') then coalesce((select jsonb_agg(to_jsonb(r) order by r.updated_at desc,r.id) from (
 select a.id,a.vacancy_id,a.assigned_user_id,a.version,a.stage,a.updated_at,p.full_name
 from public.cl360_saas_applications a join public.cl360_saas_people p on (a.workspace_id,a.person_id)=(p.workspace_id,p.id)
 where a.workspace_id=p_workspace and a.vacancy_id is not null and a.stage not in ('closed','hired') order by a.updated_at desc,a.id limit 200
 ) r),'[]'::jsonb) else '[]'::jsonb end,
 'legacy_unlinked',(select count(*) from public.cl360_saas_applications where workspace_id=p_workspace and vacancy_id is null));
end $$;
create or replace function public.cl360_saas_create_vacancy(p_workspace uuid,p_code text,p_title text,p_location text,p_target integer) returns uuid language sql security invoker set search_path='' as $$ select cl360_saas_private.create_vacancy(p_workspace,p_code,p_title,p_location,p_target) $$;
revoke all on function public.cl360_saas_create_vacancy(uuid,text,text,text,integer),cl360_saas_private.create_vacancy(uuid,text,text,text,integer) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_create_vacancy(uuid,text,text,text,integer),cl360_saas_private.create_vacancy(uuid,text,text,text,integer) to authenticated;
create or replace function public.cl360_saas_set_vacancy_status(p_workspace uuid,p_vacancy uuid,p_status text) returns boolean language sql security invoker set search_path='' as $$ select cl360_saas_private.set_vacancy_status(p_workspace,p_vacancy,p_status) $$;
revoke all on function public.cl360_saas_set_vacancy_status(uuid,uuid,text),cl360_saas_private.set_vacancy_status(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_set_vacancy_status(uuid,uuid,text),cl360_saas_private.set_vacancy_status(uuid,uuid,text) to authenticated;
create or replace function public.cl360_saas_set_vacancy_recruiter(p_workspace uuid,p_vacancy uuid,p_user uuid,p_active boolean) returns boolean language sql security invoker set search_path='' as $$ select cl360_saas_private.set_vacancy_recruiter(p_workspace,p_vacancy,p_user,p_active) $$;
revoke all on function public.cl360_saas_set_vacancy_recruiter(uuid,uuid,uuid,boolean),cl360_saas_private.set_vacancy_recruiter(uuid,uuid,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_set_vacancy_recruiter(uuid,uuid,uuid,boolean),cl360_saas_private.set_vacancy_recruiter(uuid,uuid,uuid,boolean) to authenticated;
create or replace function public.cl360_saas_my_vacancies(p_workspace uuid) returns jsonb language sql security invoker set search_path='' as $$ select cl360_saas_private.my_vacancies(p_workspace) $$;
revoke all on function public.cl360_saas_my_vacancies(uuid),cl360_saas_private.my_vacancies(uuid) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_my_vacancies(uuid),cl360_saas_private.my_vacancies(uuid) to authenticated;
create or replace function public.cl360_saas_create_linked_application(p_workspace uuid,p_request uuid,p_name text,p_phone text,p_vacancy_id uuid) returns jsonb language sql security invoker set search_path='' as $$ select cl360_saas_private.create_linked_application(p_workspace,p_request,p_name,p_phone,p_vacancy_id) $$;
revoke all on function public.cl360_saas_create_linked_application(uuid,uuid,text,text,uuid),cl360_saas_private.create_linked_application(uuid,uuid,text,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_create_linked_application(uuid,uuid,text,text,uuid),cl360_saas_private.create_linked_application(uuid,uuid,text,text,uuid) to authenticated;
create or replace function public.cl360_saas_reassign_application(p_workspace uuid,p_application uuid,p_version integer,p_user uuid) returns boolean language sql security invoker set search_path='' as $$ select cl360_saas_private.reassign_application(p_workspace,p_application,p_version,p_user) $$;
revoke all on function public.cl360_saas_reassign_application(uuid,uuid,integer,uuid),cl360_saas_private.reassign_application(uuid,uuid,integer,uuid) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_reassign_application(uuid,uuid,integer,uuid),cl360_saas_private.reassign_application(uuid,uuid,integer,uuid) to authenticated;
create or replace function public.cl360_saas_vacancy_snapshot(p_workspace uuid) returns jsonb language sql security invoker set search_path='' as $$ select cl360_saas_private.vacancy_snapshot(p_workspace) $$;
revoke all on function public.cl360_saas_vacancy_snapshot(uuid),cl360_saas_private.vacancy_snapshot(uuid) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_vacancy_snapshot(uuid),cl360_saas_private.vacancy_snapshot(uuid) to authenticated;
commit;
