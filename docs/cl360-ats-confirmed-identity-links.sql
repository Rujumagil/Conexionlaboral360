-- CL360 ATS phase 2B. REVIEW AND TEST BEFORE APPLYING.
-- A confirmed link is not a merge; source records and existing KPIs are unchanged.
-- imported_at binds each link to the specific generation of the source record.
begin;
create table if not exists public.cl360_ats_identity_links (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces(id) on delete restrict,
 a_week date not null, a_sheet text not null, a_row integer not null, a_imported_at timestamptz not null,
 b_week date not null, b_sheet text not null, b_row integer not null, b_imported_at timestamptz not null,
 confirmed_by uuid not null default auth.uid(),
 confirmed_at timestamptz not null default clock_timestamp(),
 revoked_by uuid,
 revoked_at timestamptz,
 constraint ats_links_canonical_pair check (
 (a_week,a_sheet collate "C",a_row)<(b_week,b_sheet collate "C",b_row)
 ),
 constraint ats_links_revocation_pair check ((revoked_by is null)=(revoked_at is null))
);
-- No source FK by design: retain immutable audit even after historic deletion.
-- The exact imported_at is checked by RLS, so reusing a source key cannot revive a link.
create unique index if not exists cl360_ats_one_active_pair on public.cl360_ats_identity_links
 (workspace_id,a_week,a_sheet,a_row,a_imported_at,b_week,b_sheet,b_row,b_imported_at)
 where revoked_at is null;
create index if not exists cl360_ats_links_workspace_idx on public.cl360_ats_identity_links(workspace_id);
alter table public.cl360_ats_identity_links enable row level security;
revoke all on public.cl360_ats_identity_links from public, anon, authenticated;
grant select on public.cl360_ats_identity_links to authenticated;
grant insert (workspace_id,a_week,a_sheet,a_row,a_imported_at,b_week,b_sheet,b_row,b_imported_at) on public.cl360_ats_identity_links to authenticated;
grant update (revoked_at) on public.cl360_ats_identity_links to authenticated;
drop policy if exists ats_links_read on public.cl360_ats_identity_links;
create policy ats_links_read on public.cl360_ats_identity_links for select to authenticated
using ((select auth.uid()) is not null and exists (
  select 1 from public.cl360_weekly_work_records a
  join public.cl360_weekly_work_records b on b.workspace_id=a.workspace_id
  where a.workspace_id=cl360_ats_identity_links.workspace_id
    and (a.week_start,a.source_sheet,a.source_row,a.imported_at)=(a_week,a_sheet,a_row,a_imported_at)
    and (b.week_start,b.source_sheet,b.source_row,b.imported_at)=(b_week,b_sheet,b_row,b_imported_at)
));
drop policy if exists ats_links_confirm on public.cl360_ats_identity_links;
create policy ats_links_confirm on public.cl360_ats_identity_links for insert to authenticated
with check ((select auth.uid())=confirmed_by and revoked_at is null and revoked_by is null and exists (
  select 1 from public.cl360_weekly_work_records a
  join public.cl360_weekly_work_records b on b.workspace_id=a.workspace_id
  where a.workspace_id=cl360_ats_identity_links.workspace_id
    and (a.week_start,a.source_sheet,a.source_row,a.imported_at)=(a_week,a_sheet,a_row,a_imported_at)
    and (b.week_start,b.source_sheet,b.source_row,b.imported_at)=(b_week,b_sheet,b_row,b_imported_at)
    and (case when regexp_replace(coalesce(a.phone,''),'[^0-9]','','g') ~ '^(52|521)[1-9][0-9]{9}$' then right(regexp_replace(a.phone,'[^0-9]','','g'),10) when regexp_replace(coalesce(a.phone,''),'[^0-9]','','g') ~ '^[1-9][0-9]{9}$' then regexp_replace(a.phone,'[^0-9]','','g') else null end)=(case when regexp_replace(coalesce(b.phone,''),'[^0-9]','','g') ~ '^(52|521)[1-9][0-9]{9}$' then right(regexp_replace(b.phone,'[^0-9]','','g'),10) when regexp_replace(coalesce(b.phone,''),'[^0-9]','','g') ~ '^[1-9][0-9]{9}$' then regexp_replace(b.phone,'[^0-9]','','g') else null end)
    and (case when regexp_replace(coalesce(a.phone,''),'[^0-9]','','g') ~ '^(52|521)[1-9][0-9]{9}$' then right(regexp_replace(a.phone,'[^0-9]','','g'),10) when regexp_replace(coalesce(a.phone,''),'[^0-9]','','g') ~ '^[1-9][0-9]{9}$' then regexp_replace(a.phone,'[^0-9]','','g') else null end) !~ '^([0-9])\1{9}$'
));
drop policy if exists ats_links_revoke on public.cl360_ats_identity_links;
create policy ats_links_revoke on public.cl360_ats_identity_links for update to authenticated
using ((select auth.uid()) is not null and revoked_at is null and exists (
  select 1 from public.cl360_weekly_work_records a
  join public.cl360_weekly_work_records b on b.workspace_id=a.workspace_id
  where a.workspace_id=cl360_ats_identity_links.workspace_id
    and (a.week_start,a.source_sheet,a.source_row,a.imported_at)=(a_week,a_sheet,a_row,a_imported_at)
    and (b.week_start,b.source_sheet,b.source_row,b.imported_at)=(b_week,b_sheet,b_row,b_imported_at)
))
with check ((select auth.uid())=revoked_by and revoked_at is not null and exists (
  select 1 from public.cl360_weekly_work_records a
  join public.cl360_weekly_work_records b on b.workspace_id=a.workspace_id
  where a.workspace_id=cl360_ats_identity_links.workspace_id
    and (a.week_start,a.source_sheet,a.source_row,a.imported_at)=(a_week,a_sheet,a_row,a_imported_at)
    and (b.week_start,b.source_sheet,b.source_row,b.imported_at)=(b_week,b_sheet,b_row,b_imported_at)
));
create or replace function public.cl360_stamp_identity_revocation() returns trigger
language plpgsql security invoker set search_path = pg_catalog as $$
begin
 if old.revoked_at is not null or new.revoked_at is null or auth.uid() is null then
   raise exception 'Only active links may be revoked';
 end if;
 new.revoked_at := clock_timestamp();
 new.revoked_by := auth.uid();
 return new;
end;
$$;
revoke all on function public.cl360_stamp_identity_revocation() from public, anon, authenticated;
drop trigger if exists cl360_stamp_identity_revocation on public.cl360_ats_identity_links;
create trigger cl360_stamp_identity_revocation before update on public.cl360_ats_identity_links
for each row execute function public.cl360_stamp_identity_revocation();
commit;
