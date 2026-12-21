-- THAY private review queue: only existing assignments; never collects or routes public candidates.
begin;
create or replace function public.cl360_saas_thay_queue(p_workspace uuid,p_vacancy uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid(); amount bigint; items jsonb;
begin
 if cl360_saas_private.caller_recruitment_role(p_workspace) is null
 or not exists(select 1 from public.cl360_saas_vacancies v
 join public.cl360_saas_vacancy_recruiters vr on (vr.workspace_id,vr.vacancy_id)=(v.workspace_id,v.id)
 where v.workspace_id=p_workspace and v.id=p_vacancy and v.status='active' and vr.user_id=actor and vr.active)
 then raise exception 'thay_vacancy_access_denied' using errcode='42501'; end if;
 select count(*) into amount from public.cl360_saas_applications a
 where a.workspace_id=p_workspace and a.assigned_user_id=actor and a.vacancy_id=p_vacancy and a.stage='new';
 select coalesce(jsonb_agg(to_jsonb(x) order by x.updated_at desc,x.id),'[]'::jsonb) into items from (
  select a.id,p.full_name as name,a.stage,a.updated_at from public.cl360_saas_applications a
  join public.cl360_saas_people p on (p.workspace_id,p.id)=(a.workspace_id,a.person_id)
  where a.workspace_id=p_workspace and a.assigned_user_id=actor and a.vacancy_id=p_vacancy and a.stage='new'
  order by a.updated_at desc,a.id limit 50
 ) x;
 return jsonb_build_object('workspace_id',p_workspace,'recruiter_id',actor,'vacancy_id',p_vacancy,'pending_total',amount,'entries',items);
end $$;
revoke all on function public.cl360_saas_thay_queue(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_thay_queue(uuid,uuid) to authenticated;
commit;
