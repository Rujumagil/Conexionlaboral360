-- Read-only operator queue. Private company and job details, no applicant or logo bytes.
begin;
create function public.cl360_saas_trial_review_queue(p_after timestamptz default null,p_after_user uuid default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'aal','')<>'aal2'
 or not exists(select 1 from public.cl360_saas_platform_operators o where o.user_id=auth.uid() and o.active)
 then raise exception 'trial_operator_required' using errcode='42501'; end if;
 if (p_after is null)<>(p_after_user is null) then raise exception 'incomplete_cursor' using errcode='22023'; end if;
 return (select coalesce(jsonb_agg(to_jsonb(k) order by k.received_at,k.user_id),'[]'::jsonb) from (
 select t.user_id,t.company_name,t.industry,t.job_title,t.city,t.region,t.shift,t.job_description,
        (t.brand_logo is not null) as has_logo,t.received_at,
        case when x.revoked_at is not null then 'closed' when x.expires_at<=statement_timestamp() then 'expired'
             when x.workspace_id is not null then 'activated' when p.workspace_id is not null then 'prepared' else 'received' end as state
 from public.cl360_saas_trial_intake t
 left join public.cl360_saas_trial_preparation p on p.user_id=t.user_id
 left join public.cl360_saas_trial_access x on x.user_id=t.user_id
 where p_after is null or (t.received_at,t.user_id)>(p_after,p_after_user)
 order by t.received_at,t.user_id
 limit 25
 ) k);
end $$;
revoke all on function public.cl360_saas_trial_review_queue(timestamptz,uuid) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_trial_review_queue(timestamptz,uuid) to authenticated;
commit;
