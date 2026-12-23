BEGIN;
SELECT set_config('cl360.race.number',:'race',true) AS n,set_config('cl360.race.mode',:'mode',true) AS action \gset
DO $$ DECLARE x jsonb; BEGIN
 SELECT jsonb_build_object('w',j.workspace_id,'a',c.actor_id,'t',c.conversation_id,'r',j.request_id,'target',j.target,'mid',j.provider_message_id,'body',j.body,'page',j.page_id,'recipient',j.recipient) INTO STRICT x
 FROM public.cl360_saas_messenger_send_journal j JOIN public.cl360_saas_messenger_send_claims c USING(workspace_id,request_id)
 WHERE j.provider_message_id='QA-RACE-'||current_setting('cl360.race.number');
 PERFORM set_config('cl360.race.context',x::text,true);
END $$;
SET LOCAL ROLE service_role;
DO $$ DECLARE x jsonb:=current_setting('cl360.race.context')::jsonb; ev jsonb; result jsonb; BEGIN
 IF current_setting('cl360.race.mode')='echo' THEN
  ev:=jsonb_build_object('object','page','entry',jsonb_build_array(jsonb_build_object('id',x->>'page','messaging',jsonb_build_array(jsonb_build_object('sender',jsonb_build_object('id',x->>'page'),'recipient',jsonb_build_object('id',x->>'recipient'),'timestamp',floor(extract(epoch from clock_timestamp())*1000)::bigint,'message',jsonb_build_object('mid',x->>'mid','is_echo',true,'text',x->>'body'))))));
  result:=public.process_meta_messenger_payload(ev);
  IF result->>'processed' IS DISTINCT FROM '1' OR result->>'failed' IS DISTINCT FROM '0' THEN RAISE EXCEPTION 'Webhook: %',result; END IF;
 ELSE
  IF public.cl360_saas_messenger_project_history((x->>'w')::uuid,(x->>'a')::uuid,(x->>'t')::uuid,(x->>'r')::uuid,x->'target') IS DISTINCT FROM true THEN RAISE EXCEPTION 'Historia no reconciliada'; END IF;
 END IF;
END $$;
RESET ROLE;
SELECT pg_sleep(:hold);
COMMIT;
