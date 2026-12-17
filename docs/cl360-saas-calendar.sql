-- CL360 SaaS 2C.2: bounded, paginated personal recruitment calendar.
-- Run after the revised 2C.1 candidate. Read-only; no legacy/pilot data.
begin;
create or replace function cl360_saas_private.interview_calendar(
 p_workspace uuid,p_from timestamptz,p_until timestamptz,p_page integer default 1
) returns jsonb language plpgsql stable security definer set search_path='' set timezone='UTC' as $$
declare v_actor uuid:=auth.uid(); v_total bigint; v_rows jsonb;
begin
 if v_actor is null or cl360_saas_private.caller_product_role(p_workspace) is distinct from 'recruiter'
 then raise exception 'calendar_access_denied' using errcode='42501'; end if;
 -- 6-week month grid incl. DST, bounded request; half-open overlap.
 if p_from is null or p_until is null or not isfinite(p_from) or not isfinite(p_until)
 or p_until<=p_from or p_until-p_from>interval '43 days' or p_page is null or p_page not between 1 and 10000
 then raise exception 'invalid_calendar_range' using errcode='22023'; end if;
 with visible as materialized (
  select i.id,i.application_id,i.starts_at,i.ends_at,i.mode,i.status,i.version,
  a.stage,a.vacancy_label,p.full_name
  from public.cl360_saas_interviews i
  join public.cl360_saas_applications a on (i.workspace_id,i.application_id)=(a.workspace_id,a.id)
  join public.cl360_saas_people p on (a.workspace_id,a.person_id)=(p.workspace_id,p.id)
  where i.workspace_id=p_workspace and a.assigned_user_id=v_actor
  and i.starts_at<p_until and i.ends_at>p_from
 ), page_rows as (
  select * from visible order by starts_at,id limit 200 offset ((p_page::bigint-1)*200)
 )
 select (select count(*) from visible),coalesce((select jsonb_agg(to_jsonb(r) order by r.starts_at,r.id) from page_rows r),'[]'::jsonb)
 into v_total,v_rows;
 return jsonb_build_object('workspace_id',p_workspace,'from',p_from,'until',p_until,'page',p_page,'page_size',200,
 'total',v_total,'interviews',v_rows);
end $$;
revoke all on function cl360_saas_private.interview_calendar(uuid,timestamptz,timestamptz,integer) from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.interview_calendar(uuid,timestamptz,timestamptz,integer) to authenticated;
create or replace function public.cl360_saas_interview_calendar(
 p_workspace uuid,p_from timestamptz,p_until timestamptz,p_page integer default 1
) returns jsonb language sql stable security invoker set search_path='' as $$
 select cl360_saas_private.interview_calendar(p_workspace,p_from,p_until,p_page) $$;
revoke all on function public.cl360_saas_interview_calendar(uuid,timestamptz,timestamptz,integer) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_interview_calendar(uuid,timestamptz,timestamptz,integer) to authenticated;
commit;
