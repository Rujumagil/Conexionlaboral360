-- Aggregate-only dashboard metrics; same access predicates as existing assigned vacancy/inbox RPCs.
begin;
create or replace function cl360_saas_private.recruiter_dashboard_capacity(p_workspace uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare actor uuid:=auth.uid(); product_role text; assigned_count bigint; assigned_places bigint; unanswered bigint; excluded_tests bigint;
begin
 product_role:=cl360_saas_private.caller_recruitment_role(p_workspace);
 if actor is null or product_role is null then raise exception 'dashboard_unavailable' using errcode='42501'; end if;
 select count(*),coalesce(sum(v.target),0) into assigned_count,assigned_places
 from public.cl360_saas_vacancies v join public.cl360_saas_vacancy_recruiters r on (v.workspace_id,v.id)=(r.workspace_id,r.vacancy_id)
 where v.workspace_id=p_workspace and v.status='active' and r.active and r.user_id=actor;
 if product_role='recruiter' then
  -- Only two owner-confirmed simulation threads; do not infer tests from message names/text.
  select count(*) into excluded_tests
   from public.conversations c join public.cl360_saas_messenger_thread_access a on a.workspace_id=c.workspace_id and a.conversation_id=c.id and a.enabled
   where c.workspace_id=p_workspace and c.channel='messenger' and c.assigned_user_id=actor and c.status in ('new','open','pending') and (c.workspace_id='055b611b-aefe-4f3b-a80e-74042f7ff166'::uuid and c.id in ('82af9367-1c12-4841-8804-68297d05469f'::uuid,'b02dc7fc-b5a9-4a75-82d0-90a8c1ce5829'::uuid));
  select count(*) into unanswered
  from public.conversations c join public.cl360_saas_messenger_thread_access a on a.workspace_id=c.workspace_id and a.conversation_id=c.id and a.enabled
  cross join lateral (
    select max(m.created_at) filter(where m.direction='incoming' and m.status='received') incoming_at,
       max(m.created_at) filter(where m.direction='outgoing' and m.status in ('sent','delivered','read')) outgoing_at
    from public.conversation_messages m where m.workspace_id=c.workspace_id and m.conversation_id=c.id
  ) evidence
  where c.workspace_id=p_workspace and c.channel='messenger' and c.assigned_user_id=actor and c.status in ('new','open','pending')
   and not (c.workspace_id='055b611b-aefe-4f3b-a80e-74042f7ff166'::uuid and c.id in ('82af9367-1c12-4841-8804-68297d05469f'::uuid,'b02dc7fc-b5a9-4a75-82d0-90a8c1ce5829'::uuid))
   and evidence.incoming_at is not null and (evidence.outgoing_at is null or evidence.incoming_at>evidence.outgoing_at);
 end if;
 return jsonb_build_object('workspace_id',p_workspace,'recruiter_id',actor,'source','assigned_capacity_and_verified_last_message_v1','assigned_vacancies',assigned_count,'assigned_positions',assigned_places,'last_inbound_threads',unanswered,'excluded_test_threads',excluded_tests,'as_of',statement_timestamp());
end $fn$;
revoke all on function cl360_saas_private.recruiter_dashboard_capacity(uuid) from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.recruiter_dashboard_capacity(uuid) to authenticated;
create or replace function public.cl360_saas_recruiter_dashboard_capacity(p_workspace uuid)
returns jsonb language sql stable security invoker set search_path='' as $fn$
 select cl360_saas_private.recruiter_dashboard_capacity(p_workspace)
$fn$;
revoke all on function public.cl360_saas_recruiter_dashboard_capacity(uuid) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_recruiter_dashboard_capacity(uuid) to authenticated;
commit;
