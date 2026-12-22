-- Continues the disposable PG17 inbox fixture; never execute on production.
\ir ../docs/cl360-saas-messenger-application-links.sql
\ir ../docs/cl360-saas-messenger-application-links.sql
update public.organizations set status='active' where id='00000000-0000-0000-0001-00000000000a';
update public.conversations set assigned_user_id='10000000-0000-0000-0000-000000000006' where id='30000000-0000-0000-0000-000000000001';
select set_config('test.link_a',(select id::text from public.cl360_saas_applications where request_id='20000000-0000-0000-0000-000000000002'),false);
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000006',false);
select set_config('test.link_other',public.cl360_saas_create_application('00000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-000000000007','Second existing A',null,'Guardia')->>'id',false);
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000005',false);
select set_config('test.link_b',public.cl360_saas_create_application('00000000-0000-0000-0000-00000000000b','20000000-0000-0000-0000-000000000008','Existing B',null,'Guardia')->>'id',false);
reset role;
select set_config('test.link_people_count',(select count(*)::text from public.cl360_saas_people),false);
select set_config('test.link_app_count',(select count(*)::text from public.cl360_saas_applications),false);
select set_config('test.link_event_count',(select count(*)::text from public.cl360_saas_application_events),false);
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000006',false);
select public.test_expect(not has_table_privilege(current_user,'public.cl360_saas_messenger_application_links','SELECT,INSERT,UPDATE,DELETE'),'client cannot bypass link RPC');
select public.test_expect(public.cl360_saas_messenger_application_link('00000000-0000-0000-0000-00000000000a','30000000-0000-0000-0000-000000000001')->>'application_id' is null,'initially unlinked');
do $$ declare w uuid:='00000000-0000-0000-0000-00000000000a'; c uuid:='30000000-0000-0000-0000-000000000001'; a uuid:=current_setting('test.link_a')::uuid;
begin
 begin perform public.cl360_saas_messenger_application_link_command(w,c,a,'link',false); raise exception 'confirmation not required';exception when invalid_parameter_value then null;end;
 begin perform public.cl360_saas_messenger_application_link_command(w,c,current_setting('test.link_b')::uuid,'link',true); raise exception 'cross company application allowed';exception when insufficient_privilege then null;end;
 begin perform public.cl360_saas_messenger_application_link_command(w,'30000000-0000-0000-0000-000000000002',a,'link',true);raise exception 'cross company thread allowed';exception when insufficient_privilege then null;end;
 begin perform public.cl360_saas_messenger_application_link_command(w,'30000000-0000-0000-0000-000000000004',a,'link',true);raise exception 'unenrolled thread allowed';exception when insufficient_privilege then null;end;
end $$;
select public.test_expect((public.cl360_saas_messenger_application_link_command('00000000-0000-0000-0000-00000000000a','30000000-0000-0000-0000-000000000001',current_setting('test.link_a')::uuid,'link',true)->>'changed')::boolean,'explicit own link created');
select public.test_expect(not (public.cl360_saas_messenger_application_link_command('00000000-0000-0000-0000-00000000000a','30000000-0000-0000-0000-000000000001',current_setting('test.link_a')::uuid,'link',true)->>'changed')::boolean,'replay idempotent');
select public.test_expect(public.cl360_saas_messenger_application_link('00000000-0000-0000-0000-00000000000a','30000000-0000-0000-0000-000000000001')->>'application_id'=current_setting('test.link_a'),'read returns own linked application');
do $$ begin
 begin perform public.cl360_saas_messenger_application_link_command('00000000-0000-0000-0000-00000000000a','30000000-0000-0000-0000-000000000001',current_setting('test.link_other')::uuid,'link',true);raise exception 'overwrote existing link';exception when unique_violation then null;end;
