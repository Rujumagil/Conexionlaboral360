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


set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000702","aal":"aal2"}',true);
do $$ begin
 begin
 perform public.cl360_saas_trial_review_queue();
 raise exception 'non-operator trial review succeeded';
 exception when insufficient_privilege then null;
 end;
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000703","aal":"aal2"}',true);
do $$ declare entries jsonb:=public.cl360_saas_trial_review_queue(); begin
 if jsonb_array_length(entries)<>1 or entries->0->>'state'<>'prepared'
 or entries->0 ? 'brand_logo' then raise exception 'incorrect trial receipt'; end if;
end $$;
reset role;
insert into public.profiles(id,display_name) values
 ('00000000-0000-4000-8000-000000000701','Reclutador ficticio'),
 ('00000000-0000-4000-8000-000000000702','Otra persona ficticia');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000702","aal":"aal2"}',true);
do $$ begin
 begin
 perform public.cl360_saas_activate_trial('00000000-0000-4000-8000-000000000701');
 raise exception 'non-operator activation succeeded';
 exception when insufficient_privilege then null;
 end;
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000703","aal":"aal2"}',true);
do $$ declare first jsonb; second jsonb; begin
 first:=public.cl360_saas_activate_trial('00000000-0000-4000-8000-000000000701');
 second:=public.cl360_saas_activate_trial('00000000-0000-4000-8000-000000000701');
 if first->>'activated'<>'true' or second->>'activated'<>'false' or first->>'expires_at'<>second->>'expires_at'
 then raise exception 'activation duplicate or expiry changed'; end if;
 perform set_config('cl360.qa_workspace',first->>'workspace_id',true);
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000701"}',true);
do $$ declare w uuid:=current_setting('cl360.qa_workspace')::uuid; begin
 if public.cl360_saas_my_trial()->>'state' is distinct from 'active' or jsonb_array_length(public.cl360_saas_my_workspaces())<>1
 or jsonb_array_length(public.cl360_saas_my_vacancies(w))<>1 then raise exception 'trial not visible to owner'; end if;
 begin
 perform public.cl360_saas_andy_reminder_consent(w,true,0);
 raise exception 'trial enabled automation';
 exception when insufficient_privilege then null;
 end;
 if public.cl360_saas_recruiter_snapshot(w) is null then raise exception 'missing snapshot'; end if;
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000702"}',true);
do $$ declare w uuid:=current_setting('cl360.qa_workspace')::uuid; begin
 if public.cl360_saas_my_trial() is not null or jsonb_array_length(public.cl360_saas_my_workspaces())<>0 then raise exception 'trial visible to another user'; end if;
 begin
 perform public.cl360_saas_recruiter_snapshot(w);
 raise exception 'cross-tenant snapshot succeeded';
 exception when insufficient_privilege then null;
 end;
end $$;
reset role;
do $$ begin
 if (select count(*) from public.workspace_members where status='active')<>0
 or (select count(*) from public.workspaces where status='active')<>0
 or (select count(*) from public.cl360_saas_vacancies)<>1
 or (select count(*) from public.cl360_saas_invitations)<>0 then raise exception 'activation escaped CL360 scope'; end if;
end $$;
update public.cl360_saas_trial_access set activated_at=now()-interval '721 hours',expires_at=now()-interval '1 hour';
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000701"}',true);
do $$ declare w uuid:=current_setting('cl360.qa_workspace')::uuid; begin
 if public.cl360_saas_my_trial()->>'state' is distinct from 'expired' or jsonb_array_length(public.cl360_saas_my_workspaces())<>0 then raise exception 'expired trial access persisted'; end if;
 begin
 perform public.cl360_saas_my_vacancies(w);
 raise exception 'expired user can read vacancies';
 exception when insufficient_privilege then null;
 end;
 begin
 perform public.cl360_saas_create_application(w,gen_random_uuid(),'Persona ficticia','','Vacante');
 raise exception 'expired user can write applications';
 exception when insufficient_privilege then null;
 end;
end $$;

reset role;
insert into auth.users(id,email,email_confirmed_at) values
 ('00000000-0000-4000-8000-000000000704','trial-cap@example.test',now());
insert into auth.identities(provider_id,user_id,identity_data,provider) values
 ('fixture-google-cap','00000000-0000-4000-8000-000000000704','{}','google');
insert into public.profiles(id,display_name) values
 ('00000000-0000-4000-8000-000000000704','Límite ficticio');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000702","aal":"aal1"}',true);
do $$ begin
 begin
 perform public.cl360_saas_start_my_trial();
 raise exception 'trial started without a request';
 exception when insufficient_privilege then null;
 end;
 begin
 update cl360_saas_private.trial_auto_config set enabled=true;
 raise exception 'applicant could change admission controls';
 exception when insufficient_privilege then null;
 end;
end $$;
insert into public.cl360_saas_trial_intake(user_id,company_name,job_title,city,region,consent_version)
values('00000000-0000-4000-8000-000000000702','Empresa demo de autoalta','Operario','Zapopan','Jalisco','cl360-trial-v1');
do $$ begin
 if public.cl360_saas_start_my_trial()->>'state' is distinct from 'pending' then raise exception 'trial activated before switch'; end if;
end $$;
reset role;
update cl360_saas_private.trial_auto_config set daily_limit=1 where singleton;
insert into cl360_saas_private.trial_pilot_access(user_id) values ('00000000-0000-4000-8000-000000000702');
set local role authenticated;
do $$ declare one jsonb; two jsonb; begin
 one:=public.cl360_saas_start_my_trial();
 two:=public.cl360_saas_start_my_trial();
 if one->>'state' is distinct from 'active' or one<>two or jsonb_array_length(public.cl360_saas_my_workspaces())<>1
 then raise exception 'automatic trial not idempotent or missing access'; end if;
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000704","aal":"aal1"}',true);
insert into public.cl360_saas_trial_intake(user_id,company_name,job_title,city,region,consent_version)
values('00000000-0000-4000-8000-000000000704','Empresa demo de límite','Operario','Zapopan','Jalisco','cl360-trial-v1');
do $$ begin
 if public.cl360_saas_start_my_trial()->>'state' is distinct from 'pending' or jsonb_array_length(public.cl360_saas_my_workspaces())<>0
 then raise exception 'daily cap failed'; end if;
end $$;
reset role;
-- Still not public; after the single pilot, enable the QA switch to exercise the daily limit.
update cl360_saas_private.trial_auto_config set enabled=true where singleton;
set local role authenticated;
do $$ begin
 if public.cl360_saas_start_my_trial()->>'state' is distinct from 'pending' then raise exception 'daily cap failed with automatic mode enabled'; end if;
end $$;
reset role;
do $$ begin
 if (select count(*) from public.cl360_saas_trial_access where source='automatic')<>1
 or (select count(*) from public.cl360_saas_trial_preparation where source='automatic')<>1
 or (select count(*) from public.workspace_members where status='active')<>0
 or (select count(*) from public.workspaces where status='active')<>0
 or (select count(*) from public.cl360_saas_vacancies)<>2
 or (select count(*) from public.cl360_saas_invitations)<>0
 then raise exception 'automatic trial duplicated or escaped CL360'; end if;
end $$;
rollback;
