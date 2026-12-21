-- QA candidate only. Apply after the CL360 SaaS vacancies migration.
begin;
create schema if not exists cl360_saas_board_public;
revoke all on schema cl360_saas_board_public from public,anon,authenticated,service_role;
grant usage on schema cl360_saas_board_public to anon,authenticated;

create table if not exists public.cl360_saas_job_board_settings (
 workspace_id uuid primary key references public.cl360_saas_workspaces(workspace_id) on delete restrict,
 enabled boolean not null default false,
 allow_assigned_recruiters boolean not null default false
);
create table if not exists public.cl360_saas_job_publications (
 workspace_id uuid not null, vacancy_id uuid not null, public_id uuid default gen_random_uuid() not null unique,
 company_name text not null check (char_length(company_name) between 2 and 100),
 title text not null check (char_length(title) between 2 and 120),
 zone text not null check (char_length(zone) between 2 and 120),
 is_published boolean not null default false, version integer not null check(version>0),
 changed_at timestamptz not null default clock_timestamp(),
 primary key(workspace_id,vacancy_id),
 foreign key(workspace_id,vacancy_id) references public.cl360_saas_vacancies(workspace_id,id) on delete restrict
);
create table if not exists public.cl360_saas_job_publication_audit (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null, vacancy_id uuid not null,
 actor_user_id uuid, action text not null check(action in ('published','withdrawn','closed')),
 revision integer not null, created_at timestamptz not null default clock_timestamp(),
 foreign key(workspace_id,vacancy_id) references public.cl360_saas_vacancies(workspace_id,id) on delete restrict
);
alter table public.cl360_saas_job_board_settings enable row level security;
alter table public.cl360_saas_job_publications enable row level security;
alter table public.cl360_saas_job_publication_audit enable row level security;
revoke all on public.cl360_saas_job_board_settings,public.cl360_saas_job_publications,public.cl360_saas_job_publication_audit from public,anon,authenticated,service_role;
grant select,insert,update on public.cl360_saas_job_board_settings to service_role;
grant select on public.cl360_saas_job_publication_audit to service_role;

