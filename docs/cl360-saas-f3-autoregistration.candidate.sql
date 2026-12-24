-- Candidate: automated registration only after durable, consented F3 receipt.
-- No data seeded, no activation. No auth impersonation; registry supplies an explicit technical actor.
begin;
create table cl360_saas_private.f3_registration_scope (
 workspace_id uuid not null,vacancy_id uuid not null,recruiter_id uuid not null,
 technical_actor_id uuid not null default gen_random_uuid(),
 enabled boolean not null default false,expires_at timestamptz,
 max_registrations int not null default 1 check(max_registrations between 1 and 100),
 primary key(workspace_id,vacancy_id,recruiter_id), unique(technical_actor_id),
 foreign key(workspace_id,vacancy_id,recruiter_id) references public.cl360_saas_vacancy_recruiters(workspace_id,vacancy_id,user_id) on delete cascade,
 check(not enabled or expires_at is not null)
);
create table cl360_saas_private.f3_registration_ledger (
 receipt_id uuid primary key references cl360_saas_private.eterni_web_queue(id) on delete cascade,
 workspace_id uuid not null,vacancy_id uuid not null,recruiter_id uuid not null,
 technical_actor_id uuid not null,application_id uuid,
 state text not null check(state in ('registered','possible_duplicate','scope_changed','review')),
 recorded_at timestamptz not null default clock_timestamp(),
 unique(workspace_id,application_id),
 foreign key(workspace_id,application_id) references public.cl360_saas_applications(workspace_id,id) on delete cascade,
 check((state='registered')=(application_id is not null))
);
alter table cl360_saas_private.f3_registration_scope enable row level security;
alter table cl360_saas_private.f3_registration_ledger enable row level security;
revoke all on cl360_saas_private.f3_registration_scope,cl360_saas_private.f3_registration_ledger from public,anon,authenticated,service_role;
-- Share a duplicate exclusion barrier with existing human linked-application inserts/updates.
-- Existing manual operations outside an active, exact F3 pilot are untouched.
create function cl360_saas_private.f3_application_collision_guard()
returns trigger language plpgsql security definer set search_path='' as $$
declare gate cl360_saas_private.f3_registration_scope%rowtype; phone_key text; duplicate_exists boolean;
begin
 if new.vacancy_id is null or new.assigned_user_id is null then return new;end if;
 if tg_op='UPDATE' and (old.workspace_id,old.vacancy_id,old.assigned_user_id,old.person_id) is not distinct from (new.workspace_id,new.vacancy_id,new.assigned_user_id,new.person_id) then return new;end if;
 select * into gate from cl360_saas_private.f3_registration_scope s where (s.workspace_id,s.vacancy_id,s.recruiter_id)=(new.workspace_id,new.vacancy_id,new.assigned_user_id) and s.enabled and s.expires_at>clock_timestamp() for share;
 if not found then return new;end if;
 select right(regexp_replace(coalesce(p.phone,''),'[^0-9]','','g'),10) into phone_key from public.cl360_saas_people p where (p.workspace_id,p.id)=(new.workspace_id,new.person_id);
 if coalesce(char_length(phone_key),0)<>10 then return new;end if;
 perform pg_advisory_xact_lock(hashtextextended(new.workspace_id::text||':'||new.vacancy_id::text||':'||phone_key,0));
 select exists(select 1 from public.cl360_saas_applications a join public.cl360_saas_people p on (p.workspace_id,p.id)=(a.workspace_id,a.person_id)
 where (a.workspace_id,a.vacancy_id)=(new.workspace_id,new.vacancy_id) and a.id<>new.id
 and right(regexp_replace(coalesce(p.phone,''),'[^0-9]','','g'),10)=phone_key
 and (a.created_by=gate.technical_actor_id or new.created_by=gate.technical_actor_id)) into duplicate_exists;
 if duplicate_exists then raise exception 'possible_existing_application_review' using errcode='23505';end if;
 return new;
end $$;
revoke all on function cl360_saas_private.f3_application_collision_guard() from public,anon,authenticated,service_role;
create trigger f3_application_collision_guard before insert or update of vacancy_id,assigned_user_id,person_id on public.cl360_saas_applications for each row execute function cl360_saas_private.f3_application_collision_guard();

