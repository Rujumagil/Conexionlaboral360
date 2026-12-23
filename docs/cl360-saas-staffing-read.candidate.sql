-- LOCAL REVIEW ONLY. Not a migration or deploy command. Do not seed/activate until approval.
begin;
create table cl360_saas_private.staffing_snapshots(
 workspace_id uuid not null,
 id uuid not null default gen_random_uuid(),
 revision integer not null check(revision>0),
 source_label text not null check(length(source_label) between 1 and 120),
 received_at timestamptz not null,
 effective_date date,
 created_at timestamptz not null default statement_timestamp(),
 primary key(workspace_id,id),
 unique(workspace_id,revision)
);
create table cl360_saas_private.staffing_snapshot_services(
 workspace_id uuid not null,
 snapshot_id uuid not null,
 service_key text not null check(service_key ~ '^[A-Z0-9]+(-[A-Z0-9]+)*$'),
 name text not null check(length(btrim(name)) between 1 and 120),
 zone_source text not null check(zone_source in ('workbook','owner_confirmation_2026_12_23')),
 broad_zone text check(broad_zone is null or length(btrim(broad_zone)) between 2 and 120),
 authorized_count integer not null check(authorized_count>=0),
 covered_count integer not null check(covered_count>=0),
 open_day integer not null check(open_day>=0),
 open_night integer not null check(open_night>=0),
 canonical_vacancy_id uuid,
 primary key(workspace_id,snapshot_id,service_key),
 unique(workspace_id,snapshot_id,canonical_vacancy_id),
 foreign key(workspace_id,snapshot_id) references cl360_saas_private.staffing_snapshots(workspace_id,id) on delete restrict,
 foreign key(workspace_id,canonical_vacancy_id) references public.cl360_saas_vacancies(workspace_id,id) on delete restrict,
 check(authorized_count=covered_count+open_day+open_night)
);
create table cl360_saas_private.staffing_current(
 workspace_id uuid primary key, snapshot_id uuid not null, activated_at timestamptz not null default statement_timestamp(),
 foreign key(workspace_id,snapshot_id) references cl360_saas_private.staffing_snapshots(workspace_id,id) on delete restrict
);
alter table cl360_saas_private.staffing_snapshots enable row level security;
alter table cl360_saas_private.staffing_snapshot_services enable row level security;
alter table cl360_saas_private.staffing_current enable row level security;
revoke all on cl360_saas_private.staffing_snapshots,cl360_saas_private.staffing_snapshot_services,cl360_saas_private.staffing_current from public,anon,authenticated,service_role;
-- Scope to the existing G&C catalog capability. No public access or provider publishing.
create function cl360_saas_private.my_gc_staffing_snapshot(p_workspace uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare actor uuid:=auth.uid(); result jsonb;
begin
 if actor is null or p_workspace is distinct from '055b611b-aefe-4f3b-a80e-74042f7ff166'::uuid
    or not coalesce(cl360_saas_private.gc_catalog_admin_allowed(p_workspace),false)
    or cl360_saas_private.caller_recruitment_role(p_workspace) is null
 then raise exception 'staffing_access_denied' using errcode='42501'; end if;
 select jsonb_build_object(
 'source','gc_staffing_snapshot_v1','workspace_id',p_workspace,'actor_id',actor,
 'snapshot_id',s.id,'revision',s.revision,'received_at',s.received_at,'effective_date',s.effective_date,
 'services',coalesce((select jsonb_agg(jsonb_build_object('service_key',r.service_key,'name',r.name,'zone',r.broad_zone,'zone_source',r.zone_source,
 'authorized_count',r.authorized_count,'covered_count',r.covered_count,'open_day',r.open_day,'open_night',r.open_night,
 'canonical_vacancy_id',r.canonical_vacancy_id) order by r.name)
 from cl360_saas_private.staffing_snapshot_services r where r.workspace_id=s.workspace_id and r.snapshot_id=s.id),'[]'::jsonb)
 ) into result from cl360_saas_private.staffing_current c join cl360_saas_private.staffing_snapshots s on (s.workspace_id,s.id)=(c.workspace_id,c.snapshot_id) where c.workspace_id=p_workspace;
 return result;
end $fn$;
revoke all on function cl360_saas_private.my_gc_staffing_snapshot(uuid) from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.my_gc_staffing_snapshot(uuid) to authenticated;
create function public.cl360_saas_my_gc_staffing_snapshot(p_workspace uuid)
returns jsonb language sql stable security invoker set search_path='' as $fn$
 select cl360_saas_private.my_gc_staffing_snapshot(p_workspace)
$fn$;
revoke all on function public.cl360_saas_my_gc_staffing_snapshot(uuid) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_my_gc_staffing_snapshot(uuid) to authenticated;
commit;
