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
 v_thay:=coalesce(p_screening->>'intake_flow','')='thay_web_v1'
   and p_job_slug in ('coto-la-cima','obra-sutaj','coto-magnolias','coto-montero','servicio-colon');
 if v_thay then
 v_screening:=v_screening||jsonb_build_object('first_intake_agent','thay');
 select (array_agg(m.user_id order by m.user_id))[1] into v_recruiter
 from public.workspace_members m join auth.users u on u.id=m.user_id
 where m.workspace_id=v_ws and m.status='active' and m.role::text in ('owner','admin','manager','sales','support')
 and lower(u.email)='astrid@conexionlaboral360.app' and u.email_confirmed_at is not null
 group by m.workspace_id having count(distinct m.user_id)=1;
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

-- Preserve invoker/RLS and record contact only on the assigned recruiter's explicit action.
CREATE OR REPLACE FUNCTION public.cl360_set_stage(p_candidate uuid, p_stage text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_old text; v_ws uuid := 'c7ab2a78-08e0-4a29-8a3b-fadaf244002f'::uuid;
begin
 if p_stage not in ('new','contacted','screening','interview','qualified','hired','rejected','archived') then raise exception 'invalid_stage'; end if;
 select stage into v_old from public.cl360_candidates where id=p_candidate and workspace_id=v_ws for update;
 if v_old is null then raise exception 'candidate_not_found'; end if;
 if v_old=p_stage then return; end if;
 update public.cl360_candidates set stage=p_stage, updated_at=now(),
 last_contact_at=case when p_stage='contacted' and auth.uid()=assigned_user_id
 then now() else last_contact_at end where id=p_candidate and workspace_id=v_ws;
 insert into public.cl360_events(workspace_id,candidate_id,kind,origin,actor_user_id,note)
 values(v_ws,p_candidate,'note','human',auth.uid(),'Etapa actualizada: '||v_old||' → '||p_stage);
end $function$;
