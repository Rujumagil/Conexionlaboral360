-- HISTORICAL ONLY: installed OFF before decision to permanently retire document storage.
-- Never provision or enable. See cl360-private-dossier-files.retire.candidate.sql.
-- CL360 candidate files v1. Additive, OFF, no object bytes or existing data modified.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='25s';
CREATE TABLE cl360_saas_private.dossier_files_gate (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false,
 scanner_verified boolean NOT NULL DEFAULT false,
 retention_worker_verified boolean NOT NULL DEFAULT false,
 notice_verified boolean NOT NULL DEFAULT false,
 encryption_key_verified boolean NOT NULL DEFAULT false,
 notice_version text,
 CHECK(NOT enabled OR (scanner_verified AND retention_worker_verified AND notice_verified AND encryption_key_verified AND notice_version IS NOT NULL AND length(notice_version) BETWEEN 1 AND 80))
);
INSERT INTO cl360_saas_private.dossier_files_gate(singleton) VALUES(true);
CREATE TABLE cl360_saas_private.dossier_file_consent (
 workspace_id uuid NOT NULL, application_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(),
 kind text NOT NULL CHECK(kind IN ('cv','ine','curp','acta_nacimiento','rfc','nss','domicilio','estudios','licencia','certificacion')),
 notice_version text NOT NULL CHECK(length(notice_version) BETWEEN 1 AND 80),
 proof_sha256 text NOT NULL CHECK(proof_sha256 ~ '^[0-9a-f]{64}$'),
 accepted_at timestamptz NOT NULL, expires_at timestamptz NOT NULL,
 revoked_at timestamptz, legal_hold boolean NOT NULL DEFAULT false,
 PRIMARY KEY(workspace_id,application_id,id), UNIQUE(workspace_id,application_id,kind,proof_sha256),
 CHECK(expires_at>accepted_at AND expires_at<=accepted_at+interval '30 days')
);
-- Deliberately no cascading FK to application: removal of that application must not orphan file bytes.
-- Every access joins the live application. The cleanup worker explicitly removes storage bytes first.
CREATE TABLE cl360_saas_private.dossier_files (
 workspace_id uuid NOT NULL, application_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(),
 consent_id uuid NOT NULL, kind text NOT NULL, uploaded_by uuid NOT NULL,
 mime text NOT NULL CHECK(mime IN ('application/pdf','image/jpeg','image/png')),
 byte_count integer NOT NULL CHECK(byte_count BETWEEN 1 AND 5242880),
 sha256 text NOT NULL CHECK(sha256 ~ '^[0-9a-f]{64}$'),
 object_path text NOT NULL UNIQUE,
 state text NOT NULL DEFAULT 'quarantined' CHECK(state IN ('quarantined','clean','rejected','purge_pending','purged')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), expires_at timestamptz NOT NULL,
 scan_engine text CHECK(scan_engine ~ '^[A-Za-z0-9._ -]{1,80}$'), scanned_at timestamptz,
 key_id text CHECK(key_id ~ '^[A-Za-z0-9_-]{1,32}$'),
 purged_at timestamptz,
 PRIMARY KEY(workspace_id,application_id,id),
 FOREIGN KEY(workspace_id,application_id,consent_id) REFERENCES cl360_saas_private.dossier_file_consent(workspace_id,application_id,id),
 CHECK(object_path=workspace_id::text||'/'||application_id::text||'/'||id::text),
 CHECK(expires_at>created_at AND expires_at<=created_at+interval '30 days'),
 CHECK(state<>'clean' OR (scan_engine IS NOT NULL AND scanned_at IS NOT NULL AND key_id IS NOT NULL)),
 CHECK((state='purged')=(purged_at IS NOT NULL))
);
CREATE UNIQUE INDEX dossier_files_one_live_kind ON cl360_saas_private.dossier_files(workspace_id,application_id,kind)
 WHERE state IN ('quarantined','clean','purge_pending');
