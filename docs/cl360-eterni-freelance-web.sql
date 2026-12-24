begin;
create table cl360_saas_private.eterni_web_gate (
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default false,
 notice_version text not null check(notice_version='eterni-freelance-web-v1'),
 digest_key bytea not null default extensions.gen_random_bytes(32) check(octet_length(digest_key)=32)
);
insert into cl360_saas_private.eterni_web_gate(notice_version) values('eterni-freelance-web-v1');
create table cl360_saas_private.eterni_web_queue (
 id uuid primary key, workspace_id uuid not null,vacancy_id uuid not null,recruiter_id uuid not null,
 name text,phone text,dedupe text check(dedupe ~ '^[0-9a-f]{64}$'),screening jsonb,
 notice_version text not null check(notice_version='eterni-freelance-web-v1'),
 received_at timestamptz not null default clock_timestamp(), application_id uuid,taken_at timestamptz,
 check((application_id is null and taken_at is null and name is not null and phone is not null) or
 (application_id is not null and taken_at is not null and name is null and phone is null)),
 unique(workspace_id,vacancy_id,dedupe),
 foreign key(workspace_id,application_id) references public.cl360_saas_applications(workspace_id,id) on delete cascade
);
create index eterni_web_queue_owner on cl360_saas_private.eterni_web_queue(workspace_id,vacancy_id,recruiter_id,received_at);
create table cl360_saas_private.eterni_web_limits(key text not null,window_start timestamptz not null,hits integer not null check(hits>0),primary key(key,window_start));
alter table cl360_saas_private.eterni_web_gate enable row level security;
alter table cl360_saas_private.eterni_web_queue enable row level security;
alter table cl360_saas_private.eterni_web_limits enable row level security;
revoke all on cl360_saas_private.eterni_web_gate,cl360_saas_private.eterni_web_queue,cl360_saas_private.eterni_web_limits from public,anon,authenticated,service_role;

-- Reuse the verified public publication projection, never accept client-supplied tenant or actor.
create function cl360_saas_private.eterni_web_route(p_ref text)
returns table(workspace_id uuid,vacancy_id uuid,recruiter_id uuid)
language sql stable security invoker set search_path='' as $$
 select v.workspace_id,v.id,r.user_id
 from public.cl360_saas_vacancies v
 join public.cl360_saas_vacancy_recruiters r on (r.workspace_id,r.vacancy_id)=(v.workspace_id,v.id)
 join public.cl360_saas_memberships m on (m.workspace_id,m.user_id)=(r.workspace_id,r.user_id)
 join public.workspace_members wm on (wm.workspace_id,wm.user_id)=(r.workspace_id,r.user_id)
 join public.cl360_saas_workspaces s on s.workspace_id=v.workspace_id
 join public.cl360_saas_trial_access t on (t.workspace_id,t.user_id)=(r.workspace_id,r.user_id)
 join public.workspaces w on w.id=v.workspace_id join public.organizations o on o.id=w.organization_id
 where p_ref ~ '^ET-[0-9]{3}$' and v.code='SPCE-VAC-'||substring(p_ref from 4)
 and exists(select 1 from jsonb_array_elements(public.cl360_eterni_freelance_public_listings()) j where j->>'ref'=p_ref)
 and w.slug='cl360-trial' and w.status='inactive' and w.workspace_type='client' and o.status='active'
 and s.status='active' and m.role='recruiter' and m.status='active' and wm.role='viewer' and wm.status='inactive'
 and t.revoked_at is null and cl360_saas_private.eterni_internal_grant(t.workspace_id,t.user_id,t.internal_granted_at,statement_timestamp())
 and r.active and v.status='active' and v.target>0
$$;
create function public.cl360_eterni_web_ready()
returns jsonb language sql stable security definer set search_path='' as $$
 select case when exists(select 1 from cl360_saas_private.eterni_web_gate where singleton and enabled)
 then coalesce((select jsonb_agg(j->>'ref' order by j->>'ref') from jsonb_array_elements(public.cl360_eterni_freelance_public_listings()) j where (select count(*) from cl360_saas_private.eterni_web_route(j->>'ref'))=1),'[]'::jsonb)
 else '[]'::jsonb end
$$;

