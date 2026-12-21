-- The public board may know only whether this one approved listing is visible.
-- No user, workspace, dates, contacts, description or other private fields are exposed.
create or replace function public.cl360_qualtia_board_visible()
returns boolean
language sql
stable
security definer
set search_path to ''
as $qualtia$
 select count(*)=1
 from public.cl360_saas_trial_access t
 join auth.users u on u.id=t.user_id
 join public.cl360_saas_vacancies v on (v.workspace_id,v.id)=(t.workspace_id,t.vacancy_id)
 join public.cl360_saas_vacancy_recruiters r on (r.workspace_id,r.vacancy_id,r.user_id)=(t.workspace_id,v.id,t.user_id)
 join public.cl360_saas_workspaces s on s.workspace_id=t.workspace_id
 join public.cl360_saas_memberships m on (m.workspace_id,m.user_id)=(t.workspace_id,t.user_id)
 join public.workspaces w on w.id=t.workspace_id
 join public.organizations o on o.id=w.organization_id
 where lower(u.email)='somos.eterni.mx@gmail.com' and u.email_confirmed_at is not null
 and v.code='QUALTIA-PROD' and v.title='Qualtia · Operario de producción / Ayudante general'
 and v.location='San Nicolás de los Garza, Nuevo León' and v.status='active'
 and r.active and s.status='active' and m.status='active' and m.role='recruiter'
 and w.workspace_type='client' and w.status='inactive' and o.status='active'
 and t.activated_at<=now() and t.revoked_at is null and now()<t.expires_at
$qualtia$;
revoke all on function public.cl360_qualtia_board_visible() from public,anon,authenticated;
grant execute on function public.cl360_qualtia_board_visible() to anon,authenticated;
