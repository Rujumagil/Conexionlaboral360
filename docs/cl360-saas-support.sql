-- Time-bounded CL360 support using an existing, named account. No ATS data.
begin;
create table if not exists public.cl360_saas_support_contacts (
 workspace_id uuid primary key references public.cl360_saas_workspaces(workspace_id) on delete restrict,
 operator_id uuid not null references public.cl360_saas_platform_operators(user_id) on delete restrict
);
create table if not exists public.cl360_saas_support_grants (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.cl360_saas_workspaces(workspace_id) on delete restrict,
 requester_id uuid not null,
 operator_id uuid not null,
 reason text not null check (reason in ('access','permissions','configuration')),
 created_at timestamptz not null default clock_timestamp(),
 valid_until timestamptz not null,
 revoked_at timestamptz,
 check (requester_id<>operator_id)
);
create table if not exists public.cl360_saas_support_events (
 id bigint generated always as identity primary key,
 grant_id uuid not null references public.cl360_saas_support_grants(id) on delete restrict,
 actor_id uuid not null,
 action text not null check(action in ('authorize','read','revoke')),
 occurred_at timestamptz not null default clock_timestamp()
);
alter table public.cl360_saas_support_contacts enable row level security;
alter table public.cl360_saas_support_grants enable row level security;
alter table public.cl360_saas_support_events enable row level security;
revoke all on public.cl360_saas_support_contacts,public.cl360_saas_support_grants,public.cl360_saas_support_events from public,anon,authenticated,service_role;
grant select,insert,update,delete on public.cl360_saas_support_contacts to service_role;
grant select on public.cl360_saas_support_grants,public.cl360_saas_support_events to service_role;

create or replace function cl360_saas_private.support_request(p_workspace uuid,p_reason text)
returns uuid language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); configured uuid; ticket uuid;
begin
 if a is null or cl360_saas_private.caller_product_role(p_workspace) is distinct from 'supervisor'
 then raise exception 'support_authorization_denied' using errcode='42501'; end if;
 if p_reason is null or p_reason not in ('access','permissions','configuration')
 then raise exception 'invalid_support_category' using errcode='22023'; end if;
 select c.operator_id into configured from public.cl360_saas_support_contacts c
 join public.cl360_saas_platform_operators o on o.user_id=c.operator_id and o.active
 join public.workspaces w on w.id=c.workspace_id and w.workspace_type='client' and w.status='active'
 join public.organizations org on org.id=w.organization_id and org.status='active'
 join public.cl360_saas_workspaces s on s.workspace_id=w.id and s.status='active'
 join public.cl360_saas_memberships m on m.workspace_id=w.id and m.user_id=a and m.role='supervisor' and m.status='active'
 join public.workspace_members wm on wm.workspace_id=w.id and wm.user_id=a and wm.status='active'
 where c.workspace_id=p_workspace for share of c,o,w,org,s,m,wm;
 if configured is null or configured=a then raise exception 'support_authorization_denied' using errcode='42501'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('cl360_support:'||p_workspace,0));
 select g.id into ticket from public.cl360_saas_support_grants g where g.workspace_id=p_workspace
 and g.operator_id=configured and g.requester_id=a and g.reason=p_reason
 and g.revoked_at is null and g.valid_until>clock_timestamp() order by g.created_at desc limit 1;
 if ticket is not null then return ticket; end if;
 insert into public.cl360_saas_support_grants(workspace_id,requester_id,operator_id,reason,valid_until)
 values(p_workspace,a,configured,p_reason,clock_timestamp()+interval '30 minutes') returning id into ticket;
 insert into public.cl360_saas_support_events(grant_id,actor_id,action) values(ticket,a,'authorize');
 return ticket;
end $$;

-- Show only the caller's own grants or grants of a workspace they coordinate.
-- Logs and candidate data are never returned; historical rows remain for audit.
create or replace function cl360_saas_private.support_feed()
returns jsonb language plpgsql security definer stable set search_path='' as $$
declare a uuid:=auth.uid(); is_operator boolean; v_companies jsonb;
begin
 if a is null then raise exception 'support_denied' using errcode='42501'; end if;
 select exists(select 1 from public.cl360_saas_platform_operators where user_id=a and active) into is_operator;
 select coalesce(jsonb_agg(to_jsonb(t) order by t.name),'[]'::jsonb) into v_companies from (
  select w.id,w.name from public.cl360_saas_support_contacts c
  join public.cl360_saas_platform_operators o on o.user_id=c.operator_id and o.active and o.user_id<>a
  join public.workspaces w on w.id=c.workspace_id and w.status='active' and w.workspace_type='client'
  join public.organizations org on org.id=w.organization_id and org.status='active'
  where cl360_saas_private.caller_product_role(w.id)='supervisor' order by w.name,w.id limit 50
 ) t;
 if not is_operator and jsonb_array_length(v_companies)=0 then raise exception 'support_denied' using errcode='42501'; end if;
 return jsonb_build_object('companies',v_companies,'tickets',(select coalesce(jsonb_agg(to_jsonb(t) order by t.valid_until desc,t.id),'[]'::jsonb) from (
  select g.id,w.name,g.reason,g.valid_until,g.revoked_at is not null as revoked,
   g.revoked_at is null and g.valid_until>statement_timestamp() and am.user_id is not null and wm.user_id is not null as usable,
   is_operator and g.operator_id=a and g.requester_id<>a as operator,
   cl360_saas_private.caller_product_role(g.workspace_id)='supervisor' as coordinator
  from public.cl360_saas_support_grants g
  join public.cl360_saas_support_contacts c on c.workspace_id=g.workspace_id and c.operator_id=g.operator_id
  join public.cl360_saas_platform_operators op on op.user_id=g.operator_id and op.active
  join public.cl360_saas_workspaces s on s.workspace_id=g.workspace_id and s.status='active'
  join public.workspaces w on w.id=g.workspace_id and w.status='active' and w.workspace_type='client'
  join public.organizations org on org.id=w.organization_id and org.status='active'
  left join public.cl360_saas_memberships am on am.workspace_id=g.workspace_id and am.user_id=g.requester_id and am.role='supervisor' and am.status='active'
  left join public.workspace_members wm on wm.workspace_id=g.workspace_id and wm.user_id=g.requester_id and wm.status='active'
  where (is_operator and g.operator_id=a)
  or (cl360_saas_private.caller_product_role(g.workspace_id)='supervisor')
  order by g.valid_until desc,g.id limit 50
 ) t));
