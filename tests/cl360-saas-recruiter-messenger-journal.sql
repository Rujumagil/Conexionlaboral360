-- Continue 1C.2a disposable fixture. No production access.
\ir ../docs/cl360-saas-messenger-receipt-journal.sql
\ir ../docs/cl360-saas-messenger-receipt-journal.sql
-- Four new independent conversations with authorized synthetic inbound evidence.
insert into public.conversations(id,workspace_id,channel,assigned_user_id,contact_id,status,metadata)
select ('31000000-0000-0000-0000-00000000000'||n)::uuid,current_setting('test.send_ws')::uuid,'messenger',
 current_setting('test.send_actor')::uuid,'40000000-0000-0000-0000-000000000001','open','{"page_id":"100001","psid":"900001"}'
from generate_series(1,4) n;
insert into public.conversation_messages(id,workspace_id,conversation_id,direction,body,message_type,status,created_at,contact_id,sent_at,external_message_id)
select ('51000000-0000-0000-0000-00000000000'||n)::uuid,current_setting('test.send_ws')::uuid,
 ('31000000-0000-0000-0000-00000000000'||n)::uuid,'incoming','Synthetic','text','received',clock_timestamp(),
 '40000000-0000-0000-0000-000000000001',clock_timestamp()-interval '1 minute','100001:synthetic-journal-'||n
from generate_series(1,4) n;
insert into public.cl360_saas_messenger_thread_access(workspace_id,conversation_id,enabled)
select current_setting('test.send_ws')::uuid,('31000000-0000-0000-0000-00000000000'||n)::uuid,true from generate_series(1,4)n;
insert into public.cl360_saas_messenger_send_threads(workspace_id,conversation_id,page_id,contact_id,enabled,expires_at)
select current_setting('test.send_ws')::uuid,('31000000-0000-0000-0000-00000000000'||n)::uuid,'100001',
 '40000000-0000-0000-0000-000000000001',true,clock_timestamp()+interval '1 hour' from generate_series(1,4)n;
set role authenticated;
select public.test_expect(not has_table_privilege(current_user,'public.cl360_saas_messenger_send_journal','SELECT,INSERT,UPDATE,DELETE'),'journal hidden from browser');
select public.test_expect(not has_function_privilege(current_user,'public.cl360_saas_messenger_reserve_journal(uuid,uuid,uuid,uuid,jsonb,text)','EXECUTE') and not has_function_privilege(current_user,'public.cl360_saas_messenger_journal_outcome(uuid,uuid,uuid,uuid,jsonb,text,text,text)','EXECUTE'),'browser cannot reserve or forge receipt');
reset role;
set role anon;
select public.test_expect(not has_function_privilege(current_user,'public.cl360_saas_messenger_journal_outcome(uuid,uuid,uuid,uuid,jsonb,text,text,text)','EXECUTE'),'anonymous denied');
reset role;
set role service_role;
select public.test_expect(not has_table_privilege(current_user,'public.cl360_saas_messenger_send_journal','SELECT,INSERT,UPDATE,DELETE'),'service must use checked RPCs');
select public.test_expect(not has_function_privilege(current_user,'public.cl360_saas_messenger_reserve_send(uuid,uuid,uuid,uuid,jsonb)','EXECUTE'),'old reservation RPC no longer accessible to service');
do $$
declare w uuid:=current_setting('test.send_ws')::uuid; a uuid:=current_setting('test.send_actor')::uuid;
 c uuid; q uuid; t jsonb; n int;
begin
 for n in 1..4 loop
  c:=('31000000-0000-0000-0000-00000000000'||n)::uuid;
  q:=('61000000-0000-0000-0000-00000000000'||n)::uuid;
  t:=public.cl360_saas_messenger_send_target(w,a,c);
  perform set_config('test.journal_target'||n,t::text,false);
  perform public.test_expect(not public.cl360_saas_messenger_reserve_journal(w,a,c,q,t,' '),'blank rejected');
  perform public.test_expect(not public.cl360_saas_messenger_reserve_journal(w,a,c,q,t||'{"recipient":"999"}','demo'),'tampered target rejected');
  perform public.test_expect(public.cl360_saas_messenger_reserve_journal(w,a,c,q,t,'demo '||n),'atomic journal reserved');
  perform public.test_expect(not public.cl360_saas_messenger_reserve_journal(w,a,c,q,t,'changed'),'no same request retry');
  perform public.test_expect(not public.cl360_saas_messenger_reserve_journal(w,a,c,'62000000-0000-0000-0000-000000000001',t,'second'),'one claim per thread');
 end loop;