-- Salary is fetched only on an explicit question via the service-only edge route.
create function public.cl360_eterni_web_salary(p_ref text)
returns text language sql stable security definer set search_path='' as $$
 select case when p_ref='ET-067' then 'El promedio indicado es de $6,500 a $10,000 MXN netos semanales, variable según viajes y circuito. La ficha indica garantía condicional de $6,000 durante las primeras dos semanas, según circuito. Rubén Martínez confirmará las condiciones.'
 when (d.details->>'salary_mxn') ~ '^[0-9]+$' and d.details->>'salary_period'='Mensual'
 then 'El sueldo indicado en la cartera es de $'||to_char((d.details->>'salary_mxn')::numeric,'FM999,999,990')||' MXN mensuales. Rubén Martínez te confirmará si el importe es bruto o neto y las condiciones vigentes.' end
 from cl360_saas_private.eterni_web_route(p_ref) r
 join public.cl360_saas_vacancy_audit d on (d.workspace_id,d.vacancy_id)=(r.workspace_id,r.vacancy_id)
 where exists(select 1 from cl360_saas_private.eterni_web_gate where singleton and enabled)
 and d.action='created' and d.details->>'source'='authorized_support_import' and d.details->>'source_code'='VAC-'||substring(p_ref from 4)
 and (select count(*) from cl360_saas_private.eterni_web_route(p_ref))=1
 order by d.occurred_at desc limit 1
$$;

