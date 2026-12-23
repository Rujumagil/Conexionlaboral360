-- Read-only transition: canonical dashboard can display existing G&C work, without moving data.
begin;

-- Exact one-time historical identity link, not a login, role, or row transfer.
create schema if not exists cl360_saas_private;
create table if not exists cl360_saas_private.gc_legacy_alias_scope(
 singleton boolean primary key default true check(singleton),
 enabled boolean not null,
 approval_reference text not null,
 changed_at timestamptz not null default now()
);
create table if not exists cl360_saas_private.gc_legacy_alias_keys(
 week_start date not null, source_sheet text not null, source_row integer not null, imported_at timestamptz not null,
 primary key(week_start,source_sheet,source_row,imported_at)
);
create table if not exists cl360_saas_private.gc_legacy_alias_audit(
 id bigint generated always as identity primary key, enabled boolean not null, approval_reference text not null, key_count integer not null,
 changed_at timestamptz not null default now()
);
alter table cl360_saas_private.gc_legacy_alias_scope enable row level security;
alter table cl360_saas_private.gc_legacy_alias_keys enable row level security;
alter table cl360_saas_private.gc_legacy_alias_audit enable row level security;
revoke all on cl360_saas_private.gc_legacy_alias_scope,cl360_saas_private.gc_legacy_alias_keys,cl360_saas_private.gc_legacy_alias_audit from public,anon,authenticated,service_role;
create or replace function public.cl360_gc_legacy_alias_provision(p_enabled boolean,p_approval_reference text) returns boolean
language plpgsql security definer set search_path='' as $$
declare a constant uuid:='757925c7-5dc1-4a29-bdd8-f96e5d2dda0e'; o constant uuid:='3d7a13a4-bc60-44dc-9927-9d8957ef88c4';
 w constant uuid:='055b611b-aefe-4f3b-a80e-74042f7ff166'; oldw constant uuid:='c7ab2a78-08e0-4a29-8a3b-fadaf244002f'; n integer; prior boolean;
begin
 if p_enabled is null or p_approval_reference is null or length(trim(p_approval_reference)) not between 12 and 180 then raise exception 'approval_required'; end if;
 perform pg_advisory_xact_lock(hashtext('cl360_gc_legacy_alias_exact'));
 select enabled into prior from cl360_saas_private.gc_legacy_alias_scope where singleton for update;
 if p_enabled then
  if p_approval_reference<>'JR-GC-LEGACY-57-2026-12-23-1016-MX' or not exists(select 1 from public.cl360_saas_memberships where workspace_id=w and user_id=a and role='recruiter' and status='active') or not exists(select 1 from public.workspace_members where workspace_id=w and user_id=a and role='chat_agent' and status='active') or not exists(select 1 from public.workspace_members where workspace_id=oldw and user_id=a and role='manager' and status='active') or not exists(select 1 from public.workspace_members where workspace_id=oldw and user_id=o and role='viewer' and status='inactive') or not exists(select 1 from public.cl360_recruiter_profiles p join public.cl360_recruiter_profiles q on q.workspace_id=p.workspace_id and q.team_id=p.team_id where p.workspace_id=oldw and p.user_id=a and q.user_id=o and p.status='active' and q.status='active') then raise exception 'scope_conflict'; end if;
  if prior is null then
   insert into cl360_saas_private.gc_legacy_alias_keys(week_start,source_sheet,source_row,imported_at)
   select week_start,source_sheet,source_row,imported_at from public.cl360_weekly_work_records where workspace_id=oldw and recruiter_user_id=o;
   get diagnostics n=row_count;
   if n<>57 then raise exception 'approved_57_conflict'; end if;
  end if;
  if (select count(*) from cl360_saas_private.gc_legacy_alias_keys)<>57 then raise exception 'approved_key_conflict'; end if;
 end if;
 if prior is not distinct from p_enabled then return true; end if;
 if not p_enabled and prior is null then return true; end if;
 insert into cl360_saas_private.gc_legacy_alias_scope(singleton,enabled,approval_reference) values(true,p_enabled,p_approval_reference)
 on conflict(singleton) do update set enabled=excluded.enabled,approval_reference=excluded.approval_reference,changed_at=now();
 insert into cl360_saas_private.gc_legacy_alias_audit(enabled,approval_reference,key_count)
 select p_enabled,p_approval_reference,count(*) from cl360_saas_private.gc_legacy_alias_keys;
 return true;
