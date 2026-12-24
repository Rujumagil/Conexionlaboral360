create table if not exists public.cl360_saas_interviews (
 workspace_id uuid not null, id uuid not null default gen_random_uuid(), application_id uuid not null,
 starts_at timestamptz not null, ends_at timestamptz not null,
 mode text not null check(mode in ('in_person','phone','video')),
 location text check(location is null or char_length(location)<=180),
 status text not null default 'scheduled' check(status in ('scheduled','confirmed','attended','no_show','cancelled')),
 version integer not null default 1 check(version>0),
 created_by uuid not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 outcome_by uuid, outcome_at timestamptz,
 primary key(workspace_id,id),
 foreign key(workspace_id,application_id) references public.cl360_saas_applications(workspace_id,id) on delete restrict,
 check(isfinite(starts_at) and isfinite(ends_at) and ends_at>starts_at and ends_at-starts_at<=interval '8 hours'),
 check((status in ('attended','no_show','cancelled'))=(outcome_at is not null)),
 check((outcome_by is null)=(outcome_at is null))
);
create index if not exists cl360_saas_interviews_application_idx on public.cl360_saas_interviews(workspace_id,application_id,starts_at,id);
create index if not exists cl360_saas_interviews_calendar_idx on public.cl360_saas_interviews(workspace_id,starts_at,id);
create table if not exists public.cl360_saas_interview_events (
 workspace_id uuid not null, id uuid not null default gen_random_uuid(), interview_id uuid not null,
 actor_user_id uuid not null, request_id uuid not null, version integer not null check(version>0),
 action text not null check(action in ('schedule','reschedule','confirm','attend','no_show','cancel')),
 occurred_at timestamptz not null default now(), before_state jsonb, after_state jsonb not null,
 request_payload jsonb not null,
 primary key(workspace_id,id), unique(workspace_id,actor_user_id,request_id), unique(workspace_id,interview_id,version),
 foreign key(workspace_id,interview_id) references public.cl360_saas_interviews(workspace_id,id) on delete restrict
);
alter table public.cl360_saas_interviews enable row level security;
alter table public.cl360_saas_interview_events enable row level security;
revoke all on public.cl360_saas_interviews,public.cl360_saas_interview_events from public,anon,authenticated,service_role;
grant select on public.cl360_saas_interviews,public.cl360_saas_interview_events to service_role;
create table if not exists public.cl360_saas_followups (
 workspace_id uuid not null,id uuid not null default gen_random_uuid(),application_id uuid not null,
 kind text not null check(kind in ('call','message','documents','review','other')),
 due_at timestamptz not null check(isfinite(due_at)),
 note text check(note is null or char_length(note)<=300),
 status text not null default 'pending' check(status in ('pending','completed','cancelled')),
 version integer not null default 1 check(version>0),
 created_by uuid not null,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 outcome_by uuid,outcome_at timestamptz,
 primary key(workspace_id,id),
 foreign key(workspace_id,application_id) references public.cl360_saas_applications(workspace_id,id) on delete restrict,
 check((status in ('completed','cancelled'))=(outcome_at is not null)),check((outcome_by is null)=(outcome_at is null))
);
create unique index if not exists cl360_saas_followups_pending_slot on public.cl360_saas_followups(workspace_id,application_id,kind,due_at) where status='pending';
create index if not exists cl360_saas_followups_due_idx on public.cl360_saas_followups(workspace_id,status,due_at,id);
create table if not exists public.cl360_saas_followup_events (
 workspace_id uuid not null,id uuid not null default gen_random_uuid(),followup_id uuid not null,
 actor_user_id uuid not null,request_id uuid not null,version integer not null check(version>0),
 action text not null check(action in ('create','reschedule','complete','cancel')),
 occurred_at timestamptz not null default now(),before_state jsonb,after_state jsonb not null,request_payload jsonb not null,
 primary key(workspace_id,id),unique(workspace_id,actor_user_id,request_id),unique(workspace_id,followup_id,version),
 foreign key(workspace_id,followup_id) references public.cl360_saas_followups(workspace_id,id) on delete restrict
);
alter table public.cl360_saas_followups enable row level security;
alter table public.cl360_saas_followup_events enable row level security;
revoke all on public.cl360_saas_followups,public.cl360_saas_followup_events from public,anon,authenticated,service_role;
grant select on public.cl360_saas_followups,public.cl360_saas_followup_events to service_role;
create or replace function cl360_saas_private.caller_recruitment_role(p_workspace uuid)
returns text language sql stable security definer set search_path=''
as $$
 select case when r.role='recruiter' then 'recruiter'
 when r.role='supervisor' and exists(
   select 1 from public.cl360_saas_supervisor_activation e
   where e.workspace_id=p_workspace and e.user_id=auth.uid() and e.enabled
 ) then 'supervisor' else null end
 from (select cl360_saas_private.caller_product_role(p_workspace) as role) r
 join public.workspaces w on w.id=p_workspace
 join public.organizations o on o.id=w.organization_id and o.status='active'
$$;
revoke all on function cl360_saas_private.caller_recruitment_role(uuid) from public,anon,authenticated,service_role;
