-- Staged architecture test only. Intentionally no public or service_role entry points,
-- no seeded routes, and no change to the exact Qualtia pilot or live channels.
create schema if not exists cl360_saas_private;

create table if not exists cl360_saas_private.intake_notice_policy (
 workspace_id uuid not null,
 vacancy_id uuid not null,
 version text not null check(version ~ '^[a-z][a-z0-9-]{2,63}$'),
 public_path text not null check(public_path ~ '^/vacantes/[a-z0-9/-]+/aviso[.]html$' and position('//' in public_path)=0),
 digest text not null check(digest ~ '^[0-9a-f]{64}$'),
 approved_at timestamptz,
 transcript_version text check(transcript_version is null or (transcript_version ~ '^[a-z][a-z0-9-]{2,63}$' and transcript_version<>version)),
 transcript_digest text check(transcript_digest is null or transcript_digest ~ '^[0-9a-f]{64}
 primary key(workspace_id,vacancy_id,version),
 foreign key(workspace_id,vacancy_id) references public.cl360_saas_vacancies(workspace_id,id) on delete cascade
);

create table if not exists cl360_saas_private.intake_route_registry (
 public_ref uuid primary key default gen_random_uuid(),
 workspace_id uuid not null,
 vacancy_id uuid not null,
 assigned_user_id uuid not null,
 notice_version text not null,
 mode text not null check(mode in ('trial','customer')),
 enabled boolean not null default false,
 entitlement_verified_until timestamptz,
 first_published_at timestamptz,
 closes_at timestamptz,
 -- The first rollout is guided web only; Meta/WhatsApp need separate verified connectors.
 channel text not null default 'web' check(channel='web'),
 check((not enabled) or (entitlement_verified_until is not null and first_published_at is not null and closes_at is not null and closes_at>first_published_at)),
 foreign key(workspace_id,vacancy_id,notice_version) references cl360_saas_private.intake_notice_policy(workspace_id,vacancy_id,version) on delete restrict,
 foreign key(workspace_id,vacancy_id,assigned_user_id) references public.cl360_saas_vacancy_recruiters(workspace_id,vacancy_id,user_id) on delete restrict,
 -- Exactly one registered assignment per vacancy and ingress channel.
 unique(workspace_id,vacancy_id,channel)
);

alter table cl360_saas_private.intake_notice_policy enable row level security;
alter table cl360_saas_private.intake_route_registry enable row level security;
revoke all on cl360_saas_private.intake_notice_policy,cl360_saas_private.intake_route_registry from public,anon,authenticated,service_role;

create or replace function cl360_saas_private.intake_route_lookup(p_public_ref text)
returns table(public_ref uuid,workspace_id uuid,vacancy_id uuid,assigned_user_id uuid,public_path text,notice_version text,notice_digest text,transcript_version text,transcript_digest text,transcript_public_path text)
language sql stable security invoker set search_path=''
as $intake$
 select r.public_ref,r.workspace_id,r.vacancy_id,r.assigned_user_id,n.public_path,n.version,n.digest,n.transcript_version,n.transcript_digest,n.transcript_public_path
 from cl360_saas_private.intake_route_registry r
 join cl360_saas_private.intake_notice_policy n on (n.workspace_id,n.vacancy_id,n.version)=(r.workspace_id,r.vacancy_id,r.notice_version)
 join public.cl360_saas_vacancies v on (v.workspace_id,v.id)=(r.workspace_id,r.vacancy_id)
 join public.cl360_saas_vacancy_recruiters a on (a.workspace_id,a.vacancy_id,a.user_id)=(r.workspace_id,r.vacancy_id,r.assigned_user_id)
 join public.cl360_saas_memberships staff on (staff.workspace_id,staff.user_id)=(r.workspace_id,r.assigned_user_id)
 join public.workspace_members legacy on (legacy.workspace_id,legacy.user_id)=(r.workspace_id,r.assigned_user_id)
 join public.cl360_saas_workspaces s on s.workspace_id=r.workspace_id
 join public.workspaces w on w.id=r.workspace_id
 join public.organizations o on o.id=w.organization_id
 join auth.users u on u.id=r.assigned_user_id
 where r.public_ref=case when p_public_ref ~* '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then p_public_ref::uuid else null end
 and r.channel='web' and r.enabled
 and r.entitlement_verified_until>now() and r.first_published_at<=now() and r.closes_at>now()
 and n.approved_at<=now() and v.status='active' and a.active and s.status='active' and o.status='active'
 and u.email_confirmed_at is not null and staff.role='recruiter' and staff.status='active'
 and w.workspace_type='client'
 and (
  (r.mode='customer' and w.status='active' and legacy.status='active'
   and not exists(select 1 from public.cl360_saas_trial_access t where t.workspace_id=r.workspace_id))
  or
  (r.mode='trial' and w.status='inactive' and legacy.status='inactive' and legacy.role='viewer'
   and exists(select 1 from public.cl360_saas_trial_access t
       where (t.workspace_id,t.vacancy_id,t.user_id)=(r.workspace_id,r.vacancy_id,r.assigned_user_id)
       and t.activated_at<=now() and t.revoked_at is null and t.expires_at>now()))
 )
$intake$;

create or replace function cl360_saas_private.intake_route_owned(p_public_ref text)
returns boolean language sql stable security invoker set search_path=''
as $intake$
 select exists(select 1 from cl360_saas_private.intake_route_lookup(p_public_ref) r where r.assigned_user_id=auth.uid())
$intake$;

-- This is a validated internal plan, NOT a saved intake, transcript or candidate response.
-- The only accepted first-interview fields are enumerated operational preferences; no text/history or phone.
create or replace function cl360_saas_private.intake_submission_plan(
 p_public_ref text,p_notice_version text,p_notice_digest text,p_contact_consent boolean,p_experience text,p_availability text,
 p_transcript_opt_in boolean default false,p_transcript_version text default null,p_transcript_digest text default null
) returns jsonb language sql stable security invoker set search_path=''
as $intake$
 select jsonb_build_object(
 'route',jsonb_build_object('public_ref',r.public_ref,'workspace_id',r.workspace_id,'vacancy_id',r.vacancy_id,'assigned_user_id',r.assigned_user_id),
 'notice',jsonb_build_object('version',r.notice_version,'digest',r.notice_digest,'contact_consent',true),
 'structured_interview_summary',jsonb_build_object('experience',p_experience,'availability',p_availability,'candidate_declared',true,'human_review_required',true),
 'transcript_consent',case when p_transcript_opt_in is true
   then jsonb_build_object('version',r.transcript_version,'digest',r.transcript_digest,'opt_in',true,'requires_verified_session',true) else null end
 )
 from cl360_saas_private.intake_route_lookup(p_public_ref) r
 where p_contact_consent is true and p_notice_version=r.notice_version and p_notice_digest=r.notice_digest
 and p_experience in ('yes','no','prefer_to_discuss') and p_availability in ('yes','limited','prefer_to_discuss')
 and ((p_transcript_opt_in is false and p_transcript_version is null and p_transcript_digest is null)
   or (p_transcript_opt_in is true and r.transcript_version is not null and p_transcript_version=r.transcript_version and p_transcript_digest=r.transcript_digest))
$intake$;

revoke all on function cl360_saas_private.intake_route_lookup(text),
 cl360_saas_private.intake_route_owned(text),cl360_saas_private.intake_submission_plan(text,text,text,boolean,text,text,boolean,text,text)
 from public,anon,authenticated,service_role;
),
 transcript_public_path text check(transcript_public_path is null or (transcript_public_path ~ '^/vacantes/[a-z0-9/-]+/aviso-chat[.]html
 primary key(workspace_id,vacancy_id,version),
 foreign key(workspace_id,vacancy_id) references public.cl360_saas_vacancies(workspace_id,id) on delete cascade
);

create table if not exists cl360_saas_private.intake_route_registry (
 public_ref uuid primary key default gen_random_uuid(),
 workspace_id uuid not null,
 vacancy_id uuid not null,
 assigned_user_id uuid not null,
 notice_version text not null,
 mode text not null check(mode in ('trial','customer')),
 enabled boolean not null default false,
 entitlement_verified_until timestamptz,
 first_published_at timestamptz,
 closes_at timestamptz,
 -- The first rollout is guided web only; Meta/WhatsApp need separate verified connectors.
 channel text not null default 'web' check(channel='web'),
 check((not enabled) or (entitlement_verified_until is not null and first_published_at is not null and closes_at>first_published_at)),
 foreign key(workspace_id,vacancy_id,notice_version) references cl360_saas_private.intake_notice_policy(workspace_id,vacancy_id,version) on delete restrict,
 foreign key(workspace_id,vacancy_id,assigned_user_id) references public.cl360_saas_vacancy_recruiters(workspace_id,vacancy_id,user_id) on delete restrict,
 -- Exactly one registered assignment per vacancy and ingress channel.
 unique(workspace_id,vacancy_id,channel)
);

alter table cl360_saas_private.intake_notice_policy enable row level security;
alter table cl360_saas_private.intake_route_registry enable row level security;
revoke all on cl360_saas_private.intake_notice_policy,cl360_saas_private.intake_route_registry from public,anon,authenticated,service_role;

create or replace function cl360_saas_private.intake_route_lookup(p_public_ref text)
returns table(public_ref uuid,workspace_id uuid,vacancy_id uuid,assigned_user_id uuid,public_path text,notice_version text,notice_digest text,transcript_version text,transcript_digest text)
language sql stable security invoker set search_path=''
as $intake$
 select r.public_ref,r.workspace_id,r.vacancy_id,r.assigned_user_id,n.public_path,n.version,n.digest,n.transcript_version,n.transcript_digest
 from cl360_saas_private.intake_route_registry r
 join cl360_saas_private.intake_notice_policy n on (n.workspace_id,n.vacancy_id,n.version)=(r.workspace_id,r.vacancy_id,r.notice_version)
 join public.cl360_saas_vacancies v on (v.workspace_id,v.id)=(r.workspace_id,r.vacancy_id)
 join public.cl360_saas_vacancy_recruiters a on (a.workspace_id,a.vacancy_id,a.user_id)=(r.workspace_id,r.vacancy_id,r.assigned_user_id)
 join public.cl360_saas_memberships staff on (staff.workspace_id,staff.user_id)=(r.workspace_id,r.assigned_user_id)
 join public.workspace_members legacy on (legacy.workspace_id,legacy.user_id)=(r.workspace_id,r.assigned_user_id)
 join public.cl360_saas_workspaces s on s.workspace_id=r.workspace_id
 join public.workspaces w on w.id=r.workspace_id
 join public.organizations o on o.id=w.organization_id
 join auth.users u on u.id=r.assigned_user_id
 where r.public_ref=case when p_public_ref ~* '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then p_public_ref::uuid else null end
 and r.channel='web' and r.enabled
 and r.entitlement_verified_until>now() and r.first_published_at<=now() and r.closes_at>now()
 and n.approved_at<=now() and v.status='active' and a.active and s.status='active' and o.status='active'
 and u.email_confirmed_at is not null and staff.role='recruiter' and staff.status='active'
 and w.workspace_type='client'
 and (
  (r.mode='customer' and w.status='active' and legacy.status='active'
   and not exists(select 1 from public.cl360_saas_trial_access t where t.workspace_id=r.workspace_id))
  or
  (r.mode='trial' and w.status='inactive' and legacy.status='inactive' and legacy.role='viewer'
   and exists(select 1 from public.cl360_saas_trial_access t
       where (t.workspace_id,t.vacancy_id,t.user_id)=(r.workspace_id,r.vacancy_id,r.assigned_user_id)
       and t.activated_at<=now() and t.revoked_at is null and t.expires_at>now()))
 )
$intake$;

create or replace function cl360_saas_private.intake_route_owned(p_public_ref text)
returns boolean language sql stable security invoker set search_path=''
as $intake$
 select exists(select 1 from cl360_saas_private.intake_route_lookup(p_public_ref) r where r.assigned_user_id=auth.uid())
$intake$;

-- This is a validated internal plan, NOT a saved intake, transcript or candidate response.
-- The only accepted first-interview fields are enumerated operational preferences; no text/history or phone.
create or replace function cl360_saas_private.intake_submission_plan(
 p_public_ref text,p_notice_version text,p_contact_consent boolean,p_experience text,p_availability text,
 p_transcript_opt_in boolean default false,p_transcript_version text default null
) returns jsonb language sql stable security invoker set search_path=''
as $intake$
 select jsonb_build_object(
 'route',jsonb_build_object('public_ref',r.public_ref,'workspace_id',r.workspace_id,'vacancy_id',r.vacancy_id,'assigned_user_id',r.assigned_user_id),
 'notice',jsonb_build_object('version',r.notice_version,'digest',r.notice_digest,'contact_consent',true),
 'structured_interview_summary',jsonb_build_object('experience',p_experience,'availability',p_availability,'candidate_declared',true,'human_review_required',true),
 'transcript_consent',case when p_transcript_opt_in is true
   then jsonb_build_object('version',r.transcript_version,'digest',r.transcript_digest,'opt_in',true,'requires_verified_session',true) else null end
 )
 from cl360_saas_private.intake_route_lookup(p_public_ref) r
 where p_contact_consent is true and p_notice_version=r.notice_version
 and p_experience in ('yes','no','prefer_to_discuss') and p_availability in ('yes','limited','prefer_to_discuss')
 and ((p_transcript_opt_in is false and p_transcript_version is null)
   or (p_transcript_opt_in is true and r.transcript_version is not null and p_transcript_version=r.transcript_version))
$intake$;

revoke all on function cl360_saas_private.intake_route_lookup(text),
 cl360_saas_private.intake_route_owned(text),cl360_saas_private.intake_submission_plan(text,text,boolean,text,text,boolean,text)
 from public,anon,authenticated,service_role;
 and position('//' in transcript_public_path)=0)),
 check((transcript_version is null)=(transcript_digest is null) and (transcript_version is null)=(transcript_public_path is null)),
 primary key(workspace_id,vacancy_id,version),
 foreign key(workspace_id,vacancy_id) references public.cl360_saas_vacancies(workspace_id,id) on delete cascade
);

