-- Standalone operator runbook, not an automatic deploy migration.
-- Run only after approving notice, verifying F3 migration and confirming scheduler availability.
-- NO existing job changes; no gate enablement or test data.
begin;
do $$
begin
 if to_regclass('cron.job') is null or to_regprocedure('cron.schedule(text,text,text)') is null then
  raise exception 'cron unavailable; gate must stay disabled';
 end if;
 if exists(select 1 from cron.job where jobname='cl360_freelance_interview_hygiene') then
  if not exists(select 1 from cron.job where jobname='cl360_freelance_interview_hygiene' and active and schedule='17 9 * * *' and command='select cl360_saas_private.freelance_interview_prune()' and database=current_database() and username=current_user) then
   raise exception 'job conflict; no mutation performed';
  end if;
 else
  perform cron.schedule('cl360_freelance_interview_hygiene','17 9 * * *','select cl360_saas_private.freelance_interview_prune()');
 end if;
 perform cl360_saas_private.freelance_interview_prune();
end $$;
commit;
-- Inspect aggregate status only (no tokens or candidate details):
select enabled,last_pruned_at,expires_at from cl360_saas_private.freelance_interview_gate;
select count(*) as pending_privacy_requests from cl360_saas_private.freelance_interview_arco where resolved_at is null;
