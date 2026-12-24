-- Candidate only. No transport, provider access, scheduler, real tenant seeds or external messages.
BEGIN;
CREATE TABLE cl360_saas_private.thay_followup_gate(
 workspace_id uuid PRIMARY KEY, connection_id uuid NOT NULL, settings_revision integer NOT NULL,
 enabled boolean NOT NULL DEFAULT false, expires_at timestamptz NOT NULL,
 max_drafts integer NOT NULL CHECK(max_drafts BETWEEN 1 AND 30)
);
CREATE TABLE cl360_saas_private.thay_followup_consent(
 workspace_id uuid NOT NULL, connection_id uuid NOT NULL, conversation_id uuid NOT NULL,
 source_incoming_id uuid NOT NULL, granted_at timestamptz NOT NULL, withdrawn_at timestamptz,
 PRIMARY KEY(workspace_id,connection_id,conversation_id,source_incoming_id)
);
CREATE TABLE cl360_saas_private.thay_followup_jobs(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL,connection_id uuid NOT NULL,
 conversation_id uuid NOT NULL,source_lease_id uuid NOT NULL UNIQUE, incoming_id uuid NOT NULL,
 outgoing_id uuid NOT NULL, settings_revision integer NOT NULL,owner_generation integer NOT NULL,
 due_at timestamptz NOT NULL, state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','draft','cancelled','review')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(workspace_id,conversation_id)
);
ALTER TABLE cl360_saas_private.thay_followup_gate ENABLE ROW LEVEL SECURITY;
ALTER TABLE cl360_saas_private.thay_followup_consent ENABLE ROW LEVEL SECURITY;
ALTER TABLE cl360_saas_private.thay_followup_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON cl360_saas_private.thay_followup_gate,cl360_saas_private.thay_followup_consent,cl360_saas_private.thay_followup_jobs FROM PUBLIC,anon,authenticated,service_role;
-- Owner-only shared guard. Caller holds workspace owner/conversation and follow-up gate lock.
CREATE FUNCTION cl360_saas_private.thay_followup_eligible(j cl360_saas_private.thay_followup_jobs)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE o cl360_saas_private.thay_tenant_transport_owner%rowtype;
 l cl360_saas_private.thay_tenant_egress_leases%rowtype; d cl360_saas_private.thay_tenant_draft_jobs%rowtype;
 c public.conversations%rowtype; i public.conversation_messages%rowtype; m public.conversation_messages%rowtype;
 s cl360_saas_private.thay_tenant_settings%rowtype; now_ timestamptz:=clock_timestamp();
