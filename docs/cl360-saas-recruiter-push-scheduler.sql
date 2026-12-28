-- Enable only after the new Edge Function and SQL migration pass verification.
begin;
create function cl360_saas_private.request_recruiter_push() returns void language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from cl360_saas_private.recruiter_push_device d where d.enabled and cl360_saas_private.recruiter_push_role(d.workspace_id,d.user_id) in ('recruiter','supervisor')) then
  perform net.http_post(url:='https://qwxydjotwhniahaovrff.supabase.co/functions/v1/cl360-saas-push',headers:=jsonb_build_object('Content-Type','application/json','X-CL360-Dispatch',(select decrypted_secret from vault.decrypted_secrets where name='cl360_push_dispatch_token' limit 1)),body:='{}'::jsonb,timeout_milliseconds:=45000);
 end if;
end $$;
revoke all on function cl360_saas_private.request_recruiter_push() from public,anon,authenticated,service_role;
select cron.schedule('cl360-saas-recruiter-push-every-5-min','*/5 * * * *','select cl360_saas_private.request_recruiter_push()');
commit;
