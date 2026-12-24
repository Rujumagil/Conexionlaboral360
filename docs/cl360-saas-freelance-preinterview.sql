-- Phase 3, durable server-owned guided web interview for the existing freelance route.
-- Candidate only; gate is closed. No candidate rows seeded, no new outbound dispatch.
begin;
create table cl360_saas_private.freelance_interview_gate (
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default false,
 notice_digest text check(notice_digest ~ '^[a-f0-9]{64}$'),
 expires_at timestamptz,
 pilot_refs text[] not null default array[]::text[],
 invite_digest bytea check(octet_length(invite_digest)=32),
 last_pruned_at timestamptz,
 check(cardinality(pilot_refs)<=2),
 check(not enabled or (notice_digest is not null and expires_at is not null and invite_digest is not null and cardinality(pilot_refs)>0 and last_pruned_at is not null))
);
insert into cl360_saas_private.freelance_interview_gate(singleton) values(true);
create table cl360_saas_private.freelance_interview_sessions (
 id uuid primary key default gen_random_uuid(),
 token_digest bytea not null unique check(octet_length(token_digest)=32),
 ref text not null check(ref ~ '^ET-[0-9]{3}$'),
 workspace_id uuid not null, vacancy_id uuid not null, recruiter_id uuid not null,
 listing_digest bytea not null check(octet_length(listing_digest)=32),
 pilot_digest bytea not null check(octet_length(pilot_digest)=32),
 notice_version text not null check(notice_version='eterni-freelance-web-v1'),
 interview_notice_version text not null default 'eterni-freelance-interview-v2' check(interview_notice_version='eterni-freelance-interview-v2'),
 notice_digest text not null check(notice_digest ~ '^[a-f0-9]{64}$'),
 started_at timestamptz not null default statement_timestamp(),
 expires_at timestamptz not null,
 revision int not null default 1 check(revision between 1 and 16),
 status text not null default 'orientation' check(status in ('orientation','consent_pending','questions','await_contact','complete','withdrawn','handoff')),
 consent_at timestamptz,
 answers jsonb not null default '{}'::jsonb check(jsonb_typeof(answers)='object' and octet_length(answers::text)<=450),
 receipt_id uuid unique references cl360_saas_private.eterni_web_queue(id) on delete cascade,
 completed_at timestamptz,
 revoked_at timestamptz,
 check(expires_at>started_at and expires_at<=started_at+interval '24 hours'),
 check(status not in ('questions','await_contact','complete') or consent_at is not null),
 check(status<>'complete' or (receipt_id=id and completed_at is not null)),
 check(revoked_at is null or (status='withdrawn' and answers='{}'::jsonb and consent_at is null))
);
-- The canonical receipt remains untouched on withdrawal; ARCO is forwarded only internally.
create table cl360_saas_private.freelance_interview_arco (
 receipt_id uuid primary key, workspace_id uuid not null,vacancy_id uuid not null,recruiter_id uuid not null,
 requested_at timestamptz not null default clock_timestamp(),resolved_at timestamptz,
 check(resolved_at is null or resolved_at>=requested_at)
);
alter table cl360_saas_private.freelance_interview_arco enable row level security;
revoke all on cl360_saas_private.freelance_interview_arco from public,anon,authenticated,service_role;
create index freelance_interview_started on cl360_saas_private.freelance_interview_sessions(started_at);
alter table cl360_saas_private.freelance_interview_gate enable row level security;
alter table cl360_saas_private.freelance_interview_sessions enable row level security;
revoke all on cl360_saas_private.freelance_interview_gate,cl360_saas_private.freelance_interview_sessions from public,anon,authenticated,service_role;

-- These choices match the existing receipt contract; no free-text or health screening.
create function cl360_saas_private.freelance_interview_keys(p_ref text)
returns text[] language sql immutable set search_path='' as $$
 select array['traslado','experiencia','disponibilidad'] ||
 case when p_ref='ET-067' then array['estudios'] else array[]::text[] end ||
 case when p_ref in ('ET-038','ET-067') then array['licencia'] else array[]::text[] end ||
 array['documentacion','cv']
$$;
create function cl360_saas_private.freelance_interview_view(s cl360_saas_private.freelance_interview_sessions)
returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('status',s.status,'revision',s.revision,'ref',s.ref,'expiresAt',s.expires_at,
  'noticeVersion',s.interview_notice_version,'noticeDigest',s.notice_digest,'question',case when s.status='questions' then
   (select k from unnest(cl360_saas_private.freelance_interview_keys(s.ref)) with ordinality x(k,n)
    where not s.answers ? k order by n limit 1) else null end)
