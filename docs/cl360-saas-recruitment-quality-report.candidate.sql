-- Read-only candidate. Complements, does not replace, operational F7.
-- No automated suitability/eligibility decision, no contract verification.
BEGIN;
CREATE OR REPLACE FUNCTION cl360_saas_private.metrics_explicit_qa_marker(value text)
RETURNS boolean LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT coalesce(lower(btrim(value)) ~ '^\[?(qa[[:space:]]+(cl360|et-[0-9]{3}|[0-9]+)|cl360[[:space:]]+qa|prueba[[:space:]]+(cl360|et-[0-9]{3}|[0-9]+)|candidato[[:space:]]+prueba[[:space:]]+[0-9]+)([[:space:][:punct:]]|$)',false)
$$;
REVOKE ALL ON FUNCTION cl360_saas_private.metrics_explicit_qa_marker(text) FROM PUBLIC,anon,authenticated,service_role;
-- Current source verification stays authoritative. Ambiguous origins are not evidence.
CREATE OR REPLACE FUNCTION cl360_saas_private.metrics_current_web_origin(w uuid,a uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE rows jsonb;
BEGIN
 SELECT jsonb_agg(x) INTO rows FROM jsonb_array_elements(cl360_saas_private.current_intake_evidence(w,a)->'sources') x
 WHERE x->>'source' IN ('web_qualtia','web_liverpool','web_freelance')
   AND x->>'notice_version' IS NOT NULL AND x->>'revoked_at' IS NULL;
 IF jsonb_array_length(rows)=1 THEN RETURN rows->0; END IF;
 RETURN NULL;
EXCEPTION WHEN invalid_parameter_value THEN RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION cl360_saas_private.metrics_current_web_origin(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION cl360_saas_private.recruitment_quality_report(p_workspace uuid,p_from date,p_until date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' SET timezone='UTC' AS $$
DECLARE actor uuid:=auth.uid(); v_now timestamptz:=statement_timestamp(); v_from timestamptz; v_until timestamptz; result jsonb;
BEGIN
 IF actor IS NULL OR cl360_saas_private.caller_recruitment_role(p_workspace) IS DISTINCT FROM 'recruiter'
 THEN RAISE EXCEPTION 'quality_report_unavailable' USING errcode='42501'; END IF;
 IF p_from IS NULL OR p_until IS NULL OR NOT isfinite(p_from) OR NOT isfinite(p_until)
 OR p_from<date '2000-01-01' OR p_until>date '2100-01-01' OR p_until-p_from NOT BETWEEN 1 AND 93
 THEN RAISE EXCEPTION 'invalid_quality_period' USING errcode='22023'; END IF;
 v_from:=p_from::timestamp AT TIME ZONE 'America/Mexico_City';
 v_until:=p_until::timestamp AT TIME ZONE 'America/Mexico_City';
 WITH eligible AS MATERIALIZED (
 SELECT a.* FROM public.cl360_saas_applications a
 WHERE a.workspace_id=p_workspace AND a.assigned_user_id=actor
   AND a.created_at>=v_from AND a.created_at<v_until AND a.created_at<=v_now
 ), marked_people AS MATERIALIZED (
 -- Names are inspected only for explicit, documented QA conventions; never returned.
 -- Also check a retained, exactly linked queue marker. Unmarked is not verified-real.
 SELECT DISTINCT a.person_id FROM eligible a JOIN public.cl360_saas_people p ON (p.workspace_id,p.id)=(a.workspace_id,a.person_id)
 WHERE cl360_saas_private.metrics_explicit_qa_marker(p.full_name)
 OR EXISTS(
 SELECT 1 FROM cl360_saas_private.eterni_web_queue q
 WHERE (q.workspace_id,q.application_id,q.vacancy_id,q.recruiter_id,q.id)=(a.workspace_id,a.id,a.vacancy_id,a.created_by,a.request_id)
 AND cl360_saas_private.metrics_explicit_qa_marker(q.name))
 OR EXISTS(
 SELECT 1 FROM cl360_saas_private.qual_intake_queue q
 WHERE (q.workspace_id,q.application_id,q.vacancy_id,q.recruiter_id,q.id)=(a.workspace_id,a.id,a.vacancy_id,a.created_by,a.request_id)
 AND cl360_saas_private.metrics_explicit_qa_marker(q.name))
 OR EXISTS(
 SELECT 1 FROM cl360_saas_private.lvp_intake_queue q
 WHERE (q.workspace_id,q.application_id,q.vacancy_id,q.recruiter_id,q.id)=(a.workspace_id,a.id,a.vacancy_id,a.created_by,a.request_id)
 AND cl360_saas_private.metrics_explicit_qa_marker(q.name))
 OR EXISTS(
 SELECT 1 FROM public.cl360_saas_messenger_application_links l
 JOIN cl360_saas_private.official_staff_test_grants t ON t.conversation_id=l.conversation_id
 JOIN public.cl360_official_staff_human_grant g ON g.grant_id=t.grant_id AND g.workspace_id=l.workspace_id
 WHERE (l.workspace_id,l.application_id)=(a.workspace_id,a.id)
 AND g.approved_at<=v_now)
 ), unmarked AS MATERIALIZED (
 SELECT a.* FROM eligible a WHERE NOT EXISTS(SELECT 1 FROM marked_people m WHERE m.person_id=a.person_id)
 ), cohort AS MATERIALIZED (
 SELECT a.* FROM unmarked a WHERE EXISTS(
 SELECT 1 FROM public.cl360_saas_application_events e WHERE (e.workspace_id,e.application_id)=(a.workspace_id,a.id)
 AND e.version=1 AND e.before_stage IS NULL AND e.after_stage='new' AND e.actor_user_id=a.created_by
 AND e.occurred_at>=v_from AND e.occurred_at<v_until AND e.occurred_at<=v_now)
 ), source_profiles AS MATERIALIZED (
 SELECT a.*,pr.revision,pr.required_keys,pr.approved_at profile_approved_at,
   cl360_saas_private.metrics_current_web_origin(a.workspace_id,a.id) origin
 FROM cohort a LEFT JOIN LATERAL (
  SELECT d.revision,d.required_keys,d.approved_at FROM cl360_saas_private.dossier_profile d
  WHERE (d.workspace_id,d.vacancy_id)=(a.workspace_id,a.vacancy_id) AND d.approved_at<=v_now
  ORDER BY d.revision DESC LIMIT 1
 ) pr ON true
 ), features AS (
 SELECT a.*,
 EXISTS(SELECT 1 FROM public.cl360_saas_application_events e WHERE (e.workspace_id,e.application_id)=(a.workspace_id,a.id)
   AND e.version>1 AND e.version<=a.version AND e.before_stage='new' AND e.after_stage='contacted' AND e.occurred_at BETWEEN a.created_at AND v_now) contacted,
 EXISTS(SELECT 1 FROM public.cl360_saas_interviews i JOIN public.cl360_saas_interview_events e ON (e.workspace_id,e.interview_id)=(i.workspace_id,i.id)
   WHERE (i.workspace_id,i.application_id)=(a.workspace_id,a.id) AND e.version=1 AND e.action='schedule' AND e.actor_user_id=i.created_by
    AND e.after_state->>'status'='scheduled' AND e.occurred_at BETWEEN a.created_at AND v_now) scheduled,
 EXISTS(SELECT 1 FROM public.cl360_saas_interviews i JOIN public.cl360_saas_interview_events e ON (e.workspace_id,e.interview_id)=(i.workspace_id,i.id)
   WHERE (i.workspace_id,i.application_id)=(a.workspace_id,a.id) AND e.version=i.version AND e.action='attend' AND i.status='attended'
    AND e.after_state->>'status'='attended' AND e.actor_user_id=i.outcome_by AND e.occurred_at=i.outcome_at AND e.occurred_at BETWEEN a.created_at AND v_now) attended,
 EXISTS(SELECT 1 FROM public.cl360_saas_application_events e WHERE (e.workspace_id,e.application_id)=(a.workspace_id,a.id)
   AND e.version=a.version AND a.stage='hired' AND e.before_stage='evaluation' AND e.after_stage='hired' AND a.hired_at<=v_now
    AND e.occurred_at BETWEEN a.created_at AND v_now) hired_stage,
 -- All checklist criteria must have the latest human-confirmed, currently valid evidence. Never interpret as a hire/eligibility decision.
 coalesce(a.origin IS NOT NULL AND cardinality(a.required_keys)>0 AND NOT EXISTS(
 SELECT 1 FROM unnest(a.required_keys) key
 LEFT JOIN LATERAL (
  SELECT d.* FROM cl360_saas_private.dossier_event d
  WHERE (d.workspace_id,d.application_id,d.vacancy_id,d.revision,d.criterion)=(a.workspace_id,a.id,a.vacancy_id,a.revision,key)
  ORDER BY d.sequence DESC LIMIT 1
 ) d ON true
 WHERE (d.state='human_confirmed' AND d.review_method IN ('human_interview','offline_document_seen')
 AND (key NOT IN ('education_certificate','license_valid','documents_ready','cv_ready') OR d.review_method='offline_document_seen')
 AND d.reviewed_at BETWEEN greatest(a.created_at,a.profile_approved_at) AND v_now AND d.expires_at>v_now
 AND (d.source_kind,d.source_received_at,d.source_recorded_at,d.notice_version)=
 (a.origin->>'source',(a.origin->>'received_at')::timestamptz,(a.origin->>'recorded_at')::timestamptz,a.origin->>'notice_version')) IS NOT TRUE),false) checklist_complete
 FROM source_profiles a
 ), counts AS (
 SELECT count(*) applications,count(DISTINCT person_id) people,
 count(*) FILTER(WHERE origin IS NOT NULL) consented_application_count,
 count(*) FILTER(WHERE origin IS NOT NULL AND cardinality(required_keys)>0) checklist_configured_application_count,
 count(*) FILTER(WHERE checklist_complete) checklist_complete_application_count,
 count(DISTINCT person_id) FILTER(WHERE checklist_complete) checklist_complete_people,
 count(DISTINCT person_id) FILTER(WHERE contacted) contacted_people,
 count(DISTINCT person_id) FILTER(WHERE scheduled) scheduled_people,
 count(DISTINCT person_id) FILTER(WHERE attended) attended_people,
 count(DISTINCT person_id) FILTER(WHERE hired_stage) hired_stage_people
 FROM features
 )
 SELECT jsonb_build_object('schema_version',1,'source','canonical_recruitment_quality_current_assignment','scope','own_current_assignment',
 'workspace_id',p_workspace,'recruiter_id',actor,'cohort_from',p_from,'cohort_until_exclusive',p_until,'timezone','America/Mexico_City','as_of',v_now,
 'qa_excluded_applications',(SELECT count(*) FROM eligible)-(SELECT count(*) FROM unmarked),
 'qa_exclusion_status','explicit_markers_only_unmarked_not_verified_real',
 'excluded_missing_creation_evidence',(SELECT count(*) FROM unmarked)-(SELECT count(*) FROM cohort),
 'counts',to_jsonb(counts),
 'rates',jsonb_build_object('contact_rate_people',CASE WHEN people>0 THEN round(100.0*contacted_people/people,2) END,
 'schedule_rate_people',CASE WHEN people>0 THEN round(100.0*scheduled_people/people,2) END,
 'attendance_rate_people',CASE WHEN people>0 THEN round(100.0*attended_people/people,2) END,
 'hire_stage_rate_people',CASE WHEN people>0 THEN round(100.0*hired_stage_people/people,2) END,
 'checklist_confirmation_rate_applications',CASE WHEN checklist_configured_application_count>0 THEN round(100.0*checklist_complete_application_count/checklist_configured_application_count,2) END),
 'human_viability_decisions',NULL,'viability_rate',NULL,'effective_contracts',NULL,
 'quality_note','Current checklist completion is human evidence, not suitability. No explicit global viability decision or verified employment contracts are available.')
 INTO result FROM counts;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION cl360_saas_private.recruitment_quality_report(uuid,date,date) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION cl360_saas_private.recruitment_quality_report(uuid,date,date) TO authenticated;
CREATE OR REPLACE FUNCTION public.cl360_saas_recruitment_quality_report(p_workspace uuid,p_from date,p_until date)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT cl360_saas_private.recruitment_quality_report(p_workspace,p_from,p_until)
$$;
REVOKE ALL ON FUNCTION public.cl360_saas_recruitment_quality_report(uuid,date,date) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cl360_saas_recruitment_quality_report(uuid,date,date) TO authenticated;
COMMIT;