BEGIN
 SELECT * INTO o FROM cl360_saas_private.thay_tenant_transport_owner WHERE workspace_id=j.workspace_id AND connection_id=j.connection_id AND generation=j.owner_generation AND mode='thay';
 IF NOT FOUND OR NOT cl360_saas_private.thay_tenant_connected(j.workspace_id,j.connection_id) OR NOT EXISTS(SELECT 1 FROM public.channel_connections x WHERE x.id=j.connection_id AND x.workspace_id=j.workspace_id AND x.external_resource_id=o.page_id) THEN RETURN false; END IF;
 SELECT * INTO s FROM cl360_saas_private.thay_tenant_settings WHERE workspace_id=j.workspace_id AND connection_id=j.connection_id AND revision=j.settings_revision AND requested_mode='automatic';
 IF NOT FOUND OR s.max_turns<2 OR NOT EXISTS(SELECT 1 FROM cl360_saas_private.thay_tenant_runtime r WHERE r.workspace_id=j.workspace_id AND r.connection_id=j.connection_id AND r.settings_revision=j.settings_revision AND r.enabled AND now_>=r.verified_at AND now_<r.expires_at)
 OR NOT EXISTS(SELECT 1 FROM cl360_saas_private.thay_followup_gate g WHERE g.workspace_id=j.workspace_id AND g.connection_id=j.connection_id AND g.settings_revision=j.settings_revision AND g.enabled AND now_<g.expires_at) THEN RETURN false; END IF;
 SELECT * INTO c FROM public.conversations WHERE workspace_id=j.workspace_id AND id=j.conversation_id AND channel='messenger' AND status::text IN ('new','open','pending') AND metadata->>'page_id'=o.page_id AND assigned_user_id IS NOT NULL;
 IF NOT FOUND OR c.metadata->>'psid' IS NULL OR NOT EXISTS(SELECT 1 FROM public.cl360_saas_memberships a JOIN public.workspace_members wm ON wm.workspace_id=a.workspace_id AND wm.user_id=a.user_id AND wm.status='active' JOIN public.workspaces w ON w.id=a.workspace_id AND w.status='active' JOIN public.organizations org ON org.id=w.organization_id AND org.status='active' WHERE a.workspace_id=j.workspace_id AND a.user_id=c.assigned_user_id AND a.role='recruiter' AND a.status='active')
 OR NOT EXISTS(SELECT 1 FROM public.cl360_saas_messenger_thread_access t WHERE t.workspace_id=j.workspace_id AND t.conversation_id=c.id AND t.enabled) THEN RETURN false; END IF;
 SELECT * INTO l FROM cl360_saas_private.thay_tenant_egress_leases WHERE id=j.source_lease_id AND workspace_id=j.workspace_id AND connection_id=j.connection_id AND conversation_id=c.id AND owner_generation=j.owner_generation AND sender_kind='thay' AND state='recorded' AND provider_mid IS NOT NULL;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO d FROM cl360_saas_private.thay_tenant_draft_jobs WHERE id=l.draft_id AND workspace_id=j.workspace_id AND connection_id=j.connection_id AND conversation_id=c.id AND incoming_id=j.incoming_id AND settings_revision=j.settings_revision AND state='completed';
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO i FROM public.conversation_messages WHERE id=j.incoming_id AND workspace_id=j.workspace_id AND conversation_id=c.id AND contact_id=c.contact_id AND direction='incoming' AND message_type='text' AND external_message_id=d.provider_event_id AND sent_at>now_-interval '24 hours' AND sent_at<=now_;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM public.webhook_receipts r WHERE r.provider='messenger' AND r.page_id=o.page_id AND r.status='completed' AND r.external_event_id=i.external_message_id AND r.payload->>'page_id'=o.page_id AND r.payload#>>'{event,sender,id}'=c.metadata->>'psid' AND r.payload#>>'{event,recipient,id}'=o.page_id AND r.payload#>>'{event,message,mid}'=substring(i.external_message_id from length(o.page_id)+2) AND r.payload#>>'{event,message,text}'=i.body AND coalesce(r.payload#>>'{event,message,is_echo}','false')='false') THEN RETURN false; END IF;
 SELECT * INTO m FROM public.conversation_messages WHERE id=j.outgoing_id AND workspace_id=j.workspace_id AND conversation_id=c.id AND contact_id=c.contact_id AND direction='outgoing' AND status::text IN ('sent','delivered','read') AND metadata->>'page_id'=o.page_id AND metadata->>'psid'=c.metadata->>'psid' AND external_message_id=o.page_id||':'||l.provider_mid AND sent_at>=l.created_at AND sent_at>=i.sent_at AND sent_at<=now_;
 IF NOT FOUND OR j.due_at IS DISTINCT FROM m.sent_at+interval '1 minute' OR j.due_at>=i.sent_at+interval '24 hours' THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT 1 FROM cl360_saas_private.thay_followup_consent x WHERE x.workspace_id=j.workspace_id AND x.connection_id=j.connection_id AND x.conversation_id=c.id AND x.source_incoming_id=i.id AND x.granted_at<=m.sent_at AND x.granted_at>=i.sent_at AND x.withdrawn_at IS NULL) THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM public.conversation_messages h WHERE h.workspace_id=j.workspace_id AND h.conversation_id=c.id AND ((h.direction='incoming' AND h.id<>i.id AND h.sent_at>=i.sent_at) OR (h.direction='outgoing' AND h.id<>m.id AND h.sent_at>=m.sent_at)))
 OR EXISTS(SELECT 1 FROM public.ai_agent_conversations h WHERE h.workspace_id=j.workspace_id AND h.conversation_id=c.id AND h.human_takeover)
 OR EXISTS(SELECT 1 FROM public.cl360_saas_messenger_send_claims h WHERE h.workspace_id=j.workspace_id AND h.conversation_id=c.id AND h.completed_at IS NULL)
 OR EXISTS(SELECT 1 FROM cl360_saas_private.thay_tenant_egress_leases h WHERE h.workspace_id=j.workspace_id AND h.conversation_id=c.id AND h.state IN ('reserved','dispatching','review'))
 OR (SELECT count(*) FROM cl360_saas_private.thay_tenant_egress_leases h WHERE h.workspace_id=j.workspace_id AND h.conversation_id=c.id AND h.sender_kind='thay' AND h.state='recorded')>=s.max_turns
 OR EXISTS(SELECT 1 FROM public.conversation_messages h JOIN public.webhook_receipts r ON r.provider='messenger' AND r.page_id=o.page_id AND r.status='completed' AND r.external_event_id=h.external_message_id WHERE h.workspace_id=j.workspace_id AND h.conversation_id=c.id AND h.direction='incoming' AND r.payload#>>'{event,sender,id}'=c.metadata->>'psid' AND r.payload#>>'{event,recipient,id}'=o.page_id AND r.payload#>>'{event,message,text}'=h.body AND btrim(regexp_replace(translate(lower(h.body),'áéíóúü','aeiouu'),'[^a-z0-9]+',' ','g')) ~ '^(stop|alto|baja|unsubscribe)( por favor)?$|(^| )(no (me )?(contacten|contactes|escriban|escribas|respondan|respondas|manden mensajes)|no quiero mas mensajes|quiero darme de baja)( |$)') THEN RETURN false; END IF;
 RETURN true;
END $$;
CREATE FUNCTION public.cl360_thay_followup_reserve(w uuid,conn uuid,lease uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE l cl360_saas_private.thay_tenant_egress_leases%rowtype; d cl360_saas_private.thay_tenant_draft_jobs%rowtype; g cl360_saas_private.thay_followup_gate%rowtype; j cl360_saas_private.thay_followup_jobs%rowtype; m public.conversation_messages%rowtype; page text; result uuid;
BEGIN
 PERFORM 1 FROM public.cl360_saas_workspaces WHERE workspace_id=w AND status='active' FOR SHARE; IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT page_id INTO page FROM cl360_saas_private.thay_tenant_transport_owner WHERE workspace_id=w AND connection_id=conn AND mode='thay' FOR UPDATE; IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT * INTO g FROM cl360_saas_private.thay_followup_gate WHERE workspace_id=w AND connection_id=conn AND enabled FOR UPDATE; IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT * INTO l FROM cl360_saas_private.thay_tenant_egress_leases WHERE id=lease AND workspace_id=w AND connection_id=conn AND state='recorded' AND sender_kind='thay';IF NOT FOUND THEN RETURN NULL;END IF;
 PERFORM 1 FROM public.conversations WHERE workspace_id=w AND id=l.conversation_id FOR UPDATE;IF NOT FOUND THEN RETURN NULL;END IF;
 SELECT * INTO d FROM cl360_saas_private.thay_tenant_draft_jobs WHERE id=l.draft_id AND workspace_id=w AND connection_id=conn AND conversation_id=l.conversation_id;IF NOT FOUND THEN RETURN NULL;END IF;
 SELECT * INTO m FROM public.conversation_messages WHERE workspace_id=w AND conversation_id=l.conversation_id AND external_message_id=page||':'||l.provider_mid AND direction='outgoing';IF NOT FOUND THEN RETURN NULL;END IF;
 j.workspace_id:=w;j.connection_id:=conn;j.conversation_id:=l.conversation_id;j.source_lease_id:=lease;j.incoming_id:=d.incoming_id;j.outgoing_id:=m.id;j.settings_revision:=d.settings_revision;j.owner_generation:=l.owner_generation;j.due_at:=m.sent_at+interval '1 minute';
 IF NOT cl360_saas_private.thay_followup_eligible(j) OR (SELECT count(*) FROM cl360_saas_private.thay_followup_jobs x WHERE x.workspace_id=w AND x.connection_id=conn AND x.settings_revision=d.settings_revision)>=g.max_drafts THEN RETURN NULL;END IF;
 INSERT INTO cl360_saas_private.thay_followup_jobs(workspace_id,connection_id,conversation_id,source_lease_id,incoming_id,outgoing_id,settings_revision,owner_generation,due_at) VALUES(w,conn,j.conversation_id,lease,j.incoming_id,j.outgoing_id,j.settings_revision,j.owner_generation,j.due_at) ON CONFLICT DO NOTHING RETURNING id INTO result;
 RETURN result;
END $$;
CREATE FUNCTION public.cl360_thay_followup_materialize(w uuid,conn uuid,job uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE j cl360_saas_private.thay_followup_jobs%rowtype; active boolean;
BEGIN
 SELECT * INTO j FROM cl360_saas_private.thay_followup_jobs WHERE workspace_id=w AND connection_id=conn AND id=job; IF NOT FOUND THEN RETURN NULL;END IF;
 PERFORM 1 FROM public.cl360_saas_workspaces WHERE workspace_id=w AND status='active' FOR SHARE;active:=FOUND;
 PERFORM 1 FROM cl360_saas_private.thay_tenant_transport_owner WHERE workspace_id=w AND connection_id=conn FOR UPDATE;
 PERFORM 1 FROM cl360_saas_private.thay_followup_gate WHERE workspace_id=w AND connection_id=conn FOR UPDATE;
 PERFORM 1 FROM public.conversations WHERE workspace_id=w AND id=j.conversation_id FOR UPDATE;
 SELECT * INTO j FROM cl360_saas_private.thay_followup_jobs WHERE workspace_id=w AND connection_id=conn AND id=job FOR UPDATE; IF NOT FOUND OR j.state NOT IN ('pending','draft') THEN RETURN NULL;END IF;
 IF NOT active OR NOT cl360_saas_private.thay_followup_eligible(j) THEN UPDATE cl360_saas_private.thay_followup_jobs SET state='cancelled',updated_at=clock_timestamp() WHERE id=job;RETURN NULL;END IF;
 IF j.state<>'pending' OR clock_timestamp()<j.due_at THEN RETURN NULL;END IF;
 UPDATE cl360_saas_private.thay_followup_jobs SET state='draft',updated_at=clock_timestamp() WHERE id=job;
 RETURN jsonb_build_object('draft_job_id',job,'template_key','gentle_followup_v1','dispatch_enabled',false);
END $$;
-- Uncertain adapter outcome: terminal, no retry, no claim for transport.
CREATE FUNCTION public.cl360_thay_followup_review(w uuid,conn uuid,job uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 UPDATE cl360_saas_private.thay_followup_jobs SET state='review',updated_at=clock_timestamp() WHERE workspace_id=w AND connection_id=conn AND id=job AND state IN ('pending','draft');
 RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION cl360_saas_private.thay_followup_eligible(cl360_saas_private.thay_followup_jobs) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.cl360_thay_followup_reserve(uuid,uuid,uuid),public.cl360_thay_followup_materialize(uuid,uuid,uuid),public.cl360_thay_followup_review(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cl360_thay_followup_reserve(uuid,uuid,uuid),public.cl360_thay_followup_materialize(uuid,uuid,uuid),public.cl360_thay_followup_review(uuid,uuid,uuid) TO service_role;
COMMIT;
