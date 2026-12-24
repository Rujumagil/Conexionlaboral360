-- LOCAL ONLY. Ownership and egress reservation protocol. No actual transport, no seeded owner.
BEGIN;
CREATE TABLE cl360_saas_private.thay_tenant_transport_owner (
 workspace_id uuid PRIMARY KEY,connection_id uuid NOT NULL UNIQUE, page_id text NOT NULL UNIQUE,
 generation integer NOT NULL DEFAULT 1 CHECK(generation>0), mode text NOT NULL DEFAULT 'legacy' CHECK(mode IN ('legacy','draining','thay','paused')),
 CHECK(page_id NOT IN ('900000000000001','900000000000002'))
);
CREATE TABLE cl360_saas_private.thay_tenant_egress_leases (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),workspace_id uuid NOT NULL,connection_id uuid NOT NULL,conversation_id uuid NOT NULL,
 request_id uuid NOT NULL, owner_generation integer NOT NULL, sender_kind text NOT NULL CHECK(sender_kind IN ('legacy','thay')),
 draft_id uuid, state text NOT NULL DEFAULT 'reserved' CHECK(state IN ('reserved','dispatching','review','recorded','not_dispatched')),
 provider_mid text,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(workspace_id,request_id), UNIQUE(connection_id,provider_mid), CHECK((sender_kind='thay')=(draft_id IS NOT NULL)),CHECK(state<>'recorded' OR provider_mid IS NOT NULL)
);
CREATE UNIQUE INDEX thay_egress_draft_once ON cl360_saas_private.thay_tenant_egress_leases(draft_id) WHERE draft_id IS NOT NULL;
CREATE UNIQUE INDEX thay_egress_one_unresolved ON cl360_saas_private.thay_tenant_egress_leases(workspace_id,conversation_id) WHERE state IN ('reserved','dispatching','review');
ALTER TABLE cl360_saas_private.thay_tenant_transport_owner ENABLE ROW LEVEL SECURITY;
ALTER TABLE cl360_saas_private.thay_tenant_egress_leases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON cl360_saas_private.thay_tenant_transport_owner,cl360_saas_private.thay_tenant_egress_leases FROM PUBLIC,anon,authenticated,service_role;
-- Only the reviewed server adapters may call these functions after all transport paths are instrumented.
CREATE FUNCTION cl360_saas_private.thay_tenant_egress_eligible(p_workspace uuid,p_connection uuid,p_conversation uuid,p_draft uuid,p_kind text,p_generation integer)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE o cl360_saas_private.thay_tenant_transport_owner%rowtype;d cl360_saas_private.thay_tenant_draft_jobs%rowtype;m public.conversation_messages%rowtype;c public.conversations%rowtype;
BEGIN
 SELECT * INTO o FROM cl360_saas_private.thay_tenant_transport_owner WHERE workspace_id=p_workspace AND connection_id=p_connection AND generation=p_generation AND mode=p_kind;
 IF NOT FOUND OR NOT cl360_saas_private.thay_tenant_connected(p_workspace,p_connection) OR NOT EXISTS(SELECT 1 FROM public.channel_connections x WHERE x.id=p_connection AND x.workspace_id=p_workspace AND x.external_resource_id=o.page_id) THEN RETURN FALSE;END IF;
 SELECT * INTO c FROM public.conversations WHERE workspace_id=p_workspace AND id=p_conversation AND channel='messenger' AND metadata->>'page_id'=o.page_id AND assigned_user_id IS NOT NULL AND status::text IN ('open','pending','new');
 IF NOT FOUND THEN RETURN FALSE;END IF;
 IF EXISTS(SELECT 1 FROM public.ai_agent_conversations a WHERE a.workspace_id=p_workspace AND a.conversation_id=c.id AND a.human_takeover) OR EXISTS(SELECT 1 FROM public.cl360_saas_messenger_send_claims x WHERE x.workspace_id=p_workspace AND x.conversation_id=c.id AND x.completed_at IS NULL) THEN RETURN FALSE;END IF;
 IF p_kind='legacy' THEN RETURN p_draft IS NULL;END IF;
 IF p_kind<>'thay' OR p_draft IS NULL THEN RETURN FALSE;END IF;
 SELECT * INTO d FROM cl360_saas_private.thay_tenant_draft_jobs WHERE id=p_draft AND workspace_id=p_workspace AND connection_id=p_connection AND conversation_id=c.id AND state='draft';
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM cl360_saas_private.thay_tenant_settings s JOIN cl360_saas_private.thay_tenant_runtime r ON r.workspace_id=s.workspace_id AND r.connection_id=s.connection_id AND r.settings_revision=s.revision WHERE s.workspace_id=p_workspace AND s.connection_id=p_connection AND s.requested_mode='automatic' AND s.revision=d.settings_revision AND r.enabled AND statement_timestamp() BETWEEN r.verified_at AND r.expires_at) THEN RETURN FALSE;END IF;
 SELECT * INTO m FROM public.conversation_messages WHERE workspace_id=p_workspace AND conversation_id=c.id AND id=d.incoming_id AND contact_id=c.contact_id AND direction='incoming' AND message_type='text' AND external_message_id=d.provider_event_id AND sent_at>statement_timestamp()-interval '24 hours' AND sent_at<=statement_timestamp();
 IF NOT FOUND OR EXISTS(SELECT 1 FROM public.conversation_messages x WHERE x.workspace_id=p_workspace AND x.conversation_id=c.id AND x.direction='incoming' AND x.id<>m.id AND x.sent_at>=m.sent_at) OR EXISTS(SELECT 1 FROM public.conversation_messages x WHERE x.workspace_id=p_workspace AND x.conversation_id=c.id AND x.direction='outgoing' AND x.sent_at>=m.sent_at) THEN RETURN FALSE;END IF;
 -- Repeat signed canonical identity check before any claim; block explicit optout in receipt-bound history.
 IF NOT EXISTS(SELECT 1 FROM public.webhook_receipts r WHERE r.provider='messenger' AND r.page_id=o.page_id AND r.status='completed' AND r.external_event_id=m.external_message_id AND r.payload->>'page_id'=o.page_id AND r.payload#>>'{event,sender,id}'=c.metadata->>'psid' AND r.payload#>>'{event,recipient,id}'=o.page_id AND r.payload#>>'{event,message,mid}'=substring(m.external_message_id from length(o.page_id)+2) AND r.payload#>>'{event,message,text}'=m.body AND coalesce(r.payload#>>'{event,message,is_echo}','false')='false') THEN RETURN FALSE;END IF;
 IF EXISTS(SELECT 1 FROM public.conversation_messages h JOIN public.webhook_receipts r ON r.provider='messenger' AND r.page_id=o.page_id AND r.status='completed' AND r.external_event_id=h.external_message_id WHERE h.workspace_id=p_workspace AND h.conversation_id=c.id AND h.direction='incoming' AND r.payload#>>'{event,sender,id}'=c.metadata->>'psid' AND r.payload#>>'{event,recipient,id}'=o.page_id AND r.payload#>>'{event,message,text}'=h.body AND btrim(regexp_replace(translate(lower(h.body),'áéíóúü','aeiouu'),'[^a-z0-9]+',' ','g')) ~ '^(stop|alto|baja|unsubscribe)( por favor)?$|(^| )(no (me )?(contacten|contactes|escriban|escribas|respondan|respondas|manden mensajes)|no quiero mas mensajes|quiero darme de baja)( |$)') THEN RETURN FALSE;END IF;
 RETURN TRUE;
END $$;
CREATE FUNCTION public.cl360_thay_tenant_egress_reserve(p_workspace uuid,p_connection uuid,p_conversation uuid,p_request uuid,p_kind text,p_draft uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE o cl360_saas_private.thay_tenant_transport_owner%rowtype;j uuid;
BEGIN
 IF p_request IS NULL THEN RETURN NULL;END IF;
 PERFORM 1 FROM public.cl360_saas_workspaces WHERE workspace_id=p_workspace AND status='active' FOR SHARE;IF NOT FOUND THEN RETURN NULL;END IF;
 SELECT * INTO o FROM cl360_saas_private.thay_tenant_transport_owner WHERE workspace_id=p_workspace AND connection_id=p_connection FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL;END IF;
 PERFORM 1 FROM public.conversations WHERE workspace_id=p_workspace AND id=p_conversation FOR UPDATE;IF NOT FOUND THEN RETURN NULL;END IF;
 IF NOT cl360_saas_private.thay_tenant_egress_eligible(p_workspace,p_connection,p_conversation,p_draft,p_kind,o.generation) THEN RETURN NULL;END IF;
 INSERT INTO cl360_saas_private.thay_tenant_egress_leases(workspace_id,connection_id,conversation_id,request_id,owner_generation,sender_kind,draft_id) VALUES(p_workspace,p_connection,p_conversation,p_request,o.generation,p_kind,p_draft) ON CONFLICT DO NOTHING RETURNING id INTO j;
 RETURN j;
END $$;
-- Read-only admission for existing legacy paths. Not-managed preserves old behavior.
CREATE FUNCTION public.cl360_thay_tenant_legacy_admission(p_workspace uuid,p_page text,p_conversation uuid,p_request uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE o cl360_saas_private.thay_tenant_transport_owner%rowtype;lease uuid;
BEGIN
 IF p_page IS NULL OR p_page !~ '^[0-9]{5,40}$' OR p_workspace IS NULL OR p_conversation IS NULL THEN RETURN jsonb_build_object('mode','blocked');END IF;
 SELECT * INTO o FROM cl360_saas_private.thay_tenant_transport_owner WHERE page_id=p_page;
 IF NOT FOUND THEN RETURN jsonb_build_object('mode','not_managed');END IF;
 IF o.workspace_id IS DISTINCT FROM p_workspace OR o.mode<>'legacy' OR p_request IS NULL THEN RETURN jsonb_build_object('mode','blocked');END IF;
 lease:=public.cl360_thay_tenant_egress_reserve(p_workspace,o.connection_id,p_conversation,p_request,'legacy',NULL);
 RETURN CASE WHEN lease IS NULL THEN jsonb_build_object('mode','blocked') ELSE jsonb_build_object('mode','leased','lease_id',lease) END;
END $$;
REVOKE ALL ON FUNCTION public.cl360_thay_tenant_legacy_admission(uuid,text,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cl360_thay_tenant_legacy_admission(uuid,text,uuid,uuid) TO service_role;
CREATE FUNCTION public.cl360_thay_tenant_egress_claim(p_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE j cl360_saas_private.thay_tenant_egress_leases%rowtype;
BEGIN
 SELECT * INTO j FROM cl360_saas_private.thay_tenant_egress_leases WHERE id=p_id;IF NOT FOUND THEN RETURN FALSE;END IF;
 PERFORM 1 FROM public.cl360_saas_workspaces WHERE workspace_id=j.workspace_id AND status='active' FOR SHARE;IF NOT FOUND THEN RETURN FALSE;END IF;
 PERFORM 1 FROM cl360_saas_private.thay_tenant_transport_owner WHERE workspace_id=j.workspace_id AND connection_id=j.connection_id FOR UPDATE;
 PERFORM 1 FROM public.conversations WHERE workspace_id=j.workspace_id AND id=j.conversation_id FOR UPDATE;
 SELECT * INTO j FROM cl360_saas_private.thay_tenant_egress_leases WHERE id=p_id FOR UPDATE;
 IF j.state<>'reserved' THEN RETURN FALSE;END IF;
 IF NOT cl360_saas_private.thay_tenant_egress_eligible(j.workspace_id,j.connection_id,j.conversation_id,j.draft_id,j.sender_kind,j.owner_generation) THEN UPDATE cl360_saas_private.thay_tenant_egress_leases SET state='not_dispatched' WHERE id=p_id;UPDATE cl360_saas_private.thay_tenant_draft_jobs SET state='cancelled' WHERE id=j.draft_id AND state='draft';RETURN FALSE;END IF;
 UPDATE cl360_saas_private.thay_tenant_egress_leases SET state='dispatching' WHERE id=p_id;RETURN TRUE;
END $$;
CREATE FUNCTION public.cl360_thay_tenant_egress_outcome(p_id uuid,p_outcome text,p_mid text DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE j cl360_saas_private.thay_tenant_egress_leases%rowtype;page text;
BEGIN
 SELECT * INTO j FROM cl360_saas_private.thay_tenant_egress_leases WHERE id=p_id FOR UPDATE;IF NOT FOUND THEN RETURN FALSE;END IF;
 IF p_outcome='not_dispatched' AND j.state='reserved' THEN UPDATE cl360_saas_private.thay_tenant_egress_leases SET state='not_dispatched' WHERE id=p_id;UPDATE cl360_saas_private.thay_tenant_draft_jobs SET state='cancelled' WHERE id=j.draft_id AND state='draft';RETURN TRUE;END IF;
 IF j.state<>'dispatching' THEN RETURN FALSE;END IF;
 IF p_outcome='review' THEN UPDATE cl360_saas_private.thay_tenant_egress_leases SET state='review' WHERE id=p_id;UPDATE cl360_saas_private.thay_tenant_draft_jobs SET state='review' WHERE id=j.draft_id AND state='draft';RETURN TRUE;END IF;
 -- A confirmed canonical history row is required for release; otherwise hold as review.
 SELECT page_id INTO page FROM cl360_saas_private.thay_tenant_transport_owner WHERE workspace_id=j.workspace_id AND connection_id=j.connection_id;
 IF p_outcome='recorded' AND p_mid IS NOT NULL AND length(p_mid) BETWEEN 1 AND 280 AND p_mid COLLATE "C" ~ '^[!-~]+$' AND EXISTS(SELECT 1 FROM public.conversation_messages m JOIN public.conversations c ON c.workspace_id=m.workspace_id AND c.id=m.conversation_id AND c.contact_id=m.contact_id WHERE m.workspace_id=j.workspace_id AND m.conversation_id=j.conversation_id AND c.metadata->>'page_id'=page AND m.direction='outgoing' AND m.status::text IN ('sent','delivered','read') AND m.metadata->>'page_id'=page AND m.metadata->>'psid'=c.metadata->>'psid' AND m.external_message_id=page||':'||p_mid AND m.sent_at>=j.created_at) THEN
  UPDATE cl360_saas_private.thay_tenant_egress_leases SET state='recorded',provider_mid=p_mid WHERE id=p_id;UPDATE cl360_saas_private.thay_tenant_draft_jobs SET state='completed' WHERE id=j.draft_id AND state='draft';RETURN TRUE;
 END IF;
 UPDATE cl360_saas_private.thay_tenant_egress_leases SET state='review' WHERE id=p_id;UPDATE cl360_saas_private.thay_tenant_draft_jobs SET state='review' WHERE id=j.draft_id AND state='draft';RETURN FALSE;
END $$;
-- Operations-only cutover proof; no role may execute, no worker integration yet.
CREATE FUNCTION cl360_saas_private.thay_tenant_switch_owner(p_workspace uuid,p_connection uuid,p_generation integer,p_target text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE o cl360_saas_private.thay_tenant_transport_owner%rowtype;
BEGIN
 PERFORM 1 FROM public.cl360_saas_workspaces WHERE workspace_id=p_workspace AND status='active' FOR SHARE;IF NOT FOUND THEN RETURN FALSE;END IF;
 SELECT * INTO o FROM cl360_saas_private.thay_tenant_transport_owner WHERE workspace_id=p_workspace AND connection_id=p_connection AND generation=p_generation FOR UPDATE;IF NOT FOUND THEN RETURN FALSE;END IF;
 IF p_target='draining' AND o.mode='legacy' THEN UPDATE cl360_saas_private.thay_tenant_transport_owner SET mode='draining',generation=generation+1 WHERE workspace_id=p_workspace;RETURN TRUE;END IF;
 IF p_target='paused' THEN UPDATE cl360_saas_private.thay_tenant_transport_owner SET mode='paused',generation=generation+1 WHERE workspace_id=p_workspace;RETURN TRUE;END IF;
 IF p_target<>'thay' OR o.mode<>'draining' OR NOT cl360_saas_private.thay_tenant_connected(p_workspace,p_connection) OR EXISTS(SELECT 1 FROM cl360_saas_private.thay_tenant_egress_leases l WHERE l.workspace_id=p_workspace AND l.connection_id=p_connection AND l.state IN ('reserved','dispatching','review')) OR EXISTS(SELECT 1 FROM public.ai_auto_reply_jobs g WHERE g.workspace_id=p_workspace AND g.page_id=o.page_id AND (g.status is null or g.status::text NOT IN ('sent','skipped','cancelled'))) OR EXISTS(SELECT 1 FROM public.automation_delivery_jobs g WHERE g.workspace_id=p_workspace AND g.channel='messenger' AND g.status::text NOT IN ('sent','skipped','cancelled')) THEN RETURN FALSE;END IF;
 IF NOT EXISTS(SELECT 1 FROM cl360_saas_private.thay_tenant_settings s JOIN cl360_saas_private.thay_tenant_runtime r ON r.workspace_id=s.workspace_id AND r.connection_id=s.connection_id AND r.settings_revision=s.revision WHERE s.workspace_id=p_workspace AND s.connection_id=p_connection AND s.requested_mode='automatic' AND r.enabled AND statement_timestamp() BETWEEN r.verified_at AND r.expires_at) THEN RETURN FALSE;END IF;
 UPDATE cl360_saas_private.thay_tenant_transport_owner SET mode='thay',generation=generation+1 WHERE workspace_id=p_workspace;RETURN TRUE;
END $$;
REVOKE ALL ON FUNCTION cl360_saas_private.thay_tenant_egress_eligible(uuid,uuid,uuid,uuid,text,integer),cl360_saas_private.thay_tenant_switch_owner(uuid,uuid,integer,text),public.cl360_thay_tenant_egress_reserve(uuid,uuid,uuid,uuid,text,uuid),public.cl360_thay_tenant_egress_claim(uuid),public.cl360_thay_tenant_egress_outcome(uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cl360_thay_tenant_egress_reserve(uuid,uuid,uuid,uuid,text,uuid),public.cl360_thay_tenant_egress_claim(uuid),public.cl360_thay_tenant_egress_outcome(uuid,text,text) TO service_role;
COMMIT;