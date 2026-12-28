-- CL360 staged TOTP + per-workspace legacy access (schema-owner only; no user revocation).
-- Phase A: additive only. Existing product RPCs and policies remain unchanged.
-- Persist voluntary TOTP confirmation and scoped legacy inventory. Mandatory access
-- gates belong exclusively to Phase B after end-to-end QA.
begin;
set local lock_timeout='5s';
set local statement_timeout='30s';

create table cl360_saas_private.mfa_rollout (
 singleton boolean primary key check(singleton),
 enforcement_enabled boolean not null default false
);
alter table cl360_saas_private.mfa_rollout enable row level security;
revoke all on cl360_saas_private.mfa_rollout from public,anon,authenticated,service_role;
insert into cl360_saas_private.mfa_rollout(singleton) values(true);
create table cl360_saas_private.legacy_superadmin_review (
 workspace_id uuid not null references public.cl360_saas_workspaces(workspace_id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 recorded_at timestamptz not null default clock_timestamp(),
 primary key(workspace_id,user_id)
);
alter table cl360_saas_private.legacy_superadmin_review enable row level security;
revoke all on cl360_saas_private.legacy_superadmin_review from public,anon,authenticated,service_role;
-- Existing global super-admins currently pass the shared feature policy even in
-- workspaces without membership. Record the existing CL360 scope only; no
-- new global or new workspace grant. Direction must review this compatibility.
insert into cl360_saas_private.legacy_superadmin_review(workspace_id,user_id)
select s.workspace_id,p.id from public.cl360_saas_workspaces s
cross join public.profiles p join auth.users u on u.id=p.id
where p.platform_role='super_admin' and p.status='active';

create table cl360_saas_private.mfa_grace (
 user_id uuid primary key references auth.users(id) on delete cascade,
 grandfathered_at timestamptz not null default clock_timestamp(),
 enforced_at timestamptz
);
alter table cl360_saas_private.mfa_grace enable row level security;
revoke all on cl360_saas_private.mfa_grace from public,anon,authenticated,service_role;
create table cl360_saas_private.legacy_access_review (
 workspace_id uuid not null,
 user_id uuid not null references auth.users(id) on delete cascade,
 shared_role text not null,
 recorded_at timestamptz not null default clock_timestamp(),
 primary key(workspace_id,user_id),
 foreign key(workspace_id,user_id) references public.workspace_members(workspace_id,user_id) on delete cascade
);
alter table cl360_saas_private.legacy_access_review enable row level security;
revoke all on cl360_saas_private.legacy_access_review from public,anon,authenticated,service_role;

-- Snapshot only existing memberships; never grant privileges to a new role.
insert into cl360_saas_private.legacy_access_review(workspace_id,user_id,shared_role)
select m.workspace_id,m.user_id,m.role::text from public.workspace_members m
join public.cl360_saas_workspaces w on w.workspace_id=m.workspace_id
where m.status='active' and not exists(
 select 1 from public.cl360_saas_memberships a where a.workspace_id=m.workspace_id and a.user_id=m.user_id and a.status='active');

create function cl360_saas_private.mfa_eligible(p_actor uuid)
returns boolean language sql stable security definer set search_path='' as $fn$
 select p_actor is not null and exists(select 1 from auth.users u where u.id=p_actor and u.email_confirmed_at is not null and u.deleted_at is null
 and (u.banned_until is null or u.banned_until<=statement_timestamp())) and (
 exists(select 1 from public.cl360_saas_memberships m join public.cl360_saas_workspaces w on w.workspace_id=m.workspace_id where m.user_id=p_actor and m.status='active' and w.status='active')
 or exists(select 1 from cl360_saas_private.legacy_access_review g join public.workspace_members m using(workspace_id,user_id)
   join public.cl360_saas_workspaces s using(workspace_id) where g.user_id=p_actor and g.shared_role=m.role::text and m.status='active' and s.status='active')
 or exists(select 1 from public.cl360_saas_platform_operators o where o.user_id=p_actor and o.active)
 or exists(select 1 from cl360_saas_private.commercial_owner o where o.user_id=p_actor and o.active)
 or exists(select 1 from public.profiles p where p.id=p_actor and p.platform_role='super_admin' and p.status='active')
 or exists(select 1 from cl360_saas_private.thay_privacy_officers o where o.actor_id=p_actor and o.enabled)
 or exists(select 1 from cl360_saas_private.thay_privacy_delegations d where d.actor_id=p_actor and d.enabled and d.authorized_at<=statement_timestamp() and d.expires_at>statement_timestamp())
 )
$fn$;
revoke all on function cl360_saas_private.mfa_eligible(uuid) from public,anon,authenticated,service_role;
insert into cl360_saas_private.mfa_grace(user_id,enforced_at)
select u.id,case when exists(select 1 from auth.mfa_factors f where f.user_id=u.id and f.status::text='verified' and f.factor_type::text='totp') then clock_timestamp() else null end
from auth.users u where cl360_saas_private.mfa_eligible(u.id);

-- Authority is the live auth.users, sessions and matching verified TOTP record.
-- Merely writing an aal2 JWT claim, a factor ID of another user, or a stale JWT
-- after factor removal must not open any private workspace.
create function cl360_saas_private.mfa_live_state()
returns text language plpgsql stable security definer set search_path='' as $fn$
declare actor uuid:=auth.uid(); claims jsonb:=coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}'::jsonb); s record;
begin
 if not cl360_saas_private.mfa_eligible(actor) then return 'denied'; end if;
 select x.aal::text aal,x.factor_id into s from auth.sessions x
 where x.id::text=claims->>'session_id' and x.user_id=actor and x.oauth_client_id is null and (x.not_after is null or x.not_after>statement_timestamp());
 if not found or s.aal is null or s.aal is distinct from claims->>'aal' then return 'denied'; end if;
 if s.aal='aal2' and exists(select 1 from auth.mfa_factors f where f.id=s.factor_id and f.user_id=actor
  and f.status::text='verified' and f.factor_type::text='totp') then return 'verified'; end if;
 if s.aal not in ('aal1','aal2') then return 'denied'; end if;
 if exists(select 1 from auth.mfa_factors f where f.user_id=actor and f.status::text='verified' and f.factor_type::text='totp') then return 'challenge'; end if;
 if s.aal='aal2' then return 'denied'; end if;
 if exists(select 1 from cl360_saas_private.mfa_grace g where g.user_id=actor and g.enforced_at is null) then return 'legacy_grace'; end if;
 if exists(select 1 from cl360_saas_private.mfa_grace g where g.user_id=actor and g.enforced_at is not null) then return 'recovery_required'; end if;
 return 'enroll';