CREATE INDEX dossier_files_retention ON cl360_saas_private.dossier_files(expires_at) WHERE state<>'purged';
CREATE TABLE cl360_saas_private.dossier_file_ticket (
 token_hash bytea PRIMARY KEY CHECK(octet_length(token_hash)=32),
 workspace_id uuid NOT NULL, application_id uuid NOT NULL, file_id uuid NOT NULL,
 actor_id uuid NOT NULL, session_id uuid NOT NULL,
 issued_at timestamptz NOT NULL DEFAULT clock_timestamp(), expires_at timestamptz NOT NULL,
 used_at timestamptz, FOREIGN KEY(workspace_id,application_id,file_id)
 REFERENCES cl360_saas_private.dossier_files(workspace_id,application_id,id),
 CHECK(expires_at>issued_at AND expires_at<=issued_at+interval '60 seconds')
);
CREATE TABLE cl360_saas_private.dossier_file_audit (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL, application_id uuid NOT NULL,
 file_id uuid, actor_id uuid, action text NOT NULL CHECK(action IN ('consent_verified','consent_revoked','list','quarantined','scan_clean','scan_rejected','ticket_issued','ticket_redeemed','delivery_completed','purge_pending','purged')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), related_event uuid UNIQUE
);
CREATE INDEX dossier_file_audit_scope ON cl360_saas_private.dossier_file_audit(workspace_id,application_id,created_at);
ALTER TABLE cl360_saas_private.dossier_files_gate ENABLE ROW LEVEL SECURITY;
ALTER TABLE cl360_saas_private.dossier_file_consent ENABLE ROW LEVEL SECURITY;
ALTER TABLE cl360_saas_private.dossier_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE cl360_saas_private.dossier_file_ticket ENABLE ROW LEVEL SECURITY;
ALTER TABLE cl360_saas_private.dossier_file_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON cl360_saas_private.dossier_files_gate,cl360_saas_private.dossier_file_consent,cl360_saas_private.dossier_files,cl360_saas_private.dossier_file_ticket,cl360_saas_private.dossier_file_audit FROM PUBLIC,anon,authenticated,service_role;

-- Checks the real bucket and exact restrictive deny policy, not only operational flags.
CREATE FUNCTION cl360_saas_private.dossier_files_ready() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM cl360_saas_private.dossier_files_gate g
  WHERE g.singleton AND g.enabled AND g.scanner_verified AND g.retention_worker_verified AND g.notice_verified AND g.encryption_key_verified AND g.notice_version IS NOT NULL)
 AND EXISTS(SELECT 1 FROM storage.buckets b WHERE b.id='cl360-private-dossiers' AND b.public IS FALSE AND b.versioning_status='DISABLED'
  AND b.file_size_limit=5242908 AND b.allowed_mime_types=ARRAY['application/octet-stream']::text[])
 AND EXISTS(SELECT 1 FROM pg_catalog.pg_policy p JOIN pg_catalog.pg_class c ON c.oid=p.polrelid
  WHERE p.polrelid='storage.objects'::regclass AND c.relrowsecurity AND p.polname='cl360_dossier_no_client_objects' AND NOT p.polpermissive AND p.polcmd='*'
  AND p.polroles @> ARRAY[(SELECT oid FROM pg_catalog.pg_roles WHERE rolname='anon'),(SELECT oid FROM pg_catalog.pg_roles WHERE rolname='authenticated')]
  AND pg_catalog.pg_get_expr(p.polqual,p.polrelid)=$expr$(bucket_id <> 'cl360-private-dossiers'::text)$expr$
  AND pg_catalog.pg_get_expr(p.polwithcheck,p.polrelid)=$expr$(bucket_id <> 'cl360-private-dossiers'::text)$expr$)
