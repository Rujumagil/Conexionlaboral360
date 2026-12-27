-- Requires the already-installed private Qualtia transport catalogue (167 stops).
BEGIN;
SET LOCAL lock_timeout='3s';
DO $guard$ BEGIN IF md5(pg_get_functiondef('public.cl360_qualtia_intake_receive(uuid,text,text,boolean,text,jsonb)'::regprocedure))<>'168134904cc298b0a59ee240a2e7482f' OR jsonb_array_length(cl360_saas_private.thay_qualtia_stops())<>167 THEN RAISE EXCEPTION 'qualtia_intake_changed'; END IF; END $guard$;
CREATE OR REPLACE FUNCTION public.cl360_qualtia_intake_receive(p_request uuid, p_name text, p_phone text, p_consent boolean, p_version text, p_screening jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 r record;
 window_utc timestamptz:=date_trunc('hour',statement_timestamp(),'UTC');
 current_hits integer;
 secret bytea;
 token text;
 limit_key text;
begin
 if p_request is null or p_consent is distinct from true or p_version is distinct from 'qual-intake-v3'
 or char_length(btrim(coalesce(p_name,''))) not between 3 and 120
 or coalesce(p_phone,'') !~ '^[0-9]{10}$'
 or jsonb_typeof(p_screening) is distinct from 'object'
 or octet_length(coalesce(p_screening::text,''))>180
 or (coalesce(p_screening->>'traslado','') not in ('si','revisar','own_confirmed') AND NOT EXISTS (
  SELECT 1 FROM jsonb_array_elements(cl360_saas_private.thay_qualtia_stops()) x
  WHERE p_screening->>'traslado'=CASE WHEN (x->>'pending')::boolean THEN 'pending_' ELSE 'route_' END||lower(x->>'code')))
 or coalesce(p_screening->>'experiencia','') not in ('si','no','comentar')
 or coalesce(p_screening->>'disponibilidad','') not in ('disponible','confirmar') then
  raise exception 'invalid_intake' using errcode='22023';
 end if;
 -- Closing the gate locks against an in-flight receipt; lock never acquired by browsers.
 select g.digest_key into secret from cl360_saas_private.qual_intake_gate g where g.singleton and g.enabled and g.release_verified and g.notice_version=p_version for share;
 if not found then raise exception 'intake_closed' using errcode='42501'; end if;
 select * into r from cl360_saas_private.qual_intake_route();
 if not found then raise exception 'intake_closed' using errcode='42501'; end if;
 perform 1 from public.cl360_saas_trial_access t
 where (t.workspace_id,t.vacancy_id,t.user_id)=(r.workspace_id,r.vacancy_id,r.recruiter_id)
 and t.revoked_at is null and (clock_timestamp()<t.expires_at or cl360_saas_private.eterni_internal_grant(t.workspace_id,t.user_id,t.internal_granted_at,clock_timestamp())) for share;
 if not found then raise exception 'intake_closed' using errcode='42501'; end if;
 -- A private random key never leaves the database. Per-phone and total quotas do not trust browser IP headers.
 token:=encode(extensions.hmac(convert_to('dedupe:'||lower(normalize(btrim(p_name),NFKC))||'|'||p_phone,'UTF8'),secret,'sha256'),'hex');
 limit_key:=encode(extensions.hmac(convert_to('phone:'||p_phone,'UTF8'),secret,'sha256'),'hex');
 -- Per-request retries or the exact same name + contact receive an indistinguishable response.
 if exists(select 1 from cl360_saas_private.qual_intake_queue q where (q.workspace_id,q.vacancy_id,q.recruiter_id)=(r.workspace_id,r.vacancy_id,r.recruiter_id)
 and (q.id=p_request or q.dedupe=token)) then return true; end if;
 insert into cl360_saas_private.qual_intake_limits(key,window_start,hits)
 values(limit_key,window_utc,1) on conflict (key,window_start) do update
 set hits=cl360_saas_private.qual_intake_limits.hits+1 where cl360_saas_private.qual_intake_limits.hits<6 returning hits into current_hits;
 if current_hits is null then raise exception 'intake_limit' using errcode='54000'; end if;
 insert into cl360_saas_private.qual_intake_limits(key,window_start,hits)
 values('global',window_utc,1) on conflict (key,window_start) do update
 set hits=cl360_saas_private.qual_intake_limits.hits+1 where cl360_saas_private.qual_intake_limits.hits<80 returning hits into current_hits;
 if current_hits is null then raise exception 'intake_limit' using errcode='54000'; end if;
 if (select count(*) from cl360_saas_private.qual_intake_queue q where q.workspace_id=r.workspace_id and q.vacancy_id=r.vacancy_id and q.taken_at is null)>=250
 then raise exception 'intake_limit' using errcode='54000'; end if;
 insert into cl360_saas_private.qual_intake_queue(id,workspace_id,vacancy_id,recruiter_id,name,phone,dedupe,notice_version,screening)
 values(p_request,r.workspace_id,r.vacancy_id,r.recruiter_id,btrim(p_name),p_phone,token,p_version,
 jsonb_build_object('traslado',p_screening->>'traslado','experiencia',p_screening->>'experiencia','disponibilidad',p_screening->>'disponibilidad'))
 on conflict do nothing;
 return true;
end
$function$
;
COMMIT;
