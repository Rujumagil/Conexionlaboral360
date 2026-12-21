-- Isolated rehearsal of operator approval for preparation, never activation.
begin;
create table public.cl360_saas_trial_preparation(
 user_id uuid primary key references public.cl360_saas_trial_intake(user_id),
 request_id uuid not null unique references public.cl360_saas_provisioning_requests(request_id),
 workspace_id uuid not null unique references public.cl360_saas_workspaces(workspace_id),
 prepared_by uuid not null references auth.users(id),
 prepared_at timestamptz not null default now(),
 source text not null check(source in ('operator','automatic'))
);
alter table public.cl360_saas_trial_preparation enable row level security;
revoke all on public.cl360_saas_trial_preparation from public,anon,authenticated,service_role;
grant select on public.cl360_saas_trial_preparation to service_role;

create function cl360_saas_private.prepare_trial(p_applicant uuid,a uuid,p_source text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare company text; prior uuid; ticket uuid; ws uuid; envelope jsonb;
begin
 if a is null or p_source not in ('operator','automatic') or (p_source='automatic' and a is distinct from p_applicant)
 then raise exception 'trial_identity_invalid' using errcode='42501'; end if;
 -- Lock intake row so concurrent retries cannot provision twice.
 select t.company_name into company from public.cl360_saas_trial_intake t where t.user_id=p_applicant for update;
 if not found or not exists(
  select 1 from auth.users u join auth.identities i on i.user_id=u.id
  where u.id=p_applicant and u.email_confirmed_at is not null and i.provider='google'
 ) then raise exception 'trial_request_unavailable' using errcode='42501'; end if;
 select workspace_id into prior from public.cl360_saas_trial_preparation where user_id=p_applicant;
 if found then
  return jsonb_build_object('workspace_id',prior,'created',false);
 end if;
 ticket:=pg_catalog.gen_random_uuid();
 envelope:=public.cl360_saas_register_client(ticket,company,'cl360-trial-'||ticket::text,'Reclutamiento','cl360-trial');
 ws:=(envelope->>'workspace_id')::uuid;
 -- Existing shared triggers must not create access while the space is pending.
 if not exists(select 1 from public.workspaces w join public.cl360_saas_workspaces s on s.workspace_id=w.id
    where w.id=ws and w.status='inactive' and s.status='pending')
 or exists(select 1 from public.workspace_members where workspace_id=ws)
 or exists(select 1 from public.cl360_saas_memberships where workspace_id=ws)
 then raise exception 'unexpected_trial_workspace_state' using errcode='23514'; end if;
 insert into public.cl360_saas_trial_preparation(user_id,request_id,workspace_id,prepared_by,source)
 values(p_applicant,ticket,ws,a,p_source);
 return jsonb_build_object('workspace_id',ws,'created',true);
end $$;
revoke all on function cl360_saas_private.prepare_trial(uuid,uuid,text) from public,anon,authenticated,service_role;

create function public.cl360_saas_prepare_trial(p_applicant uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid();
begin
 if coalesce(current_setting('request.jwt.claims',true)::jsonb->>'aal','') <> 'aal2'
 or a is null or a=p_applicant
 then raise exception 'trial_operator_required' using errcode='42501'; end if;
 perform 1 from public.cl360_saas_platform_operators where user_id=a and active for share;
 if not found then raise exception 'trial_operator_required' using errcode='42501'; end if;
 return cl360_saas_private.prepare_trial(p_applicant,a,'operator');
end $$;
revoke all on function public.cl360_saas_prepare_trial(uuid) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_prepare_trial(uuid) to authenticated;
commit;
