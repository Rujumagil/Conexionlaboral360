-- CL360 control plane only; never grants a recruitment or shared product role.
begin;
create table if not exists public.cl360_saas_platform_operators (
 user_id uuid primary key references auth.users(id) on delete cascade,
 active boolean not null default false
);
create table if not exists public.cl360_saas_platform_access_events (
 id bigint generated always as identity primary key,
 actor_id uuid not null,
 workspace_id uuid not null,
 previous_status text not null,
 next_status text not null,
 occurred_at timestamptz not null default now()
);
alter table public.cl360_saas_platform_operators enable row level security;
alter table public.cl360_saas_platform_access_events enable row level security;
revoke all on public.cl360_saas_platform_operators,public.cl360_saas_platform_access_events from public,anon,authenticated,service_role;
grant select,insert,update on public.cl360_saas_platform_operators to service_role;
grant select on public.cl360_saas_platform_access_events to service_role;

create or replace function cl360_saas_private.platform_companies(p_after uuid)
returns jsonb language plpgsql security definer stable set search_path='' as $$
declare a uuid:=auth.uid();
begin
 if not exists(select 1 from public.cl360_saas_platform_operators where user_id=a and active)
 then raise exception 'platform_access_denied' using errcode='42501'; end if;
 return (select coalesce(jsonb_agg(to_jsonb(x) order by x.workspace_id),'[]'::jsonb) from (
  select s.workspace_id,o.name as company,w.name as workspace,s.status,
   (o.status='active' and w.status='active' and w.workspace_type='client') as available
  from public.cl360_saas_workspaces s join public.workspaces w on w.id=s.workspace_id
  join public.organizations o on o.id=w.organization_id
  where w.workspace_type='client' and (p_after is null or s.workspace_id>p_after)
  order by s.workspace_id limit 50
 ) x);
end $$;
create or replace function cl360_saas_private.platform_set_availability(p_workspace uuid,p_expected text,p_next text)
returns text language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); prev text; org_status text; ws_status text; ws_type text;
begin
 -- Serialize against operator revocation and concurrent product-state changes.
 perform 1 from public.cl360_saas_platform_operators where user_id=a and active for share;
 if not found then raise exception 'platform_access_denied' using errcode='42501'; end if;
 if p_workspace is null or p_expected is null or p_next is null
  or p_expected not in ('active','suspended') or p_next not in ('active','suspended')
  or p_expected=p_next then raise exception 'invalid_transition' using errcode='22023'; end if;
 select s.status,o.status,w.status,w.workspace_type into prev,org_status,ws_status,ws_type
 from public.cl360_saas_workspaces s join public.workspaces w on w.id=s.workspace_id
 join public.organizations o on o.id=w.organization_id
 where s.workspace_id=p_workspace for update of s for share of o,w;
 if not found or ws_type is distinct from 'client' then raise exception 'workspace_unavailable' using errcode='42501'; end if;
 if prev is distinct from p_expected then raise exception 'stale_platform_status' using errcode='40001'; end if;
 if p_next='active' and (org_status is distinct from 'active' or ws_status is distinct from 'active')
 then raise exception 'workspace_unavailable' using errcode='42501'; end if;
 update public.cl360_saas_workspaces set status=p_next where workspace_id=p_workspace;
 insert into public.cl360_saas_platform_access_events(actor_id,workspace_id,previous_status,next_status)
 values(a,p_workspace,prev,p_next);
 return p_next;
end $$;
create or replace function public.cl360_saas_platform_companies(p_after uuid default null)
returns jsonb language sql security invoker stable set search_path='' as $$ select cl360_saas_private.platform_companies(p_after) $$;
create or replace function public.cl360_saas_platform_set_availability(p_workspace uuid,p_expected text,p_next text)
returns text language sql security invoker set search_path='' as $$ select cl360_saas_private.platform_set_availability(p_workspace,p_expected,p_next) $$;
revoke all on function cl360_saas_private.platform_companies(uuid),cl360_saas_private.platform_set_availability(uuid,text,text),public.cl360_saas_platform_companies(uuid),public.cl360_saas_platform_set_availability(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.platform_companies(uuid),cl360_saas_private.platform_set_availability(uuid,text,text),public.cl360_saas_platform_companies(uuid),public.cl360_saas_platform_set_availability(uuid,text,text) to authenticated;
commit;
