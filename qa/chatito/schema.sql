-- Read by a fresh in-memory Postgres instance only. Do not apply to hosted Supabase.
create role anon;
create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create table public.qa_identities(id uuid primary key, email text unique not null, display_name text not null);
create table public.workspaces(id uuid primary key, status text not null);
create table public.profiles(id uuid primary key references qa_identities(id));
create table public.workspace_members(workspace_id uuid references workspaces(id), user_id uuid references profiles(id), role text not null, status text not null, primary key(workspace_id,user_id));
create table public.conversations(id uuid primary key, workspace_id uuid references workspaces(id), channel text not null, assigned_user_id uuid references profiles(id), status text not null);
create table public.cl360_jobs(workspace_id uuid references workspaces(id), slug text not null, area text not null, status text not null, primary key(workspace_id,slug));
create table public.cl360_candidates(id uuid primary key default gen_random_uuid(),workspace_id uuid references workspaces(id),full_name text,phone text,job_slug text,area text,experience text,source text,stage text,consent_at timestamptz,assigned_user_id uuid references profiles(id),next_followup_at timestamptz,screening_data jsonb);
create table public.cl360_messenger_candidate_links(conversation_id uuid primary key references conversations(id),workspace_id uuid references workspaces(id),candidate_id uuid references cl360_candidates(id),linked_by uuid references profiles(id));
create table public.cl360_followups(id uuid primary key default gen_random_uuid(),workspace_id uuid references workspaces(id),candidate_id uuid references cl360_candidates(id),title text,due_at timestamptz,status text,assigned_user_id uuid references profiles(id),created_by uuid references profiles(id));
create table public.cl360_events(id uuid primary key default gen_random_uuid(),workspace_id uuid references workspaces(id),candidate_id uuid references cl360_candidates(id),kind text,origin text,actor_user_id uuid references profiles(id),note text);
create table public.cl360_weekly_work_records(id uuid primary key default gen_random_uuid(),workspace_id uuid references workspaces(id),recruiter_user_id uuid references profiles(id),appointment_at timestamptz);
