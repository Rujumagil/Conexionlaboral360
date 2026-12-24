-- CL360 Phase 1: narrow, consented intake evidence; no provider sends or automated decisions.
-- Candidate migration. Apply only after isolated and full staging rehearsal. No backfill.
BEGIN;
CREATE TABLE IF NOT EXISTS cl360_saas_private.intake_provenance (
 workspace_id uuid NOT NULL, application_id uuid NOT NULL, vacancy_id uuid NOT NULL,
 source_kind text NOT NULL CHECK(source_kind IN ('web_qualtia','web_liverpool','web_freelance','web_gc','messenger_link')),
 source_id uuid NOT NULL, source_workspace_id uuid NOT NULL, actor_id uuid NOT NULL,
 received_at timestamptz NOT NULL, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 notice_version text, revoked_at timestamptz,
 PRIMARY KEY(workspace_id,source_kind,source_id),
 FOREIGN KEY(workspace_id,application_id) REFERENCES public.cl360_saas_applications(workspace_id,id) ON DELETE CASCADE,
 FOREIGN KEY(workspace_id,vacancy_id) REFERENCES public.cl360_saas_vacancies(workspace_id,id) ON DELETE RESTRICT,
 CHECK((source_kind='messenger_link' AND notice_version IS NULL) OR (source_kind<>'messenger_link' AND notice_version IS NOT NULL)),
 CHECK(revoked_at IS NULL OR source_kind='messenger_link')
);
CREATE INDEX IF NOT EXISTS cl360_intake_provenance_app_idx ON cl360_saas_private.intake_provenance(workspace_id,application_id,recorded_at);
ALTER TABLE cl360_saas_private.intake_provenance ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON cl360_saas_private.intake_provenance FROM PUBLIC,anon,authenticated,service_role;

-- A repeated phone is a reason for HUMAN identity review, never proof of identity.
-- Advisory lock serializes intake for the same normalized phone within one company.
CREATE OR REPLACE FUNCTION cl360_saas_private.intake_check_identity(w uuid,phone_value text,exclude_person uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE normalized text:=regexp_replace(coalesce(phone_value,''),'[^0-9]','','g');
BEGIN
 IF normalized ~ '^52[0-9]{10}$' OR normalized ~ '^521[0-9]{10}$' THEN normalized:=right(normalized,10); END IF;
 IF normalized !~ '^[0-9]{7,15}$' THEN RAISE EXCEPTION 'intake_contact_unavailable' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('cl360-intake-v1:'||w::text||':'||normalized,0));
 IF EXISTS(SELECT 1 FROM public.cl360_saas_people p
  WHERE p.workspace_id=w AND p.id IS DISTINCT FROM exclude_person
   AND (CASE WHEN regexp_replace(coalesce(p.phone,''),'[^0-9]','','g') ~ '^(52|521)[0-9]{10}$' THEN right(regexp_replace(coalesce(p.phone,''),'[^0-9]','','g'),10) ELSE regexp_replace(coalesce(p.phone,''),'[^0-9]','','g') END)=normalized)
 THEN RAISE EXCEPTION 'intake_identity_review_required' USING ERRCODE='23505'; END IF;
