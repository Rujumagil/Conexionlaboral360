-- Read-only diagnostic projection. Depends on F3-F8 and autoregistration/evidence
-- candidates. No gate activation, writes, promotion, score, or recruitment decision.
begin;
create or replace function cl360_saas_private.f3_pipeline_readiness(p_workspace uuid,p_application uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.cl360_saas_applications%rowtype; actor uuid:=auth.uid();
        origin jsonb; pre jsonb; dossier jsonb; registered boolean;
        human_contact boolean; intake_confirmed boolean; pre_confirmed boolean;
        docs_confirmed boolean; has_attended boolean; has_hired boolean;
        latest_interview record; latest_status text; ready_to_cite boolean;
        phase text; review_required boolean; review_reason text; ref text;
        pilot_gate_active boolean; auto_scope_active boolean;
begin
 if actor is null or cl360_saas_private.caller_recruitment_role(p_workspace) is distinct from 'recruiter' then
  raise exception 'pipeline_evidence_unavailable' using errcode='42501';
 end if;
 select x.* into a
 from public.cl360_saas_applications x
 join public.cl360_saas_vacancy_recruiters vr
  on (vr.workspace_id,vr.vacancy_id,vr.user_id)=(x.workspace_id,x.vacancy_id,x.assigned_user_id)
 join public.cl360_saas_vacancies v on (v.workspace_id,v.id)=(x.workspace_id,x.vacancy_id)
 join cl360_saas_private.eterni_web_queue q on (q.workspace_id,q.application_id,q.vacancy_id,q.id,q.recruiter_id)=(x.workspace_id,x.id,x.vacancy_id,x.request_id,x.assigned_user_id)
 where (x.workspace_id,x.id,x.assigned_user_id)=(p_workspace,p_application,actor)
 and vr.active and v.status='active' and v.code ~ '^SPCE-VAC-[0-9]{3}$';
 if not found then raise exception 'pipeline_evidence_unavailable' using errcode='42501';end if;
 -- Existing snapshot acquires membership/vacancy/application share locks in canonical order.
 -- Re-read the stage once protected by those locks: do not combine a stale ATS version
 -- with dossier evidence from a concurrently completed human action.
 dossier:=cl360_saas_private.dossier_snapshot(p_workspace,p_application);
 select x.* into strict a from public.cl360_saas_applications x
 where (x.workspace_id,x.id,x.assigned_user_id,x.vacancy_id)=(p_workspace,p_application,actor,(dossier->>'vacancyId')::uuid);
 -- Canonical helpers verify receipt/consent, assigned human, source and technical-actor ledger.
 -- Check after dossier snapshot too; withdrawal may happen independently of ATS locks.
 origin:=cl360_saas_private.current_intake_evidence(p_workspace,p_application);
 pre:=cl360_saas_private.freelance_interview_evidence(p_workspace,p_application);
 intake_confirmed:=exists(select 1 from jsonb_array_elements(origin->'sources') s where s->>'source'='web_freelance' and s->>'notice_version' is not null and s->>'revoked_at' is null);
 pre_confirmed:=intake_confirmed and jsonb_typeof(pre->'preinterview')='object';
 docs_confirmed:=pre_confirmed and coalesce((dossier->>'documentationComplete')::boolean,false);
 registered:=exists(select 1 from public.cl360_saas_application_events e where (e.workspace_id,e.application_id,e.actor_user_id,e.version)=(a.workspace_id,a.id,a.created_by,1) and e.before_stage is null and e.after_stage='new');
 human_contact:=exists(select 1 from public.cl360_saas_application_events e where (e.workspace_id,e.application_id,e.actor_user_id)=(a.workspace_id,a.id,actor) and e.after_stage='contacted' and e.version<=a.version);
 has_hired:=a.stage='hired' and a.hired_at is not null and exists(select 1 from public.cl360_saas_application_events e where (e.workspace_id,e.application_id,e.actor_user_id,e.version)=(a.workspace_id,a.id,actor,a.version) and e.before_stage='evaluation' and e.after_stage='hired');
 -- The latest real appointment is shown separately; an attended row without its event is not proof.
 select i.id,i.status,i.version,i.starts_at,i.outcome_at,
 exists(select 1 from public.cl360_saas_interview_events e where (e.workspace_id,e.interview_id,e.version)=(i.workspace_id,i.id,i.version)
   and e.after_state->>'status'=i.status
   and case i.status when 'confirmed' then e.action='confirm'
     when 'attended' then e.action='attend' and e.actor_user_id=i.outcome_by and i.outcome_at is not null and e.occurred_at=i.outcome_at and i.outcome_at>=i.starts_at
     when 'no_show' then e.action='no_show' and e.actor_user_id=i.outcome_by and i.outcome_at is not null and e.occurred_at=i.outcome_at
     when 'cancelled' then e.action='cancel' and e.actor_user_id=i.outcome_by and i.outcome_at is not null and e.occurred_at=i.outcome_at
     when 'scheduled' then e.action in ('schedule','reschedule') else false end) verified
 into latest_interview
 from public.cl360_saas_interviews i where (i.workspace_id,i.application_id)=(a.workspace_id,a.id)
 order by i.starts_at desc,i.id limit 1;
 if found then latest_status:=case when latest_interview.verified then latest_interview.status else 'unverified' end;end if;
 select exists(select 1 from public.cl360_saas_interviews i join public.cl360_saas_interview_events e
 on (e.workspace_id,e.interview_id,e.version)=(i.workspace_id,i.id,i.version)
 where (i.workspace_id,i.application_id)=(a.workspace_id,a.id) and i.status='attended' and i.outcome_at is not null
 and e.action='attend' and e.actor_user_id=i.outcome_by and e.after_state->>'status'='attended' and e.occurred_at=i.outcome_at and i.outcome_at>=i.starts_at)
 into has_attended;
 ready_to_cite:=registered and pre_confirmed and docs_confirmed and a.stage in ('new','contacted','interview','evaluation')
   and not has_attended and latest_status is null;
 if cl360_saas_private.current_intake_evidence(p_workspace,p_application) is distinct from origin
 or cl360_saas_private.freelance_interview_evidence(p_workspace,p_application) is distinct from pre then
   intake_confirmed:=false;pre_confirmed:=false;docs_confirmed:=false;ready_to_cite:=false;
 end if;
 review_reason:=case when not registered then 'unverified_registration'
 when not intake_confirmed or not pre_confirmed then 'origin_or_preinterview_not_verified'
 when latest_status in ('no_show','cancelled','unverified') then 'appointment_requires_review'
 when a.stage='hired' and not (has_hired and docs_confirmed and has_attended) then 'hiring_evidence_incomplete'
 when not docs_confirmed then 'dossier_requires_review' end;
 review_required:=review_reason is not null;
 phase:=case
  when has_hired then 'hired_recorded'
  when a.stage='hired' then 'review'
  when a.stage='closed' then 'closed'
  when not registered or not intake_confirmed or not pre_confirmed then 'review'
  when latest_status='unverified' then 'review'
  when has_attended then 'interview_attended'
  when latest_status in ('confirmed','scheduled') then 'interview_'||latest_status
  when latest_status in ('no_show','cancelled') then 'review'
  when ready_to_cite then 'ready_to_cite'
  else 'preinterview_complete' end;
 -- Current gate state is separate from historical evidence. It is never inferred
 -- from a completed session or claim, nor advertised as anonymous permission.
 select 'ET-'||substring(v.code from 10) into ref from public.cl360_saas_vacancies v where (v.workspace_id,v.id)=(a.workspace_id,a.vacancy_id);
 select exists(select 1 from cl360_saas_private.freelance_interview_gate g
   join cl360_saas_private.eterni_web_gate wg on wg.singleton and wg.enabled
   where g.singleton and g.enabled and g.notice_digest='eef63848ef6b85ec4c2f9d875c783fb2b922bd423d02b95d9817785eed1d20a3'
   and g.invite_digest is not null and ref=any(g.pilot_refs)
   and g.expires_at>statement_timestamp() and g.expires_at<=statement_timestamp()+interval '24 hours'
   and g.last_pruned_at>=statement_timestamp()-interval '26 hours'
   and (select count(*) from cl360_saas_private.eterni_web_route(ref))=1
   and exists(select 1 from cl360_saas_private.eterni_web_route(ref) r where (r.workspace_id,r.vacancy_id,r.recruiter_id)=(a.workspace_id,a.vacancy_id,actor))
   and cl360_saas_private.freelance_interview_listing(ref) is not null)
 into pilot_gate_active;
 -- Optional automatic registration is additionally constrained to exact scope, quota and
 -- technical identity. This field reflects SQL gates only, not Edge/runtime delivery.
 select pilot_gate_active and exists(select 1 from cl360_saas_private.f3_registration_scope s
   where (s.workspace_id,s.vacancy_id,s.recruiter_id)=(a.workspace_id,a.vacancy_id,actor) and s.enabled and s.expires_at>statement_timestamp()
   and not exists(select 1 from auth.users u where u.id=s.technical_actor_id)
   and (select count(*) from cl360_saas_private.f3_registration_ledger l where (l.workspace_id,l.vacancy_id,l.recruiter_id,l.technical_actor_id)=(s.workspace_id,s.vacancy_id,s.recruiter_id,s.technical_actor_id) and l.state='registered')<s.max_registrations)
 into auto_scope_active;
 -- Intentionally no person/contact UUID, phone, answer, note, score or claim that
 -- completion means candidate viability. Prior real hires remain visible despite withdrawal.
 return jsonb_build_object('workspace_id',p_workspace,'application_id',a.id,'canonicalStage',a.stage,'canonicalVersion',a.version,
  'phase',phase,'registered',registered,'contactReceived',intake_confirmed,'humanContactRecorded',human_contact,
  'preinterviewComplete',pre_confirmed,'dossierComplete',docs_confirmed,'requiredCount',dossier->'requiredCount','humanConfirmedCount',dossier->'humanConfirmedCount',
  'readyForCitation',ready_to_cite,'latestInterview',latest_status,'attendanceRecorded',has_attended,'hiredRecorded',has_hired,
  'reviewRequired',review_required,'reviewReason',review_reason,'pilotGateActive',pilot_gate_active,'autoRegistrationScopeActive',auto_scope_active);
end $$;
create or replace function public.cl360_saas_f3_pipeline_readiness(p_workspace uuid,p_application uuid)
returns jsonb language sql security invoker set search_path='' as $$ select cl360_saas_private.f3_pipeline_readiness(p_workspace,p_application) $$;
revoke all on function cl360_saas_private.f3_pipeline_readiness(uuid,uuid), public.cl360_saas_f3_pipeline_readiness(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.f3_pipeline_readiness(uuid,uuid), public.cl360_saas_f3_pipeline_readiness(uuid,uuid) to authenticated;
commit;
