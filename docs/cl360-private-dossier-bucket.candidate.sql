-- Apply only through an authorized storage.objects owner surface AFTER core migration.
-- No existing bucket/object data is changed. Abort on collision; never adopt an unknown bucket.
BEGIN;
SET LOCAL lock_timeout='3s';
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES('cl360-private-dossiers','cl360-private-dossiers',false,5242908,ARRAY['application/octet-stream']::text[]);
CREATE POLICY cl360_dossier_no_client_objects ON storage.objects AS RESTRICTIVE FOR ALL TO anon,authenticated
 USING(bucket_id<>'cl360-private-dossiers') WITH CHECK(bucket_id<>'cl360-private-dossiers');
COMMIT;
