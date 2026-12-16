-- CL360: remove a selected weekly record, retaining a private recovery copy.
create table if not exists cl360_team_private.weekly_record_trash (
  id bigint generated always as identity primary key,
  deleted_at timestamptz not null default now(),
  deleted_by uuid,
  workspace_id uuid not null,
  record_snapshot jsonb not null
);
alter table cl360_team_private.weekly_record_trash enable row level security;
revoke all on cl360_team_private.weekly_record_trash from public, anon, authenticated;
create or replace function cl360_team_private.backup_deleted_weekly_record()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if old.workspace_id = 'c7ab2a78-08e0-4a29-8a3b-fadaf244002f'::uuid and auth.uid() is not null then
    insert into cl360_team_private.weekly_record_trash(deleted_by,workspace_id,record_snapshot)
    values(auth.uid(),old.workspace_id,to_jsonb(old));
  end if;
  return old;
end;
$$;
revoke all on function cl360_team_private.backup_deleted_weekly_record() from public,anon,authenticated;
create trigger cl360_backup_deleted_weekly_record before delete on public.cl360_weekly_work_records
for each row execute function cl360_team_private.backup_deleted_weekly_record();
-- Retain existing restrictive ownership policy and grant only to authorized team/staff.
create policy weekly_work_authorized_delete on public.cl360_weekly_work_records
for delete to authenticated using (
  workspace_id = 'c7ab2a78-08e0-4a29-8a3b-fadaf244002f'::uuid
  and (select auth.uid()) is not null
  and (
    cl360_team_private.can_read_weekly_dossier(workspace_id,recruiter_user_id)
    or (recruiter='Astrid Araiza' and exists (
      select 1 from public.workspace_members m join public.workspaces w on w.id=m.workspace_id
      where m.workspace_id=cl360_weekly_work_records.workspace_id
      and m.user_id=(select auth.uid()) and m.status='active' and w.status='active'
      and m.role in ('owner','admin','manager')
    ))
  )
);
grant delete on public.cl360_weekly_work_records to authenticated;
