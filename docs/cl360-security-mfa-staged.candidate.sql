-- CL360 staged TOTP + per-workspace legacy access (schema-owner only; no user revocation).
-- Production catalogue preflight required. Existing scoped accounts receive temporary
-- grace until their first successful AAL2 confirmation; new scoped users do not.
begin;
set local lock_timeout='5s';
set local statement_timeout='30s';

create table cl360_saas_private.mfa_grace (
 user_id uuid primary key references auth.users(id) on delete cascade,
 grandfathered_at timestamptz not null default clock_timestamp(),
 enforced_at timestamptz
);
alter table cl360_saas_private.mfa_grace enable row level security;
revoke all on cl360_saas_private.mfa_grace from public,anon,authenticated,service_role;
create table cl360_saas_private.legacy_access_review (
 workspace_id uuid not null,
 user_id uuid not null references auth.users(id) on delete cascade,
 shared_role text not null,
 recorded_at timestamptz not null default clock_timestamp(),
 primary key(workspace_id,user_id),
 foreign key(workspace_id,user_id) references public.workspace_members(workspace_id,user_id) on delete cascade
);
alter table cl360_saas_private.legacy_access_review enable row level security;
revoke all on cl360_saas_private.legacy_access_review from public,anon,authenticated,service_role;

-- Snapshot only existing memberships; never grant privileges to a new role.
insert into cl360_saas_private.legacy_access_review(workspace_id,user_id,shared_role)
select m.workspace_id,m.user_id,m.role::text from public.workspace_members m
join public.cl360_saas_workspaces w on w.workspace_id=m.workspace_id
where m.status='active' and not exists(
 select 1 from public.cl360_saas_memberships a where a.workspace_id=m.workspace_id and a.user_id=m.user_id and a.status='active');

create function cl360_saas_private.mfa_eligible(p_actor uuid)
returns boolean language sql stable security definer set search_path='' as $fn$
 select p_actor is not null and exists(select 1 from auth.users u where u.id=p_actor and u.email_confirmed_at is not null and u.deleted_at is null
 and (u.banned_until is null or u.banned_until<=statement_timestamp())) and (
 exists(select 1 from public.cl360_saas_memberships m join public.cl360_saas_workspaces w on w.workspace_id=m.workspace_id where m.user_id=p_actor and m.status='active' and w.status='active')
 or exists(select 1 from cl360_saas_private.legacy_access_review g join public.workspace_members m using(workspace_id,user_id)
   join public.cl360_saas_workspaces s using(workspace_id) where g.user_id=p_actor and g.shared_role=m.role::text and m.status='active' and s.status='active')
 or exists(select 1 from public.cl360_saas_platform_operators o where o.user_id=p_actor and o.active)
 or exists(select 1 from cl360_saas_private.commercial_owner o where o.user_id=p_actor and o.active)
 or exists(select 1 from public.profiles p where p.id=p_actor and p.platform_role='super_admin' and p.status='active')
 or exists(select 1 from cl360_saas_private.thay_privacy_officers o where o.actor_id=p_actor and o.enabled)
 or exists(select 1 from cl360_saas_private.thay_privacy_delegations d where d.actor_id=p_actor and d.enabled and d.authorized_at<=statement_timestamp() and d.expires_at>statement_timestamp())
 )
$fn$;
revoke all on function cl360_saas_private.mfa_eligible(uuid) from public,anon,authenticated,service_role;
insert into cl360_saas_private.mfa_grace(user_id,enforced_at)
select u.id,case when exists(select 1 from auth.mfa_factors f where f.user_id=u.id and f.status::text='verified' and f.factor_type::text='totp') then clock_timestamp() else null end
from auth.users u where cl360_saas_private.mfa_eligible(u.id);

