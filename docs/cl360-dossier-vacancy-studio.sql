-- CL360: recruiter-owned, pre-candidate dossier configuration. No new tables,
-- candidate reads, auto-publishing, scoring, external contact or hiring decisions.
BEGIN;
SET LOCAL lock_timeout='3s';
CREATE OR REPLACE FUNCTION cl360_saas_private.dossier_vacancy_profiles(p_workspace uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid(); items jsonb;
BEGIN
 IF actor IS NULL OR cl360_saas_private.caller_recruitment_role(p_workspace) IS DISTINCT FROM 'recruiter' THEN
  RAISE EXCEPTION 'dossier_vacancy_access_denied' USING errcode='42501';
 END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object(
  'vacancy_id',v.id,'code',v.code,'title',v.title,'location',v.location,
  'revision',coalesce(d.revision,0),'required_keys',coalesce(d.required_keys,ARRAY[]::text[]),
  'policy_revision',q.revision,'suggested_keys',array_remove(ARRAY[
   CASE WHEN 'traslado'=ANY(q.required_questions) THEN 'commute_feasibility' END,
   CASE WHEN q.required_questions && ARRAY['horario','turnos_rotativos'] THEN 'shift_availability' END,
   CASE WHEN 'disponibilidad'=ANY(q.required_questions) THEN 'start_availability' END,
   CASE WHEN q.required_questions && ARRAY['certificado_primaria','certificado_secundaria'] THEN 'education_certificate' END,
   CASE WHEN q.required_questions && ARRAY['experiencia_supervisor','experiencia_quinta'] THEN 'relevant_experience' END,
   CASE WHEN q.required_questions && ARRAY['licencia_estandar','licencia_federal'] THEN 'license_valid' END,
   CASE WHEN 'documentos'=ANY(q.required_questions) THEN 'documents_ready' END,
   CASE WHEN 'cv'=ANY(q.required_questions) THEN 'cv_ready' END
  ]::text[],NULL),
  'optional_keys',array_remove(ARRAY[
   CASE WHEN q.required_questions && ARRAY['primaria','secundaria','educacion_contable'] AND NOT(q.required_questions && ARRAY['certificado_primaria','certificado_secundaria']) THEN 'education_certificate' END,
   CASE WHEN q.required_questions && ARRAY['experiencia_guardia','experiencia_ayudante_chofer','experiencia_produccion','experiencia_monitor','experiencia_mantenimiento','experiencia_ventas'] AND NOT(q.required_questions && ARRAY['experiencia_supervisor','experiencia_quinta']) THEN 'relevant_experience' END
  ]::text[],NULL)
 ) ORDER BY v.code,v.id),'[]'::jsonb) INTO items
 FROM public.cl360_saas_vacancies v
 JOIN public.cl360_saas_vacancy_recruiters a ON (a.workspace_id,a.vacancy_id)=(v.workspace_id,v.id) AND a.user_id=actor AND a.active
 LEFT JOIN LATERAL(SELECT revision,required_keys FROM cl360_saas_private.dossier_profile d WHERE (d.workspace_id,d.vacancy_id)=(v.workspace_id,v.id) ORDER BY revision DESC LIMIT 1) d ON true
 LEFT JOIN cl360_saas_private.thay_vacancy_interview_policy q ON (q.workspace_id,q.vacancy_id)=(v.workspace_id,v.id) AND q.enabled AND q.controller_verified AND q.rights_ready AND q.retention_ready
 WHERE v.workspace_id=p_workspace AND v.status='active'
 AND (SELECT count(*) FROM public.cl360_saas_vacancy_recruiters x WHERE (x.workspace_id,x.vacancy_id)=(v.workspace_id,v.id) AND x.active)=1;
 RETURN jsonb_build_object('workspace_id',p_workspace,'recruiter_id',actor,'source','dossier_vacancy_profiles_v1','profiles',items);
