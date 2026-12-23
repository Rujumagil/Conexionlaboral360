-- Read-only transition: canonical dashboard can display existing G&C work, without moving data.
begin;
create or replace function public.cl360_gc_my_legacy_work(p_workspace uuid,p_section text,p_page integer default 1,p_week date default null)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare a constant uuid:='757925c7-5dc1-4a29-bdd8-f96e5d2dda0e';
 w constant uuid:='055b611b-aefe-4f3b-a80e-74042f7ff166';
 oldw constant uuid:='c7ab2a78-08e0-4a29-8a3b-fadaf244002f';
 monday date:=coalesce(p_week,date_trunc('week',statement_timestamp() at time zone 'America/Mexico_City')::date);
 result jsonb; total bigint; records jsonb;
begin
 if auth.uid() is distinct from a or p_workspace is distinct from w or not exists(select 1 from public.cl360_saas_memberships m where m.workspace_id=w and m.user_id=a and m.role='recruiter' and m.status='active') or not exists(select 1 from public.workspace_members m where m.workspace_id=w and m.user_id=a and m.role='chat_agent' and m.status='active') or not exists(select 1 from public.workspace_members m where m.workspace_id=oldw and m.user_id=a and m.role in ('manager','recruiter') and m.status='active') or not exists(select 1 from public.cl360_recruiter_profiles p where p.workspace_id=oldw and p.user_id=a and p.status='active') then raise exception 'not_authorized' using errcode='42501'; end if;
 if p_section not in ('summary','weekly','agenda','candidates','followups','activity') or p_section is null or p_page is null or p_page not between 1 and 10000 or extract(isodow from monday)<>1 then raise exception 'invalid_query'; end if;
 if p_section='summary' then
  select jsonb_build_object('records',count(*),'source_week_records',count(*) filter(where week_start=monday),'all_dated_hires',count(*) filter(where upper(trim(hired)) in ('SI','SÍ') and hired_on is not null),'week_dated_hires',count(*) filter(where upper(trim(hired)) in ('SI','SÍ') and hired_on>=monday and hired_on<monday+7),'appointments',count(appointment_at),'week_appointments',count(*) filter(where appointment_at>=monday::timestamp at time zone 'America/Mexico_City' and appointment_at<(monday+7)::timestamp at time zone 'America/Mexico_City'),'attended',count(*) filter(where appointment_at is not null and appointment_status='attended'),'no_show',count(*) filter(where appointment_at is not null and appointment_status='no_show'),'pending',count(*) filter(where appointment_at is not null and coalesce(appointment_status,'pending')='pending'),'cancelled',count(*) filter(where appointment_at is not null and appointment_status='cancelled')) into result from public.cl360_weekly_work_records where workspace_id=oldw and recruiter_user_id=a;
  result:=result||jsonb_build_object('candidates',(select count(*) from public.cl360_candidates where workspace_id=oldw and assigned_user_id=a),'followups',(select count(*) from public.cl360_followups f where f.workspace_id=oldw and f.assigned_user_id=a and exists(select 1 from public.cl360_candidates c where c.workspace_id=f.workspace_id and c.id=f.candidate_id and c.assigned_user_id=a)),'week',monday);
  return jsonb_build_object('workspace_id',w,'section',p_section,'summary',result);
 end if;
 if p_section in ('weekly','agenda') then
  select count(*) into total from public.cl360_weekly_work_records r where r.workspace_id=oldw and r.recruiter_user_id=a and (p_section='weekly' or r.appointment_at is not null);
  select coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) into records from (select r.week_start,r.source_sheet,r.source_row,r.full_name,r.phone,r.zone,r.work_date,r.appointment_at,r.appointment_status,r.viable,r.hired,r.hired_on,r.departure from public.cl360_weekly_work_records r where r.workspace_id=oldw and r.recruiter_user_id=a and (p_section='weekly' or r.appointment_at is not null) order by case when p_section='agenda' then r.appointment_at end desc nulls last,r.week_start desc,r.source_sheet,r.source_row limit 50 offset (p_page-1)*50) q;
 elsif p_section='candidates' then
  select count(*) into total from public.cl360_candidates c where c.workspace_id=oldw and c.assigned_user_id=a;
  select coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) into records from (select id,full_name,phone,job_slug,area,stage,source,created_at,last_contact_at,next_followup_at from public.cl360_candidates c where c.workspace_id=oldw and c.assigned_user_id=a order by c.created_at desc,c.id limit 50 offset (p_page-1)*50) q;
 elsif p_section='followups' then
  select count(*) into total from public.cl360_followups f where f.workspace_id=oldw and f.assigned_user_id=a and exists(select 1 from public.cl360_candidates c where c.workspace_id=f.workspace_id and c.id=f.candidate_id and c.assigned_user_id=a);
  select coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) into records from (select f.id,f.candidate_id,c.full_name,f.title,f.due_at,f.status from public.cl360_followups f join public.cl360_candidates c on c.workspace_id=f.workspace_id and c.id=f.candidate_id where f.workspace_id=oldw and f.assigned_user_id=a and c.assigned_user_id=a order by f.due_at desc,f.id limit 50 offset (p_page-1)*50) q;
 else
  select count(*) into total from public.cl360_events e where e.workspace_id=oldw and e.actor_user_id=a and exists(select 1 from public.cl360_candidates c where c.workspace_id=e.workspace_id and c.id=e.candidate_id and c.assigned_user_id=a);
  select coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) into records from (select e.id,e.candidate_id,c.full_name,e.kind,e.origin,e.created_at from public.cl360_events e join public.cl360_candidates c on c.workspace_id=e.workspace_id and c.id=e.candidate_id where e.workspace_id=oldw and e.actor_user_id=a and c.assigned_user_id=a order by e.created_at desc,e.id limit 50 offset (p_page-1)*50) q;
 end if;
 return jsonb_build_object('workspace_id',w,'section',p_section,'page',p_page,'total',total,'records',records);
end;
$$;
revoke all on function public.cl360_gc_my_legacy_work(uuid,text,integer,date) from public,anon,authenticated,service_role;
grant execute on function public.cl360_gc_my_legacy_work(uuid,text,integer,date) to authenticated;
commit;
