-- CL360 THAY tenant configuration candidate. No seed, send, or provider token access.
BEGIN;
CREATE TABLE cl360_saas_private.thay_tenant_admin (
 workspace_id uuid NOT NULL, actor_id uuid NOT NULL, enabled boolean NOT NULL DEFAULT false,
 granted_at timestamptz NOT NULL DEFAULT clock_timestamp(), PRIMARY KEY(workspace_id,actor_id)
);
CREATE TABLE cl360_saas_private.thay_tenant_settings (
 workspace_id uuid PRIMARY KEY, connection_id uuid NOT NULL, revision integer NOT NULL CHECK(revision>=1),
 requested_mode text NOT NULL CHECK(requested_mode IN ('paused','automatic')),
 greeting_style text NOT NULL CHECK(greeting_style IN ('professional','friendly')),
 max_turns integer NOT NULL CHECK(max_turns BETWEEN 1 AND 6),
 questions text[] NOT NULL CHECK(cardinality(questions)<=6),
 updated_by uuid NOT NULL, updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE cl360_saas_private.thay_tenant_settings_audit (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL, revision integer NOT NULL,
 actor_id uuid NOT NULL, action text NOT NULL CHECK(action IN ('configure','pause')), occurred_at timestamptz DEFAULT clock_timestamp(),
 UNIQUE(workspace_id,revision)
);
-- An independent operations grant is deliberately not created by a client setting.
CREATE TABLE cl360_saas_private.thay_tenant_runtime (
 workspace_id uuid PRIMARY KEY, connection_id uuid NOT NULL, settings_revision integer NOT NULL,
 verified_at timestamptz NOT NULL, expires_at timestamptz NOT NULL,
 enabled boolean NOT NULL DEFAULT false, max_chats integer NOT NULL CHECK(max_chats BETWEEN 1 AND 30),
 CHECK(expires_at>verified_at AND expires_at<=verified_at+interval '7 days')
);
ALTER TABLE cl360_saas_private.thay_tenant_admin ENABLE ROW LEVEL SECURITY;
ALTER TABLE cl360_saas_private.thay_tenant_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE cl360_saas_private.thay_tenant_settings_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE cl360_saas_private.thay_tenant_runtime ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON cl360_saas_private.thay_tenant_admin,cl360_saas_private.thay_tenant_settings,cl360_saas_private.thay_tenant_settings_audit,cl360_saas_private.thay_tenant_runtime FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION cl360_saas_private.thay_tenant_admin_allowed(p_workspace uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT auth.uid() IS NOT NULL AND cl360_saas_private.caller_recruitment_role(p_workspace)='recruiter'
 AND EXISTS(SELECT 1 FROM cl360_saas_private.thay_tenant_admin g WHERE g.workspace_id=p_workspace AND g.actor_id=auth.uid() AND g.enabled)
$$;
CREATE FUNCTION cl360_saas_private.thay_tenant_connected(p_workspace uuid,p_connection uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.channel_connections c
 JOIN public.messenger_channel_configs cfg ON cfg.workspace_id=c.workspace_id AND cfg.id::text=c.legacy_config_id AND cfg.page_id=c.external_resource_id AND cfg.status='connected'
 WHERE c.workspace_id=p_workspace AND c.id=p_connection AND c.provider='meta_direct' AND c.channel='messenger' AND c.status='connected'
 AND c.ownership_mode='client_owned' AND c.legacy_config_table='messenger_channel_configs'
 AND c.capabilities->>'receive_messages'='true' AND c.capabilities->>'send_messages'='true'
 AND cfg.access_token_secret_id IS NOT NULL
 AND (SELECT count(*) FROM public.channel_connections z WHERE z.provider='meta_direct' AND z.channel='messenger' AND z.external_resource_id=c.external_resource_id)=1)
$$;
-- Read only. No candidate identities, credentials, free-text or dispatch.
CREATE FUNCTION cl360_saas_private.thay_tenant_config_read(p_workspace uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE a uuid:=auth.uid(); s cl360_saas_private.thay_tenant_settings%rowtype; v jsonb; ready boolean;
BEGIN
 IF NOT coalesce(cl360_saas_private.thay_tenant_admin_allowed(p_workspace),false) THEN RAISE EXCEPTION 'unauthorized' USING ERRCODE='42501';END IF;
 SELECT * INTO s FROM cl360_saas_private.thay_tenant_settings WHERE workspace_id=p_workspace;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',coalesce(nullif(c.display_name,''),'Messenger')) order by c.id),'[]'::jsonb) INTO v FROM public.channel_connections c WHERE c.workspace_id=p_workspace AND cl360_saas_private.thay_tenant_connected(p_workspace,c.id);
 ready:=s.revision IS NOT NULL AND s.requested_mode='automatic' AND cl360_saas_private.thay_tenant_connected(p_workspace,s.connection_id)
 AND EXISTS(SELECT 1 FROM cl360_saas_private.thay_tenant_runtime r WHERE r.workspace_id=p_workspace AND r.connection_id=s.connection_id AND r.settings_revision=s.revision AND r.enabled AND statement_timestamp() BETWEEN r.verified_at AND r.expires_at);
 RETURN jsonb_build_object('workspace_id',p_workspace,'actor_id',a,'connections',v,'revision',coalesce(s.revision,0),'connection_id',s.connection_id,
 'requested_mode',coalesce(s.requested_mode,'paused'),'greeting_style',coalesce(s.greeting_style,'professional'),'max_turns',coalesce(s.max_turns,3),'questions',coalesce(to_jsonb(s.questions),'[]'::jsonb),
 'status',CASE WHEN s.revision IS NULL OR s.requested_mode='paused' THEN 'paused' WHEN ready THEN 'verified_config' WHEN NOT cl360_saas_private.thay_tenant_connected(p_workspace,s.connection_id) THEN 'connection_required' ELSE 'verification_required' END,
 'dispatch_enabled',false,'human_handoff',true,'collect_contact',false);
END $$;
-- Revision checks prevent stale settings, and edits invalidate prior verification.
CREATE FUNCTION cl360_saas_private.thay_tenant_config_write(p_workspace uuid,p_connection uuid,p_revision integer,p_mode text,p_style text,p_turns integer,p_questions text[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a uuid:=auth.uid(); s cl360_saas_private.thay_tenant_settings%rowtype; next_revision integer;
BEGIN
 IF NOT coalesce(cl360_saas_private.thay_tenant_admin_allowed(p_workspace),false) THEN RAISE EXCEPTION 'unauthorized' USING ERRCODE='42501';END IF;
 IF p_revision IS NULL OR p_revision<0 OR p_mode IS NULL OR p_mode NOT IN ('paused','automatic') OR p_style IS NULL OR p_style NOT IN ('professional','friendly') OR p_turns IS NULL OR p_turns NOT BETWEEN 1 AND 6 OR p_questions IS NULL OR cardinality(p_questions)>6 OR EXISTS(SELECT 1 FROM unnest(p_questions) q WHERE q IS NULL OR q NOT IN ('vacancy_interest','zone','commute','shift','experience','school_certificate')) OR cardinality(p_questions)<>(SELECT count(DISTINCT q) FROM unnest(p_questions) q) THEN RAISE EXCEPTION 'invalid settings' USING ERRCODE='22023';END IF;
 PERFORM 1 FROM public.cl360_saas_workspaces WHERE workspace_id=p_workspace AND status='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'inactive workspace' USING ERRCODE='42501';END IF;
 IF NOT coalesce(cl360_saas_private.thay_tenant_admin_allowed(p_workspace),false) THEN RAISE EXCEPTION 'unauthorized' USING ERRCODE='42501';END IF;
 SELECT * INTO s FROM cl360_saas_private.thay_tenant_settings WHERE workspace_id=p_workspace;
 IF p_revision<>coalesce(s.revision,0) THEN RAISE EXCEPTION 'stale revision' USING ERRCODE='40001';END IF;
 -- Pausing must work even if the current connection became disconnected.
 IF p_mode='paused' AND s.revision IS NOT NULL AND p_connection=s.connection_id THEN NULL;
 ELSIF NOT coalesce(cl360_saas_private.thay_tenant_connected(p_workspace,p_connection),false) THEN RAISE EXCEPTION 'connection not verified' USING ERRCODE='42501';END IF;
 next_revision:=p_revision+1;
 INSERT INTO cl360_saas_private.thay_tenant_settings(workspace_id,connection_id,revision,requested_mode,greeting_style,max_turns,questions,updated_by) VALUES(p_workspace,p_connection,next_revision,p_mode,p_style,p_turns,p_questions,a)
 ON CONFLICT(workspace_id) DO UPDATE SET connection_id=excluded.connection_id,revision=excluded.revision,requested_mode=excluded.requested_mode,greeting_style=excluded.greeting_style,max_turns=excluded.max_turns,questions=excluded.questions,updated_by=a,updated_at=clock_timestamp();
 INSERT INTO cl360_saas_private.thay_tenant_settings_audit(workspace_id,revision,actor_id,action) VALUES(p_workspace,next_revision,a,CASE WHEN p_mode='paused' THEN 'pause' ELSE 'configure' END);
 RETURN cl360_saas_private.thay_tenant_config_read(p_workspace);
END $$;
CREATE FUNCTION public.cl360_saas_thay_config_read(p_workspace uuid) RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$SELECT cl360_saas_private.thay_tenant_config_read(p_workspace)$$;
CREATE FUNCTION public.cl360_saas_thay_config_write(p_workspace uuid,p_connection uuid,p_revision integer,p_mode text,p_style text,p_turns integer,p_questions text[]) RETURNS jsonb LANGUAGE sql SET search_path='' AS $$SELECT cl360_saas_private.thay_tenant_config_write(p_workspace,p_connection,p_revision,p_mode,p_style,p_turns,p_questions)$$;
REVOKE ALL ON FUNCTION cl360_saas_private.thay_tenant_admin_allowed(uuid),cl360_saas_private.thay_tenant_connected(uuid,uuid),cl360_saas_private.thay_tenant_config_read(uuid),cl360_saas_private.thay_tenant_config_write(uuid,uuid,integer,text,text,integer,text[]),public.cl360_saas_thay_config_read(uuid),public.cl360_saas_thay_config_write(uuid,uuid,integer,text,text,integer,text[]) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION cl360_saas_private.thay_tenant_config_read(uuid),cl360_saas_private.thay_tenant_config_write(uuid,uuid,integer,text,text,integer,text[]),public.cl360_saas_thay_config_read(uuid),public.cl360_saas_thay_config_write(uuid,uuid,integer,text,text,integer,text[]) TO authenticated;
COMMIT;