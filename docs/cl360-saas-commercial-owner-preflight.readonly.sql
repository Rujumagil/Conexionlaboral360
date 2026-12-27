-- Read-only inventory; no contents of Auth users, tokens, candidate or lead records.
begin read only;
with expected(schema_name,table_name,columns) as (values
 ('auth','users',array['id','email','email_confirmed_at','deleted_at','banned_until']),
 ('auth','sessions',array['id','user_id','aal','factor_id','created_at','not_after','oauth_client_id']),
 ('auth','mfa_factors',array['id','user_id','factor_type','status']),
 ('public','organizations',array['id','name','status']),
 ('public','workspaces',array['id','organization_id','name','workspace_type','status']),
 ('public','workspace_members',array['workspace_id','user_id','status','role']),
 ('public','cl360_saas_workspaces',array['workspace_id','status']),
 ('public','cl360_saas_memberships',array['workspace_id','user_id','status','role']),
 ('public','cl360_saas_vacancies',array['workspace_id','status']),
 ('public','cl360_saas_applications',array['workspace_id','stage','created_at','hired_at']),
 ('public','conversation_messages',array['workspace_id','conversation_id','direction','external_message_id']),
 ('public','conversations',array['workspace_id','id','channel','metadata']),
 ('cl360_saas_private','thay_tenant_egress_leases',array['workspace_id','conversation_id','sender_kind','state','provider_mid','created_at']),
 ('public','cl360_saas_trial_intake',array['user_id','received_at']),
 ('public','cl360_saas_trial_preparation',array['user_id']),
 ('public','cl360_saas_trial_access',array['workspace_id','user_id','expires_at','revoked_at','internal_granted_at']),
 ('public','cl360_saas_platform_access_events',array['id','actor_id','workspace_id','previous_status','next_status','occurred_at']))
select e.schema_name,e.table_name,c.oid is not null as present,c.relrowsecurity as rls,
 pg_get_userbyid(c.relowner) as table_owner,
 array(select col from unnest(e.columns) col where not exists(select 1 from information_schema.columns ic where ic.table_schema=e.schema_name and ic.table_name=e.table_name and ic.column_name=col)) missing_columns
 from expected e left join pg_namespace n on n.nspname=e.schema_name
 left join pg_class c on c.relnamespace=n.oid and c.relname=e.table_name order by e.schema_name,e.table_name;
select c.conrelid::regclass::text as relation,pg_get_constraintdef(c.oid) as constraint_definition
 from pg_constraint c where c.conrelid in ('public.cl360_saas_trial_intake'::regclass,'public.cl360_saas_trial_preparation'::regclass,'public.cl360_saas_trial_access'::regclass,'public.cl360_saas_workspaces'::regclass,'public.cl360_saas_memberships'::regclass,'public.cl360_saas_platform_access_events'::regclass)
 and c.contype in ('p','u','f') order by 1,2;
select has_schema_privilege('authenticated','cl360_saas_private','usage') as auth_private_usage,
 has_schema_privilege('anon','cl360_saas_private','usage') as anon_private_usage,
 has_table_privilege('anon','public.cl360_saas_platform_access_events','insert') as anon_audit_insert,
 has_table_privilege('authenticated','public.cl360_saas_platform_access_events','insert') as auth_audit_insert,
 has_table_privilege('service_role','public.cl360_saas_platform_access_events','insert') as service_audit_insert,
 to_regclass('cl360_saas_private.commercial_owner') is not null as candidate_table_present;
-- Compare definitions with fingerprints in the runbook; drift requires review.
select n.nspname,p.proname,md5(pg_get_functiondef(p.oid)) definition_md5
 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where (n.nspname='cl360_saas_private' and p.proname in ('platform_set_availability','caller_product_role','eterni_internal_grant','activate_trial'))
 or (n.nspname='public' and p.proname='cl360_saas_platform_set_availability') order by 1,2;
select c.oid::regclass::text relation,t.tgname,pg_get_triggerdef(t.oid) definition
 from pg_trigger t join pg_class c on c.oid=t.tgrelid
 where c.oid in ('public.cl360_saas_workspaces'::regclass,'public.cl360_saas_platform_access_events'::regclass)
 and not t.tgisinternal order by 1,2;
select n.nspname,t.typname,array_agg(e.enumlabel order by e.enumsortorder) enum_values from pg_type t
 join pg_namespace n on n.oid=t.typnamespace join pg_enum e on e.enumtypid=t.oid
 where t.oid in (select a.atttypid from pg_attribute a where
 (a.attrelid='auth.sessions'::regclass and a.attname='aal') or (a.attrelid='auth.mfa_factors'::regclass and a.attname in ('status','factor_type')))
 group by n.nspname,t.typname;
-- If installed, inspect actual RLS, owner and effective grants for new functions/table.
select n.nspname,p.proname,pg_get_function_identity_arguments(p.oid) args,p.prosecdef as security_definer,
 pg_get_userbyid(p.proowner) owner,p.proconfig,
 has_function_privilege('anon',p.oid,'execute') anon_execute,
 has_function_privilege('authenticated',p.oid,'execute') authenticated_execute,
 has_function_privilege('service_role',p.oid,'execute') service_execute
 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where (n.nspname='public' and p.proname in ('cl360_saas_commercial_owner_state','cl360_saas_commercial_overview','cl360_saas_commercial_set_availability'))
 or (n.nspname='cl360_saas_private' and p.proname in ('commercial_owner_state','commercial_overview','commercial_set_availability'))
 order by 1,2;
select pg_get_userbyid(c.relowner) owner,c.relrowsecurity rls,
 (select count(*) from pg_policy pol where pol.polrelid=c.oid) policies,
 has_table_privilege('anon',c.oid,'select,insert,update,delete') anon_permissions,
 has_table_privilege('authenticated',c.oid,'select,insert,update,delete') authenticated_permissions,
 has_table_privilege('service_role',c.oid,'select,insert,update,delete') service_permissions
 from pg_class c where c.oid=to_regclass('cl360_saas_private.commercial_owner');
rollback;
