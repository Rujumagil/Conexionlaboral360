-- Prerehearsal only. No memberships, billing or vacancy writes.
begin;
create function public.cl360_saas_trial_google_user() returns boolean
language sql stable security definer set search_path = '' as $$
select exists(select 1 from auth.users u join auth.identities i on i.user_id = u.id
 where u.id = (select auth.uid()) and u.email_confirmed_at is not null and i.provider = 'google');
$$;
revoke all on function public.cl360_saas_trial_google_user() from public,anon,authenticated;
grant execute on function public.cl360_saas_trial_google_user() to authenticated;

create table public.cl360_saas_trial_intake (
 user_id uuid primary key references auth.users(id),
 company_name text not null check (char_length(btrim(company_name)) between 2 and 120),
 industry text not null default '' check (char_length(industry)<=80),
 job_title text not null check (char_length(btrim(job_title)) between 2 and 120),
 city text not null check (char_length(btrim(city)) between 2 and 100),
 region text not null check (char_length(btrim(region)) between 2 and 80),
 shift text not null default '' check (char_length(shift)<=100),
 job_description text not null default '' check (char_length(job_description)<=500),
 brand_logo text check (octet_length(brand_logo)<=174790 and (
   brand_logo ~ '^data:image/png;base64,iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$' or
   brand_logo ~ '^data:image/jpeg;base64,/9j/[A-Za-z0-9+/]*={0,2}$'
 )),
 consent_version text not null check(consent_version='cl360-trial-v1'),
 received_at timestamptz not null default now()
);
alter table public.cl360_saas_trial_intake enable row level security;
revoke all on public.cl360_saas_trial_intake from public,anon,authenticated,service_role;
grant select on public.cl360_saas_trial_intake to authenticated,service_role;
grant insert(user_id,company_name,industry,job_title,city,region,shift,job_description,brand_logo,consent_version) on public.cl360_saas_trial_intake to authenticated;
create policy trial_owned_read on public.cl360_saas_trial_intake for select to authenticated
 using (user_id=(select auth.uid()) and (select public.cl360_saas_trial_google_user()));
create policy trial_owned_insert on public.cl360_saas_trial_intake for insert to authenticated
 with check (user_id=(select auth.uid()) and (select public.cl360_saas_trial_google_user()));
commit;
