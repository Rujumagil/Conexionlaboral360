-- Additive internal review. No transport, worker, schedule, messages, or seeds.
BEGIN;
CREATE TABLE IF NOT EXISTS cl360_saas_private.messenger_followup_review (
 workspace_id uuid NOT NULL, conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
 source_id uuid NOT NULL REFERENCES public.conversation_messages(id) ON DELETE CASCADE,
 recruiter_id uuid NOT NULL, proposed_at timestamptz NOT NULL DEFAULT clock_timestamp(), cancelled_at timestamptz,
 PRIMARY KEY(workspace_id,conversation_id,source_id)
);
ALTER TABLE cl360_saas_private.messenger_followup_review ADD COLUMN IF NOT EXISTS cancelled_at timestamptz;
ALTER TABLE cl360_saas_private.messenger_followup_review ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON cl360_saas_private.messenger_followup_review FROM PUBLIC,anon,authenticated,service_role;
-- Durable cancellation only; the shared inbox/agent control is not modified.
CREATE OR REPLACE FUNCTION cl360_saas_private.messenger_followup_cancel_on_takeover()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE w uuid; c uuid;
BEGIN
 -- Cancel on takeover or release, including a proposal that raced a prior takeover.
 -- Never acquire a public.conversations lock from a shared control/egress path.
 IF TG_OP='DELETE' THEN
  w:=OLD.workspace_id;c:=OLD.conversation_id;
  IF TG_TABLE_NAME='ai_agent_conversations' THEN
   IF NOT coalesce(OLD.human_takeover,false) THEN RETURN OLD;END IF;
  END IF;
 ELSE
  w:=NEW.workspace_id;c:=NEW.conversation_id;
  IF TG_TABLE_NAME='ai_agent_conversations' THEN
   IF TG_OP='INSERT' THEN
    IF NOT coalesce(NEW.human_takeover,false) THEN RETURN NEW;END IF;
   ELSIF NOT coalesce(NEW.human_takeover,false) AND NOT coalesce(OLD.human_takeover,false) THEN RETURN NEW;
   END IF;
  END IF;
 END IF;
 -- Most existing takeovers are unrelated to this feature: exit with no write or row lock.
 IF EXISTS(SELECT 1 FROM cl360_saas_private.messenger_followup_review r
   WHERE r.workspace_id=w AND r.conversation_id=c AND r.cancelled_at IS NULL) THEN
  UPDATE cl360_saas_private.messenger_followup_review SET cancelled_at=clock_timestamp()
  WHERE workspace_id=w AND conversation_id=c AND cancelled_at IS NULL;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD;END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION cl360_saas_private.messenger_followup_cancel_on_takeover() FROM PUBLIC,anon,authenticated,service_role;
DROP TRIGGER IF EXISTS cl360_followup_cancel_on_takeover ON public.ai_agent_conversations;
CREATE TRIGGER cl360_followup_cancel_on_takeover AFTER INSERT OR UPDATE OF human_takeover OR DELETE ON public.ai_agent_conversations
 FOR EACH ROW EXECUTE FUNCTION cl360_saas_private.messenger_followup_cancel_on_takeover();
DO $$
DECLARE t regclass;
BEGIN
 FOREACH t IN ARRAY ARRAY[to_regclass('public.cl360_gc_messenger_takeovers'),to_regclass('cl360_saas_private.official_messenger_takeovers')] LOOP
  IF t IS NOT NULL THEN
   EXECUTE 'DROP TRIGGER IF EXISTS cl360_followup_cancel_on_takeover ON '||t::text;
   EXECUTE 'CREATE TRIGGER cl360_followup_cancel_on_takeover AFTER INSERT OR DELETE ON '||t::text||' FOR EACH ROW EXECUTE FUNCTION cl360_saas_private.messenger_followup_cancel_on_takeover()';
  END IF;
 END LOOP;