-- Trigger called only by persisted interview completion; not directly callable, no provider or AI.
create function cl360_saas_private.f3_auto_register()
returns trigger language plpgsql security definer set search_path='' as $$
declare gate cl360_saas_private.f3_registration_scope%rowtype; q cl360_saas_private.eterni_web_queue%rowtype; v_title text;
 person uuid; app uuid; occurred timestamptz; result text; digest_norm text;
begin
 if old.status is not distinct from new.status or new.status<>'complete' or new.receipt_id is distinct from new.id
 or new.consent_at is null or new.revoked_at is not null or new.completed_at is null then return new;end if;
 select * into gate from cl360_saas_private.f3_registration_scope s where (s.workspace_id,s.vacancy_id,s.recruiter_id)=(new.workspace_id,new.vacancy_id,new.recruiter_id) and s.enabled and s.expires_at>clock_timestamp() for update;
 if not found then return new;end if;
 if exists(select 1 from auth.users u where u.id=gate.technical_actor_id) then return new;end if; -- never masquerade as a human account
 select * into q from cl360_saas_private.eterni_web_queue i where i.id=new.receipt_id
 and (i.workspace_id,i.vacancy_id,i.recruiter_id)=(new.workspace_id,new.vacancy_id,new.recruiter_id) for update;
 if not found or q.taken_at is not null or q.application_id is not null or q.screening is null or q.notice_version is distinct from new.notice_version
 or q.received_at<new.consent_at or q.received_at>new.completed_at then return new;end if;
 if exists(select 1 from cl360_saas_private.f3_registration_ledger l where l.receipt_id=q.id) then return new;end if;
 if (select count(*) from cl360_saas_private.f3_registration_ledger l where (l.workspace_id,l.vacancy_id,l.recruiter_id,l.technical_actor_id)=(gate.workspace_id,gate.vacancy_id,gate.recruiter_id,gate.technical_actor_id) and l.state='registered')>=gate.max_registrations then return new;end if;
 select v.title into v_title from public.cl360_saas_vacancies v
 join public.cl360_saas_vacancy_recruiters r on (r.workspace_id,r.vacancy_id)=(v.workspace_id,v.id)
 join public.cl360_saas_memberships m on (m.workspace_id,m.user_id)=(r.workspace_id,r.user_id)
 join public.workspace_members wm on (wm.workspace_id,wm.user_id)=(r.workspace_id,r.user_id)
 join public.cl360_saas_trial_access t on (t.workspace_id,t.user_id)=(r.workspace_id,r.user_id)
 where (v.workspace_id,v.id,r.user_id)=(q.workspace_id,q.vacancy_id,q.recruiter_id) and v.status='active' and r.active and m.role='recruiter' and m.status='active' and wm.role='viewer' and wm.status='inactive' and t.revoked_at is null
 for share of v,r,m,wm,t;
 if not found or (select count(*) from cl360_saas_private.eterni_web_route(new.ref))<>1 or not exists(select 1 from cl360_saas_private.eterni_web_route(new.ref) r where (r.workspace_id,r.vacancy_id,r.recruiter_id)=(q.workspace_id,q.vacancy_id,q.recruiter_id)) then
  result:='scope_changed';
 else
  -- This is not identity proof. Potential match goes to review, never a merge.
  digest_norm:=regexp_replace(coalesce(q.phone,''),'[^0-9]','','g');
  if char_length(digest_norm)<>10 or q.name is null then result:='review';
  elsif exists(select 1 from public.cl360_saas_applications a join public.cl360_saas_people p on (p.workspace_id,p.id)=(a.workspace_id,a.person_id)
    where (a.workspace_id,a.vacancy_id)=(q.workspace_id,q.vacancy_id) and right(regexp_replace(coalesce(p.phone,''),'[^0-9]','','g'),10)=digest_norm)
  or exists(select 1 from public.cl360_saas_applications a where a.workspace_id=q.workspace_id and a.request_id=q.id)
  then result:='possible_duplicate';
  else
   -- A technical UUID is explicitly registered; no auth.uid override, no fabricated human action.
   occurred:=clock_timestamp();
   begin
    insert into public.cl360_saas_people(workspace_id,full_name,phone,created_by,created_at)
    values(q.workspace_id,q.name,q.phone,gate.technical_actor_id,occurred) returning id into person;
    insert into public.cl360_saas_applications(workspace_id,person_id,assigned_user_id,created_by,request_id,vacancy_label,vacancy_id,stage,version,created_at,updated_at)
    values(q.workspace_id,person,q.recruiter_id,gate.technical_actor_id,q.id,v_title,q.vacancy_id,'new',1,occurred,occurred) returning id into app;
    insert into public.cl360_saas_application_events(workspace_id,application_id,actor_user_id,after_stage,version,occurred_at)
    values(q.workspace_id,app,gate.technical_actor_id,'new',1,occurred);
    update cl360_saas_private.eterni_web_queue set application_id=app,taken_at=clock_timestamp(),name=null,phone=null where id=q.id;
    result:='registered';
   exception when unique_violation then
    app:=null;result:='possible_duplicate';
   when others then
    -- Subtransaction discards all speculative canonical writes. Preserve original intake.
    app:=null;result:='review';
   end;
  end if;
 end if;
 insert into cl360_saas_private.f3_registration_ledger(receipt_id,workspace_id,vacancy_id,recruiter_id,technical_actor_id,application_id,state)
 values(q.id,q.workspace_id,q.vacancy_id,q.recruiter_id,gate.technical_actor_id,app,result);
 return new;
