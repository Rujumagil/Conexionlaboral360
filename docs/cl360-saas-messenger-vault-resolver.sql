-- CL360 1C.4c: workspace-qualified access to the existing Messenger Vault.
-- Disposable QA only; no secret creation, updates, provisioning or outbound call.
-- Apply after send authorization, existing Compas One Messenger onboarding
-- and Vault. No changes to legacy token RPCs or G&C configuration.
begin;
create or replace function public.cl360_saas_messenger_page_credential(
 p_workspace uuid,p_actor uuid,p_conversation uuid,p_expected jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare t jsonb; v_token text;
begin
 if p_expected is null then return null;end if;
 t:=public.cl360_saas_messenger_send_target(p_workspace,p_actor,p_conversation);
 if t is null or t is distinct from p_expected then return null;end if;
 -- Require the self-service onboarding registry and configuration to agree,
 -- a unique page and a Vault reference not shared by another configuration.
 select s.decrypted_secret into v_token
 from public.messenger_channel_configs c
 join public.channel_connections r on r.workspace_id=c.workspace_id
   and r.provider='meta_direct' and r.channel='messenger' and r.external_resource_id=c.page_id
   and r.legacy_config_table='messenger_channel_configs' and r.legacy_config_id=c.id::text
 join vault.decrypted_secrets s on s.id=c.access_token_secret_id
 where c.workspace_id=p_workspace and c.page_id=t->>'page_id' and c.status='connected'
 and r.status='connected' and r.ownership_mode='client_owned'
 and r.capabilities @> '{"send_messages":true}'::jsonb
 and s.name='messenger_page_'||p_workspace::text
 and (select count(*) from public.messenger_channel_configs x where x.page_id=c.page_id)=1
 and (select count(*) from public.messenger_channel_configs x where x.access_token_secret_id=c.access_token_secret_id)=1
 and (select count(*) from public.channel_connections x where x.provider='meta_direct' and x.channel='messenger' and x.external_resource_id=c.page_id)=1;
 if not found or v_token is null or length(v_token) not between 1 and 8192
 or v_token collate "C" !~ '^[!-~]+$' then return null;end if;
 -- Recheck authorization immediately before releasing the ephemeral credential
 -- to the trusted adapter. The adapter independently verifies Meta app/page.
 if public.cl360_saas_messenger_send_target(p_workspace,p_actor,p_conversation) is distinct from t then return null;end if;
 return jsonb_build_object('workspaceId',p_workspace,'pageId',t->>'page_id','accessToken',v_token);
end $$;
revoke all on function public.cl360_saas_messenger_page_credential(uuid,uuid,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_messenger_page_credential(uuid,uuid,uuid,jsonb) to service_role;
commit;
