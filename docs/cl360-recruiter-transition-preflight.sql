-- Read-only. Replace the two NULL inputs at the operator's console.
-- Output is a single aggregate row. Never use phone matches to auto-merge or import.
with input(workspace_id, recruiter_label) as (
 values (null::uuid, null::text)
), scope_matches as (
 select p.workspace_id,p.user_id,m.status as membership_status,m.role as membership_role
 from input i
 join public.workspaces w on w.id=i.workspace_id and w.status='active'
 join public.cl360_recruiter_profiles p on p.workspace_id=w.id and p.display_name=i.recruiter_label and p.status='active'
 left join public.workspace_members m on m.workspace_id=p.workspace_id and m.user_id=p.user_id
), scope as (
 select * from scope_matches where (select count(*) from scope_matches)=1
), raw_source as (
 select r.workspace_id,r.week_start,r.source_sheet,r.source_row,r.imported_at,
        char_length(btrim(coalesce(r.full_name,''))) between 2 and 120 as valid_name,
        lower(btrim(coalesce(r.full_name,''))) as name_key,
        case when btrim(coalesce(r.phone,'')) ~ '^[+0-9 ().-]+$'
             then regexp_replace(r.phone,'[^0-9]','','g') end as digits,
        r.appointment_at,coalesce(r.appointment_status,'pending') as appointment_status,
        lower(btrim(coalesce(r.hired,''))) in ('si','sí') as hired,r.hired_on
 from public.cl360_weekly_work_records r join scope s
   on s.workspace_id=r.workspace_id and s.user_id=r.recruiter_user_id
), source_rows as (
 select *,case when length(digits)=10 then digits
   when length(digits)=12 and left(digits,2)='52' then right(digits,10)
   when length(digits)=13 and left(digits,3)='521' then right(digits,10) end as phone_key
 from raw_source
), counted_source as (
 select *,count(*) over (partition by phone_key) as source_matches
 from source_rows
), raw_crm as (
 select c.id,c.workspace_id,lower(btrim(coalesce(c.full_name,''))) as name_key,
        case when btrim(coalesce(c.phone,'')) ~ '^[+0-9 ().-]+$'
             then regexp_replace(c.phone,'[^0-9]','','g') end as digits,c.job_slug
 from public.cl360_candidates c join scope s
   on s.workspace_id=c.workspace_id and s.user_id=c.assigned_user_id
), crm as (
 select *,case when length(digits)=10 then digits
   when length(digits)=12 and left(digits,2)='52' then right(digits,10)
   when length(digits)=13 and left(digits,3)='521' then right(digits,10) end as phone_key
 from raw_crm
), matchable as (
 select r.*,cm.total,cm.names_match,cm.vacancy_matches
 from counted_source r
 cross join lateral (
  select count(*) total,count(*) filter(where c.name_key=r.name_key) names_match,
         count(*) filter(where c.name_key=r.name_key and
           (select count(*) from public.cl360_jobs v where v.workspace_id=c.workspace_id and v.slug=c.job_slug)=1) vacancy_matches
  from crm c where r.phone_key is not null and c.phone_key=r.phone_key
 ) cm
), buckets as (
 select *,case
  when not valid_name then 'name_review'
  when phone_key is null then 'phone_review'
  when source_matches>1 then 'repeated_source'
  when total=0 then 'no_crm'
  when total>1 then 'multiple_crm'
  when names_match<>1 then 'name_conflict'
  when vacancy_matches<>1 then 'vacancy_review'
  else 'proposed'
 end bucket from matchable
)
select (select count(*) from scope_matches) as scope_matches,
       coalesce((select membership_status='active' from scope),false) as base_membership_active,
       coalesce((select membership_role='recruiter' from scope),false) as base_role_recruiter,
       to_regclass('public.cl360_saas_applications') is not null as target_schema_present,
       count(*) as source_rows,
       count(*) filter(where bucket='name_review') as name_review,
       count(*) filter(where bucket='phone_review') as phone_review,
       count(*) filter(where bucket='repeated_source') as repeated_source,
       count(*) filter(where bucket='no_crm') as no_crm,
       count(*) filter(where bucket='multiple_crm') as multiple_crm,
       count(*) filter(where bucket='name_conflict') as name_conflict,
       count(*) filter(where bucket='vacancy_review') as vacancy_review,
       count(*) filter(where bucket='proposed') as proposed_for_human_review,
       0::bigint as automatic_imports,
       count(*) filter(where appointment_at is not null) as appointments_with_date,
       count(*) filter(where appointment_at<statement_timestamp() and appointment_status='pending') as overdue_without_result,
       count(*) filter(where hired and hired_on is null) as hires_missing_date,
       (select count(*) from public.cl360_ats_identity_links l
        join source_rows a on (a.workspace_id,a.week_start,a.source_sheet,a.source_row,a.imported_at)=(l.workspace_id,l.a_week,l.a_sheet,l.a_row,l.a_imported_at)
        join source_rows b on (b.workspace_id,b.week_start,b.source_sheet,b.source_row,b.imported_at)=(l.workspace_id,l.b_week,l.b_sheet,l.b_row,l.b_imported_at)
        where l.confirmed_at is not null and l.revoked_at is null) as current_identity_links
from buckets;
