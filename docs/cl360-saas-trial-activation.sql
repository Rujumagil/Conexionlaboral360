-- Laboratory only. Install after intake, preparation and all current CL360 modules.
begin;
create table public.cl360_saas_trial_access (
 workspace_id uuid primary key references public.cl360_saas_trial_preparation(workspace_id),
 user_id uuid unique not null references public.cl360_saas_trial_preparation(user_id),
 vacancy_id uuid not null,
 activated_by uuid not null references auth.users(id),
 activated_at timestamptz not null,
 expires_at timestamptz not null check(expires_at=activated_at+interval '720 hours'),
 revoked_at timestamptz,
 source text not null check(source in ('operator','automatic')),
 foreign key(workspace_id,vacancy_id) references public.cl360_saas_vacancies(workspace_id,id)
);
alter table public.cl360_saas_trial_access enable row level security;
revoke all on public.cl360_saas_trial_access from public,anon,authenticated,service_role;
grant select on public.cl360_saas_trial_access to service_role;

create or replace function cl360_saas_private.caller_product_role(p_workspace uuid)
returns text language sql stable security definer set search_path='' as $$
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
   and w.status='inactive' and w.workspace_type='client' and t.revoked_at is null and statement_timestamp()<t.expires_at))
$$;
create or replace function cl360_saas_private.lock_recruiter(p_workspace uuid)
returns void language plpgsql security definer set search_path=''
as $$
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
    where t.workspace_id=p_workspace and t.revoked_at is null and clock_timestamp()<t.expires_at)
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
end $$;
create or replace function cl360_saas_private.andy_reminder_consent(p_workspace uuid,p_enabled boolean,p_version integer)
returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare v_actor uuid:=auth.uid();v_old public.cl360_saas_andy_reminder_preferences%rowtype;v_new public.cl360_saas_andy_reminder_preferences%rowtype;v_now timestamptz;
begin
 perform cl360_saas_private.lock_recruiter(p_workspace);
 if p_enabled and exists(select 1 from public.cl360_saas_trial_access where workspace_id=p_workspace)
 then raise exception 'trial_automation_disabled' using errcode='42501'; end if;
 if v_actor is null or p_enabled is null or p_version is null or p_version<0 then raise exception 'invalid_consent' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('cl360-andy-consent:'||p_workspace::text||':'||v_actor::text,0));
 select * into v_old from public.cl360_saas_andy_reminder_preferences where workspace_id=p_workspace and user_id=v_actor for update;
 if coalesce(v_old.version,0)<>p_version then raise exception 'consent_version_conflict' using errcode='40001';end if;
 if coalesce(v_old.enabled,false)=p_enabled then return jsonb_build_object('workspace_id',p_workspace,'recruiter_id',v_actor,'enabled',p_enabled,'version',coalesce(v_old.version,0),'recorded',false);end if;
 v_now:=clock_timestamp();
 insert into public.cl360_saas_andy_reminder_preferences(workspace_id,user_id,enabled,version,updated_at)
 values(p_workspace,v_actor,p_enabled,1,v_now)
 on conflict(workspace_id,user_id) do update set enabled=excluded.enabled,version=public.cl360_saas_andy_reminder_preferences.version+1,updated_at=excluded.updated_at returning * into v_new;
 insert into public.cl360_saas_andy_reminder_consent_events(workspace_id,user_id,version,enabled,occurred_at) values(p_workspace,v_actor,v_new.version,v_new.enabled,v_now);
 return jsonb_build_object('workspace_id',p_workspace,'recruiter_id',v_actor,'enabled',v_new.enabled,'version',v_new.version,'recorded',true);
end $$;

