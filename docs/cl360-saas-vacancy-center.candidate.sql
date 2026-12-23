-- Read-only vacancy center. All counts are for the actor's explicit current assignments.
-- Historic legacy hires have no canonical vacancy FK and must not fill a new vacancy target.
begin;
create or replace function cl360_saas_private.my_vacancy_center(p_workspace uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare actor uuid:=auth.uid(); result jsonb;
begin
 if actor is null or cl360_saas_private.caller_recruitment_role(p_workspace) is null then raise exception 'vacancy_access_denied' using errcode='42501';end if;
 with assigned as materialized (
  select v.id,v.code,v.title,v.location,v.target,v.status
  from public.cl360_saas_vacancies v join public.cl360_saas_vacancy_recruiters r on (v.workspace_id,v.id)=(r.workspace_id,r.vacancy_id)
  where v.workspace_id=p_workspace and r.user_id=actor and r.active and v.status in ('active','closed')
 ), own_apps as materialized (
  select a.id,a.vacancy_id,a.person_id,a.stage,a.hired_at,a.updated_at
  from public.cl360_saas_applications a where a.workspace_id=p_workspace and a.assigned_user_id=actor
 ), counts as (
  select v.*,count(a.id) total,
    count(a.id) filter(where a.stage='new') new_count,
    count(a.id) filter(where a.stage='contacted') contacted_count,
    count(a.id) filter(where a.stage='interview') interview_count,
    count(a.id) filter(where a.stage='evaluation') evaluation_count,
    count(a.id) filter(where a.stage='hired') hired_stage_count,
    count(a.id) filter(where a.stage='closed') closed_count,
    count(distinct a.person_id) filter(where a.stage='hired' and a.hired_at is not null and a.hired_at<=statement_timestamp() and exists(
       select 1 from public.cl360_saas_application_events e where e.workspace_id=p_workspace and e.application_id=a.id and e.actor_user_id=actor
       and e.before_stage='evaluation' and e.after_stage='hired' and e.occurred_at<=statement_timestamp()
    )) confirmed_hires
  from assigned v left join own_apps a on a.vacancy_id=v.id
  group by v.id,v.code,v.title,v.location,v.target,v.status
 ), recent as (
  select id,vacancy_id from own_apps order by updated_at desc,id limit 200
 ), cards as (
  select c.*, (select count(*) from public.cl360_saas_interviews i join own_apps a on a.id=i.application_id
      where i.workspace_id=p_workspace and a.vacancy_id=c.id and i.status in ('scheduled','confirmed') and i.starts_at>=statement_timestamp()) upcoming_interviews from counts c
 )
 select jsonb_build_object('workspace_id',p_workspace,'recruiter_id',actor,'source','assigned_vacancies_linked_apps_v1','can_edit',cl360_saas_private.gc_catalog_admin_allowed(p_workspace),'as_of',statement_timestamp(),
 'vacancies',coalesce((select jsonb_agg(to_jsonb(c) order by c.status,c.title,c.code) from cards c),'[]'::jsonb),
 'recent_links',coalesce((select jsonb_agg(jsonb_build_object('application_id',r.id,'vacancy_id',r.vacancy_id) order by r.id) from recent r join assigned v on v.id=r.vacancy_id),'[]'::jsonb)) into result;
 return result;
end $fn$;
revoke all on function cl360_saas_private.my_vacancy_center(uuid) from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.my_vacancy_center(uuid) to authenticated;
create or replace function public.cl360_saas_my_vacancy_center(p_workspace uuid)
returns jsonb language sql stable security invoker set search_path='' as $fn$
 select cl360_saas_private.my_vacancy_center(p_workspace)
$fn$;
revoke all on function public.cl360_saas_my_vacancy_center(uuid) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_my_vacancy_center(uuid) to authenticated;

-- Canonical fields only. Do not update public job ads, assigned candidates or immutable identity.
create table if not exists cl360_saas_private.vacancy_edit_audit(
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null,vacancy_id uuid not null,actor_user_id uuid not null,
 before_fields jsonb not null,after_fields jsonb not null,occurred_at timestamptz not null default clock_timestamp(),
 foreign key(workspace_id,vacancy_id) references public.cl360_saas_vacancies(workspace_id,id) on delete restrict
);
alter table cl360_saas_private.vacancy_edit_audit enable row level security;
revoke all on cl360_saas_private.vacancy_edit_audit from public,anon,authenticated,service_role;
create or replace function cl360_saas_private.vacancy_editor_allowed(p_workspace uuid)
returns boolean language sql stable security definer set search_path='' as $fn$
 select coalesce(cl360_saas_private.caller_product_role(p_workspace) in ('owner','admin'),false)
     or cl360_saas_private.gc_catalog_admin_allowed(p_workspace)
$fn$;
revoke all on function cl360_saas_private.vacancy_editor_allowed(uuid) from public,anon,authenticated,service_role;
create or replace function public.cl360_saas_vacancy_edit_catalog(p_workspace uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $fn$
begin
 if auth.uid() is null or not cl360_saas_private.vacancy_editor_allowed(p_workspace) then raise exception 'vacancy_edit_denied' using errcode='42501';end if;
 return jsonb_build_object('workspace_id',p_workspace,'actor_id',auth.uid(),'vacancies',
  coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'code',v.code,'title',v.title,'location',v.location,'target',v.target,'status',v.status) order by v.title,v.code)
    from public.cl360_saas_vacancies v where v.workspace_id=p_workspace),'[]'::jsonb));
