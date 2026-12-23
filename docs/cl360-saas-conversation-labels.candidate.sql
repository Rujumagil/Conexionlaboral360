-- CL360: private, manual workflow labels for the currently enabled Messenger inbox.
-- No access widening, stage changes, provider calls or label provisioning.
begin;
create table if not exists cl360_saas_private.conversation_labels(
 workspace_id uuid not null, conversation_id uuid not null, actor_user_id uuid not null,
 label text check(label is null or label in ('new','contact','followup','interview','hired')),
 version int not null check(version>0),updated_at timestamptz not null default now(),
 primary key(workspace_id,conversation_id,actor_user_id)
);
create table if not exists cl360_saas_private.conversation_label_audit(
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null, conversation_id uuid not null,actor_user_id uuid not null,
 before_label text check(before_label is null or before_label in ('new','contact','followup','interview','hired')),
 after_label text check(after_label is null or after_label in ('new','contact','followup','interview','hired')),
 version int not null check(version>0),occurred_at timestamptz not null default now(),
 unique(workspace_id,conversation_id,actor_user_id,version),
 check(before_label is distinct from after_label)
);
alter table cl360_saas_private.conversation_labels enable row level security;
alter table cl360_saas_private.conversation_label_audit enable row level security;
revoke all on cl360_saas_private.conversation_labels,cl360_saas_private.conversation_label_audit from public,anon,authenticated,service_role;
create or replace function cl360_saas_private.my_conversation_labels(p_workspace uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
 if actor is null or cl360_saas_private.caller_recruitment_role(p_workspace) is distinct from 'recruiter'
 then raise exception 'saas_inbox_unavailable' using errcode='42501'; end if;
 return jsonb_build_object('workspace_id',p_workspace,'recruiter_id',actor,'channel','messenger','labels',
 coalesce((select jsonb_agg(to_jsonb(q) order by q.conversation_id) from (
  select c.id conversation_id,l.label,l.version
  from (select c.id,c.last_message_at from public.conversations c
        join public.cl360_saas_messenger_thread_access a on a.workspace_id=c.workspace_id and a.conversation_id=c.id and a.enabled
        where c.workspace_id=p_workspace and c.channel='messenger' and c.assigned_user_id=actor
        order by c.last_message_at desc nulls last,c.id limit 300) c
  join cl360_saas_private.conversation_labels l on l.workspace_id=p_workspace and l.conversation_id=c.id and l.actor_user_id=actor
 ) q),'[]'::jsonb));
end $$;
create or replace function cl360_saas_private.set_conversation_label(p_workspace uuid,p_conversation uuid,p_expected_version int,p_label text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); prior cl360_saas_private.conversation_labels%rowtype; v int;
begin
 if actor is null or cl360_saas_private.caller_recruitment_role(p_workspace) is distinct from 'recruiter'
 then raise exception 'saas_inbox_unavailable' using errcode='42501';end if;
 if p_expected_version is null or p_expected_version<0 or (p_label is not null and p_label not in ('new','contact','followup','interview','hired'))
 then raise exception 'invalid_label' using errcode='22023';end if;
 perform 1 from public.conversations c join public.cl360_saas_messenger_thread_access a on a.workspace_id=c.workspace_id and a.conversation_id=c.id and a.enabled
 where c.workspace_id=p_workspace and c.id=p_conversation and c.channel='messenger' and c.assigned_user_id=actor for update of c,a;
 if not found or cl360_saas_private.caller_recruitment_role(p_workspace) is distinct from 'recruiter'
 then raise exception 'saas_inbox_unavailable' using errcode='42501';end if;
 select * into prior from cl360_saas_private.conversation_labels where workspace_id=p_workspace and conversation_id=p_conversation and actor_user_id=actor for update;
 v:=coalesce(prior.version,0);
 if v is distinct from p_expected_version then raise exception 'label_version_conflict' using errcode='40001';end if;
 if prior.label is not distinct from p_label then return jsonb_build_object('conversation_id',p_conversation,'label',prior.label,'version',v,'changed',false);end if;
 v:=v+1;
 insert into cl360_saas_private.conversation_labels(workspace_id,conversation_id,actor_user_id,label,version)
 values(p_workspace,p_conversation,actor,p_label,v)
 on conflict(workspace_id,conversation_id,actor_user_id) do update set label=excluded.label,version=excluded.version,updated_at=now();
 insert into cl360_saas_private.conversation_label_audit(workspace_id,conversation_id,actor_user_id,before_label,after_label,version)
 values(p_workspace,p_conversation,actor,prior.label,p_label,v);
 return jsonb_build_object('conversation_id',p_conversation,'label',p_label,'version',v,'changed',true);
end $$;
create or replace function public.cl360_saas_my_conversation_labels(p_workspace uuid)
returns jsonb language sql stable security invoker set search_path='' as $$select cl360_saas_private.my_conversation_labels(p_workspace)$$;
create or replace function public.cl360_saas_set_conversation_label(p_workspace uuid,p_conversation uuid,p_expected_version int,p_label text)
returns jsonb language sql security invoker set search_path='' as $$select cl360_saas_private.set_conversation_label(p_workspace,p_conversation,p_expected_version,p_label)$$;
revoke all on function public.cl360_saas_my_conversation_labels(uuid),public.cl360_saas_set_conversation_label(uuid,uuid,int,text),cl360_saas_private.my_conversation_labels(uuid),cl360_saas_private.set_conversation_label(uuid,uuid,int,text) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_my_conversation_labels(uuid),public.cl360_saas_set_conversation_label(uuid,uuid,int,text),cl360_saas_private.my_conversation_labels(uuid),cl360_saas_private.set_conversation_label(uuid,uuid,int,text) to authenticated;
commit;
