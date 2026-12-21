\set ON_ERROR_STOP on
create or replace function auth.uid() returns uuid language sql stable as $$
 select (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid
$$;
grant usage on schema auth to authenticated;
grant execute on function auth.uid() to authenticated;
create table public.profiles(id uuid primary key references auth.users(id),display_name text,full_name text);
create table public.organizations(id uuid primary key default gen_random_uuid(),name text not null,slug text not null unique,status text not null);
create table public.workspaces(id uuid primary key default gen_random_uuid(),organization_id uuid not null references public.organizations(id),name text not null,slug text not null,business_name text,workspace_type text not null,status text not null,unique(organization_id,slug));
create table public.workspace_members(workspace_id uuid not null references public.workspaces(id),user_id uuid not null references public.profiles(id),role text not null,status text not null,unique(workspace_id,user_id));
alter table public.organizations enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
grant select,insert,update on public.organizations,public.workspaces,public.workspace_members to service_role;
\ir ../docs/cl360-saas-access-foundation.sql
\ir ../docs/cl360-saas-client-provisioning.sql
\ir ../docs/cl360-saas-member-invitations.sql
\ir ../docs/cl360-saas-team-admin.sql
\ir ../docs/cl360-saas-recruiter-applications.sql
\ir ../docs/cl360-saas-vacancies.sql
\ir ../docs/cl360-saas-interviews.sql
\ir ../docs/cl360-saas-calendar.sql
\ir ../docs/cl360-saas-followups.sql
\ir ../docs/cl360-saas-recruiter-kpis.sql
\ir ../docs/cl360-saas-andy-reminders.sql
\ir ../docs/cl360-saas-supervisor-report.sql
\ir ../docs/cl360-saas-platform-admin.sql
\ir ../docs/cl360-saas-platform-overview.sql
\ir ../docs/cl360-saas-support.sql
create table public.cl360_weekly_work_records(id text primary key, legacy_note text);
insert into public.cl360_weekly_work_records values('legacy-sentinel','unchanged fixture');

\ir ../docs/cl360-saas-trial-intake.sql
\ir ../docs/cl360-saas-trial-preparation.sql
\ir ../docs/cl360-saas-trial-activation.sql
\ir ../docs/cl360-saas-trial-review.sql
\ir ../docs/cl360-saas-trial-auto-activation.sql
