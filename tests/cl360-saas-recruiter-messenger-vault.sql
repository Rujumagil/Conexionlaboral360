-- Disposable QA schema only. Never query real Vault or use live credentials.
alter table public.messenger_channel_configs add column id uuid,add column access_token_secret_id uuid;
alter table public.channel_connections add column legacy_config_table text,add column legacy_config_id text,
 add column ownership_mode text,add column capabilities jsonb;
create schema vault;
create table vault.decrypted_secrets(id uuid primary key,name text,decrypted_secret text);
revoke all on schema vault from public,anon,authenticated,service_role;
revoke all on vault.decrypted_secrets from public,anon,authenticated,service_role;
\ir ../docs/cl360-saas-messenger-vault-resolver.sql
\ir ../docs/cl360-saas-messenger-vault-resolver.sql
update public.messenger_channel_configs set id='71000000-0000-0000-0000-000000000001',access_token_secret_id='72000000-0000-0000-0000-000000000001';
update public.channel_connections set legacy_config_table='messenger_channel_configs',legacy_config_id='71000000-0000-0000-0000-000000000001',
 ownership_mode='client_owned',capabilities='{"send_messages":true}';
insert into vault.decrypted_secrets values('72000000-0000-0000-0000-000000000001','messenger_page_'||current_setting('test.send_ws'),'synthetic-not-a-real-token');
set role authenticated;
select public.test_expect(not has_function_privilege(current_user,'public.cl360_saas_messenger_page_credential(uuid,uuid,uuid,jsonb)','EXECUTE'),'browser cannot request page token');
reset role;
set role anon;
select public.test_expect(not has_function_privilege(current_user,'public.cl360_saas_messenger_page_credential(uuid,uuid,uuid,jsonb)','EXECUTE'),'anonymous cannot request page token');
reset role;
set role service_role;
select public.test_expect(not has_schema_privilege(current_user,'vault','USAGE'),'server cannot directly enumerate fixture Vault');
do $$
declare w uuid:=current_setting('test.send_ws')::uuid; a uuid:=current_setting('test.send_actor')::uuid;
 c uuid:='31000000-0000-0000-0000-000000000001'; t jsonb:=current_setting('test.journal_target1')::jsonb; result jsonb;
begin
 result:=public.cl360_saas_messenger_page_credential(w,a,c,t);
 perform public.test_expect(result=jsonb_build_object('workspaceId',w,'pageId','100001','accessToken','synthetic-not-a-real-token'),'exact scoped credential returned to trusted adapter');
 perform public.test_expect(public.cl360_saas_messenger_page_credential(w,a,c,t||'{"page_id":"999"}') is null,'tampered page denied');
 perform public.test_expect(public.cl360_saas_messenger_page_credential(w,a,c,t||'{"recipient":"999"}') is null,'tampered recipient denied');
 perform public.test_expect(public.cl360_saas_messenger_page_credential('00000000-0000-0000-0000-00000000000b',a,c,t) is null,'foreign workspace denied');
 perform public.test_expect(public.cl360_saas_messenger_page_credential(w,'10000000-0000-0000-0000-000000000005',c,t) is null,'foreign actor denied');
 perform public.test_expect(public.cl360_saas_messenger_page_credential(w,a,'31000000-0000-0000-0000-000000000002',t) is null,'foreign thread snapshot denied');
