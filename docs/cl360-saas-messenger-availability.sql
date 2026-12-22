-- Candidate: server-only availability, never dispatches or provisions a scope.
BEGIN;
CREATE OR REPLACE FUNCTION public.cl360_saas_messenger_send_availability(p_workspace uuid,p_actor uuid,p_conversation uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE t jsonb;
BEGIN
 t:=public.cl360_saas_messenger_send_target(p_workspace,p_actor,p_conversation);
 IF t IS NULL THEN RETURN jsonb_build_object('canSend',false,'reason','NOT_AUTHORIZED'); END IF;
 IF EXISTS(SELECT 1 FROM public.cl360_saas_messenger_send_claims WHERE workspace_id=p_workspace AND conversation_id=p_conversation) THEN
  RETURN jsonb_build_object('canSend',false,'reason','ALREADY_RESERVED');
 END IF;
 RETURN jsonb_build_object('canSend',true,'reason','AVAILABLE','windowClosesAt',(t->>'inbound_at')::timestamptz+interval '24 hours');
END $$;
REVOKE ALL ON FUNCTION public.cl360_saas_messenger_send_availability(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cl360_saas_messenger_send_availability(uuid,uuid,uuid) TO service_role;
COMMIT;
