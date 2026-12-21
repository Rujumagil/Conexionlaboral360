-- Automatic private trial, opt-in after isolated QA. No payment or public vacancy.
begin;
create table cl360_saas_private.trial_auto_config (
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default false,
 daily_limit integer not null default 10 check(daily_limit between 1 and 50)
);
revoke all on cl360_saas_private.trial_auto_config from public,anon,authenticated,service_role;
insert into cl360_saas_private.trial_auto_config(singleton) values(true);
create table cl360_saas_private.trial_pilot_access (
 user_id uuid primary key references auth.users(id),
 granted_at timestamptz not null default now()
);
revoke all on cl360_saas_private.trial_pilot_access from public,anon,authenticated,service_role;
create index cl360_saas_trial_auto_daily_idx on public.cl360_saas_trial_access(activated_at) where source='automatic';

create function public.cl360_saas_start_my_trial() returns jsonb
language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); cfg cl360_saas_private.trial_auto_config%rowtype; current_state jsonb;
begin
 if a is null or not public.cl360_saas_trial_google_user()
 then raise exception 'verified_google_required' using errcode='42501'; end if;
 if not exists(select 1 from public.cl360_saas_trial_intake t where t.user_id=a)
 then raise exception 'trial_request_required' using errcode='42501'; end if;
 current_state:=public.cl360_saas_my_trial();
 if current_state is not null then return current_state; end if;
 select * into cfg from cl360_saas_private.trial_auto_config where singleton for update;
 if not found or (not cfg.enabled and not exists(select 1 from cl360_saas_private.trial_pilot_access p where p.user_id=a))
 then return jsonb_build_object('state','pending'); end if;
 -- Serializes automatic activation and rechecks state after acquiring the daily admission lock.
 current_state:=public.cl360_saas_my_trial();
 if current_state is not null then return current_state; end if;
 if (select count(*) from public.cl360_saas_trial_access t where t.source='automatic'
    and t.activated_at>=date_trunc('day',clock_timestamp() at time zone 'UTC') at time zone 'UTC')>=cfg.daily_limit
 then return jsonb_build_object('state','pending'); end if;
 perform cl360_saas_private.prepare_trial(a,a,'automatic');
 perform cl360_saas_private.activate_trial(a,a,'automatic');
 return public.cl360_saas_my_trial();
end $$;
revoke all on function public.cl360_saas_start_my_trial() from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_start_my_trial() to authenticated;
commit;
