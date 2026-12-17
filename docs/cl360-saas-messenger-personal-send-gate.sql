-- Server-side reservation for a manual reply from the personal CL360 inbox.
-- NOT a sender: no network/API calls and no permissions for browser roles.
-- The calling Worker must derive actor from its verified Supabase user session;
-- never forward an actor provided by the browser. Existing window/recipient/consent
-- checks still apply. Only 'reserved' may proceed; do not retry uncertain deliveries.
begin;
create or replace function public.cl360_reserve_personal_messenger_send(p_actor uuid,p_conversation uuid,p_request uuid)
returns text language plpgsql volatile security invoker set search_path='' as $$
declare ws constant uuid:='c7ab2a78-08e0-4a29-8a3b-fadaf244002f'; assigned uuid; inserted uuid;
begin
 if p_actor is null or p_conversation is null or p_request is null then return 'denied'; end if;
 if not exists(select 1 from public.workspace_members m join public.workspaces w on w.id=m.workspace_id
  where m.workspace_id=ws and m.user_id=p_actor and m.status='active' and w.status='active' and m.role::text in ('owner','admin','manager','sales','support')) then
  return 'denied';
 end if;
 -- Lock serializes reservations and ownership changes until this transaction ends.
 select c.assigned_user_id into assigned from public.conversations c
  where c.workspace_id=ws and c.id=p_conversation and c.channel='messenger'
    and c.status::text not in ('closed','archived') for update;
 if not found or assigned is distinct from p_actor then return 'denied'; end if;
 if exists(select 1 from public.cl360_messenger_send_attempts r where r.request_id=p_request) then return 'request_seen'; end if;
 if exists(select 1 from public.cl360_messenger_send_attempts r where r.workspace_id=ws and r.conversation_id=p_conversation and r.status in ('claimed','unconfirmed')) then
  return 'review_pending';
 end if;
 insert into public.cl360_messenger_send_attempts(request_id,workspace_id,conversation_id,sender_user_id,status)
  values(p_request,ws,p_conversation,p_actor,'claimed') on conflict (request_id) do nothing returning request_id into inserted;
 return case when inserted is null then 'request_seen' else 'reserved' end;
end $$;
revoke all on function public.cl360_reserve_personal_messenger_send(uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.cl360_reserve_personal_messenger_send(uuid,uuid,uuid) to service_role;
commit;
