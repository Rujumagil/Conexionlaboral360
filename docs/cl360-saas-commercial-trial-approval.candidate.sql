-- CL360: scoped intake review/activation for the already-authorized commercial owner.
-- No operator role, owner record, quota, billing, channel, or automatic gate changes.
-- Activation creates a PRIVATE trial workspace/vacancy only, through existing routines.
begin;
set local lock_timeout='5s';
set local statement_timeout='30s';

create or replace function cl360_saas_private.commercial_trial_queue(
 p_after timestamptz default null,p_after_user uuid default null
) returns jsonb
language plpgsql stable security definer set search_path=''
as $$
declare a uuid:=auth.uid();
begin
 if cl360_saas_private.commercial_owner_state() is distinct from 'authorized'
 then raise exception 'commercial_owner_required' using errcode='42501'; end if;
 if (p_after is null)<>(p_after_user is null)
 then raise exception 'incomplete_cursor' using errcode='22023'; end if;
 return (select coalesce(jsonb_agg(to_jsonb(q) order by q.received_at,q.user_id),'[]'::jsonb)
 from (
   select t.user_id,t.company_name,t.industry,t.job_title,t.city,t.region,t.shift,t.job_description,
          t.received_at,(t.brand_logo is not null) as has_logo,
          case when p.user_id is null then 'received' else 'prepared' end as state,
          case when t.user_id=a then 'self'
               when t.consent_version is distinct from 'cl360-trial-v1' then 'consent'
               when not exists(select 1 from auth.users u join auth.identities i on i.user_id=u.id and i.provider='google'
                   join public.profiles f on f.id=u.id where u.id=t.user_id and u.email_confirmed_at is not null
                   and u.deleted_at is null and (u.banned_until is null or u.banned_until<=statement_timestamp())) then 'identity'
               when exists(select 1 from public.cl360_saas_memberships m where m.user_id=t.user_id) then 'membership'
               else null end as blocked_reason
   from public.cl360_saas_trial_intake t
   left join public.cl360_saas_trial_preparation p on p.user_id=t.user_id
   where not exists(select 1 from public.cl360_saas_trial_access x where x.user_id=t.user_id)
     and (p_after is null or (t.received_at,t.user_id)>(p_after,p_after_user))
   order by t.received_at,t.user_id limit 25
 ) q);
end $$;

create or replace function public.cl360_saas_commercial_trial_queue(
 p_after timestamptz default null,p_after_user uuid default null
) returns jsonb language sql stable security invoker set search_path=''
as $$select cl360_saas_private.commercial_trial_queue(p_after,p_after_user)$$;

create or replace function cl360_saas_private.commercial_approve_trial(
 p_applicant uuid,p_expected_received_at timestamptz,p_expected_state text
) returns jsonb
language plpgsql security definer set search_path=''
as $$
declare a uuid:=auth.uid();
 claims jsonb:=coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}'::jsonb);
 factor uuid; received timestamptz; consent text; prior_state text; prepared jsonb; result jsonb;
begin
 -- Lock the exact existing owner, Auth session and verified factor as in the commercial writer.
 perform 1 from cl360_saas_private.commercial_owner where singleton and user_id=a and active for share;
 if not found then raise exception 'commercial_owner_required' using errcode='42501'; end if;
 perform 1 from auth.users u where u.id=a and u.email_confirmed_at is not null and u.deleted_at is null
   and (u.banned_until is null or u.banned_until<=statement_timestamp()) for share;
 if not found then raise exception 'commercial_owner_required' using errcode='42501'; end if;
 select s.factor_id into factor from auth.sessions s where s.id::text=claims->>'session_id'
   and s.user_id=a and s.oauth_client_id is null and s.aal::text='aal2'
   and (s.not_after is null or s.not_after>statement_timestamp()) for share;
 if not found or factor is null then raise exception 'commercial_owner_required' using errcode='42501'; end if;
 perform 1 from auth.mfa_factors f where f.id=factor and f.user_id=a and f.status::text='verified' and f.factor_type::text='totp' for share;
 if not found or cl360_saas_private.commercial_owner_state() is distinct from 'authorized'
 then raise exception 'commercial_owner_required' using errcode='42501'; end if;
 if p_applicant is null or p_applicant=a or p_expected_received_at is null
   or p_expected_state is null or p_expected_state not in ('received','prepared')
 then raise exception 'invalid_trial_approval' using errcode='22023'; end if;
 -- Serialize duplicate clicks, prevent altering unrelated existing customers or replaying an expired/revoked trial.
 select t.received_at,t.consent_version into received,consent from public.cl360_saas_trial_intake t
   where t.user_id=p_applicant for update;
 if not found or received is distinct from p_expected_received_at
 then raise exception 'stale_trial_request' using errcode='40001'; end if;
 if exists(select 1 from public.cl360_saas_trial_access x where x.user_id=p_applicant)
 then raise exception 'stale_trial_request' using errcode='40001'; end if;
 prior_state:=case when exists(select 1 from public.cl360_saas_trial_preparation p where p.user_id=p_applicant) then 'prepared' else 'received' end;
 if prior_state is distinct from p_expected_state then raise exception 'stale_trial_request' using errcode='40001'; end if;
 if consent is distinct from 'cl360-trial-v1' then raise exception 'trial_consent_required' using errcode='42501'; end if;
 perform 1 from auth.users u join auth.identities i on i.user_id=u.id and i.provider='google'
   join public.profiles f on f.id=u.id where u.id=p_applicant and u.email_confirmed_at is not null
   and u.deleted_at is null and (u.banned_until is null or u.banned_until<=statement_timestamp()) for share of u,i,f;
 if not found then raise exception 'trial_identity_unverified' using errcode='42501'; end if;
 if exists(select 1 from public.cl360_saas_memberships m where m.user_id=p_applicant)
 then raise exception 'trial_existing_access' using errcode='42501'; end if;
 -- Both steps now run atomically. Their existing isolation/consistency checks and audit source stay unchanged.
 prepared:=cl360_saas_private.prepare_trial(p_applicant,a,'operator');
 result:=cl360_saas_private.activate_trial(p_applicant,a,'operator');
 if result->>'activated' is distinct from 'true' or prepared->>'workspace_id' is distinct from result->>'workspace_id'
   or result->>'expires_at' is null then raise exception 'trial_activation_unconfirmed' using errcode='23514'; end if;
 return jsonb_build_object('state','activated','expires_at',result->'expires_at');
end $$;

create or replace function public.cl360_saas_commercial_approve_trial(
 p_applicant uuid,p_expected_received_at timestamptz,p_expected_state text
) returns jsonb language sql volatile security invoker set search_path=''
as $$select cl360_saas_private.commercial_approve_trial(p_applicant,p_expected_received_at,p_expected_state)$$;

revoke all on function cl360_saas_private.commercial_trial_queue(timestamptz,uuid) from public,anon,authenticated,service_role;
revoke all on function public.cl360_saas_commercial_trial_queue(timestamptz,uuid) from public,anon,authenticated,service_role;
revoke all on function cl360_saas_private.commercial_approve_trial(uuid,timestamptz,text) from public,anon,authenticated,service_role;
revoke all on function public.cl360_saas_commercial_approve_trial(uuid,timestamptz,text) from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.commercial_trial_queue(timestamptz,uuid) to authenticated;
grant execute on function public.cl360_saas_commercial_trial_queue(timestamptz,uuid) to authenticated;
grant execute on function cl360_saas_private.commercial_approve_trial(uuid,timestamptz,text) to authenticated;
grant execute on function public.cl360_saas_commercial_approve_trial(uuid,timestamptz,text) to authenticated;
commit;
