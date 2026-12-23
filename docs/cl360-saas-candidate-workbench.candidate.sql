-- CL360: read-only priorities for the caller's own recent applications.
begin;
create or replace function cl360_saas_private.candidate_workbench(p_workspace uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a uuid:=auth.uid();
begin
 if a is null or cl360_saas_private.caller_recruitment_role(p_workspace) is null then
  raise exception 'recruitment_access_denied' using errcode='42501';
 end if;
 return jsonb_build_object('workspace_id',p_workspace,'recruiter_id',a,'as_of',now(),
 'rows',coalesce((select jsonb_agg(to_jsonb(r) order by r.id) from (
  select x.id,x.vacancy_id,x.version,x.stage,
   greatest(x.updated_at,f.last_at,i.last_at) as activity_at,
   f.due_at,i.starts_at as interview_at
  from (select * from public.cl360_saas_applications where workspace_id=p_workspace and assigned_user_id=a order by updated_at desc,id limit 200) x
  left join lateral (select min(y.due_at) filter(where y.status='pending') due_at,max(y.updated_at) last_at
    from public.cl360_saas_followups y where y.workspace_id=x.workspace_id and y.application_id=x.id) f on true
  left join lateral (select min(y.starts_at) filter(where y.status in ('scheduled','confirmed') and y.ends_at>=now()) starts_at,max(y.updated_at) last_at
    from public.cl360_saas_interviews y where y.workspace_id=x.workspace_id and y.application_id=x.id) i on true
 ) r),'[]'::jsonb));
end $$;
create or replace function public.cl360_saas_candidate_workbench(p_workspace uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select cl360_saas_private.candidate_workbench(p_workspace)
$$;
revoke all on function cl360_saas_private.candidate_workbench(uuid),public.cl360_saas_candidate_workbench(uuid) from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.candidate_workbench(uuid),public.cl360_saas_candidate_workbench(uuid) to authenticated;
commit;
