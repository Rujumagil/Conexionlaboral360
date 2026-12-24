-- Phase 6 local candidate. Requires the canonical CL360 schema and Phase 1 provenance.
BEGIN;
CREATE TABLE cl360_saas_private.dossier_profile (
 workspace_id uuid NOT NULL, vacancy_id uuid NOT NULL, revision integer NOT NULL CHECK(revision>0),
 approved_by uuid NOT NULL, approved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 required_keys text[] NOT NULL CHECK(cardinality(required_keys)>0 AND cardinality(required_keys)<=8),
 PRIMARY KEY(workspace_id,vacancy_id,revision),
 FOREIGN KEY(workspace_id,vacancy_id) REFERENCES public.cl360_saas_vacancies(workspace_id,id) ON DELETE CASCADE,
 CHECK(required_keys <@ ARRAY['education_certificate','relevant_experience','shift_availability','commute_feasibility','start_availability','license_valid','documents_ready','cv_ready']::text[])
);
CREATE TABLE cl360_saas_private.dossier_event (
 workspace_id uuid NOT NULL, application_id uuid NOT NULL, vacancy_id uuid NOT NULL, revision integer NOT NULL,
 criterion text NOT NULL,
 sequence bigint GENERATED ALWAYS AS IDENTITY,
 request_id uuid NOT NULL, source_kind text NOT NULL, source_id uuid NOT NULL,
 state text NOT NULL CHECK(state IN ('declared_yes','declared_no','declared_unclear','review_required','human_confirmed')),
 review_method text NOT NULL CHECK(review_method IN ('self_report','human_interview','offline_document_seen')),
 reviewed_by uuid NOT NULL, reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL DEFAULT (clock_timestamp()+interval '30 days'),
 PRIMARY KEY(workspace_id,application_id,sequence),
 UNIQUE(workspace_id,application_id,request_id),
 FOREIGN KEY(workspace_id,application_id) REFERENCES public.cl360_saas_applications(workspace_id,id) ON DELETE CASCADE,
 FOREIGN KEY(workspace_id,vacancy_id,revision) REFERENCES cl360_saas_private.dossier_profile(workspace_id,vacancy_id,revision) ON DELETE CASCADE,
 FOREIGN KEY(workspace_id,source_kind,source_id) REFERENCES cl360_saas_private.intake_provenance(workspace_id,source_kind,source_id) ON DELETE CASCADE,
 CHECK((state LIKE 'declared_%')=(review_method='self_report')),
 CHECK(state<>'human_confirmed' OR criterion NOT IN ('education_certificate','license_valid','documents_ready','cv_ready') OR review_method='offline_document_seen')
);
CREATE INDEX dossier_event_recent ON cl360_saas_private.dossier_event(workspace_id,application_id,revision,criterion,sequence DESC);
CREATE INDEX dossier_event_expiry ON cl360_saas_private.dossier_event(expires_at);
ALTER TABLE cl360_saas_private.dossier_profile ENABLE ROW LEVEL SECURITY;
ALTER TABLE cl360_saas_private.dossier_event ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON cl360_saas_private.dossier_profile,cl360_saas_private.dossier_event FROM PUBLIC,anon,authenticated,service_role;

-- A sole actively assigned recruiter may explicitly approve a checklist; teams require
-- a separate administrator workflow (never assign permissions here).
CREATE FUNCTION public.cl360_dossier_publish_profile(w uuid,v uuid,expected_revision integer,keys text[],approve boolean)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid(); current_revision integer;
BEGIN
 IF actor IS NULL OR approve IS DISTINCT FROM true OR expected_revision IS NULL OR expected_revision<0 OR
 keys IS NULL OR cardinality(keys)<1 OR cardinality(keys)>8 OR array_position(keys,NULL) IS NOT NULL
 OR (keys <@ ARRAY['education_certificate','relevant_experience','shift_availability','commute_feasibility','start_availability','license_valid','documents_ready','cv_ready']::text[]) IS NOT TRUE
 OR cardinality(keys)<>(SELECT count(DISTINCT x) FROM unnest(keys) AS t(x)) THEN RAISE EXCEPTION 'invalid checklist'; END IF;
 PERFORM cl360_saas_private.lock_recruiter(w);
 PERFORM 1 FROM public.cl360_saas_vacancies WHERE workspace_id=w AND id=v AND status='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'not authorized'; END IF;
 PERFORM 1 FROM public.cl360_saas_vacancy_recruiters WHERE workspace_id=w AND vacancy_id=v AND active AND user_id=actor FOR SHARE;
 IF NOT FOUND OR (SELECT count(*) FROM public.cl360_saas_vacancy_recruiters WHERE workspace_id=w AND vacancy_id=v AND active)<>1 THEN RAISE EXCEPTION 'not authorized'; END IF;
 SELECT coalesce(max(revision),0) INTO current_revision FROM cl360_saas_private.dossier_profile WHERE workspace_id=w AND vacancy_id=v;
 IF current_revision<>expected_revision THEN RAISE EXCEPTION 'stale checklist'; END IF;
 INSERT INTO cl360_saas_private.dossier_profile(workspace_id,vacancy_id,revision,approved_by,required_keys) VALUES(w,v,current_revision+1,actor,keys);
 RETURN current_revision+1;
