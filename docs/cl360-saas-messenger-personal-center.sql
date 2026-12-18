-- CL360 legacy G y C personal inbox. Install only after its controlled rollout.
-- Does not grant new workspace membership, enable WhatsApp or modify the shared inbox.
begin;
create schema if not exists cl360_messages_private;
revoke all on schema cl360_messages_private from public,anon,authenticated;
grant usage on schema cl360_messages_private to authenticated;
-- Separate, revocable read-only assignment. No legacy workspace membership is elevated.
create table if not exists cl360_messages_private.personal_inbox_access (
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 granted_at timestamptz not null default now(),
 primary key (workspace_id,user_id)
);
alter table cl360_messages_private.personal_inbox_access enable row level security;
revoke all on table cl360_messages_private.personal_inbox_access from public,anon,authenticated,service_role;
create or replace function cl360_messages_private.messenger_my_inbox(p_conversation uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare ws constant uuid:='c7ab2a78-08e0-4a29-8a3b-fadaf244002f'; actor uuid:=auth.uid(); result jsonb;
begin
 if actor is null or not exists(select 1 from public.workspaces w where w.id=ws and w.status='active') or not (
    exists(select 1 from public.workspace_members m
      where m.workspace_id=ws and m.user_id=actor and m.status='active'
        and m.role::text in ('owner','admin','manager','sales','support'))
    or exists(select 1 from cl360_messages_private.personal_inbox_access g
      join public.cl360_recruiter_profiles p on p.workspace_id=g.workspace_id and p.user_id=g.user_id
      where g.workspace_id=ws and g.user_id=actor and p.status='active')
 ) then
  raise exception 'personal_inbox_unavailable' using errcode='42501';
 end if;
 if p_conversation is not null then
  if not exists(select 1 from public.conversations c where c.workspace_id=ws and c.channel='messenger' and c.id=p_conversation and c.assigned_user_id=actor) then
   raise exception 'personal_inbox_unavailable' using errcode='42501';
  end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at,x.id),'[]'::jsonb) into result
  from (select m.id,m.direction::text,m.body,m.message_type::text,m.status::text,m.created_at
    from public.conversation_messages m join public.conversations c
      on c.id=m.conversation_id and c.workspace_id=m.workspace_id
    where c.workspace_id=ws and c.channel='messenger' and c.id=p_conversation and c.assigned_user_id=actor
    order by m.created_at desc,m.id desc limit 150) x;
  return result;
 end if;
 select coalesce(jsonb_agg((to_jsonb(x) - 'andy_handoff_reason') || case when x.andy_handoff_reason is null then '{}'::jsonb else jsonb_build_object('andy_handoff_reason',x.andy_handoff_reason) end order by x.last_message_at desc nulls last,x.id),'[]'::jsonb) into result
 from (select c.id,c.status::text,c.assigned_user_id,c.last_message_at,left(c.last_message_preview,160) as last_message_preview,
   case when c.status::text in ('open','pending') and jsonb_typeof(h.marker)='object' then
     case when h.marker - array['version','status','reason'] = '{}'::jsonb
       and h.marker -> 'version' = '1'::jsonb and h.marker ->> 'status' = 'pending_review'
       and h.marker ->> 'reason' in ('human_requested','callback_requested','preinterview_ready','needs_review')
       then h.marker ->> 'reason' end
     end as andy_handoff_reason,
   coalesce(nullif(btrim(k.display_name),''),nullif(btrim(concat_ws(' ',k.first_name,k.last_name)),''),'Contacto de Facebook') as display_name
  from public.conversations c left join public.contacts k on k.id=c.contact_id and k.workspace_id=ws
 cross join lateral (select c.metadata -> 'cl360_andy_handoff' as marker) h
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
