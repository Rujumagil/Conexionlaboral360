-- Only private CL360 trial configuration; no row changes or grant expansion.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '15s';
DO $guard$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n
  FROM pg_class c JOIN pg_namespace ns ON ns.oid=c.relnamespace
  WHERE ns.nspname='cl360_saas_private'
    AND c.relname IN ('trial_auto_config','trial_pilot_access')
    AND c.relkind='r' AND pg_get_userbyid(c.relowner)='postgres'
    AND NOT c.relrowsecurity
    AND c.relacl::text='{postgres=arwdDxtm/postgres}'
    AND NOT has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE')
    AND NOT has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE');
  IF n<>2 THEN RAISE EXCEPTION 'CL360 trial ACL/catalog changed; stop'; END IF;
  IF EXISTS (
    SELECT 1 FROM pg_proc p
    WHERE p.prokind='f'
      AND (position('trial_auto_config' in p.prosrc)>0 OR position('trial_pilot_access' in p.prosrc)>0)
      AND (pg_get_userbyid(p.proowner)<>'postgres' OR NOT p.prosecdef)
  ) THEN RAISE EXCEPTION 'CL360 trial consumer changed; stop'; END IF;
END
$guard$;
ALTER TABLE cl360_saas_private.trial_auto_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE cl360_saas_private.trial_pilot_access ENABLE ROW LEVEL SECURITY;
COMMIT;
