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
DO $$ DECLARE w uuid:=current_setting('cl360.lab.w')::uuid; a uuid:=current_setting('cl360.lab.a')::uuid; i int; t uuid; r uuid; dest jsonb; echo jsonb; res jsonb; body text; mid text; psid text; ok boolean;
BEGIN
 FOR i IN 1..3 LOOP
  SELECT conversation_id INTO STRICT t FROM public.conversation_messages WHERE workspace_id=w AND external_message_id='900000010:QA-IN-'||i;
  r:=gen_random_uuid(); body:='Respuesta QA '||i; mid:='QA-ECHO-'||i; psid:=(900000020+i)::text;
  dest:=public.cl360_saas_messenger_send_target(w,a,t);
  IF dest IS NULL THEN RAISE EXCEPTION 'Destino ausente %',i; END IF;
  IF public.cl360_saas_messenger_reserve_journal(w,a,t,r,dest,body) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Reserva %',i; END IF;
  echo:=jsonb_build_object('object','page','entry',jsonb_build_array(jsonb_build_object('id','900000010','messaging',jsonb_build_array(jsonb_build_object('sender',jsonb_build_object('id','900000010'),'recipient',jsonb_build_object('id',psid),'timestamp',floor(extract(epoch from clock_timestamp())*1000)::bigint,'message',jsonb_build_object('mid',mid,'is_echo',true,'text',case when i=3 then 'Texto no autorizado' else body end))))));
  IF i<>2 THEN
   res:=public.process_meta_messenger_payload(echo);
   IF res->>'processed' IS DISTINCT FROM '1' THEN RAISE EXCEPTION 'Eco %: %',i,res; END IF;
  END IF;
  IF public.cl360_saas_messenger_journal_outcome(w,a,t,r,dest,'accepted_history_pending',psid,mid) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Recibo %',i; END IF;
  ok:=public.cl360_saas_messenger_project_history(w,a,t,r,dest);
  IF i=3 THEN
   IF ok IS DISTINCT FROM false THEN RAISE EXCEPTION 'Se acepto eco incorrecto'; END IF;
   RAISE NOTICE 'CASO 3: ECO INCORRECTO BLOQUEADO';
  ELSE
   IF ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'Proyeccion %',i; END IF;
   IF i=2 THEN
    res:=public.process_meta_messenger_payload(echo);
    IF res->>'processed' IS DISTINCT FROM '1' THEN RAISE EXCEPTION 'Eco posterior: %',res; END IF;
   END IF;
   IF public.cl360_saas_messenger_project_history(w,a,t,r,dest) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Repeticion %',i; END IF;
   RAISE NOTICE 'CASO %: ECO E HISTORIAL UNIFICADOS',i;
  END IF;
 END LOOP;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.conversation_messages WHERE external_message_id IN ('900000010:QA-ECHO-1','900000010:QA-ECHO-2'))<>2 THEN RAISE EXCEPTION 'Duplicados'; END IF;
 IF (SELECT count(*) FROM public.cl360_saas_messenger_history_receipts)<>2 THEN RAISE EXCEPTION 'Recibos inesperados'; END IF;
 RAISE NOTICE 'CL360 ECO 3/3 APROBADO SIN DUPLICADOS';
END $$;
ROLLBACK;