END $$;
REVOKE ALL ON FUNCTION cl360_saas_private.intake_check_identity(uuid,text,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Existing web take RPCs remain the canonical creator, including retention hooks.
-- This AFTER UPDATE runs in the SAME transaction: on conflict neither application nor
-- queue transition survives. Existing rows/prune operations are intentionally untouched.
CREATE OR REPLACE FUNCTION cl360_saas_private.intake_web_evidence()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE kind text; person uuid; actor uuid:=auth.uid();
BEGIN
 IF TG_OP<>'UPDATE' OR OLD.application_id IS NOT NULL OR NEW.application_id IS NULL THEN RETURN NEW; END IF;
 kind:=CASE TG_TABLE_NAME WHEN 'qual_intake_queue' THEN 'web_qualtia'
  WHEN 'lvp_intake_queue' THEN 'web_liverpool' WHEN 'eterni_web_queue' THEN 'web_freelance' END;
 IF kind IS NULL OR actor IS NULL OR NEW.recruiter_id IS DISTINCT FROM actor
  OR NEW.taken_at IS NULL OR OLD.notice_version IS NULL OR OLD.received_at IS NULL
  OR (NEW.workspace_id,NEW.vacancy_id,NEW.recruiter_id,NEW.id,NEW.notice_version,NEW.received_at)
     IS DISTINCT FROM (OLD.workspace_id,OLD.vacancy_id,OLD.recruiter_id,OLD.id,OLD.notice_version,OLD.received_at)
 THEN RAISE EXCEPTION 'intake_evidence_unavailable' USING ERRCODE='42501'; END IF;
 SELECT a.person_id INTO person FROM public.cl360_saas_applications a JOIN public.cl360_saas_people pe ON (pe.workspace_id,pe.id)=(a.workspace_id,a.person_id)
 WHERE a.workspace_id=NEW.workspace_id AND a.id=NEW.application_id AND a.vacancy_id=NEW.vacancy_id
  AND a.assigned_user_id=actor AND a.created_by=actor AND a.request_id=NEW.id
  AND pe.full_name=btrim(OLD.name) AND pe.phone=nullif(regexp_replace(btrim(coalesce(OLD.phone,'')),'[ ()-]','','g'),'');
 IF NOT FOUND THEN RAISE EXCEPTION 'intake_evidence_unavailable' USING ERRCODE='42501'; END IF;
 PERFORM cl360_saas_private.intake_check_identity(NEW.workspace_id,OLD.phone,person);
 INSERT INTO cl360_saas_private.intake_provenance(workspace_id,application_id,vacancy_id,source_kind,source_id,source_workspace_id,actor_id,received_at,recorded_at,notice_version)
 VALUES(NEW.workspace_id,NEW.application_id,NEW.vacancy_id,kind,NEW.id,NEW.workspace_id,actor,OLD.received_at,NEW.taken_at,OLD.notice_version);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION cl360_saas_private.intake_web_evidence() FROM PUBLIC,anon,authenticated,service_role;
DROP TRIGGER IF EXISTS cl360_intake_evidence ON cl360_saas_private.qual_intake_queue;
CREATE TRIGGER cl360_intake_evidence AFTER UPDATE OF application_id ON cl360_saas_private.qual_intake_queue FOR EACH ROW EXECUTE FUNCTION cl360_saas_private.intake_web_evidence();
DROP TRIGGER IF EXISTS cl360_intake_evidence ON cl360_saas_private.lvp_intake_queue;
CREATE TRIGGER cl360_intake_evidence AFTER UPDATE OF application_id ON cl360_saas_private.lvp_intake_queue FOR EACH ROW EXECUTE FUNCTION cl360_saas_private.intake_web_evidence();
DROP TRIGGER IF EXISTS cl360_intake_evidence ON cl360_saas_private.eterni_web_queue;
CREATE TRIGGER cl360_intake_evidence AFTER UPDATE OF application_id ON cl360_saas_private.eterni_web_queue FOR EACH ROW EXECUTE FUNCTION cl360_saas_private.intake_web_evidence();

-- Existing explicitly confirmed Messenger link. This is a HUMAN link, not
-- proof of a candidate's consent or a completed preinterview. No linking on phone similarity.
CREATE OR REPLACE FUNCTION cl360_saas_private.intake_messenger_evidence()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE target_vacancy uuid;
BEGIN
 IF TG_OP='DELETE' THEN
  DELETE FROM cl360_saas_private.intake_provenance WHERE workspace_id=OLD.workspace_id AND source_kind='messenger_link' AND source_id=OLD.id AND application_id=OLD.application_id;
  RETURN OLD;
 END IF;
 IF TG_OP='UPDATE' THEN
  IF OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL THEN
   UPDATE cl360_saas_private.intake_provenance SET revoked_at=NEW.revoked_at
   WHERE workspace_id=NEW.workspace_id AND source_kind='messenger_link' AND source_id=NEW.id
    AND application_id=NEW.application_id AND revoked_at IS NULL;
  END IF;
  RETURN NEW;
 END IF;
 IF auth.uid() IS DISTINCT FROM NEW.confirmed_by OR NEW.revoked_at IS NOT NULL THEN
  RAISE EXCEPTION 'intake_link_unavailable' USING ERRCODE='42501';
 END IF;
 SELECT a.vacancy_id INTO target_vacancy FROM public.cl360_saas_applications a
 WHERE a.workspace_id=NEW.workspace_id AND a.id=NEW.application_id AND a.assigned_user_id=NEW.confirmed_by;
 IF NOT FOUND THEN RAISE EXCEPTION 'intake_link_unavailable' USING ERRCODE='42501'; END IF;
 -- Old text-only application links retain normal behavior, not provenance.
 IF target_vacancy IS NULL THEN RETURN NEW; END IF;
 INSERT INTO cl360_saas_private.intake_provenance(workspace_id,application_id,vacancy_id,source_kind,source_id,source_workspace_id,actor_id,received_at,recorded_at)
 VALUES(NEW.workspace_id,NEW.application_id,target_vacancy,'messenger_link',NEW.id,NEW.workspace_id,NEW.confirmed_by,NEW.confirmed_at,NEW.confirmed_at);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION cl360_saas_private.intake_messenger_evidence() FROM PUBLIC,anon,authenticated,service_role;
DROP TRIGGER IF EXISTS cl360_intake_messenger_evidence ON public.cl360_saas_messenger_application_links;
CREATE TRIGGER cl360_intake_messenger_evidence AFTER INSERT OR UPDATE OF revoked_at OR DELETE ON public.cl360_saas_messenger_application_links FOR EACH ROW EXECUTE FUNCTION cl360_saas_private.intake_messenger_evidence();

-- No automatic historical import. G&C web promotion explicitly gated OFF until
-- controller notice and actual UI/retention have been verified and approved.
CREATE TABLE IF NOT EXISTS cl360_saas_private.gc_central_web_gate (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false,
 minimum_received_at timestamptz NOT NULL,
 notice_version text NOT NULL CHECK(length(btrim(notice_version)) BETWEEN 8 AND 80)
);
INSERT INTO cl360_saas_private.gc_central_web_gate(singleton,enabled,minimum_received_at,notice_version)
VALUES(true,false,'2026-12-24T01:18:00Z','gc-web-pending-verification') ON CONFLICT DO NOTHING;
ALTER TABLE cl360_saas_private.gc_central_web_gate ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON cl360_saas_private.gc_central_web_gate FROM PUBLIC,anon,authenticated,service_role;

-- The public command is a narrow authenticated dispatcher. It does not accept arbitrary
-- phone/name or actor/identity claims and cannot be called with service-role credentials.
CREATE OR REPLACE FUNCTION cl360_saas_private.central_intake_take(w uuid,kind text,v uuid,receipt uuid,confirm boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid(); existing uuid; result jsonb; q record; ok boolean; gate record; legacy record; request_key uuid; v_code text;
BEGIN
 IF actor IS NULL OR confirm IS DISTINCT FROM true OR kind IS NULL OR
  kind NOT IN ('web_qualtia','web_liverpool','web_freelance','web_gc') OR w IS NULL OR v IS NULL OR receipt IS NULL
 THEN RAISE EXCEPTION 'intake_confirmation_required' USING ERRCODE='42501'; END IF;
 PERFORM cl360_saas_private.lock_recruiter(w);
 IF cl360_saas_private.caller_recruitment_role(w) IS DISTINCT FROM 'recruiter' THEN
  RAISE EXCEPTION 'intake_unavailable' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.cl360_saas_vacancies x JOIN public.cl360_saas_vacancy_recruiters r
 ON (r.workspace_id,r.vacancy_id)=(x.workspace_id,x.id)
 WHERE x.workspace_id=w AND x.id=v AND x.status='active' AND r.user_id=actor AND r.active FOR SHARE OF x,r;
 IF NOT FOUND THEN RAISE EXCEPTION 'intake_unavailable' USING ERRCODE='42501'; END IF;
 -- Serialize same source receipt, including repeat clicks.
 PERFORM pg_advisory_xact_lock(hashtextextended('cl360-receipt-v1:'||w::text||kind||receipt::text,0));
 SELECT p.application_id INTO existing FROM cl360_saas_private.intake_provenance p
 JOIN public.cl360_saas_applications a ON (a.workspace_id,a.id)=(p.workspace_id,p.application_id)
 WHERE p.workspace_id=w AND p.source_kind=kind AND p.source_id=receipt AND p.vacancy_id=v AND a.assigned_user_id=actor;
 IF FOUND THEN RETURN jsonb_build_object('application_id',existing,'created',false); END IF;
 IF EXISTS(SELECT 1 FROM cl360_saas_private.intake_provenance p WHERE p.workspace_id=w AND p.source_kind=kind AND p.source_id=receipt)
 THEN RAISE EXCEPTION 'intake_unavailable' USING ERRCODE='42501'; END IF;

 IF kind='web_gc' THEN
  IF w IS DISTINCT FROM '10000000-0000-4000-8000-000000000003'::uuid OR actor IS DISTINCT FROM '20000000-0000-4000-8000-000000000003'::uuid
   OR cl360_messages_private.gc_thay_recipient() IS DISTINCT FROM actor THEN RAISE EXCEPTION 'intake_unavailable' USING ERRCODE='42501'; END IF;
  SELECT * INTO gate FROM cl360_saas_private.gc_central_web_gate WHERE singleton AND enabled FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'intake_unavailable' USING ERRCODE='42501'; END IF;
  SELECT c.id,c.full_name,c.phone,c.job_slug,c.consent_at,c.created_at,c.screening_data INTO legacy
  FROM public.cl360_candidates c WHERE c.workspace_id='10000000-0000-4000-8000-000000000004' AND c.id=receipt
   AND c.assigned_user_id=actor AND c.consent_at IS NOT NULL AND c.created_at>=gate.minimum_received_at
   AND c.screening_data->>'first_intake_agent'='thay' AND c.screening_data->>'method'='guided_intake_v1'
   -- Future approved collection must persist the exact notice version. Existing
   -- generic legacy entries without receipt do NOT qualify; no retroactive consent.
   AND c.screening_data->>'notice_version'=gate.notice_version FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'intake_unavailable' USING ERRCODE='42501'; END IF;
  v_code:=CASE legacy.job_slug WHEN 'coto-la-cima' THEN 'GC-COTO-LA-CIMA' WHEN 'coto-magnolias' THEN 'GC-COTO-MAGNOLIAS'
   WHEN 'coto-montero' THEN 'GC-COTO-MONTERO' WHEN 'obra-sutaj' THEN 'GC-OBRA-SUTAJ' WHEN 'servicio-colon' THEN 'GC-SERVICIO-COLON' END;
  IF v_code IS NULL OR NOT EXISTS(SELECT 1 FROM public.cl360_saas_vacancies z WHERE z.workspace_id=w AND z.id=v AND z.code=v_code)
   THEN RAISE EXCEPTION 'intake_unavailable' USING ERRCODE='42501'; END IF;
  PERFORM cl360_saas_private.intake_check_identity(w,legacy.phone);
  request_key:=md5('cl360-gc-web-v1:'||receipt::text)::uuid;
  result:=public.cl360_saas_create_linked_application(w,request_key,legacy.full_name,legacy.phone,v);
  existing:=(result->>'id')::uuid;
  IF existing IS NULL OR (result->>'created')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'intake_unavailable' USING ERRCODE='42501'; END IF;
  INSERT INTO cl360_saas_private.intake_provenance(workspace_id,application_id,vacancy_id,source_kind,source_id,source_workspace_id,actor_id,received_at,notice_version)
   VALUES(w,existing,v,kind,receipt,'10000000-0000-4000-8000-000000000004',actor,legacy.consent_at,gate.notice_version);
 ELSE
  -- Select only the known source and exact row; lock before identity check.
  CASE kind
   WHEN 'web_qualtia' THEN SELECT id,phone,taken_at INTO q FROM cl360_saas_private.qual_intake_queue WHERE id=receipt AND workspace_id=w AND vacancy_id=v AND recruiter_id=actor FOR UPDATE;
   WHEN 'web_liverpool' THEN SELECT id,phone,taken_at INTO q FROM cl360_saas_private.lvp_intake_queue WHERE id=receipt AND workspace_id=w AND vacancy_id=v AND recruiter_id=actor FOR UPDATE;
   WHEN 'web_freelance' THEN SELECT id,phone,taken_at INTO q FROM cl360_saas_private.eterni_web_queue WHERE id=receipt AND workspace_id=w AND vacancy_id=v AND recruiter_id=actor FOR UPDATE;
  END CASE;
  IF NOT FOUND OR q.taken_at IS NOT NULL THEN RAISE EXCEPTION 'intake_unavailable' USING ERRCODE='42501'; END IF;
  PERFORM cl360_saas_private.intake_check_identity(w,q.phone);
  CASE kind WHEN 'web_qualtia' THEN ok:=public.cl360_qualtia_intake_take(w,v,receipt);
   WHEN 'web_liverpool' THEN ok:=public.cl360_liverpool_intake_take(w,v,receipt);
   WHEN 'web_freelance' THEN ok:=public.cl360_eterni_web_take(w,v,receipt); END CASE;
  IF ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'intake_unavailable' USING ERRCODE='42501'; END IF;
  SELECT application_id INTO existing FROM cl360_saas_private.intake_provenance WHERE workspace_id=w AND source_kind=kind AND source_id=receipt AND vacancy_id=v AND actor_id=actor;
  IF NOT FOUND THEN RAISE EXCEPTION 'intake_evidence_unavailable' USING ERRCODE='42501'; END IF;
 END IF;
 RETURN jsonb_build_object('application_id',existing,'created',true);
END $$;
REVOKE ALL ON FUNCTION cl360_saas_private.central_intake_take(uuid,text,uuid,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION cl360_saas_private.central_intake_take(uuid,text,uuid,uuid,boolean) TO authenticated;
CREATE OR REPLACE FUNCTION public.cl360_saas_central_intake_take(p_workspace uuid,p_source text,p_vacancy uuid,p_receipt uuid,p_confirm boolean)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 SELECT cl360_saas_private.central_intake_take(p_workspace,p_source,p_vacancy,p_receipt,p_confirm)
$$;
REVOKE ALL ON FUNCTION public.cl360_saas_central_intake_take(uuid,text,uuid,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cl360_saas_central_intake_take(uuid,text,uuid,uuid,boolean) TO authenticated;

-- Read model for the future visual tracker. No names, phones, free text or provider IDs.
CREATE OR REPLACE FUNCTION cl360_saas_private.central_intake_evidence(w uuid,app uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid();
BEGIN
 IF actor IS NULL OR cl360_saas_private.caller_recruitment_role(w) IS NULL OR NOT EXISTS(
  SELECT 1 FROM public.cl360_saas_applications a WHERE a.workspace_id=w AND a.id=app AND a.assigned_user_id=actor)
 THEN RAISE EXCEPTION 'application_unavailable' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('application_id',app,'sources',coalesce((
  SELECT jsonb_agg(jsonb_build_object('source',p.source_kind,'receipt_id',case when p.notice_version is not null and p.revoked_at is null then p.source_id end,'received_at',p.received_at,'recorded_at',p.recorded_at,'notice_version',p.notice_version,'revoked_at',p.revoked_at) ORDER BY p.recorded_at,p.source_kind,p.source_id)
  FROM cl360_saas_private.intake_provenance p WHERE p.workspace_id=w AND p.application_id=app),'[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION cl360_saas_private.central_intake_evidence(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION cl360_saas_private.central_intake_evidence(uuid,uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.cl360_saas_central_intake_evidence(p_workspace uuid,p_application uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$ SELECT cl360_saas_private.central_intake_evidence(p_workspace,p_application) $$;
REVOKE ALL ON FUNCTION public.cl360_saas_central_intake_evidence(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cl360_saas_central_intake_evidence(uuid,uuid) TO authenticated;
-- Shared intake counters: existing queues remain the sources, no duplication of PII.
CREATE OR REPLACE FUNCTION cl360_saas_private.central_intake_pending(w uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid();
BEGIN
 IF actor IS NULL OR cl360_saas_private.caller_recruitment_role(w) IS DISTINCT FROM 'recruiter' THEN
  RAISE EXCEPTION 'intake_unavailable' USING ERRCODE='42501'; END IF;
 RETURN coalesce((WITH entries AS (
  SELECT q.vacancy_id,'web_qualtia'::text source FROM cl360_saas_private.qual_intake_queue q
  JOIN cl360_saas_private.qual_intake_route() r ON (r.workspace_id,r.vacancy_id,r.recruiter_id)=(q.workspace_id,q.vacancy_id,q.recruiter_id)
  WHERE q.workspace_id=w AND q.recruiter_id=actor AND q.taken_at IS NULL AND q.received_at>now()-interval '30 days'
  UNION ALL
  SELECT q.vacancy_id,'web_liverpool' FROM cl360_saas_private.lvp_intake_queue q
  JOIN cl360_saas_private.lvp_intake_route() r ON (r.workspace_id,r.vacancy_id,r.recruiter_id)=(q.workspace_id,q.vacancy_id,q.recruiter_id)
  WHERE q.workspace_id=w AND q.recruiter_id=actor AND q.taken_at IS NULL AND q.received_at>now()-interval '30 days'
  UNION ALL
  SELECT q.vacancy_id,'web_freelance' FROM cl360_saas_private.eterni_web_queue q
  JOIN public.cl360_saas_vacancies v ON (v.workspace_id,v.id)=(q.workspace_id,q.vacancy_id)
  JOIN LATERAL cl360_saas_private.eterni_web_route('ET-'||substring(v.code from 10)) r ON (r.workspace_id,r.vacancy_id,r.recruiter_id)=(q.workspace_id,q.vacancy_id,q.recruiter_id)
  WHERE q.workspace_id=w AND q.recruiter_id=actor AND q.taken_at IS NULL AND q.received_at>now()-interval '30 days'
 ), counts AS (SELECT vacancy_id,source,count(*) pending FROM entries GROUP BY vacancy_id,source)
 SELECT jsonb_agg(to_jsonb(counts) ORDER BY vacancy_id,source) FROM counts),'[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION cl360_saas_private.central_intake_pending(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION cl360_saas_private.central_intake_pending(uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.cl360_saas_central_intake_pending(p_workspace uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$ SELECT cl360_saas_private.central_intake_pending(p_workspace) $$;
REVOKE ALL ON FUNCTION public.cl360_saas_central_intake_pending(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cl360_saas_central_intake_pending(uuid) TO authenticated;
COMMIT;
