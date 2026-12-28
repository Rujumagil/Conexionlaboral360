-- RETIRED. CL360 never provisions a document bucket.
DO $retired$ BEGIN RAISE EXCEPTION 'Document storage permanently disabled for CL360'; END $retired$;
