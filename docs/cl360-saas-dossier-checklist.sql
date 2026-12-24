-- Phase 6 release candidate. Requires canonical CL360 schema and PR217 current_intake_evidence; no legacy promotion or new provider linkage.
BEGIN;
CREATE TABLE IF NOT EXISTS cl360_saas_private.dossier_profile (
 workspace_id uuid NOT NULL, vacancy_id uuid NOT NULL, revision integer NOT NULL CHECK(revision>0),
 approved_by uuid NOT NULL, approved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 required_keys text[] NOT NULL CHECK(cardinality(required_keys)>0 AND cardinality(required_keys)<=8),
 PRIMARY KEY(workspace_id,vacancy_id,revision),
 FOREIGN KEY(workspace_id,vacancy_id) REFERENCES public.cl360_saas_vacancies(workspace_id,id) ON DELETE CASCADE,
 CHECK(required_keys <@ ARRAY['education_certificate','relevant_experience','shift_availability','commute_feasibility','start_availability','license_valid','documents_ready','cv_ready']::text[])
);
CREATE TABLE IF NOT EXISTS cl360_saas_private.dossier_event (
 workspace_id uuid NOT NULL, application_id uuid NOT NULL, vacancy_id uuid NOT NULL, revision integer NOT NULL,
 criterion text NOT NULL,
 sequence bigint GENERATED ALWAYS AS IDENTITY,
 request_id uuid NOT NULL, source_kind text NOT NULL CHECK(source_kind IN ('web_qualtia','web_liverpool','web_freelance')),
 source_received_at timestamptz NOT NULL, source_recorded_at timestamptz NOT NULL, notice_version text NOT NULL CHECK(length(notice_version) BETWEEN 1 AND 80),
 state text NOT NULL CHECK(state IN ('declared_yes','declared_no','declared_unclear','review_required','human_confirmed')),
 review_method text NOT NULL CHECK(review_method IN ('self_report','human_interview','offline_document_seen')),
 reviewed_by uuid NOT NULL, reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL DEFAULT (clock_timestamp()+interval '30 days'),
 PRIMARY KEY(workspace_id,application_id,sequence),
 UNIQUE(workspace_id,application_id,request_id),
 FOREIGN KEY(workspace_id,application_id) REFERENCES public.cl360_saas_applications(workspace_id,id) ON DELETE CASCADE,
 FOREIGN KEY(workspace_id,vacancy_id,revision) REFERENCES cl360_saas_private.dossier_profile(workspace_id,vacancy_id,revision) ON DELETE CASCADE,
 CHECK((state LIKE 'declared_%')=(review_method='self_report')),
 CHECK(state<>'human_confirmed' OR criterion NOT IN ('education_certificate','license_valid','documents_ready','cv_ready') OR review_method='offline_document_seen')
);
CREATE INDEX IF NOT EXISTS dossier_event_recent ON cl360_saas_private.dossier_event(workspace_id,application_id,revision,criterion,sequence DESC);
CREATE INDEX IF NOT EXISTS dossier_event_expiry ON cl360_saas_private.dossier_event(expires_at);
ALTER TABLE cl360_saas_private.dossier_profile ENABLE ROW LEVEL SECURITY;
ALTER TABLE cl360_saas_private.dossier_event ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON cl360_saas_private.dossier_profile,cl360_saas_private.dossier_event FROM PUBLIC,anon,authenticated,service_role;