-- Authority is the live auth.users, sessions and matching verified TOTP record.
-- Merely writing an aal2 JWT claim, a factor ID of another user, or a stale JWT
-- after factor removal must not open any private workspace.
create function cl360_saas_private.mfa_live_state()
returns text language plpgsql stable security definer set search_path='' as $fn$
declare actor uuid:=auth.uid(); claims jsonb:=coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}'::jsonb); s record;
begin
 if not cl360_saas_private.mfa_eligible(actor) then return 'denied'; end if;
 select x.aal::text aal,x.factor_id into s from auth.sessions x
 where x.id::text=claims->>'session_id' and x.user_id=actor and x.oauth_client_id is null and (x.not_after is null or x.not_after>statement_timestamp());
 if not found or s.aal is null or s.aal is distinct from claims->>'aal' then return 'denied'; end if;
 if s.aal='aal2' and exists(select 1 from auth.mfa_factors f where f.id=s.factor_id and f.user_id=actor
  and f.status::text='verified' and f.factor_type::text='totp') then return 'verified'; end if;
 if s.aal not in ('aal1','aal2') then return 'denied'; end if;
 if exists(select 1 from auth.mfa_factors f where f.user_id=actor and f.status::text='verified' and f.factor_type::text='totp') then return 'challenge'; end if;
 if s.aal='aal2' then return 'denied'; end if;
 if exists(select 1 from cl360_saas_private.mfa_grace g where g.user_id=actor and g.enforced_at is null) then return 'legacy_grace'; end if;
 if exists(select 1 from cl360_saas_private.mfa_grace g where g.user_id=actor and g.enforced_at is not null) then return 'recovery_required'; end if;
 return 'enroll';
end $fn$;
revoke all on function cl360_saas_private.mfa_live_state() from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.mfa_live_state() to authenticated;
create function cl360_saas_private.mfa_session_permitted() returns boolean
language sql stable security definer set search_path='' as $fn$
 select cl360_saas_private.mfa_live_state()='legacy_grace' or (
 cl360_saas_private.mfa_live_state()='verified' and exists(select 1 from cl360_saas_private.mfa_grace g where g.user_id=auth.uid() and g.enforced_at is not null))
$fn$;
revoke all on function cl360_saas_private.mfa_session_permitted() from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.mfa_session_permitted() to authenticated;

-- Actual verification permanently closes prior grace. No password/code/seed is stored.
-- A new user is already MFA-required, even if their authenticator is later removed.
create function cl360_saas_private.confirm_mfa()
returns boolean language plpgsql security definer set search_path='' as $fn$
declare actor uuid:=auth.uid(); claims jsonb:=coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}'::jsonb); factor uuid;
begin
 if cl360_saas_private.mfa_live_state()<>'verified' then raise exception 'cl360_mfa_required' using errcode='42501'; end if;
 select s.factor_id into factor from auth.sessions s where s.id::text=claims->>'session_id' and s.user_id=actor 
 and s.oauth_client_id is null and s.aal::text='aal2' and (s.not_after is null or s.not_after>clock_timestamp()) for share;
 if not found or factor is null then raise exception 'cl360_mfa_required' using errcode='42501'; end if;
 perform 1 from auth.mfa_factors f where f.id=factor and f.user_id=actor and f.status::text='verified' and f.factor_type::text='totp' for share;
 if not found then raise exception 'cl360_mfa_required' using errcode='42501'; end if;
 insert into cl360_saas_private.mfa_grace(user_id,enforced_at) values(actor,clock_timestamp())
 on conflict(user_id) do update set enforced_at=coalesce(cl360_saas_private.mfa_grace.enforced_at,excluded.enforced_at);
 return true;
end $fn$;
revoke all on function cl360_saas_private.confirm_mfa() from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.confirm_mfa() to authenticated;
create function public.cl360_saas_mfa_status() returns text language sql stable security invoker set search_path='' as $fn$
 select cl360_saas_private.mfa_live_state()
$fn$;
create function public.cl360_saas_confirm_mfa() returns boolean language sql security invoker set search_path='' as $fn$
 select cl360_saas_private.confirm_mfa()
$fn$;
revoke all on function public.cl360_saas_mfa_status(),public.cl360_saas_confirm_mfa() from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_mfa_status(),public.cl360_saas_confirm_mfa() to authenticated;

-- Restricts only CL360 scope. Other shared workspace rows remain untouched.
-- Existing approved legacy roles are preserved as reviewed inventory, but new
-- shared-only membership cannot enter CL360's direct data access by itself.
create function cl360_saas_private.legacy_workspace_session_permitted(p_workspace uuid)
returns boolean language sql stable security definer set search_path='' as $fn$
 select case when p_workspace is null then false
 when not exists(select 1 from public.cl360_saas_workspaces s where s.workspace_id=p_workspace) then true
 else exists(select 1 from public.cl360_saas_workspaces s where s.workspace_id=p_workspace and s.status='active') and cl360_saas_private.mfa_session_permitted() and (
 exists(select 1 from public.cl360_saas_memberships a where a.workspace_id=p_workspace and a.user_id=auth.uid() and a.status='active')
 or exists(select 1 from cl360_saas_private.legacy_access_review g join public.workspace_members m using(workspace_id,user_id)
 where g.workspace_id=p_workspace and g.user_id=auth.uid() and g.shared_role=m.role::text and m.status='active'))
 end
