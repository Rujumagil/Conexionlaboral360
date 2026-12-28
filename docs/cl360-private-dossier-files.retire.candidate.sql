-- CL360 document file feature permanently retired. Checklist and all existing candidate data unchanged.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='20s';
LOCK TABLE cl360_saas_private.dossier_files_gate, cl360_saas_private.dossier_file_consent,
 cl360_saas_private.dossier_files, cl360_saas_private.dossier_file_ticket,
 cl360_saas_private.dossier_file_audit IN SHARE ROW EXCLUSIVE MODE;
DO $retire$
BEGIN
 IF (SELECT count(*) FROM cl360_saas_private.dossier_files_gate WHERE singleton AND NOT enabled AND NOT scanner_verified AND NOT retention_worker_verified AND NOT notice_verified AND NOT encryption_key_verified AND notice_version IS NULL)<>1
 OR EXISTS(SELECT 1 FROM cl360_saas_private.dossier_file_consent) OR EXISTS(SELECT 1 FROM cl360_saas_private.dossier_files)
 OR EXISTS(SELECT 1 FROM cl360_saas_private.dossier_file_ticket) OR EXISTS(SELECT 1 FROM cl360_saas_private.dossier_file_audit)
 OR EXISTS(SELECT 1 FROM storage.buckets WHERE id='cl360-private-dossiers')
 OR EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='cl360-private-dossiers') THEN RAISE EXCEPTION 'CL360 file module not empty or already configured; stop without modification'; END IF;
 IF EXISTS(SELECT signature FROM unnest(ARRAY['cl360_saas_private.dossier_consent_register(uuid,uuid,text,text,text,timestamptz)','public.cl360_dossier_consent_register(uuid,uuid,text,text,text,timestamptz)','cl360_saas_private.dossier_consent_revoke(uuid,uuid,uuid,boolean)','public.cl360_dossier_consent_revoke(uuid,uuid,uuid,boolean)','cl360_saas_private.dossier_file_clean(uuid,uuid,uuid)','cl360_saas_private.dossier_file_delivered(uuid)','public.cl360_dossier_file_delivered(uuid)','cl360_saas_private.dossier_file_issue(uuid,uuid,uuid)','public.cl360_dossier_file_issue(uuid,uuid,uuid)','cl360_saas_private.dossier_file_list(uuid,uuid)','public.cl360_dossier_file_list(uuid,uuid)','cl360_saas_private.dossier_file_purge_due()','public.cl360_dossier_file_purge_due()','cl360_saas_private.dossier_file_purge_recheck(uuid,uuid,uuid)','public.cl360_dossier_file_purge_recheck(uuid,uuid,uuid)','cl360_saas_private.dossier_file_purged(uuid,uuid,uuid)','public.cl360_dossier_file_purged(uuid,uuid,uuid)','cl360_saas_private.dossier_file_redeem(text)','public.cl360_dossier_file_redeem(text)','cl360_saas_private.dossier_file_reserve(uuid,uuid,uuid,text,integer,text)','public.cl360_dossier_file_reserve(uuid,uuid,uuid,text,integer,text)','cl360_saas_private.dossier_file_scan(uuid,uuid,uuid,text,boolean,text,text)','public.cl360_dossier_file_scan(uuid,uuid,uuid,text,boolean,text,text)','cl360_saas_private.dossier_files_actor(uuid,uuid)','cl360_saas_private.dossier_files_ready()','cl360_saas_private.dossier_upload_authorize(uuid,uuid,uuid)','public.cl360_dossier_upload_authorize(uuid,uuid,uuid)']) signature WHERE to_regprocedure(signature) IS NULL) THEN RAISE EXCEPTION 'CL360 file module catalog changed; stop'; END IF;
END $retire$;
ALTER TABLE cl360_saas_private.dossier_files_gate ADD CONSTRAINT dossier_document_collection_permanently_off CHECK (NOT enabled AND NOT scanner_verified AND NOT retention_worker_verified AND NOT notice_verified AND NOT encryption_key_verified AND notice_version IS NULL);
CREATE OR REPLACE FUNCTION cl360_saas_private.dossier_files_ready() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$SELECT false$$;
REVOKE ALL ON FUNCTION cl360_saas_private.dossier_consent_register(uuid,uuid,text,text,text,timestamptz),
 public.cl360_dossier_consent_register(uuid,uuid,text,text,text,timestamptz),
 cl360_saas_private.dossier_consent_revoke(uuid,uuid,uuid,boolean),
 public.cl360_dossier_consent_revoke(uuid,uuid,uuid,boolean),
 cl360_saas_private.dossier_file_clean(uuid,uuid,uuid),
 cl360_saas_private.dossier_file_delivered(uuid),
 public.cl360_dossier_file_delivered(uuid),
 cl360_saas_private.dossier_file_issue(uuid,uuid,uuid),
 public.cl360_dossier_file_issue(uuid,uuid,uuid),
 cl360_saas_private.dossier_file_list(uuid,uuid),
 public.cl360_dossier_file_list(uuid,uuid),
 cl360_saas_private.dossier_file_purge_due(),
 public.cl360_dossier_file_purge_due(),
 cl360_saas_private.dossier_file_purge_recheck(uuid,uuid,uuid),
 public.cl360_dossier_file_purge_recheck(uuid,uuid,uuid),
 cl360_saas_private.dossier_file_purged(uuid,uuid,uuid),
 public.cl360_dossier_file_purged(uuid,uuid,uuid),
 cl360_saas_private.dossier_file_redeem(text),
 public.cl360_dossier_file_redeem(text),
 cl360_saas_private.dossier_file_reserve(uuid,uuid,uuid,text,integer,text),
 public.cl360_dossier_file_reserve(uuid,uuid,uuid,text,integer,text),
 cl360_saas_private.dossier_file_scan(uuid,uuid,uuid,text,boolean,text,text),
 public.cl360_dossier_file_scan(uuid,uuid,uuid,text,boolean,text,text),
 cl360_saas_private.dossier_files_actor(uuid,uuid),
 cl360_saas_private.dossier_files_ready(),
 cl360_saas_private.dossier_upload_authorize(uuid,uuid,uuid),
 public.cl360_dossier_upload_authorize(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
