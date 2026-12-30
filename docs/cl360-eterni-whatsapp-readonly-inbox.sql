-- Read-only inbox migration. Applied in production on 2026-12-30. Do not reapply if already installed.
create function cl360_saas_private.eterni_whatsapp_my_inbox(p_workspace uuid,p_conversation uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare actor uuid:=auth.uid(); result jsonb; connection_id uuid;
begin
 if actor is null or cl360_saas_private.caller_recruitment_role(p_workspace) is distinct from 'recruiter'
 or not exists(select 1 from auth.users u where u.id=actor and lower(u.email)='somos.eterni.mx@gmail.com' and u.email_confirmed_at is not null)
 then raise exception 'wa_inbox_unavailable' using errcode='42501'; end if;
 select cc.id into connection_id from public.channel_connections cc join public.workspaces w on w.id=cc.workspace_id
 where w.id=p_workspace and w.slug='conexion-laboral-360' and w.status='active' and cc.channel='whatsapp' and cc.provider='meta_direct'
 and cc.external_account_id='1706669481108311' and cc.external_resource_id='1530132080188581' and cc.status='connected'
 and cc.capabilities->>'receive_messages'='true';
 if connection_id is null then raise exception 'wa_inbox_unavailable' using errcode='42501'; end if;
 if p_conversation is null then
  select coalesce(jsonb_agg(to_jsonb(x) order by x.last_message_at desc nulls last,x.id),'[]'::jsonb) into result
  from (select c.id,c.status,c.last_message_at,left(c.last_message_preview,160) as last_message_preview,
   coalesce(nullif(btrim(k.display_name),''),'Contacto WhatsApp') as display_name
   from public.conversations c left join public.contacts k on k.id=c.contact_id and k.workspace_id=c.workspace_id
   where c.workspace_id=p_workspace and c.channel='whatsapp' and c.assigned_user_id=actor
   and c.metadata->>'channel_connection_id'=connection_id::text and c.metadata->>'phone_number_id'='1530132080188581'
   order by c.last_message_at desc nulls last,c.id limit 300) x;
 else
  if not exists(select 1 from public.conversations c where c.workspace_id=p_workspace and c.id=p_conversation and c.channel='whatsapp' and c.assigned_user_id=actor
   and c.metadata->>'channel_connection_id'=connection_id::text and c.metadata->>'phone_number_id'='1530132080188581')
  then raise exception 'wa_inbox_unavailable' using errcode='42501'; end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at,x.id),'[]'::jsonb) into result
  from (select m.id,m.direction::text,m.body,m.message_type::text,m.status::text,m.created_at
   from public.conversation_messages m join public.conversations c on c.id=m.conversation_id and c.workspace_id=m.workspace_id
   where c.workspace_id=p_workspace and c.id=p_conversation and c.channel='whatsapp' and c.assigned_user_id=actor
   and c.metadata->>'channel_connection_id'=connection_id::text and c.metadata->>'phone_number_id'='1530132080188581'
   and m.direction in ('incoming','outgoing') order by m.created_at desc,m.id desc limit 150) x;
 end if;
 return result;
end $fn$;
revoke all on function cl360_saas_private.eterni_whatsapp_my_inbox(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.eterni_whatsapp_my_inbox(uuid,uuid) to authenticated;
create function public.cl360_saas_eterni_whatsapp_my_inbox(p_workspace uuid,p_conversation uuid default null)
returns jsonb language sql stable security invoker set search_path='' as $fn$
select cl360_saas_private.eterni_whatsapp_my_inbox(p_workspace,p_conversation)
$fn$;
revoke all on function public.cl360_saas_eterni_whatsapp_my_inbox(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_eterni_whatsapp_my_inbox(uuid,uuid) to authenticated;