create table if not exists cl360_saas_private.intake_route_registry (
 public_ref uuid primary key default gen_random_uuid(),
 workspace_id uuid not null,
 vacancy_id uuid not null,
 assigned_user_id uuid not null,
 notice_version text not null,
 mode text not null check(mode in ('trial','customer')),
 enabled boolean not null default false,
 entitlement_verified_until timestamptz,
 first_published_at timestamptz,
 closes_at timestamptz,
 -- The first rollout is guided web only; Meta/WhatsApp need separate verified connectors.
 channel text not null default 'web' check(channel='web'),
 check((not enabled) or (entitlement_verified_until is not null and first_published_at is not null and closes_at>first_published_at)),
 foreign key(workspace_id,vacancy_id,notice_version) references cl360_saas_private.intake_notice_policy(workspace_id,vacancy_id,version) on delete restrict,
 foreign key(workspace_id,vacancy_id,assigned_user_id) references public.cl360_saas_vacancy_recruiters(workspace_id,vacancy_id,user_id) on delete restrict,
 -- Exactly one registered assignment per vacancy and ingress channel.
 unique(workspace_id,vacancy_id,channel)
);

alter table cl360_saas_private.intake_notice_policy enable row level security;
alter table cl360_saas_private.intake_route_registry enable row level security;
revoke all on cl360_saas_private.intake_notice_policy,cl360_saas_private.intake_route_registry from public,anon,authenticated,service_role;

