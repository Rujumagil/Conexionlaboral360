-- Run after tests/cl360-saas-recruiter-applications.sql in disposable PG17.
-- A recruiter user6 and B recruiter user5 remain active in the parent fixture.
create table public.contacts(id uuid primary key,workspace_id uuid not null,display_name text);
create table public.conversations(id uuid primary key,workspace_id uuid not null,channel text not null,assigned_user_id uuid,contact_id uuid,status text,last_message_at timestamptz,last_message_preview text);
create table public.conversation_messages(id uuid primary key,workspace_id uuid not null,conversation_id uuid not null,direction text,body text,message_type text,status text,created_at timestamptz);
\ir ../docs/cl360-saas-messenger-isolation.sql
\ir ../docs/cl360-saas-messenger-isolation.sql
insert into public.contacts values
 ('40000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a','Demo A'),
 ('40000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-00000000000b','Demo B');
insert into public.conversations values
 ('30000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a','messenger','10000000-0000-0000-0000-000000000006','40000000-0000-0000-0000-000000000001','open',now(),'A own'),
 ('30000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-00000000000b','messenger','10000000-0000-0000-0000-000000000005','40000000-0000-0000-0000-000000000002','open',now(),'B own'),
 ('30000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-00000000000a','messenger','10000000-0000-0000-0000-000000000003',null,'open',now(),'Another owner'),
 ('30000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-00000000000a','messenger','10000000-0000-0000-0000-000000000006',null,'open',now(),'Not enrolled'),
 ('30000000-0000-0000-0000-000000000005','00000000-0000-0000-0000-00000000000a','whatsapp','10000000-0000-0000-0000-000000000006',null,'open',now(),'Wrong channel'),
 ('30000000-0000-0000-0000-000000000006','00000000-0000-0000-0000-00000000000a','messenger',null,null,'open',now(),'Unassigned'),
 ('30000000-0000-0000-0000-000000000007','00000000-0000-0000-0000-00000000000a','messenger','10000000-0000-0000-0000-000000000006',null,'open',now(),'Disabled');
insert into public.conversation_messages values
 ('50000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a','30000000-0000-0000-0000-000000000001','incoming','Synthetic own','text','received',now()),
 ('50000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-00000000000b','30000000-0000-0000-0000-000000000001','incoming','Cross-workspace sentinel','text','received',now());
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000006',false);
select public.test_expect(public.cl360_saas_messenger_my_inbox('00000000-0000-0000-0000-00000000000a')='[]'::jsonb,'default deny without enrollment');
select public.test_expect(not has_table_privilege(current_user,'public.cl360_saas_messenger_thread_access','SELECT,INSERT,UPDATE,DELETE'),'enrollment inaccessible to client');
reset role;
insert into public.cl360_saas_messenger_thread_access(workspace_id,conversation_id,enabled) values
 ('00000000-0000-0000-0000-00000000000a','30000000-0000-0000-0000-000000000001',true),
 ('00000000-0000-0000-0000-00000000000b','30000000-0000-0000-0000-000000000002',true),
 ('00000000-0000-0000-0000-00000000000a','30000000-0000-0000-0000-000000000002',true),
 ('00000000-0000-0000-0000-00000000000a','30000000-0000-0000-0000-000000000003',true),
 ('00000000-0000-0000-0000-00000000000a','30000000-0000-0000-0000-000000000005',true),
 ('00000000-0000-0000-0000-00000000000a','30000000-0000-0000-0000-000000000006',true),
 ('00000000-0000-0000-0000-00000000000a','30000000-0000-0000-0000-000000000007',false);
set role authenticated;
select public.test_expect(jsonb_array_length(public.cl360_saas_messenger_my_inbox('00000000-0000-0000-0000-00000000000a'))=1,'A sees only own enrolled Messenger thread');
select public.test_expect(public.cl360_saas_messenger_my_inbox('00000000-0000-0000-0000-00000000000a')->0->>'display_name'='Demo A','scoped contact');
select public.test_expect(jsonb_array_length(public.cl360_saas_messenger_my_inbox('00000000-0000-0000-0000-00000000000a','30000000-0000-0000-0000-000000000001'))=1,'history excludes mismatched workspace message');
do $$ declare i int; thread uuid; begin
 for i in 2..7 loop
  thread:=('30000000-0000-0000-0000-'||lpad(i::text,12,'0'))::uuid;
  begin perform public.cl360_saas_messenger_my_inbox('00000000-0000-0000-0000-00000000000a',thread); raise exception 'Unexpected history access %',i; exception when insufficient_privilege then null; end;
 end loop;
 begin perform public.cl360_saas_messenger_my_inbox('00000000-0000-0000-0000-00000000000b'); raise exception 'cross company allowed'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000005',false);
select public.test_expect(public.cl360_saas_messenger_my_inbox('00000000-0000-0000-0000-00000000000b')->0->>'display_name'='Demo B','B sees own thread only');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
do $$ begin
 begin perform public.cl360_saas_messenger_my_inbox('00000000-0000-0000-0000-00000000000a'); raise exception 'admin bypassed recruiter scope'; exception when insufficient_privilege then null; end;
end $$;
reset role;
update public.conversations set assigned_user_id=null where id='30000000-0000-0000-0000-000000000001';
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000006',false);
select public.test_expect(public.cl360_saas_messenger_my_inbox('00000000-0000-0000-0000-00000000000a')='[]'::jsonb,'assignment removal immediately hides thread');
reset role;
update public.organizations set status='suspended' where id='00000000-0000-0000-0001-00000000000a';
set role authenticated;
do $$ begin
 begin perform public.cl360_saas_messenger_my_inbox('00000000-0000-0000-0000-00000000000a'); raise exception 'suspended company allowed'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set role anon;
select public.test_expect(not has_function_privilege(current_user,'public.cl360_saas_messenger_my_inbox(uuid,uuid)','EXECUTE'),'anonymous denied');
reset role;
select 'PASS: Phase 1A Messenger isolation';

-- Phase 1B: explicit and auditable link to an existing application.
\ir cl360-saas-recruiter-messenger-links.sql
