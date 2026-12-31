-- Private reviewer attestations; never send, reject, hire or change application stage.
CREATE TABLE cl360_saas_private.candidate_delivery_quality (
 workspace_id uuid NOT NULL, application_id uuid NOT NULL,
 application_version integer NOT NULL CHECK(application_version>0),
 review_version integer NOT NULL CHECK(review_version>0),
 reviewer_id uuid NOT NULL,
 requirements_ok boolean NOT NULL,
 availability_ok boolean NOT NULL,
 mobility_ok boolean NOT NULL,
 documents_ready boolean NOT NULL,
 sharing_consent_ok boolean NOT NULL,
 reviewed_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,application_id),
 FOREIGN KEY(workspace_id,application_id) REFERENCES public.cl360_saas_applications(workspace_id,id) ON DELETE CASCADE
);
ALTER TABLE cl360_saas_private.candidate_delivery_quality ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON cl360_saas_private.candidate_delivery_quality FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.cl360_candidate_delivery_quality_queue(p_workspace uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL OR cl360_saas_private.caller_recruitment_role(p_workspace) IS DISTINCT FROM 'recruiter' OR cl360_saas_private.mfa_live_state() IS DISTINCT FROM 'verified' THEN RAISE EXCEPTION 'quality_review_unavailable' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('application_id',a.id,'application_version',a.version,'review_version',coalesce(q.review_version,0),
 'status',CASE WHEN q.application_version=a.version AND q.reviewer_id=auth.uid() AND q.requirements_ok AND q.availability_ok AND q.mobility_ok AND q.documents_ready AND q.sharing_consent_ok THEN 'ready' ELSE 'review' END,
 'checks',jsonb_build_object(
 'requirements',coalesce(q.application_version=a.version AND q.reviewer_id=auth.uid() AND q.requirements_ok,false),
 'availability',coalesce(q.application_version=a.version AND q.reviewer_id=auth.uid() AND q.availability_ok,false),
 'mobility',coalesce(q.application_version=a.version AND q.reviewer_id=auth.uid() AND q.mobility_ok,false),
 'documents',coalesce(q.application_version=a.version AND q.reviewer_id=auth.uid() AND q.documents_ready,false),
 'consent',coalesce(q.application_version=a.version AND q.reviewer_id=auth.uid() AND q.sharing_consent_ok,false))) ORDER BY a.updated_at DESC,a.id),'[]'::jsonb)
 INTO result FROM (SELECT a.* FROM public.cl360_saas_applications a JOIN public.cl360_saas_vacancies v ON (v.workspace_id,v.id)=(a.workspace_id,a.vacancy_id)
 JOIN public.cl360_saas_vacancy_recruiters vr ON (vr.workspace_id,vr.vacancy_id,vr.user_id)=(a.workspace_id,a.vacancy_id,a.assigned_user_id) AND vr.active
 WHERE a.workspace_id=p_workspace AND a.assigned_user_id=auth.uid() AND v.status='active' AND a.stage NOT IN ('hired','closed') ORDER BY a.updated_at DESC,a.id LIMIT 200) a
 LEFT JOIN cl360_saas_private.candidate_delivery_quality q ON (q.workspace_id,q.application_id)=(a.workspace_id,a.id);
 RETURN jsonb_build_object('workspace_id',p_workspace,'recruiter_id',auth.uid(),'rows',result);
END $$;
REVOKE ALL ON FUNCTION public.cl360_candidate_delivery_quality_queue(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cl360_candidate_delivery_quality_queue(uuid) TO authenticated;

CREATE FUNCTION public.cl360_candidate_delivery_quality_save(p_workspace uuid,p_application uuid,p_application_version integer,p_review_version integer,p_requirements boolean,p_availability boolean,p_mobility boolean,p_documents boolean,p_consent boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a public.cl360_saas_applications%ROWTYPE; existing integer; new_version integer;
BEGIN
 IF auth.uid() IS NULL OR cl360_saas_private.caller_recruitment_role(p_workspace) IS DISTINCT FROM 'recruiter' OR cl360_saas_private.mfa_live_state() IS DISTINCT FROM 'verified' THEN RAISE EXCEPTION 'quality_review_unavailable' USING ERRCODE='42501'; END IF;
 IF p_requirements IS NULL OR p_availability IS NULL OR p_mobility IS NULL OR p_documents IS NULL OR p_consent IS NULL OR p_review_version IS NULL OR p_application_version IS NULL THEN RAISE EXCEPTION 'quality_invalid' USING ERRCODE='22023'; END IF;
 SELECT app.* INTO a FROM public.cl360_saas_applications app JOIN public.cl360_saas_vacancies v ON (v.workspace_id,v.id)=(app.workspace_id,app.vacancy_id)
 JOIN public.cl360_saas_vacancy_recruiters vr ON (vr.workspace_id,vr.vacancy_id,vr.user_id)=(app.workspace_id,app.vacancy_id,app.assigned_user_id) AND vr.active
 WHERE app.workspace_id=p_workspace AND app.id=p_application AND app.assigned_user_id=auth.uid() AND v.status='active' AND app.stage NOT IN ('hired','closed') FOR UPDATE OF app;
 IF a.id IS NULL THEN RAISE EXCEPTION 'quality_review_unavailable' USING ERRCODE='42501'; END IF;
 IF a.version<>p_application_version THEN RAISE EXCEPTION 'quality_application_stale' USING ERRCODE='40001'; END IF;
 SELECT review_version INTO existing FROM cl360_saas_private.candidate_delivery_quality WHERE workspace_id=p_workspace AND application_id=p_application FOR UPDATE;
 IF coalesce(existing,0)<>p_review_version THEN RAISE EXCEPTION 'quality_review_stale' USING ERRCODE='40001'; END IF;
 new_version=coalesce(existing,0)+1;
 INSERT INTO cl360_saas_private.candidate_delivery_quality VALUES(p_workspace,p_application,a.version,new_version,auth.uid(),p_requirements,p_availability,p_mobility,p_documents,p_consent,now())
 ON CONFLICT(workspace_id,application_id) DO UPDATE SET application_version=EXCLUDED.application_version,review_version=EXCLUDED.review_version,reviewer_id=EXCLUDED.reviewer_id,requirements_ok=EXCLUDED.requirements_ok,availability_ok=EXCLUDED.availability_ok,mobility_ok=EXCLUDED.mobility_ok,documents_ready=EXCLUDED.documents_ready,sharing_consent_ok=EXCLUDED.sharing_consent_ok,reviewed_at=now();
 RETURN jsonb_build_object('application_id',a.id,'application_version',a.version,'review_version',new_version,'status',CASE WHEN p_requirements AND p_availability AND p_mobility AND p_documents AND p_consent THEN 'ready' ELSE 'review' END);
END $$;
REVOKE ALL ON FUNCTION public.cl360_candidate_delivery_quality_save(uuid,uuid,integer,integer,boolean,boolean,boolean,boolean,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cl360_candidate_delivery_quality_save(uuid,uuid,integer,integer,boolean,boolean,boolean,boolean,boolean) TO authenticated;