end $fn$;
revoke all on function cl360_saas_private.mfa_live_state() from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.mfa_live_state() to authenticated;
create function cl360_saas_private.mfa_session_permitted() returns boolean
language sql stable security definer set search_path='' as $fn$
 select cl360_saas_private.mfa_live_state()='legacy_grace' or (
 cl360_saas_private.mfa_live_state()='verified' and exists(select 1 from cl360_saas_private.mfa_grace g where g.user_id=auth.uid() and g.enforced_at is not null))
$fn$;
revoke all on function cl360_saas_private.mfa_session_permitted() from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.mfa_session_permitted() to authenticated;

-- Actual verification permanently closes prior grace. No password/code/seed is stored.
-- A new user is already MFA-required, even if their authenticator is later removed.
create function cl360_saas_private.confirm_mfa()
returns boolean language plpgsql security definer set search_path='' as $fn$
declare actor uuid:=auth.uid(); claims jsonb:=coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}'::jsonb); factor uuid;
begin
 if cl360_saas_private.mfa_live_state()<>'verified' then raise exception 'cl360_mfa_required' using errcode='42501'; end if;
 select s.factor_id into factor from auth.sessions s where s.id::text=claims->>'session_id' and s.user_id=actor 
 and s.oauth_client_id is null and s.aal::text='aal2' and (s.not_after is null or s.not_after>clock_timestamp()) for share;
 if not found or factor is null then raise exception 'cl360_mfa_required' using errcode='42501'; end if;
 perform 1 from auth.mfa_factors f where f.id=factor and f.user_id=actor and f.status::text='verified' and f.factor_type::text='totp' for share;
 if not found then raise exception 'cl360_mfa_required' using errcode='42501'; end if;
 insert into cl360_saas_private.mfa_grace(user_id,enforced_at) values(actor,clock_timestamp())
 on conflict(user_id) do update set enforced_at=coalesce(cl360_saas_private.mfa_grace.enforced_at,excluded.enforced_at);
 return true;
end $fn$;
revoke all on function cl360_saas_private.confirm_mfa() from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.confirm_mfa() to authenticated;
create function public.cl360_saas_mfa_status() returns text language sql stable security invoker set search_path='' as $fn$
 select cl360_saas_private.mfa_live_state()
$fn$;
create function public.cl360_saas_confirm_mfa() returns boolean language sql security invoker set search_path='' as $fn$
 select cl360_saas_private.confirm_mfa()