end $$;
revoke all on function public.cl360_gc_legacy_alias_provision(boolean,text) from public,anon,authenticated,service_role;
grant execute on function public.cl360_gc_legacy_alias_provision(boolean,text) to service_role;
create or replace function public.cl360_gc_legacy_alias_keys(p_workspace uuid)
returns table(week_start date,source_sheet text,source_row integer,imported_at timestamptz)
language sql stable security definer set search_path='' as $$
select k.week_start,k.source_sheet,k.source_row,k.imported_at
from cl360_saas_private.gc_legacy_alias_keys k
where auth.uid()='757925c7-5dc1-4a29-bdd8-f96e5d2dda0e'::uuid and p_workspace='055b611b-aefe-4f3b-a80e-74042f7ff166'::uuid
and exists(select 1 from cl360_saas_private.gc_legacy_alias_scope where singleton and enabled)
and exists(select 1 from public.cl360_saas_memberships where workspace_id=p_workspace and user_id=auth.uid() and role='recruiter' and status='active')
and exists(select 1 from public.workspace_members where workspace_id=p_workspace and user_id=auth.uid() and role='chat_agent' and status='active')
and exists(select 1 from public.workspace_members where workspace_id='c7ab2a78-08e0-4a29-8a3b-fadaf244002f'::uuid and user_id=auth.uid() and role='manager' and status='active')
and exists(select 1 from public.workspace_members where workspace_id='c7ab2a78-08e0-4a29-8a3b-fadaf244002f'::uuid and user_id='3d7a13a4-bc60-44dc-9927-9d8957ef88c4'::uuid and role='viewer' and status='inactive')
and exists(select 1 from public.cl360_recruiter_profiles p join public.cl360_recruiter_profiles q on q.workspace_id=p.workspace_id and q.team_id=p.team_id where p.workspace_id='c7ab2a78-08e0-4a29-8a3b-fadaf244002f'::uuid and p.user_id=auth.uid() and q.user_id='3d7a13a4-bc60-44dc-9927-9d8957ef88c4'::uuid and p.status='active' and q.status='active')
$$;
revoke all on function public.cl360_gc_legacy_alias_keys(uuid) from public,anon,authenticated,service_role;
grant execute on function public.cl360_gc_legacy_alias_keys(uuid) to authenticated;

create or replace function public.cl360_gc_my_legacy_work(p_workspace uuid,p_section text,p_page integer default 1,p_week date default null)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare a constant uuid:='757925c7-5dc1-4a29-bdd8-f96e5d2dda0e';
 o constant uuid:='3d7a13a4-bc60-44dc-9927-9d8957ef88c4';
 w constant uuid:='055b611b-aefe-4f3b-a80e-74042f7ff166';
 oldw constant uuid:='c7ab2a78-08e0-4a29-8a3b-fadaf244002f';
 monday date:=coalesce(p_week,date_trunc('week',statement_timestamp() at time zone 'America/Mexico_City')::date);
 result jsonb; total bigint; records jsonb; linked bigint;
