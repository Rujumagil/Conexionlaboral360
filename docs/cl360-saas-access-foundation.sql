-- CL360 SaaS 1A. Additive authorization catalog; no changes to existing pilot.
-- Apply only as trusted schema owner after isolated QA and production review.
begin;
create schema if not exists cl360_saas_private;
revoke all on schema cl360_saas_private from public, anon, authenticated;
grant usage on schema cl360_saas_private to authenticated;

create table if not exists public.cl360_saas_workspaces (
 workspace_id uuid primary key references public.workspaces(id) on delete cascade,
 status text not null default 'pending' check (status in ('pending','active','suspended')),
 created_at timestamptz not null default now()
);
create table if not exists public.cl360_saas_memberships (
 workspace_id uuid not null references public.cl360_saas_workspaces(workspace_id) on delete cascade,
 user_id uuid not null,
 role text not null check (role in ('owner','admin','supervisor','recruiter','collaborator')),
 status text not null default 'inactive' check (status in ('active','inactive')),
 created_at timestamptz not null default now(),
 primary key (workspace_id,user_id),
 foreign key (workspace_id,user_id) references public.workspace_members(workspace_id,user_id) on delete cascade
);
create index if not exists cl360_saas_memberships_user_idx on public.cl360_saas_memberships(user_id,workspace_id);
alter table public.cl360_saas_workspaces enable row level security;
alter table public.cl360_saas_memberships enable row level security;

-- No client-side activation, assignment, or modification, including product owners.
revoke all on public.cl360_saas_workspaces,public.cl360_saas_memberships from public,anon,authenticated,service_role;
grant select,insert,update,delete on public.cl360_saas_workspaces,public.cl360_saas_memberships to service_role;
grant select on public.cl360_saas_memberships to authenticated;

-- Private, narrowly scoped definer to avoid RLS recursion while checking
-- shared authorization catalogs that are not uniformly visible to app roles.
-- Only the caller's own role can be returned; no caller-supplied user id.
create or replace function cl360_saas_private.caller_product_role(p_workspace uuid)
returns text language sql stable security definer set search_path = ''
as $$
 select a.role
 from public.cl360_saas_memberships a
 join public.cl360_saas_workspaces s on s.workspace_id=a.workspace_id
 join public.workspace_members m on m.workspace_id=a.workspace_id and m.user_id=a.user_id
 join public.workspaces w on w.id=a.workspace_id
 where a.workspace_id=p_workspace
 and a.user_id=(select auth.uid())
 and a.status='active' and s.status='active'
 and m.status='active' and w.status='active'
$$;
revoke all on function cl360_saas_private.caller_product_role(uuid) from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.caller_product_role(uuid) to authenticated;

-- Explicit activation preserves supervisors who only had access to vacancy aggregates.
create table if not exists public.cl360_saas_supervisor_activation (
 workspace_id uuid not null,
 user_id uuid not null,
 enabled boolean not null default false,
 primary key(workspace_id,user_id),
 foreign key(workspace_id,user_id) references public.cl360_saas_memberships(workspace_id,user_id) on delete cascade
);
alter table public.cl360_saas_supervisor_activation enable row level security;
revoke all on public.cl360_saas_supervisor_activation from public,anon,authenticated,service_role;
grant select,insert,update,delete on public.cl360_saas_supervisor_activation to service_role;

drop policy if exists cl360_saas_memberships_own_active on public.cl360_saas_memberships;
create policy cl360_saas_memberships_own_active
 on public.cl360_saas_memberships for select to authenticated
 using (user_id=(select auth.uid()) and cl360_saas_private.caller_product_role(workspace_id) is not null);
-- cl360_saas_workspaces intentionally has no client policy or grant.
commit;
