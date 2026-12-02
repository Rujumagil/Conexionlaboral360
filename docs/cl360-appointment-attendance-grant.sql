-- Permit only the new attendance field; existing RLS still governs each row.
grant update (appointment_status) on public.cl360_weekly_work_records to authenticated;
