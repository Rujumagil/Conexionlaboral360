-- Phase 1A: isolated SaaS Messenger read model. Additive; no legacy changes.
-- Requires SaaS 1A + 2A and the shared Compas One conversations schema.
-- No activation rows, provisioning, sender, webhook or provider credentials.
begin;
create table if not exists public.cl360_saas_messenger_thread_access (
 workspace_id uuid not null references public.cl360_saas_workspaces(workspace_id) on delete cascade,
 conversation_id uuid not null references public.conversations(id) on delete cascade,
 enabled boolean not null default false,
 primary key(workspace_id,conversation_id)
);
alter table public.cl360_saas_messenger_thread_access enable row level security;
revoke all on public.cl360_saas_messenger_thread_access from public,anon,authenticated,service_role;
-- Only a trusted database operator can enroll a conversation after verifying
-- provider ownership and consent in an isolated pilot. No client write path.

create or replace function cl360_saas_private.messenger_my_inbox(p_workspace uuid,p_conversation uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid(); result jsonb;
begin
 if actor is null or cl360_saas_private.caller_recruitment_role(p_workspace) is distinct from 'recruiter'
 then raise exception 'saas_inbox_unavailable' using errcode='42501'; end if;
 if p_conversation is not null then
   if not exists (
     select 1 from public.conversations c join public.cl360_saas_messenger_thread_access a
       on a.workspace_id=c.workspace_id and a.conversation_id=c.id and a.enabled
     where c.workspace_id=p_workspace and c.id=p_conversation and c.channel='messenger'
       and c.assigned_user_id=actor
   ) then raise exception 'saas_inbox_unavailable' using errcode='42501'; end if;
   select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at,x.id),'[]'::jsonb) into result
   from (
    select m.id,m.direction::text,m.body,m.message_type::text,m.status::text,m.created_at
    from public.conversation_messages m
    join public.conversations c on c.id=m.conversation_id and c.workspace_id=m.workspace_id
    join public.cl360_saas_messenger_thread_access a on a.workspace_id=c.workspace_id and a.conversation_id=c.id and a.enabled
    where c.workspace_id=p_workspace and c.id=p_conversation and c.channel='messenger' and c.assigned_user_id=actor
    order by m.created_at desc,m.id desc limit 150
   ) x;
 else
   select coalesce(jsonb_agg(to_jsonb(x) order by x.last_message_at desc nulls last,x.id),'[]'::jsonb) into result
   from (
     select c.id,c.status::text,c.last_message_at,left(c.last_message_preview,160) as last_message_preview,
       coalesce(nullif(btrim(k.display_name),''),'Contacto de Messenger') as display_name
     from public.conversations c
     join public.cl360_saas_messenger_thread_access a on a.workspace_id=c.workspace_id and a.conversation_id=c.id and a.enabled
     left join public.contacts k on k.id=c.contact_id and k.workspace_id=c.workspace_id
     where c.workspace_id=p_workspace and c.channel='messenger' and c.assigned_user_id=actor
     order by c.last_message_at desc nulls last,c.id limit 300
   ) x;
 end if;
 return result;
end $$;
revoke all on function cl360_saas_private.messenger_my_inbox(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.messenger_my_inbox(uuid,uuid) to authenticated;
create or replace function public.cl360_saas_messenger_my_inbox(p_workspace uuid,p_conversation uuid default null)
returns jsonb language sql stable security invoker set search_path='' as $$
 select cl360_saas_private.messenger_my_inbox(p_workspace,p_conversation)
$$;
revoke all on function public.cl360_saas_messenger_my_inbox(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_messenger_my_inbox(uuid,uuid) to authenticated;
commit;
