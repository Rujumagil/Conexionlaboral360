-- THAY G&C stays closed when the exact, verified assigned recruiter is unavailable.
create schema if not exists cl360_messages_private;
create or replace function cl360_messages_private.gc_thay_recipient()
returns uuid language sql stable security invoker set search_path=''
as $gc$
 select (array_agg(m.user_id))[1]
 from public.workspace_members m join auth.users u on u.id=m.user_id
 where m.workspace_id='c7ab2a78-08e0-4a29-8a3b-fadaf244002f'::uuid
 and m.status='active' and m.role::text in ('owner','admin','manager','sales','support')
 and lower(u.email)='astrid@conexionlaboral360.app' and u.email_confirmed_at is not null
 having count(distinct m.user_id)=1
$gc$;
revoke all on function cl360_messages_private.gc_thay_recipient() from public,anon,authenticated,service_role;
create or replace function public.cl360_gc_thay_ready()
returns boolean language sql stable security definer set search_path=''
as $gc$ select cl360_messages_private.gc_thay_recipient() is not null $gc$;
revoke all on function public.cl360_gc_thay_ready() from public,anon,authenticated,service_role;
grant execute on function public.cl360_gc_thay_ready() to anon,authenticated;
-- G&C: new consented web intake is assigned without claiming human contact.
CREATE OR REPLACE FUNCTION public.cl360_submit_screened_application(p_name text, p_phone text, p_job_slug text, p_experience text, p_screening jsonb, p_consent boolean, p_fingerprint text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_id uuid;
 v_hits integer;
 v_ws uuid:='c7ab2a78-08e0-4a29-8a3b-fadaf244002f'::uuid;
 v_area text;
 v_recruiter uuid;
 v_thay boolean;
 v_screening jsonb;
begin
 if p_consent is distinct from true or
 length(trim(coalesce(p_name,''))) not between 3 and 120 or
 coalesce(p_phone,'') !~ '^\+?[0-9]{10,15}$' or
 length(trim(coalesce(p_experience,''))) not between 2 and 1000 or
 p_fingerprint !~ '^[a-f0-9]{64}$' then
 raise exception 'invalid_application' using errcode='22023';
 end if;
 if jsonb_typeof(coalesce(p_screening,'{}'::jsonb)) <> 'object' or
 octet_length(coalesce(p_screening,'{}'::jsonb)::text)>2000 then
 raise exception 'invalid_screening' using errcode='22023';
 end if;
 if coalesce(p_screening->>'experience_level','') not in ('si','no','prefiero_comentarlo')
 or coalesce(p_screening->>'availability','') not in ('si','no','consultar')
 or length(coalesce(p_screening->>'preferred_zone',''))>120 then
 raise exception 'invalid_screening' using errcode='22023';
 end if;
 v_screening:=jsonb_build_object(
 'experience_level',p_screening->>'experience_level',
 'availability',p_screening->>'availability',
 'preferred_zone',left(trim(coalesce(p_screening->>'preferred_zone','')),120),
 'method','guided_intake_v1',
 'human_review_required',true
 );
 select area into v_area
 from public.cl360_jobs where workspace_id=v_ws and slug=p_job_slug and status='active';
 if v_area is null then
 raise exception 'job_not_available' using errcode='22023';
 end if;
 insert into public.cl360_submission_limits (fingerprint,window_start,hits)
 values (p_fingerprint,date_trunc('hour',now()),1)
 on conflict(fingerprint,window_start) do update
 set hits=public.cl360_submission_limits.hits+1
 where public.cl360_submission_limits.hits<5
 returning hits into v_hits;
 if v_hits is null then raise exception 'rate_limited' using errcode='P0001'; end if;
 -- Only this consented, structured web intake routes to the verified G&C recruiter.
 -- If membership is revoked or ambiguous, leave a new record unassigned.
 v_thay:=coalesce(p_screening->>'intake_flow','')='thay_web_v1';
 if v_thay then
  if p_job_slug not in ('coto-la-cima','obra-sutaj','coto-magnolias','coto-montero','servicio-colon') then
   raise exception 'job_not_available' using errcode='22023';
  end if;
  v_recruiter:=cl360_messages_private.gc_thay_recipient();
  if v_recruiter is null then raise exception 'job_not_available' using errcode='22023'; end if;
  perform 1 from public.workspace_members m join auth.users u on u.id=m.user_id
   where m.workspace_id=v_ws and m.user_id=v_recruiter and m.status='active' and m.role::text in ('owner','admin','manager','sales','support')
   and lower(u.email)='astrid@conexionlaboral360.app' and u.email_confirmed_at is not null
   for share of m,u;
  if not found then raise exception 'job_not_available' using errcode='22023'; end if;
  v_screening:=v_screening||jsonb_build_object('first_intake_agent','thay');
 end if;
 insert into public.cl360_candidates (
 workspace_id,full_name,phone,job_slug,area,experience,screening_data,consent_at,assigned_user_id
 ) values (
 v_ws,trim(p_name),p_phone,p_job_slug,v_area,trim(p_experience),v_screening,now(),v_recruiter
 )
 on conflict (workspace_id,phone,job_slug) do update
 set full_name=excluded.full_name,
 experience=excluded.experience,
 screening_data=(excluded.screening_data-'first_intake_agent')||
   case when public.cl360_candidates.screening_data->>'first_intake_agent'='thay'
    then jsonb_build_object('first_intake_agent','thay') else '{}'::jsonb end,
 consent_at=now(),
 last_submitted_at=now(),
 submission_count=public.cl360_candidates.submission_count+1,
 updated_at=now()
 returning id into v_id;
 insert into public.cl360_events(workspace_id,candidate_id,kind,origin,note)
 values (v_ws,v_id,'application_received','system','Preentrevista guiada recibida. Revisión humana pendiente.');
 return v_id;
end;$function$;

