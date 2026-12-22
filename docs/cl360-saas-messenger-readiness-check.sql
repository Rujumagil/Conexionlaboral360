-- CL360 1C.6a: read-only, no data/credential access, no activation.
-- Run on intended database before installing any Messenger SaaS SQL.
-- Each row describes a necessary check, not authorization to send.
with private_tables(name) as (values
 ('cl360_saas_messenger_thread_access'),('cl360_saas_messenger_application_links'),
 ('cl360_saas_messenger_send_pages'),('cl360_saas_messenger_send_threads'),
 ('cl360_saas_messenger_send_claims'),('cl360_saas_messenger_send_journal'),
 ('cl360_saas_messenger_history_receipts')
), helper_functions(signature,service_allowed) as (values
 ('public.cl360_saas_messenger_send_target(uuid,uuid,uuid)',true),
 ('public.cl360_saas_messenger_reserve_send(uuid,uuid,uuid,uuid,jsonb)',false),
 ('public.cl360_saas_messenger_reserve_journal(uuid,uuid,uuid,uuid,jsonb,text)',true),
 ('public.cl360_saas_messenger_journal_outcome(uuid,uuid,uuid,uuid,jsonb,text,text,text)',true),
 ('public.cl360_saas_messenger_project_history(uuid,uuid,uuid,uuid,jsonb)',true),
 ('public.cl360_saas_messenger_page_credential(uuid,uuid,uuid,jsonb)',true)
), prerequisites(name) as (values ('cl360_saas_workspaces'),('cl360_saas_memberships'),
 ('cl360_saas_people'),('cl360_saas_applications'),('cl360_saas_application_events'),
 ('conversations'),('conversation_messages'),('contacts'),('contact_channels'),
 ('channel_connections'),('messenger_channel_configs')
), reports as (
 select 'prerequisite' category,w.name,
 case when to_regclass('public.'||w.name) is not null then 'PASS' else 'MISSING' end status
 from prerequisites w
 union all
 select 'private_table',w.name,
 case when c.oid is null then 'MISSING'
 when not c.relrowsecurity
 or has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
 or has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
 or has_table_privilege('service_role',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
 then 'BLOCKED_ACL' else 'PASS' end
 from private_tables w left join pg_class c on c.oid=to_regclass('public.'||w.name)
 union all
 select 'service_rpc',f.signature,
 case when p.oid is null then 'MISSING'
 when not p.prosecdef or has_function_privilege('anon',p.oid,'EXECUTE')
 or has_function_privilege('authenticated',p.oid,'EXECUTE')
 or has_function_privilege('service_role',p.oid,'EXECUTE') is distinct from f.service_allowed
 then 'BLOCKED_ACL' else 'PASS' end
 from helper_functions f left join pg_proc p on p.oid=to_regprocedure(f.signature)
 union all
 select 'canonical_index','workspace_id + external_message_id',
 case when exists (
 select 1 from pg_index i where i.indrelid=to_regclass('public.conversation_messages')
 and i.indisunique and i.indisvalid and i.indisready and i.indimmediate and i.indnkeyatts=2
 and pg_get_indexdef(i.indexrelid,1,true)='workspace_id'
 and pg_get_indexdef(i.indexrelid,2,true)='external_message_id'
 and (i.indpred is null or pg_get_expr(i.indpred,i.indrelid)='(external_message_id IS NOT NULL)')
 ) then 'PASS' else 'MISSING_OR_UNSUPPORTED' end
 union all
 select 'vault_schema','vault.decrypted_secrets',
 case when to_regclass('vault.decrypted_secrets') is not null then 'PASS' else 'MISSING' end
)
select category,name,status from reports order by category,name;
