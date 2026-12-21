-- Reference only. Requires docs/cl360-intake-route-policy.sql in isolated tests.
-- Do not install the older #142 publisher alongside this gate. No seed, grants,
-- public wrappers, endpoint, live listing integration or applicant storage.
create table if not exists cl360_saas_private.thay_publication_review (
 workspace_id uuid not null,
 vacancy_id uuid not null,
 notice_version text not null,
 route_ref uuid not null references cl360_saas_private.intake_route_registry(public_ref) on delete restrict,
 reviewed_recipient uuid not null,
 notice_digest text not null check(notice_digest ~ '^[0-9a-f]{64}$'),
 reviewed_at timestamptz,
 web_flow_verified_until timestamptz,
 checked_owner_and_domicile boolean not null default false,
 checked_purpose_and_fields boolean not null default false,
 checked_rights_and_changes boolean not null default false,
 checked_retention_and_contact boolean not null default false,
 checked_exact_handoff boolean not null default false,
 checked_general_location boolean not null default false,
 company_name text not null check(char_length(btrim(company_name)) between 2 and 100),
 job_title text not null check(char_length(btrim(job_title)) between 2 and 120),
 municipality text not null check(char_length(btrim(municipality)) between 2 and 100),
 region text not null check(char_length(btrim(region)) between 2 and 50),
 check((company_name||job_title||municipality||region)!~'[[:cntrl:]<>@]'),
 check((municipality||region)!~'[0-9#:/]'),
 primary key(workspace_id,vacancy_id,notice_version),
 foreign key(workspace_id,vacancy_id,notice_version) references cl360_saas_private.intake_notice_policy(workspace_id,vacancy_id,version) on delete restrict
);
create table if not exists cl360_saas_private.thay_publication_state (
 public_ref uuid primary key references cl360_saas_private.intake_route_registry(public_ref) on delete restrict,
 visible boolean not null default false,
 revision integer not null check(revision>=1),
 actor_user_id uuid not null,
 changed_at timestamptz not null default now()
);
create table if not exists cl360_saas_private.thay_publication_events (
 public_ref uuid not null references cl360_saas_private.thay_publication_state(public_ref) on delete restrict,
 revision integer not null check(revision>=1),
 actor_user_id uuid not null,
 visible boolean not null,
 changed_at timestamptz not null default now(),
 primary key(public_ref,revision)
);
alter table cl360_saas_private.thay_publication_review enable row level security;
alter table cl360_saas_private.thay_publication_state enable row level security;
alter table cl360_saas_private.thay_publication_events enable row level security;
revoke all on cl360_saas_private.thay_publication_review,cl360_saas_private.thay_publication_state,cl360_saas_private.thay_publication_events from public,anon,authenticated,service_role;

create or replace function cl360_saas_private.thay_publication_ready(p_public_ref uuid)
returns table(public_ref uuid,company_name text,job_title text,municipality text,region text)
language sql stable security invoker set search_path=''
as $pub$
 select r.public_ref,x.company_name,x.job_title,x.municipality,x.region
 from cl360_saas_private.intake_route_lookup(p_public_ref::text) r
 join cl360_saas_private.intake_notice_policy n on (n.workspace_id,n.vacancy_id,n.version)=(r.workspace_id,r.vacancy_id,r.notice_version)
 join cl360_saas_private.thay_publication_review x
   on (x.workspace_id,x.vacancy_id,x.notice_version,x.notice_digest)=(r.workspace_id,r.vacancy_id,r.notice_version,r.notice_digest)
 where x.route_ref=r.public_ref and x.reviewed_recipient=r.assigned_user_id
 and x.reviewed_at>=n.approved_at and x.reviewed_at<=now()
 and x.web_flow_verified_until>now()
 and x.checked_owner_and_domicile and x.checked_purpose_and_fields and x.checked_rights_and_changes
 and x.checked_retention_and_contact and x.checked_exact_handoff and x.checked_general_location
$pub$;