end $$;
reset role;
-- Revocation after dispatch must not erase a known historical receipt.
update public.conversations set assigned_user_id=null where id='31000000-0000-0000-0000-000000000001';
set role service_role;
do $$
declare w uuid:=current_setting('test.send_ws')::uuid; a uuid:=current_setting('test.send_actor')::uuid;
 c uuid:='31000000-0000-0000-0000-000000000001'; q uuid:='61000000-0000-0000-0000-000000000001';
 t jsonb:=current_setting('test.journal_target1')::jsonb;
begin
 perform public.test_expect(not public.cl360_saas_messenger_journal_outcome(w,a,c,q,t,'accepted_history_pending','999','mid.test'),'wrong recipient denied');
 perform public.test_expect(not public.cl360_saas_messenger_journal_outcome(w,a,c,q,t,'accepted_history_pending','900001',' '),'malformed receipt denied');
 perform public.test_expect(not public.cl360_saas_messenger_journal_outcome(w,a,c,q,t,'accepted_history_pending','900001',repeat('x',513)),'oversized receipt denied');
 perform public.test_expect(not public.cl360_saas_messenger_journal_outcome(w,a,c,q,t,'accepted_history_pending','900001','mid test'),'embedded whitespace denied');
 perform public.test_expect(not public.cl360_saas_messenger_journal_outcome('00000000-0000-0000-0000-00000000000b',a,c,q,t,'accepted_history_pending','900001','mid.test'),'foreign tenant denied');
 perform public.test_expect(not public.cl360_saas_messenger_journal_outcome(w,'10000000-0000-0000-0000-000000000005',c,q,t,'accepted_history_pending','900001','mid.test'),'foreign actor denied');
 perform public.test_expect(not public.cl360_saas_messenger_journal_outcome(w,a,c,q,t||'{"page_id":"999"}','accepted_history_pending','900001','mid.test'),'snapshot must match');
 perform public.test_expect(public.cl360_saas_messenger_journal_outcome(w,a,c,q,t,'accepted_history_pending','900001','mid.test'),'accepted receipt persists after reassignment');
 perform public.test_expect(public.cl360_saas_messenger_journal_outcome(w,a,c,q,t,'accepted_history_pending','900001','mid.test'),'identical receipt idempotent');
 perform public.test_expect(not public.cl360_saas_messenger_journal_outcome(w,a,c,q,t,'accepted_history_pending','900001','mid.changed'),'cannot replace receipt');
 perform public.test_expect(not public.cl360_saas_messenger_journal_outcome(w,a,c,q,t,'unconfirmed'),'cannot downgrade accepted');
 c:='31000000-0000-0000-0000-000000000002'; q:='61000000-0000-0000-0000-000000000002'; t:=current_setting('test.journal_target2')::jsonb;
 perform public.test_expect(not public.cl360_saas_messenger_journal_outcome(w,a,c,q,t,'accepted_history_pending','900001','mid.test'),'receipt cannot be bound to another claim');
 perform public.test_expect(public.cl360_saas_messenger_journal_outcome(w,a,c,q,t,'unconfirmed'),'uncertainty persisted');
 perform public.test_expect(not public.cl360_saas_messenger_journal_outcome(w,a,c,q,t,'accepted_history_pending','900001','mid.guess'),'uncertainty cannot be promoted without reconciliation');
 c:='31000000-0000-0000-0000-000000000003'; q:='61000000-0000-0000-0000-000000000003'; t:=current_setting('test.journal_target3')::jsonb;
 perform public.test_expect(public.cl360_saas_messenger_journal_outcome(w,a,c,q,t,'not_dispatched'),'blocked post-claim recorded');
 perform public.test_expect(not public.cl360_saas_messenger_journal_outcome(w,a,c,q,t,'accepted_history_pending','900001','mid.guess'),'not dispatched cannot become accepted');
 perform public.test_expect(not public.cl360_saas_messenger_reserve_journal(w,a,c,'62000000-0000-0000-0000-000000000003',t,'retry'),'even not dispatched remains locked');
end $$;
reset role;
select public.test_expect((select count(*)=4 from public.cl360_saas_messenger_send_journal),'four journal rows');
select public.test_expect((select count(*)=1 from public.cl360_saas_messenger_send_journal where state='accepted_history_pending' and body='demo 1' and provider_message_id='mid.test' and accepted_at is not null),'accepted receipt and original body durable');
select public.test_expect((select count(*)=1 from public.cl360_saas_messenger_send_journal where state='reserved' and provider_message_id is null),'crash before outcome stays reserved');
select public.test_expect((select count(*)=5 from public.cl360_saas_messenger_send_claims),'no claim released, legacy claim unchanged');
select public.test_expect((select count(*)=6 from public.conversation_messages),'no outbound history fabricated');
select 'PASS: Phase 1C.3a durable private receipt journal';

-- Phase 1C.3b: canonical history projection.
\ir cl360-saas-recruiter-messenger-history.sql
