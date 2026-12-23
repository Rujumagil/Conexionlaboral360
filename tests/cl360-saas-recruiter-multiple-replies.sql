-- Phase 1C.8: additive migration and safe consecutive replies.
\ir ../docs/cl360-saas-messenger-multiple-replies.sql
\ir ../docs/cl360-saas-messenger-multiple-replies.sql
select public.test_expect(
 exists(select 1 from public.cl360_saas_messenger_send_claims
 where request_id='61000000-0000-0000-0000-000000000004' and completed_at is not null),
 'confirmed historical echo completes claim');
select public.test_expect(
 exists(select 1 from public.cl360_saas_messenger_send_claims
 where request_id='61000000-0000-0000-0000-000000000001' and completed_at is null),
 'missing canonical message keeps claim closed to new sends');
set role service_role;
DO $$
DECLARE
 w uuid:=current_setting('test.send_ws')::uuid;
 a uuid:=current_setting('test.send_actor')::uuid;
 t uuid:='31000000-0000-0000-0000-000000000004';
 old uuid:='61000000-0000-0000-0000-000000000004';
 r uuid:=gen_random_uuid(); dest jsonb;
BEGIN
 dest:=public.cl360_saas_messenger_send_target(w,a,t);
 IF dest IS NULL THEN RAISE EXCEPTION 'Fixture target unavailable'; END IF;
 IF public.cl360_saas_messenger_reserve_journal(w,a,t,old,dest,'Replay') IS DISTINCT FROM false THEN RAISE EXCEPTION 'Duplicate request admitted'; END IF;
 IF public.cl360_saas_messenger_reserve_journal(w,a,t,r,dest,'New reply') IS DISTINCT FROM true THEN RAISE EXCEPTION 'New reply denied'; END IF;
 IF public.cl360_saas_messenger_reserve_journal(w,a,t,gen_random_uuid(),dest,'Concurrent reply') IS DISTINCT FROM false THEN RAISE EXCEPTION 'Two unresolved claims admitted'; END IF;
 IF public.cl360_saas_messenger_journal_outcome(w,a,t,r,dest,'unconfirmed',NULL,NULL) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Uncertainty not recorded'; END IF;
 IF public.cl360_saas_messenger_send_availability(w,a,t)->>'canSend' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'Uncertainty released'; END IF;
END $$;
reset role;
select 'PASS: Phase 1C.8 multiple replies, duplicate and uncertainty';
