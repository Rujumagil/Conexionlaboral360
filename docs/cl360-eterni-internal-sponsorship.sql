-- Scoped, revocable internal sponsorship. Never creates a subscription or a shared-product membership.
alter table public.cl360_saas_trial_access add column if not exists internal_granted_at timestamptz;
create or replace function cl360_saas_private.eterni_internal_grant(p_workspace uuid,p_user uuid,p_grant timestamptz,p_at timestamptz)
returns boolean language sql stable set search_path='' as $internal$
 select p_workspace='495bbfc3-6389-4fcc-b175-12b0f2167bac'::uuid and p_grant is not null and p_grant<=p_at
 and exists(select 1 from auth.users u where u.id=p_user and lower(u.email)='somos.eterni.mx@gmail.com' and u.email_confirmed_at is not null)
$internal$;
revoke all on function cl360_saas_private.eterni_internal_grant(uuid,uuid,timestamptz,timestamptz) from public,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION cl360_saas_private.caller_product_role(p_workspace uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select a.role from public.cl360_saas_memberships a
 join public.cl360_saas_workspaces s on s.workspace_id=a.workspace_id
 join public.workspace_members m on m.workspace_id=a.workspace_id and m.user_id=a.user_id
 join public.workspaces w on w.id=a.workspace_id
 join public.organizations o on o.id=w.organization_id
 left join public.cl360_saas_trial_access t on t.workspace_id=a.workspace_id
 where a.workspace_id=p_workspace and a.user_id=(select auth.uid())
 and a.status='active' and s.status='active' and o.status='active'
 and ((t.workspace_id is null and m.status='active' and w.status='active')
  or (t.user_id=a.user_id and a.role='recruiter' and m.role='viewer' and m.status='inactive'
   and w.status='inactive' and w.workspace_type='client' and t.revoked_at is null and (statement_timestamp()<t.expires_at or cl360_saas_private.eterni_internal_grant(t.workspace_id,t.user_id,t.internal_granted_at,statement_timestamp()))))
$function$;

CREATE OR REPLACE FUNCTION cl360_saas_private.lock_recruiter(p_workspace uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 -- Trial operations are scoped to the owner and one CL360 space. Shared membership stays inactive.
 if exists(select 1 from public.cl360_saas_trial_access t where t.workspace_id=p_workspace) then
  perform 1 from public.cl360_saas_trial_access t
  join public.cl360_saas_workspaces s on s.workspace_id=t.workspace_id
  join public.workspaces w on w.id=t.workspace_id
  join public.organizations o on o.id=w.organization_id
  join public.cl360_saas_memberships m on m.workspace_id=t.workspace_id and m.user_id=t.user_id
  join public.workspace_members wm on wm.workspace_id=t.workspace_id and wm.user_id=t.user_id
  where t.workspace_id=p_workspace and t.user_id=auth.uid() and m.role='recruiter'
  and m.status='active' and wm.status='inactive' and wm.role='viewer' and s.status='active'
  and w.workspace_type='client' and w.status='inactive' and o.status='active'
  for share of t,s,w,o,m,wm;
  if not found or not exists(select 1 from public.cl360_saas_trial_access t
    where t.workspace_id=p_workspace and t.revoked_at is null and (clock_timestamp()<t.expires_at or cl360_saas_private.eterni_internal_grant(t.workspace_id,t.user_id,t.internal_granted_at,clock_timestamp())))
  then raise exception 'recruitment_access_denied' using errcode='42501'; end if;
  return;
 end if;
 perform 1 from public.cl360_saas_workspaces s join public.workspaces w on w.id=s.workspace_id
 join public.organizations o on o.id=w.organization_id
 where s.workspace_id=p_workspace and s.status='active' and w.status='active' and o.status='active'
 for share of s,w,o;
 if not found then raise exception 'recruitment_access_denied' using errcode='42501'; end if;
 perform 1 from public.cl360_saas_memberships m join public.workspace_members wm using(workspace_id,user_id)
 where m.workspace_id=p_workspace and m.user_id=auth.uid() and m.status='active'
 and wm.status='active' and (m.role='recruiter' or (m.role='supervisor' and exists(select 1 from public.cl360_saas_supervisor_activation e where e.workspace_id=m.workspace_id and e.user_id=m.user_id and e.enabled))) for share of m,wm;
 if not found then raise exception 'recruitment_access_denied' using errcode='42501'; end if;
 if exists(select 1 from public.cl360_saas_memberships m where m.workspace_id=p_workspace and m.user_id=auth.uid() and m.role='supervisor') then
  perform 1 from public.cl360_saas_supervisor_activation e where e.workspace_id=p_workspace and e.user_id=auth.uid() and e.enabled for share;
  if not found then raise exception 'recruitment_access_denied' using errcode='42501'; end if;
 end if;
end $function$;

CREATE OR REPLACE FUNCTION cl360_saas_private.qual_intake_route()
 RETURNS TABLE(workspace_id uuid, vacancy_id uuid, recruiter_id uuid)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 with exact as materialized (
  select t.workspace_id,t.vacancy_id,t.user_id as recruiter_id
  from public.cl360_saas_trial_access t
  join auth.users u on u.id=t.user_id
  join public.cl360_saas_vacancies v on (v.workspace_id,v.id)=(t.workspace_id,t.vacancy_id)
  join public.cl360_saas_vacancy_recruiters r on (r.workspace_id,r.vacancy_id,r.user_id)=(t.workspace_id,v.id,t.user_id)
  join public.cl360_saas_workspaces s on s.workspace_id=t.workspace_id
  join public.cl360_saas_memberships m on (m.workspace_id,m.user_id)=(t.workspace_id,t.user_id)
  join public.workspace_members wm on (wm.workspace_id,wm.user_id)=(t.workspace_id,t.user_id)
  join public.workspaces w on w.id=t.workspace_id
  join public.organizations o on o.id=w.organization_id
  where lower(u.email)='somos.eterni.mx@gmail.com' and u.email_confirmed_at is not null
   and v.code='QUALTIA-PROD' and v.title='Qualtia · Operario de producción / Ayudante general'
   and v.location='San Nicolás de los Garza, Nuevo León' and v.status='active'
   and r.active and s.status='active' and m.status='active' and m.role='recruiter'
   and wm.status='inactive' and wm.role='viewer'
   and w.workspace_type='client' and w.status='inactive' and o.status='active'
   and t.activated_at<=now() and t.revoked_at is null and (now()<t.expires_at or cl360_saas_private.eterni_internal_grant(t.workspace_id,t.user_id,t.internal_granted_at,now()))
 )
 select x.* from exact x where (select count(*) from exact)=1
$function$;

CREATE OR REPLACE FUNCTION public.cl360_qualtia_board_visible()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
 and t.activated_at<=now() and t.revoked_at is null and (now()<t.expires_at or cl360_saas_private.eterni_internal_grant(t.workspace_id,t.user_id,t.internal_granted_at,now()))
$function$;

CREATE OR REPLACE FUNCTION public.cl360_qualtia_intake_receive(p_request uuid, p_name text, p_phone text, p_consent boolean, p_version text, p_screening jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 r record;
 window_utc timestamptz:=date_trunc('hour',statement_timestamp(),'UTC');
 current_hits integer;
 secret bytea;
 token text;
 limit_key text;
begin
 if p_request is null or p_consent is distinct from true or p_version is distinct from 'qual-intake-v3'
 or char_length(btrim(coalesce(p_name,''))) not between 3 and 120
 or coalesce(p_phone,'') !~ '^[0-9]{10}$'
 or jsonb_typeof(p_screening) is distinct from 'object'
 or octet_length(coalesce(p_screening::text,''))>180
 or coalesce(p_screening->>'traslado','') not in ('si','revisar')
 or coalesce(p_screening->>'experiencia','') not in ('si','no','comentar')
 or coalesce(p_screening->>'disponibilidad','') not in ('disponible','confirmar') then
  raise exception 'invalid_intake' using errcode='22023';
 end if;
 -- Closing the gate locks against an in-flight receipt; lock never acquired by browsers.
 select g.digest_key into secret from cl360_saas_private.qual_intake_gate g where g.singleton and g.enabled and g.release_verified and g.notice_version=p_version for share;
 if not found then raise exception 'intake_closed' using errcode='42501'; end if;
 select * into r from cl360_saas_private.qual_intake_route();
 if not found then raise exception 'intake_closed' using errcode='42501'; end if;
 perform 1 from public.cl360_saas_trial_access t
 where (t.workspace_id,t.vacancy_id,t.user_id)=(r.workspace_id,r.vacancy_id,r.recruiter_id)
 and t.revoked_at is null and (clock_timestamp()<t.expires_at or cl360_saas_private.eterni_internal_grant(t.workspace_id,t.user_id,t.internal_granted_at,clock_timestamp())) for share;
 if not found then raise exception 'intake_closed' using errcode='42501'; end if;
 -- A private random key never leaves the database. Per-phone and total quotas do not trust browser IP headers.
 token:=encode(extensions.hmac(convert_to('dedupe:'||lower(normalize(btrim(p_name),NFKC))||'|'||p_phone,'UTF8'),secret,'sha256'),'hex');
 limit_key:=encode(extensions.hmac(convert_to('phone:'||p_phone,'UTF8'),secret,'sha256'),'hex');
 -- Per-request retries or the exact same name + contact receive an indistinguishable response.
 if exists(select 1 from cl360_saas_private.qual_intake_queue q where (q.workspace_id,q.vacancy_id,q.recruiter_id)=(r.workspace_id,r.vacancy_id,r.recruiter_id)
 and (q.id=p_request or q.dedupe=token)) then return true; end if;
 insert into cl360_saas_private.qual_intake_limits(key,window_start,hits)
 values(limit_key,window_utc,1) on conflict (key,window_start) do update
 set hits=cl360_saas_private.qual_intake_limits.hits+1 where cl360_saas_private.qual_intake_limits.hits<6 returning hits into current_hits;
 if current_hits is null then raise exception 'intake_limit' using errcode='54000'; end if;
 insert into cl360_saas_private.qual_intake_limits(key,window_start,hits)
 values('global',window_utc,1) on conflict (key,window_start) do update
 set hits=cl360_saas_private.qual_intake_limits.hits+1 where cl360_saas_private.qual_intake_limits.hits<80 returning hits into current_hits;
 if current_hits is null then raise exception 'intake_limit' using errcode='54000'; end if;
 if (select count(*) from cl360_saas_private.qual_intake_queue q where q.workspace_id=r.workspace_id and q.vacancy_id=r.vacancy_id and q.taken_at is null)>=250
 then raise exception 'intake_limit' using errcode='54000'; end if;
 insert into cl360_saas_private.qual_intake_queue(id,workspace_id,vacancy_id,recruiter_id,name,phone,dedupe,notice_version,screening)
 values(p_request,r.workspace_id,r.vacancy_id,r.recruiter_id,btrim(p_name),p_phone,token,p_version,
 jsonb_build_object('traslado',p_screening->>'traslado','experiencia',p_screening->>'experiencia','disponibilidad',p_screening->>'disponibilidad'))
 on conflict do nothing;
 return true;
end
$function$;

CREATE OR REPLACE FUNCTION public.cl360_saas_my_trial()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
select jsonb_build_object('state',case when t.revoked_at is not null then 'closed'
 when t.expires_at<=statement_timestamp() and not cl360_saas_private.eterni_internal_grant(t.workspace_id,t.user_id,t.internal_granted_at,statement_timestamp()) then 'expired'
 when cl360_saas_private.caller_product_role(t.workspace_id) is not null then 'active' else 'pending' end,
 'expires_at',case when t.revoked_at is null and cl360_saas_private.eterni_internal_grant(t.workspace_id,t.user_id,t.internal_granted_at,statement_timestamp()) then null else t.expires_at end)
 || case when t.revoked_at is null and cl360_saas_private.eterni_internal_grant(t.workspace_id,t.user_id,t.internal_granted_at,statement_timestamp()) and cl360_saas_private.caller_product_role(t.workspace_id) is not null then jsonb_build_object('access_mode','internal','owner_display','Rubén Martínez','billing','no_charge') else '{}'::jsonb end
from public.cl360_saas_trial_access t where t.user_id=auth.uid() and public.cl360_saas_trial_google_user();
$function$;
