BEGIN;
DO $$
DECLARE a uuid:=gen_random_uuid(); o uuid:=gen_random_uuid(); w uuid:=gen_random_uuid(); cfg uuid:=gen_random_uuid();
BEGIN
 INSERT INTO auth.users(id,email,aud,role) VALUES(a,'qa-echo@example.invalid','authenticated','authenticated');
 INSERT INTO public.profiles(id) VALUES(a) ON CONFLICT DO NOTHING;
 INSERT INTO public.organizations(id,name,slug,status) VALUES(o,'QA Eco','cl360-qa-echo','active');
 INSERT INTO public.workspaces(id,organization_id,name,slug,workspace_type,status) VALUES(w,o,'QA Eco','cl360-qa-echo','client','active');
 INSERT INTO public.workspace_members(workspace_id,user_id,role,status) VALUES(w,a,'chat_agent','active');
 INSERT INTO public.cl360_saas_workspaces(workspace_id,status) VALUES(w,'active');
 INSERT INTO public.cl360_saas_memberships(workspace_id,user_id,role,status) VALUES(w,a,'recruiter','active');
 INSERT INTO public.messenger_channel_configs(id,workspace_id,page_id,page_name,status) VALUES(cfg,w,'900000010','QA Eco','connected');
 INSERT INTO public.channel_connections(workspace_id,provider,channel,external_resource_id,status,ownership_mode,capabilities,legacy_config_table,legacy_config_id) VALUES(w,'meta_direct','messenger','900000010','connected','client_owned','{"send_messages":true}','messenger_channel_configs',cfg::text);
 INSERT INTO public.cl360_saas_messenger_send_pages(workspace_id,page_id,enabled,expires_at) VALUES(w,'900000010',true,now()+interval '1 hour');
 PERFORM set_config('cl360.lab.w',w::text,true); PERFORM set_config('cl360.lab.a',a::text,true);
END $$;
SET LOCAL ROLE service_role;
DO $$ DECLARE events jsonb; result jsonb;
BEGIN
 SELECT jsonb_agg(jsonb_build_object('sender',jsonb_build_object('id',(900000020+i)::text),'recipient',jsonb_build_object('id','900000010'),'timestamp',floor(extract(epoch from clock_timestamp())*1000)::bigint,'message',jsonb_build_object('mid','QA-IN-'||i,'text','Entrada QA '||i))) INTO events FROM generate_series(1,3) i;
 result:=public.process_meta_messenger_payload(jsonb_build_object('object','page','entry',jsonb_build_array(jsonb_build_object('id','900000010','messaging',events))));
 IF result->>'processed' IS DISTINCT FROM '3' OR result->>'failed' IS DISTINCT FROM '0' THEN RAISE EXCEPTION 'Webhook entrante: %',result; END IF;
 RAISE NOTICE '3 ENTRADAS GUARDADAS POR WEBHOOK REAL';
END $$;
RESET ROLE;
DO $$ DECLARE w uuid:=current_setting('cl360.lab.w')::uuid; a uuid:=current_setting('cl360.lab.a')::uuid; i int; t uuid; c uuid;
BEGIN
 FOR i IN 1..3 LOOP
  SELECT conversation_id,contact_id INTO STRICT t,c FROM public.conversation_messages WHERE workspace_id=w AND external_message_id='900000010:QA-IN-'||i;
  UPDATE public.conversations SET assigned_user_id=a,status='open' WHERE id=t AND workspace_id=w;
  INSERT INTO public.cl360_saas_messenger_thread_access(workspace_id,conversation_id,enabled) VALUES(w,t,true);
  INSERT INTO public.cl360_saas_messenger_send_threads(workspace_id,conversation_id,page_id,contact_id,enabled,expires_at) VALUES(w,t,'900000010',c,true,now()+interval '1 hour');
 END LOOP;
END $$;
SET LOCAL ROLE service_role;
DO $$ DECLARE w uuid:=current_setting('cl360.lab.w')::uuid; a uuid:=current_setting('cl360.lab.a')::uuid; i int; t uuid; r uuid; dest jsonb;
BEGIN
 FOR i IN 1..2 LOOP
  SELECT conversation_id INTO STRICT t FROM public.conversation_messages WHERE workspace_id=w AND external_message_id='900000010:QA-IN-'||i;
  r:=gen_random_uuid(); dest:=public.cl360_saas_messenger_send_target(w,a,t);
  IF public.cl360_saas_messenger_reserve_journal(w,a,t,r,dest,'Respuesta carrera '||i) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Reserva %',i; END IF;
  IF public.cl360_saas_messenger_journal_outcome(w,a,t,r,dest,'accepted_history_pending',(900000020+i)::text,'QA-RACE-'||i) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Recibo %',i; END IF;
 END LOOP;
END $$;
RESET ROLE;
COMMIT;
