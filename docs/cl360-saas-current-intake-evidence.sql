-- Read-only bridge: existing canonical queue-to-application linkage, no writes or backfill.
-- It does not certify the new guided interview, verify the person, or authorize contact.
begin;
create or replace function cl360_saas_private.current_intake_evidence(p_workspace uuid,p_application uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  a public.cl360_saas_applications%rowtype;
  actor uuid:=auth.uid();
  items jsonb;
  n integer;
begin
  if actor is null or cl360_saas_private.caller_recruitment_role(p_workspace) is distinct from 'recruiter' then
    raise exception 'intake_evidence_unavailable' using errcode='42501';
  end if;
  select * into a from public.cl360_saas_applications z
   where z.workspace_id=p_workspace and z.id=p_application and z.assigned_user_id=actor;
  if not found then raise exception 'intake_evidence_unavailable' using errcode='42501'; end if;
  -- A version-1 canonical creation event must be attributable to the actual creator.
  -- Source receipt must still be retained and match the exact request and vacancy.
  with matches as (
    select 'web_qualtia'::text source,q.received_at,q.taken_at,q.notice_version from cl360_saas_private.qual_intake_queue q
      join public.cl360_saas_vacancies v on (v.workspace_id,v.id)=(q.workspace_id,q.vacancy_id)
      where (q.workspace_id,q.application_id,q.vacancy_id,q.recruiter_id,q.id)=(a.workspace_id,a.id,a.vacancy_id,a.created_by,a.request_id)
       and v.code='QUALTIA-PROD' and q.notice_version='qual-intake-v3'
      union all
    select 'web_liverpool',q.received_at,q.taken_at,q.notice_version from cl360_saas_private.lvp_intake_queue q
      join public.cl360_saas_vacancies v on (v.workspace_id,v.id)=(q.workspace_id,q.vacancy_id)
      where (q.workspace_id,q.application_id,q.vacancy_id,q.recruiter_id,q.id)=(a.workspace_id,a.id,a.vacancy_id,a.created_by,a.request_id)
       and v.code='LIVERPOOL-AYUDANTE-CHOFER' and q.notice_version='liverpool-intake-v1'
      union all
    select 'web_freelance',q.received_at,q.taken_at,q.notice_version from cl360_saas_private.eterni_web_queue q
      join public.cl360_saas_vacancies v on (v.workspace_id,v.id)=(q.workspace_id,q.vacancy_id)
      where (q.workspace_id,q.application_id,q.vacancy_id,q.recruiter_id,q.id)=(a.workspace_id,a.id,a.vacancy_id,a.created_by,a.request_id)
       and v.code ~ '^SPCE-VAC-[0-9]{3}$' and q.notice_version='eterni-freelance-web-v1'
  ), verified as (
    select * from matches m where m.received_at>statement_timestamp()-interval '30 days'
      and m.received_at<=a.created_at and m.taken_at>=a.created_at and m.taken_at<=statement_timestamp()
      and exists(select 1 from public.cl360_saas_application_events e
        where e.workspace_id=a.workspace_id and e.application_id=a.id and e.actor_user_id=a.created_by
          and e.version=1 and e.before_stage is null and e.after_stage='new'
          and e.occurred_at>=m.received_at and e.occurred_at<=m.taken_at)
  ) select count(*)::integer,coalesce(jsonb_agg(jsonb_build_object('source',source,'received_at',received_at,
      'recorded_at',taken_at,'notice_version',notice_version,'revoked_at',null) order by taken_at),'[]'::jsonb)
    into n,items from verified;
  -- Ambiguity does not silently become verified evidence. Do not expose receipt ids or answers.
  if n>1 then raise exception 'intake_evidence_ambiguous' using errcode='22023'; end if;
  -- Messenger: a human-confirmed, still-authorized link is evidence of an origin
  -- relationship only. It is never a consent receipt or completed preinterview.
  select items||coalesce(jsonb_agg(jsonb_build_object('source','messenger_link',
        'received_at',x.confirmed_at,'recorded_at',x.confirmed_at,'notice_version',null,'revoked_at',null)),'[]'::jsonb)
    into items from (
      select l.confirmed_at from public.cl360_saas_messenger_application_links l
      join public.conversations c on (c.workspace_id,c.id,c.contact_id)=(l.workspace_id,l.conversation_id,l.contact_id)
      join public.cl360_saas_messenger_thread_access t on (t.workspace_id,t.conversation_id)=(l.workspace_id,l.conversation_id)
      where l.workspace_id=a.workspace_id and l.application_id=a.id and l.confirmed_by=actor
        and l.revoked_at is null and c.assigned_user_id=actor and c.channel='messenger' and t.enabled
        and l.confirmed_at>statement_timestamp()-interval '30 days' and l.confirmed_at<=statement_timestamp()
      order by l.confirmed_at desc limit 1
    ) x;
  return jsonb_build_object('application_id',a.id,'sources',items);
end $$;
revoke all on function cl360_saas_private.current_intake_evidence(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.current_intake_evidence(uuid,uuid) to authenticated;
create or replace function public.cl360_saas_current_intake_evidence(p_workspace uuid,p_application uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select cl360_saas_private.current_intake_evidence(p_workspace,p_application)
$$;
revoke all on function public.cl360_saas_current_intake_evidence(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_current_intake_evidence(uuid,uuid) to authenticated;
commit;
