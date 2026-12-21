\set ON_ERROR_STOP on
begin;
insert into auth.users(id,email,email_confirmed_at) values
 ('00000000-0000-4000-8000-000000000701','trial-a@example.test',now()),
 ('00000000-0000-4000-8000-000000000702','trial-b@example.test',now()),
 ('00000000-0000-4000-8000-000000000703','trial-no-google@example.test',now());
insert into auth.identities(provider_id,user_id,identity_data,provider) values
 ('fixture-google-a','00000000-0000-4000-8000-000000000701','{}','google'),
 ('fixture-google-b','00000000-0000-4000-8000-000000000702','{}','google');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000701"}',true);
insert into public.cl360_saas_trial_intake(user_id,company_name,job_title,city,region,consent_version)
values('00000000-0000-4000-8000-000000000701','Empresa ficticia','Operario','Zapopan','Jalisco','cl360-trial-v1');
do $$ begin
 if (select count(*) from public.cl360_saas_trial_intake)<>1 then raise exception 'owner cannot see own'; end if;
 begin
 insert into public.cl360_saas_trial_intake(user_id,company_name,job_title,city,region,consent_version)
 values('00000000-0000-4000-8000-000000000702','Otra empresa','Operario','Zapopan','Jalisco','cl360-trial-v1');
 raise exception 'cross-owner insert succeeded';
 exception when insufficient_privilege then null;
 end;
 begin
 update public.cl360_saas_trial_intake set company_name='Cambio';
 raise exception 'write after submit succeeded';
 exception when insufficient_privilege then null;
 end;
 end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000702"}',true);
do $$ begin
 if (select count(*) from public.cl360_saas_trial_intake)<>0 then raise exception 'cross-owner read'; end if;
 begin
 insert into public.cl360_saas_trial_intake(user_id,company_name,job_title,city,region,consent_version)
 values('00000000-0000-4000-8000-000000000702','Otra empresa','Operario','Zapopan','Jalisco','incorrecto');
 raise exception 'consent constraint not enforced';
 exception when check_violation then null;
 end;
 end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000703"}',true);
do $$ begin
 begin
 insert into public.cl360_saas_trial_intake(user_id,company_name,job_title,city,region,consent_version)
 values('00000000-0000-4000-8000-000000000703','Otra empresa','Operario','Zapopan','Jalisco','cl360-trial-v1');
 raise exception 'non-Google creation succeeded';
 exception when insufficient_privilege then null;
 end;
 end $$;
reset role;
set local role anon;
do $$ begin
 begin
 perform 1 from public.cl360_saas_trial_intake;
 raise exception 'anonymous read succeeded';
 exception when insufficient_privilege then null;
 end;
 end $$;
reset role;
do $$ begin
 if (select count(*) from public.workspaces)<>0
 or (select count(*) from public.workspace_members)<>0 then raise exception 'onboarding provisioned access'; end if;
 end $$;

insert into public.cl360_saas_platform_operators(user_id,active)
values('00000000-0000-4000-8000-000000000703',true);
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000703","aal":"aal1"}',true);
do $$ begin
 begin
 perform public.cl360_saas_prepare_trial('00000000-0000-4000-8000-000000000701');
 raise exception 'operator without MFA succeeded';
 exception when insufficient_privilege then null;
 end;
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000702","aal":"aal2"}',true);
do $$ begin
 begin
 perform public.cl360_saas_prepare_trial('00000000-0000-4000-8000-000000000701');
 raise exception 'non-operator succeeded';
 exception when insufficient_privilege then null;
 end;
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000703","aal":"aal2"}',true);
do $$ declare first jsonb; second jsonb; begin
 first:=public.cl360_saas_prepare_trial('00000000-0000-4000-8000-000000000701');
 second:=public.cl360_saas_prepare_trial('00000000-0000-4000-8000-000000000701');
 if first->>'created'<>'true' or second->>'created'<>'false' or first->>'workspace_id'<>second->>'workspace_id'
 then raise exception 'preparation is not idempotent'; end if;
end $$;
reset role;
do $$ begin
 if (select count(*) from public.workspaces where status='inactive')<>1
 or (select count(*) from public.cl360_saas_workspaces where status='pending')<>1
 or (select count(*) from public.cl360_saas_trial_preparation)<>1
 or (select count(*) from public.workspace_members)<>0
 or (select count(*) from public.cl360_saas_memberships)<>0
 then raise exception 'preparation leaked access or created duplicates'; end if;
end $$;
rollback;