$$;
-- Guarded, lock live session/MFA and exact recruiter/application assignment. Direction, supervisor,
-- shared CRM roles, assistants and service_role have no document browsing permission.
CREATE FUNCTION cl360_saas_private.dossier_files_actor(w uuid,a uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u uuid:=auth.uid(); claims jsonb:=auth.jwt(); sid uuid; factor uuid; v uuid;
BEGIN
 IF u IS NULL OR claims->>'aal' IS DISTINCT FROM 'aal2' OR coalesce(claims->>'session_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN RAISE EXCEPTION 'dossier_access_denied' USING errcode='42501'; END IF;
 sid:=(claims->>'session_id')::uuid;
 SELECT s.factor_id INTO factor FROM auth.sessions s WHERE s.id=sid AND s.user_id=u AND s.oauth_client_id IS NULL AND s.aal::text='aal2'
 AND (s.not_after IS NULL OR s.not_after>clock_timestamp()) FOR SHARE;
 IF factor IS NULL THEN RAISE EXCEPTION 'dossier_access_denied' USING errcode='42501'; END IF;
 PERFORM 1 FROM auth.mfa_factors f WHERE f.id=factor AND f.user_id=u AND f.status::text='verified' AND f.factor_type::text='totp' FOR SHARE;
 IF NOT FOUND OR cl360_saas_private.caller_recruitment_role(w) IS DISTINCT FROM 'recruiter' OR NOT cl360_saas_private.dossier_files_ready() THEN
 RAISE EXCEPTION 'dossier_access_denied' USING errcode='42501'; END IF;
 PERFORM cl360_saas_private.lock_recruiter(w);
 SELECT ap.vacancy_id INTO v FROM public.cl360_saas_applications ap WHERE ap.workspace_id=w AND ap.id=a AND ap.assigned_user_id=u AND ap.stage NOT IN ('closed','hired') FOR SHARE;
 IF v IS NULL THEN RAISE EXCEPTION 'dossier_access_denied' USING errcode='42501'; END IF;
 PERFORM 1 FROM public.cl360_saas_vacancies j JOIN public.cl360_saas_vacancy_recruiters vr ON (vr.workspace_id,vr.vacancy_id)=(j.workspace_id,j.id)
 WHERE j.workspace_id=w AND j.id=v AND j.status='active' AND vr.user_id=u AND vr.active FOR SHARE OF j,vr;
 IF NOT FOUND OR cl360_saas_private.dossier_verified_origin(w,a) IS NULL THEN RAISE EXCEPTION 'dossier_access_denied' USING errcode='42501'; END IF;
 RETURN sid;
END $$;

-- Only a separately trusted intake backend can register verified documentary consent.
-- This RPC is never exposed to candidate/recruiter clients, and no generic "accepted=true" upload exists.
CREATE FUNCTION cl360_saas_private.dossier_consent_register(w uuid,a uuid,k text,notice text,proof text,accepted timestamptz)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE cid uuid; configured text;
BEGIN
 SELECT notice_version INTO configured FROM cl360_saas_private.dossier_files_gate WHERE singleton FOR SHARE;
 IF NOT cl360_saas_private.dossier_files_ready() OR notice IS DISTINCT FROM configured OR accepted IS NULL OR accepted<clock_timestamp()-interval '30 days' OR accepted>clock_timestamp()
 OR NOT EXISTS(SELECT 1 FROM public.cl360_saas_applications ap WHERE ap.workspace_id=w AND ap.id=a AND ap.stage NOT IN ('closed','hired')) THEN RAISE EXCEPTION 'dossier_consent_unavailable' USING errcode='42501'; END IF;
 INSERT INTO cl360_saas_private.dossier_file_consent(workspace_id,application_id,kind,notice_version,proof_sha256,accepted_at,expires_at)
 VALUES(w,a,k,notice,proof,accepted,accepted+interval '30 days') RETURNING id INTO cid;
 INSERT INTO cl360_saas_private.dossier_file_audit(workspace_id,application_id,action) VALUES(w,a,'consent_verified');
 RETURN cid;
END $$;
CREATE FUNCTION cl360_saas_private.dossier_consent_revoke(w uuid,a uuid,cid uuid,hold boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 UPDATE cl360_saas_private.dossier_file_consent c SET revoked_at=coalesce(c.revoked_at,clock_timestamp()),legal_hold=hold
 WHERE (c.workspace_id,c.application_id,c.id)=(w,a,cid);
 IF NOT FOUND THEN RAISE EXCEPTION 'dossier_consent_unavailable' USING errcode='42501'; END IF;
 INSERT INTO cl360_saas_private.dossier_file_audit(workspace_id,application_id,action) VALUES(w,a,'consent_revoked');
END $$;
CREATE FUNCTION cl360_saas_private.dossier_file_list(w uuid,a uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM cl360_saas_private.dossier_files_actor(w,a);
 INSERT INTO cl360_saas_private.dossier_file_audit(workspace_id,application_id,actor_id,action) VALUES(w,a,auth.uid(),'list');
 RETURN jsonb_build_object('consents',coalesce((SELECT jsonb_agg(jsonb_build_object('id',c.id,'kind',c.kind,'expires_at',c.expires_at)) FROM cl360_saas_private.dossier_file_consent c
 WHERE c.workspace_id=w AND c.application_id=a AND c.revoked_at IS NULL AND NOT c.legal_hold AND c.expires_at>clock_timestamp()),'[]'::jsonb),
 'files',coalesce((SELECT jsonb_agg(jsonb_build_object('id',d.id,'kind',d.kind,'mime',d.mime,'state',d.state,'expires_at',d.expires_at)) FROM cl360_saas_private.dossier_files d
 JOIN cl360_saas_private.dossier_file_consent c ON (c.workspace_id,c.application_id,c.id)=(d.workspace_id,d.application_id,d.consent_id)
 WHERE d.workspace_id=w AND d.application_id=a AND d.state IN ('quarantined','clean','rejected') AND d.expires_at>clock_timestamp() AND c.revoked_at IS NULL AND NOT c.legal_hold AND c.expires_at>clock_timestamp()),'[]'::jsonb));
END $$;
CREATE FUNCTION cl360_saas_private.dossier_file_reserve(w uuid,a uuid,cid uuid,m text,sz integer,hash text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c cl360_saas_private.dossier_file_consent; d uuid:=gen_random_uuid(); path text:=w::text||'/'||a::text||'/'||d::text; origin jsonb;
BEGIN
 PERFORM cl360_saas_private.dossier_files_actor(w,a);
 SELECT * INTO c FROM cl360_saas_private.dossier_file_consent z WHERE (z.workspace_id,z.application_id,z.id)=(w,a,cid)
 AND z.revoked_at IS NULL AND NOT z.legal_hold AND z.expires_at>clock_timestamp() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'dossier_consent_unavailable' USING errcode='42501'; END IF;
 origin:=cl360_saas_private.dossier_verified_origin(w,a);
 INSERT INTO cl360_saas_private.dossier_files(workspace_id,application_id,id,consent_id,kind,uploaded_by,mime,byte_count,sha256,object_path,expires_at)
 VALUES(w,a,d,cid,c.kind,auth.uid(),m,sz,hash,path,least(c.expires_at,(origin->>'received_at')::timestamptz+interval '30 days',clock_timestamp()+interval '30 days'));
 INSERT INTO cl360_saas_private.dossier_file_audit(workspace_id,application_id,file_id,actor_id,action) VALUES(w,a,d,auth.uid(),'quarantined');
 RETURN jsonb_build_object('id',d,'path',path);
END $$;
-- Service only. Upload worker scans exact SHA before immutable upload. Storage metadata must
-- correspond to the same MIME/size; a user cannot promote state or overwrite path.
CREATE FUNCTION cl360_saas_private.dossier_file_scan(w uuid,a uuid,did uuid,hash text,clean boolean,engine text,keyid text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE d cl360_saas_private.dossier_files; c cl360_saas_private.dossier_file_consent;
BEGIN
 SELECT * INTO d FROM cl360_saas_private.dossier_files z WHERE (z.workspace_id,z.application_id,z.id)=(w,a,did)
 AND z.state='quarantined' AND z.sha256=hash FOR UPDATE;
 IF NOT FOUND OR clean IS NULL THEN RAISE EXCEPTION 'dossier_scan_denied' USING errcode='42501'; END IF;
 IF clean THEN
  SELECT * INTO c FROM cl360_saas_private.dossier_file_consent z WHERE (z.workspace_id,z.application_id,z.id)=(w,a,d.consent_id) AND z.revoked_at IS NULL AND NOT z.legal_hold AND z.expires_at>clock_timestamp() FOR SHARE;
  IF NOT FOUND OR NOT cl360_saas_private.dossier_files_ready() OR d.expires_at<=clock_timestamp() OR d.created_at+interval '15 minutes'<=clock_timestamp() OR engine IS NULL OR engine !~ '^[A-Za-z0-9._ -]{1,80}$' OR keyid IS NULL OR keyid !~ '^[A-Za-z0-9_-]{1,32}$'
  OR NOT EXISTS(SELECT 1 FROM public.cl360_saas_applications ap JOIN public.cl360_saas_memberships m ON m.workspace_id=ap.workspace_id AND m.user_id=ap.assigned_user_id
  JOIN public.cl360_saas_vacancy_recruiters vr ON (vr.workspace_id,vr.vacancy_id,vr.user_id)=(ap.workspace_id,ap.vacancy_id,ap.assigned_user_id)
  WHERE (ap.workspace_id,ap.id,ap.assigned_user_id)=(w,a,d.uploaded_by) AND ap.stage NOT IN ('closed','hired') AND m.role='recruiter' AND m.status='active' AND vr.active)
  OR NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='cl360-private-dossiers' AND o.name=d.object_path AND o.metadata->>'size'=(d.byte_count+28)::text AND o.metadata->>'mimetype'='application/octet-stream') THEN
  RAISE EXCEPTION 'dossier_scan_denied' USING errcode='42501'; END IF;
 END IF;
 UPDATE cl360_saas_private.dossier_files z SET state=CASE WHEN clean THEN 'clean' ELSE 'rejected' END,scan_engine=CASE WHEN clean THEN engine END,key_id=CASE WHEN clean THEN keyid END,scanned_at=clock_timestamp()
 WHERE (z.workspace_id,z.application_id,z.id)=(w,a,did);
 INSERT INTO cl360_saas_private.dossier_file_audit(workspace_id,application_id,file_id,action) VALUES(w,a,did,CASE WHEN clean THEN 'scan_clean' ELSE 'scan_rejected' END);
END $$;
CREATE FUNCTION cl360_saas_private.dossier_file_clean(w uuid,a uuid,did uuid) RETURNS cl360_saas_private.dossier_files
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE d cl360_saas_private.dossier_files;
BEGIN
 SELECT f.* INTO d FROM cl360_saas_private.dossier_files f JOIN cl360_saas_private.dossier_file_consent c
 ON (c.workspace_id,c.application_id,c.id)=(f.workspace_id,f.application_id,f.consent_id)
 WHERE (f.workspace_id,f.application_id,f.id)=(w,a,did) AND f.state='clean' AND f.expires_at>clock_timestamp()
 AND c.revoked_at IS NULL AND NOT c.legal_hold AND c.expires_at>clock_timestamp() FOR SHARE OF f,c;
 IF NOT FOUND THEN RAISE EXCEPTION 'dossier_file_unavailable' USING errcode='42501'; END IF;
 RETURN d;
END $$;
CREATE FUNCTION cl360_saas_private.dossier_file_issue(w uuid,a uuid,did uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE sid uuid; tok text:=replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-',''); tnow timestamptz:=clock_timestamp();
BEGIN
 sid:=cl360_saas_private.dossier_files_actor(w,a);
 PERFORM cl360_saas_private.dossier_file_clean(w,a,did);
 -- Maximum 5 active capabilities per recruiter/session/file.
 IF (SELECT count(*) FROM cl360_saas_private.dossier_file_ticket t WHERE t.workspace_id=w AND t.application_id=a AND t.file_id=did AND t.actor_id=auth.uid() AND t.used_at IS NULL AND t.expires_at>tnow)>=5 THEN RAISE EXCEPTION 'dossier_ticket_limit' USING errcode='42501'; END IF;
 INSERT INTO cl360_saas_private.dossier_file_ticket(token_hash,workspace_id,application_id,file_id,actor_id,session_id,issued_at,expires_at)
 VALUES(sha256(convert_to(tok,'UTF8')),w,a,did,auth.uid(),sid,tnow,tnow+interval '60 seconds');
 INSERT INTO cl360_saas_private.dossier_file_audit(workspace_id,application_id,file_id,actor_id,action) VALUES(w,a,did,auth.uid(),'ticket_issued');
 RETURN jsonb_build_object('ticket',tok,'expires_in',60);
END $$;
-- Never returns a signed Storage URL. The one-use capability must be redeemed with the same
-- authenticated session. The server streams the attachment only if current access still permits it.
CREATE FUNCTION cl360_saas_private.dossier_file_redeem(tok text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE t cl360_saas_private.dossier_file_ticket; d cl360_saas_private.dossier_files; sid uuid; evt uuid;
BEGIN
 IF tok IS NULL OR tok !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'dossier_file_unavailable' USING errcode='42501'; END IF;
 SELECT * INTO t FROM cl360_saas_private.dossier_file_ticket x WHERE x.token_hash=sha256(convert_to(tok,'UTF8')) AND x.actor_id=auth.uid() AND x.used_at IS NULL AND x.expires_at>clock_timestamp() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'dossier_file_unavailable' USING errcode='42501'; END IF;
 sid:=cl360_saas_private.dossier_files_actor(t.workspace_id,t.application_id);
 IF sid<>t.session_id THEN RAISE EXCEPTION 'dossier_file_unavailable' USING errcode='42501'; END IF;
 d:=cl360_saas_private.dossier_file_clean(t.workspace_id,t.application_id,t.file_id);
 UPDATE cl360_saas_private.dossier_file_ticket x SET used_at=clock_timestamp() WHERE x.token_hash=t.token_hash;
 INSERT INTO cl360_saas_private.dossier_file_audit(workspace_id,application_id,file_id,actor_id,action) VALUES(t.workspace_id,t.application_id,t.file_id,auth.uid(),'ticket_redeemed') RETURNING id INTO evt;
 RETURN jsonb_build_object('path',d.object_path,'mime',d.mime,'size',d.byte_count,'sha256',d.sha256,'key_id',d.key_id,'event',evt);
END $$;
CREATE FUNCTION cl360_saas_private.dossier_file_delivered(evt uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a cl360_saas_private.dossier_file_audit;
BEGIN
 SELECT * INTO a FROM cl360_saas_private.dossier_file_audit z WHERE z.id=evt AND z.action='ticket_redeemed' AND z.created_at>clock_timestamp()-interval '2 minutes' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'dossier_event_unavailable' USING errcode='42501'; END IF;
 -- Idempotent completion bound to the unique redemption event.
 INSERT INTO cl360_saas_private.dossier_file_audit(workspace_id,application_id,file_id,actor_id,action,related_event)
 VALUES(a.workspace_id,a.application_id,a.file_id,a.actor_id,'delivery_completed',evt) ON CONFLICT(related_event) DO NOTHING;
END $$;
-- Retention: due list returns only opaque paths to the controlled worker.
-- A legal hold disables access but keeps the object until an authorized review clears hold.
CREATE FUNCTION cl360_saas_private.dossier_file_purge_due() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE items jsonb;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM cl360_saas_private.dossier_files_gate g WHERE g.singleton AND g.retention_worker_verified AND g.notice_verified) THEN RAISE EXCEPTION 'dossier_retention_off' USING errcode='42501'; END IF;
 WITH due AS (SELECT d.workspace_id,d.application_id,d.id FROM cl360_saas_private.dossier_files d JOIN cl360_saas_private.dossier_file_consent c
 ON (c.workspace_id,c.application_id,c.id)=(d.workspace_id,d.application_id,d.consent_id) WHERE d.state<>'purged' AND NOT c.legal_hold
 AND (d.state IN ('rejected','purge_pending') OR d.expires_at<=clock_timestamp() OR c.expires_at<=clock_timestamp() OR c.revoked_at IS NOT NULL
 OR (d.state='quarantined' AND d.created_at+interval '15 minutes'<=clock_timestamp())
 OR NOT EXISTS(SELECT 1 FROM public.cl360_saas_applications ap WHERE (ap.workspace_id,ap.id)=(d.workspace_id,d.application_id) AND ap.stage NOT IN('closed','hired')))
 ORDER BY d.created_at LIMIT 50 FOR UPDATE OF d SKIP LOCKED),
 claimed AS (UPDATE cl360_saas_private.dossier_files d SET state='purge_pending' FROM due q WHERE (d.workspace_id,d.application_id,d.id)=(q.workspace_id,q.application_id,q.id) RETURNING d.workspace_id,d.application_id,d.id,d.object_path)
 SELECT coalesce(jsonb_agg(jsonb_build_object('workspace_id',workspace_id,'application_id',application_id,'id',id,'path',object_path)),'[]'::jsonb) INTO items FROM claimed;
 DELETE FROM cl360_saas_private.dossier_file_ticket WHERE expires_at<clock_timestamp()-interval '1 day';
 RETURN items;
END $$;
CREATE FUNCTION cl360_saas_private.dossier_file_purged(w uuid,a uuid,did uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE d cl360_saas_private.dossier_files;
BEGIN
 SELECT f.* INTO d FROM cl360_saas_private.dossier_files f JOIN cl360_saas_private.dossier_file_consent c ON (c.workspace_id,c.application_id,c.id)=(f.workspace_id,f.application_id,f.consent_id)
 WHERE (f.workspace_id,f.application_id,f.id)=(w,a,did) AND f.state='purge_pending' AND NOT c.legal_hold FOR UPDATE OF f;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='cl360-private-dossiers' AND o.name=d.object_path) THEN RAISE EXCEPTION 'dossier_purge_not_confirmed' USING errcode='42501'; END IF;
 UPDATE cl360_saas_private.dossier_files f SET state='purged',purged_at=clock_timestamp() WHERE (f.workspace_id,f.application_id,f.id)=(w,a,did);
 INSERT INTO cl360_saas_private.dossier_file_audit(workspace_id,application_id,file_id,action) VALUES(w,a,did,'purged');
END $$;
-- Whitelist functions. App-facing API is invoker; all privileged code resides in private schema.
CREATE FUNCTION cl360_saas_private.dossier_upload_authorize(w uuid,a uuid,cid uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM cl360_saas_private.dossier_files_actor(w,a);
 PERFORM 1 FROM cl360_saas_private.dossier_file_consent z WHERE (z.workspace_id,z.application_id,z.id)=(w,a,cid) AND z.revoked_at IS NULL AND NOT z.legal_hold AND z.expires_at>clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'dossier_consent_unavailable' USING errcode='42501'; END IF;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION cl360_saas_private.dossier_files_ready() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION cl360_saas_private.dossier_files_actor(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION cl360_saas_private.dossier_file_clean(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION cl360_saas_private.dossier_consent_register(uuid,uuid,text,text,text,timestamptz) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.cl360_dossier_consent_register(p_w uuid,p_a uuid,p_k text,p_notice text,p_proof text,p_accepted timestamptz) RETURNS uuid LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$SELECT cl360_saas_private.dossier_consent_register(p_w,p_a,p_k,p_notice,p_proof,p_accepted)$$;
REVOKE ALL ON FUNCTION public.cl360_dossier_consent_register(uuid,uuid,text,text,text,timestamptz) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cl360_dossier_consent_register(uuid,uuid,text,text,text,timestamptz) TO service_role;
REVOKE ALL ON FUNCTION cl360_saas_private.dossier_consent_revoke(uuid,uuid,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.cl360_dossier_consent_revoke(p_w uuid,p_a uuid,p_cid uuid,p_hold boolean) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$SELECT cl360_saas_private.dossier_consent_revoke(p_w,p_a,p_cid,p_hold)$$;
REVOKE ALL ON FUNCTION public.cl360_dossier_consent_revoke(uuid,uuid,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cl360_dossier_consent_revoke(uuid,uuid,uuid,boolean) TO service_role;
REVOKE ALL ON FUNCTION cl360_saas_private.dossier_file_list(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION cl360_saas_private.dossier_file_list(uuid,uuid) TO authenticated;
CREATE FUNCTION public.cl360_dossier_file_list(p_w uuid,p_a uuid) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT cl360_saas_private.dossier_file_list(p_w,p_a)$$;
REVOKE ALL ON FUNCTION public.cl360_dossier_file_list(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cl360_dossier_file_list(uuid,uuid) TO authenticated;
REVOKE ALL ON FUNCTION cl360_saas_private.dossier_upload_authorize(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION cl360_saas_private.dossier_upload_authorize(uuid,uuid,uuid) TO authenticated;
CREATE FUNCTION public.cl360_dossier_upload_authorize(p_w uuid,p_a uuid,p_cid uuid) RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT cl360_saas_private.dossier_upload_authorize(p_w,p_a,p_cid)$$;
REVOKE ALL ON FUNCTION public.cl360_dossier_upload_authorize(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cl360_dossier_upload_authorize(uuid,uuid,uuid) TO authenticated;
REVOKE ALL ON FUNCTION cl360_saas_private.dossier_file_reserve(uuid,uuid,uuid,text,integer,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION cl360_saas_private.dossier_file_reserve(uuid,uuid,uuid,text,integer,text) TO authenticated;
CREATE FUNCTION public.cl360_dossier_file_reserve(p_w uuid,p_a uuid,p_cid uuid,p_m text,p_sz integer,p_hash text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT cl360_saas_private.dossier_file_reserve(p_w,p_a,p_cid,p_m,p_sz,p_hash)$$;
REVOKE ALL ON FUNCTION public.cl360_dossier_file_reserve(uuid,uuid,uuid,text,integer,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cl360_dossier_file_reserve(uuid,uuid,uuid,text,integer,text) TO authenticated;
REVOKE ALL ON FUNCTION cl360_saas_private.dossier_file_scan(uuid,uuid,uuid,text,boolean,text,text) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.cl360_dossier_file_scan(p_w uuid,p_a uuid,p_did uuid,p_hash text,p_clean boolean,p_engine text,p_keyid text) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$SELECT cl360_saas_private.dossier_file_scan(p_w,p_a,p_did,p_hash,p_clean,p_engine,p_keyid)$$;
REVOKE ALL ON FUNCTION public.cl360_dossier_file_scan(uuid,uuid,uuid,text,boolean,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cl360_dossier_file_scan(uuid,uuid,uuid,text,boolean,text,text) TO service_role;
REVOKE ALL ON FUNCTION cl360_saas_private.dossier_file_issue(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION cl360_saas_private.dossier_file_issue(uuid,uuid,uuid) TO authenticated;
CREATE FUNCTION public.cl360_dossier_file_issue(p_w uuid,p_a uuid,p_did uuid) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT cl360_saas_private.dossier_file_issue(p_w,p_a,p_did)$$;
REVOKE ALL ON FUNCTION public.cl360_dossier_file_issue(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cl360_dossier_file_issue(uuid,uuid,uuid) TO authenticated;
REVOKE ALL ON FUNCTION cl360_saas_private.dossier_file_redeem(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION cl360_saas_private.dossier_file_redeem(text) TO authenticated;
CREATE FUNCTION public.cl360_dossier_file_redeem(p_tok text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT cl360_saas_private.dossier_file_redeem(p_tok)$$;
REVOKE ALL ON FUNCTION public.cl360_dossier_file_redeem(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cl360_dossier_file_redeem(text) TO authenticated;
REVOKE ALL ON FUNCTION cl360_saas_private.dossier_file_delivered(uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.cl360_dossier_file_delivered(p_evt uuid) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$SELECT cl360_saas_private.dossier_file_delivered(p_evt)$$;
REVOKE ALL ON FUNCTION public.cl360_dossier_file_delivered(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cl360_dossier_file_delivered(uuid) TO service_role;
REVOKE ALL ON FUNCTION cl360_saas_private.dossier_file_purge_due() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION cl360_saas_private.dossier_file_purge_due() TO service_role;
CREATE FUNCTION public.cl360_dossier_file_purge_due() RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$SELECT cl360_saas_private.dossier_file_purge_due()$$;
REVOKE ALL ON FUNCTION public.cl360_dossier_file_purge_due() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cl360_dossier_file_purge_due() TO service_role;
REVOKE ALL ON FUNCTION cl360_saas_private.dossier_file_purged(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.cl360_dossier_file_purged(p_w uuid,p_a uuid,p_did uuid) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$SELECT cl360_saas_private.dossier_file_purged(p_w,p_a,p_did)$$;
REVOKE ALL ON FUNCTION public.cl360_dossier_file_purged(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cl360_dossier_file_purged(uuid,uuid,uuid) TO service_role;
CREATE FUNCTION cl360_saas_private.dossier_file_purge_recheck(w uuid,a uuid,did uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT d.object_path FROM cl360_saas_private.dossier_files d JOIN cl360_saas_private.dossier_file_consent c
 ON (c.workspace_id,c.application_id,c.id)=(d.workspace_id,d.application_id,d.consent_id)
 WHERE (d.workspace_id,d.application_id,d.id)=(w,a,did) AND d.state='purge_pending' AND NOT c.legal_hold
 AND EXISTS(SELECT 1 FROM cl360_saas_private.dossier_files_gate g WHERE g.singleton AND g.retention_worker_verified AND g.notice_verified)
$$;
REVOKE ALL ON FUNCTION cl360_saas_private.dossier_file_purge_recheck(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.cl360_dossier_file_purge_recheck(p_w uuid,p_a uuid,p_did uuid) RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$SELECT cl360_saas_private.dossier_file_purge_recheck(p_w,p_a,p_did)$$;
REVOKE ALL ON FUNCTION public.cl360_dossier_file_purge_recheck(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cl360_dossier_file_purge_recheck(uuid,uuid,uuid) TO service_role;
COMMIT;
