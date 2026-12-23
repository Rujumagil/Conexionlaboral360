-- CANDIDATE: exact G&C catalog capability for the existing Astrid recruiter.
-- Installation does not grant access, create vacancies, modify roles or affect billing.
begin;
create table if not exists cl360_saas_private.gc_catalog_admin_grant(
 workspace_id uuid primary key check(workspace_id='055b611b-aefe-4f3b-a80e-74042f7ff166'),
 recruiter_id uuid not null check(recruiter_id='757925c7-5dc1-4a29-bdd8-f96e5d2dda0e'),
 enabled boolean not null default false,approval_reference text not null check(length(approval_reference) between 6 and 160),
 updated_at timestamptz not null default clock_timestamp()
);
create table if not exists cl360_saas_private.gc_catalog_admin_grant_audit(
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null check(workspace_id='055b611b-aefe-4f3b-a80e-74042f7ff166'),
 recruiter_id uuid not null check(recruiter_id='757925c7-5dc1-4a29-bdd8-f96e5d2dda0e'),
 enabled boolean not null,approval_reference text not null,recorded_at timestamptz not null default clock_timestamp()
);
alter table cl360_saas_private.gc_catalog_admin_grant enable row level security;
alter table cl360_saas_private.gc_catalog_admin_grant_audit enable row level security;
revoke all on cl360_saas_private.gc_catalog_admin_grant,cl360_saas_private.gc_catalog_admin_grant_audit from public,anon,authenticated,service_role;

-- Service-authorized provisioning, no caller-selected workspace/user. This is not a generic role setter.
create or replace function public.cl360_gc_catalog_admin_provision(p_enabled boolean,p_approval_reference text)
returns boolean language plpgsql security definer set search_path='' as $$
declare ws constant uuid:='055b611b-aefe-4f3b-a80e-74042f7ff166';uid constant uuid:='757925c7-5dc1-4a29-bdd8-f96e5d2dda0e';
begin
 if p_enabled is null or p_approval_reference is null or length(btrim(p_approval_reference)) not between 6 and 160 then raise exception 'invalid_catalog_approval' using errcode='22023';end if;
 perform 1 from public.cl360_saas_workspaces s join public.workspaces w on w.id=s.workspace_id join public.organizations o on o.id=w.organization_id
 where s.workspace_id=ws for update of s for share of w,o;
 if not found then raise exception 'catalog_access_denied' using errcode='42501';end if;
 if p_enabled then
  perform 1 from public.cl360_saas_workspaces s join public.workspaces w on w.id=s.workspace_id join public.organizations o on o.id=w.organization_id
   join public.cl360_saas_memberships m on m.workspace_id=s.workspace_id
   join public.workspace_members wm on (wm.workspace_id,wm.user_id)=(m.workspace_id,m.user_id)
   where s.workspace_id=ws and s.status='active' and w.status='active' and o.status='active' and m.user_id=uid
   and m.role='recruiter' and m.status='active' and wm.role='chat_agent' and wm.status='active' for share of m,wm;
  if not found then raise exception 'catalog_access_denied' using errcode='42501';end if;
 end if;
 insert into cl360_saas_private.gc_catalog_admin_grant as g(workspace_id,recruiter_id,enabled,approval_reference)
 values(ws,uid,p_enabled,btrim(p_approval_reference))
 on conflict(workspace_id) do update set enabled=excluded.enabled,approval_reference=excluded.approval_reference,updated_at=clock_timestamp()
 where g.enabled is distinct from excluded.enabled;
 if not found then return false;end if;
 insert into cl360_saas_private.gc_catalog_admin_grant_audit(workspace_id,recruiter_id,enabled,approval_reference) values(ws,uid,p_enabled,btrim(p_approval_reference));
 return true;
end $$;
revoke all on function public.cl360_gc_catalog_admin_provision(boolean,text) from public,anon,authenticated,service_role;
grant execute on function public.cl360_gc_catalog_admin_provision(boolean,text) to service_role;