END $$;
-- Scope is verified independently, even if the UI supplies a particular conversation.
CREATE OR REPLACE FUNCTION cl360_saas_private.messenger_followup_snapshot(p_workspace uuid,p_conversation uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid(); c public.conversations%rowtype; i public.conversation_messages%rowtype;
 page text; takeover boolean:=false; g_takeover boolean:=false; pending boolean:=false; t_name text; t_pending boolean; answered boolean:=false; status_value text; has_proposal boolean;
BEGIN
 IF actor IS NULL OR cl360_saas_private.caller_recruitment_role(p_workspace) IS DISTINCT FROM 'recruiter' THEN RAISE EXCEPTION 'followup_unavailable' USING ERRCODE='42501';END IF;
 SELECT x.* INTO c FROM public.conversations x JOIN public.cl360_saas_messenger_thread_access a ON a.workspace_id=x.workspace_id AND a.conversation_id=x.id AND a.enabled
 WHERE x.workspace_id=p_workspace AND x.id=p_conversation AND x.assigned_user_id=actor AND x.channel='messenger' AND x.status::text IN ('new','open','pending');
 IF NOT FOUND THEN RETURN NULL; END IF;
 page:=c.metadata->>'page_id';
 IF page IS NULL OR c.metadata->>'psid' IS NULL OR NOT EXISTS(
 SELECT 1 FROM public.channel_connections x JOIN public.messenger_channel_configs z ON z.workspace_id=x.workspace_id AND z.id::text=x.legacy_config_id AND z.page_id=x.external_resource_id AND z.status='connected'
 WHERE x.workspace_id=p_workspace AND x.provider='meta_direct' AND x.channel='messenger' AND x.status='connected' AND x.external_resource_id=page AND x.legacy_config_table='messenger_channel_configs'
 AND x.capabilities->>'receive_messages'='true' AND (SELECT count(*) FROM public.channel_connections y WHERE y.provider='meta_direct' AND y.channel='messenger' AND y.external_resource_id=page)=1
 ) THEN RETURN NULL; END IF;
 -- Never fall back to an older signed message when a new unverified event is present.
 SELECT x.* INTO i FROM public.conversation_messages x WHERE x.workspace_id=p_workspace AND x.conversation_id=c.id AND x.direction='incoming' ORDER BY x.sent_at DESC NULLS FIRST,x.created_at DESC NULLS FIRST,x.id DESC LIMIT 1;
 IF NOT FOUND OR i.contact_id IS DISTINCT FROM c.contact_id OR i.sent_at IS NULL OR i.created_at IS NULL OR i.sent_at>statement_timestamp() OR i.created_at>statement_timestamp()
 OR i.message_type::text<>'text' OR i.external_message_id IS NULL OR i.body IS NULL OR left(i.external_message_id,length(page)+1)<>page||':' OR length(i.external_message_id)<=length(page)+1
 OR NOT EXISTS(SELECT 1 FROM public.webhook_receipts r WHERE r.provider='messenger' AND r.page_id=page AND r.status='completed' AND r.external_event_id=i.external_message_id
 AND r.payload->>'page_id'=page AND r.payload#>>'{event,sender,id}'=c.metadata->>'psid' AND r.payload#>>'{event,recipient,id}'=page AND r.payload#>>'{event,message,mid}'=substring(i.external_message_id from length(page)+2)
 AND r.payload#>>'{event,message,text}'=i.body AND coalesce(r.payload#>>'{event,message,is_echo}','false')='false') THEN RETURN NULL;END IF;
 SELECT EXISTS(SELECT 1 FROM public.ai_agent_conversations h WHERE h.workspace_id=p_workspace AND h.conversation_id=c.id AND h.human_takeover) INTO takeover;
 -- Legacy G&C takeover table exists in existing installations, but may not yet be on a clean tenant.
 IF to_regclass('public.cl360_gc_messenger_takeovers') IS NOT NULL THEN
 EXECUTE 'SELECT EXISTS(SELECT 1 FROM public.cl360_gc_messenger_takeovers WHERE workspace_id=$1 AND conversation_id=$2)' INTO g_takeover USING p_workspace,c.id;
 END IF;
 IF to_regclass('cl360_saas_private.official_messenger_takeovers') IS NOT NULL THEN
 EXECUTE 'SELECT EXISTS(SELECT 1 FROM cl360_saas_private.official_messenger_takeovers WHERE workspace_id=$1 AND conversation_id=$2)' INTO t_pending USING p_workspace,c.id;
 g_takeover:=g_takeover OR t_pending;
 END IF;
 IF takeover OR g_takeover THEN RETURN NULL; END IF;
 -- An explicit opt-out in a retained signed message suppresses proposals, not only last message.
 IF EXISTS(SELECT 1 FROM public.conversation_messages h JOIN public.webhook_receipts r ON r.provider='messenger' AND r.page_id=page AND r.status='completed' AND r.external_event_id=h.external_message_id
 WHERE h.workspace_id=p_workspace AND h.conversation_id=c.id AND h.direction='incoming' AND r.payload#>>'{event,sender,id}'=c.metadata->>'psid' AND r.payload#>>'{event,recipient,id}'=page AND r.payload#>>'{event,message,text}'=h.body
 AND btrim(regexp_replace(translate(lower(h.body),'áéíóúü','aeiouu'),'[^a-z0-9]+',' ','g')) ~ '^(stop|alto|baja|unsubscribe)( por favor)?$|(^| )(no (me )?(contacten|contactes|escriban|escribas|respondan|respondas|manden mensajes)|no quiero mas mensajes|quiero darme de baja)( |$)') THEN RETURN NULL; END IF;
 -- Same timestamps are ambiguous; protect against duplicate outreach, including noncanonical outgoing.
 SELECT EXISTS(SELECT 1 FROM public.conversation_messages h WHERE h.workspace_id=p_workspace AND h.conversation_id=c.id AND h.direction='outgoing'
 AND (h.sent_at IS NULL OR h.sent_at>=i.sent_at OR h.created_at>=i.created_at)
 AND h.status::text IN ('sent','delivered','read')) INTO answered;
 IF answered THEN RETURN NULL; END IF;
 SELECT EXISTS(SELECT 1 FROM public.cl360_saas_messenger_send_claims h WHERE h.workspace_id=p_workspace AND h.conversation_id=c.id AND h.completed_at IS NULL)
 OR EXISTS(SELECT 1 FROM public.conversation_messages h WHERE h.workspace_id=p_workspace AND h.conversation_id=c.id AND h.direction='outgoing'
 AND (h.sent_at IS NULL OR h.sent_at>=i.sent_at OR h.created_at>=i.created_at)) INTO pending;
 -- Known automated lanes and unresolved outcomes must not look like a new ordinary task.
 FOREACH t_name IN ARRAY ARRAY['public.ai_auto_reply_jobs','public.cl360_gc_thay_jobs','public.cl360_gc_thay_faq_jobs','cl360_saas_private.official_thay_jobs'] LOOP
 IF to_regclass(t_name) IS NOT NULL THEN
  -- Known verified workspace/conversation/status columns use indexes. Source keys
  -- are checked strictly; optional future lane remains an explicit integration dependency.
  EXECUTE 'SELECT EXISTS(SELECT 1 FROM '||to_regclass(t_name)::text||' t WHERE t.workspace_id=$1 AND t.conversation_id=$2 AND t.status::text IN (''queued'',''processing'',''sending'',''review'',''failed'') AND (to_jsonb(t)->>''incoming_id''=$3 OR to_jsonb(t)->>''incoming_message_id'' IN ($4,$5) OR to_jsonb(t)->>''event_id''=$4))'
   INTO t_pending USING p_workspace,c.id,i.id::text,i.external_message_id,substring(i.external_message_id from length(page)+2);
  pending:=pending OR t_pending;
 END IF;
 END LOOP;
 status_value:=CASE WHEN pending THEN 'review' WHEN i.sent_at<=statement_timestamp()-interval '24 hours' THEN 'expired'
 WHEN greatest(i.created_at,i.sent_at)>statement_timestamp()-interval '60 seconds' THEN 'waiting' ELSE 'urgent' END;
 IF EXISTS(SELECT 1 FROM cl360_saas_private.messenger_followup_review r WHERE r.workspace_id=p_workspace AND r.conversation_id=c.id AND r.source_id=i.id AND r.cancelled_at IS NOT NULL) THEN RETURN NULL; END IF;
 SELECT EXISTS(SELECT 1 FROM cl360_saas_private.messenger_followup_review r WHERE r.workspace_id=p_workspace AND r.conversation_id=c.id AND r.source_id=i.id AND r.recruiter_id=actor) INTO has_proposal;
 RETURN jsonb_build_object('conversation_id',c.id,'source_id',i.id,'received_at',greatest(i.sent_at,i.created_at),'state',status_value,
 'proposal_recorded',has_proposal AND status_value='urgent','dispatch_enabled',false);
END $$;
REVOKE ALL ON FUNCTION cl360_saas_private.messenger_followup_snapshot(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION cl360_saas_private.messenger_followup_review_list(p_workspace uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid(); item record; j jsonb; result jsonb:='[]'::jsonb;
BEGIN
 IF actor IS NULL OR cl360_saas_private.caller_recruitment_role(p_workspace) IS DISTINCT FROM 'recruiter' THEN RAISE EXCEPTION 'followup_unavailable' USING ERRCODE='42501'; END IF;
 FOR item IN SELECT c.id FROM public.conversations c JOIN public.cl360_saas_messenger_thread_access a ON a.workspace_id=c.workspace_id AND a.conversation_id=c.id AND a.enabled
 WHERE c.workspace_id=p_workspace AND c.assigned_user_id=actor AND c.channel='messenger' AND c.status::text IN ('new','open','pending')
 ORDER BY c.last_message_at DESC NULLS LAST,c.id LIMIT 300 LOOP
 j:=cl360_saas_private.messenger_followup_snapshot(p_workspace,item.id);
 IF j IS NOT NULL THEN result:=result||jsonb_build_array(j-'source_id');END IF;
 END LOOP;
 RETURN jsonb_build_object('workspace_id',p_workspace,'recruiter_id',actor,'dispatch_enabled',false,'states',result);
END $$;
CREATE OR REPLACE FUNCTION cl360_saas_private.messenger_followup_review_propose(p_workspace uuid,p_conversation uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid();j jsonb;
BEGIN
 IF actor IS NULL OR cl360_saas_private.caller_recruitment_role(p_workspace) IS DISTINCT FROM 'recruiter' THEN RAISE EXCEPTION 'followup_unavailable' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.conversations c JOIN public.cl360_saas_messenger_thread_access a ON a.workspace_id=c.workspace_id AND a.conversation_id=c.id AND a.enabled WHERE c.workspace_id=p_workspace AND c.id=p_conversation AND c.assigned_user_id=actor AND c.channel='messenger' FOR UPDATE OF c;
 IF NOT FOUND THEN RETURN NULL;END IF;
 j:=cl360_saas_private.messenger_followup_snapshot(p_workspace,p_conversation);
 IF j IS NULL OR j->>'state'<>'urgent' THEN RETURN NULL;END IF;
 INSERT INTO cl360_saas_private.messenger_followup_review(workspace_id,conversation_id,source_id,recruiter_id)
 VALUES(p_workspace,p_conversation,(j->>'source_id')::uuid,actor) ON CONFLICT DO NOTHING;
 -- A proposal follows its original recruiter. Reassignment doesn't revive it.
 IF NOT EXISTS(SELECT 1 FROM cl360_saas_private.messenger_followup_review x WHERE x.workspace_id=p_workspace AND x.conversation_id=p_conversation AND x.source_id=(j->>'source_id')::uuid AND x.recruiter_id=actor AND x.cancelled_at IS NULL) THEN RETURN NULL;END IF;
 RETURN jsonb_build_object('conversation_id',p_conversation,'proposal_recorded',true,'dispatch_enabled',false);
END $$;
REVOKE ALL ON FUNCTION cl360_saas_private.messenger_followup_review_list(uuid),cl360_saas_private.messenger_followup_review_propose(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION cl360_saas_private.messenger_followup_review_list(uuid),cl360_saas_private.messenger_followup_review_propose(uuid,uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.cl360_saas_messenger_followup_review(p_workspace uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT cl360_saas_private.messenger_followup_review_list(p_workspace)
$$;
CREATE OR REPLACE FUNCTION public.cl360_saas_messenger_followup_propose(p_workspace uuid,p_conversation uuid)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 SELECT cl360_saas_private.messenger_followup_review_propose(p_workspace,p_conversation)
$$;
REVOKE ALL ON FUNCTION public.cl360_saas_messenger_followup_review(uuid),public.cl360_saas_messenger_followup_propose(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cl360_saas_messenger_followup_review(uuid),public.cl360_saas_messenger_followup_propose(uuid,uuid) TO authenticated;
COMMIT;