$$;
-- Read exact current public listing; a change invalidates the in-progress session.
create function cl360_saas_private.freelance_interview_listing(p_ref text)
returns bytea language sql stable set search_path='' as $$
 select case when count(*)=1 then extensions.digest(convert_to(min(j::text),'UTF8'),'sha256') end
 from jsonb_array_elements(public.cl360_eterni_freelance_public_listings()) j where j->>'ref'=p_ref
$$;

create function public.cl360_freelance_interview_begin(p_ref text,p_invite text,p_notice_digest text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare g cl360_saas_private.freelance_interview_gate%rowtype; r record; s cl360_saas_private.freelance_interview_sessions%rowtype;
  tok text:=encode(extensions.gen_random_bytes(32),'hex'); digest bytea;
begin
 select * into g from cl360_saas_private.freelance_interview_gate where singleton for update;
 if not g.enabled or g.expires_at<=statement_timestamp() or g.expires_at>statement_timestamp()+interval '24 hours' or g.notice_digest is distinct from p_notice_digest
 or g.notice_digest is distinct from 'cba788721eae2c42d5c341ee268491e1a9318e833cd288769aae4f7e1c01b2df'
 or coalesce(p_invite,'') !~ '^[a-f0-9]{64}$' or extensions.digest(convert_to(p_invite,'UTF8'),'sha256') is distinct from g.invite_digest
 or not coalesce(p_ref=any(g.pilot_refs),false) or g.last_pruned_at<statement_timestamp()-interval '26 hours'
 or not exists(select 1 from cl360_saas_private.eterni_web_gate where singleton and enabled)
 or (select count(*) from cl360_saas_private.eterni_web_route(p_ref))<>1 then
  raise exception 'interview_unavailable' using errcode='42501'; end if;
 select * into r from cl360_saas_private.eterni_web_route(p_ref);
 digest:=cl360_saas_private.freelance_interview_listing(p_ref);
 if digest is null then raise exception 'interview_unavailable' using errcode='42501'; end if;
 -- Bounded even if anonymous callers attempt repeated session creation.
 if (select count(*) from cl360_saas_private.freelance_interview_sessions where started_at>statement_timestamp()-interval '1 hour')>=12
 or (select count(*) from cl360_saas_private.freelance_interview_sessions where expires_at>statement_timestamp())>=20 then
  raise exception 'interview_limit' using errcode='54000'; end if;
 insert into cl360_saas_private.freelance_interview_sessions(token_digest,ref,workspace_id,vacancy_id,recruiter_id,listing_digest,pilot_digest,notice_version,notice_digest,expires_at)
 values(extensions.digest(convert_to(tok,'UTF8'),'sha256'),p_ref,r.workspace_id,r.vacancy_id,r.recruiter_id,digest,g.invite_digest,'eterni-freelance-web-v1',g.notice_digest,least(g.expires_at,statement_timestamp()+interval '24 hours'))
 returning * into s;
 return cl360_saas_private.freelance_interview_view(s)||jsonb_build_object('token',tok);
end $$;

create function public.cl360_freelance_interview_step(p_token text,p_expected int,p_action text,p_question text default null,p_value text default null,p_name text default null,p_phone text default null,p_notice_digest text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare g cl360_saas_private.freelance_interview_gate%rowtype; s cl360_saas_private.freelance_interview_sessions%rowtype; q text; k text; normalized jsonb;
begin
 if coalesce(p_token,'') !~ '^[a-f0-9]{64}$' or p_action is null or p_action not in ('read','begin','consent_accept','consent_decline','answer','submit','human','withdraw')
 or (p_action<>'answer' and (p_question is not null or p_value is not null))
 or (p_action<>'submit' and (p_name is not null or p_phone is not null))
 or (p_action<>'consent_accept' and p_notice_digest is not null) then
  raise exception 'invalid_interview_action' using errcode='22023'; end if;
 -- Lock gate before row; single serialization order for begin/step/closure.
 select * into g from cl360_saas_private.freelance_interview_gate where singleton for share;
 select * into s from cl360_saas_private.freelance_interview_sessions where token_digest=extensions.digest(convert_to(p_token,'UTF8'),'sha256') for update;
 if not found then raise exception 'interview_unavailable' using errcode='42501'; end if;
 -- Withdrawal is possible even if a vacancy or gate closed. After submission it invalidates
 -- the interview evidence; the existing privacy channel handles the canonical data request.
 if p_action='withdraw' then
  if s.receipt_id is not null then
   -- serialize against recruiter taking the receipt; never erase a canonical record silently.
   perform 1 from cl360_saas_private.eterni_web_queue where id=s.receipt_id for update;
   insert into cl360_saas_private.freelance_interview_arco(receipt_id,workspace_id,vacancy_id,recruiter_id) values(s.receipt_id,s.workspace_id,s.vacancy_id,s.recruiter_id) on conflict(receipt_id) do nothing;
  end if;
  if s.status<>'withdrawn' then
   update cl360_saas_private.freelance_interview_sessions set status='withdrawn',answers='{}',consent_at=null,revoked_at=statement_timestamp(),revision=revision+1 where id=s.id returning * into s;
  end if;
  return cl360_saas_private.freelance_interview_view(s);
 end if;
 if s.expires_at<=statement_timestamp() or not g.enabled or g.expires_at<=statement_timestamp() or g.expires_at>statement_timestamp()+interval '24 hours' or g.notice_digest is distinct from s.notice_digest
 or g.invite_digest is distinct from s.pilot_digest or not coalesce(s.ref=any(g.pilot_refs),false) or g.last_pruned_at<statement_timestamp()-interval '26 hours'
 or not exists(select 1 from cl360_saas_private.eterni_web_gate where singleton and enabled)
 or (select count(*) from cl360_saas_private.eterni_web_route(s.ref))<>1
 or not exists(select 1 from cl360_saas_private.eterni_web_route(s.ref) x where (x.workspace_id,x.vacancy_id,x.recruiter_id)=(s.workspace_id,s.vacancy_id,s.recruiter_id))
 or cl360_saas_private.freelance_interview_listing(s.ref) is distinct from s.listing_digest then
  raise exception 'interview_unavailable' using errcode='42501'; end if;
 if p_action='read' then return cl360_saas_private.freelance_interview_view(s); end if;
 -- Version mismatch returns current progress without applying stale/replayed intent.
 if p_expected is distinct from s.revision then return cl360_saas_private.freelance_interview_view(s)||jsonb_build_object('stale',true); end if;
 if s.status in ('complete','withdrawn','handoff') then return cl360_saas_private.freelance_interview_view(s); end if;
 if p_action='human' then s.status:='handoff';s.answers:='{}';s.consent_at:=null;
 elsif s.status='orientation' and p_action='begin' then s.status:='consent_pending';
 elsif s.status='consent_pending' and p_action='consent_decline' then s.status:='withdrawn';s.revoked_at:=statement_timestamp();
 elsif s.status='consent_pending' and p_action='consent_accept' then
  if p_notice_digest is distinct from s.notice_digest then raise exception 'notice_mismatch' using errcode='42501';end if;
  s.status:='questions';s.consent_at:=statement_timestamp();
 elsif s.status='questions' and p_action='answer' then
  select x.k into q from unnest(cl360_saas_private.freelance_interview_keys(s.ref)) with ordinality x(k,n) where not s.answers ? x.k order by n limit 1;
  if p_question is distinct from q or p_value is null or not(case q
   when 'traslado' then p_value in ('si','revisar') when 'experiencia' then p_value in ('si','no','comentar')
   when 'disponibilidad' then p_value in ('disponible','confirmar') when 'estudios' then p_value in ('si','revisar')
   when 'licencia' then p_value in ('si','revisar') when 'documentacion' then p_value in ('completa','revisar')
   when 'cv' then p_value in ('si','preparar') else false end) then raise exception 'invalid_interview_answer' using errcode='22023'; end if;
  s.answers:=s.answers||jsonb_build_object(q,p_value);
  if not exists(select 1 from unnest(cl360_saas_private.freelance_interview_keys(s.ref)) x(k) where not s.answers ? x.k) then s.status:='await_contact'; end if;
 elsif s.status='await_contact' and p_action='submit' then
  if s.consent_at is null then raise exception 'consent_required' using errcode='42501'; end if;
  normalized:=s.answers;
  foreach k in array array['estudios','licencia'] loop if not normalized ? k then normalized:=normalized||jsonb_build_object(k,'no_aplica'); end if; end loop;
  -- Existing receipt authority: same transaction, same route, same exact request id.
  perform public.cl360_eterni_web_receive(s.ref,s.id,p_name,p_phone,true,s.notice_version,normalized);
  if not exists(select 1 from cl360_saas_private.eterni_web_queue x where (x.id,x.workspace_id,x.vacancy_id,x.recruiter_id)=(s.id,s.workspace_id,s.vacancy_id,s.recruiter_id) and x.screening=normalized and x.notice_version=s.notice_version and x.received_at>=s.consent_at) then
   -- Existing dedupe may acknowledge another receipt. Never adopt or certify it.
   return cl360_saas_private.freelance_interview_view(s)||jsonb_build_object('reason','existing_intake_review');
  end if;
  s.status:='complete';s.receipt_id:=s.id;s.completed_at:=clock_timestamp();
  -- Canonical receipt owns the typed answers; no duplicate retained screening.
  s.answers:='{}';
 else raise exception 'invalid_interview_transition' using errcode='22023'; end if;
 update cl360_saas_private.freelance_interview_sessions set status=s.status,answers=s.answers,consent_at=s.consent_at,
  receipt_id=s.receipt_id,completed_at=s.completed_at,revoked_at=s.revoked_at,revision=revision+1 where id=s.id returning * into s;
 return cl360_saas_private.freelance_interview_view(s);
end $$;

-- Retention must be connected to an audited daily job before enabling the gate.
create function cl360_saas_private.freelance_interview_prune()
returns void language plpgsql security definer set search_path='' as $$
begin
 -- Gate precedes session locks, matching begin and step.
 update cl360_saas_private.freelance_interview_gate set last_pruned_at=statement_timestamp() where singleton;
 delete from cl360_saas_private.freelance_interview_sessions
 where (receipt_id is null and expires_at<=statement_timestamp())
 or started_at<=statement_timestamp()-interval '30 days';
end $$;

-- Only exact completed receipts linked to current assigned canonical application;
-- requires currently authorized recruiter and the retained receipt, never legacy intake.
create function cl360_saas_private.freelance_interview_evidence(p_workspace uuid,p_application uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid(); a public.cl360_saas_applications%rowtype; evidence jsonb;
begin
 if actor is null or cl360_saas_private.caller_recruitment_role(p_workspace) is distinct from 'recruiter' then
  raise exception 'interview_evidence_unavailable' using errcode='42501'; end if;
 select * into a from public.cl360_saas_applications x where x.workspace_id=p_workspace and x.id=p_application and x.assigned_user_id=actor;
 if not found then raise exception 'interview_evidence_unavailable' using errcode='42501'; end if;
 select jsonb_build_object('completed_at',s.completed_at,'notice_version',s.interview_notice_version)
 into evidence from cl360_saas_private.freelance_interview_sessions s
 join cl360_saas_private.eterni_web_queue q on q.id=s.receipt_id
 where (q.workspace_id,q.application_id,q.vacancy_id,q.recruiter_id,q.id)=(a.workspace_id,a.id,a.vacancy_id,a.created_by,a.request_id)
 and (s.workspace_id,s.vacancy_id,s.recruiter_id)=(q.workspace_id,q.vacancy_id,q.recruiter_id)
 and s.status='complete' and s.revoked_at is null and s.consent_at<=q.received_at and q.received_at<=s.completed_at
 and s.completed_at<=q.taken_at and q.taken_at<=statement_timestamp() and s.started_at>statement_timestamp()-interval '30 days'
 and q.screening is not null and q.notice_version=s.notice_version;
 return jsonb_build_object('application_id',p_application,'preinterview',evidence);
end $$;
create function public.cl360_saas_freelance_interview_evidence(p_workspace uuid,p_application uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select cl360_saas_private.freelance_interview_evidence(p_workspace,p_application)
$$;
revoke all on function cl360_saas_private.freelance_interview_keys(text),cl360_saas_private.freelance_interview_view(cl360_saas_private.freelance_interview_sessions),
 cl360_saas_private.freelance_interview_listing(text),cl360_saas_private.freelance_interview_prune(),
 cl360_saas_private.freelance_interview_evidence(uuid,uuid),public.cl360_saas_freelance_interview_evidence(uuid,uuid),
 public.cl360_freelance_interview_begin(text,text,text),public.cl360_freelance_interview_step(text,int,text,text,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.cl360_freelance_interview_begin(text,text,text),public.cl360_freelance_interview_step(text,int,text,text,text,text,text,text) to service_role;
grant execute on function cl360_saas_private.freelance_interview_evidence(uuid,uuid),public.cl360_saas_freelance_interview_evidence(uuid,uuid) to authenticated;
-- Keep canonical receipts; suppress only revoked F3 receipts from ordinary intake.
create or replace function public.cl360_eterni_web_my(p_workspace uuid,p_vacancy uuid)
returns table(id uuid,name text,received_at timestamptz,screening jsonb,taken boolean)
language sql stable security definer set search_path='' as $$
 select q.id,coalesce(q.name,p.full_name),q.received_at,q.screening,q.taken_at is not null
 from cl360_saas_private.eterni_web_queue q
 join public.cl360_saas_vacancy_recruiters r on (q.workspace_id,q.vacancy_id,q.recruiter_id)=(r.workspace_id,r.vacancy_id,r.user_id)
 join public.cl360_saas_trial_access t on (t.workspace_id,t.user_id)=(r.workspace_id,r.user_id)
 join public.cl360_saas_memberships m on (m.workspace_id,m.user_id)=(r.workspace_id,r.user_id)
 left join public.cl360_saas_applications a on (a.workspace_id,a.id,a.assigned_user_id)=(q.workspace_id,q.application_id,q.recruiter_id)
 left join public.cl360_saas_people p on (p.workspace_id,p.id)=(a.workspace_id,a.person_id)
 where q.workspace_id=p_workspace and q.vacancy_id=p_vacancy and q.recruiter_id=auth.uid()
 and m.role='recruiter' and m.status='active' and r.active and t.revoked_at is null
 and cl360_saas_private.eterni_internal_grant(t.workspace_id,t.user_id,t.internal_granted_at,statement_timestamp())
 and q.screening is not null and q.received_at>now()-interval '30 days'
 and not exists(select 1 from cl360_saas_private.freelance_interview_arco z where z.receipt_id=q.id)
 and (q.taken_at is null or p.id is not null)
 order by (q.taken_at is null) desc,q.received_at desc,q.id limit 40
$$;
create or replace function public.cl360_eterni_web_take(p_workspace uuid,p_vacancy uuid,p_request uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare q cl360_saas_private.eterni_web_queue%rowtype; saved jsonb; new_id uuid; ref text;
begin
 if auth.uid() is null then raise exception 'intake_unavailable' using errcode='42501';end if;
 select i.* into q from cl360_saas_private.eterni_web_queue i where i.id=p_request and i.workspace_id=p_workspace and i.vacancy_id=p_vacancy and i.recruiter_id=auth.uid()
 and i.received_at>now()-interval '30 days' for update;
 if not found or exists(select 1 from cl360_saas_private.freelance_interview_arco z where z.receipt_id=q.id) then raise exception 'intake_unavailable' using errcode='42501';end if;
 select 'ET-'||substring(v.code from 10) into ref from public.cl360_saas_vacancies v where (v.workspace_id,v.id)=(q.workspace_id,q.vacancy_id) and v.code ~ '^SPCE-VAC-[0-9]{3}$';
 if not exists(select 1 from cl360_saas_private.eterni_web_route(ref) r where (r.workspace_id,r.vacancy_id,r.recruiter_id)=(q.workspace_id,q.vacancy_id,q.recruiter_id)) then raise exception 'intake_unavailable' using errcode='42501';end if;
 if q.taken_at is not null then return true;end if;
 saved:=public.cl360_saas_create_linked_application(q.workspace_id,q.id,q.name,q.phone,q.vacancy_id);
 new_id:=(saved->>'id')::uuid;
 if new_id is null or (saved->>'created')::boolean is distinct from true then raise exception 'intake_unavailable' using errcode='42501';end if;
 update cl360_saas_private.eterni_web_queue set application_id=new_id,taken_at=clock_timestamp(),name=null,phone=null where id=q.id;
 return true;
end $$;
create or replace function public.cl360_eterni_web_pending(p_workspace uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('vacancy_id',x.vacancy_id,'pending',x.n) order by x.vacancy_id),'[]'::jsonb)
 from (select q.vacancy_id,count(*) n from cl360_saas_private.eterni_web_queue q
 join public.cl360_saas_vacancy_recruiters r on (q.workspace_id,q.vacancy_id,q.recruiter_id)=(r.workspace_id,r.vacancy_id,r.user_id)
 join public.cl360_saas_trial_access t on (t.workspace_id,t.user_id)=(r.workspace_id,r.user_id)
 join public.cl360_saas_memberships m on (m.workspace_id,m.user_id)=(r.workspace_id,r.user_id)
 where q.workspace_id=p_workspace and q.recruiter_id=auth.uid() and q.taken_at is null
 and not exists(select 1 from cl360_saas_private.freelance_interview_arco z where z.receipt_id=q.id)
 and q.received_at>now()-interval '30 days' and m.role='recruiter' and m.status='active' and r.active and t.revoked_at is null
 and cl360_saas_private.eterni_internal_grant(t.workspace_id,t.user_id,t.internal_granted_at,statement_timestamp())
 group by q.vacancy_id) x
$$;

commit;
