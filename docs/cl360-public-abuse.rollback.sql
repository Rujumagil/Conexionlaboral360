-- Immediate rollout rollback; no deletion of candidate or quota rows. Safe while new Edge Functions are installed.
begin;
update cl360_saas_private.public_abuse_routes set mode='off';
commit;
-- Restore prior deployed Edge source BEFORE considering removal of the new RPC and tables.