create or replace function cl360_saas_private.intake_route_lookup(p_public_ref text)
returns table(public_ref uuid,workspace_id uuid,vacancy_id uuid,assigned_user_id uuid,public_path text,notice_version text,notice_digest text,transcript_version text,transcript_digest text)
language sql stable security invoker set search_path=''
as $intake$
 select r.public_ref,r.workspace_id,r.vacancy_id,r.assigned_user_id,n.public_path,n.version,n.digest,n.transcript_version,n.transcript_digest
 from cl360_saas_private.intake_route_registry r
 join cl360_saas_private.intake_notice_policy n on (n.workspace_id,n.vacancy_id,n.version)=(r.workspace_id,r.vacancy_id,r.notice_version)
 join public.cl360_saas_vacancies v on (v.workspace_id,v.id)=(r.workspace_id,r.vacancy_id)
 join public.cl360_saas_vacancy_recruiters a on (a.workspace_id,a.vacancy_id,a.user_id)=(r.workspace_id,r.vacancy_id,r.assigned_user_id)
 join public.cl360_saas_memberships staff on (staff.workspace_id,staff.user_id)=(r.workspace_id,r.assigned_user_id)
 join public.workspace_members legacy on (legacy.workspace_id,legacy.user_id)=(r.workspace_id,r.assigned_user_id)
 join public.cl360_saas_workspaces s on s.workspace_id=r.workspace_id
 join public.workspaces w on w.id=r.workspace_id
 join public.organizations o on o.id=w.organization_id
 join auth.users u on u.id=r.assigned_user_id
 where r.public_ref=case when p_public_ref ~* '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then p_public_ref::uuid else null end
 and r.channel='web' and r.enabled
 and r.entitlement_verified_until>now() and r.first_published_at<=now() and r.closes_at>now()
 and n.approved_at<=now() and v.status='active' and a.active and s.status='active' and o.status='active'
 and u.email_confirmed_at is not null and staff.role='recruiter' and staff.status='active'
 and w.workspace_type='client'
 and (
  (r.mode='customer' and w.status='active' and legacy.status='active'
   and not exists(select 1 from public.cl360_saas_trial_access t where t.workspace_id=r.workspace_id))
  or
  (r.mode='trial' and w.status='inactive' and legacy.status='inactive' and legacy.role='viewer'
   and exists(select 1 from public.cl360_saas_trial_access t
       where (t.workspace_id,t.vacancy_id,t.user_id)=(r.workspace_id,r.vacancy_id,r.assigned_user_id)
       and t.activated_at<=now() and t.revoked_at is null and t.expires_at>now()))
 )
