-- Internal, human-confirmed outcomes for owned Messenger conversations.
-- Install this migration before publishing the new Messenger UI.
begin;
-- Starts empty: the same Supabase may host the trial, but never enables all
-- candidates. Each row delegates one conversation to its human owner for a short window.
create table public.cl360_messenger_handoff_pilot (
  conversation_id uuid primary key references public.conversations(id) on delete cascade,
  actor_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  check (expires_at > created_at and expires_at <= created_at + interval '24 hours')
);
alter table public.cl360_messenger_handoff_pilot enable row level security;
revoke all on public.cl360_messenger_handoff_pilot from public,anon,authenticated;

create table public.cl360_messenger_handoff_outcomes (
  conversation_id uuid primary key references public.conversations(id) on delete cascade,
  candidate_id uuid not null references public.cl360_candidates(id) on delete cascade,
  actor_id uuid not null references auth.users(id) on delete cascade,
  outcome text not null check (outcome in ('no_answer','contacted','interview')),
  next_at timestamptz,
  task_id uuid references public.cl360_followups(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.cl360_messenger_handoff_outcomes enable row level security;
revoke all on public.cl360_messenger_handoff_outcomes from public,anon,authenticated;

create function public.cl360_messenger_handoff_outcome(
  p_conversation uuid, p_outcome text default null, p_next_at timestamptz default null,
  p_confirm boolean default false, p_expected_stage text default null, p_expected_updated_at timestamptz default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  ws constant uuid := 'c7ab2a78-08e0-4a29-8a3b-fadaf244002f';
  actor uuid := auth.uid();
  target record;
  previous public.cl360_messenger_handoff_outcomes%rowtype;
  new_stage text;
  task uuid;
  task_title text;
begin
  if actor is null or not exists (
    select 1 from public.workspace_members m join public.workspaces w on w.id=m.workspace_id
    where m.workspace_id=ws and m.user_id=actor and m.status='active' and w.status='active'
      and m.role in ('owner','admin','manager','sales','support')
  ) then raise exception 'access_denied' using errcode='42501'; end if;

  -- Serialize with Tomar control / Volver a Andy and with concurrent submissions.
  perform 1 from public.conversations c
    where c.id=p_conversation and c.workspace_id=ws and c.channel='messenger'
      and c.assigned_user_id=actor and c.status not in ('closed','archived') for update;
  if not found then raise exception 'human_control_required' using errcode='42501'; end if;
  -- Serialize with trial revocation and use the current statement time.
  perform 1 from public.cl360_messenger_handoff_pilot p
    where p.conversation_id=p_conversation and p.actor_id=actor
      and p.expires_at>statement_timestamp() for share;
  if not found then return jsonb_build_object('available',false); end if;
  select c.id,c.stage,c.assigned_user_id into target
  from public.cl360_messenger_candidate_links l join public.cl360_candidates c
    on c.id=l.candidate_id and c.workspace_id=l.workspace_id
  where l.conversation_id=p_conversation and l.workspace_id=ws and c.consent_at is not null
    and c.assigned_user_id=actor for update of c;
  if not found then return jsonb_build_object('available',false); end if;
  select * into previous from public.cl360_messenger_handoff_outcomes o
    where o.conversation_id=p_conversation and o.actor_id=actor and o.candidate_id=target.id;

  if p_outcome is null then
    return jsonb_build_object('available',true,'stage',target.stage,'outcome',previous.outcome,
      'next_at',previous.next_at,'updated_at',previous.updated_at);
  end if;
  if p_confirm is distinct from true or p_outcome not in ('no_answer','contacted','interview') then
    raise exception 'explicit_confirmation_required' using errcode='22023';
  end if;
  if previous.outcome=p_outcome and previous.next_at is not distinct from p_next_at then
    return jsonb_build_object('available',true,'stage',target.stage,'outcome',p_outcome,'next_at',p_next_at);
  end if;
  if p_expected_stage is distinct from target.stage or p_expected_updated_at is distinct from previous.updated_at then
    raise exception 'stale_outcome' using errcode='40001';
  end if;
  if target.stage not in ('new','contacted','screening','interview') then
    raise exception 'stage_requires_crm_review' using errcode='22023';
  end if;
  if target.stage='interview' and (p_outcome<>'interview' or previous.outcome is distinct from 'interview') then
    raise exception 'existing_interview_requires_crm_review' using errcode='22023';
  end if;
  if (p_outcome in ('no_answer','interview') and p_next_at is null)
    or (p_next_at is not null and (p_next_at<=now() or p_next_at>now()+interval '90 days')) then
    raise exception 'invalid_next_date' using errcode='22023';
  end if;

  new_stage := case when p_outcome='interview' then 'interview'
    when p_outcome='contacted' and target.stage='new' then 'contacted' else target.stage end;
  if new_stage<>target.stage then
    perform public.cl360_set_stage(target.id,new_stage);
  end if;
  if p_outcome in ('interview','contacted') then
    update public.cl360_candidates c set last_contact_at=now(),updated_at=now() where c.id=target.id and c.workspace_id=ws;
  end if;

  select f.id into task from public.cl360_followups f
    where f.workspace_id=ws and f.candidate_id=target.id and f.assigned_user_id=actor and f.status='pending'
      and (f.id=previous.task_id or f.title='Revisar postulación recibida por Messenger')
    order by (f.id is not distinct from previous.task_id) desc,f.created_at,f.id limit 1 for update;
  if p_next_at is null then
    if task is not null then update public.cl360_followups set status='done',updated_at=now() where id=task; end if;
    task:=null;
  else
    task_title:=case when p_outcome='interview' then 'Entrevista confirmada · Messenger' else 'Revisar seguimiento · Messenger' end;
    if task is not null then
      update public.cl360_followups set title=task_title,due_at=p_next_at,updated_at=now() where id=task;
    else
      insert into public.cl360_followups(workspace_id,candidate_id,title,due_at,status,assigned_user_id,created_by)
        values(ws,target.id,task_title,p_next_at,'pending',actor,actor) returning id into task;
    end if;
  end if;

  update public.cl360_candidates c set next_followup_at=(
    select min(f.due_at) from public.cl360_followups f
    where f.workspace_id=ws and f.candidate_id=target.id and f.status='pending'
  ),updated_at=now() where c.workspace_id=ws and c.id=target.id;
  insert into public.cl360_messenger_handoff_outcomes(conversation_id,candidate_id,actor_id,outcome,next_at,task_id)
    values(p_conversation,target.id,actor,p_outcome,p_next_at,task)
    on conflict(conversation_id) do update set candidate_id=excluded.candidate_id,actor_id=excluded.actor_id,
      outcome=excluded.outcome,next_at=excluded.next_at,task_id=excluded.task_id,updated_at=now();
  insert into public.cl360_events(workspace_id,candidate_id,kind,origin,actor_user_id,note)
    values(ws,target.id,'note','human',actor,case p_outcome when 'interview' then 'Entrevista de Messenger confirmada por el responsable.'
      when 'contacted' then 'Contacto de Messenger confirmado por el responsable.'
      else 'Responsable confirmó que el candidato de Messenger no respondió.' end);
  return jsonb_build_object('available',true,'stage',new_stage,'outcome',p_outcome,'next_at',p_next_at);
end $$;
revoke all on function public.cl360_messenger_handoff_outcome(uuid,text,timestamptz,boolean,text,timestamptz) from public,anon,authenticated;
grant execute on function public.cl360_messenger_handoff_outcome(uuid,text,timestamptz,boolean,text,timestamptz) to authenticated;
-- Queue for Andy's private panel, not for candidate messages or notifications.
create function public.cl360_messenger_handoff_pending()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  ws constant uuid := 'c7ab2a78-08e0-4a29-8a3b-fadaf244002f';
  actor uuid := auth.uid();
begin
  if actor is null or not exists (
    select 1 from public.workspace_members m join public.workspaces w on w.id=m.workspace_id
    where m.workspace_id=ws and m.user_id=actor and m.status='active' and w.status='active'
      and m.role in ('owner','admin','manager','sales','support')
  ) then raise exception 'access_denied' using errcode='42501'; end if;
  return (select coalesce(jsonb_agg(to_jsonb(q) order by q.next_at nulls first,q.id),'[]'::jsonb)
    from (
      select v.id,c.full_name,o.next_at
      from public.conversations v
      join public.cl360_messenger_candidate_links l on l.workspace_id=v.workspace_id and l.conversation_id=v.id
      join public.cl360_candidates c on c.workspace_id=l.workspace_id and c.id=l.candidate_id
      left join public.cl360_messenger_handoff_outcomes o on o.conversation_id=v.id and o.candidate_id=c.id and o.actor_id=actor
      where v.workspace_id=ws and v.channel='messenger' and v.status not in ('closed','archived') and v.assigned_user_id=actor
        and exists (select 1 from public.cl360_messenger_handoff_pilot p
          where p.conversation_id=v.id and p.actor_id=actor and p.expires_at>statement_timestamp())
        and c.assigned_user_id=actor and c.consent_at is not null and c.stage in ('new','contacted','screening')
        and (o.outcome is null or (o.outcome<>'interview' and o.next_at<=now()))
      order by o.next_at nulls first,v.id limit 10
    ) q);
end $$;
revoke all on function public.cl360_messenger_handoff_pending() from public,anon,authenticated;
grant execute on function public.cl360_messenger_handoff_pending() to authenticated;
commit;
