-- Candidate migration: consented legacy Eterni web receipts -> canonical candidate.
-- Closed by default. No grants to API roles, no activation or personal data seeded.
begin;
-- Reject a stale candidate if the existing audited evidence contracts changed.
do $
begin
 if (select count(*) from pg_proc p join pg_namespace n on p.pronamespace=n.oid
 where n.nspname='cl360_saas_private' and ((p.proname='current_intake_evidence' and md5(pg_get_functiondef(p.oid))='780ec454f243b35619a427a0cde5b907')
 or (p.proname='dossier_record' and md5(pg_get_functiondef(p.oid))='4c35cb2ea3839d7d3cbb91522da6d8fb')))<>2
 then raise exception 'eterni_web_auto_evidence_schema_drift';end if;
end $;
create table cl360_saas_private.eterni_web_auto_scope (
 workspace_id uuid not null, vacancy_id uuid not null, recruiter_id uuid not null,
 ref text not null check(ref ~ '^ET-[0-9]{3}$'),
 technical_actor_id uuid not null default gen_random_uuid() unique,
 enabled boolean not null default false, expires_at timestamptz,
 max_registrations integer not null default 10 check(max_registrations between 1 and 100),
 primary key(workspace_id,vacancy_id,recruiter_id),
 foreign key(workspace_id,vacancy_id,recruiter_id) references public.cl360_saas_vacancy_recruiters(workspace_id,vacancy_id,user_id) on delete cascade,
 check(not enabled or expires_at is not null)
);
create table cl360_saas_private.eterni_web_auto_ledger (
 receipt_id uuid primary key references cl360_saas_private.eterni_web_queue(id) on delete cascade,
 workspace_id uuid not null,vacancy_id uuid not null,recruiter_id uuid not null,
 technical_actor_id uuid not null, application_id uuid,
 state text not null check(state in ('registered','possible_duplicate','review')),
 recorded_at timestamptz not null default clock_timestamp(),
 foreign key(workspace_id,application_id) references public.cl360_saas_applications(workspace_id,id) on delete cascade,
 unique(workspace_id,application_id),check((state='registered')=(application_id is not null))
);
alter table cl360_saas_private.eterni_web_auto_scope enable row level security;
alter table cl360_saas_private.eterni_web_auto_ledger enable row level security;
revoke all on cl360_saas_private.eterni_web_auto_scope,cl360_saas_private.eterni_web_auto_ledger from public,anon,authenticated,service_role;

-- Serialize competing human/automatic canonical inserts by vacancy and normalized phone.
create function cl360_saas_private.eterni_web_auto_collision()
returns trigger language plpgsql security definer set search_path='' as $$
declare phone_key text;
begin
 if new.vacancy_id is null then return new; end if;
 if tg_op='UPDATE' and (old.workspace_id,old.vacancy_id,old.person_id) is not distinct from (new.workspace_id,new.vacancy_id,new.person_id) then return new;end if;
 if not exists(select 1 from cl360_saas_private.eterni_web_auto_scope g where (g.workspace_id,g.vacancy_id)=(new.workspace_id,new.vacancy_id)) then return new;end if;
 select right(regexp_replace(coalesce(p.phone,''),'[^0-9]','','g'),10) into phone_key from public.cl360_saas_people p where (p.workspace_id,p.id)=(new.workspace_id,new.person_id);
 if coalesce(char_length(phone_key),0)<>10 then return new;end if;
 perform pg_advisory_xact_lock(hashtextextended(new.workspace_id::text||':'||new.vacancy_id::text||':'||phone_key,0));
 if exists(select 1 from public.cl360_saas_applications a join public.cl360_saas_people p on (p.workspace_id,p.id)=(a.workspace_id,a.person_id)
 where (a.workspace_id,a.vacancy_id)=(new.workspace_id,new.vacancy_id) and a.id<>new.id
 and right(regexp_replace(coalesce(p.phone,''),'[^0-9]','','g'),10)=phone_key
 and (exists(select 1 from cl360_saas_private.eterni_web_auto_scope g where (g.workspace_id,g.vacancy_id)=(new.workspace_id,new.vacancy_id) and g.technical_actor_id=new.created_by)
 or exists(select 1 from cl360_saas_private.eterni_web_auto_ledger l where (l.workspace_id,l.application_id)=(a.workspace_id,a.id) and l.state='registered')))
 then raise exception 'possible_existing_application_review' using errcode='23505'; end if;
 return new;
