\set ON_ERROR_STOP on
-- NEVER apply automatically. Trusted schema administrator only.
-- Supply psql variables owner_email and owner_operation (prepare, activate, revoke)
-- privately from the exact owner-confirmed identity. No literal email lives in this file.
-- Run prepare only when owner personally confirms a recent login; activate only after
-- owner personally verified TOTP and the administrator checked the exact session.
begin;
select pg_advisory_xact_lock(hashtext('cl360:commercial-owner-bootstrap'));
create temporary table owner_bootstrap_input(owner_email text not null, operation text not null) on commit drop;
insert into owner_bootstrap_input values (:'owner_email', :'owner_operation');
do $$
declare
  email_input text; op text; uid uuid; candidates integer; confirmed integer;
  existing record; recent record; session_count integer; expires timestamptz;
begin
  if current_user<>'postgres' then raise exception 'trusted_schema_owner_required' using errcode='42501'; end if;
  select lower(btrim(owner_email)),operation into email_input,op from pg_temp.owner_bootstrap_input;
  if email_input is null or char_length(email_input) not between 3 and 254 or op is null or op not in ('prepare','activate','revoke')
    then raise exception 'invalid_owner_bootstrap_input' using errcode='22023'; end if;
  select count(*),count(*) filter(where email_confirmed_at is not null and deleted_at is null and (banned_until is null or banned_until<=statement_timestamp()))
    into candidates,confirmed from auth.users where lower(email)=email_input;
  if candidates<>1 or confirmed<>1 then raise exception 'owner_identity_not_unique_and_confirmed' using errcode='42501'; end if;
  select id into strict uid from auth.users where lower(email)=email_input and email_confirmed_at is not null and deleted_at is null and (banned_until is null or banned_until<=statement_timestamp()) for share;
  if uid is null then raise exception 'owner_identity_not_confirmed' using errcode='42501'; end if;
  select * into existing from cl360_saas_private.commercial_owner where singleton for update;
  if found and existing.user_id<>uid then raise exception 'existing_owner_mismatch' using errcode='42501'; end if;
  if op='revoke' then
    update cl360_saas_private.commercial_owner set active=false,enrollment_session_id=null,enrollment_expires_at=null where singleton and user_id=uid;
    raise notice 'commercial owner access disabled; no Auth factors changed'; return;
  end if;
  if op='prepare' then
    if existing.active is true then raise exception 'already_active_owner_requires_review' using errcode='42501'; end if;
    if exists(select 1 from auth.mfa_factors f where f.user_id=uid and f.status::text='verified') then
      raise exception 'verified_factor_exists_requires_review' using errcode='42501';
    end if;
    if exists(select 1 from auth.mfa_factors f where f.user_id=uid and f.status::text='unverified') then
      raise exception 'pending_factor_requires_review' using errcode='42501';
    end if;
    select count(*) into session_count from auth.sessions s where s.user_id=uid and s.oauth_client_id is null and s.aal::text='aal1'
      and s.created_at>=statement_timestamp()-interval '5 minutes' and s.created_at<=statement_timestamp()
      and (s.not_after is null or s.not_after>statement_timestamp());
    if session_count<>1 then raise exception 'fresh_owner_session_not_unique' using errcode='42501'; end if;
    select s.id,s.created_at into strict recent from auth.sessions s where s.user_id=uid and s.oauth_client_id is null and s.aal::text='aal1'
      and s.created_at>=statement_timestamp()-interval '5 minutes' and s.created_at<=statement_timestamp()
      and (s.not_after is null or s.not_after>statement_timestamp()) for share;
    if not found then raise exception 'fresh_owner_session_missing' using errcode='42501'; end if;
    expires:=least(recent.created_at+interval '15 minutes',statement_timestamp()+interval '10 minutes');
    insert into cl360_saas_private.commercial_owner(singleton,user_id,active,enrollment_session_id,enrollment_expires_at)
      values(true,uid,false,recent.id,expires)
      on conflict(singleton) do update set enrollment_session_id=excluded.enrollment_session_id,enrollment_expires_at=excluded.enrollment_expires_at
      where commercial_owner.user_id=excluded.user_id and not commercial_owner.active;
    if not found then raise exception 'owner_prepare_not_confirmed' using errcode='42501'; end if;
    raise notice 'owner enrollment eligibility prepared; commercial access remains OFF'; return;
  end if;
  -- Activation does not create membership, operator status, or Auth factors.
  if existing.user_id is distinct from uid or existing.active is distinct from false or
     existing.enrollment_session_id is null or existing.enrollment_expires_at is null or
     existing.enrollment_expires_at<=statement_timestamp()
  then raise exception 'owner_activation_not_eligible' using errcode='42501'; end if;
  perform 1 from auth.sessions s join auth.mfa_factors f on f.id=s.factor_id and f.user_id=s.user_id
    where s.id=existing.enrollment_session_id and s.user_id=uid and s.oauth_client_id is null and s.aal::text='aal2'
      and s.created_at>=statement_timestamp()-interval '15 minutes' and s.created_at<=statement_timestamp()
      and existing.enrollment_expires_at<=s.created_at+interval '15 minutes'
      and (s.not_after is null or s.not_after>statement_timestamp())
      and f.status::text='verified' and f.factor_type::text='totp' for share of s,f;
  if not found then raise exception 'owner_totp_session_not_verified' using errcode='42501'; end if;
  update cl360_saas_private.commercial_owner set active=true,enrollment_session_id=null,enrollment_expires_at=null
    where singleton and user_id=uid and not active;
  if not found then raise exception 'owner_activation_not_confirmed' using errcode='42501'; end if;
  raise notice 'commercial owner activated; no platform operator or billing grant';
end $$;
commit;
