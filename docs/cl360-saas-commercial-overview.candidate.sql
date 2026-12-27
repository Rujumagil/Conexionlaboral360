-- CANDIDATE ONLY: CL360 commercial owner. Read-only. No owner seeded.
-- Requires platform catalog and THAY common tables; validate in isolated PostgreSQL.
begin;
create table if not exists cl360_saas_private.commercial_owner (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  active boolean not null default false,
  enrollment_session_id uuid,
  enrollment_expires_at timestamptz
);
alter table cl360_saas_private.commercial_owner add column if not exists enrollment_session_id uuid, add column if not exists enrollment_expires_at timestamptz;
alter table cl360_saas_private.commercial_owner enable row level security;
revoke all on cl360_saas_private.commercial_owner from public,anon,authenticated,service_role;
-- Only trusted schema administrator can establish or revoke this singleton,
-- after identity verification. No app-facing setter is provided.
-- Read only the current authenticated identity's grant. An inactive owner may
-- enroll using one administrator-approved fresh session. It cannot activate its own commercial grant.
create or replace function cl360_saas_private.commercial_owner_state()
returns text language plpgsql stable security definer set search_path='' as $$
declare
  a uuid:=auth.uid();
  claims jsonb:=coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}'::jsonb);
  o record;
  s record;
  has_totp boolean;
  has_other_factor boolean;
  eligible boolean;
begin
  if a is null or not exists(select 1 from auth.users u where u.id=a and u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until<=statement_timestamp())) then return 'denied'; end if;
  select x.active,x.enrollment_session_id,x.enrollment_expires_at into o from cl360_saas_private.commercial_owner x where x.singleton and x.user_id=a;
  if not found then return 'denied'; end if;
  select x.id,x.aal::text as aal,x.factor_id,x.created_at into s from auth.sessions x
    where x.user_id=a and x.id::text=claims->>'session_id' and x.oauth_client_id is null and (x.not_after is null or x.not_after>statement_timestamp());
  if not found then return 'denied'; end if;
  if s.aal is null or claims->>'aal' is distinct from s.aal or s.aal not in ('aal1','aal2') then return 'denied'; end if;
  if s.aal='aal2' then
    if not exists(select 1 from auth.mfa_factors f where f.id=s.factor_id and f.user_id=a and f.status::text='verified' and f.factor_type::text='totp') then return 'denied'; end if;
    return case when o.active then 'authorized' else 'awaiting_activation' end;
  end if;
  select exists(select 1 from auth.mfa_factors f where f.user_id=a and f.status::text='verified' and f.factor_type::text='totp'),
         exists(select 1 from auth.mfa_factors f where f.user_id=a and f.status::text='verified' and f.factor_type::text<>'totp')
    into has_totp,has_other_factor;
  if o.active then
    if has_totp then return 'challenge'; end if;
    return 'recovery_required'; -- never auto-reset a previously active owner
  end if;
  eligible:=o.enrollment_session_id is not null and o.enrollment_session_id=s.id
      and s.created_at>=statement_timestamp()-interval '15 minutes'
      and s.created_at<=statement_timestamp()
      and o.enrollment_expires_at>statement_timestamp()
      and o.enrollment_expires_at<=s.created_at+interval '15 minutes';
  if eligible is not true then return 'pending'; end if;
  if has_totp then return 'challenge'; end if;
  if has_other_factor then return 'recovery_required'; end if;
  return 'enroll';
end $$;
create or replace function public.cl360_saas_commercial_owner_state()
returns text language sql stable security invoker set search_path='' as $$
  select cl360_saas_private.commercial_owner_state();
