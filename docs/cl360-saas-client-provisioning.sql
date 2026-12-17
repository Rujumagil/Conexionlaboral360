-- CL360 SaaS 1B1: service-only atomic registration of a NEW client.
-- Requires 1A. No production calls are authorized by installing this function.
begin;
create table if not exists public.cl360_saas_provisioning_requests (
 request_id uuid primary key,
 organization_id uuid not null unique references public.organizations(id) on delete restrict,
 workspace_id uuid not null unique references public.cl360_saas_workspaces(workspace_id) on delete restrict,
 organization_name text not null,
 organization_slug text not null,
 workspace_name text not null,
 workspace_slug text not null,
 created_at timestamptz not null default now()
);
alter table public.cl360_saas_provisioning_requests enable row level security;
revoke all on public.cl360_saas_provisioning_requests from public,anon,authenticated,service_role;
grant select,insert on public.cl360_saas_provisioning_requests to service_role;

create or replace function public.cl360_saas_register_client(
 p_request_id uuid, p_organization_name text, p_organization_slug text,
 p_workspace_name text, p_workspace_slug text
) returns jsonb language plpgsql security invoker set search_path=''
as $$
declare
 v_org_name text:=btrim(p_organization_name);
 v_org_slug text:=btrim(p_organization_slug);
 v_ws_name text:=btrim(p_workspace_name);
 v_ws_slug text:=btrim(p_workspace_slug);
 v_prior public.cl360_saas_provisioning_requests%rowtype;
 v_org uuid;
 v_ws uuid;
begin
 if p_request_id is null or v_org_name is null or char_length(v_org_name) not between 2 and 120
  or v_ws_name is null or char_length(v_ws_name) not between 2 and 120
  or v_org_slug is null or char_length(v_org_slug) not between 3 and 63
  or v_ws_slug is null or char_length(v_ws_slug) not between 3 and 63
  or v_org_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
  or v_ws_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
 then raise exception 'invalid_client_registration' using errcode='22023'; end if;

 -- Serializes conflicting retries of the same request; distinct requests
 -- for the same organization slug are still rejected by the parent UNIQUE.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_request_id::text,0));
 select * into v_prior from public.cl360_saas_provisioning_requests where request_id=p_request_id;
 if found then
  if (v_prior.organization_name,v_prior.organization_slug,v_prior.workspace_name,v_prior.workspace_slug)
    is distinct from (v_org_name,v_org_slug,v_ws_name,v_ws_slug)
  then raise exception 'registration_request_payload_mismatch' using errcode='22023'; end if;
  -- Do not reassociate an existing organization, revive access, or add members.
  if not exists(select 1 from public.workspaces w where w.id=v_prior.workspace_id and w.organization_id=v_prior.organization_id)
  then raise exception 'registration_workspace_inconsistent' using errcode='23514'; end if;
  return jsonb_build_object('organization_id',v_prior.organization_id,'workspace_id',v_prior.workspace_id,'created',false);
 end if;

 -- Refuse existing slugs; do not adopt a workspace from other Compás products.
 insert into public.organizations(name,slug,status) values(v_org_name,v_org_slug,'active') returning id into v_org;
 insert into public.workspaces(organization_id,name,slug,business_name,workspace_type,status)
 values(v_org,v_ws_name,v_ws_slug,v_org_name,'client','inactive') returning id into v_ws;
 -- The actual ecosystem may have insert triggers: fail closed if scope/status changed.
 if not exists(select 1 from public.workspaces w where w.id=v_ws and w.organization_id=v_org and w.status='inactive' and w.workspace_type='client')
 then raise exception 'registration_workspace_inconsistent' using errcode='23514'; end if;
 insert into public.cl360_saas_workspaces(workspace_id,status) values(v_ws,'pending');
 insert into public.cl360_saas_provisioning_requests(request_id,organization_id,workspace_id,organization_name,organization_slug,workspace_name,workspace_slug)
 values(p_request_id,v_org,v_ws,v_org_name,v_org_slug,v_ws_name,v_ws_slug);
 return jsonb_build_object('organization_id',v_org,'workspace_id',v_ws,'created',true);
end
$$;
revoke all on function public.cl360_saas_register_client(uuid,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_register_client(uuid,text,text,text,text) to service_role;
commit;