create function public.cl360_eterni_web_receive(p_ref text,p_request uuid,p_name text,p_phone text,p_consent boolean,p_version text,p_screening jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare route record; secret bytea; token text; phone_key text; h integer; bucket timestamptz:=date_trunc('hour',statement_timestamp(),'UTC'); prior record;
begin
 if p_request is null or p_ref is null or p_ref !~ '^ET-[0-9]{3}$' or p_consent is distinct from true or p_version is distinct from 'eterni-freelance-web-v1'
 or char_length(btrim(coalesce(p_name,''))) not between 3 and 120 or coalesce(p_name,'') ~ '[[:cntrl:]]' or coalesce(p_phone,'') !~ '^[0-9]{10}$'
 or jsonb_typeof(p_screening) is distinct from 'object' or octet_length(coalesce(p_screening::text,''))>450 or (p_screening-'traslado'-'experiencia'-'disponibilidad'-'documentacion'-'cv'-'licencia'-'estudios')<>'{}'::jsonb
 or coalesce(p_screening->>'traslado','') not in ('si','revisar') or coalesce(p_screening->>'experiencia','') not in ('si','no','comentar')
 or coalesce(p_screening->>'disponibilidad','') not in ('disponible','confirmar')
 or coalesce(p_screening->>'documentacion','') not in ('completa','revisar') or coalesce(p_screening->>'cv','') not in ('si','preparar')
 or (case when p_ref in ('ET-038','ET-067') then coalesce(p_screening->>'licencia','') not in ('si','revisar') else coalesce(p_screening->>'licencia','')<>'no_aplica' end)
 or (case when p_ref='ET-067' then coalesce(p_screening->>'estudios','') not in ('si','revisar') else coalesce(p_screening->>'estudios','')<>'no_aplica' end) then raise exception 'invalid_intake' using errcode='22023'; end if;
 -- Serialize receipt, dedupe, capacity and gate closure; no public write outside this function.
 select g.digest_key into secret from cl360_saas_private.eterni_web_gate g where singleton and enabled and notice_version=p_version for update;
 if not found then raise exception 'intake_closed' using errcode='42501'; end if;
 select * into route from cl360_saas_private.eterni_web_route(p_ref);
 if not found or (select count(*) from cl360_saas_private.eterni_web_route(p_ref))<>1 then raise exception 'intake_closed' using errcode='42501'; end if;
 perform 1 from public.cl360_saas_vacancies v join public.cl360_saas_vacancy_recruiters r on (v.workspace_id,v.id)=(r.workspace_id,r.vacancy_id)
 join public.cl360_saas_trial_access t on (t.workspace_id,t.user_id)=(r.workspace_id,r.user_id)
 where (v.workspace_id,v.id,r.user_id)=(route.workspace_id,route.vacancy_id,route.recruiter_id) and v.status='active' and r.active and t.revoked_at is null
 for share of v,r,t;
 if not found then raise exception 'intake_closed' using errcode='42501'; end if;
 token:=encode(extensions.hmac(convert_to('dedupe:'||lower(normalize(btrim(p_name),NFKC))||'|'||p_phone,'UTF8'),secret,'sha256'),'hex');
 phone_key:=encode(extensions.hmac(convert_to('phone:'||p_phone,'UTF8'),secret,'sha256'),'hex');
 select q.workspace_id,q.vacancy_id,q.recruiter_id,q.dedupe into prior from cl360_saas_private.eterni_web_queue q where q.id=p_request;
 if found then
  if (prior.workspace_id,prior.vacancy_id,prior.recruiter_id) is distinct from (route.workspace_id,route.vacancy_id,route.recruiter_id) or prior.dedupe is distinct from token then raise exception 'invalid_request' using errcode='22023'; end if;
  return true;
 end if;
 if exists(select 1 from cl360_saas_private.eterni_web_queue q where (q.workspace_id,q.vacancy_id,q.recruiter_id)=(route.workspace_id,route.vacancy_id,route.recruiter_id) and q.dedupe=token) then return true; end if;
 insert into cl360_saas_private.eterni_web_limits values(phone_key,bucket,1) on conflict(key,window_start) do update set hits=eterni_web_limits.hits+1 where eterni_web_limits.hits<6 returning hits into h;
 if h is null then raise exception 'intake_limit' using errcode='54000';end if;
 insert into cl360_saas_private.eterni_web_limits values('global',bucket,1) on conflict(key,window_start) do update set hits=eterni_web_limits.hits+1 where eterni_web_limits.hits<80 returning hits into h;
 if h is null then raise exception 'intake_limit' using errcode='54000';end if;
 if (select count(*) from cl360_saas_private.eterni_web_queue q where q.workspace_id=route.workspace_id and q.taken_at is null)>=500 then raise exception 'intake_limit' using errcode='54000';end if;
 insert into cl360_saas_private.eterni_web_queue(id,workspace_id,vacancy_id,recruiter_id,name,phone,dedupe,screening,notice_version)
 values(p_request,route.workspace_id,route.vacancy_id,route.recruiter_id,btrim(p_name),p_phone,token,p_screening,p_version);
 return true;
end $$;

-- Recruiter reads exact assigned own receipts, even after the public listing closes.
create function public.cl360_eterni_web_my(p_workspace uuid,p_vacancy uuid)
returns table(id uuid,name text,received_at timestamptz,screening jsonb,taken boolean)
language sql stable security definer set search_path='' as $$
 select q.id,coalesce(q.name,p.full_name),q.received_at,q.screening,q.taken_at is not null
 from cl360_saas_private.eterni_web_queue q
 join public.cl360_saas_vacancy_recruiters r on (q.workspace_id,q.vacancy_id,q.recruiter_id)=(r.workspace_id,r.vacancy_id,r.user_id)
 join public.cl360_saas_trial_access t on (t.workspace_id,t.user_id)=(r.workspace_id,r.user_id)
 join public.cl360_saas_memberships m on (m.workspace_id,m.user_id)=(r.workspace_id,r.user_id)
 left join public.cl360_saas_applications a on (a.workspace_id,a.id,a.assigned_user_id)=(q.workspace_id,q.application_id,q.recruiter_id)
 left join public.cl360_saas_people p on (p.workspace_id,p.id)=(a.workspace_id,a.person_id)
 where q.workspace_id=p_workspace and q.vacancy_id=p_vacancy and q.recruiter_id=auth.uid()
 and m.role='recruiter' and m.status='active' and r.active and t.revoked_at is null
 and cl360_saas_private.eterni_internal_grant(t.workspace_id,t.user_id,t.internal_granted_at,statement_timestamp())
 and q.screening is not null and q.received_at>now()-interval '30 days'
 and (q.taken_at is null or p.id is not null)
 order by (q.taken_at is null) desc,q.received_at desc,q.id limit 40
$$;
create function public.cl360_eterni_web_take(p_workspace uuid,p_vacancy uuid,p_request uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare q cl360_saas_private.eterni_web_queue%rowtype; saved jsonb; new_id uuid; ref text;
begin
 if auth.uid() is null then raise exception 'intake_unavailable' using errcode='42501';end if;
 select i.* into q from cl360_saas_private.eterni_web_queue i where i.id=p_request and i.workspace_id=p_workspace and i.vacancy_id=p_vacancy and i.recruiter_id=auth.uid()
 and i.received_at>now()-interval '30 days' for update;
 if not found then raise exception 'intake_unavailable' using errcode='42501';end if;
 select 'ET-'||substring(v.code from 10) into ref from public.cl360_saas_vacancies v where (v.workspace_id,v.id)=(q.workspace_id,q.vacancy_id) and v.code ~ '^SPCE-VAC-[0-9]{3}$';
 if not exists(select 1 from cl360_saas_private.eterni_web_route(ref) r where (r.workspace_id,r.vacancy_id,r.recruiter_id)=(q.workspace_id,q.vacancy_id,q.recruiter_id)) then raise exception 'intake_unavailable' using errcode='42501';end if;
 if q.taken_at is not null then return true;end if;
 saved:=public.cl360_saas_create_linked_application(q.workspace_id,q.id,q.name,q.phone,q.vacancy_id);
 new_id:=(saved->>'id')::uuid;
 if new_id is null or (saved->>'created')::boolean is distinct from true then raise exception 'intake_unavailable' using errcode='42501';end if;
 update cl360_saas_private.eterni_web_queue set application_id=new_id,taken_at=clock_timestamp(),name=null,phone=null where id=q.id;
 return true;
end $$;
create function public.cl360_eterni_web_pending(p_workspace uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('vacancy_id',x.vacancy_id,'pending',x.n) order by x.vacancy_id),'[]'::jsonb)
 from (select q.vacancy_id,count(*) n from cl360_saas_private.eterni_web_queue q
 join public.cl360_saas_vacancy_recruiters r on (q.workspace_id,q.vacancy_id,q.recruiter_id)=(r.workspace_id,r.vacancy_id,r.user_id)
 join public.cl360_saas_trial_access t on (t.workspace_id,t.user_id)=(r.workspace_id,r.user_id)
 join public.cl360_saas_memberships m on (m.workspace_id,m.user_id)=(r.workspace_id,r.user_id)
 where q.workspace_id=p_workspace and q.recruiter_id=auth.uid() and q.taken_at is null
 and q.received_at>now()-interval '30 days' and m.role='recruiter' and m.status='active' and r.active and t.revoked_at is null
 and cl360_saas_private.eterni_internal_grant(t.workspace_id,t.user_id,t.internal_granted_at,statement_timestamp())
 group by q.vacancy_id) x
$$;
create function cl360_saas_private.eterni_web_prune() returns void language plpgsql security definer set search_path='' as $$
begin
 delete from cl360_saas_private.eterni_web_limits where window_start<now()-interval '48 hours';
 delete from cl360_saas_private.eterni_web_queue where taken_at is null and received_at<=now()-interval '30 days';
 update cl360_saas_private.eterni_web_queue set dedupe=null,screening=null where taken_at is not null and (dedupe is not null or screening is not null) and received_at<=now()-interval '30 days';
end $$;
revoke all on function cl360_saas_private.eterni_web_route(text),cl360_saas_private.eterni_web_prune(),public.cl360_eterni_web_ready(),public.cl360_eterni_web_salary(text),public.cl360_eterni_web_receive(text,uuid,text,text,boolean,text,jsonb),public.cl360_eterni_web_my(uuid,uuid),public.cl360_eterni_web_take(uuid,uuid,uuid),public.cl360_eterni_web_pending(uuid) from public,anon,authenticated,service_role;
grant execute on function public.cl360_eterni_web_ready() to anon,authenticated;
grant execute on function public.cl360_eterni_web_salary(text),public.cl360_eterni_web_receive(text,uuid,text,text,boolean,text,jsonb) to service_role;
grant execute on function public.cl360_eterni_web_my(uuid,uuid),public.cl360_eterni_web_take(uuid,uuid,uuid),public.cl360_eterni_web_pending(uuid) to authenticated;
commit;