create or replace function cl360_saas_private.gc_catalog_admin_allowed(p_workspace uuid)
returns boolean language sql stable security definer set search_path='' as $$
select coalesce(p_workspace='055b611b-aefe-4f3b-a80e-74042f7ff166' and auth.uid()='757925c7-5dc1-4a29-bdd8-f96e5d2dda0e'
 and cl360_saas_private.caller_product_role(p_workspace)='recruiter'
 and exists(select 1 from cl360_saas_private.gc_catalog_admin_grant g
 join public.cl360_saas_memberships m on (m.workspace_id,m.user_id)=(g.workspace_id,g.recruiter_id)
 join public.workspace_members wm on (wm.workspace_id,wm.user_id)=(g.workspace_id,g.recruiter_id)
 join public.cl360_saas_workspaces s on s.workspace_id=g.workspace_id join public.workspaces w on w.id=g.workspace_id
 join public.organizations o on o.id=w.organization_id
 where g.workspace_id=p_workspace and g.recruiter_id=auth.uid() and g.enabled and m.role='recruiter' and m.status='active'
 and wm.role='chat_agent' and wm.status='active' and s.status='active' and w.status='active' and o.status='active'),false)
$$;

create or replace function cl360_saas_private.gc_catalog_admin_lock(p_workspace uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not cl360_saas_private.gc_catalog_admin_allowed(p_workspace) then raise exception 'catalog_access_denied' using errcode='42501';end if;
 -- Same workspace lock as ordinary catalog transactions; no alterations to their authorization.
 perform 1 from public.cl360_saas_workspaces s join public.workspaces w on w.id=s.workspace_id
 join public.organizations o on o.id=w.organization_id
 where s.workspace_id=p_workspace and s.status='active' and w.status='active' and o.status='active' for update of s for share of w,o;
 if not found then raise exception 'catalog_access_denied' using errcode='42501';end if;
 perform 1 from cl360_saas_private.gc_catalog_admin_grant g join public.cl360_saas_memberships m on (m.workspace_id,m.user_id)=(g.workspace_id,g.recruiter_id)
 join public.workspace_members wm on (wm.workspace_id,wm.user_id)=(g.workspace_id,g.recruiter_id)
 where g.workspace_id=p_workspace and g.recruiter_id=auth.uid() and g.enabled and m.role='recruiter' and m.status='active'
 and wm.role='chat_agent' and wm.status='active' for share of g,m,wm;
 if not found then raise exception 'catalog_access_denied' using errcode='42501';end if;
end $$;

-- Does not reveal role/member data to any other actor or tenant.
create or replace function public.cl360_gc_catalog_admin_access(p_workspace uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select case when cl360_saas_private.gc_catalog_admin_allowed(p_workspace) then jsonb_build_object('enabled',true,'workspace_id',p_workspace,'actor_id',auth.uid()) else jsonb_build_object('enabled',false) end
$$;
create or replace function public.cl360_gc_catalog_admin_snapshot(p_workspace uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not cl360_saas_private.gc_catalog_admin_allowed(p_workspace) then raise exception 'catalog_access_denied' using errcode='42501';end if;
 return jsonb_build_object('workspace_id',p_workspace,'actor_id',auth.uid(),'vacancies',
 coalesce((select jsonb_agg(to_jsonb(x) order by x.code) from (
 select v.id,v.code,v.title,v.location,v.target,v.status,exists(select 1 from public.cl360_saas_vacancy_recruiters r where r.workspace_id=v.workspace_id and r.vacancy_id=v.id and r.user_id=auth.uid() and r.active) assigned_to_me,
 (select count(*) from public.cl360_saas_applications a where a.workspace_id=v.workspace_id and a.vacancy_id=v.id) applications
 from public.cl360_saas_vacancies v where v.workspace_id=p_workspace) x),'[]'::jsonb));
end $$;

-- Internal assignment helper, caller must already hold the exact catalog lock.
create or replace function cl360_saas_private.gc_catalog_assign_self(p_workspace uuid,p_vacancy uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 perform cl360_saas_private.gc_catalog_admin_lock(p_workspace);
 if not exists(select 1 from public.cl360_saas_vacancies where workspace_id=p_workspace and id=p_vacancy and status='active') then raise exception 'vacancy_unavailable' using errcode='42501';end if;
 insert into public.cl360_saas_vacancy_recruiters as r(workspace_id,vacancy_id,user_id,active,assigned_by) values(p_workspace,p_vacancy,auth.uid(),true,auth.uid())
 on conflict(workspace_id,vacancy_id,user_id) do update set active=true,assigned_by=excluded.assigned_by,updated_at=clock_timestamp() where not r.active;
 if not found then return false;end if;
 insert into public.cl360_saas_vacancy_audit(workspace_id,vacancy_id,actor_user_id,action,details)
 values(p_workspace,p_vacancy,auth.uid(),'assignment',jsonb_build_object('user_id',auth.uid(),'active',true,'source','gc_catalog_admin'));
 return true;
end $$;
create or replace function public.cl360_gc_catalog_admin_assign_self(p_workspace uuid,p_vacancy uuid)
returns boolean language sql security definer set search_path='' as $$ select cl360_saas_private.gc_catalog_assign_self(p_workspace,p_vacancy) $$;

create or replace function cl360_saas_private.gc_catalog_submit(p_workspace uuid,p_code text,p_title text,p_location text,p_target integer)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid;j public.cl360_saas_vacancies%rowtype;v_code text:=upper(btrim(p_code));v_title text:=btrim(p_title);v_zone text:=btrim(p_location);
begin
 perform cl360_saas_private.gc_catalog_admin_lock(p_workspace);
 if v_code is null or v_code!~'^[A-Z0-9_-]{2,32}$' or v_title is null or length(v_title) not between 2 and 120
 or v_zone is null or length(v_zone) not between 2 and 120 or p_target is null or p_target not between 1 and 10000 then raise exception 'catalog_invalid_fields' using errcode='22023';end if;
 select * into j from public.cl360_saas_vacancies v where v.workspace_id=p_workspace and v.code=v_code for update;
 if found then
  if j.title is distinct from v_title or j.location is distinct from v_zone or j.target is distinct from p_target or j.status is distinct from 'active' then
   raise exception 'catalog_existing_conflict' using errcode='22023';
  end if;
  v_id:=j.id;
 else
  insert into public.cl360_saas_vacancies(workspace_id,code,title,location,target,created_by) values(p_workspace,v_code,v_title,v_zone,p_target,auth.uid()) returning cl360_saas_vacancies.id into v_id;
  insert into public.cl360_saas_vacancy_audit(workspace_id,vacancy_id,actor_user_id,action,details)
  values(p_workspace,v_id,auth.uid(),'created',jsonb_build_object('code',v_code,'target',p_target,'source','gc_catalog_admin'));
 end if;
 perform cl360_saas_private.gc_catalog_assign_self(p_workspace,v_id);
 return v_id;
end $$;
create or replace function public.cl360_gc_catalog_admin_create(p_workspace uuid,p_code text,p_title text,p_location text,p_target integer)
returns uuid language plpgsql security definer set search_path='' as $$
begin
 -- Existing source catalogue reserved codes must use the audited batch reconciliation, not ad hoc creation.
 if upper(btrim(p_code)) in ('GC-COTO-LA-CIMA','GC-COTO-MAGNOLIAS','GC-COTO-MONTERO','GC-OBRA-SUTAJ','GC-SERVICIO-COLON')
 then raise exception 'use_catalog_reconciliation' using errcode='22023';end if;
 return cl360_saas_private.gc_catalog_submit(p_workspace,p_code,p_title,p_location,p_target);
end $$;
create or replace function public.cl360_gc_catalog_admin_set_status(p_workspace uuid,p_vacancy uuid,p_status text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 perform cl360_saas_private.gc_catalog_admin_lock(p_workspace);
 if p_status is null or p_status not in ('active','closed') then raise exception 'invalid_vacancy_status' using errcode='22023';end if;
 update public.cl360_saas_vacancies set status=p_status where workspace_id=p_workspace and id=p_vacancy and status<>p_status;
 if not found then return false;end if;
 insert into public.cl360_saas_vacancy_audit(workspace_id,vacancy_id,actor_user_id,action,details)
 values(p_workspace,p_vacancy,auth.uid(),'status',jsonb_build_object('status',p_status,'source','gc_catalog_admin'));
 return true;
end $$;

-- Exactly the 5 source slugs and approved public zone labels (public-jobs adapter).
-- User supplies staffing objectives, never an assumed default. All changes roll back on any conflict.
create or replace function public.cl360_gc_catalog_admin_reconcile(p_workspace uuid,p_targets jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare legacy constant uuid:='c7ab2a78-08e0-4a29-8a3b-fadaf244002f';
 expected constant text[]:=array['coto-la-cima','coto-magnolias','coto-montero','obra-sutaj','servicio-colon'];
 slugs text[];observed text[];item record;v_target integer;v_id uuid;result jsonb:='[]';
begin
 perform cl360_saas_private.gc_catalog_admin_lock(p_workspace);
 perform 1 from public.workspace_members where workspace_id=legacy and user_id=auth.uid() and role in ('owner','admin','manager') and status='active' for share;
 if not found then raise exception 'legacy_catalog_access_denied' using errcode='42501';end if;
 if p_targets is null or jsonb_typeof(p_targets)<>'array' then raise exception 'catalog_targets_required' using errcode='22023';end if;
 if jsonb_array_length(p_targets)<>5 then raise exception 'catalog_targets_required' using errcode='22023';end if;
 if exists(select 1 from jsonb_array_elements(p_targets) v where jsonb_typeof(v)<>'object' or not (v?'slug') or not (v?'target')
 or (v-'slug'-'target')<>'{}'::jsonb or jsonb_typeof(v->'slug')<>'string' or jsonb_typeof(v->'target')<>'number'
 or coalesce(v->>'target','')!~'^[1-9][0-9]{0,4}$')
 then raise exception 'catalog_targets_invalid' using errcode='22023';end if;
 select array_agg(v->>'slug' order by v->>'slug') into slugs from jsonb_array_elements(p_targets) v;
 if slugs is distinct from expected then raise exception 'catalog_targets_mismatch' using errcode='22023';end if;
 -- Row locks stop changing the active source set during this check. Any unexpected active slug or duplicate aborts.
 perform 1 from public.cl360_jobs where workspace_id=legacy for share;
 select array_agg(slug order by slug) into observed from public.cl360_jobs where workspace_id=legacy and status='active';
 if observed is distinct from expected then raise exception 'catalog_source_mismatch' using errcode='22023';end if;
 for item in
 select j.slug,j.title,
 case j.slug when 'coto-la-cima' then 'Miravalle' when 'obra-sutaj' then 'Revolución'
  when 'coto-magnolias' then 'San Agustín' when 'coto-montero' then 'Zona del Parián' when 'servicio-colon' then 'Zona de Colón / Centro Sur' end zone
 from public.cl360_jobs j where j.workspace_id=legacy and j.status='active' order by j.slug
 loop
  select (v->>'target')::integer into v_target from jsonb_array_elements(p_targets) v where v->>'slug'=item.slug;
  if v_target not between 1 and 10000 or item.zone is null then raise exception 'catalog_targets_invalid' using errcode='22023';end if;
  v_id:=cl360_saas_private.gc_catalog_submit(p_workspace,'GC-'||upper(item.slug),item.title,item.zone,v_target);
  result:=result||jsonb_build_array(jsonb_build_object('slug',item.slug,'vacancy_id',v_id));
 end loop;
 select array_agg(slug order by slug) into observed from public.cl360_jobs where workspace_id=legacy and status='active';
 if observed is distinct from expected then raise exception 'catalog_source_mismatch' using errcode='22023';end if;
 return jsonb_build_object('workspace_id',p_workspace,'actor_id',auth.uid(),'mapped',result);
end $$;

revoke all on function cl360_saas_private.gc_catalog_admin_allowed(uuid),cl360_saas_private.gc_catalog_admin_lock(uuid),cl360_saas_private.gc_catalog_assign_self(uuid,uuid),cl360_saas_private.gc_catalog_submit(uuid,text,text,text,integer) from public,anon,authenticated,service_role;
revoke all on function public.cl360_gc_catalog_admin_access(uuid),public.cl360_gc_catalog_admin_snapshot(uuid),public.cl360_gc_catalog_admin_assign_self(uuid,uuid),public.cl360_gc_catalog_admin_create(uuid,text,text,text,integer),public.cl360_gc_catalog_admin_set_status(uuid,uuid,text),public.cl360_gc_catalog_admin_reconcile(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.cl360_gc_catalog_admin_access(uuid),public.cl360_gc_catalog_admin_snapshot(uuid),public.cl360_gc_catalog_admin_assign_self(uuid,uuid),public.cl360_gc_catalog_admin_create(uuid,text,text,text,integer),public.cl360_gc_catalog_admin_set_status(uuid,uuid,text),public.cl360_gc_catalog_admin_reconcile(uuid,jsonb) to authenticated;
commit;
