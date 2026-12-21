-- Private state for the same consented THAY candidate; never create a second candidate.
create schema if not exists cl360_messages_private;
create table if not exists cl360_messages_private.thay_recruiter_flow (
 candidate_id uuid primary key references public.cl360_candidates(id) on delete cascade,
 workspace_id uuid not null,
 state text not null check(state in ('taken','contacted','scheduled','attended','no_show','hired','closed')),
 revision integer not null default 1,
 taken_by uuid not null,
 taken_at timestamptz not null default now(),
 interview_at timestamptz,
 interview_followup_id uuid,
 updated_at timestamptz not null default now()
);
alter table cl360_messages_private.thay_recruiter_flow enable row level security;
revoke all on cl360_messages_private.thay_recruiter_flow from public,anon,authenticated;

create or replace function public.cl360_thay_my_pipeline()
returns table(candidate_id uuid, full_name text, vacancy text, flow_state text, revision integer, interview_at timestamptz)
language sql stable security definer set search_path = ''
as $flow$
 select c.id,c.full_name,j.title,coalesce(f.state,'online'),coalesce(f.revision,0),f.interview_at
 from public.cl360_candidates c
 join public.cl360_jobs j on j.workspace_id=c.workspace_id and j.slug=c.job_slug
 left join cl360_messages_private.thay_recruiter_flow f on f.workspace_id=c.workspace_id and f.candidate_id=c.id
 where c.workspace_id='c7ab2a78-08e0-4a29-8a3b-fadaf244002f'::uuid
 and c.assigned_user_id=auth.uid() and c.consent_at is not null
 and c.screening_data->>'first_intake_agent'='thay'
 and (f.candidate_id is not null or c.stage='new')
 and exists(select 1 from public.workspace_members m where m.workspace_id=c.workspace_id and m.user_id=auth.uid()
  and m.status='active' and m.role::text in ('owner','admin','manager','sales','support'))
 order by c.created_at desc,c.id
$flow$;

create or replace function public.cl360_thay_advance(p_candidate uuid,p_revision integer,p_action text,p_interview_at timestamptz default null)
returns integer language plpgsql security definer set search_path = ''
as $flow$
declare
 actor uuid:=auth.uid();
 ws constant uuid:='c7ab2a78-08e0-4a29-8a3b-fadaf244002f';
 f cl360_messages_private.thay_recruiter_flow%rowtype;
 c public.cl360_candidates%rowtype;
 state_now text;
 state_next text;
 stage_next text;
 message_note text;
begin
 if actor is null or not exists(select 1 from public.workspace_members m where m.workspace_id=ws and m.user_id=actor and m.status='active'
 and m.role::text in ('owner','admin','manager','sales','support')) then raise exception 'pipeline_unavailable' using errcode='42501'; end if;
 select * into c from public.cl360_candidates p where p.workspace_id=ws and p.id=p_candidate and p.assigned_user_id=actor
 and p.consent_at is not null and p.screening_data->>'first_intake_agent'='thay' for update;
 if not found then raise exception 'pipeline_unavailable' using errcode='42501'; end if;
 select * into f from cl360_messages_private.thay_recruiter_flow where candidate_id=c.id and workspace_id=ws;
 state_now:=coalesce(f.state,'online');
 if p_revision is distinct from coalesce(f.revision,0) then raise exception 'pipeline_changed' using errcode='40001'; end if;
 if state_now='online' and c.stage<>'new' then raise exception 'pipeline_changed' using errcode='40001'; end if;
 if p_action is distinct from 'schedule' and p_interview_at is not null then raise exception 'invalid_interview_date' using errcode='22023'; end if;
 if p_action='take' and state_now='online' then
  insert into cl360_messages_private.thay_recruiter_flow(candidate_id,workspace_id,state,taken_by) values(c.id,ws,'taken',actor);
  insert into public.cl360_events(workspace_id,candidate_id,kind,origin,actor_user_id,note)
  values(ws,c.id,'human_handoff','human',actor,'Caso tomado desde Contacto en línea.');
  return 1;
 elsif p_action='contact' and state_now='taken' then
  state_next:='contacted';stage_next:='contacted';message_note:='Contacto humano confirmado en el pipeline.';
 elsif p_action='schedule' and state_now in ('contacted','scheduled','no_show') then
  if p_interview_at is null or p_interview_at<=now() or p_interview_at>now()+interval '180 days' then raise exception 'invalid_interview_date' using errcode='22023'; end if;
  if state_now='scheduled' then
   update public.cl360_followups set status='cancelled',updated_at=now() where id=f.interview_followup_id and workspace_id=ws and candidate_id=c.id and assigned_user_id=actor and status='pending';
  end if;
  insert into public.cl360_followups(workspace_id,candidate_id,title,due_at,status,assigned_user_id,created_by)
  values(ws,c.id,'Entrevista de reclutamiento',p_interview_at,'pending',actor,actor) returning id into f.interview_followup_id;
  f.interview_at:=p_interview_at;state_next:='scheduled';stage_next:='interview';message_note:='Entrevista programada por la persona reclutadora.';
 elsif p_action in ('attended','no_show') and state_now='scheduled' and f.interview_at<=now() then
  state_next:=p_action;stage_next:=case when p_action='attended' then 'interview' else 'contacted' end;
  message_note:=case when p_action='attended' then 'Asistencia confirmada.' else 'Inasistencia registrada; puede reprogramarse.' end;
  update public.cl360_followups set status='done',updated_at=now() where id=f.interview_followup_id and workspace_id=ws and candidate_id=c.id and assigned_user_id=actor and status='pending';
 elsif p_action='hire' and state_now='attended' then
  state_next:='hired';stage_next:='hired';message_note:='Contratación confirmada manualmente desde el pipeline.';
 elsif p_action='close' and state_now in ('taken','contacted','scheduled','attended','no_show') then
  state_next:='closed';stage_next:='archived';message_note:='Caso cerrado sin avanzar por la persona reclutadora.';
  update public.cl360_followups set status='cancelled',updated_at=now() where id=f.interview_followup_id and workspace_id=ws and candidate_id=c.id and assigned_user_id=actor and status='pending';
 else raise exception 'invalid_pipeline_transition' using errcode='22023';
 end if;
 update cl360_messages_private.thay_recruiter_flow set state=state_next,revision=f.revision+1,updated_at=now(),interview_at=f.interview_at,
 interview_followup_id=f.interview_followup_id where workspace_id=ws and candidate_id=c.id;
 update public.cl360_candidates set stage=stage_next, updated_at=now(),
 last_contact_at=case when p_action='contact' then now() else last_contact_at end where workspace_id=ws and id=c.id;
 insert into public.cl360_events(workspace_id,candidate_id,kind,origin,actor_user_id,note)
 values(ws,c.id,case when p_action='contact' then 'contact' else 'stage_change' end,'human',actor,message_note);
 return f.revision+1;
end;
$flow$;
revoke all on function public.cl360_thay_my_pipeline() from public,anon,authenticated;
revoke all on function public.cl360_thay_advance(uuid,integer,text,timestamptz) from public,anon,authenticated;
grant execute on function public.cl360_thay_my_pipeline() to authenticated;
grant execute on function public.cl360_thay_advance(uuid,integer,text,timestamptz) to authenticated;