end $$;
reset role;
update public.cl360_saas_applications set assigned_user_id='10000000-0000-0000-0000-000000000003' where id=current_setting('test.link_a')::uuid and workspace_id='00000000-0000-0000-0000-00000000000a';
set role authenticated;
select public.test_expect(public.cl360_saas_messenger_application_link('00000000-0000-0000-0000-00000000000a','30000000-0000-0000-0000-000000000001')->>'application_id' is null,'application reassignment hides link immediately');
do $$ begin
 begin perform public.cl360_saas_messenger_application_link_command('00000000-0000-0000-0000-00000000000a','30000000-0000-0000-0000-000000000001',current_setting('test.link_a')::uuid,'unlink',true);raise exception 'former application owner changed link';exception when insufficient_privilege then null;end;
end $$;
reset role;
update public.cl360_saas_applications set assigned_user_id='10000000-0000-0000-0000-000000000006' where id=current_setting('test.link_a')::uuid and workspace_id='00000000-0000-0000-0000-00000000000a';
update public.conversations set contact_id='40000000-0000-0000-0000-000000000002' where id='30000000-0000-0000-0000-000000000001';
set role authenticated;
select public.test_expect(public.cl360_saas_messenger_application_link('00000000-0000-0000-0000-00000000000a','30000000-0000-0000-0000-000000000001')->>'application_id' is null,'contact mutation hides link');
reset role;
update public.conversations set contact_id='40000000-0000-0000-0000-000000000001' where id='30000000-0000-0000-0000-000000000001';
set role authenticated;
select public.test_expect((public.cl360_saas_messenger_application_link_command('00000000-0000-0000-0000-00000000000a','30000000-0000-0000-0000-000000000001',current_setting('test.link_a')::uuid,'unlink',true)->>'changed')::boolean,'explicit unlink recorded');
select public.test_expect(not (public.cl360_saas_messenger_application_link_command('00000000-0000-0000-0000-00000000000a','30000000-0000-0000-0000-000000000001',current_setting('test.link_a')::uuid,'unlink',true)->>'changed')::boolean,'repeat unlink no-op');
select public.test_expect(public.cl360_saas_messenger_application_link('00000000-0000-0000-0000-00000000000a','30000000-0000-0000-0000-000000000001')->>'application_id' is null,'revoked link is not returned');
select public.test_expect((public.cl360_saas_messenger_application_link_command('00000000-0000-0000-0000-00000000000a','30000000-0000-0000-0000-000000000001',current_setting('test.link_other')::uuid,'link',true)->>'changed')::boolean,'new explicit link after revoke');
reset role;
select public.test_expect((select count(*)=2 and count(*) filter(where revoked_at is null)=1 and count(*) filter(where revoked_by='10000000-0000-0000-0000-000000000006')=1 from public.cl360_saas_messenger_application_links),'audit preserves revoked record and unique active link');
select public.test_expect((select count(*)::text from public.cl360_saas_people)=current_setting('test.link_people_count'),'no person duplication');
select public.test_expect((select count(*)::text from public.cl360_saas_applications)=current_setting('test.link_app_count'),'does not create applications');
select public.test_expect((select count(*)::text from public.cl360_saas_application_events)=current_setting('test.link_event_count'),'no stage transitions');
update public.cl360_saas_messenger_thread_access set enabled=false where workspace_id='00000000-0000-0000-0000-00000000000a' and conversation_id='30000000-0000-0000-0000-000000000001';
set role authenticated;
do $$ begin
 begin perform public.cl360_saas_messenger_application_link('00000000-0000-0000-0000-00000000000a','30000000-0000-0000-0000-000000000001');raise exception 'disabled thread readable';exception when insufficient_privilege then null;end;
end $$;
reset role;
set role anon;
select public.test_expect(not has_function_privilege(current_user,'public.cl360_saas_messenger_application_link_command(uuid,uuid,uuid,text,boolean)','EXECUTE'),'anonymous cannot link');
reset role;
select 'PASS: Phase 1B Messenger application link';

-- Phase 1C.2a: server-only outbound authorization and reservation.
\ir cl360-saas-recruiter-messenger-send.sql
