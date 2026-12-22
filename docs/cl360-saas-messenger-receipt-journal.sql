-- CL360 1C.3a: durable outbound receipt journal. Disposable QA only.
-- No provider calls, no history projection, no release/retry, no scope provisioning.
-- Apply after cl360-saas-messenger-send-authorization.sql.
begin;
create table if not exists public.cl360_saas_messenger_send_journal (
 workspace_id uuid not null,
 request_id uuid not null,
 target jsonb not null,
 body text not null check(length(body) between 1 and 2000 and btrim(body)<>''),
 state text not null default 'reserved' check(state in ('reserved','not_dispatched','unconfirmed','accepted_history_pending')),
 page_id text not null check(page_id ~ '^[0-9]{1,40}$'),
 recipient text not null check(recipient ~ '^[0-9]{1,40}$'),
 provider_message_id text check(length(provider_message_id) between 1 and 512 and provider_message_id collate "C" ~ '^[!-~]+,
 accepted_at timestamptz,
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp(),
 primary key(workspace_id,request_id),
 foreign key(workspace_id,request_id) references public.cl360_saas_messenger_send_claims(workspace_id,request_id) on delete restrict,
 check ((state='accepted_history_pending')=(provider_message_id is not null)),
 check ((state='accepted_history_pending')=(accepted_at is not null))
);
create unique index if not exists cl360_saas_messenger_journal_provider_receipt
 on public.cl360_saas_messenger_send_journal(page_id,provider_message_id)
 where provider_message_id is not null;
alter table public.cl360_saas_messenger_send_journal enable row level security;
revoke all on public.cl360_saas_messenger_send_journal from public,anon,authenticated,service_role;

-- New adapter must reserve with exact target AND body before attempting dispatch.
-- Retire the previous service-facing reservation RPC; this wrapper calls it as owner.
-- Old claims are not backfilled: there is no trustworthy snapshot.
create or replace function public.cl360_saas_messenger_reserve_journal(
 p_workspace uuid,p_actor uuid,p_conversation uuid,p_request uuid,p_expected jsonb,p_body text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_body is null or length(p_body)>2000 or btrim(p_body)='' then return false;end if;
 if public.cl360_saas_messenger_reserve_send(p_workspace,p_actor,p_conversation,p_request,p_expected) is distinct from true then return false;end if;
 insert into public.cl360_saas_messenger_send_journal(workspace_id,request_id,target,body,page_id,recipient)
 values(p_workspace,p_request,p_expected,p_body,p_expected->>'page_id',p_expected->>'recipient');
 return true;
end $$;

-- Receipt supplied only by trusted server adapter, after a provider response.
-- Reconciliation must preserve historical authorization even if the recruiter
-- has since been reassigned or the reply window has expired.
-- No status is a confirmation of delivery to the recipient.
create or replace function public.cl360_saas_messenger_journal_outcome(
 p_workspace uuid,p_actor uuid,p_conversation uuid,p_request uuid,p_expected jsonb,
 p_state text,p_recipient text default null,p_message_id text default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare j record;
begin
 if p_state is null or p_state not in ('not_dispatched','unconfirmed','accepted_history_pending') then return false;end if;
 select x.* into j from public.cl360_saas_messenger_send_journal x
 join public.cl360_saas_messenger_send_claims c using(workspace_id,request_id)
 where x.workspace_id=p_workspace and x.request_id=p_request and c.actor_id=p_actor and c.conversation_id=p_conversation
 for update of x;
 if not found or p_expected is distinct from j.target then return false;end if;
 if p_state='accepted_history_pending' then
  if p_recipient is distinct from j.recipient or p_message_id is null or length(p_message_id) not between 1 and 512 or p_message_id collate "C" !~ '^[!-~]+ then return false;end if;
 elsif p_recipient is not null or p_message_id is not null then return false;end if;
 -- Same outcome may be repeated idempotently after a lost response.
 if j.state=p_state then return j.provider_message_id is not distinct from p_message_id;end if;
 -- No guessing, no escalation of uncertainty, no accepted receipt overwrite.
 if j.state<>'reserved' then return false;end if;
 update public.cl360_saas_messenger_send_journal
 set state=p_state,provider_message_id=p_message_id,
 accepted_at=case when p_state='accepted_history_pending' then clock_timestamp() else null end,
 updated_at=clock_timestamp()
 where workspace_id=p_workspace and request_id=p_request;
 return true;
exception when unique_violation then return false;
end $$;
revoke all on function public.cl360_saas_messenger_reserve_journal(uuid,uuid,uuid,uuid,jsonb,text),
 public.cl360_saas_messenger_journal_outcome(uuid,uuid,uuid,uuid,jsonb,text,text,text) from public,anon,authenticated,service_role;
revoke execute on function public.cl360_saas_messenger_reserve_send(uuid,uuid,uuid,uuid,jsonb) from service_role;
grant execute on function public.cl360_saas_messenger_reserve_journal(uuid,uuid,uuid,uuid,jsonb,text),
 public.cl360_saas_messenger_journal_outcome(uuid,uuid,uuid,uuid,jsonb,text,text,text) to service_role;
commit;
),
 accepted_at timestamptz,
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp(),
 primary key(workspace_id,request_id),
 foreign key(workspace_id,request_id) references public.cl360_saas_messenger_send_claims(workspace_id,request_id) on delete restrict,
 check ((state='accepted_history_pending')=(provider_message_id is not null)),
 check ((state='accepted_history_pending')=(accepted_at is not null))
);
create unique index if not exists cl360_saas_messenger_journal_provider_receipt
 on public.cl360_saas_messenger_send_journal(page_id,provider_message_id)
 where provider_message_id is not null;
alter table public.cl360_saas_messenger_send_journal enable row level security;
revoke all on public.cl360_saas_messenger_send_journal from public,anon,authenticated,service_role;

-- New adapter must reserve with exact target AND body before attempting dispatch.
-- Retire the previous service-facing reservation RPC; this wrapper calls it as owner.
-- Old claims are not backfilled: there is no trustworthy snapshot.
create or replace function public.cl360_saas_messenger_reserve_journal(
 p_workspace uuid,p_actor uuid,p_conversation uuid,p_request uuid,p_expected jsonb,p_body text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_body is null or length(p_body)>2000 or btrim(p_body)='' then return false;end if;
 if public.cl360_saas_messenger_reserve_send(p_workspace,p_actor,p_conversation,p_request,p_expected) is distinct from true then return false;end if;
 insert into public.cl360_saas_messenger_send_journal(workspace_id,request_id,target,body,page_id,recipient)
 values(p_workspace,p_request,p_expected,p_body,p_expected->>'page_id',p_expected->>'recipient');
 return true;
end $$;

-- Receipt supplied only by trusted server adapter, after a provider response.
-- Reconciliation must preserve historical authorization even if the recruiter
-- has since been reassigned or the reply window has expired.
-- No status is a confirmation of delivery to the recipient.
create or replace function public.cl360_saas_messenger_journal_outcome(
 p_workspace uuid,p_actor uuid,p_conversation uuid,p_request uuid,p_expected jsonb,
 p_state text,p_recipient text default null,p_message_id text default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare j record;
begin
 if p_state is null or p_state not in ('not_dispatched','unconfirmed','accepted_history_pending') then return false;end if;
 select x.* into j from public.cl360_saas_messenger_send_journal x
 join public.cl360_saas_messenger_send_claims c using(workspace_id,request_id)
 where x.workspace_id=p_workspace and x.request_id=p_request and c.actor_id=p_actor and c.conversation_id=p_conversation
 for update of x;
 if not found or p_expected is distinct from j.target then return false;end if;
 if p_state='accepted_history_pending' then
  if p_recipient is distinct from j.recipient or p_message_id is null or p_message_id collate "C" !~ '^[!-~]{1,512}$' then return false;end if;
 elsif p_recipient is not null or p_message_id is not null then return false;end if;
 -- Same outcome may be repeated idempotently after a lost response.
 if j.state=p_state then return j.provider_message_id is not distinct from p_message_id;end if;
 -- No guessing, no escalation of uncertainty, no accepted receipt overwrite.
 if j.state<>'reserved' then return false;end if;
 update public.cl360_saas_messenger_send_journal
 set state=p_state,provider_message_id=p_message_id,
 accepted_at=case when p_state='accepted_history_pending' then clock_timestamp() else null end,
 updated_at=clock_timestamp()
 where workspace_id=p_workspace and request_id=p_request;
 return true;
exception when unique_violation then return false;
end $$;
revoke all on function public.cl360_saas_messenger_reserve_journal(uuid,uuid,uuid,uuid,jsonb,text),
 public.cl360_saas_messenger_journal_outcome(uuid,uuid,uuid,uuid,jsonb,text,text,text) from public,anon,authenticated,service_role;
revoke execute on function public.cl360_saas_messenger_reserve_send(uuid,uuid,uuid,uuid,jsonb) from service_role;
grant execute on function public.cl360_saas_messenger_reserve_journal(uuid,uuid,uuid,uuid,jsonb,text),
 public.cl360_saas_messenger_journal_outcome(uuid,uuid,uuid,uuid,jsonb,text,text,text) to service_role;
commit;
 then return false;end if;
 elsif p_recipient is not null or p_message_id is not null then return false;end if;
 -- Same outcome may be repeated idempotently after a lost response.
 if j.state=p_state then return j.provider_message_id is not distinct from p_message_id;end if;
 -- No guessing, no escalation of uncertainty, no accepted receipt overwrite.
 if j.state<>'reserved' then return false;end if;
 update public.cl360_saas_messenger_send_journal
 set state=p_state,provider_message_id=p_message_id,
 accepted_at=case when p_state='accepted_history_pending' then clock_timestamp() else null end,
 updated_at=clock_timestamp()
 where workspace_id=p_workspace and request_id=p_request;
 return true;
exception when unique_violation then return false;
end $$;
revoke all on function public.cl360_saas_messenger_reserve_journal(uuid,uuid,uuid,uuid,jsonb,text),
 public.cl360_saas_messenger_journal_outcome(uuid,uuid,uuid,uuid,jsonb,text,text,text) from public,anon,authenticated,service_role;
revoke execute on function public.cl360_saas_messenger_reserve_send(uuid,uuid,uuid,uuid,jsonb) from service_role;
grant execute on function public.cl360_saas_messenger_reserve_journal(uuid,uuid,uuid,uuid,jsonb,text),
 public.cl360_saas_messenger_journal_outcome(uuid,uuid,uuid,uuid,jsonb,text,text,text) to service_role;
commit;
),
 accepted_at timestamptz,
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp(),
 primary key(workspace_id,request_id),
 foreign key(workspace_id,request_id) references public.cl360_saas_messenger_send_claims(workspace_id,request_id) on delete restrict,
 check ((state='accepted_history_pending')=(provider_message_id is not null)),
 check ((state='accepted_history_pending')=(accepted_at is not null))
);
create unique index if not exists cl360_saas_messenger_journal_provider_receipt
 on public.cl360_saas_messenger_send_journal(page_id,provider_message_id)
 where provider_message_id is not null;
alter table public.cl360_saas_messenger_send_journal enable row level security;
revoke all on public.cl360_saas_messenger_send_journal from public,anon,authenticated,service_role;

-- New adapter must reserve with exact target AND body before attempting dispatch.
-- Retire the previous service-facing reservation RPC; this wrapper calls it as owner.
-- Old claims are not backfilled: there is no trustworthy snapshot.
create or replace function public.cl360_saas_messenger_reserve_journal(
 p_workspace uuid,p_actor uuid,p_conversation uuid,p_request uuid,p_expected jsonb,p_body text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_body is null or length(p_body)>2000 or btrim(p_body)='' then return false;end if;
 if public.cl360_saas_messenger_reserve_send(p_workspace,p_actor,p_conversation,p_request,p_expected) is distinct from true then return false;end if;
 insert into public.cl360_saas_messenger_send_journal(workspace_id,request_id,target,body,page_id,recipient)
 values(p_workspace,p_request,p_expected,p_body,p_expected->>'page_id',p_expected->>'recipient');
 return true;
end $$;

-- Receipt supplied only by trusted server adapter, after a provider response.
-- Reconciliation must preserve historical authorization even if the recruiter
-- has since been reassigned or the reply window has expired.
-- No status is a confirmation of delivery to the recipient.
create or replace function public.cl360_saas_messenger_journal_outcome(
 p_workspace uuid,p_actor uuid,p_conversation uuid,p_request uuid,p_expected jsonb,
 p_state text,p_recipient text default null,p_message_id text default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare j record;
begin
 if p_state is null or p_state not in ('not_dispatched','unconfirmed','accepted_history_pending') then return false;end if;
 select x.* into j from public.cl360_saas_messenger_send_journal x
 join public.cl360_saas_messenger_send_claims c using(workspace_id,request_id)
 where x.workspace_id=p_workspace and x.request_id=p_request and c.actor_id=p_actor and c.conversation_id=p_conversation
 for update of x;
 if not found or p_expected is distinct from j.target then return false;end if;
 if p_state='accepted_history_pending' then
  if p_recipient is distinct from j.recipient or p_message_id is null or p_message_id collate "C" !~ '^[!-~]{1,512}$' then return false;end if;
 elsif p_recipient is not null or p_message_id is not null then return false;end if;
 -- Same outcome may be repeated idempotently after a lost response.
 if j.state=p_state then return j.provider_message_id is not distinct from p_message_id;end if;
 -- No guessing, no escalation of uncertainty, no accepted receipt overwrite.
 if j.state<>'reserved' then return false;end if;
 update public.cl360_saas_messenger_send_journal
 set state=p_state,provider_message_id=p_message_id,
 accepted_at=case when p_state='accepted_history_pending' then clock_timestamp() else null end,
 updated_at=clock_timestamp()
 where workspace_id=p_workspace and request_id=p_request;
 return true;
exception when unique_violation then return false;
end $$;
revoke all on function public.cl360_saas_messenger_reserve_journal(uuid,uuid,uuid,uuid,jsonb,text),
 public.cl360_saas_messenger_journal_outcome(uuid,uuid,uuid,uuid,jsonb,text,text,text) from public,anon,authenticated,service_role;
revoke execute on function public.cl360_saas_messenger_reserve_send(uuid,uuid,uuid,uuid,jsonb) from service_role;
grant execute on function public.cl360_saas_messenger_reserve_journal(uuid,uuid,uuid,uuid,jsonb,text),
 public.cl360_saas_messenger_journal_outcome(uuid,uuid,uuid,uuid,jsonb,text,text,text) to service_role;
commit;