$fn$;
revoke all on function cl360_saas_private.legacy_workspace_session_permitted(uuid) from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.legacy_workspace_session_permitted(uuid) to authenticated;

-- Audit reports totals only; existing Dirección authorization cannot be expanded
-- by this function, and it grants no data access or legacy approval action.
create function cl360_saas_private.legacy_access_summary()
returns jsonb language plpgsql stable security definer set search_path='' as $fn$
begin
 if cl360_saas_private.commercial_owner_state() is distinct from 'authorized' then raise exception 'commercial_owner_required' using errcode='42501'; end if;
 return jsonb_build_object(
 'mfa_grace_remaining',(select count(*) from cl360_saas_private.mfa_grace g where g.enforced_at is null and cl360_saas_private.mfa_eligible(g.user_id)),
 'roles',coalesce((select jsonb_agg(to_jsonb(x) order by x.workspace,x.shared_role) from (
   select w.name workspace,m.role::text shared_role,count(*) active_shared,
    count(*) filter(where exists(select 1 from public.cl360_saas_memberships a where a.workspace_id=m.workspace_id and a.user_id=m.user_id and a.status='active')) product,
    count(*) filter(where exists(select 1 from cl360_saas_private.legacy_access_review g where g.workspace_id=m.workspace_id and g.user_id=m.user_id and g.shared_role=m.role::text)) grandfathered,
    count(*) filter(where exists(select 1 from auth.mfa_factors f where f.user_id=m.user_id and f.status::text='verified' and f.factor_type::text='totp')) verified_totp
   from public.workspace_members m join public.cl360_saas_workspaces s using(workspace_id)
   join public.workspaces w on w.id=s.workspace_id where m.status='active'
   group by w.name,m.role
 ) x),'[]'::jsonb));
end $fn$;
create function public.cl360_saas_legacy_access_summary()
returns jsonb language sql stable security invoker set search_path='' as $fn$
 select cl360_saas_private.legacy_access_summary()
$fn$;
revoke all on function cl360_saas_private.legacy_access_summary(),public.cl360_saas_legacy_access_summary() from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.legacy_access_summary(),public.cl360_saas_legacy_access_summary() to authenticated;

