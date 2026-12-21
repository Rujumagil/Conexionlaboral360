-- G&C previous web channel only. Explicitly assigned candidates and opted-in live chat.
begin;
create or replace function public.cl360_web_my_threads()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a uuid:=auth.uid(); w uuid:='c7ab2a78-08e0-4a29-8a3b-fadaf244002f';
begin
 if a is null or not exists(select 1 from public.workspace_members m where m.workspace_id=w and m.user_id=a and m.status='active' and m.role in ('owner','admin','manager','sales','support'))
 then raise exception 'web_inbox_access_denied' using errcode='42501';end if;
 return (select coalesce(jsonb_agg(to_jsonb(p) order by p.last_message_at desc,p.id),'[]'::jsonb) from (
 select t.id,c.full_name,c.job_slug,coalesce(j.title,c.job_slug) as job_title,t.status,t.handler_id,c.assigned_user_id,t.last_message_at,
  (t.browser_transcript_saved_at is not null) as transcript_shared,
  (select left(m.body,160) from public.cl360_chat_messages m
   where m.workspace_id=w and m.conversation_id=t.id and m.visibility='candidate' and m.source in ('candidate','staff')
   order by m.created_at desc,m.id desc limit 1) as last_message_preview
 from public.cl360_conversations t join public.cl360_candidates c on c.id=t.candidate_id and c.workspace_id=w
 left join public.cl360_jobs j on j.workspace_id=w and j.slug=c.job_slug
 where t.workspace_id=w and c.assigned_user_id=a and (t.handler_id is null or t.handler_id=a)
 and t.live_chat_enabled and t.fly_session_hash is not null and c.consent_at is not null
 and c.last_submitted_at>=now()-interval '30 days'
 order by t.last_message_at desc,t.id limit 150
 ) p);
end $$;

create function public.cl360_web_my_history(p_conversation uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a uuid:=auth.uid(); w uuid:='c7ab2a78-08e0-4a29-8a3b-fadaf244002f'; archived boolean;
begin
 if a is null or not exists(select 1 from public.workspace_members m where m.workspace_id=w and m.user_id=a and m.status='active' and m.role in ('owner','admin','manager','sales','support'))
 then raise exception 'web_inbox_access_denied' using errcode='42501';end if;
 select t.browser_transcript_saved_at is not null into archived
 from public.cl360_conversations t join public.cl360_candidates c on c.id=t.candidate_id and c.workspace_id=w
 where t.workspace_id=w and t.id=p_conversation and c.assigned_user_id=a and (t.handler_id is null or t.handler_id=a)
 and t.live_chat_enabled and t.fly_session_hash is not null and c.consent_at is not null and c.last_submitted_at>=now()-interval '30 days';
 if not found then raise exception 'web_inbox_access_denied' using errcode='42501';end if;
 return (select coalesce(jsonb_agg(to_jsonb(p) order by p.created_at,p.id),'[]'::jsonb) from (
  select m.id,m.source,m.visibility,m.body,m.created_at from public.cl360_chat_messages m
  where m.workspace_id=w and m.conversation_id=p_conversation and (
  (m.visibility='candidate' and m.source in ('candidate','staff'))
  or (archived and m.visibility='internal' and m.source in ('candidate','fly')))
  order by m.created_at desc,m.id desc limit 150
 ) p);
end $$;

-- Narrow wrapper: lock the current assignment before invoking the existing sender or takeover.
create function public.cl360_web_act_on_my_thread(p_conversation uuid,p_action text,p_body text default null)
returns text language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); w uuid:='c7ab2a78-08e0-4a29-8a3b-fadaf244002f';
begin
 if p_action is null or p_action not in ('take','send') then raise exception 'invalid_web_action' using errcode='22023';end if;
 if a is null or not exists(select 1 from public.workspace_members m where m.workspace_id=w and m.user_id=a and m.status='active' and m.role in ('owner','admin','manager','sales','support'))
 then raise exception 'web_inbox_access_denied' using errcode='42501';end if;
 perform 1 from public.cl360_conversations t join public.cl360_candidates c on c.id=t.candidate_id and c.workspace_id=w
 where t.workspace_id=w and t.id=p_conversation and c.assigned_user_id=a and (t.handler_id is null or t.handler_id=a)
 and t.live_chat_enabled and t.status<>'closed' and t.fly_session_hash is not null and c.consent_at is not null
 and c.last_submitted_at>=now()-interval '30 days' for update of t for share of c;
 if not found then raise exception 'web_inbox_access_denied' using errcode='42501';end if;
 if p_action='take' then return public.cl360_take_conversation(p_conversation,'take');end if;
 return public.cl360_staff_send_candidate_message(p_conversation,p_body)::text;
end $$;

revoke all on function public.cl360_web_my_threads(),public.cl360_web_my_history(uuid),public.cl360_web_act_on_my_thread(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.cl360_web_my_threads(),public.cl360_web_my_history(uuid),public.cl360_web_act_on_my_thread(uuid,text,text) to authenticated;
commit;