end $$;
reset role;
-- Changes in provider configuration and Vault linkage must fail closed.
update public.channel_connections set capabilities='{"send_messages":false}';
set role service_role;
select public.test_expect(public.cl360_saas_messenger_page_credential(current_setting('test.send_ws')::uuid,current_setting('test.send_actor')::uuid,'31000000-0000-0000-0000-000000000001',current_setting('test.journal_target1')::jsonb) is null,'send capability disabled');
reset role;
update public.channel_connections set capabilities='{"send_messages":true}',legacy_config_id='wrong';
set role service_role;
select public.test_expect(public.cl360_saas_messenger_page_credential(current_setting('test.send_ws')::uuid,current_setting('test.send_actor')::uuid,'31000000-0000-0000-0000-000000000001',current_setting('test.journal_target1')::jsonb) is null,'registry link mismatch denied');
reset role;
update public.channel_connections set legacy_config_id='71000000-0000-0000-0000-000000000001',ownership_mode='platform_owned';
set role service_role;
select public.test_expect(public.cl360_saas_messenger_page_credential(current_setting('test.send_ws')::uuid,current_setting('test.send_actor')::uuid,'31000000-0000-0000-0000-000000000001',current_setting('test.journal_target1')::jsonb) is null,'non client-owned credential denied');
reset role;
update public.channel_connections set ownership_mode='client_owned';
insert into public.messenger_channel_configs(workspace_id,page_id,status,id,access_token_secret_id)
values('00000000-0000-0000-0000-00000000000b','100099','connected','71000000-0000-0000-0000-000000000002','72000000-0000-0000-0000-000000000001');
set role service_role;
select public.test_expect(public.cl360_saas_messenger_page_credential(current_setting('test.send_ws')::uuid,current_setting('test.send_actor')::uuid,'31000000-0000-0000-0000-000000000001',current_setting('test.journal_target1')::jsonb) is null,'shared secret denied');
reset role;
update public.messenger_channel_configs set page_id='100001',access_token_secret_id='72000000-0000-0000-0000-000000000002' where id='71000000-0000-0000-0000-000000000002';
set role service_role;
select public.test_expect(public.cl360_saas_messenger_page_credential(current_setting('test.send_ws')::uuid,current_setting('test.send_actor')::uuid,'31000000-0000-0000-0000-000000000001',current_setting('test.journal_target1')::jsonb) is null,'duplicate page anywhere denied');
reset role;
delete from public.messenger_channel_configs where id='71000000-0000-0000-0000-000000000002';
update vault.decrypted_secrets set name='messenger_page_00000000-0000-0000-0000-00000000000b';
set role service_role;
select public.test_expect(public.cl360_saas_messenger_page_credential(current_setting('test.send_ws')::uuid,current_setting('test.send_actor')::uuid,'31000000-0000-0000-0000-000000000001',current_setting('test.journal_target1')::jsonb) is null,'secret name must match workspace');
reset role;
update vault.decrypted_secrets set name='messenger_page_'||current_setting('test.send_ws'),decrypted_secret='bad token';
set role service_role;
select public.test_expect(public.cl360_saas_messenger_page_credential(current_setting('test.send_ws')::uuid,current_setting('test.send_actor')::uuid,'31000000-0000-0000-0000-000000000001',current_setting('test.journal_target1')::jsonb) is null,'malformed secret denied');
reset role;
update vault.decrypted_secrets set decrypted_secret='synthetic-not-a-real-token';
update public.cl360_saas_messenger_send_pages set enabled=false;
set role service_role;
select public.test_expect(public.cl360_saas_messenger_page_credential(current_setting('test.send_ws')::uuid,current_setting('test.send_actor')::uuid,'31000000-0000-0000-0000-000000000001',current_setting('test.journal_target1')::jsonb) is null,'disabled page denied');
reset role;
update public.cl360_saas_messenger_send_pages set enabled=true;
update public.conversations set assigned_user_id=null where id='31000000-0000-0000-0000-000000000001';
set role service_role;
select public.test_expect(public.cl360_saas_messenger_page_credential(current_setting('test.send_ws')::uuid,current_setting('test.send_actor')::uuid,'31000000-0000-0000-0000-000000000001',current_setting('test.journal_target1')::jsonb) is null,'revoked assignment denied');
reset role;
select public.test_expect((select count(*)=1 from vault.decrypted_secrets),'no new secret written');
select public.test_expect((select count(*)=5 from public.cl360_saas_messenger_send_claims),'credential lookups never create or release claim');
select 'PASS: Phase 1C.4c workspace-qualified Vault resolver';

\ir cl360-saas-recruiter-multiple-replies.sql
