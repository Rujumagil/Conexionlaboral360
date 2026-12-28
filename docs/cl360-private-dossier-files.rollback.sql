BEGIN;
UPDATE cl360_saas_private.dossier_files_gate SET enabled=false WHERE singleton;
COMMIT;
-- Also set CL360_DOSSIER_FILES_ENABLED=false in Edge. Preserve bucket and deny policy.