end $$;
revoke all on function cl360_saas_private.f3_auto_register() from public,anon,authenticated,service_role;
create trigger f3_auto_register_after_completion after update of status on cl360_saas_private.freelance_interview_sessions
 for each row when(new.status='complete' and old.status is distinct from new.status) execute function cl360_saas_private.f3_auto_register();

-- Exact technical actor proof; no disclosure of raw contact, receipt or internal actor ID.
create function cl360_saas_private.f3_registered_evidence(p_workspace uuid,p_application uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a public.cl360_saas_applications%rowtype; result jsonb;
begin
 if auth.uid() is null or cl360_saas_private.caller_recruitment_role(p_workspace) is distinct from 'recruiter' then raise exception 'f3_evidence_unavailable' using errcode='42501';end if;
 select * into a from public.cl360_saas_applications x where (x.workspace_id,x.id,x.assigned_user_id)=(p_workspace,p_application,auth.uid());
 if not found then raise exception 'f3_evidence_unavailable' using errcode='42501';end if;
 select jsonb_build_object('registered_at',l.recorded_at,'completed_at',s.completed_at,'notice_version',s.notice_version,'source','thay_web') into result
 from cl360_saas_private.f3_registration_ledger l join cl360_saas_private.eterni_web_queue q on q.id=l.receipt_id
 join cl360_saas_private.freelance_interview_sessions s on s.receipt_id=q.id
 where (l.workspace_id,l.application_id,l.vacancy_id,l.recruiter_id,l.technical_actor_id,l.receipt_id)=(a.workspace_id,a.id,a.vacancy_id,a.assigned_user_id,a.created_by,a.request_id)
 and l.state='registered' and (q.workspace_id,q.application_id,q.vacancy_id,q.recruiter_id)=(l.workspace_id,l.application_id,l.vacancy_id,l.recruiter_id)
 and (s.workspace_id,s.vacancy_id,s.recruiter_id)=(q.workspace_id,q.vacancy_id,q.recruiter_id)
 and s.status='complete' and s.revoked_at is null and s.consent_at<=q.received_at and q.received_at<=s.completed_at and s.completed_at<=a.created_at
 and q.taken_at>=a.created_at and q.screening is not null and q.notice_version=s.notice_version and s.started_at>statement_timestamp()-interval '30 days'
 and exists(select 1 from public.cl360_saas_application_events e where (e.workspace_id,e.application_id,e.actor_user_id)=(a.workspace_id,a.id,a.created_by) and e.version=1 and e.before_stage is null and e.after_stage='new' and e.occurred_at=a.created_at);
 return jsonb_build_object('application_id',p_application,'automatic_registration',result);
end $$;
create function public.cl360_saas_f3_registered_evidence(p_workspace uuid,p_application uuid)
returns jsonb language sql stable security invoker set search_path='' as $$ select cl360_saas_private.f3_registered_evidence(p_workspace,p_application) $$;
revoke all on function cl360_saas_private.f3_registered_evidence(uuid,uuid),public.cl360_saas_f3_registered_evidence(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.f3_registered_evidence(uuid,uuid),public.cl360_saas_f3_registered_evidence(uuid,uuid) to authenticated;
commit;