create function cl360_saas_private.activate_trial(p_applicant uuid,a uuid,p_source text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare w_id uuid; v uuid; t public.cl360_saas_trial_access%rowtype;
 job public.cl360_saas_trial_intake%rowtype; start_at timestamptz;
begin
 if a is null or p_source not in ('operator','automatic') or (p_source='automatic' and a is distinct from p_applicant)
 then raise exception 'trial_identity_invalid' using errcode='42501'; end if;
 select p.workspace_id into w_id from public.cl360_saas_trial_preparation p where p.user_id=p_applicant for update;
 if not found then raise exception 'trial_not_prepared' using errcode='42501'; end if;
 select * into t from public.cl360_saas_trial_access where workspace_id=w_id;
 if found then
  return jsonb_build_object('workspace_id',w_id,'activated',false,'expires_at',t.expires_at);
 end if;
 if not exists(select 1 from auth.users u join auth.identities i on i.user_id=u.id
   join public.profiles p on p.id=u.id
   where u.id=p_applicant and u.email_confirmed_at is not null and i.provider='google')
 then raise exception 'trial_identity_unverified' using errcode='42501'; end if;
 perform 1 from public.cl360_saas_workspaces s join public.workspaces w on w.id=s.workspace_id
 join public.organizations o on o.id=w.organization_id
 where s.workspace_id=w_id and s.status='pending' and w.workspace_type='client' and w.status='inactive' and o.status='active'
 for update of s,w for share of o;
 if not found or exists(select 1 from public.workspace_members where workspace_id=w_id)
 or exists(select 1 from public.cl360_saas_memberships where workspace_id=w_id)
 or exists(select 1 from public.cl360_saas_vacancies where workspace_id=w_id)
 or exists(select 1 from public.cl360_saas_invitations where workspace_id=w_id)
 then raise exception 'unexpected_trial_workspace_state' using errcode='23514'; end if;
 select * into strict job from public.cl360_saas_trial_intake where user_id=p_applicant;
 insert into public.workspace_members(workspace_id,user_id,role,status) values(w_id,p_applicant,'viewer','inactive');
 insert into public.cl360_saas_memberships(workspace_id,user_id,role,status) values(w_id,p_applicant,'recruiter','active');
 insert into public.cl360_saas_vacancies(workspace_id,code,title,location,target,status,created_by)
 values(w_id,'PRIMERA',btrim(job.job_title),left(btrim(job.city)||', '||btrim(job.region),120),1,'active',a)
 returning id into v;
 insert into public.cl360_saas_vacancy_recruiters(workspace_id,vacancy_id,user_id,assigned_by)
 values(w_id,v,p_applicant,a);
 insert into public.cl360_saas_vacancy_audit(workspace_id,vacancy_id,actor_user_id,action,details)
 values(w_id,v,a,'created',jsonb_build_object('origin','private_trial','authorization',p_source));
 start_at:=clock_timestamp();
 insert into public.cl360_saas_trial_access(workspace_id,user_id,vacancy_id,activated_by,activated_at,expires_at,source)
 values(w_id,p_applicant,v,a,start_at,start_at+interval '720 hours',p_source);
 update public.cl360_saas_workspaces set status='active' where workspace_id=w_id;
 if not exists(select 1 from public.workspace_members where workspace_id=w_id and user_id=p_applicant and status='inactive')
 or not exists(select 1 from public.workspaces where id=w_id and status='inactive')
 then raise exception 'trial_shared_access_must_remain_inactive' using errcode='23514'; end if;
 return jsonb_build_object('workspace_id',w_id,'activated',true,'expires_at',start_at+interval '720 hours');
end $$;
revoke all on function cl360_saas_private.activate_trial(uuid,uuid,text) from public,anon,authenticated,service_role;

create function public.cl360_saas_activate_trial(p_applicant uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid();
begin
 if coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'aal','') <> 'aal2'
 or a is null or a=p_applicant
 then raise exception 'trial_operator_required' using errcode='42501'; end if;
 perform 1 from public.cl360_saas_platform_operators where user_id=a and active for share;
 if not found then raise exception 'trial_operator_required' using errcode='42501'; end if;
 return cl360_saas_private.activate_trial(p_applicant,a,'operator');
end $$;
revoke all on function public.cl360_saas_activate_trial(uuid) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_activate_trial(uuid) to authenticated;

create function public.cl360_saas_my_trial() returns jsonb
language sql stable security definer set search_path='' as $$
select jsonb_build_object('state',case when t.revoked_at is not null then 'closed'
 when t.expires_at<=statement_timestamp() then 'expired'
 when cl360_saas_private.caller_product_role(t.workspace_id) is not null then 'active' else 'pending' end,
 'expires_at',t.expires_at)
from public.cl360_saas_trial_access t where t.user_id=auth.uid() and public.cl360_saas_trial_google_user();
$$;
revoke all on function public.cl360_saas_my_trial() from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_my_trial() to authenticated;
commit;