end $$;

create or replace function cl360_saas_private.support_read_access(p_ticket uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); g public.cl360_saas_support_grants%rowtype; result jsonb;
begin
 if a is null then raise exception 'support_denied' using errcode='42501'; end if;
 select v.* into g from public.cl360_saas_support_grants v
 join public.cl360_saas_support_contacts c on c.workspace_id=v.workspace_id and c.operator_id=a
 join public.cl360_saas_platform_operators o on o.user_id=a and o.active
 join public.cl360_saas_workspaces s on s.workspace_id=v.workspace_id and s.status='active'
 join public.workspaces w on w.id=v.workspace_id and w.status='active' and w.workspace_type='client'
 join public.organizations org on org.id=w.organization_id and org.status='active'
 join public.cl360_saas_memberships am on am.workspace_id=v.workspace_id and am.user_id=v.requester_id and am.role='supervisor' and am.status='active'
 join public.workspace_members wm on wm.workspace_id=v.workspace_id and wm.user_id=v.requester_id and wm.status='active'
 where v.id=p_ticket and v.operator_id=a and v.requester_id<>a and v.revoked_at is null and v.valid_until>clock_timestamp()
 for share of v,c,o,s,w,org,am,wm;
 if not found or g.valid_until<=clock_timestamp() then raise exception 'support_denied' using errcode='42501'; end if;
 result:=(
 select jsonb_build_object('workspace',w.name,'available',true,'valid_until',g.valid_until,
 'recruiters_active',count(*) filter (where m.role='recruiter' and shared.user_id is not null),
 'coordinators_active',count(*) filter (where m.role='supervisor' and shared.user_id is not null))
 from public.workspaces w left join public.cl360_saas_memberships m on m.workspace_id=w.id and m.status='active'
 left join public.workspace_members shared on shared.workspace_id=m.workspace_id and shared.user_id=m.user_id and shared.status='active'
 where w.id=g.workspace_id group by w.id,w.name);
 insert into public.cl360_saas_support_events(grant_id,actor_id,action) values(g.id,a,'read');
 return result;
end $$;

create or replace function cl360_saas_private.support_revoke(p_ticket uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); g public.cl360_saas_support_grants%rowtype;
begin
 select * into g from public.cl360_saas_support_grants where id=p_ticket for update;
 if not found or a is null or cl360_saas_private.caller_product_role(g.workspace_id) is distinct from 'supervisor'
 then raise exception 'support_denied' using errcode='42501'; end if;
 if g.revoked_at is not null then return true; end if;
 update public.cl360_saas_support_grants set revoked_at=clock_timestamp() where id=g.id;
 insert into public.cl360_saas_support_events(grant_id,actor_id,action) values(g.id,a,'revoke');
 return true;
end $$;
create or replace function public.cl360_saas_support_request(p_workspace uuid,p_reason text)
returns uuid language sql security invoker set search_path='' as $$ select cl360_saas_private.support_request(p_workspace,p_reason) $$;
create or replace function public.cl360_saas_support_feed()
returns jsonb language sql stable security invoker set search_path='' as $$ select cl360_saas_private.support_feed() $$;
create or replace function public.cl360_saas_support_read_access(p_ticket uuid)
returns jsonb language sql security invoker set search_path='' as $$ select cl360_saas_private.support_read_access(p_ticket) $$;
create or replace function public.cl360_saas_support_revoke(p_ticket uuid)
returns boolean language sql security invoker set search_path='' as $$ select cl360_saas_private.support_revoke(p_ticket) $$;
revoke all on function cl360_saas_private.support_request(uuid,text),cl360_saas_private.support_feed(),cl360_saas_private.support_read_access(uuid),cl360_saas_private.support_revoke(uuid),public.cl360_saas_support_request(uuid,text),public.cl360_saas_support_feed(),public.cl360_saas_support_read_access(uuid),public.cl360_saas_support_revoke(uuid) from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.support_request(uuid,text),cl360_saas_private.support_feed(),cl360_saas_private.support_read_access(uuid),cl360_saas_private.support_revoke(uuid),public.cl360_saas_support_request(uuid,text),public.cl360_saas_support_feed(),public.cl360_saas_support_read_access(uuid),public.cl360_saas_support_revoke(uuid) to authenticated;
commit;