$$;
revoke all on function cl360_saas_private.commercial_owner_state(), public.cl360_saas_commercial_owner_state() from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.commercial_owner_state(), public.cl360_saas_commercial_owner_state() to authenticated;
create or replace function cl360_saas_private.commercial_overview(p_after uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  month_start timestamptz:=date_trunc('month',statement_timestamp() at time zone 'America/Mexico_City') at time zone 'America/Mexico_City';
  month_end timestamptz:=(date_trunc('month',statement_timestamp() at time zone 'America/Mexico_City')+interval '1 month') at time zone 'America/Mexico_City';
  client_rows jsonb;
  trials jsonb;
  recent_access jsonb;
begin
  if cl360_saas_private.commercial_owner_state() is distinct from 'authorized' then
    raise exception 'commercial_owner_required' using errcode='42501';
  end if;

  -- Exactly CL360 client workspaces, never join billing or shared AI counters.
  -- ATS counts are records, not a verified candidate-quality or hiring audit.
  with client_base as (
    select s.workspace_id,o.name as company,w.name as workspace,s.status as product_status,
      w.status as ws_status,o.status as org_status,
      exists(select 1 from public.cl360_saas_trial_access t where t.workspace_id=s.workspace_id) as has_trial
    from public.cl360_saas_workspaces s
    join public.workspaces w on w.id=s.workspace_id and w.workspace_type='client'
    join public.organizations o on o.id=w.organization_id
    where p_after is null or s.workspace_id>p_after
    order by s.workspace_id limit 50
  ), client_counted as (
    select p.*,
      (select count(*) from public.cl360_saas_memberships m
        join public.workspace_members wm on (wm.workspace_id,wm.user_id)=(m.workspace_id,m.user_id)
        left join public.cl360_saas_trial_access t on t.workspace_id=m.workspace_id
        where m.workspace_id=p.workspace_id and m.status='active' and p.product_status='active' and p.org_status='active'
        and ((t.workspace_id is null and wm.status='active' and p.ws_status='active') or
             (t.user_id=m.user_id and m.role='recruiter' and wm.role='viewer' and wm.status='inactive'
              and p.ws_status='inactive' and t.revoked_at is null and
              (statement_timestamp()<t.expires_at or cl360_saas_private.eterni_internal_grant(t.workspace_id,t.user_id,t.internal_granted_at,statement_timestamp())))))
        as active_memberships
      from client_base p
  ), client_page as (
    -- Match the actual caller_product_role trial/internal exception. Never count
    -- inactive shared memberships outside that tightly scoped product rule.
    select p.workspace_id,p.company,p.workspace,p.active_memberships,
      case when p.product_status='active' and not (p.org_status='active' and
              ((not p.has_trial and p.ws_status='active') or (p.has_trial and p.active_memberships>0)))
           then 'unavailable' else p.product_status end as status,
      case when p.has_trial then 'trial_or_internal' else 'standard' end as access_mode,
      (not p.has_trial and p.product_status='active' and p.ws_status='active' and p.org_status='active') as can_pause,
      (not p.has_trial and p.product_status='suspended' and p.ws_status='active' and p.org_status='active') as can_resume
    from client_counted p
  ), leases as (
    select l.workspace_id,l.state,
      l.state='recorded' and nullif(l.provider_mid,'') is not null and
      (select count(*) from public.conversation_messages m
          join public.conversations c on (c.workspace_id,c.id)=(m.workspace_id,m.conversation_id)
          where (m.workspace_id,m.conversation_id)=(l.workspace_id,l.conversation_id)
           and c.channel='messenger' and m.direction='outgoing'
           and (m.external_message_id=l.provider_mid or
                m.external_message_id=(c.metadata->>'page_id')||':'||l.provider_mid))=1
      as confirmed
    from cl360_saas_private.thay_tenant_egress_leases l
    join client_page p on p.workspace_id=l.workspace_id
    where l.sender_kind='thay' and l.created_at>=month_start and l.created_at<month_end
  ), usage as (
    select workspace_id,count(*) as reservations,
      count(*) filter(where confirmed) as confirmed,
      count(*) filter(where state in ('dispatching','review') or (state='recorded' and not confirmed)) as unreconciled
    from leases group by workspace_id
  )
  select coalesce(jsonb_agg(to_jsonb(x) order by x.workspace_id),'[]'::jsonb) into client_rows
  from (
    select p.workspace_id,p.company,p.workspace,p.status,p.access_mode,p.can_pause,p.can_resume,p.active_memberships,
      (select count(*) from public.cl360_saas_vacancies v where v.workspace_id=p.workspace_id and v.status='active') as vacancies,
      (select count(*) from public.cl360_saas_applications ap where ap.workspace_id=p.workspace_id and ap.created_at>=month_start and ap.created_at<month_end) as application_records,
      (select count(*) from public.cl360_saas_applications ap where ap.workspace_id=p.workspace_id and ap.stage='hired' and ap.hired_at>=month_start and ap.hired_at<month_end) as hiring_records,
      coalesce(u.reservations,0) as thay_reservations,coalesce(u.confirmed,0) as thay_confirmed,coalesce(u.unreconciled,0) as thay_unreconciled
    from client_page p left join usage u using(workspace_id)
  ) x;

  -- Trial funnel is a CL360-native, consented intake record, not a sale.
  -- Never return applicant identifiers, contact information, brand bytes,
  -- company details of prospective customers, or job descriptions here.
  select jsonb_build_object('received',count(*),
      'prepared',count(*) filter(where p.user_id is not null),
      'activated',count(*) filter(where x.user_id is not null),
      'current',count(*) filter(where x.user_id is not null and x.revoked_at is null and x.expires_at>statement_timestamp()))
    into trials
  from public.cl360_saas_trial_intake t
  left join public.cl360_saas_trial_preparation p on p.user_id=t.user_id
  left join public.cl360_saas_trial_access x on x.user_id=t.user_id
  where t.received_at>=month_start and t.received_at<month_end;

  select coalesce(jsonb_agg(to_jsonb(x)-'event_id' order by x.at desc,x.event_id desc),'[]'::jsonb) into recent_access
  from (
    select o.name as company,w.name as workspace,e.previous_status,e.next_status,e.occurred_at as at,e.id as event_id
      from public.cl360_saas_platform_access_events e
      join public.cl360_saas_workspaces s on s.workspace_id=e.workspace_id
      join public.workspaces w on w.id=s.workspace_id and w.workspace_type='client'
      join public.organizations o on o.id=w.organization_id
      order by e.occurred_at desc,e.id desc limit 12
  ) x;
  return jsonb_build_object('month',(month_start at time zone 'America/Mexico_City')::date,
      'clients',client_rows,'trials',trials,'recent_access',recent_access,
      'billing_configured',false,'monetary_usage_attributed',false,'candidate_quality_certified',false);
end $$;
create or replace function public.cl360_saas_commercial_overview(p_after uuid default null)
returns jsonb language sql stable security invoker set search_path='' as $$
  select cl360_saas_private.commercial_overview(p_after);
$$;
revoke all on function cl360_saas_private.commercial_overview(uuid), public.cl360_saas_commercial_overview(uuid) from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.commercial_overview(uuid), public.cl360_saas_commercial_overview(uuid) to authenticated;
-- Owner-only narrow change of an established CL360 client's product availability.
-- No provisioning, billing, shared roles or candidate access.
create or replace function cl360_saas_private.commercial_set_availability(p_workspace uuid,p_expected text,p_next text)
returns text language plpgsql volatile security definer set search_path='' as $$
declare
  a uuid:=auth.uid();
  claims jsonb:=coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}'::jsonb);
  factor uuid;
  prev text; org_status text; ws_status text;
