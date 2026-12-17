-- CL360 SaaS 1C — authorized workspace directory and team management.
-- Requires 1A, 1B1, 1B2. No changes to existing CRM routes or candidate policies.
begin;
create table if not exists public.cl360_saas_team_audit (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.cl360_saas_workspaces(workspace_id) on delete restrict,
 actor_user_id uuid not null,
 action text not null check (action in ('suspend_member','revoke_invitation')),
 target_id uuid not null,
 created_at timestamptz not null default now()
);
alter table public.cl360_saas_team_audit enable row level security;
revoke all on public.cl360_saas_team_audit from public,anon,authenticated,service_role;
grant select on public.cl360_saas_team_audit to service_role;

create or replace function cl360_saas_private.my_workspaces()
returns jsonb language sql stable security definer set search_path=''
as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',w.id,'name',w.name,'organization',o.name,'role',m.role) order by o.name,w.name,w.id),'[]'::jsonb)
 from public.cl360_saas_memberships m
 join public.workspaces w on w.id=m.workspace_id
 join public.organizations o on o.id=w.organization_id
 where m.user_id=(select auth.uid()) and cl360_saas_private.caller_product_role(w.id) is not null
$$;

create or replace function cl360_saas_private.team_snapshot(p_workspace uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_role text:=cl360_saas_private.caller_product_role(p_workspace);
begin
 if v_role is null or v_role not in ('owner','admin') then raise exception 'team_access_denied' using errcode='42501'; end if;
 return jsonb_build_object(
 'workspace_id',p_workspace,'role',v_role,
 'members_total',(select count(*) from public.cl360_saas_memberships where workspace_id=p_workspace),
 'members',coalesce((select jsonb_agg(to_jsonb(x) order by x.name,x.id) from (
  select m.user_id id,coalesce(nullif(btrim(p.display_name),''),nullif(btrim(p.full_name),''),'Usuario sin nombre') name,
  m.role,case when m.status='active' and wm.status='active' then 'active' else 'inactive' end status,
  (m.status='active' and wm.status='active' and m.user_id<>auth.uid() and m.role in ('supervisor','recruiter','collaborator')) can_suspend
  from public.cl360_saas_memberships m join public.workspace_members wm using(workspace_id,user_id)
  left join public.profiles p on p.id=m.user_id
  where m.workspace_id=p_workspace order by name,m.user_id limit 200
 ) x),'[]'::jsonb),
 'invitations_total',(select count(*) from public.cl360_saas_invitations where workspace_id=p_workspace and status='pending' and expires_at>now()),
 'invitations',coalesce((select jsonb_agg(to_jsonb(x) order by x.expires_at,x.id) from (
  select i.id,i.email,i.role,i.expires_at,(i.role in ('supervisor','recruiter','collaborator')) can_revoke
  from public.cl360_saas_invitations i where i.workspace_id=p_workspace and i.status='pending' and i.expires_at>now()
  order by i.expires_at,i.id limit 200
 ) x),'[]'::jsonb));
end $$;

-- Serialize company administration with activation/invitation acceptance;
-- verify live actor membership and lock the relevant parent rows.
create or replace function cl360_saas_private.lock_team_admin(p_workspace uuid)
returns void language plpgsql security definer set search_path=''
as $$
begin
 perform 1 from public.cl360_saas_workspaces s join public.workspaces w on w.id=s.workspace_id
 join public.organizations o on o.id=w.organization_id
 where s.workspace_id=p_workspace and s.status='active' and w.status='active' and o.status='active'
 for update of s for share of w,o;
 if not found then raise exception 'team_access_denied' using errcode='42501'; end if;
 perform 1 from public.cl360_saas_memberships m join public.workspace_members wm using(workspace_id,user_id)
 where m.workspace_id=p_workspace and m.user_id=auth.uid() and m.status='active'
 and wm.status='active' and m.role in ('owner','admin') for share of m,wm;
 if not found then raise exception 'team_access_denied' using errcode='42501'; end if;
end $$;

create or replace function cl360_saas_private.suspend_member(p_workspace uuid,p_target uuid)
returns boolean language plpgsql security definer set search_path=''
as $$
begin
 perform cl360_saas_private.lock_team_admin(p_workspace);
 if p_target is null or p_target=auth.uid() then raise exception 'team_action_denied' using errcode='42501'; end if;
 update public.cl360_saas_memberships set status='inactive'
 where workspace_id=p_workspace and user_id=p_target and status='active' and role in ('supervisor','recruiter','collaborator');
 if not found then return false; end if;
 insert into public.cl360_saas_team_audit(workspace_id,actor_user_id,action,target_id) values(p_workspace,auth.uid(),'suspend_member',p_target);
 return true;
end $$;
create or replace function cl360_saas_private.revoke_team_invite(p_workspace uuid,p_invitation uuid)
returns boolean language plpgsql security definer set search_path=''
as $$
begin
 perform cl360_saas_private.lock_team_admin(p_workspace);
 update public.cl360_saas_invitations set status='revoked'
 where workspace_id=p_workspace and id=p_invitation and status='pending' and expires_at>clock_timestamp()
 and role in ('supervisor','recruiter','collaborator');
 if not found then return false; end if;
 insert into public.cl360_saas_team_audit(workspace_id,actor_user_id,action,target_id) values(p_workspace,auth.uid(),'revoke_invitation',p_invitation);
 return true;
end $$;

revoke all on function cl360_saas_private.lock_team_admin(uuid) from public,anon,authenticated,service_role;
revoke all on function cl360_saas_private.my_workspaces(),cl360_saas_private.team_snapshot(uuid),cl360_saas_private.suspend_member(uuid,uuid),cl360_saas_private.revoke_team_invite(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.my_workspaces(),cl360_saas_private.team_snapshot(uuid),cl360_saas_private.suspend_member(uuid,uuid),cl360_saas_private.revoke_team_invite(uuid,uuid) to authenticated;
create or replace function public.cl360_saas_my_workspaces() returns jsonb language sql stable security invoker set search_path='' as $$ select cl360_saas_private.my_workspaces() $$;
create or replace function public.cl360_saas_team_snapshot(p_workspace uuid) returns jsonb language sql stable security invoker set search_path='' as $$ select cl360_saas_private.team_snapshot(p_workspace) $$;
create or replace function public.cl360_saas_suspend_member(p_workspace uuid,p_target uuid) returns boolean language sql security invoker set search_path='' as $$ select cl360_saas_private.suspend_member(p_workspace,p_target) $$;
create or replace function public.cl360_saas_revoke_team_invite(p_workspace uuid,p_invitation uuid) returns boolean language sql security invoker set search_path='' as $$ select cl360_saas_private.revoke_team_invite(p_workspace,p_invitation) $$;
revoke all on function public.cl360_saas_my_workspaces(),public.cl360_saas_team_snapshot(uuid),public.cl360_saas_suspend_member(uuid,uuid),public.cl360_saas_revoke_team_invite(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_my_workspaces(),public.cl360_saas_team_snapshot(uuid),public.cl360_saas_suspend_member(uuid,uuid),public.cl360_saas_revoke_team_invite(uuid,uuid) to authenticated;
commit;