-- Exact schema snapshot fingerprints, no function bodies or deleted data are published here.
DO $patch$
DECLARE obj jsonb; edit jsonb; d text; target regprocedure;
BEGIN
 FOR obj IN SELECT value FROM jsonb_array_elements('[{"signature":"public.cl360_qualtia_intake_my(uuid,uuid)","fingerprint":"eef759d0d8b48e33b26d437f77d75337","ins":[{"pos":786,"str":"(cl360_saas_private.caller_recruitment_role(p_workspace)=''recruiter'') and "}]},{"signature":"public.cl360_register_whatsapp_candidate(text,text,text,text,text,text,boolean,boolean,timestamp with time zone)","fingerprint":"ff2e2e8aaea4e3634fb88d976b5b586c","ins":[{"pos":672,"str":"\n if auth.uid() is not null then if not coalesce((cl360_saas_private.legacy_workspace_session_permitted(''c7ab2a78-08e0-4a29-8a3b-fadaf244002f''::uuid)),false) then raise exception ''cl360_mfa_or_scope_required'' using errcode=''42501''; end if; end if;\n"}]},{"signature":"public.cl360_staff_send_candidate_message(uuid,text)","fingerprint":"08ae4dad20b24fa4f3d82b00f77a2174","ins":[{"pos":346,"str":"\n if auth.uid() is not null then if not coalesce((cl360_saas_private.legacy_workspace_session_permitted(''c7ab2a78-08e0-4a29-8a3b-fadaf244002f''::uuid)),false) then raise exception ''cl360_mfa_or_scope_required'' using errcode=''42501''; end if; end if;\n"}]},{"signature":"cl360_saas_private.caller_product_role(uuid)","fingerprint":"0159beeff1227e34799e5d30cbe9e445","ins":[{"pos":575,"str":"(cl360_saas_private.mfa_session_permitted()) and "}]},{"signature":"cl360_saas_private.lock_recruiter(uuid)","fingerprint":"f173396c43227d1b1ddb88a0a5467249","ins":[{"pos":172,"str":"\n if not coalesce((cl360_saas_private.mfa_session_permitted()),false) then raise exception ''cl360_mfa_or_scope_required'' using errcode=''42501''; end if;\n"}]},{"signature":"cl360_team_private.can_read_weekly_dossier(uuid,uuid)","fingerprint":"842bfe30f54487eb645f8ab004759776","ins":[{"pos":758,"str":"(cl360_saas_private.mfa_session_permitted() and cl360_saas_private.legacy_workspace_session_permitted(target_workspace)) and "}]},{"signature":"public.cl360_messenger_inbox(uuid)","fingerprint":"25c8da57aee37e0236135474d4fa9593","ins":[{"pos":283,"str":"\n if auth.uid() is not null then if not coalesce((cl360_saas_private.legacy_workspace_session_permitted(''c7ab2a78-08e0-4a29-8a3b-fadaf244002f''::uuid)),false) then raise exception ''cl360_mfa_or_scope_required'' using errcode=''42501''; end if; end if;\n"}]},{"signature":"public.cl360_messenger_control(uuid,text)","fingerprint":"0dec5afbae8ba188c4fcfb072846e124","ins":[{"pos":323,"str":"\n if auth.uid() is not null then if not coalesce((cl360_saas_private.legacy_workspace_session_permitted(''c7ab2a78-08e0-4a29-8a3b-fadaf244002f''::uuid)),false) then raise exception ''cl360_mfa_or_scope_required'' using errcode=''42501''; end if; end if;\n"}]},{"signature":"public.cl360_messenger_memory(uuid,jsonb)","fingerprint":"415e6cb58639f525d58f605c26226e29","ins":[{"pos":476,"str":"\n if auth.uid() is not null then if not coalesce((cl360_saas_private.legacy_workspace_session_permitted(''c7ab2a78-08e0-4a29-8a3b-fadaf244002f''::uuid)),false) then raise exception ''cl360_mfa_or_scope_required'' using errcode=''42501''; end if; end if;\n"}]},{"signature":"public.cl360_thay_resume_conversation(uuid,uuid)","fingerprint":"f92efb1cd26248cb262075959624f5ba","ins":[{"pos":371,"str":"\n if not coalesce((cl360_saas_private.legacy_workspace_session_permitted(p_workspace)),false) then raise exception ''cl360_mfa_or_scope_required'' using errcode=''42501''; end if;\n"}]},{"signature":"cl360_saas_private.thay_case_officer(uuid)","fingerprint":"0002676507a9933c488f9f148a3e7cbb","ins":[{"pos":1214,"str":")"},{"pos":184,"str":"cl360_saas_private.mfa_session_permitted() AND ("}]},{"signature":"public.cl360_andy_academy(text,text,text,text,integer)","fingerprint":"169381e50fcf10579b53481f76507621","ins":[{"pos":440,"str":"\n if auth.uid() is not null then if not coalesce((cl360_saas_private.legacy_workspace_session_permitted(''c7ab2a78-08e0-4a29-8a3b-fadaf244002f''::uuid)),false) then raise exception ''cl360_mfa_or_scope_required'' using errcode=''42501''; end if; end if;\n"}]},{"signature":"public.cl360_gc_legacy_dashboard_period(uuid,date,text)","fingerprint":"db1b3b7799791ccddb1afda8b30799b8","ins":[{"pos":581,"str":"\n if not coalesce((cl360_saas_private.legacy_workspace_session_permitted(p_workspace)),false) then raise exception ''cl360_mfa_or_scope_required'' using errcode=''42501''; end if;\n"}]},{"signature":"cl360_messages_private.messenger_my_inbox(uuid)","fingerprint":"831d4c6d1b8bea0357e94c2af9121186","ins":[{"pos":295,"str":"\n if not coalesce((cl360_saas_private.legacy_workspace_session_permitted(''c7ab2a78-08e0-4a29-8a3b-fadaf244002f''::uuid)),false) then raise exception ''cl360_mfa_or_scope_required'' using errcode=''42501''; end if;\n"}]},{"signature":"cl360_saas_private.support_read_access(uuid)","fingerprint":"4a7f0c531938d96ac61554976ad79994","ins":[{"pos":261,"str":"\n if not coalesce((cl360_saas_private.mfa_session_permitted()),false) then raise exception ''cl360_mfa_or_scope_required'' using errcode=''42501''; end if;\n"}]},{"signature":"public.cl360_saas_prepare_trial(uuid)","fingerprint":"afc0eb7cee446d4ba5020a81282a4217","ins":[{"pos":199,"str":"\n if not coalesce((cl360_saas_private.mfa_session_permitted() and cl360_saas_private.mfa_live_state()=''verified''),false) then raise exception ''cl360_mfa_or_scope_required'' using errcode=''42501''; end if;\n"}]},{"signature":"cl360_saas_private.lock_team_admin(uuid)","fingerprint":"b9c318e687b07ef77eed044c764bf9fe","ins":[{"pos":173,"str":"\n if not coalesce((cl360_saas_private.mfa_session_permitted()),false) then raise exception ''cl360_mfa_or_scope_required'' using errcode=''42501''; end if;\n"}]},{"signature":"public.cl360_messenger_candidate_link(uuid,uuid,boolean)","fingerprint":"9e6c3f975975b998dd97261d73c3fa5e","ins":[{"pos":429,"str":"\n if auth.uid() is not null then if not coalesce((cl360_saas_private.legacy_workspace_session_permitted(''c7ab2a78-08e0-4a29-8a3b-fadaf244002f''::uuid)),false) then raise exception ''cl360_mfa_or_scope_required'' using errcode=''42501''; end if; end if;\n"}]},{"signature":"public.cl360_set_stage(uuid,text)","fingerprint":"59bba988cb6a982b771f2ea6e135d5ea","ins":[{"pos":236,"str":"\n if auth.uid() is not null then if not coalesce((cl360_saas_private.legacy_workspace_session_permitted(''c7ab2a78-08e0-4a29-8a3b-fadaf244002f''::uuid)),false) then raise exception ''cl360_mfa_or_scope_required'' using errcode=''42501''; end if; end if;\n"}]},{"signature":"public.cl360_messenger_recruiters()","fingerprint":"b444612c917c9578a99c5efc652c1c30","ins":[{"pos":278,"str":"\n if auth.uid() is not null then if not coalesce((cl360_saas_private.legacy_workspace_session_permitted(''c7ab2a78-08e0-4a29-8a3b-fadaf244002f''::uuid)),false) then raise exception ''cl360_mfa_or_scope_required'' using errcode=''42501''; end if; end if;\n"}]},{"signature":"public.cl360_messenger_candidate_register(uuid,text,text,text,text,text,boolean,boolean,timestamp with time zone,uuid)","fingerprint":"20393169c97e02e2991996a3f1455937","ins":[{"pos":819,"str":"\n if auth.uid() is not null then if not coalesce((cl360_saas_private.legacy_workspace_session_permitted(''c7ab2a78-08e0-4a29-8a3b-fadaf244002f''::uuid)),false) then raise exception ''cl360_mfa_or_scope_required'' using errcode=''42501''; end if; end if;\n"}]},{"signature":"public.cl360_messenger_candidate_register_v2(uuid,text,text,text,text,text,boolean,boolean,timestamp with time zone,uuid,text,text,text)","fingerprint":"5e7b5d760520bc88d5f469f86e8b1156","ins":[{"pos":954,"str":"\n if auth.uid() is not null then if not coalesce((cl360_saas_private.legacy_workspace_session_permitted(''c7ab2a78-08e0-4a29-8a3b-fadaf244002f''::uuid)),false) then raise exception ''cl360_mfa_or_scope_required'' using errcode=''42501''; end if; end if;\n"}]},{"signature":"public.cl360_take_conversation(uuid,text)","fingerprint":"8da018b69c19caf6ff527810034e4ff3","ins":[{"pos":278,"str":"\n if auth.uid() is not null then if not coalesce((cl360_saas_private.legacy_workspace_session_permitted(''c7ab2a78-08e0-4a29-8a3b-fadaf244002f''::uuid)),false) then raise exception ''cl360_mfa_or_scope_required'' using errcode=''42501''; end if; end if;\n"}]},{"signature":"public.cl360_messenger_pipeline()","fingerprint":"6c5805f240cec7540f339e375ac2f62c","ins":[{"pos":242,"str":"\n if auth.uid() is not null then if not coalesce((cl360_saas_private.legacy_workspace_session_permitted(''c7ab2a78-08e0-4a29-8a3b-fadaf244002f''::uuid)),false) then raise exception ''cl360_mfa_or_scope_required'' using errcode=''42501''; end if; end if;\n"}]},{"signature":"cl360_saas_private.platform_companies(uuid)","fingerprint":"852fa2749ea58118cac1c2456962a8ec","ins":[{"pos":208,"str":"\n if not coalesce((cl360_saas_private.mfa_session_permitted()),false) then raise exception ''cl360_mfa_or_scope_required'' using errcode=''42501''; end if;\n"}]},{"signature":"cl360_saas_private.platform_set_availability(uuid,text,text)","fingerprint":"ca402e9659159785060fd7c0c99b2c4f","ins":[{"pos":299,"str":"\n if not coalesce((cl360_saas_private.mfa_session_permitted()),false) then raise exception ''cl360_mfa_or_scope_required'' using errcode=''42501''; end if;\n"}]},{"signature":"cl360_saas_private.platform_overview()","fingerprint":"0fefa917ffd130ae6641a5013ea1e678","ins":[{"pos":223,"str":"\n if not coalesce((cl360_saas_private.mfa_session_permitted()),false) then raise exception ''cl360_mfa_or_scope_required'' using errcode=''42501''; end if;\n"}]},{"signature":"public.cl360_saas_activate_trial(uuid)","fingerprint":"217ae853b2fa63af7e9bbaaba1eea5c6","ins":[{"pos":200,"str":"\n if not coalesce((cl360_saas_private.mfa_session_permitted() and cl360_saas_private.mfa_live_state()=''verified''),false) then raise exception ''cl360_mfa_or_scope_required'' using errcode=''42501''; end if;\n"}]},{"signature":"public.cl360_saas_trial_review_queue(timestamp with time zone,uuid)","fingerprint":"f7fc788b6c4256364898abc119421504","ins":[{"pos":276,"str":"\n if not coalesce((cl360_saas_private.mfa_session_permitted() and cl360_saas_private.mfa_live_state()=''verified''),false) then raise exception ''cl360_mfa_or_scope_required'' using errcode=''42501''; end if;\n"}]},{"signature":"public.cl360_thay_my_pipeline()","fingerprint":"36db6e2bfcaddf46d0b297ee36fd881c","ins":[{"pos":605,"str":"(cl360_saas_private.legacy_workspace_session_permitted(''c7ab2a78-08e0-4a29-8a3b-fadaf244002f''::uuid)) and "}]},{"signature":"public.cl360_thay_advance(uuid,integer,text,timestamp with time zone)","fingerprint":"a88e38ca8e6938911306df0c8c0799e1","ins":[{"pos":538,"str":"\n if auth.uid() is not null then if not coalesce((cl360_saas_private.legacy_workspace_session_permitted(''c7ab2a78-08e0-4a29-8a3b-fadaf244002f''::uuid)),false) then raise exception ''cl360_mfa_or_scope_required'' using errcode=''42501''; end if; end if;\n"}]},{"signature":"public.cl360_web_my_threads()","fingerprint":"d9bb5040e5a824fbcd203a22d2e92c80","ins":[{"pos":234,"str":"\n if not coalesce((cl360_saas_private.legacy_workspace_session_permitted(''c7ab2a78-08e0-4a29-8a3b-fadaf244002f''::uuid)),false) then raise exception ''cl360_mfa_or_scope_required'' using errcode=''42501''; end if;\n"}]},{"signature":"public.cl360_web_my_history(uuid)","fingerprint":"a3b723d2ba6c3aceb8934177ee635903","ins":[{"pos":271,"str":"\n if not coalesce((cl360_saas_private.legacy_workspace_session_permitted(''c7ab2a78-08e0-4a29-8a3b-fadaf244002f''::uuid)),false) then raise exception ''cl360_mfa_or_scope_required'' using errcode=''42501''; end if;\n"}]},{"signature":"public.cl360_web_act_on_my_thread(uuid,text,text)","fingerprint":"3afa9ac0d914e3a9d950fb3d540d4747","ins":[{"pos":298,"str":"\n if not coalesce((cl360_saas_private.legacy_workspace_session_permitted(''c7ab2a78-08e0-4a29-8a3b-fadaf244002f''::uuid)),false) then raise exception ''cl360_mfa_or_scope_required'' using errcode=''42501''; end if;\n"}]},{"signature":"public.cl360_qualtia_intake_take(uuid,uuid,uuid)","fingerprint":"779cb074533b79c7751724feb643c96f","ins":[{"pos":292,"str":"\n if not coalesce((cl360_saas_private.caller_recruitment_role(p_workspace)=''recruiter''),false) then raise exception ''cl360_mfa_or_scope_required'' using errcode=''42501''; end if;\n"}]},{"signature":"public.cl360_liverpool_intake_take(uuid,uuid,uuid)","fingerprint":"b29886241974648d3684b9a7f14cc87a","ins":[{"pos":293,"str":"\n if not coalesce((cl360_saas_private.caller_recruitment_role(p_workspace)=''recruiter''),false) then raise exception ''cl360_mfa_or_scope_required'' using errcode=''42501''; end if;\n"}]},{"signature":"public.cl360_liverpool_intake_my(uuid,uuid)","fingerprint":"38a2f2e8414016607777d70d8ff4a5a9","ins":[{"pos":786,"str":"(cl360_saas_private.caller_recruitment_role(p_workspace)=''recruiter'') and "}]},{"signature":"public.cl360_gc_legacy_alias_keys(uuid)","fingerprint":"8d37d7920fe7a56595360049ddc470b4","ins":[{"pos":380,"str":"(cl360_saas_private.legacy_workspace_session_permitted(p_workspace)) and "}]},{"signature":"public.cl360_gc_my_legacy_work(uuid,text,integer,date)","fingerprint":"9ea7d01a300ece8e2d434ad6f2b16a0f","ins":[{"pos":649,"str":"\n if not coalesce((cl360_saas_private.legacy_workspace_session_permitted(p_workspace)),false) then raise exception ''cl360_mfa_or_scope_required'' using errcode=''42501''; end if;\n"}]},{"signature":"public.cl360_eterni_web_my(uuid,uuid)","fingerprint":"eab0e196979c91e02fd6455363a98f10","ins":[{"pos":965,"str":"(cl360_saas_private.caller_recruitment_role(p_workspace)=''recruiter'') and "}]},{"signature":"public.cl360_eterni_web_pending(uuid)","fingerprint":"11cb95830cc18e9cb1c1c29401a16db2","ins":[{"pos":704,"str":"(cl360_saas_private.caller_recruitment_role(p_workspace)=''recruiter'') and "}]},{"signature":"public.cl360_eterni_web_take(uuid,uuid,uuid)","fingerprint":"56ea93a27bd2472f9a60a45edfd8aa56","ins":[{"pos":293,"str":"\n if not coalesce((cl360_saas_private.caller_recruitment_role(p_workspace)=''recruiter''),false) then raise exception ''cl360_mfa_or_scope_required'' using errcode=''42501''; end if;\n"}]},{"signature":"cl360_saas_private.support_feed()","fingerprint":"a78aee5325959be2fb6370512d39b73c","ins":[{"pos":230,"str":"\n if not cl360_saas_private.mfa_session_permitted() then raise exception ''cl360_mfa_or_scope_required'' using errcode=''42501''; end if;\n"}]}]'::jsonb) LOOP
  target:=to_regprocedure(obj->>'signature');
  IF target IS NULL THEN RAISE EXCEPTION 'missing CL360 MFA target: %',obj->>'signature'; END IF;
  d:=pg_get_functiondef(target);
  IF md5(d) IS DISTINCT FROM obj->>'fingerprint' THEN RAISE EXCEPTION 'changed CL360 MFA target: %',obj->>'signature'; END IF;
  FOR edit IN SELECT value FROM jsonb_array_elements(obj->'ins') LOOP
   d:=overlay(d placing edit->>'str' from (edit->>'pos')::integer for 0);
  END LOOP;
  EXECUTE d;
 END LOOP;