END $$;

CREATE FUNCTION public.cl360_dossier_record(w uuid,a uuid,expected_revision integer,k text,expected_sequence bigint,request uuid,kind text,source uuid,new_state text,method text,confirm boolean)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid(); v uuid; pr cl360_saas_private.dossier_profile; previous cl360_saas_private.dossier_event; current_sequence bigint; result bigint;
BEGIN
 IF actor IS NULL OR confirm IS DISTINCT FROM true OR request IS NULL OR source IS NULL OR expected_sequence IS NULL OR expected_revision IS NULL OR k IS NULL OR new_state IS NULL OR method IS NULL THEN RAISE EXCEPTION 'invalid evidence'; END IF;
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
 PERFORM 1 FROM cl360_saas_private.intake_provenance WHERE workspace_id=w AND application_id=a AND vacancy_id=v AND source_kind=kind AND source_id=source AND notice_version IS NOT NULL AND revoked_at IS NULL AND received_at>clock_timestamp()-interval '30 days' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'valid consented provenance needed'; END IF;
 SELECT * INTO previous FROM cl360_saas_private.dossier_event WHERE workspace_id=w AND application_id=a AND request_id=request;
 IF FOUND THEN
   IF (previous.revision,previous.criterion,previous.source_kind,previous.source_id,previous.state,previous.review_method,previous.reviewed_by)
    IS DISTINCT FROM (expected_revision,k,kind,source,new_state,method,actor) THEN RAISE EXCEPTION 'request conflict'; END IF;
   RETURN previous.sequence;
 END IF;
 -- Keep one source per criterion/revision so source deletion cannot revive an
 -- older confirmation from a different receipt.
 IF EXISTS(SELECT 1 FROM cl360_saas_private.dossier_event WHERE workspace_id=w AND application_id=a AND revision=expected_revision AND criterion=k AND (source_kind,source_id) IS DISTINCT FROM (kind,source)) THEN RAISE EXCEPTION 'different evidence source requires new review revision'; END IF;
 SELECT coalesce(max(sequence),0) INTO current_sequence FROM cl360_saas_private.dossier_event WHERE workspace_id=w AND application_id=a AND revision=expected_revision AND criterion=k;
 IF current_sequence<>expected_sequence THEN RAISE EXCEPTION 'stale criterion'; END IF;
 INSERT INTO cl360_saas_private.dossier_event(workspace_id,application_id,vacancy_id,revision,criterion,request_id,source_kind,source_id,state,review_method,reviewed_by,expires_at)
 VALUES(w,a,v,expected_revision,k,request,kind,source,new_state,method,actor,(SELECT received_at+interval '30 days' FROM cl360_saas_private.intake_provenance WHERE workspace_id=w AND source_kind=kind AND source_id=source)) RETURNING sequence INTO result;
 -- No update to application stage, score, ranking, interview or candidate decision.
 RETURN result;
END $$;

