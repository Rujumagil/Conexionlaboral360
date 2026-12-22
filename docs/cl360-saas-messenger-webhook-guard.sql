-- Candidate: apply after verifying all canonical webhook callers use service_role.
-- Never enables messaging or provisions a real connection.
BEGIN;
REVOKE EXECUTE ON FUNCTION public.process_meta_messenger_payload(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.process_meta_messenger_payload(jsonb) TO service_role;
REVOKE INSERT,UPDATE,DELETE,TRUNCATE ON public.webhook_receipts FROM PUBLIC,anon,authenticated;
COMMIT;