END $patch$;

CREATE POLICY cl360_mfa_workspace_guard ON public.cl360_andy_preferences AS RESTRICTIVE FOR ALL TO authenticated USING (cl360_saas_private.legacy_workspace_session_permitted(workspace_id)) WITH CHECK (cl360_saas_private.legacy_workspace_session_permitted(workspace_id));
CREATE POLICY cl360_mfa_workspace_guard ON public.cl360_ats_identity_links AS RESTRICTIVE FOR ALL TO authenticated USING (cl360_saas_private.legacy_workspace_session_permitted(workspace_id)) WITH CHECK (cl360_saas_private.legacy_workspace_session_permitted(workspace_id));
CREATE POLICY cl360_mfa_workspace_guard ON public.cl360_candidates AS RESTRICTIVE FOR ALL TO authenticated USING (cl360_saas_private.legacy_workspace_session_permitted(workspace_id)) WITH CHECK (cl360_saas_private.legacy_workspace_session_permitted(workspace_id));
CREATE POLICY cl360_mfa_workspace_guard ON public.cl360_chat_messages AS RESTRICTIVE FOR ALL TO authenticated USING (cl360_saas_private.legacy_workspace_session_permitted(workspace_id)) WITH CHECK (cl360_saas_private.legacy_workspace_session_permitted(workspace_id));
CREATE POLICY cl360_mfa_workspace_guard ON public.cl360_conversations AS RESTRICTIVE FOR ALL TO authenticated USING (cl360_saas_private.legacy_workspace_session_permitted(workspace_id)) WITH CHECK (cl360_saas_private.legacy_workspace_session_permitted(workspace_id));
CREATE POLICY cl360_mfa_workspace_guard ON public.cl360_events AS RESTRICTIVE FOR ALL TO authenticated USING (cl360_saas_private.legacy_workspace_session_permitted(workspace_id)) WITH CHECK (cl360_saas_private.legacy_workspace_session_permitted(workspace_id));
CREATE POLICY cl360_mfa_workspace_guard ON public.cl360_followups AS RESTRICTIVE FOR ALL TO authenticated USING (cl360_saas_private.legacy_workspace_session_permitted(workspace_id)) WITH CHECK (cl360_saas_private.legacy_workspace_session_permitted(workspace_id));
CREATE POLICY cl360_mfa_workspace_guard ON public.cl360_funnel_events AS RESTRICTIVE FOR ALL TO authenticated USING (cl360_saas_private.legacy_workspace_session_permitted(workspace_id)) WITH CHECK (cl360_saas_private.legacy_workspace_session_permitted(workspace_id));
CREATE POLICY cl360_mfa_workspace_guard ON public.cl360_preliminary_dossiers AS RESTRICTIVE FOR ALL TO authenticated USING (cl360_saas_private.legacy_workspace_session_permitted(workspace_id)) WITH CHECK (cl360_saas_private.legacy_workspace_session_permitted(workspace_id));
CREATE POLICY cl360_mfa_workspace_guard ON public.cl360_recruiter_profiles AS RESTRICTIVE FOR ALL TO authenticated USING (cl360_saas_private.legacy_workspace_session_permitted(workspace_id)) WITH CHECK (cl360_saas_private.legacy_workspace_session_permitted(workspace_id));
CREATE POLICY cl360_mfa_workspace_guard ON public.cl360_recruitment_teams AS RESTRICTIVE FOR ALL TO authenticated USING (cl360_saas_private.legacy_workspace_session_permitted(workspace_id)) WITH CHECK (cl360_saas_private.legacy_workspace_session_permitted(workspace_id));
CREATE POLICY cl360_mfa_workspace_guard ON public.cl360_weekly_goals AS RESTRICTIVE FOR ALL TO authenticated USING (cl360_saas_private.legacy_workspace_session_permitted(workspace_id)) WITH CHECK (cl360_saas_private.legacy_workspace_session_permitted(workspace_id));
CREATE POLICY cl360_mfa_workspace_guard ON public.cl360_weekly_work_records AS RESTRICTIVE FOR ALL TO authenticated USING (cl360_saas_private.legacy_workspace_session_permitted(workspace_id)) WITH CHECK (cl360_saas_private.legacy_workspace_session_permitted(workspace_id));
CREATE POLICY cl360_mfa_workspace_guard ON public.contact_channels AS RESTRICTIVE FOR ALL TO authenticated USING (cl360_saas_private.legacy_workspace_session_permitted(workspace_id)) WITH CHECK (cl360_saas_private.legacy_workspace_session_permitted(workspace_id));
CREATE POLICY cl360_mfa_workspace_guard ON public.contacts AS RESTRICTIVE FOR ALL TO authenticated USING (cl360_saas_private.legacy_workspace_session_permitted(workspace_id)) WITH CHECK (cl360_saas_private.legacy_workspace_session_permitted(workspace_id));
CREATE POLICY cl360_mfa_workspace_guard ON public.conversation_messages AS RESTRICTIVE FOR ALL TO authenticated USING (cl360_saas_private.legacy_workspace_session_permitted(workspace_id)) WITH CHECK (cl360_saas_private.legacy_workspace_session_permitted(workspace_id));
CREATE POLICY cl360_mfa_workspace_guard ON public.conversations AS RESTRICTIVE FOR ALL TO authenticated USING (cl360_saas_private.legacy_workspace_session_permitted(workspace_id)) WITH CHECK (cl360_saas_private.legacy_workspace_session_permitted(workspace_id));
CREATE POLICY cl360_mfa_workspace_guard ON public.messenger_channel_configs AS RESTRICTIVE FOR ALL TO authenticated USING (cl360_saas_private.legacy_workspace_session_permitted(workspace_id)) WITH CHECK (cl360_saas_private.legacy_workspace_session_permitted(workspace_id));
commit;
