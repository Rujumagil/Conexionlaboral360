-- Legacy and canonical remain different sources. This RPC returns aggregates only:
-- no copying, no merged identities, no private names, notes, messages or contact data.
begin;
create or replace function public.cl360_gc_legacy_dashboard_period(p_workspace uuid,p_anchor date,p_period text)
returns jsonb language plpgsql stable security invoker set search_path='' as $fn$
declare
 a constant uuid:='757925c7-5dc1-4a29-bdd8-f96e5d2dda0e';
 o constant uuid:='3d7a13a4-bc60-44dc-9927-9d8957ef88c4';
 w constant uuid:='055b611b-aefe-4f3b-a80e-74042f7ff166';
 oldw constant uuid:='c7ab2a78-08e0-4a29-8a3b-fadaf244002f';
 today date:=(statement_timestamp() at time zone 'America/Mexico_City')::date;
 start_day date; end_day date; week_day date; result jsonb;
begin
 if auth.uid() is distinct from a or p_workspace is distinct from w or not exists(select 1 from public.cl360_saas_memberships m where m.workspace_id=w and m.user_id=a and m.role='recruiter' and m.status='active') or not exists(select 1 from public.workspace_members m where m.workspace_id=w and m.user_id=a and m.role='chat_agent' and m.status='active') or not exists(select 1 from public.workspace_members m where m.workspace_id=oldw and m.user_id=a and m.role in ('manager','recruiter') and m.status='active') or not exists(select 1 from public.cl360_recruiter_profiles p where p.workspace_id=oldw and p.user_id=a and p.status='active') then raise exception 'not_authorized' using errcode='42501'; end if;
 if p_anchor is null or not isfinite(p_anchor) or p_anchor not between date '2000-01-01' and date '2099-12-31' or p_period is null or p_period not in ('day','week','month') then raise exception 'invalid_period' using errcode='22023'; end if;
 start_day:=case p_period when 'day' then p_anchor when 'week' then date_trunc('week',p_anchor::timestamp)::date else date_trunc('month',p_anchor::timestamp)::date end;
 end_day:=case p_period when 'day' then start_day+1 when 'week' then start_day+7 else (start_day+interval '1 month')::date end;
 week_day:=date_trunc('week',p_anchor::timestamp)::date;
 with scoped as materialized (
  select r.week_start,r.source_sheet,r.source_row,r.imported_at,r.work_date,r.appointment_at,r.appointment_status,
    (r.appointment_at at time zone 'America/Mexico_City')::date appointment_date,
    case when upper(trim(r.viable)) in ('SI','SÍ') then 'yes' when upper(trim(r.viable))='NO' then 'no' else 'unknown' end viability,
    case when upper(trim(r.hired)) in ('SI','SÍ') and r.hired_on<=today then r.hired_on end as confirmed_hire_date
  from public.cl360_weekly_work_records r where r.workspace_id=oldw and (r.recruiter_user_id=a or (r.recruiter_user_id=o and exists(select 1 from public.cl360_gc_legacy_alias_keys(w) k where (k.week_start,k.source_sheet,k.source_row,k.imported_at)=(r.week_start,r.source_sheet,r.source_row,r.imported_at))))
 ), totals as (
  select jsonb_build_object('records',count(*),'dated_work_records',count(work_date),'undated_work_records',count(*) filter(where work_date is null),
    'confirmed_hires',count(confirmed_hire_date),'appointments',count(appointment_at),
    'attended',count(*) filter(where appointment_at is not null and appointment_status='attended'),
    'no_show',count(*) filter(where appointment_at is not null and appointment_status='no_show'),
    'viable_yes',count(*) filter(where viability='yes'),'viable_no',count(*) filter(where viability='no'),'viable_unknown',count(*) filter(where viability='unknown'),
    'confirmed_week_hires',count(*) filter(where confirmed_hire_date>=week_day and confirmed_hire_date<week_day+7),
    'prior_week_hires',count(*) filter(where confirmed_hire_date>=week_day-7 and confirmed_hire_date<week_day),
    'prior_week_appointments',count(*) filter(where appointment_date>=week_day-7 and appointment_date<week_day),
    'prior_week_attended',count(*) filter(where appointment_date>=week_day-7 and appointment_date<week_day and appointment_status='attended'),
    'prior_week_no_show',count(*) filter(where appointment_date>=week_day-7 and appointment_date<week_day and appointment_status='no_show'),
    'today_pending_appointments',count(*) filter(where appointment_date=today and appointment_status='pending'),
    'overdue_appointments_no_result',count(*) filter(where appointment_at<statement_timestamp() and appointment_status='pending')) value
  from scoped
 ), filtered as (
  select jsonb_build_object('dated_work_records',count(*) filter(where work_date>=start_day and work_date<end_day and work_date<=today),
   'confirmed_hires',count(*) filter(where confirmed_hire_date>=start_day and confirmed_hire_date<end_day),
   'appointments',count(*) filter(where appointment_date>=start_day and appointment_date<end_day),
   'attended',count(*) filter(where appointment_date>=start_day and appointment_date<end_day and appointment_status='attended'),
   'no_show',count(*) filter(where appointment_date>=start_day and appointment_date<end_day and appointment_status='no_show'),
   'cancelled',count(*) filter(where appointment_date>=start_day and appointment_date<end_day and appointment_status='cancelled'),
   'pending',count(*) filter(where appointment_date>=start_day and appointment_date<end_day and appointment_status='pending')) value
  from scoped
 ), trend as (
  select jsonb_agg(jsonb_build_object('week_start',d,'confirmed_hires',n) order by d) value from (
    select (week_day+i*7)::date d,(select count(*) from scoped where confirmed_hire_date>=week_day+i*7 and confirmed_hire_date<week_day+(i+1)*7) n from generate_series(-3,0) i
  ) weeks
 ), links as (
  select count(*) n from public.cl360_ats_identity_links l join scoped x on (x.week_start,x.source_sheet,x.source_row,x.imported_at)=(l.a_week,l.a_sheet,l.a_row,l.a_imported_at) join scoped y on (y.week_start,y.source_sheet,y.source_row,y.imported_at)=(l.b_week,l.b_sheet,l.b_row,l.b_imported_at) where l.workspace_id=oldw and l.revoked_at is null
 )
 select jsonb_build_object('workspace_id',w,'recruiter_id',a,'source','legacy_owned_and_approved_rows_v1','zone','America/Mexico_City','anchor',p_anchor,'period',p_period,'start_date',start_day,'end_date_exclusive',end_day,'all_time',totals.value,'period_values',filtered.value,'trend',trend.value,'confirmed_identity_links',links.n,'as_of',statement_timestamp()) into result from totals,filtered,trend,links;
 return result;
end $fn$;
revoke all on function public.cl360_gc_legacy_dashboard_period(uuid,date,text) from public,anon,authenticated,service_role;
grant execute on function public.cl360_gc_legacy_dashboard_period(uuid,date,text) to authenticated;
commit;
