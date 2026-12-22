-- CL360 1C.2a: outbound authorization and one-shot reservation, NO dispatch.
-- Install only in isolated QA after 1A; no scope rows are provisioned.
begin;
create table if not exists public.cl360_saas_messenger_send_pages (
 workspace_id uuid not null references public.cl360_saas_workspaces(workspace_id) on delete cascade,
 page_id text not null unique check(page_id ~ '^[0-9]{1,40}$'),
 enabled boolean not null default false,
 expires_at timestamptz not null,
 primary key(workspace_id,page_id)
);
create table if not exists public.cl360_saas_messenger_send_threads (
 workspace_id uuid not null,
 conversation_id uuid not null,
 page_id text not null,
 contact_id uuid not null,
 enabled boolean not null default false,
 expires_at timestamptz not null,
 primary key(workspace_id,conversation_id),
 foreign key(workspace_id,conversation_id) references public.cl360_saas_messenger_thread_access(workspace_id,conversation_id) on delete cascade,
 foreign key(workspace_id,page_id) references public.cl360_saas_messenger_send_pages(workspace_id,page_id) on delete cascade
);
-- One unresolved claim per conversation. Intentionally no finalize/retry RPC
-- until the provider adapter has receipt and durable history reconciliation.
create table if not exists public.cl360_saas_messenger_send_claims (
 workspace_id uuid not null,
 conversation_id uuid not null,
 request_id uuid not null,
 actor_id uuid not null,
 inbound_id uuid not null,
 created_at timestamptz not null default clock_timestamp(),
 primary key(workspace_id,request_id),
 unique(workspace_id,conversation_id),
 foreign key(workspace_id,conversation_id) references public.cl360_saas_messenger_send_threads(workspace_id,conversation_id) on delete restrict
);
alter table public.cl360_saas_messenger_send_pages enable row level security;
alter table public.cl360_saas_messenger_send_threads enable row level security;
alter table public.cl360_saas_messenger_send_claims enable row level security;
revoke all on public.cl360_saas_messenger_send_pages,public.cl360_saas_messenger_send_threads,public.cl360_saas_messenger_send_claims from public,anon,authenticated,service_role;

-- Server only: p_actor MUST be derived by the Compas One adapter from
-- validated Supabase JWT, never from the request JSON. No credentials returned.
create or replace function public.cl360_saas_messenger_send_target(p_workspace uuid,p_actor uuid,p_conversation uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare t record; m record; v_now timestamptz:=clock_timestamp();
begin
 if p_actor is null or p_workspace is null or p_conversation is null then return null;end if;
 if not exists(select 1 from public.cl360_saas_memberships a
 join public.cl360_saas_workspaces s on s.workspace_id=a.workspace_id
 join public.workspace_members wm on wm.workspace_id=a.workspace_id and wm.user_id=a.user_id
 join public.workspaces w on w.id=a.workspace_id
 join public.organizations o on o.id=w.organization_id
 where a.workspace_id=p_workspace and a.user_id=p_actor and a.role='recruiter'
 and a.status='active' and s.status='active' and wm.status='active' and w.status='active' and o.status='active') then return null;end if;
 select c.id,c.contact_id,c.metadata->>'page_id' as page,c.metadata->>'psid' as recipient into t
 from public.conversations c
 join public.contacts k on k.workspace_id=c.workspace_id and k.id=c.contact_id
 join public.cl360_saas_messenger_thread_access e on e.workspace_id=c.workspace_id and e.conversation_id=c.id and e.enabled
 join public.cl360_saas_messenger_send_threads st on st.workspace_id=c.workspace_id and st.conversation_id=c.id and st.enabled and st.contact_id=c.contact_id
 join public.cl360_saas_messenger_send_pages sp on sp.workspace_id=st.workspace_id and sp.page_id=st.page_id and sp.enabled
 where c.workspace_id=p_workspace and c.id=p_conversation and c.channel='messenger' and c.assigned_user_id=p_actor
 and c.status::text in ('open','pending','human') and st.page_id=c.metadata->>'page_id'
 and c.metadata->>'psid' ~ '^[0-9]{1,40}$'
 and st.expires_at>v_now and st.expires_at<=v_now+interval '24 hours'
 and sp.expires_at>v_now and sp.expires_at<=v_now+interval '24 hours';
 if not found then return null;end if;
 if (select count(*) from public.messenger_channel_configs x where x.workspace_id=p_workspace and x.page_id=t.page)<>1
 or not exists(select 1 from public.messenger_channel_configs x where x.workspace_id=p_workspace and x.page_id=t.page and x.status='connected') then return null;end if;
 if (select count(*) from public.channel_connections x where x.provider='meta_direct' and x.channel='messenger' and x.external_resource_id=t.page)<>1
 or not exists(select 1 from public.channel_connections x where x.provider='meta_direct' and x.channel='messenger' and x.external_resource_id=t.page and x.workspace_id=p_workspace and x.status='connected') then return null;end if;
 if (select count(*) from public.contact_channels x where x.workspace_id=p_workspace and x.contact_id=t.contact_id and x.channel='messenger')<>1
 or not exists(select 1 from public.contact_channels x where x.workspace_id=p_workspace and x.contact_id=t.contact_id and x.channel='messenger' and x.external_id=t.recipient) then return null;end if;
 select x.id,x.contact_id,x.sent_at,x.external_message_id into m from public.conversation_messages x
 where x.workspace_id=p_workspace and x.conversation_id=p_conversation and x.direction::text in ('incoming','in','inbound') and x.sent_at is not null
 order by x.sent_at desc,x.id desc limit 1;
 if not found or m.contact_id is distinct from t.contact_id or m.external_message_id is null
 or left(m.external_message_id,length(t.page)+1)<>t.page||':' or length(m.external_message_id)<=length(t.page)+1
 or m.sent_at>v_now or m.sent_at<=v_now-interval '24 hours' then return null;end if;
 return jsonb_build_object('workspace_id',p_workspace,'conversation_id',t.id,'actor_id',p_actor,
 'contact_id',t.contact_id,'page_id',t.page,'recipient',t.recipient,'inbound_id',m.id,'inbound_at',m.sent_at);
end $$;

-- An independent adapter must recheck send_target after claim AND immediately
-- before dispatch. Any uncertainty leaves reservation blocked. No retry API.
create or replace function public.cl360_saas_messenger_reserve_send(p_workspace uuid,p_actor uuid,p_conversation uuid,p_request uuid,p_expected jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare t jsonb; inserted uuid;
begin
 if p_workspace is null or p_conversation is null or p_request is null or p_actor is null or p_expected is null then return false;end if;
 perform pg_advisory_xact_lock(hashtextextended(p_workspace::text||':'||p_conversation::text,0));
 t:=public.cl360_saas_messenger_send_target(p_workspace,p_actor,p_conversation);
 if t is null or t is distinct from p_expected then return false;end if;
 insert into public.cl360_saas_messenger_send_claims(workspace_id,conversation_id,request_id,actor_id,inbound_id)
 values(p_workspace,p_conversation,p_request,p_actor,(t->>'inbound_id')::uuid)
 on conflict do nothing returning request_id into inserted;
 return inserted is not null;
end $$;
revoke all on function public.cl360_saas_messenger_send_target(uuid,uuid,uuid),public.cl360_saas_messenger_reserve_send(uuid,uuid,uuid,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_messenger_send_target(uuid,uuid,uuid),public.cl360_saas_messenger_reserve_send(uuid,uuid,uuid,uuid,jsonb) to service_role;
commit;