END $$;
REVOKE ALL ON FUNCTION cl360_saas_private.dossier_vacancy_profiles(uuid) FROM public,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION cl360_saas_private.dossier_vacancy_profiles(uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.cl360_dossier_vacancy_profiles(p_workspace uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$ SELECT cl360_saas_private.dossier_vacancy_profiles(p_workspace) $$;
REVOKE ALL ON FUNCTION public.cl360_dossier_vacancy_profiles(uuid) FROM public,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cl360_dossier_vacancy_profiles(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION cl360_saas_private.dossier_publish_vacancy_profiles(p_workspace uuid,p_items jsonb,p_approve boolean,p_ack_revision_reset boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid(); entry jsonb; v uuid; expected integer; policy_expected integer; policy_current integer; keys text[]; actual integer; results jsonb:='[]'::jsonb;
BEGIN
 IF actor IS NULL OR cl360_saas_private.caller_recruitment_role(p_workspace) IS DISTINCT FROM 'recruiter' THEN
  RAISE EXCEPTION 'dossier_vacancy_access_denied' USING errcode='42501';
 END IF;
 IF p_approve IS DISTINCT FROM true OR p_items IS NULL OR jsonb_typeof(p_items)<>'array' OR octet_length(p_items::text)>50000 THEN
  RAISE EXCEPTION 'invalid checklist batch' USING errcode='22023';
 END IF;
 IF jsonb_array_length(p_items) NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'invalid checklist batch' USING errcode='22023'; END IF;
 -- Strict payload before casts; only explicitly selected vacancies can be written.
 FOR entry IN SELECT value FROM jsonb_array_elements(p_items) LOOP
  IF jsonb_typeof(entry)<>'object' OR NOT(entry ?& ARRAY['vacancy_id','expected_revision','policy_revision','keys']) OR
   EXISTS(SELECT 1 FROM jsonb_object_keys(entry) k WHERE k NOT IN ('vacancy_id','expected_revision','policy_revision','keys')) OR
   coalesce(entry->>'vacancy_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' OR
   jsonb_typeof(entry->'expected_revision')<>'number' OR coalesce(entry->>'expected_revision','') !~ '^(0|[1-9][0-9]{0,8})$' OR
   (entry->'policy_revision'<>'null'::jsonb AND (jsonb_typeof(entry->'policy_revision')<>'number' OR coalesce(entry->>'policy_revision','') !~ '^[1-9][0-9]{0,8}$')) OR
   jsonb_typeof(entry->'keys')<>'array' THEN RAISE EXCEPTION 'invalid checklist entry' USING errcode='22023'; END IF;
  IF jsonb_array_length(entry->'keys') NOT BETWEEN 1 AND 8 OR EXISTS(SELECT 1 FROM jsonb_array_elements(entry->'keys') k WHERE jsonb_typeof(k)<>'string') THEN
   RAISE EXCEPTION 'invalid checklist keys' USING errcode='22023';
  END IF;
  IF (entry->>'expected_revision')::integer>0 AND (p_ack_revision_reset IS DISTINCT FROM true OR jsonb_array_length(p_items)<>1) THEN
   RAISE EXCEPTION 'published checklist requires individual revision approval' USING errcode='22023';
  END IF;
 END LOOP;
 IF (SELECT count(DISTINCT (value->>'vacancy_id')::uuid) FROM jsonb_array_elements(p_items))<>jsonb_array_length(p_items) THEN RAISE EXCEPTION 'duplicate vacancy' USING errcode='22023'; END IF;
 PERFORM cl360_saas_private.lock_recruiter(p_workspace);
 -- Canonical order prevents competing batches from locking in reverse order.
 FOR entry IN SELECT value FROM jsonb_array_elements(p_items) ORDER BY (value->>'vacancy_id')::uuid LOOP
  v:=(entry->>'vacancy_id')::uuid; expected:=(entry->>'expected_revision')::integer; policy_expected:=(entry->>'policy_revision')::integer;
  PERFORM 1 FROM public.cl360_saas_vacancies WHERE workspace_id=p_workspace AND id=v AND status='active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'dossier_vacancy_access_denied' USING errcode='42501'; END IF;
  PERFORM 1 FROM public.cl360_saas_vacancy_recruiters WHERE workspace_id=p_workspace AND vacancy_id=v AND user_id=actor AND active FOR SHARE;
  IF NOT FOUND OR (SELECT count(*) FROM public.cl360_saas_vacancy_recruiters WHERE workspace_id=p_workspace AND vacancy_id=v AND active)<>1 THEN RAISE EXCEPTION 'dossier_vacancy_access_denied' USING errcode='42501'; END IF;
  SELECT revision INTO policy_current FROM cl360_saas_private.thay_vacancy_interview_policy WHERE workspace_id=p_workspace AND vacancy_id=v AND enabled AND controller_verified AND rights_ready AND retention_ready FOR SHARE;
  IF policy_current IS DISTINCT FROM policy_expected THEN RAISE EXCEPTION 'stale interview policy' USING errcode='40001'; END IF;
  SELECT array_agg(value ORDER BY ord) INTO keys FROM jsonb_array_elements_text(entry->'keys') WITH ORDINALITY q(value,ord);
  IF expected>0 AND EXISTS(SELECT 1 FROM cl360_saas_private.dossier_profile d WHERE d.workspace_id=p_workspace AND d.vacancy_id=v AND d.revision=expected AND d.required_keys @> keys AND d.required_keys <@ keys) THEN
   RAISE EXCEPTION 'checklist unchanged' USING errcode='22023';
  END IF;
  -- Existing writer enforces allowed keys, exact assignment, version, and approval.
  actual:=cl360_saas_private.dossier_publish_profile(p_workspace,v,expected,keys,true);
  results:=results||jsonb_build_array(jsonb_build_object('vacancy_id',v,'revision',actual));
 END LOOP;
 RETURN jsonb_build_object('workspace_id',p_workspace,'recruiter_id',actor,'profiles',results);
END $$;
REVOKE ALL ON FUNCTION cl360_saas_private.dossier_publish_vacancy_profiles(uuid,jsonb,boolean,boolean) FROM public,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION cl360_saas_private.dossier_publish_vacancy_profiles(uuid,jsonb,boolean,boolean) TO authenticated;
CREATE OR REPLACE FUNCTION public.cl360_dossier_publish_vacancy_profiles(p_workspace uuid,p_items jsonb,p_approve boolean,p_ack_revision_reset boolean)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT cl360_saas_private.dossier_publish_vacancy_profiles(p_workspace,p_items,p_approve,p_ack_revision_reset)$$;
REVOKE ALL ON FUNCTION public.cl360_dossier_publish_vacancy_profiles(uuid,jsonb,boolean,boolean) FROM public,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cl360_dossier_publish_vacancy_profiles(uuid,jsonb,boolean,boolean) TO authenticated;
COMMIT;