create or replace function cl360_saas_private.job_board_snapshot(p_workspace uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 v_role text:=cl360_saas_private.caller_product_role(p_workspace);
 v_board public.cl360_saas_job_board_settings%rowtype;
begin
 if v_role is null or v_role not in ('owner','admin','recruiter') then raise exception 'publication_denied' using errcode='42501'; end if;
 select b.* into v_board from public.cl360_saas_job_board_settings b
 join public.workspaces w on w.id=b.workspace_id join public.organizations o on o.id=w.organization_id
 where b.workspace_id=p_workspace and w.status='active' and o.status='active' and b.enabled;
 if not found or (v_role='recruiter' and not v_board.allow_assigned_recruiters) then
  return jsonb_build_object('workspace_id',p_workspace,'enabled',false,'vacancies','[]'::jsonb);
 end if;
 return jsonb_build_object('workspace_id',p_workspace,'enabled',true,'vacancies',coalesce((
  select jsonb_agg(jsonb_build_object('id',v.id,'code',v.code,'title',v.title,'location',v.location,'status',v.status,
    'published',coalesce(j.is_published,false),'company_name',j.company_name,'public_title',j.title,'public_zone',j.zone,'revision',coalesce(j.version,0))
    order by v.code)
  from public.cl360_saas_vacancies v
  left join public.cl360_saas_job_publications j on j.workspace_id=v.workspace_id and j.vacancy_id=v.id
  where v.workspace_id=p_workspace and (v_role in ('owner','admin') or exists(
   select 1 from public.cl360_saas_vacancy_recruiters a where a.workspace_id=v.workspace_id and a.vacancy_id=v.id and a.user_id=auth.uid() and a.active
  ))
 ),'[]'::jsonb));
end $$;

create or replace function cl360_saas_private.set_job_publication(p_workspace uuid,p_vacancy uuid,p_revision integer,p_publish boolean,p_company text,p_title text,p_zone text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_role text; v_status text; v_current public.cl360_saas_job_publications%rowtype; v_rev integer; v_allowed boolean;
 v_company text:=btrim(p_company); v_title text:=btrim(p_title); v_zone text:=btrim(p_zone);
begin
 -- Same lock order as team administration: workspace, member, vacancy, listing.
 select b.allow_assigned_recruiters into v_allowed
 from public.cl360_saas_workspaces s join public.workspaces w on w.id=s.workspace_id
 join public.organizations o on o.id=w.organization_id join public.cl360_saas_job_board_settings b on b.workspace_id=s.workspace_id
 where s.workspace_id=p_workspace and s.status='active' and w.status='active' and o.status='active' and b.enabled
 for update of s for share of w,o,b;
 if not found or p_publish is null or p_revision is null or p_revision<0 then raise exception 'publication_denied' using errcode='42501'; end if;
 select m.role into v_role from public.cl360_saas_memberships m join public.workspace_members wm using(workspace_id,user_id)
 where m.workspace_id=p_workspace and m.user_id=auth.uid() and m.status='active' and wm.status='active'
 and (m.role in ('owner','admin') or (m.role='recruiter' and v_allowed)) for share of m,wm;
 if not found then raise exception 'publication_denied' using errcode='42501'; end if;
 select v.status into v_status from public.cl360_saas_vacancies v where v.workspace_id=p_workspace and v.id=p_vacancy for update;
 if not found then raise exception 'publication_denied' using errcode='42501'; end if;
 if v_role='recruiter' then
  perform 1 from public.cl360_saas_vacancy_recruiters a where a.workspace_id=p_workspace and a.vacancy_id=p_vacancy
   and a.user_id=auth.uid() and a.active for share;
  if not found then raise exception 'publication_denied' using errcode='42501'; end if;
 end if;
 if p_publish and v_status<>'active' then raise exception 'publication_closed' using errcode='42501'; end if;
 select * into v_current from public.cl360_saas_job_publications j where j.workspace_id=p_workspace and j.vacancy_id=p_vacancy for update;
 v_rev:=coalesce(v_current.version,0);
 if v_rev<>p_revision then raise exception 'publication_conflict' using errcode='40001'; end if;
 if not p_publish and not coalesce(v_current.is_published,false) then
  return jsonb_build_object('published',false,'revision',v_rev);
 end if;
 if p_publish then
  if v_company is null or v_title is null or v_zone is null or char_length(v_company) not between 2 and 100
   or char_length(v_title) not between 2 and 120 or char_length(v_zone) not between 2 and 120
   or (v_company||v_title||v_zone) ~ '[[:cntrl:]<>@]' then
    raise exception 'invalid_public_fields' using errcode='22023';
  end if;
  insert into public.cl360_saas_job_publications as current_pub(workspace_id,vacancy_id,company_name,title,zone,is_published,version)
  values(p_workspace,p_vacancy,v_company,v_title,v_zone,true,1)
  on conflict(workspace_id,vacancy_id) do update set company_name=excluded.company_name,title=excluded.title,
   zone=excluded.zone,is_published=true,version=current_pub.version+1,changed_at=clock_timestamp();
 else
  update public.cl360_saas_job_publications set is_published=false,version=version+1,changed_at=clock_timestamp()
  where workspace_id=p_workspace and vacancy_id=p_vacancy;
 end if;
 insert into public.cl360_saas_job_publication_audit(workspace_id,vacancy_id,actor_user_id,action,revision)
 values(p_workspace,p_vacancy,auth.uid(),case when p_publish then 'published' else 'withdrawn' end,v_rev+1);
 return jsonb_build_object('published',p_publish,'revision',v_rev+1);
end $$;

create or replace function cl360_saas_private.withdraw_job_on_close()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_rev integer;
begin
 if new.status='closed' and old.status is distinct from new.status then
  update public.cl360_saas_job_publications set is_published=false,version=version+1,changed_at=clock_timestamp()
  where workspace_id=new.workspace_id and vacancy_id=new.id and is_published returning version into v_rev;
  if found then
   insert into public.cl360_saas_job_publication_audit(workspace_id,vacancy_id,actor_user_id,action,revision)
    values(new.workspace_id,new.id,auth.uid(),'closed',v_rev);
  end if;
 end if;
 return new;
end $$;
drop trigger if exists cl360_job_board_vacancy_closed on public.cl360_saas_vacancies;
create trigger cl360_job_board_vacancy_closed after update of status on public.cl360_saas_vacancies
for each row execute function cl360_saas_private.withdraw_job_on_close();

create or replace function cl360_saas_board_public.list_jobs(p_limit integer default 50,p_offset integer default 0)
returns table(public_id uuid,company_name text,title text,zone text)
language sql stable security definer set search_path='' as $$
 select j.public_id,j.company_name,j.title,j.zone
 from public.cl360_saas_job_publications j join public.cl360_saas_job_board_settings b using(workspace_id)
 join public.cl360_saas_vacancies v on v.workspace_id=j.workspace_id and v.id=j.vacancy_id
 join public.cl360_saas_workspaces s on s.workspace_id=j.workspace_id
 join public.workspaces w on w.id=j.workspace_id join public.organizations o on o.id=w.organization_id
 where j.is_published and b.enabled and v.status='active' and s.status='active' and w.status='active' and o.status='active'
 order by j.changed_at desc,j.public_id
 limit least(100,greatest(1,coalesce(p_limit,50))) offset least(10000,greatest(0,coalesce(p_offset,0)));
$$;
create or replace function public.cl360_saas_job_board_snapshot(p_workspace uuid)
returns jsonb language sql stable security invoker set search_path='' as $$ select cl360_saas_private.job_board_snapshot(p_workspace) $$;
create or replace function public.cl360_saas_set_job_publication(p_workspace uuid,p_vacancy uuid,p_revision integer,p_publish boolean,p_company text,p_title text,p_zone text)
returns jsonb language sql security invoker set search_path='' as $$ select cl360_saas_private.set_job_publication(p_workspace,p_vacancy,p_revision,p_publish,p_company,p_title,p_zone) $$;
create or replace function public.cl360_saas_list_published_jobs(p_limit integer default 50,p_offset integer default 0)
returns table(public_id uuid,company_name text,title text,zone text)
language sql stable security invoker set search_path='' as $$ select * from cl360_saas_board_public.list_jobs(p_limit,p_offset) $$;

revoke all on function cl360_saas_private.withdraw_job_on_close(),
 cl360_saas_private.job_board_snapshot(uuid),public.cl360_saas_job_board_snapshot(uuid),
 cl360_saas_private.set_job_publication(uuid,uuid,integer,boolean,text,text,text),public.cl360_saas_set_job_publication(uuid,uuid,integer,boolean,text,text,text),
 cl360_saas_board_public.list_jobs(integer,integer),public.cl360_saas_list_published_jobs(integer,integer)
 from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.job_board_snapshot(uuid),public.cl360_saas_job_board_snapshot(uuid),
 cl360_saas_private.set_job_publication(uuid,uuid,integer,boolean,text,text,text),public.cl360_saas_set_job_publication(uuid,uuid,integer,boolean,text,text,text) to authenticated;
grant execute on function cl360_saas_board_public.list_jobs(integer,integer),public.cl360_saas_list_published_jobs(integer,integer) to anon,authenticated;
commit;