-- Returns only the already verified canonical web receipt, never Messenger.
CREATE OR REPLACE FUNCTION cl360_saas_private.dossier_verified_origin(w uuid,a uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT r FROM jsonb_array_elements(cl360_saas_private.current_intake_evidence(w,a)->'sources') r
 WHERE r->>'source' IN ('web_qualtia','web_liverpool','web_freelance') AND r->>'notice_version' IS NOT NULL AND r->>'revoked_at' IS NULL
$$;
REVOKE ALL ON FUNCTION cl360_saas_private.dossier_verified_origin(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- A sole actively assigned recruiter may explicitly approve a checklist; teams require
-- a separate administrator workflow (never assign permissions here).
CREATE OR REPLACE FUNCTION cl360_saas_private.dossier_publish_profile(w uuid,v uuid,expected_revision integer,keys text[],approve boolean)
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
 WHEN 'web_freelance' THEN PERFORM 1 FROM cl360_saas_private.eterni_web_queue q JOIN public.cl360_saas_applications ap ON (ap.workspace_id,ap.id,ap.vacancy_id,ap.created_by,ap.request_id)=(q.workspace_id,q.application_id,q.vacancy_id,q.recruiter_id,q.id) WHERE ap.workspace_id=w AND ap.id=a AND q.notice_version=notice AND q.received_at=receipt_received AND q.taken_at=receipt_recorded FOR SHARE OF q;
 ELSE RAISE EXCEPTION 'valid consented origin needed'; END CASE;
 IF NOT FOUND THEN RAISE EXCEPTION 'origin no longer available'; END IF;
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

CREATE OR REPLACE FUNCTION cl360_saas_private.dossier_snapshot(w uuid,a uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid(); v uuid; pr cl360_saas_private.dossier_profile; rows jsonb; total integer; confirmed integer; origin jsonb; eligible boolean; configure boolean;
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
 SELECT EXISTS(SELECT 1 FROM public.cl360_saas_vacancies j JOIN public.cl360_saas_applications ap ON (ap.workspace_id,ap.vacancy_id)=(j.workspace_id,j.id) WHERE j.workspace_id=w AND j.id=v AND j.status='active' AND ap.id=a AND ap.stage NOT IN ('closed','hired')) INTO eligible;
 configure:=eligible AND (SELECT count(*) FROM public.cl360_saas_vacancy_recruiters WHERE workspace_id=w AND vacancy_id=v AND active)=1;
 origin:=cl360_saas_private.dossier_verified_origin(w,a);
 SELECT * INTO pr FROM cl360_saas_private.dossier_profile WHERE workspace_id=w AND vacancy_id=v ORDER BY revision DESC LIMIT 1;
 IF NOT FOUND THEN RETURN jsonb_build_object('workspace_id',w,'application_id',a,'vacancyId',v,'canConfigure',configure,'canReview',eligible AND origin IS NOT NULL,'profileRevision',NULL,'requiredCount',0,'humanConfirmedCount',0,'outstandingCount',0,'documentationComplete',false,'items','[]'::jsonb); END IF;
 SELECT jsonb_agg(jsonb_build_object('key',x.key,'state',coalesce(CASE WHEN e.expires_at>clock_timestamp() AND (e.source_kind,e.source_received_at,e.source_recorded_at,e.notice_version)=((origin->>'source'),(origin->>'received_at')::timestamptz,(origin->>'recorded_at')::timestamptz,(origin->>'notice_version')) THEN e.state END,'unrecorded'),'sequence',coalesce(e.sequence,0),'reviewMethod',CASE WHEN e.expires_at>clock_timestamp() AND (e.source_kind,e.source_received_at,e.source_recorded_at,e.notice_version)=((origin->>'source'),(origin->>'received_at')::timestamptz,(origin->>'recorded_at')::timestamptz,(origin->>'notice_version')) THEN e.review_method END,'noticeVersion',CASE WHEN e.expires_at>clock_timestamp() AND (e.source_kind,e.source_received_at,e.source_recorded_at,e.notice_version)=((origin->>'source'),(origin->>'received_at')::timestamptz,(origin->>'recorded_at')::timestamptz,(origin->>'notice_version')) THEN e.notice_version END) ORDER BY x.ord),
   count(*),count(*) FILTER(WHERE e.state='human_confirmed' AND e.expires_at>clock_timestamp() AND (e.source_kind,e.source_received_at,e.source_recorded_at,e.notice_version)=((origin->>'source'),(origin->>'received_at')::timestamptz,(origin->>'recorded_at')::timestamptz,(origin->>'notice_version')))
 INTO rows,total,confirmed
 FROM unnest(pr.required_keys) WITH ORDINALITY AS x(key,ord)
 LEFT JOIN LATERAL (SELECT * FROM cl360_saas_private.dossier_event WHERE workspace_id=w AND application_id=a AND revision=pr.revision AND criterion=x.key ORDER BY sequence DESC LIMIT 1) e ON true;
 RETURN jsonb_build_object('workspace_id',w,'application_id',a,'vacancyId',v,'canConfigure',configure,'canReview',eligible AND origin IS NOT NULL,'profileRevision',pr.revision,'requiredCount',total,'humanConfirmedCount',confirmed,'outstandingCount',total-confirmed,'documentationComplete',total>0 AND total=confirmed,'items',rows);
END $$;

-- Remove evidence immediately when its canonical queue origin disappears or changes.
-- The existing 30-day queue retention policy remains authoritative; no extra scheduling.
CREATE OR REPLACE FUNCTION cl360_saas_private.dossier_origin_removed() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE kind text;
BEGIN
 kind:=CASE TG_TABLE_NAME WHEN 'qual_intake_queue' THEN 'web_qualtia' WHEN 'lvp_intake_queue' THEN 'web_liverpool' WHEN 'eterni_web_queue' THEN 'web_freelance' END;
 IF kind IS NULL THEN RAISE EXCEPTION 'unexpected queue'; END IF;
 IF TG_OP='UPDATE' AND (OLD.workspace_id,OLD.application_id,OLD.vacancy_id,OLD.recruiter_id,OLD.id,OLD.notice_version,OLD.received_at,OLD.taken_at)
 IS NOT DISTINCT FROM (NEW.workspace_id,NEW.application_id,NEW.vacancy_id,NEW.recruiter_id,NEW.id,NEW.notice_version,NEW.received_at,NEW.taken_at) THEN RETURN NEW; END IF;
 DELETE FROM cl360_saas_private.dossier_event WHERE workspace_id=OLD.workspace_id AND application_id=OLD.application_id AND source_kind=kind;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION cl360_saas_private.dossier_origin_removed() FROM PUBLIC,anon,authenticated,service_role;
DROP TRIGGER IF EXISTS cl360_dossier_origin_cleanup ON cl360_saas_private.qual_intake_queue;
CREATE TRIGGER cl360_dossier_origin_cleanup AFTER DELETE OR UPDATE OF workspace_id,application_id,vacancy_id,recruiter_id,id,notice_version,received_at,taken_at ON cl360_saas_private.qual_intake_queue FOR EACH ROW EXECUTE FUNCTION cl360_saas_private.dossier_origin_removed();
DROP TRIGGER IF EXISTS cl360_dossier_origin_cleanup ON cl360_saas_private.lvp_intake_queue;
CREATE TRIGGER cl360_dossier_origin_cleanup AFTER DELETE OR UPDATE OF workspace_id,application_id,vacancy_id,recruiter_id,id,notice_version,received_at,taken_at ON cl360_saas_private.lvp_intake_queue FOR EACH ROW EXECUTE FUNCTION cl360_saas_private.dossier_origin_removed();
DROP TRIGGER IF EXISTS cl360_dossier_origin_cleanup ON cl360_saas_private.eterni_web_queue;
CREATE TRIGGER cl360_dossier_origin_cleanup AFTER DELETE OR UPDATE OF workspace_id,application_id,vacancy_id,recruiter_id,id,notice_version,received_at,taken_at ON cl360_saas_private.eterni_web_queue FOR EACH ROW EXECUTE FUNCTION cl360_saas_private.dossier_origin_removed();

CREATE OR REPLACE FUNCTION cl360_saas_private.dossier_purge_expired() RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE removed bigint; BEGIN
 DELETE FROM cl360_saas_private.dossier_event e WHERE e.expires_at<=clock_timestamp();
 GET DIAGNOSTICS removed=ROW_COUNT; RETURN removed;
END $$;
CREATE OR REPLACE FUNCTION public.cl360_dossier_snapshot(p_workspace uuid,p_application uuid) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT cl360_saas_private.dossier_snapshot(p_workspace,p_application) $$;
CREATE OR REPLACE FUNCTION public.cl360_dossier_publish_profile(p_workspace uuid,p_vacancy uuid,p_expected_revision integer,p_keys text[],p_approve boolean) RETURNS integer LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT cl360_saas_private.dossier_publish_profile(p_workspace,p_vacancy,p_expected_revision,p_keys,p_approve) $$;
CREATE OR REPLACE FUNCTION public.cl360_dossier_record(p_workspace uuid,p_application uuid,p_expected_revision integer,p_key text,p_expected_sequence bigint,p_request uuid,p_state text,p_method text,p_confirm boolean) RETURNS bigint LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT cl360_saas_private.dossier_record(p_workspace,p_application,p_expected_revision,p_key,p_expected_sequence,p_request,p_state,p_method,p_confirm) $$;
REVOKE ALL ON FUNCTION public.cl360_dossier_publish_profile(uuid,uuid,integer,text[],boolean),public.cl360_dossier_record(uuid,uuid,integer,text,bigint,uuid,text,text,boolean),public.cl360_dossier_snapshot(uuid,uuid),cl360_saas_private.dossier_publish_profile(uuid,uuid,integer,text[],boolean),cl360_saas_private.dossier_record(uuid,uuid,integer,text,bigint,uuid,text,text,boolean),cl360_saas_private.dossier_snapshot(uuid,uuid),cl360_saas_private.dossier_purge_expired() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cl360_dossier_publish_profile(uuid,uuid,integer,text[],boolean),public.cl360_dossier_record(uuid,uuid,integer,text,bigint,uuid,text,text,boolean),public.cl360_dossier_snapshot(uuid,uuid),cl360_saas_private.dossier_publish_profile(uuid,uuid,integer,text[],boolean),cl360_saas_private.dossier_record(uuid,uuid,integer,text,bigint,uuid,text,text,boolean),cl360_saas_private.dossier_snapshot(uuid,uuid) TO authenticated;
COMMIT;