end $fn$;
revoke all on function public.cl360_saas_vacancy_edit_catalog(uuid) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_vacancy_edit_catalog(uuid) to authenticated;
create or replace function public.cl360_saas_edit_vacancy(p_workspace uuid,p_vacancy uuid,p_expected jsonb,p_title text,p_location text,p_target integer)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare v_old public.cl360_saas_vacancies%rowtype; v_prior jsonb; v_next jsonb;
begin
 if auth.uid() is null then raise exception 'vacancy_edit_denied' using errcode='42501';end if;
 if cl360_saas_private.gc_catalog_admin_allowed(p_workspace) then perform cl360_saas_private.gc_catalog_admin_lock(p_workspace);
 else perform cl360_saas_private.lock_team_admin(p_workspace); end if;
 if p_expected is null or jsonb_typeof(p_expected)<>'object' or p_title is null or length(btrim(p_title)) not between 2 and 120 or p_location is null or length(btrim(p_location)) not between 2 and 120 or p_target is null or p_target not between 1 and 10000 then raise exception 'invalid_vacancy_fields' using errcode='22023';end if;
 select * into v_old from public.cl360_saas_vacancies where workspace_id=p_workspace and id=p_vacancy for update;
 if not found then raise exception 'vacancy_edit_denied' using errcode='42501';end if;
 v_prior:=jsonb_build_object('title',v_old.title,'location',v_old.location,'target',v_old.target,'status',v_old.status);
 if p_expected is distinct from v_prior then raise exception 'vacancy_edit_conflict' using errcode='40001';end if;
 v_next:=jsonb_build_object('title',btrim(p_title),'location',btrim(p_location),'target',p_target,'status',v_old.status);
 if v_prior=v_next then return jsonb_build_object('id',v_old.id,'changed',false);end if;
 update public.cl360_saas_vacancies set title=btrim(p_title),location=btrim(p_location),target=p_target where workspace_id=p_workspace and id=p_vacancy;
 insert into cl360_saas_private.vacancy_edit_audit(workspace_id,vacancy_id,actor_user_id,before_fields,after_fields)
 values(p_workspace,p_vacancy,auth.uid(),v_prior,v_next);
 return jsonb_build_object('id',v_old.id,'changed',true);
end $fn$;
revoke all on function public.cl360_saas_edit_vacancy(uuid,uuid,jsonb,text,text,integer) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_edit_vacancy(uuid,uuid,jsonb,text,text,integer) to authenticated;

commit;
