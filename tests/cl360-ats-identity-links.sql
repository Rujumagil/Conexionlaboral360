\set ON_ERROR_STOP on
-- Disposable PostgreSQL only. Never run this fixture against a production project.
create role anon nologin;
create role authenticated nologin;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
grant usage on schema auth to authenticated, anon;
grant execute on function auth.uid() to authenticated, anon;
create table public.workspaces(id uuid primary key);
insert into public.workspaces values ('00000000-0000-4000-8000-000000000001');
create table public.cl360_weekly_work_records(
 workspace_id uuid not null,week_start date not null,source_sheet text not null,source_row integer not null,imported_at timestamptz not null,phone text,owner_id uuid not null,
 primary key(workspace_id,week_start,source_sheet,source_row)
);
alter table public.cl360_weekly_work_records enable row level security;
grant select on public.cl360_weekly_work_records to authenticated;
create policy source_visibility on public.cl360_weekly_work_records for select to authenticated using(owner_id=auth.uid());
insert into public.cl360_weekly_work_records values
 ('00000000-0000-4000-8000-000000000001','2026-12-07','test',2,'2026-12-07 12:00Z','3312345678','00000000-0000-4000-8000-000000000011'),
 ('00000000-0000-4000-8000-000000000001','2026-12-14','test',2,'2026-12-14 12:00Z','+52 1 3312345678','00000000-0000-4000-8000-000000000011'),
 ('00000000-0000-4000-8000-000000000001','2026-12-14','test',3,'2026-12-14 12:00Z','3312345678','00000000-0000-4000-8000-000000000022'),
 ('00000000-0000-4000-8000-000000000001','2026-12-14','test',4,'2026-12-14 12:00Z','3398765432','00000000-0000-4000-8000-000000000011');
\ir ../docs/cl360-ats-confirmed-identity-links.sql
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000011',false);
insert into public.cl360_ats_identity_links(workspace_id,a_week,a_sheet,a_row,a_imported_at,b_week,b_sheet,b_row,b_imported_at)
values ('00000000-0000-4000-8000-000000000001','2026-12-07','test',2,'2026-12-07 12:00Z','2026-12-14','test',2,'2026-12-14 12:00Z');
do $$
begin
 if (select count(*) from public.cl360_ats_identity_links where confirmed_by=auth.uid() and revoked_at is null)<>1 then raise exception 'confirmation missing'; end if;
 begin
  insert into public.cl360_ats_identity_links(workspace_id,a_week,a_sheet,a_row,a_imported_at,b_week,b_sheet,b_row,b_imported_at)
  values ('00000000-0000-4000-8000-000000000001','2026-12-07','test',2,'2026-12-07 12:00Z','2026-12-14','test',2,'2026-12-14 12:00Z');
  raise exception 'duplicate accepted';
 exception when unique_violation then null; end;
 for i in 3..4 loop
  begin
   insert into public.cl360_ats_identity_links(workspace_id,a_week,a_sheet,a_row,a_imported_at,b_week,b_sheet,b_row,b_imported_at)
   values ('00000000-0000-4000-8000-000000000001','2026-12-07','test',2,'2026-12-07 12:00Z','2026-12-14','test',i,'2026-12-14 12:00Z');
   raise exception 'unauthorized or mismatched endpoint accepted';
  exception when insufficient_privilege then null; end;
 end loop;
 begin
  update public.cl360_ats_identity_links set confirmed_by='00000000-0000-4000-8000-000000000022';
  raise exception 'actor rewrite accepted';
 exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000022',false);
do $$ begin if (select count(*) from public.cl360_ats_identity_links)<>0 then raise exception 'cross-owner link leaked'; end if; end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000011',false);
update public.cl360_ats_identity_links set revoked_at='2000-01-01T00:00Z' where revoked_at is null;
do $$ begin
 if (select count(*) from public.cl360_ats_identity_links where revoked_by=auth.uid() and revoked_at>='2020-01-01')<>1 then raise exception 'revocation audit missing'; end if;
end $$;
reset role;
-- Reuse the original composite key with a different import generation: no link may reappear.
update public.cl360_weekly_work_records set imported_at='2026-12-15 12:00Z' where week_start='2026-12-14' and source_row=2;
set role authenticated;
do $$ begin if (select count(*) from public.cl360_ats_identity_links)<>0 then raise exception 'stale generation link leaked'; end if; end $$;
reset role;
do $$ begin if (select count(*) from public.cl360_ats_identity_links)<>1 then raise exception 'audit record lost'; end if; end $$;
