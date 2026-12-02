-- CL360 appointment status, preserving existing row ownership and permissions.
-- Apply before publishing the calendar. Existing appointments remain pending.
begin;
alter table public.cl360_weekly_work_records add column if not exists appointment_status text not null default 'pending';
alter table public.cl360_weekly_work_records add constraint cl360_appointment_status_check check (appointment_status in ('pending','attended','no_show','cancelled') and (appointment_at is not null or appointment_status='pending'));
create or replace function public.cl360_reset_appointment_status() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.workspace_id='c7ab2a78-08e0-4a29-8a3b-fadaf244002f'::uuid then
  if new.appointment_at is distinct from old.appointment_at then new.appointment_status:='pending'; end if;
 end if;
 return new;
end $$;
revoke all on function public.cl360_reset_appointment_status() from public,anon,authenticated;
create trigger cl360_appointment_rescheduled before update of appointment_at on public.cl360_weekly_work_records for each row execute function public.cl360_reset_appointment_status();
create index if not exists cl360_weekly_appointment_calendar_idx on public.cl360_weekly_work_records(workspace_id,appointment_at,recruiter_user_id) where appointment_at is not null;
commit;