begin
  -- Serialize concurrent revocation of the owner, current session, factor.
  perform 1 from cl360_saas_private.commercial_owner where singleton and user_id=a and active for share;
  if not found then raise exception 'commercial_owner_required' using errcode='42501'; end if;
  perform 1 from auth.users u where u.id=a and u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until<=statement_timestamp()) for share;
  if not found then raise exception 'commercial_owner_required' using errcode='42501'; end if;
  select s.factor_id into factor from auth.sessions s
    where s.id::text=claims->>'session_id' and s.user_id=a and s.oauth_client_id is null and s.aal::text='aal2'
      and (s.not_after is null or s.not_after>statement_timestamp()) for share;
  if not found or factor is null then raise exception 'commercial_owner_required' using errcode='42501'; end if;
  perform 1 from auth.mfa_factors f where f.id=factor and f.user_id=a and f.status::text='verified' and f.factor_type::text='totp' for share;
  if not found or cl360_saas_private.commercial_owner_state() is distinct from 'authorized' then
    raise exception 'commercial_owner_required' using errcode='42501';
  end if;
  if p_workspace is null or p_expected is null or p_next is null or
      p_expected not in ('active','suspended') or p_next not in ('active','suspended') or p_expected=p_next
  then raise exception 'invalid_transition' using errcode='22023'; end if;
  select s.status,w.status,o.status into prev,ws_status,org_status
    from public.cl360_saas_workspaces s
    join public.workspaces w on w.id=s.workspace_id and w.workspace_type='client'
    join public.organizations o on o.id=w.organization_id
    where s.workspace_id=p_workspace for update of s for share of w,o;
  if not found then raise exception 'workspace_unavailable' using errcode='42501'; end if;
  if prev is distinct from p_expected then raise exception 'stale_platform_status' using errcode='40001'; end if;
  if ws_status is distinct from 'active' or org_status is distinct from 'active'
     or exists(select 1 from public.cl360_saas_trial_access t where t.workspace_id=p_workspace) then
    raise exception 'workspace_unavailable' using errcode='42501'; end if;
  update public.cl360_saas_workspaces set status=p_next where workspace_id=p_workspace;
  insert into public.cl360_saas_platform_access_events(actor_id,workspace_id,previous_status,next_status)
    values(a,p_workspace,prev,p_next);
  return p_next;
end $$;
create or replace function public.cl360_saas_commercial_set_availability(p_workspace uuid,p_expected text,p_next text)
returns text language sql volatile security invoker set search_path='' as $$
  select cl360_saas_private.commercial_set_availability(p_workspace,p_expected,p_next);
$$;
revoke all on function cl360_saas_private.commercial_set_availability(uuid,text,text), public.cl360_saas_commercial_set_availability(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.commercial_set_availability(uuid,text,text), public.cl360_saas_commercial_set_availability(uuid,text,text) to authenticated;
commit;
