-- CL360 1C.8 candidate: one unresolved claim per thread, never release uncertainty.
BEGIN;
ALTER TABLE public.cl360_saas_messenger_send_claims ADD COLUMN IF NOT EXISTS completed_at timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS cl360_saas_messenger_one_unresolved_claim ON public.cl360_saas_messenger_send_claims(workspace_id,conversation_id) WHERE completed_at IS NULL;
DO $$ DECLARE n text; BEGIN
 SELECT c.conname INTO n FROM pg_constraint c
 WHERE c.conrelid='public.cl360_saas_messenger_send_claims'::regclass AND c.contype='u'
 AND (SELECT array_agg(a.attname::text ORDER BY k.ord) FROM unnest(c.conkey) WITH ORDINALITY k(attnum,ord) JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.attnum)=ARRAY['workspace_id','conversation_id']::text[];
 IF n IS NOT NULL THEN EXECUTE format('ALTER TABLE public.cl360_saas_messenger_send_claims DROP CONSTRAINT %I',n); END IF;
END $$;
UPDATE public.cl360_saas_messenger_send_claims c SET completed_at=clock_timestamp()
FROM public.cl360_saas_messenger_send_journal j
JOIN public.cl360_saas_messenger_history_receipts h USING(workspace_id,request_id)
JOIN public.conversation_messages m ON m.id=h.message_id
WHERE c.workspace_id=j.workspace_id AND c.request_id=j.request_id AND c.completed_at IS NULL
 AND j.state='accepted_history_pending' AND j.provider_message_id IS NOT NULL
 AND m.workspace_id=c.workspace_id AND m.conversation_id=c.conversation_id AND m.sender_user_id=c.actor_id
 AND m.contact_id::text=(j.target->>'contact_id') AND m.direction::text='outgoing' AND m.message_type::text='text'
 AND m.external_message_id=j.page_id||':'||j.provider_message_id AND m.body=j.body
 AND m.metadata @> jsonb_build_object('provider','messenger','source','cl360_saas_staff','page_id',j.page_id,'cl360_request_id',c.request_id::text);

-- CL360 1C.3b: project an accepted receipt into canonical conversation history.
-- Disposable QA only. No provider call, release, retries, or activation.
-- Requires the preceding journal and a canonical UNIQUE(workspace_id,external_message_id)
-- arbiter (supports the production partial index WHERE external_message_id IS NOT NULL); if unavailable, projection fails closed and the journal remains pending.

create table if not exists public.cl360_saas_messenger_history_receipts (
 workspace_id uuid not null,
 request_id uuid not null,
 message_id uuid not null unique,
 recorded_at timestamptz not null default clock_timestamp(),
 primary key(workspace_id,request_id),
 foreign key(workspace_id,request_id) references public.cl360_saas_messenger_send_journal(workspace_id,request_id) on delete restrict
);
alter table public.cl360_saas_messenger_history_receipts enable row level security;
revoke all on public.cl360_saas_messenger_history_receipts from public,anon,authenticated,service_role;

