-- LOCAL candidate: durable multi-tenant draft reservation, NEVER dispatches provider messages.
BEGIN;
CREATE TABLE cl360_saas_private.thay_tenant_draft_jobs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),workspace_id uuid NOT NULL,connection_id uuid NOT NULL,conversation_id uuid NOT NULL,incoming_id uuid NOT NULL,
 provider_event_id text NOT NULL, settings_revision integer NOT NULL, state text NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','review','cancelled','completed')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE(connection_id,provider_event_id),UNIQUE(workspace_id,conversation_id,incoming_id)
);
ALTER TABLE cl360_saas_private.thay_tenant_draft_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON cl360_saas_private.thay_tenant_draft_jobs FROM PUBLIC,anon,authenticated,service_role;
CREATE UNIQUE INDEX thay_tenant_one_draft_per_thread ON cl360_saas_private.thay_tenant_draft_jobs(workspace_id,conversation_id) WHERE state IN ('draft','review');
-- No text, PSID, token or contact details returned by this reservation RPC.
CREATE FUNCTION public.cl360_thay_tenant_reserve_draft(p_workspace uuid,p_connection uuid,p_conversation uuid,p_event text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE cfg cl360_saas_private.thay_tenant_settings%rowtype; r cl360_saas_private.thay_tenant_runtime%rowtype; c public.conversations%rowtype; m public.conversation_messages%rowtype; page text; j uuid;
BEGIN
 if p_workspace IS NULL OR p_connection IS NULL OR p_conversation IS NULL OR p_event IS NULL OR length(p_event)>350 THEN RETURN NULL;END IF;
 -- Lock the exact workspace configuration before inspecting caps and revision.
 PERFORM 1 FROM public.cl360_saas_workspaces WHERE workspace_id=p_workspace AND status='active' FOR SHARE;
 IF NOT FOUND THEN RETURN NULL;END IF;
 SELECT * INTO cfg FROM cl360_saas_private.thay_tenant_settings WHERE workspace_id=p_workspace AND connection_id=p_connection AND requested_mode='automatic' FOR SHARE;
 IF NOT FOUND THEN RETURN NULL;END IF;
 SELECT * INTO r FROM cl360_saas_private.thay_tenant_runtime WHERE workspace_id=p_workspace AND connection_id=p_connection AND settings_revision=cfg.revision AND enabled AND clock_timestamp() BETWEEN verified_at AND expires_at FOR UPDATE;
 IF NOT FOUND OR NOT cl360_saas_private.thay_tenant_connected(p_workspace,p_connection) THEN RETURN NULL;END IF;
 SELECT external_resource_id INTO page FROM public.channel_connections WHERE workspace_id=p_workspace AND id=p_connection;
 IF page IS NULL OR left(p_event,length(page)+1)<>page||':' OR length(p_event)<=length(page)+1 THEN RETURN NULL;END IF;
 SELECT * INTO c FROM public.conversations WHERE workspace_id=p_workspace AND id=p_conversation AND channel='messenger' AND status::text IN ('open','pending','new') AND metadata->>'page_id'=page AND assigned_user_id IS NOT NULL FOR UPDATE;
 IF NOT FOUND OR c.metadata->>'psid' IS NULL THEN RETURN NULL;END IF;
 IF NOT EXISTS(SELECT 1 FROM public.cl360_saas_memberships a JOIN public.workspace_members wm ON wm.workspace_id=a.workspace_id AND wm.user_id=a.user_id AND wm.status='active' JOIN public.workspaces w ON w.id=a.workspace_id AND w.status='active' JOIN public.organizations o ON o.id=w.organization_id AND o.status='active' WHERE a.workspace_id=p_workspace AND a.user_id=c.assigned_user_id AND a.role='recruiter' AND a.status='active')
 OR NOT EXISTS(SELECT 1 FROM public.cl360_saas_messenger_thread_access t WHERE t.workspace_id=p_workspace AND t.conversation_id=c.id AND t.enabled) THEN RETURN NULL;END IF;
 SELECT * INTO m FROM public.conversation_messages WHERE workspace_id=p_workspace AND conversation_id=c.id AND contact_id=c.contact_id AND direction='incoming' AND message_type='text' AND external_message_id=p_event AND sent_at>=r.verified_at AND sent_at>clock_timestamp()-interval '10 minutes' AND sent_at<=clock_timestamp();
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM public.webhook_receipts s WHERE s.provider='messenger' AND s.page_id=page AND s.status='completed' AND s.external_event_id=p_event AND s.payload->>'page_id'=page AND s.payload#>>'{event,sender,id}'=c.metadata->>'psid' AND s.payload#>>'{event,recipient,id}'=page AND s.payload#>>'{event,message,mid}'=substring(p_event from length(page)+2) AND s.payload#>>'{event,message,text}'=m.body AND coalesce(s.payload#>>'{event,message,is_echo}','false')='false') THEN RETURN NULL;END IF;
 IF EXISTS(SELECT 1 FROM public.conversation_messages n WHERE n.workspace_id=p_workspace AND n.conversation_id=c.id AND n.direction='incoming' AND n.id<>m.id AND n.sent_at>=m.sent_at)
 OR EXISTS(SELECT 1 FROM public.cl360_saas_messenger_send_claims h WHERE h.workspace_id=p_workspace AND h.conversation_id=c.id AND h.completed_at IS NULL)
 OR EXISTS(SELECT 1 FROM public.ai_agent_conversations h WHERE h.workspace_id=p_workspace AND h.conversation_id=c.id AND h.human_takeover)
 OR EXISTS(SELECT 1 FROM public.conversation_messages o WHERE o.workspace_id=p_workspace AND o.conversation_id=c.id AND o.direction='outgoing' AND o.sent_at>=m.sent_at)
 THEN RETURN NULL;END IF;
 -- One draft per verified intake. No actual send/turn counter or contact data.
 IF (SELECT count(distinct d.conversation_id) FROM cl360_saas_private.thay_tenant_draft_jobs d WHERE d.workspace_id=p_workspace AND d.connection_id=p_connection AND d.settings_revision=cfg.revision)>=r.max_chats THEN RETURN NULL;END IF;
 INSERT INTO cl360_saas_private.thay_tenant_draft_jobs(workspace_id,connection_id,conversation_id,incoming_id,provider_event_id,settings_revision) VALUES(p_workspace,p_connection,c.id,m.id,p_event,cfg.revision) ON CONFLICT DO NOTHING RETURNING id INTO j;
 IF j IS NULL THEN RETURN NULL;END IF;
 RETURN jsonb_build_object('draft_job_id',j,'workspace_id',p_workspace,'connection_id',p_connection,'conversation_id',p_conversation,'settings_revision',cfg.revision,'dispatch_enabled',false);
END $$;
REVOKE ALL ON FUNCTION public.cl360_thay_tenant_reserve_draft(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cl360_thay_tenant_reserve_draft(uuid,uuid,uuid,text) TO service_role;
COMMIT;