end $$;
create trigger eterni_web_auto_collision before insert or update of vacancy_id,person_id on public.cl360_saas_applications for each row execute function cl360_saas_private.eterni_web_auto_collision();

-- Private owner-only entry point. Also used for explicit receipt-ID backfill.
-- Only existing consent-validated receipts from receive() qualify; F3 remains separate.
create function cl360_saas_private.eterni_web_auto_register(p_receipt uuid)
returns text language plpgsql security definer set search_path='' as $$
declare q cl360_saas_private.eterni_web_queue%rowtype; g cl360_saas_private.eterni_web_auto_scope%rowtype;
 person uuid; app uuid; v_title text; stamp timestamptz; result text;
begin
 perform 1 from cl360_saas_private.eterni_web_gate where singleton and enabled and notice_version='eterni-freelance-web-v1' for update;
 if not found then return 'closed';end if;
 select * into q from cl360_saas_private.eterni_web_queue where id=p_receipt for update;
 if not found then return 'unavailable';end if;
 select state into result from cl360_saas_private.eterni_web_auto_ledger where receipt_id=q.id;
 if found then return result;end if;
 if q.taken_at is not null or q.application_id is not null then return 'already_taken';end if;
 if q.received_at<=statement_timestamp()-interval '30 days' or q.screening is null or q.dedupe is null or q.notice_version<>'eterni-freelance-web-v1'
 or exists(select 1 from cl360_saas_private.freelance_interview_sessions s where s.id=q.id or s.receipt_id=q.id)
 or exists(select 1 from cl360_saas_private.freelance_interview_arco a where a.receipt_id=q.id)
 then return 'unavailable';end if;
 select * into g from cl360_saas_private.eterni_web_auto_scope s where (s.workspace_id,s.vacancy_id,s.recruiter_id)=(q.workspace_id,q.vacancy_id,q.recruiter_id)
 and s.enabled and s.expires_at>clock_timestamp() for update;
 if not found then return 'closed';end if;
 if exists(select 1 from auth.users u where u.id=g.technical_actor_id) then return 'review';end if;
 if (select count(*) from cl360_saas_private.eterni_web_auto_ledger l where (l.workspace_id,l.vacancy_id,l.recruiter_id,l.technical_actor_id)=(g.workspace_id,g.vacancy_id,g.recruiter_id,g.technical_actor_id) and l.state='registered')>=g.max_registrations then return 'capacity';end if;
 -- Match live routing, including active assignment, workspace, grant and revocation.
 if (select count(*) from cl360_saas_private.eterni_web_route(g.ref))<>1
 or not exists(select 1 from cl360_saas_private.eterni_web_route(g.ref) r where (r.workspace_id,r.vacancy_id,r.recruiter_id)=(q.workspace_id,q.vacancy_id,q.recruiter_id))
 then return 'scope_changed';end if;
 select v.title into v_title from public.cl360_saas_vacancies v
 join public.cl360_saas_vacancy_recruiters r on (r.workspace_id,r.vacancy_id)=(v.workspace_id,v.id)
 join public.cl360_saas_memberships m on (m.workspace_id,m.user_id)=(r.workspace_id,r.user_id)
 join public.workspace_members wm on (wm.workspace_id,wm.user_id)=(r.workspace_id,r.user_id)
 join public.cl360_saas_trial_access t on (t.workspace_id,t.user_id)=(r.workspace_id,r.user_id)
 where (v.workspace_id,v.id,r.user_id)=(q.workspace_id,q.vacancy_id,q.recruiter_id) and v.status='active' and r.active and m.role='recruiter' and m.status='active' and wm.role='viewer' and wm.status='inactive' and t.revoked_at is null
 for share of v,r,m,wm,t;
 if not found then return 'scope_changed';end if;
 if q.phone is null or q.phone !~ '^[0-9]{10}$' or char_length(btrim(coalesce(q.name,''))) not between 3 and 120 then return 'review';end if;
 perform pg_advisory_xact_lock(hashtextextended(q.workspace_id::text||':'||q.vacancy_id::text||':'||q.phone,0));
 if exists(select 1 from public.cl360_saas_applications a join public.cl360_saas_people p on (p.workspace_id,p.id)=(a.workspace_id,a.person_id)
 where (a.workspace_id,a.vacancy_id)=(q.workspace_id,q.vacancy_id) and right(regexp_replace(coalesce(p.phone,''),'[^0-9]','','g'),10)=q.phone)
 or exists(select 1 from public.cl360_saas_applications a where a.workspace_id=q.workspace_id and a.request_id=q.id) then
  result:='possible_duplicate';
 else
  begin
   stamp:=clock_timestamp();
   insert into public.cl360_saas_people(workspace_id,full_name,phone,created_by,created_at)
    values(q.workspace_id,q.name,q.phone,g.technical_actor_id,stamp) returning id into person;
   insert into public.cl360_saas_applications(workspace_id,person_id,assigned_user_id,created_by,request_id,vacancy_label,vacancy_id,stage,version,created_at,updated_at)
    values(q.workspace_id,person,q.recruiter_id,g.technical_actor_id,q.id,v_title,q.vacancy_id,'new',1,stamp,stamp) returning id into app;
   insert into public.cl360_saas_application_events(workspace_id,application_id,actor_user_id,after_stage,version,occurred_at)
    values(q.workspace_id,app,g.technical_actor_id,'new',1,stamp);
   update cl360_saas_private.eterni_web_queue set application_id=app,taken_at=clock_timestamp(),name=null,phone=null where id=q.id;
   result:='registered';
  exception when unique_violation then app:=null;result:='possible_duplicate';
  when others then app:=null;result:='review';
  end;
 end if;
 insert into cl360_saas_private.eterni_web_auto_ledger(receipt_id,workspace_id,vacancy_id,recruiter_id,technical_actor_id,application_id,state)
 values(q.id,q.workspace_id,q.vacancy_id,q.recruiter_id,g.technical_actor_id,app,result);
 return result;