-- No caller-supplied body, recipient, status, timestamp or provider receipt.
-- Durable receipt is committed separately before this RPC.
create or replace function public.cl360_saas_messenger_project_history(
 p_workspace uuid,p_actor uuid,p_conversation uuid,p_request uuid,p_expected jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare j record; existing_id uuid; mapped_id uuid; ext text; meta jsonb;
 v_contact uuid; v_count integer;
begin
 select x.* into j from public.cl360_saas_messenger_send_journal x
 join public.cl360_saas_messenger_send_claims c using(workspace_id,request_id)
 where x.workspace_id=p_workspace and x.request_id=p_request
 and c.actor_id=p_actor and c.conversation_id=p_conversation
 for update of x;
 if not found or j.state<>'accepted_history_pending' or p_expected is distinct from j.target then return false;end if;
 v_contact:=(j.target->>'contact_id')::uuid;
 -- Reassignment/expired send window does not erase history, but an identity
 -- change or foreign workspace must never redirect the accepted response.
 perform 1 from public.conversations c join public.contacts k
 on k.id=c.contact_id and k.workspace_id=c.workspace_id
 where c.id=p_conversation and c.workspace_id=p_workspace and c.channel='messenger'
 and c.contact_id=v_contact and c.metadata->>'page_id'=j.page_id and c.metadata->>'psid'=j.recipient
 for update of c;
 if not found then return false;end if;
 if (select count(*) from public.channel_connections c where c.provider='meta_direct' and c.channel='messenger' and c.external_resource_id=j.page_id)<>1
 or not exists(select 1 from public.channel_connections c where c.provider='meta_direct' and c.channel='messenger'
 and c.external_resource_id=j.page_id and c.workspace_id=p_workspace) then return false;end if;
 ext:=j.page_id||':'||j.provider_message_id;
 meta:=jsonb_build_object('provider','messenger','source','cl360_saas_staff','page_id',j.page_id,'cl360_request_id',p_request::text);
 -- No adoption of an unidentified echo, another tenant's receipt or a
 -- conflicting original message. The receipt stays pending for investigation.
 select count(*) into v_count from public.conversation_messages m where m.external_message_id=ext;
 if v_count>1 then return false;end if;
 select r.message_id into mapped_id from public.cl360_saas_messenger_history_receipts r
 where r.workspace_id=p_workspace and r.request_id=p_request;
 if mapped_id is not null and v_count=0 then return false;end if; -- do not resurrect deleted history
 if v_count=0 then
  insert into public.conversation_messages
   (id,workspace_id,conversation_id,contact_id,sender_user_id,direction,message_type,body,external_message_id,status,sent_at,created_at,metadata)
   values(gen_random_uuid(),p_workspace,p_conversation,v_contact,p_actor,'outgoing','text',j.body,ext,'sent',j.accepted_at,j.accepted_at,meta)
   on conflict(workspace_id,external_message_id) where external_message_id is not null do nothing;
 end if;
 -- Also check rows introduced concurrently by the canonical writer.
 if (select count(*) from public.conversation_messages m where m.external_message_id=ext)<>1 then raise exception 'history_conflict' using errcode='P0001';end if;
 -- Reconcile an authenticated, previously persisted Meta echo, never an arbitrary row.
 if mapped_id is null then
  update public.conversation_messages m
  set sender_user_id=p_actor, metadata=m.metadata||meta
  where m.workspace_id=p_workspace and m.conversation_id=p_conversation
   and m.contact_id=v_contact and m.external_message_id=ext
   and m.sender_user_id is null and m.direction::text='outgoing'
   and m.message_type::text='text' and m.body=j.body
   and m.metadata @> jsonb_build_object('provider','messenger','page_id',j.page_id,'psid',j.recipient,'is_echo',true)
   and not (m.metadata ? 'cl360_request_id') and not (m.metadata ? 'source')
   and exists (select 1 from public.webhook_receipts e
    where e.provider='messenger' and e.external_event_id=ext and e.page_id=j.page_id
     and e.status='completed' and e.payload->>'page_id'=j.page_id
     and e.payload->'event'=m.metadata->'raw_event'
     and e.payload#>>'{event,sender,id}'=j.page_id
     and e.payload#>>'{event,recipient,id}'=j.recipient
     and e.payload#>>'{event,message,mid}'=j.provider_message_id
     and e.payload#>>'{event,message,text}'=j.body
     and e.payload#>'{event,message,is_echo}'='true'::jsonb);
 end if;
 select m.id into existing_id from public.conversation_messages m
 where m.external_message_id=ext and m.workspace_id=p_workspace and m.conversation_id=p_conversation
 and m.contact_id=v_contact and m.sender_user_id=p_actor and m.direction::text='outgoing'
 and m.message_type::text='text' and m.body=j.body and m.metadata @> meta;
 if not found or (mapped_id is not null and mapped_id<>existing_id) then raise exception 'history_conflict' using errcode='P0001';end if;
 if mapped_id is not null then
 update public.cl360_saas_messenger_send_claims set completed_at=clock_timestamp() where workspace_id=p_workspace and request_id=p_request and completed_at is null;
  return true;
 end if;
 insert into public.cl360_saas_messenger_history_receipts(workspace_id,request_id,message_id)
 values(p_workspace,p_request,existing_id);
 update public.cl360_saas_messenger_send_claims set completed_at=clock_timestamp() where workspace_id=p_workspace and request_id=p_request and completed_at is null;
 -- A newer incoming message must not have its preview overwritten.
 update public.conversations set last_message_at=j.accepted_at,last_message_preview=left(j.body,160)
 where workspace_id=p_workspace and id=p_conversation and (last_message_at is null or last_message_at<j.accepted_at);
 return true;
exception when unique_violation or invalid_column_reference or raise_exception then return false;
end $$;
revoke all on function public.cl360_saas_messenger_project_history(uuid,uuid,uuid,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_messenger_project_history(uuid,uuid,uuid,uuid,jsonb) to service_role;


-- Candidate: server-only availability, never dispatches or provisions a scope.

CREATE OR REPLACE FUNCTION public.cl360_saas_messenger_send_availability(p_workspace uuid,p_actor uuid,p_conversation uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE t jsonb;
BEGIN
 t:=public.cl360_saas_messenger_send_target(p_workspace,p_actor,p_conversation);
 IF t IS NULL THEN RETURN jsonb_build_object('canSend',false,'reason','NOT_AUTHORIZED'); END IF;
 IF EXISTS(SELECT 1 FROM public.cl360_saas_messenger_send_claims WHERE workspace_id=p_workspace AND conversation_id=p_conversation AND completed_at IS NULL) THEN
  RETURN jsonb_build_object('canSend',false,'reason','ALREADY_RESERVED');
 END IF;
 RETURN jsonb_build_object('canSend',true,'reason','AVAILABLE','windowClosesAt',(t->>'inbound_at')::timestamptz+interval '24 hours');
END $$;
REVOKE ALL ON FUNCTION public.cl360_saas_messenger_send_availability(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cl360_saas_messenger_send_availability(uuid,uuid,uuid) TO service_role;


COMMIT;