$fn$;
revoke all on function public.cl360_saas_mfa_status(),public.cl360_saas_confirm_mfa() from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_mfa_status(),public.cl360_saas_confirm_mfa() to authenticated;

-- Restricts only CL360 scope. Other shared workspace rows remain untouched.
-- Existing approved legacy roles are preserved as reviewed inventory, but new
-- shared-only membership cannot enter CL360's direct data access by itself.
create function cl360_saas_private.legacy_workspace_session_permitted(p_workspace uuid)
returns boolean language sql stable security definer set search_path='' as $fn$
 select case when p_workspace is null then false
 when not exists(select 1 from public.cl360_saas_workspaces s where s.workspace_id=p_workspace) then true
 else exists(select 1 from public.cl360_saas_workspaces s where s.workspace_id=p_workspace and s.status='active') and cl360_saas_private.mfa_session_permitted() and (
 exists(select 1 from public.cl360_saas_memberships a where a.workspace_id=p_workspace and a.user_id=auth.uid() and a.status='active')
 or exists(select 1 from cl360_saas_private.legacy_access_review g join public.workspace_members m using(workspace_id,user_id)
 where g.workspace_id=p_workspace and g.user_id=auth.uid() and g.shared_role=m.role::text and m.status='active')
 or exists(select 1 from cl360_saas_private.legacy_superadmin_review g join public.profiles p on p.id=g.user_id
   where g.workspace_id=p_workspace and g.user_id=auth.uid() and p.platform_role='super_admin' and p.status='active'))
 end
$fn$;
revoke all on function cl360_saas_private.legacy_workspace_session_permitted(uuid) from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.legacy_workspace_session_permitted(uuid) to authenticated;

-- Audit reports totals only; existing Dirección authorization cannot be expanded
-- by this function, and it grants no data access or legacy approval action.
create function cl360_saas_private.legacy_access_summary()
returns jsonb language plpgsql stable security definer set search_path='' as $fn$
begin
 if cl360_saas_private.commercial_owner_state() is distinct from 'authorized' then raise exception 'commercial_owner_required' using errcode='42501'; end if;
 return jsonb_build_object(
 'mfa_grace_remaining',(select count(*) from cl360_saas_private.mfa_grace g where g.enforced_at is null and cl360_saas_private.mfa_eligible(g.user_id)),
 'implicit_superadmin_scopes', (select count(*) from cl360_saas_private.legacy_superadmin_review g join public.profiles p on p.id=g.user_id and p.status='active' and p.platform_role='super_admin'),
 'roles',coalesce((select jsonb_agg(to_jsonb(x) order by x.workspace,x.shared_role) from (
   select w.name workspace,m.role::text shared_role,count(*) active_shared,
    count(*) filter(where exists(select 1 from public.cl360_saas_memberships a where a.workspace_id=m.workspace_id and a.user_id=m.user_id and a.status='active')) product,
    count(*) filter(where exists(select 1 from cl360_saas_private.legacy_access_review g where g.workspace_id=m.workspace_id and g.user_id=m.user_id and g.shared_role=m.role::text)) grandfathered,
    count(*) filter(where exists(select 1 from auth.mfa_factors f where f.user_id=m.user_id and f.status::text='verified' and f.factor_type::text='totp')) verified_totp
   from public.workspace_members m join public.cl360_saas_workspaces s using(workspace_id)
   join public.workspaces w on w.id=s.workspace_id where m.status='active'
   group by w.id,w.name,m.role
 ) x),'[]'::jsonb));
end $fn$;
create function public.cl360_saas_legacy_access_summary()
returns jsonb language sql stable security invoker set search_path='' as $fn$
 select cl360_saas_private.legacy_access_summary()
$fn$;
revoke all on function cl360_saas_private.legacy_access_summary(),public.cl360_saas_legacy_access_summary() from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.legacy_access_summary(),public.cl360_saas_legacy_access_summary() to authenticated;

create function cl360_saas_private.mfa_rollout_state()
returns text language sql stable security definer set search_path='' as $fn$
 select case when exists(select 1 from cl360_saas_private.mfa_rollout where singleton and enforcement_enabled) then 'enforced' else 'enrollment' end where cl360_saas_private.mfa_eligible(auth.uid())
$fn$;
create function public.cl360_saas_mfa_rollout_state() returns text language sql stable security invoker set search_path='' as $fn$
 select cl360_saas_private.mfa_rollout_state()
$fn$;
revoke all on function cl360_saas_private.mfa_rollout_state(),public.cl360_saas_mfa_rollout_state() from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.mfa_rollout_state(),public.cl360_saas_mfa_rollout_state() to authenticated;

commit;