end $$;
create function cl360_saas_private.eterni_web_auto_after_receipt()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 -- An automatic failure must never lose the original intake.
 begin
  perform cl360_saas_private.eterni_web_auto_register(new.id);
 exception when others then
  raise warning 'eterni_web_auto_registration_deferred';
 end;
 return new;
end $$;
create trigger eterni_web_auto_after_receipt after insert on cl360_saas_private.eterni_web_queue
 for each row execute function cl360_saas_private.eterni_web_auto_after_receipt();
revoke all on function cl360_saas_private.eterni_web_auto_collision(),cl360_saas_private.eterni_web_auto_register(uuid),cl360_saas_private.eterni_web_auto_after_receipt() from public,anon,authenticated,service_role;

-- Preserve existing exact provenance and dossier lock checks; only the Eterni branch
-- admits the explicitly registered technical creator. Other origins are unchanged.
CREATE OR REPLACE FUNCTION cl360_saas_private.current_intake_evidence(p_workspace uuid, p_application uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  a public.cl360_saas_applications%rowtype;
  actor uuid:=auth.uid();
  items jsonb;
  n integer;
begin
  if actor is null or cl360_saas_private.caller_recruitment_role(p_workspace) is distinct from 'recruiter' then
    raise exception 'intake_evidence_unavailable' using errcode='42501';
  end if;
  select * into a from public.cl360_saas_applications z
   where z.workspace_id=p_workspace and z.id=p_application and z.assigned_user_id=actor;
  if not found then raise exception 'intake_evidence_unavailable' using errcode='42501'; end if;
  -- A version-1 canonical creation event must be attributable to the actual creator.
  -- Source receipt must still be retained and match the exact request and vacancy.
  with matches as (
    select 'web_qualtia'::text source,q.received_at,q.taken_at,q.notice_version from cl360_saas_private.qual_intake_queue q
      join public.cl360_saas_vacancies v on (v.workspace_id,v.id)=(q.workspace_id,q.vacancy_id)
      where (q.workspace_id,q.application_id,q.vacancy_id,q.recruiter_id,q.id)=(a.workspace_id,a.id,a.vacancy_id,a.created_by,a.request_id)
       and v.code='QUALTIA-PROD' and q.notice_version='qual-intake-v3'
      union all
    select 'web_liverpool',q.received_at,q.taken_at,q.notice_version from cl360_saas_private.lvp_intake_queue q
      join public.cl360_saas_vacancies v on (v.workspace_id,v.id)=(q.workspace_id,q.vacancy_id)
      where (q.workspace_id,q.application_id,q.vacancy_id,q.recruiter_id,q.id)=(a.workspace_id,a.id,a.vacancy_id,a.created_by,a.request_id)
       and v.code='LIVERPOOL-AYUDANTE-CHOFER' and q.notice_version='liverpool-intake-v1'
      union all
    select 'web_freelance',q.received_at,q.taken_at,q.notice_version from cl360_saas_private.eterni_web_queue q
      join public.cl360_saas_vacancies v on (v.workspace_id,v.id)=(q.workspace_id,q.vacancy_id)
      where (q.workspace_id,q.application_id,q.vacancy_id,q.id)=(a.workspace_id,a.id,a.vacancy_id,a.request_id)
       and (q.recruiter_id=a.created_by or exists(select 1 from cl360_saas_private.eterni_web_auto_ledger l
         where (l.receipt_id,l.workspace_id,l.vacancy_id,l.recruiter_id,l.application_id,l.technical_actor_id)
         =(q.id,q.workspace_id,q.vacancy_id,q.recruiter_id,a.id,a.created_by)
         and q.recruiter_id=a.assigned_user_id and l.state='registered'))
       and v.code ~ '^SPCE-VAC-[0-9]{3}$' and q.notice_version='eterni-freelance-web-v1'
       and not exists(select 1 from cl360_saas_private.freelance_interview_arco a_req where a_req.receipt_id=q.id)
  ), verified as (
    select * from matches m where m.received_at>statement_timestamp()-interval '30 days'
      and m.received_at<=a.created_at and m.taken_at>=a.created_at and m.taken_at<=statement_timestamp()
      and exists(select 1 from public.cl360_saas_application_events e
        where e.workspace_id=a.workspace_id and e.application_id=a.id and e.actor_user_id=a.created_by
          and e.version=1 and e.before_stage is null and e.after_stage='new'
          and e.occurred_at>=m.received_at and e.occurred_at<=m.taken_at)
  ) select count(*)::integer,coalesce(jsonb_agg(jsonb_build_object('source',source,'received_at',received_at,
      'recorded_at',taken_at,'notice_version',notice_version,'revoked_at',null) order by taken_at),'[]'::jsonb)
    into n,items from verified;
  -- Ambiguity does not silently become verified evidence. Do not expose receipt ids or answers.
  if n>1 then raise exception 'intake_evidence_ambiguous' using errcode='22023'; end if;
  -- Messenger: a human-confirmed, still-authorized link is evidence of an origin
  -- relationship only. It is never a consent receipt or completed preinterview.
  select items||coalesce(jsonb_agg(jsonb_build_object('source','messenger_link',
        'received_at',x.confirmed_at,'recorded_at',x.confirmed_at,'notice_version',null,'revoked_at',null)),'[]'::jsonb)
    into items from (
      select l.confirmed_at from public.cl360_saas_messenger_application_links l
      join public.conversations c on (c.workspace_id,c.id,c.contact_id)=(l.workspace_id,l.conversation_id,l.contact_id)
      join public.cl360_saas_messenger_thread_access t on (t.workspace_id,t.conversation_id)=(l.workspace_id,l.conversation_id)
      where l.workspace_id=a.workspace_id and l.application_id=a.id and l.confirmed_by=actor
        and l.revoked_at is null and c.assigned_user_id=actor and c.channel='messenger' and t.enabled
        and l.confirmed_at>statement_timestamp()-interval '30 days' and l.confirmed_at<=statement_timestamp()
      order by l.confirmed_at desc limit 1
    ) x;
  return jsonb_build_object('application_id',a.id,'sources',items);
end $function$
;
CREATE OR REPLACE FUNCTION cl360_saas_private.dossier_record(w uuid, a uuid, expected_revision integer, k text, expected_sequence bigint, request uuid, new_state text, method text, confirm boolean)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE actor uuid:=auth.uid(); v uuid; pr cl360_saas_private.dossier_profile; previous cl360_saas_private.dossier_event; current_sequence bigint; result bigint; origin jsonb; kind text; receipt_received timestamptz; receipt_recorded timestamptz; notice text;
BEGIN
 IF actor IS NULL OR confirm IS DISTINCT FROM true OR request IS NULL OR expected_sequence IS NULL OR expected_revision IS NULL OR k IS NULL OR new_state IS NULL OR method IS NULL THEN RAISE EXCEPTION 'invalid evidence'; END IF;
 PERFORM cl360_saas_private.lock_recruiter(w);
 SELECT vacancy_id INTO v FROM public.cl360_saas_applications WHERE workspace_id=w AND id=a AND assigned_user_id=actor AND stage NOT IN ('closed','hired');
 IF v IS NULL THEN RAISE EXCEPTION 'not authorized'; END IF;
 PERFORM 1 FROM public.cl360_saas_vacancies WHERE workspace_id=w AND id=v AND status='active' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'not authorized'; END IF;
 PERFORM 1 FROM public.cl360_saas_vacancy_recruiters WHERE workspace_id=w AND vacancy_id=v AND user_id=actor AND active FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'not authorized'; END IF;
 PERFORM 1 FROM public.cl360_saas_applications WHERE workspace_id=w AND id=a AND vacancy_id=v AND assigned_user_id=actor AND stage NOT IN ('closed','hired') FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'not authorized'; END IF;
 PERFORM 1 FROM public.cl360_saas_applications WHERE workspace_id=w AND id=a AND vacancy_id=v AND assigned_user_id=actor FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'not authorized'; END IF;
 SELECT * INTO pr FROM cl360_saas_private.dossier_profile WHERE workspace_id=w AND vacancy_id=v ORDER BY revision DESC LIMIT 1;
 IF NOT FOUND OR pr.revision<>expected_revision OR NOT (k=ANY(pr.required_keys)) THEN RAISE EXCEPTION 'stale or unconfigured checklist'; END IF;
 origin:=cl360_saas_private.dossier_verified_origin(w,a);
 IF origin IS NULL THEN RAISE EXCEPTION 'valid consented origin needed'; END IF;
 kind:=origin->>'source'; receipt_received:=(origin->>'received_at')::timestamptz; receipt_recorded:=(origin->>'recorded_at')::timestamptz; notice:=origin->>'notice_version';
 -- Lock underlying canonical receipt as well. The exact scope is already validated by PR217.
 CASE kind
 WHEN 'web_qualtia' THEN PERFORM 1 FROM cl360_saas_private.qual_intake_queue q JOIN public.cl360_saas_applications ap ON (ap.workspace_id,ap.id,ap.vacancy_id,ap.created_by,ap.request_id)=(q.workspace_id,q.application_id,q.vacancy_id,q.recruiter_id,q.id) WHERE ap.workspace_id=w AND ap.id=a AND q.notice_version=notice AND q.received_at=receipt_received AND q.taken_at=receipt_recorded FOR SHARE OF q;
 WHEN 'web_liverpool' THEN PERFORM 1 FROM cl360_saas_private.lvp_intake_queue q JOIN public.cl360_saas_applications ap ON (ap.workspace_id,ap.id,ap.vacancy_id,ap.created_by,ap.request_id)=(q.workspace_id,q.application_id,q.vacancy_id,q.recruiter_id,q.id) WHERE ap.workspace_id=w AND ap.id=a AND q.notice_version=notice AND q.received_at=receipt_received AND q.taken_at=receipt_recorded FOR SHARE OF q;
 WHEN 'web_freelance' THEN PERFORM 1 FROM cl360_saas_private.eterni_web_queue q JOIN public.cl360_saas_applications ap ON (ap.workspace_id,ap.id,ap.vacancy_id,ap.request_id)=(q.workspace_id,q.application_id,q.vacancy_id,q.id)
 AND (ap.created_by=q.recruiter_id OR (ap.assigned_user_id=q.recruiter_id AND EXISTS(SELECT 1 FROM cl360_saas_private.eterni_web_auto_ledger l
 WHERE (l.receipt_id,l.workspace_id,l.vacancy_id,l.recruiter_id,l.application_id,l.technical_actor_id)=(q.id,q.workspace_id,q.vacancy_id,q.recruiter_id,ap.id,ap.created_by) AND l.state='registered'))) WHERE ap.workspace_id=w AND ap.id=a AND q.notice_version=notice AND q.received_at=receipt_received AND q.taken_at=receipt_recorded FOR SHARE OF q;
 ELSE RAISE EXCEPTION 'valid consented origin needed'; END CASE;
 IF NOT FOUND THEN RAISE EXCEPTION 'origin no longer available'; END IF;
 SELECT * INTO previous FROM cl360_saas_private.dossier_event WHERE workspace_id=w AND application_id=a AND request_id=request;
 IF FOUND THEN
   IF (previous.revision,previous.criterion,previous.source_kind,previous.source_received_at,previous.source_recorded_at,previous.notice_version,previous.state,previous.review_method,previous.reviewed_by)
    IS DISTINCT FROM (expected_revision,k,kind,receipt_received,receipt_recorded,notice,new_state,method,actor) THEN RAISE EXCEPTION 'request conflict'; END IF;
   RETURN previous.sequence;
 END IF;
 -- Any receipt identity change requires a fresh human review revision.
 IF EXISTS(SELECT 1 FROM cl360_saas_private.dossier_event WHERE workspace_id=w AND application_id=a AND revision=expected_revision AND criterion=k AND (source_kind,source_received_at,source_recorded_at,notice_version) IS DISTINCT FROM (kind,receipt_received,receipt_recorded,notice)) THEN RAISE EXCEPTION 'different evidence source requires new review revision'; END IF;
 SELECT coalesce(max(sequence),0) INTO current_sequence FROM cl360_saas_private.dossier_event WHERE workspace_id=w AND application_id=a AND revision=expected_revision AND criterion=k;
 IF current_sequence<>expected_sequence THEN RAISE EXCEPTION 'stale criterion'; END IF;
 INSERT INTO cl360_saas_private.dossier_event(workspace_id,application_id,vacancy_id,revision,criterion,request_id,source_kind,source_received_at,source_recorded_at,notice_version,state,review_method,reviewed_by,expires_at)
 VALUES(w,a,v,expected_revision,k,request,kind,receipt_received,receipt_recorded,notice,new_state,method,actor,receipt_received+interval '30 days') RETURNING sequence INTO result;
 -- No update to application stage, score, ranking, interview or candidate decision.
 RETURN result;
END $function$
;
commit;
