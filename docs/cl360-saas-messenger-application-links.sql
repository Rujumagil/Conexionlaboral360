-- CL360 Phase 1B: explicitly link an enrolled Messenger thread to an existing
-- SaaS application. Requires 1A and SaaS 2A. No live provider actions.
begin;
create table if not exists public.cl360_saas_messenger_application_links (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null,
 conversation_id uuid not null,
 contact_id uuid not null,
 application_id uuid not null,
 confirmed_by uuid not null,
 confirmed_at timestamptz not null default clock_timestamp(),
 revoked_by uuid,
 revoked_at timestamptz,
 foreign key(workspace_id,conversation_id) references public.cl360_saas_messenger_thread_access(workspace_id,conversation_id) on delete cascade,
 foreign key(workspace_id,application_id) references public.cl360_saas_applications(workspace_id,id) on delete cascade,
 check ((revoked_by is null)=(revoked_at is null))
);
create unique index if not exists cl360_saas_messenger_one_active_link
 on public.cl360_saas_messenger_application_links(workspace_id,conversation_id) where revoked_at is null;
create index if not exists cl360_saas_messenger_link_application
 on public.cl360_saas_messenger_application_links(workspace_id,application_id);
alter table public.cl360_saas_messenger_application_links enable row level security;
revoke all on public.cl360_saas_messenger_application_links from public,anon,authenticated,service_role;

-- The current actor, contact and BOTH assignments must still match.
create or replace function cl360_saas_private.messenger_application_link(p_workspace uuid,p_conversation uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid(); v_id uuid;
begin
 if actor is null or cl360_saas_private.caller_recruitment_role(p_workspace) is distinct from 'recruiter' then
  raise exception 'saas_inbox_unavailable' using errcode='42501';
 end if;
 if not exists (
 select 1 from public.conversations c join public.cl360_saas_messenger_thread_access e
 on e.workspace_id=c.workspace_id and e.conversation_id=c.id and e.enabled
 where c.workspace_id=p_workspace and c.id=p_conversation and c.assigned_user_id=actor and c.channel='messenger'
 ) then raise exception 'saas_inbox_unavailable' using errcode='42501';end if;
 select l.application_id into v_id from public.cl360_saas_messenger_application_links l
 join public.conversations c on c.workspace_id=l.workspace_id and c.id=l.conversation_id and c.contact_id=l.contact_id
 join public.contacts k on k.workspace_id=c.workspace_id and k.id=c.contact_id
 join public.cl360_saas_messenger_thread_access e on e.workspace_id=c.workspace_id and e.conversation_id=c.id and e.enabled
 join public.cl360_saas_applications a on a.workspace_id=l.workspace_id and a.id=l.application_id
 where l.workspace_id=p_workspace and l.conversation_id=p_conversation and l.revoked_at is null
 and c.channel='messenger' and c.assigned_user_id=actor and a.assigned_user_id=actor;
 return jsonb_build_object('application_id',v_id);
end $$;

-- Serializes enrollment/assignment/target and active-link writes. A true
-- confirmation records the recruiter attestation; it is not proof of consent.
create or replace function cl360_saas_private.messenger_application_link_command(p_workspace uuid,p_conversation uuid,p_application uuid,p_action text,p_confirm boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); v_contact uuid; v_link public.cl360_saas_messenger_application_links%rowtype; v_status text;
begin
 perform cl360_saas_private.lock_recruiter(p_workspace);
 if actor is null or cl360_saas_private.caller_recruitment_role(p_workspace) is distinct from 'recruiter' then
  raise exception 'saas_inbox_unavailable' using errcode='42501';
 end if;
 if p_confirm is distinct from true or p_action is null or p_action not in ('link','unlink')
 or p_conversation is null or p_application is null then
  raise exception 'explicit_link_confirmation_required' using errcode='22023';
 end if;
 select c.contact_id,c.status::text into v_contact,v_status
 from public.conversations c
 join public.cl360_saas_messenger_thread_access e on e.workspace_id=c.workspace_id and e.conversation_id=c.id and e.enabled
 join public.contacts k on k.workspace_id=c.workspace_id and k.id=c.contact_id
 where c.workspace_id=p_workspace and c.id=p_conversation and c.channel='messenger' and c.assigned_user_id=actor
 for update of c for share of e,k;
 if not found then raise exception 'saas_inbox_unavailable' using errcode='42501';end if;
 perform 1 from public.cl360_saas_applications a where a.workspace_id=p_workspace and a.id=p_application
 and a.assigned_user_id=actor for share;
 if not found then raise exception 'application_unavailable' using errcode='42501';end if;
 select * into v_link from public.cl360_saas_messenger_application_links
 where workspace_id=p_workspace and conversation_id=p_conversation and revoked_at is null for update;
 if found then
  if v_link.application_id is distinct from p_application or v_link.contact_id is distinct from v_contact then
   raise exception 'link_conflict_review_required' using errcode='23505';
  end if;
  if p_action='link' then return jsonb_build_object('application_id',p_application,'changed',false);end if;
  update public.cl360_saas_messenger_application_links set revoked_by=actor,revoked_at=clock_timestamp() where id=v_link.id;
  return jsonb_build_object('application_id',null,'changed',true);
 end if;
 if p_action='unlink' then return jsonb_build_object('application_id',null,'changed',false);end if;
 if v_status is null or v_status not in ('open','pending') then raise exception 'conversation_not_active' using errcode='22023';end if;
 insert into public.cl360_saas_messenger_application_links(workspace_id,conversation_id,contact_id,application_id,confirmed_by)
 values(p_workspace,p_conversation,v_contact,p_application,actor);
 return jsonb_build_object('application_id',p_application,'changed',true);
end $$;

revoke all on function cl360_saas_private.messenger_application_link(uuid,uuid),cl360_saas_private.messenger_application_link_command(uuid,uuid,uuid,text,boolean) from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.messenger_application_link(uuid,uuid),cl360_saas_private.messenger_application_link_command(uuid,uuid,uuid,text,boolean) to authenticated;
create or replace function public.cl360_saas_messenger_application_link(p_workspace uuid,p_conversation uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select cl360_saas_private.messenger_application_link(p_workspace,p_conversation)
$$;
create or replace function public.cl360_saas_messenger_application_link_command(p_workspace uuid,p_conversation uuid,p_application uuid,p_action text,p_confirm boolean)
returns jsonb language sql security invoker set search_path='' as $$
 select cl360_saas_private.messenger_application_link_command(p_workspace,p_conversation,p_application,p_action,p_confirm)
$$;
revoke all on function public.cl360_saas_messenger_application_link(uuid,uuid),public.cl360_saas_messenger_application_link_command(uuid,uuid,uuid,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_messenger_application_link(uuid,uuid),public.cl360_saas_messenger_application_link_command(uuid,uuid,uuid,text,boolean) to authenticated;
commit;
