-- CL360 legacy G y C personal inbox. Install only after its controlled rollout.
-- Does not grant new workspace membership, enable WhatsApp or modify the shared inbox.
begin;
create schema if not exists cl360_messages_private;
revoke all on schema cl360_messages_private from public,anon,authenticated;
grant usage on schema cl360_messages_private to authenticated;
create or replace function cl360_messages_private.messenger_my_inbox(p_conversation uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare ws constant uuid:='c7ab2a78-08e0-4a29-8a3b-fadaf244002f'; actor uuid:=auth.uid(); result jsonb;
begin
 if actor is null or not exists(select 1 from public.workspace_members m join public.workspaces w on w.id=m.workspace_id
    where m.workspace_id=ws and m.user_id=actor and m.status='active' and w.status='active'
      and m.role::text in ('owner','admin','manager','sales','support')) then
  raise exception 'personal_inbox_unavailable' using errcode='42501';
 end if;
 if p_conversation is not null then
  if not exists(select 1 from public.conversations c where c.workspace_id=ws and c.channel='messenger' and c.id=p_conversation and c.assigned_user_id=actor) then
   raise exception 'personal_inbox_unavailable' using errcode='42501';
  end if;
  return public.cl360_messenger_inbox(p_conversation);
 end if;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.last_message_at desc nulls last,x.id),'[]'::jsonb) into result
 from (select c.id,c.status::text,c.assigned_user_id,c.last_message_at,left(c.last_message_preview,160) as last_message_preview,
   coalesce(nullif(btrim(k.display_name),''),nullif(btrim(concat_ws(' ',k.first_name,k.last_name)),''),'Contacto de Facebook') as display_name
  from public.conversations c left join public.contacts k on k.id=c.contact_id and k.workspace_id=ws
  where c.workspace_id=ws and c.channel='messenger' and c.assigned_user_id=actor
  order by c.last_message_at desc nulls last,c.id limit 300) x;
 return result;
end $$;
revoke all on function cl360_messages_private.messenger_my_inbox(uuid) from public,anon,authenticated,service_role;
grant execute on function cl360_messages_private.messenger_my_inbox(uuid) to authenticated;
create or replace function public.cl360_messenger_my_inbox(p_conversation uuid default null)
returns jsonb language sql stable security invoker set search_path='' as $$
 select cl360_messages_private.messenger_my_inbox(p_conversation)
$$;
revoke all on function public.cl360_messenger_my_inbox(uuid) from public,anon,authenticated,service_role;
grant execute on function public.cl360_messenger_my_inbox(uuid) to authenticated;
commit;