CREATE FUNCTION public.cl360_dossier_snapshot(w uuid,a uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid(); v uuid; pr cl360_saas_private.dossier_profile; rows jsonb; total integer; confirmed integer;
BEGIN
 IF actor IS NULL THEN RAISE EXCEPTION 'not authorized'; END IF;
 PERFORM cl360_saas_private.lock_recruiter(w);
 SELECT vacancy_id INTO v FROM public.cl360_saas_applications WHERE workspace_id=w AND id=a AND assigned_user_id=actor;
 IF NOT FOUND OR v IS NULL THEN RAISE EXCEPTION 'not authorized'; END IF;
 PERFORM 1 FROM public.cl360_saas_vacancies WHERE workspace_id=w AND id=v FOR SHARE;
 PERFORM 1 FROM public.cl360_saas_vacancy_recruiters WHERE workspace_id=w AND vacancy_id=v AND user_id=actor AND active FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'not authorized'; END IF;
 PERFORM 1 FROM public.cl360_saas_applications WHERE workspace_id=w AND id=a AND vacancy_id=v AND assigned_user_id=actor FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'not authorized'; END IF;
 SELECT * INTO pr FROM cl360_saas_private.dossier_profile WHERE workspace_id=w AND vacancy_id=v ORDER BY revision DESC LIMIT 1;
 IF NOT FOUND THEN RETURN jsonb_build_object('workspace_id',w,'application_id',a,'profileRevision',NULL,'requiredCount',0,'humanConfirmedCount',0,'outstandingCount',0,'documentationComplete',false,'items','[]'::jsonb); END IF;
 SELECT jsonb_agg(jsonb_build_object('key',x.key,'state',coalesce(CASE WHEN e.expires_at>clock_timestamp() AND p.notice_version IS NOT NULL AND p.revoked_at IS NULL THEN e.state END,'unrecorded'),'sequence',coalesce(e.sequence,0),'reviewMethod',CASE WHEN e.expires_at>clock_timestamp() AND p.revoked_at IS NULL THEN e.review_method END,'noticeVersion',CASE WHEN e.expires_at>clock_timestamp() AND p.revoked_at IS NULL THEN p.notice_version END) ORDER BY x.ord),
   count(*),count(*) FILTER(WHERE e.state='human_confirmed' AND e.expires_at>clock_timestamp() AND p.notice_version IS NOT NULL AND p.revoked_at IS NULL)
 INTO rows,total,confirmed
 FROM unnest(pr.required_keys) WITH ORDINALITY AS x(key,ord)
 LEFT JOIN LATERAL (SELECT * FROM cl360_saas_private.dossier_event WHERE workspace_id=w AND application_id=a AND revision=pr.revision AND criterion=x.key ORDER BY sequence DESC LIMIT 1) e ON true
 LEFT JOIN cl360_saas_private.intake_provenance p ON p.workspace_id=e.workspace_id AND p.source_kind=e.source_kind AND p.source_id=e.source_id AND p.application_id=a AND p.vacancy_id=v;
 RETURN jsonb_build_object('workspace_id',w,'application_id',a,'profileRevision',pr.revision,'requiredCount',total,'humanConfirmedCount',confirmed,'outstandingCount',total-confirmed,'documentationComplete',total>0 AND total=confirmed,'items',rows);
END $$;

-- Maintainer-only retention hook; no schedule/activation in candidate.
CREATE FUNCTION cl360_saas_private.dossier_purge_expired() RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE removed bigint; BEGIN
 DELETE FROM cl360_saas_private.dossier_event e WHERE e.expires_at<=clock_timestamp() OR NOT EXISTS(
 SELECT 1 FROM cl360_saas_private.intake_provenance p WHERE p.workspace_id=e.workspace_id AND p.source_kind=e.source_kind AND p.source_id=e.source_id AND p.application_id=e.application_id AND p.vacancy_id=e.vacancy_id AND p.revoked_at IS NULL AND p.notice_version IS NOT NULL);
 GET DIAGNOSTICS removed=ROW_COUNT; RETURN removed;
END $$;
REVOKE ALL ON FUNCTION public.cl360_dossier_publish_profile(uuid,uuid,integer,text[],boolean),public.cl360_dossier_record(uuid,uuid,integer,text,bigint,uuid,text,uuid,text,text,boolean),public.cl360_dossier_snapshot(uuid,uuid),cl360_saas_private.dossier_purge_expired() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cl360_dossier_publish_profile(uuid,uuid,integer,text[],boolean),public.cl360_dossier_record(uuid,uuid,integer,text,bigint,uuid,text,uuid,text,text,boolean),public.cl360_dossier_snapshot(uuid,uuid) TO authenticated;
COMMIT;
