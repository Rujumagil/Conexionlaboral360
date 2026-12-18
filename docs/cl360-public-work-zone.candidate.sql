-- Candidate migration: install in isolated QA before coordinating production.
-- No backfill, no data modifications, and no changes to Supabase roles, grants or RLS.
begin;

alter table public.cl360_jobs
  add column if not exists public_work_zone text
    constraint cl360_jobs_public_work_zone_format
      check (public_work_zone is null or (
        public_work_zone = btrim(public_work_zone)
        and char_length(public_work_zone) between 1 and 80
        and public_work_zone ~ '^[[:alnum:]][[:alnum:] .,''’()/-]*$'
        and public_work_zone !~ '[[:digit:]]{3,}'
      ));

comment on column public.cl360_jobs.public_work_zone is
  'Optional coarse vacancy zone approved for sharing with candidates; never an address or inferred from category or internal location.';

notify pgrst, 'reload schema';
commit;
