-- 1C.3b uses disposable journal fixture, not production.
alter table public.conversation_messages add column sender_user_id uuid,add column metadata jsonb;
\ir ../docs/cl360-saas-messenger-history.sql
\ir ../docs/cl360-saas-messenger-history.sql
set role authenticated;
select public.test_expect(not has_function_privilege(current_user,'public.cl360_saas_messenger_project_history(uuid,uuid,uuid,uuid,jsonb)','EXECUTE'),'browser cannot project history');
select public.test_expect(not has_table_privilege(current_user,'public.cl360_saas_messenger_history_receipts','SELECT,INSERT,UPDATE,DELETE'),'private mapping hidden');
reset role;
set role anon;
select public.test_expect(not has_function_privilege(current_user,'public.cl360_saas_messenger_project_history(uuid,uuid,uuid,uuid,jsonb)','EXECUTE'),'anon cannot project');
reset role;
set role service_role;
select public.test_expect(not has_table_privilege(current_user,'public.cl360_saas_messenger_history_receipts','SELECT,INSERT,UPDATE,DELETE'),'server must use checked RPC');
-- Missing canonical unique arbiter is a production-readiness blocker, not a
-- reason to insert without deduplication.
select public.test_expect(not public.cl360_saas_messenger_project_history(current_setting('test.send_ws')::uuid,current_setting('test.send_actor')::uuid,
 '31000000-0000-0000-0000-000000000001','61000000-0000-0000-0000-000000000001',current_setting('test.journal_target1')::jsonb),'missing canonical unique index fails closed');
reset role;
select public.test_expect((select count(*)=6 from public.conversation_messages),'failed insert left no history');
create unique index test_canonical_external_unique on public.conversation_messages(workspace_id,external_message_id) where external_message_id is not null;
-- Simulate more recent inbound preview and verify it is preserved.
update public.conversations set last_message_at=clock_timestamp()+interval '1 hour',last_message_preview='newer inbound'
where id='31000000-0000-0000-0000-000000000001';
set role service_role;
do $$
declare w uuid:=current_setting('test.send_ws')::uuid; a uuid:=current_setting('test.send_actor')::uuid;
 c uuid:='31000000-0000-0000-0000-000000000001'; q uuid:='61000000-0000-0000-0000-000000000001';
 t jsonb:=current_setting('test.journal_target1')::jsonb;
begin
 perform public.test_expect(not public.cl360_saas_messenger_project_history('00000000-0000-0000-0000-00000000000b',a,c,q,t),'cross workspace denied');
 perform public.test_expect(not public.cl360_saas_messenger_project_history(w,'10000000-0000-0000-0000-000000000005',c,q,t),'wrong actor denied');
 perform public.test_expect(not public.cl360_saas_messenger_project_history(w,a,c,q,t||'{"recipient":"999"}'),'tampered target denied');
 perform public.test_expect(public.cl360_saas_messenger_project_history(w,a,c,q,t),'accepted receipt projected despite prior reassignment');
 perform public.test_expect(public.cl360_saas_messenger_project_history(w,a,c,q,t),'repeat projection is idempotent');
 perform public.test_expect(not public.cl360_saas_messenger_project_history(w,a,'31000000-0000-0000-0000-000000000002','61000000-0000-0000-0000-000000000002',current_setting('test.journal_target2')::jsonb),'uncertain cannot project');
 perform public.test_expect(not public.cl360_saas_messenger_project_history(w,a,'31000000-0000-0000-0000-000000000003','61000000-0000-0000-0000-000000000003',current_setting('test.journal_target3')::jsonb),'not dispatched cannot project');
 perform public.test_expect(not public.cl360_saas_messenger_project_history(w,a,'31000000-0000-0000-0000-000000000004','61000000-0000-0000-0000-000000000004',current_setting('test.journal_target4')::jsonb),'reserved cannot project');
 perform public.test_expect(public.cl360_saas_messenger_journal_outcome(w,a,'31000000-0000-0000-0000-000000000004','61000000-0000-0000-0000-000000000004',current_setting('test.journal_target4')::jsonb,'accepted_history_pending','900001','mid.conflict'),'second accepted receipt stored');
end $$;
reset role;
select public.test_expect((select count(*)=1 from public.cl360_saas_messenger_history_receipts),'one durable mapping');
select public.test_expect((select count(*)=1 from public.conversation_messages where external_message_id='100001:mid.test' and direction='outgoing' and body='demo 1' and sender_user_id=current_setting('test.send_actor')::uuid and status='sent' and metadata->>'source'='cl360_saas_staff'),'canonical history preserves accepted body and historical actor');
select public.test_expect((select last_message_preview='newer inbound' from public.conversations where id='31000000-0000-0000-0000-000000000001'),'newer preview preserved');
-- Wrong contact identity / page cannot redirect a previously accepted receipt.
update public.conversations set metadata='{"page_id":"100001","psid":"999"}' where id='31000000-0000-0000-0000-000000000004';
set role service_role;
select public.test_expect(not public.cl360_saas_messenger_project_history(current_setting('test.send_ws')::uuid,current_setting('test.send_actor')::uuid,
 '31000000-0000-0000-0000-000000000004','61000000-0000-0000-0000-000000000004',current_setting('test.journal_target4')::jsonb),'changed recipient blocks projection');
reset role;
update public.conversations set metadata='{"page_id":"100001","psid":"900001"}' where id='31000000-0000-0000-0000-000000000004';
insert into public.conversation_messages(id,workspace_id,conversation_id,direction,body,message_type,status,created_at,external_message_id)
values('52000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000b','30000000-0000-0000-0000-000000000002','incoming','foreign sentinel','text','received',now(),'100001:mid.conflict');
set role service_role;
select public.test_expect(not public.cl360_saas_messenger_project_history(current_setting('test.send_ws')::uuid,current_setting('test.send_actor')::uuid,
 '31000000-0000-0000-0000-000000000004','61000000-0000-0000-0000-000000000004',current_setting('test.journal_target4')::jsonb),'foreign canonical receipt conflicts');
reset role;
select public.test_expect((select count(*)=1 from public.conversation_messages where external_message_id='100001:mid.conflict' and body='foreign sentinel'),'foreign row unchanged');
-- Existing read model still enforces current assignment.
update public.conversations set assigned_user_id=current_setting('test.send_actor')::uuid where id='31000000-0000-0000-0000-000000000001';
set role authenticated;
select set_config('request.jwt.claim.sub',current_setting('test.send_actor'),false);
select public.test_expect(jsonb_array_length(public.cl360_saas_messenger_my_inbox(current_setting('test.send_ws')::uuid,'31000000-0000-0000-0000-000000000001'))=2,'own recruiter sees inbound and recorded outbound');
reset role;
-- Deletion must not cause projection to recreate a previously recorded message.
delete from public.conversation_messages where external_message_id='100001:mid.test';
set role service_role;
select public.test_expect(not public.cl360_saas_messenger_project_history(current_setting('test.send_ws')::uuid,current_setting('test.send_actor')::uuid,
 '31000000-0000-0000-0000-000000000001','61000000-0000-0000-0000-000000000001',current_setting('test.journal_target1')::jsonb),'deleted history not resurrected');
reset role;
select public.test_expect((select count(*)=5 from public.cl360_saas_messenger_send_claims),'claims remain blocked');
select public.test_expect((select count(*)=4 from public.cl360_saas_messenger_send_journal),'journal intact');
select 'PASS: Phase 1C.3b accepted receipt history projection';

-- Phase 1C.4c: scoped Vault resolver.
\ir cl360-saas-recruiter-messenger-vault.sql