-- Reference main entrypoint for an authenticated future wrapper. The caller can
-- only change publication state; neither the contact decision nor notice metadata
-- can be provided or “approved” by this call. Configuration stays operator-side.
create or replace function cl360_saas_private.thay_publication_set(
 p_workspace uuid,p_vacancy uuid,p_revision integer,p_publish boolean
) returns jsonb language plpgsql security invoker set search_path=''
as $pub$
declare
 route_id uuid;
 actor uuid:=auth.uid();
 prior_state cl360_saas_private.thay_publication_state%rowtype;
 next_version integer;
begin
 if actor is null or p_revision is null or p_revision<0 or p_publish is null then
  raise exception 'publication_denied' using errcode='42501';end if;
 select r.public_ref into route_id
 from cl360_saas_private.intake_route_registry r
 join public.cl360_saas_vacancies v on (v.workspace_id,v.id)=(r.workspace_id,r.vacancy_id)
 join public.cl360_saas_vacancy_recruiters a on (a.workspace_id,a.vacancy_id,a.user_id)=(r.workspace_id,r.vacancy_id,r.assigned_user_id)
 join public.cl360_saas_memberships m on (m.workspace_id,m.user_id)=(r.workspace_id,r.assigned_user_id)
 join public.workspace_members w on (w.workspace_id,w.user_id)=(r.workspace_id,r.assigned_user_id)
 join auth.users u on u.id=r.assigned_user_id
 where r.workspace_id=p_workspace and r.vacancy_id=p_vacancy and r.channel='web'
 and r.assigned_user_id=actor and a.active and m.role='recruiter' and m.status='active'
 and u.email_confirmed_at is not null
 and ((r.mode='customer' and w.status='active') or (r.mode='trial' and w.status='inactive' and w.role='viewer'))
 for update of r for share of v,a,m,w,u;
 if not found then raise exception 'publication_denied' using errcode='42501'; end if;
 select * into prior_state from cl360_saas_private.thay_publication_state s where s.public_ref=route_id for update;
 if p_revision<>coalesce(prior_state.revision,0) then raise exception 'publication_conflict' using errcode='40001';end if;
 if p_publish and not exists(select 1 from cl360_saas_private.thay_publication_ready(route_id)) then
  raise exception 'publication_not_ready' using errcode='42501';end if;
 if p_publish is not distinct from coalesce(prior_state.visible,false)
 and (not p_publish or prior_state.actor_user_id=actor) then
  return jsonb_build_object('public_ref',route_id,'published',p_publish,'revision',coalesce(prior_state.revision,0));end if;
 next_version:=coalesce(prior_state.revision,0)+1;
 insert into cl360_saas_private.thay_publication_state(public_ref,visible,revision,actor_user_id)
 values(route_id,p_publish,next_version,actor)
 on conflict(public_ref) do update set visible=excluded.visible,revision=excluded.revision,actor_user_id=excluded.actor_user_id,changed_at=now();
 insert into cl360_saas_private.thay_publication_events(public_ref,revision,actor_user_id,visible)
 values(route_id,next_version,actor,p_publish);
 return jsonb_build_object('public_ref',route_id,'published',p_publish,'revision',next_version);
end
$pub$;

-- Future board projections must recheck readiness at read time. A previously
-- visible flag never keeps a revoked vacancy, expired review or old notice live.
-- Private prototype only; no public list_jobs or p_workspace filter is exposed.
create or replace function cl360_saas_private.thay_publication_card(p_public_ref uuid)
returns table(public_ref uuid,company_name text,job_title text,municipality text,region text)
language sql stable security invoker set search_path=''
as $pub$
 select card.* from cl360_saas_private.thay_publication_state s
 cross join lateral cl360_saas_private.thay_publication_ready(s.public_ref) card
 where s.public_ref=p_public_ref and s.visible
 and exists(select 1 from cl360_saas_private.intake_route_lookup(s.public_ref::text) route
   where route.assigned_user_id=s.actor_user_id)
$pub$;
revoke all on function cl360_saas_private.thay_publication_ready(uuid),
 cl360_saas_private.thay_publication_card(uuid),cl360_saas_private.thay_publication_set(uuid,uuid,integer,boolean)
 from public,anon,authenticated,service_role;
