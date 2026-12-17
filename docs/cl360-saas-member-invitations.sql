-- CL360 SaaS 1B2: separate product invitations. Requires 1A and 1B1.
-- No mail delivery, operator UI, subscriptions or production calls.
begin;
create table if not exists public.cl360_saas_invitations (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.cl360_saas_workspaces(workspace_id) on delete cascade,
 email text not null check (email=lower(btrim(email)) and char_length(email) between 5 and 320),
 role text not null check (role in ('owner','admin','supervisor','recruiter','collaborator')),
 token_hash bytea not null unique check (octet_length(token_hash)=32),
 status text not null default 'pending' check (status in ('pending','accepted','revoked','expired')),
 expires_at timestamptz not null,
 accepted_by uuid references public.profiles(id) on delete set null,
 accepted_at timestamptz,
 created_at timestamptz not null default now()
);
create unique index if not exists cl360_saas_invitations_one_pending on public.cl360_saas_invitations(workspace_id,email) where status='pending';
alter table public.cl360_saas_invitations enable row level security;
revoke all on public.cl360_saas_invitations from public,anon,authenticated,service_role;
grant select,insert,update on public.cl360_saas_invitations to service_role;

-- Also enforce parent organization status in the 1A membership check.
create or replace function cl360_saas_private.caller_product_role(p_workspace uuid)
returns text language sql stable security definer set search_path=''
as $$
 select a.role from public.cl360_saas_memberships a
 join public.cl360_saas_workspaces s on s.workspace_id=a.workspace_id
 join public.workspace_members m on m.workspace_id=a.workspace_id and m.user_id=a.user_id
 join public.workspaces w on w.id=a.workspace_id
 join public.organizations o on o.id=w.organization_id
 where a.workspace_id=p_workspace and a.user_id=(select auth.uid())
 and a.status='active' and s.status='active' and m.status='active' and w.status='active' and o.status='active'
$$;
revoke all on function cl360_saas_private.caller_product_role(uuid) from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.caller_product_role(uuid) to authenticated;

-- Trusted service only. Operator authorization and seat limits are required
-- at the future server endpoint; never expose service key to the browser.
create or replace function public.cl360_saas_issue_invitation(p_workspace uuid,p_email text,p_role text)
returns jsonb language plpgsql security invoker set search_path=''
as $$
declare v_email text:=lower(btrim(p_email)); v_token uuid:=gen_random_uuid(); v_id uuid;
begin
 if p_workspace is null or v_email is null or char_length(v_email) not between 5 and 320
 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
 or p_role is null or p_role not in ('owner','admin','supervisor','recruiter','collaborator')
 then raise exception 'invalid_invitation' using errcode='22023'; end if;
 perform 1 from public.cl360_saas_workspaces s join public.workspaces w on w.id=s.workspace_id
 join public.organizations o on o.id=w.organization_id
 where s.workspace_id=p_workspace and s.status='active' and w.status='active' and o.status='active'
 for update of s for share of w,o;
 if not found then raise exception 'workspace_not_available' using errcode='42501'; end if;
 update public.cl360_saas_invitations set status='expired'
 where workspace_id=p_workspace and email=v_email and status='pending' and expires_at<=clock_timestamp();
 insert into public.cl360_saas_invitations(workspace_id,email,role,token_hash,expires_at)
 values(p_workspace,v_email,p_role,sha256(convert_to(v_token::text,'UTF8')),clock_timestamp()+interval '7 days')
 returning id into v_id;
 -- Token returned once to the trusted delivery service; do not log or persist in plaintext.
 return jsonb_build_object('id',v_id,'token',v_token,'workspace_id',p_workspace);
end $$;
revoke all on function public.cl360_saas_issue_invitation(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_issue_invitation(uuid,text,text) to service_role;

create or replace function public.cl360_saas_revoke_invitation(p_workspace uuid,p_invitation uuid)
returns boolean language plpgsql security invoker set search_path=''
as $$
begin
 update public.cl360_saas_invitations set status='revoked'
 where id=p_invitation and workspace_id=p_workspace and status='pending';
 return found;
end $$;
revoke all on function public.cl360_saas_revoke_invitation(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_revoke_invitation(uuid,uuid) to service_role;

-- Narrow private definer; only the authenticated caller can accept their own
-- verified email. Public API is a security-invoker wrapper, not a definer.
create or replace function cl360_saas_private.accept_invitation(p_token uuid)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_user uuid:=auth.uid(); v_email text; v_workspace uuid;
 v_inv public.cl360_saas_invitations%rowtype; v_status text;
begin
 if v_user is null or p_token is null then raise exception 'invitation_unavailable' using errcode='42501'; end if;
 select lower(btrim(email)) into v_email from auth.users
 where id=v_user and email_confirmed_at is not null for share;
 if v_email is null then raise exception 'invitation_unavailable' using errcode='42501'; end if;
 select workspace_id into v_workspace from public.cl360_saas_invitations
 where token_hash=sha256(convert_to(p_token::text,'UTF8'));
 if not found then raise exception 'invitation_unavailable' using errcode='42501'; end if;
 -- Consistent order with issue: activation first, invitation next.
 perform 1 from public.cl360_saas_workspaces s join public.workspaces w on w.id=s.workspace_id
 join public.organizations o on o.id=w.organization_id
 where s.workspace_id=v_workspace and s.status='active' and w.status='active' and o.status='active'
 for update of s for share of w,o;
 if not found then raise exception 'invitation_unavailable' using errcode='42501'; end if;
 select * into v_inv from public.cl360_saas_invitations
 where workspace_id=v_workspace and token_hash=sha256(convert_to(p_token::text,'UTF8')) for update;
 if not found or v_inv.status<>'pending' or v_inv.expires_at<=clock_timestamp() or v_inv.email<>v_email
 then raise exception 'invitation_unavailable' using errcode='42501'; end if;
 if not exists(select 1 from public.profiles where id=v_user)
 then raise exception 'invitation_unavailable' using errcode='42501'; end if;
 -- Never restore an inactive existing shared membership or rewrite its role.
 select status into v_status from public.workspace_members where workspace_id=v_workspace and user_id=v_user for update;
 if not found then
   insert into public.workspace_members(workspace_id,user_id,role,status)
   values(v_workspace,v_user,'viewer','active') on conflict(workspace_id,user_id) do nothing;
   select status into v_status from public.workspace_members where workspace_id=v_workspace and user_id=v_user for update;
 end if;
 if v_status is distinct from 'active' then raise exception 'invitation_unavailable' using errcode='42501'; end if;
 if exists(select 1 from public.cl360_saas_memberships where workspace_id=v_workspace and user_id=v_user)
 then raise exception 'invitation_unavailable' using errcode='42501'; end if;
 insert into public.cl360_saas_memberships(workspace_id,user_id,role,status)
 values(v_workspace,v_user,v_inv.role,'active');
 update public.cl360_saas_invitations set status='accepted',accepted_by=v_user,accepted_at=clock_timestamp() where id=v_inv.id;
 return jsonb_build_object('accepted',true,'workspace_id',v_workspace,'role',v_inv.role);
end $$;
revoke all on function cl360_saas_private.accept_invitation(uuid) from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.accept_invitation(uuid) to authenticated;
create or replace function public.cl360_saas_accept_invitation(p_token uuid)
returns jsonb language sql security invoker set search_path=''
as $$ select cl360_saas_private.accept_invitation(p_token) $$;
revoke all on function public.cl360_saas_accept_invitation(uuid) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_accept_invitation(uuid) to authenticated;
commit;
