-- Removes only these endpoints. Does not delete or revoke any approved customer.
begin;
drop function if exists public.cl360_saas_commercial_approve_trial(uuid,timestamptz,text);
drop function if exists public.cl360_saas_commercial_trial_queue(timestamptz,uuid);
drop function if exists cl360_saas_private.commercial_approve_trial(uuid,timestamptz,text);
drop function if exists cl360_saas_private.commercial_trial_queue(timestamptz,uuid);
commit;
