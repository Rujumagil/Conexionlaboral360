-- Run only against the local three-response synthetic QA thread.
BEGIN;
select set_config('cl360.qa.scope', :'p', true) is not null;
DO $$
DECLARE
 p jsonb:=current_setting('cl360.qa.scope')::jsonb;
 w uuid:=(p->>'workspaceId')::uuid;
 t uuid:=(p->>'conversationId')::uuid;
 n int; d int; c int; u int;
BEGIN
 select count(*),count(distinct external_message_id)
 into n,d from public.conversation_messages
 where workspace_id=w and conversation_id=t and direction='outgoing';
 select count(*) filter(where completed_at is not null),
        count(*) filter(where completed_at is null)
 into c,u from public.cl360_saas_messenger_send_claims
 where workspace_id=w and conversation_id=t;
 if n<>3 or d<>3 or c<>3 or u<>0 then
  raise exception 'Multiple replies regression failed';
 end if;
 raise notice 'CL360 MULTIPLE REPLIES PASS';
END $$;
ROLLBACK;