$intake$;

create or replace function cl360_saas_private.intake_route_owned(p_public_ref text)
returns boolean language sql stable security invoker set search_path=''
as $intake$
 select exists(select 1 from cl360_saas_private.intake_route_lookup(p_public_ref) r where r.assigned_user_id=auth.uid())
$intake$;

-- This is a validated internal plan, NOT a saved intake, transcript or candidate response.
-- The only accepted first-interview fields are enumerated operational preferences; no text/history or phone.
create or replace function cl360_saas_private.intake_submission_plan(
 p_public_ref text,p_notice_version text,p_contact_consent boolean,p_experience text,p_availability text,
 p_transcript_opt_in boolean default false,p_transcript_version text default null
) returns jsonb language sql stable security invoker set search_path=''
as $intake$
 select jsonb_build_object(
 'route',jsonb_build_object('public_ref',r.public_ref,'workspace_id',r.workspace_id,'vacancy_id',r.vacancy_id,'assigned_user_id',r.assigned_user_id),
 'notice',jsonb_build_object('version',r.notice_version,'digest',r.notice_digest,'contact_consent',true),
 'structured_interview_summary',jsonb_build_object('experience',p_experience,'availability',p_availability,'candidate_declared',true,'human_review_required',true),
 'transcript_consent',case when p_transcript_opt_in is true
   then jsonb_build_object('version',r.transcript_version,'digest',r.transcript_digest,'opt_in',true,'requires_verified_session',true) else null end
 )
 from cl360_saas_private.intake_route_lookup(p_public_ref) r
 where p_contact_consent is true and p_notice_version=r.notice_version
 and p_experience in ('yes','no','prefer_to_discuss') and p_availability in ('yes','limited','prefer_to_discuss')
 and ((p_transcript_opt_in is false and p_transcript_version is null)
   or (p_transcript_opt_in is true and r.transcript_version is not null and p_transcript_version=r.transcript_version))
$intake$;

revoke all on function cl360_saas_private.intake_route_lookup(text),
 cl360_saas_private.intake_route_owned(text),cl360_saas_private.intake_submission_plan(text,text,boolean,text,text,boolean,text)
 from public,anon,authenticated,service_role;
