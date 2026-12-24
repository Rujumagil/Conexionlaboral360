-- Local candidate; install after F3 candidate and F3-F8 migrations. No activation. Requires native PG17 concurrency verification.
begin;
create or replace function cl360_saas_private.f3_registered_evidence(p_workspace uuid,p_application uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a public.cl360_saas_applications%rowtype; result jsonb;
begin
 if auth.uid() is null or cl360_saas_private.caller_recruitment_role(p_workspace) is distinct from 'recruiter' then raise exception 'f3_evidence_unavailable' using errcode='42501';end if;
 select * into a from public.cl360_saas_applications x where (x.workspace_id,x.id,x.assigned_user_id)=(p_workspace,p_application,auth.uid());
 if not found then raise exception 'f3_evidence_unavailable' using errcode='42501';end if;
 select jsonb_build_object('registered_at',l.recorded_at,'completed_at',s.completed_at,'notice_version',s.notice_version,'source','thay_web') into result
 from cl360_saas_private.f3_registration_ledger l join cl360_saas_private.eterni_web_queue q on q.id=l.receipt_id
 join cl360_saas_private.freelance_interview_sessions s on s.receipt_id=q.id
 where (l.workspace_id,l.application_id,l.vacancy_id,l.recruiter_id,l.technical_actor_id,l.receipt_id)=(a.workspace_id,a.id,a.vacancy_id,a.assigned_user_id,a.created_by,a.request_id)
 and l.state='registered' and (q.workspace_id,q.application_id,q.vacancy_id,q.recruiter_id)=(l.workspace_id,l.application_id,l.vacancy_id,l.recruiter_id)
 and (s.workspace_id,s.vacancy_id,s.recruiter_id)=(q.workspace_id,q.vacancy_id,q.recruiter_id)
 and s.status='complete' and s.revoked_at is null and not exists(select 1 from cl360_saas_private.freelance_interview_arco ar where ar.receipt_id=q.id) and s.consent_at<=q.received_at and q.received_at<=s.completed_at and s.completed_at<=a.created_at
 and q.taken_at>=a.created_at and q.taken_at<=statement_timestamp() and q.received_at>statement_timestamp()-interval '30 days' and q.screening is not null and q.notice_version=s.notice_version and s.started_at>statement_timestamp()-interval '30 days'
 and exists(select 1 from public.cl360_saas_application_events e where (e.workspace_id,e.application_id,e.actor_user_id)=(a.workspace_id,a.id,a.created_by) and e.version=1 and e.before_stage is null and e.after_stage='new' and e.occurred_at=a.created_at);
 return jsonb_build_object('application_id',p_application,'automatic_registration',result);
end $$;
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
       and not exists(select 1 from cl360_saas_private.freelance_interview_arco a_req where a_req.receipt_id=q.id)
      union all
    select 'web_freelance',q.received_at,q.taken_at,q.notice_version
      from cl360_saas_private.eterni_web_queue q
      join public.cl360_saas_vacancies v on (v.workspace_id,v.id)=(q.workspace_id,q.vacancy_id)
      where (q.workspace_id,q.application_id,q.vacancy_id,q.recruiter_id,q.id)=(a.workspace_id,a.id,a.vacancy_id,a.assigned_user_id,a.request_id)
       and a.created_by is distinct from a.assigned_user_id
       and v.code ~ '^SPCE-VAC-[0-9]{3}$' and q.notice_version='eterni-freelance-web-v1'
       and jsonb_typeof(cl360_saas_private.f3_registered_evidence(p_workspace,p_application)->'automatic_registration') = 'object'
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
create or replace function cl360_saas_private.freelance_interview_evidence(p_workspace uuid,p_application uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid(); a public.cl360_saas_applications%rowtype; evidence jsonb;
begin
 if actor is null or cl360_saas_private.caller_recruitment_role(p_workspace) is distinct from 'recruiter' then
  raise exception 'interview_evidence_unavailable' using errcode='42501'; end if;
 select * into a from public.cl360_saas_applications x where x.workspace_id=p_workspace and x.id=p_application and x.assigned_user_id=actor;
 if not found then raise exception 'interview_evidence_unavailable' using errcode='42501'; end if;
 select jsonb_build_object('completed_at',s.completed_at,'notice_version',s.interview_notice_version)
 into evidence from cl360_saas_private.freelance_interview_sessions s
 join cl360_saas_private.eterni_web_queue q on q.id=s.receipt_id
 where (q.workspace_id,q.application_id,q.vacancy_id,q.id)=(a.workspace_id,a.id,a.vacancy_id,a.request_id)
 and (q.recruiter_id=a.created_by or (q.recruiter_id=a.assigned_user_id and a.created_by is distinct from a.assigned_user_id and jsonb_typeof(cl360_saas_private.f3_registered_evidence(p_workspace,p_application)->'automatic_registration') = 'object'))
 and not exists(select 1 from cl360_saas_private.freelance_interview_arco ar where ar.receipt_id=q.id)
 and (s.workspace_id,s.vacancy_id,s.recruiter_id)=(q.workspace_id,q.vacancy_id,q.recruiter_id)
 and s.status='complete' and s.revoked_at is null and s.consent_at<=q.received_at and q.received_at<=s.completed_at
 and s.completed_at<=q.taken_at and q.taken_at<=statement_timestamp() and s.started_at>statement_timestamp()-interval '30 days'
 and q.screening is not null and q.notice_version=s.notice_version;
 return jsonb_build_object('application_id',p_application,'preinterview',evidence);
end $$;
CREATE OR REPLACE FUNCTION cl360_saas_private.dossier_record(w uuid,a uuid,expected_revision integer,k text,expected_sequence bigint,request uuid,new_state text,method text,confirm boolean)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid(); v uuid; pr cl360_saas_private.dossier_profile; previous cl360_saas_private.dossier_event; current_sequence bigint; result bigint; origin jsonb; kind text; receipt_received timestamptz; receipt_recorded timestamptz; notice text;
BEGIN
 IF actor IS NULL OR confirm IS DISTINCT FROM true OR request IS NULL OR expected_sequence IS NULL OR expected_revision IS NULL OR k IS NULL OR new_state IS NULL OR method IS NULL THEN RAISE EXCEPTION 'invalid evidence'; END IF;
 PERFORM cl360_saas_private.lock_recruiter(w);
 SELECT vacancy_id INTO v FROM public.cl360_saas_applications WHERE workspace_id=w AND id=a AND assigned_user_id=actor AND stage NOT IN ('closed','hired');
 IF v IS NULL THEN RAISE EXCEPTION 'not authorized'; END IF;
 PERFORM 1 FROM public.cl360_saas_vacancies WHERE workspace_id=w AND id=v AND status='active' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'not authorized'; END IF;
 PERFORM 1 FROM public.cl360_saas_vacancy_recruiters WHERE workspace_id=w AND vacancy_id=v AND user_id=actor AND active FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'not authorized'; END IF;
 PERFORM 1 FROM public.cl360_saas_applications WHERE workspace_id=w AND id=a AND vacancy_id=v AND assigned_user_id=actor AND stage NOT IN ('closed','hired') FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'not authorized'; END IF;
 PERFORM 1 FROM public.cl360_saas_applications WHERE workspace_id=w AND id=a AND vacancy_id=v AND assigned_user_id=actor FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'not authorized'; END IF;
 SELECT * INTO pr FROM cl360_saas_private.dossier_profile WHERE workspace_id=w AND vacancy_id=v ORDER BY revision DESC LIMIT 1;
 IF NOT FOUND OR pr.revision<>expected_revision OR NOT (k=ANY(pr.required_keys)) THEN RAISE EXCEPTION 'stale or unconfigured checklist'; END IF;
 origin:=cl360_saas_private.dossier_verified_origin(w,a);
 IF origin IS NULL THEN RAISE EXCEPTION 'valid consented origin needed'; END IF;
 kind:=origin->>'source'; receipt_received:=(origin->>'received_at')::timestamptz; receipt_recorded:=(origin->>'recorded_at')::timestamptz; notice:=origin->>'notice_version';
 -- Lock underlying canonical receipt as well. The exact scope is already validated by PR217.
 CASE kind
 WHEN 'web_qualtia' THEN PERFORM 1 FROM cl360_saas_private.qual_intake_queue q JOIN public.cl360_saas_applications ap ON (ap.workspace_id,ap.id,ap.vacancy_id,ap.created_by,ap.request_id)=(q.workspace_id,q.application_id,q.vacancy_id,q.recruiter_id,q.id) WHERE ap.workspace_id=w AND ap.id=a AND q.notice_version=notice AND q.received_at=receipt_received AND q.taken_at=receipt_recorded FOR SHARE OF q;
 WHEN 'web_liverpool' THEN PERFORM 1 FROM cl360_saas_private.lvp_intake_queue q JOIN public.cl360_saas_applications ap ON (ap.workspace_id,ap.id,ap.vacancy_id,ap.created_by,ap.request_id)=(q.workspace_id,q.application_id,q.vacancy_id,q.recruiter_id,q.id) WHERE ap.workspace_id=w AND ap.id=a AND q.notice_version=notice AND q.received_at=receipt_received AND q.taken_at=receipt_recorded FOR SHARE OF q;
 WHEN 'web_freelance' THEN PERFORM 1 FROM cl360_saas_private.eterni_web_queue q
 JOIN public.cl360_saas_applications ap ON (ap.workspace_id,ap.id,ap.vacancy_id,ap.request_id)=(q.workspace_id,q.application_id,q.vacancy_id,q.id)
 WHERE ap.workspace_id=w AND ap.id=a AND q.notice_version=notice AND q.received_at=receipt_received AND q.taken_at=receipt_recorded
 AND (q.recruiter_id=ap.created_by OR (q.recruiter_id=ap.assigned_user_id AND ap.created_by IS DISTINCT FROM ap.assigned_user_id AND jsonb_typeof(cl360_saas_private.f3_registered_evidence(w,a)->'automatic_registration') = 'object'))
 FOR SHARE OF q;
 ELSE RAISE EXCEPTION 'valid consented origin needed'; END CASE;
 IF NOT FOUND THEN RAISE EXCEPTION 'origin no longer available'; END IF;
 IF cl360_saas_private.dossier_verified_origin(w,a) IS DISTINCT FROM origin THEN RAISE EXCEPTION 'origin no longer available'; END IF;
 SELECT * INTO previous FROM cl360_saas_private.dossier_event WHERE workspace_id=w AND application_id=a AND request_id=request;
 IF FOUND THEN
   IF (previous.revision,previous.criterion,previous.source_kind,previous.source_received_at,previous.source_recorded_at,previous.notice_version,previous.state,previous.review_method,previous.reviewed_by)
    IS DISTINCT FROM (expected_revision,k,kind,receipt_received,receipt_recorded,notice,new_state,method,actor) THEN RAISE EXCEPTION 'request conflict'; END IF;
   RETURN previous.sequence;
 END IF;
 -- Any receipt identity change requires a fresh human review revision.
 IF EXISTS(SELECT 1 FROM cl360_saas_private.dossier_event WHERE workspace_id=w AND application_id=a AND revision=expected_revision AND criterion=k AND (source_kind,source_received_at,source_recorded_at,notice_version) IS DISTINCT FROM (kind,receipt_received,receipt_recorded,notice)) THEN RAISE EXCEPTION 'different evidence source requires new review revision'; END IF;
 SELECT coalesce(max(sequence),0) INTO current_sequence FROM cl360_saas_private.dossier_event WHERE workspace_id=w AND application_id=a AND revision=expected_revision AND criterion=k;
 IF current_sequence<>expected_sequence THEN RAISE EXCEPTION 'stale criterion'; END IF;
 INSERT INTO cl360_saas_private.dossier_event(workspace_id,application_id,vacancy_id,revision,criterion,request_id,source_kind,source_received_at,source_recorded_at,notice_version,state,review_method,reviewed_by,expires_at)
 VALUES(w,a,v,expected_revision,k,request,kind,receipt_received,receipt_recorded,notice,new_state,method,actor,receipt_received+interval '30 days') RETURNING sequence INTO result;
 -- No update to application stage, score, ranking, interview or candidate decision.
 RETURN result;
END $$;


commit;
