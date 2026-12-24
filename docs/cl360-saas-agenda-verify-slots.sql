-- CL360 Phase 5 candidate only. Additive read-only verifier of explicit recruiter slots.
-- Requires canonical interviews, application and recruiter role guard. No availability
-- is inferred from a gap: authenticated recruiter supplies their explicitly declared slots.
begin;
create or replace function cl360_saas_private.agenda_verify_slots(
 p_workspace uuid,p_application uuid,p_slots jsonb,p_from timestamptz,p_until timestamptz,
 p_reschedule_interview uuid default null
) returns jsonb language plpgsql stable security definer set search_path='' set timezone='UTC' as $$
declare
 v_actor uuid:=auth.uid(); v_app public.cl360_saas_applications%rowtype;
 v_now timestamptz:=statement_timestamp(); v_row jsonb; v_id uuid; v_ids uuid[]:='{}';
 v_start timestamptz; v_end timestamptz; v_mode text; v_location text; v_slots jsonb:='[]';
begin
 if v_actor is null or cl360_saas_private.caller_recruitment_role(p_workspace) is null
 then raise exception 'agenda_unavailable' using errcode='42501'; end if;
 select * into v_app from public.cl360_saas_applications
 where workspace_id=p_workspace and id=p_application and assigned_user_id=v_actor
 and stage not in ('hired','closed');
 if not found then raise exception 'agenda_unavailable' using errcode='42501'; end if;
 if p_reschedule_interview is not null and not exists (
   select 1 from public.cl360_saas_interviews where workspace_id=p_workspace and application_id=p_application
   and id=p_reschedule_interview and status in ('scheduled','confirmed')
 ) then raise exception 'agenda_unavailable' using errcode='42501'; end if;
 if p_slots is null or jsonb_typeof(p_slots)<>'array' or p_from is null or p_until is null
 or not isfinite(p_from) or not isfinite(p_until) or p_until<=p_from or p_until-p_from>interval '43 days'
 then raise exception 'invalid_agenda_range' using errcode='22023'; end if;
 if jsonb_array_length(p_slots) not between 1 and 20
 then raise exception 'invalid_agenda_slots' using errcode='22023'; end if;
 for v_row in select value from jsonb_array_elements(p_slots) loop
  if jsonb_typeof(v_row) is distinct from 'object'
  or (v_row->>'startsAt') is null or (v_row->>'endsAt') is null
  or (v_row->>'startsAt') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$'
  or (v_row->>'endsAt') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$'
  or (v_row->>'slotId') is null or (v_row->>'mode') is null
  or (v_row ? 'location' and jsonb_typeof(v_row->'location') not in ('null','string'))
  then raise exception 'invalid_agenda_slot' using errcode='22023'; end if;
  v_start:=(v_row->>'startsAt')::timestamptz; v_end:=(v_row->>'endsAt')::timestamptz;
  v_id:=(v_row->>'slotId')::uuid; v_mode:=v_row->>'mode'; v_location:=nullif(btrim(v_row->>'location'),'');
  if v_start<=v_now or v_start>v_now+interval '366 days' or v_start<p_from or v_end>p_until
  or v_end<=v_start or v_end-v_start>interval '8 hours' or v_mode not in ('in_person','phone','video')
  or char_length(coalesce(v_location,''))>180 or v_id=any(v_ids)
  then raise exception 'invalid_agenda_slot' using errcode='22023'; end if;
  v_ids:=array_append(v_ids,v_id);
  -- No details about another recruiter or candidate leave the function.
  if not exists (
   select 1 from public.cl360_saas_interviews i join public.cl360_saas_applications a
    on (a.workspace_id,a.id)=(i.workspace_id,i.application_id)
   where i.workspace_id=p_workspace and (a.person_id=v_app.person_id or a.assigned_user_id=v_actor)
   and i.status in ('scheduled','confirmed') and i.id is distinct from p_reschedule_interview
   and i.starts_at<v_end and i.ends_at>v_start
  ) then
   v_slots:=v_slots||jsonb_build_array(jsonb_build_object('slotId',v_id,'startsAt',v_start,'endsAt',v_end,'mode',v_mode,'location',v_location));
  end if;
 end loop;
 return jsonb_build_object('workspaceId',p_workspace,'applicationId',p_application,'personId',v_app.person_id,
  'recruiterId',v_actor,'source','authorized_recruiter_and_canonical_conflicts','complete',true,
  'checkedAt',v_now,'from',p_from,'until',p_until,'declaredSlots',v_slots,'busy','[]'::jsonb);
end $$;
revoke all on function cl360_saas_private.agenda_verify_slots(uuid,uuid,jsonb,timestamptz,timestamptz,uuid) from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.agenda_verify_slots(uuid,uuid,jsonb,timestamptz,timestamptz,uuid) to authenticated;
create or replace function public.cl360_saas_agenda_verify_slots(
 p_workspace uuid,p_application uuid,p_slots jsonb,p_from timestamptz,p_until timestamptz,p_reschedule_interview uuid default null
) returns jsonb language sql stable security invoker set search_path='' as $$
 select cl360_saas_private.agenda_verify_slots(p_workspace,p_application,p_slots,p_from,p_until,p_reschedule_interview)
$$;
revoke all on function public.cl360_saas_agenda_verify_slots(uuid,uuid,jsonb,timestamptz,timestamptz,uuid) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_agenda_verify_slots(uuid,uuid,jsonb,timestamptz,timestamptz,uuid) to authenticated;
commit;