begin
 if auth.uid() is distinct from a or p_workspace is distinct from w or not exists(select 1 from public.cl360_saas_memberships m where m.workspace_id=w and m.user_id=a and m.role='recruiter' and m.status='active') or not exists(select 1 from public.workspace_members m where m.workspace_id=w and m.user_id=a and m.role='chat_agent' and m.status='active') or not exists(select 1 from public.workspace_members m where m.workspace_id=oldw and m.user_id=a and m.role in ('manager','recruiter') and m.status='active') or not exists(select 1 from public.cl360_recruiter_profiles p where p.workspace_id=oldw and p.user_id=a and p.status='active') then raise exception 'not_authorized' using errcode='42501'; end if;
 if p_section not in ('summary','weekly','agenda','candidates','followups') or p_section is null or p_page is null or p_page not between 1 and 10000 or extract(isodow from monday)<>1 then raise exception 'invalid_query'; end if;
 if p_section='summary' then
  select jsonb_build_object('records',count(*),'own_records',count(*) filter(where r.recruiter_user_id=a),'prior_account_records',count(*) filter(where r.recruiter_user_id=o),'source_week_records',count(*) filter(where week_start=monday),'all_dated_hires',count(*) filter(where upper(trim(hired)) in ('SI','SÍ') and hired_on is not null),'week_dated_hires',count(*) filter(where upper(trim(hired)) in ('SI','SÍ') and hired_on>=monday and hired_on<monday+7),'appointments',count(appointment_at),'week_appointments',count(*) filter(where appointment_at>=monday::timestamp at time zone 'America/Mexico_City' and appointment_at<(monday+7)::timestamp at time zone 'America/Mexico_City'),'attended',count(*) filter(where appointment_at is not null and appointment_status='attended'),'no_show',count(*) filter(where appointment_at is not null and appointment_status='no_show'),'pending',count(*) filter(where appointment_at is not null and coalesce(appointment_status,'pending')='pending'),'cancelled',count(*) filter(where appointment_at is not null and appointment_status='cancelled')) into result from public.cl360_weekly_work_records r where r.workspace_id=oldw and (r.recruiter_user_id=a or (r.recruiter_user_id=o and exists(select 1 from public.cl360_gc_legacy_alias_keys(w) k where (k.week_start,k.source_sheet,k.source_row,k.imported_at)=(r.week_start,r.source_sheet,r.source_row,r.imported_at))));
  with scoped as (select r.week_start,r.source_sheet,r.source_row,r.imported_at from public.cl360_weekly_work_records r where r.workspace_id=oldw and (r.recruiter_user_id=a or (r.recruiter_user_id=o and exists(select 1 from public.cl360_gc_legacy_alias_keys(w) k where (k.week_start,k.source_sheet,k.source_row,k.imported_at)=(r.week_start,r.source_sheet,r.source_row,r.imported_at)))))
  select count(*) into linked from public.cl360_ats_identity_links l join scoped x on (x.week_start,x.source_sheet,x.source_row,x.imported_at)=(l.a_week,l.a_sheet,l.a_row,l.a_imported_at) join scoped y on (y.week_start,y.source_sheet,y.source_row,y.imported_at)=(l.b_week,l.b_sheet,l.b_row,l.b_imported_at) where l.workspace_id=oldw and l.revoked_at is null;
  result:=result||jsonb_build_object('confirmed_links',linked,'candidates',(select count(*) from public.cl360_candidates where workspace_id=oldw and assigned_user_id=a),'followups',(select count(*) from public.cl360_followups f where f.workspace_id=oldw and f.assigned_user_id=a and exists(select 1 from public.cl360_candidates c where c.workspace_id=f.workspace_id and c.id=f.candidate_id and c.assigned_user_id=a)),'week',monday);
  return jsonb_build_object('workspace_id',w,'section',p_section,'summary',result);
 end if;
 if p_section in ('weekly','agenda') then
  select count(*) into total from public.cl360_weekly_work_records r where r.workspace_id=oldw and (r.recruiter_user_id=a or (r.recruiter_user_id=o and exists(select 1 from public.cl360_gc_legacy_alias_keys(w) k where (k.week_start,k.source_sheet,k.source_row,k.imported_at)=(r.week_start,r.source_sheet,r.source_row,r.imported_at)))) and (p_section='weekly' or r.appointment_at is not null);
  select coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) into records from (select r.week_start,r.source_sheet,r.source_row,case when r.recruiter_user_id=a then 'Astrid (actual)' else 'Reclutador 1 (anterior)' end as record_owner,r.full_name,r.phone,r.zone,r.work_date,r.appointment_at,r.appointment_status,r.viable,r.hired,r.hired_on,r.departure from public.cl360_weekly_work_records r where r.workspace_id=oldw and (r.recruiter_user_id=a or (r.recruiter_user_id=o and exists(select 1 from public.cl360_gc_legacy_alias_keys(w) k where (k.week_start,k.source_sheet,k.source_row,k.imported_at)=(r.week_start,r.source_sheet,r.source_row,r.imported_at)))) and (p_section='weekly' or r.appointment_at is not null) order by case when p_section='agenda' then r.appointment_at end desc nulls last,r.week_start desc,r.source_sheet,r.source_row limit 50 offset (p_page-1)*50) q;
 elsif p_section='candidates' then
  select count(*) into total from public.cl360_candidates c where c.workspace_id=oldw and c.assigned_user_id=a;
  select coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) into records from (select id,full_name,phone,job_slug,area,stage,source,created_at,last_contact_at,next_followup_at from public.cl360_candidates c where c.workspace_id=oldw and c.assigned_user_id=a order by c.created_at desc,c.id limit 50 offset (p_page-1)*50) q;
 elsif p_section='followups' then
  select count(*) into total from public.cl360_followups f where f.workspace_id=oldw and f.assigned_user_id=a and exists(select 1 from public.cl360_candidates c where c.workspace_id=f.workspace_id and c.id=f.candidate_id and c.assigned_user_id=a);
  select coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) into records from (select f.id,f.candidate_id,c.full_name,f.title,f.due_at,f.status from public.cl360_followups f join public.cl360_candidates c on c.workspace_id=f.workspace_id and c.id=f.candidate_id where f.workspace_id=oldw and f.assigned_user_id=a and c.assigned_user_id=a order by f.due_at desc,f.id limit 50 offset (p_page-1)*50) q;
 end if;
 return jsonb_build_object('workspace_id',w,'section',p_section,'page',p_page,'total',total,'records',records);
end;
$$;
revoke all on function public.cl360_gc_my_legacy_work(uuid,text,integer,date) from public,anon,authenticated,service_role;
grant execute on function public.cl360_gc_my_legacy_work(uuid,text,integer,date) to authenticated;
commit;
