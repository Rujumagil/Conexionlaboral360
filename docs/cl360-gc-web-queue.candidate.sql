-- Phase candidate: consented structured G&C web queue, no cutover and no Edge/browser callers.
-- Legacy web/CRM submission and active live-chat sessions remain untouched.
begin;
create table if not exists cl360_saas_private.gc_web_queue_gate(
 workspace_id uuid primary key check(workspace_id='055b611b-aefe-4f3b-a80e-74042f7ff166'),
 notice_version text not null check(notice_version='gc-candidatos-2026-12-23-v1'),
 digest_key bytea not null default extensions.gen_random_bytes(32) check(octet_length(digest_key)=32),
 enabled boolean not null default false,notice_verified boolean not null default false,
 retention_verified boolean not null default false,arco_verified boolean not null default false,
 check(not enabled or (notice_verified and retention_verified and arco_verified))
);
create table if not exists cl360_saas_private.gc_web_queue(
 id uuid primary key,workspace_id uuid not null check(workspace_id='055b611b-aefe-4f3b-a80e-74042f7ff166'),
 vacancy_id uuid not null,recruiter_id uuid not null check(recruiter_id='757925c7-5dc1-4a29-bdd8-f96e5d2dda0e'),
 slug text not null check(slug in ('coto-la-cima','coto-magnolias','coto-montero','obra-sutaj','servicio-colon')),
 name text,phone text,dedupe text check(dedupe~'^[0-9a-f]{64}$'),
 notice_version text not null check(notice_version='gc-candidatos-2026-12-23-v1'),
 screening jsonb not null,received_at timestamptz not null default statement_timestamp(),
 application_id uuid,taken_at timestamptz,
 check((application_id is null and taken_at is null and name is not null and phone is not null)
 or (application_id is not null and taken_at is not null and name is null and phone is null)),
 unique(workspace_id,vacancy_id,dedupe),
 foreign key(workspace_id,application_id) references public.cl360_saas_applications(workspace_id,id) on delete cascade
);
create index if not exists gc_web_queue_owned_idx on cl360_saas_private.gc_web_queue(workspace_id,vacancy_id,recruiter_id,received_at) where taken_at is null;
create table if not exists cl360_saas_private.gc_web_queue_limits(
 key text not null check(key='global' or key~'^[0-9a-f]{64}$'),window_start timestamptz not null,hits integer not null check(hits>0),primary key(key,window_start)
);
alter table cl360_saas_private.gc_web_queue_gate enable row level security;
alter table cl360_saas_private.gc_web_queue enable row level security;
alter table cl360_saas_private.gc_web_queue_limits enable row level security;
revoke all on cl360_saas_private.gc_web_queue_gate,cl360_saas_private.gc_web_queue,cl360_saas_private.gc_web_queue_limits from public,anon,authenticated,service_role;

-- Server-derived fixed route; no caller-supplied company, recruiter or role.
create or replace function cl360_saas_private.gc_web_queue_route(p_slug text)
returns table(workspace_id uuid,vacancy_id uuid,recruiter_id uuid)
language sql stable security invoker set search_path='' as $$
 select v.workspace_id,v.id,r.user_id from public.cl360_saas_vacancies v
 join public.cl360_saas_vacancy_recruiters r on (r.workspace_id,r.vacancy_id)=(v.workspace_id,v.id)
 join public.cl360_saas_memberships m on (m.workspace_id,m.user_id)=(r.workspace_id,r.user_id)
 join public.workspace_members wm on (wm.workspace_id,wm.user_id)=(r.workspace_id,r.user_id)
 join public.cl360_saas_workspaces s on s.workspace_id=v.workspace_id
 join public.workspaces w on w.id=v.workspace_id join public.organizations o on o.id=w.organization_id
 where v.workspace_id='055b611b-aefe-4f3b-a80e-74042f7ff166' and r.user_id='757925c7-5dc1-4a29-bdd8-f96e5d2dda0e'
 and p_slug in ('coto-la-cima','coto-magnolias','coto-montero','obra-sutaj','servicio-colon') and v.code='GC-'||upper(p_slug)
 and v.status='active' and r.active and m.role='recruiter' and m.status='active' and wm.role='chat_agent' and wm.status='active'
 and s.status='active' and w.status='active' and o.status='active'
 and exists(select 1 from public.cl360_jobs j where j.workspace_id='c7ab2a78-08e0-4a29-8a3b-fadaf244002f' and j.slug=p_slug and j.status='active')
$$;

-- Not the cutover readiness RPC. An enabled queue still does not prove web chat/transcript continuity.
create or replace function public.cl360_gc_web_queue_ready(p_slug text)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from cl360_saas_private.gc_web_queue_gate g where g.workspace_id='055b611b-aefe-4f3b-a80e-74042f7ff166'
 and g.enabled and g.notice_verified and g.retention_verified and g.arco_verified)
 and exists(select 1 from cl360_saas_private.gc_web_queue_route(p_slug))
$$;

create or replace function public.cl360_gc_web_queue_receive(p_request uuid,p_slug text,p_name text,p_phone text,p_consent boolean,p_notice_version text,p_screening jsonb,p_live_chat boolean,p_history boolean,p_fly boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare r record;secret bytea;token text;limit_key text;window_utc timestamptz:=date_trunc('hour',statement_timestamp(),'UTC');hits integer;
begin
 if p_request is null or p_consent is distinct from true or p_notice_version is distinct from 'gc-candidatos-2026-12-23-v1'
 or char_length(btrim(coalesce(p_name,''))) not between 3 and 120 or coalesce(p_phone,'')!~'^\+?[0-9]{10,15}$'
 or jsonb_typeof(p_screening) is distinct from 'object' or octet_length(coalesce(p_screening::text,''))>200
 or coalesce(p_screening->>'experience_level','') not in ('si','no','prefiero_comentarlo')
 or coalesce(p_screening->>'availability','') not in ('si','no','consultar') or p_screening-'experience_level'-'availability'<>'{}'::jsonb
 or p_live_chat is distinct from false or p_history is distinct from false or p_fly is distinct from false
 then raise exception 'invalid_gc_intake' using errcode='22023';end if;
 -- A request demanding existing live chat/history must stay on its original authorized route.
 select g.digest_key into secret from cl360_saas_private.gc_web_queue_gate g where g.workspace_id='055b611b-aefe-4f3b-a80e-74042f7ff166'
 and g.enabled and g.notice_verified and g.retention_verified and g.arco_verified and g.notice_version=p_notice_version for share;
 if not found then raise exception 'gc_intake_closed' using errcode='42501';end if;
 -- Lock the canonical workspace before vacancy/assignment and queue rows; same order as catalog operations.
 perform 1 from public.cl360_saas_workspaces s join public.workspaces w on w.id=s.workspace_id join public.organizations o on o.id=w.organization_id
 where s.workspace_id='055b611b-aefe-4f3b-a80e-74042f7ff166' and s.status='active' and w.status='active' and o.status='active' for share of s,w,o;
 if not found then raise exception 'gc_intake_closed' using errcode='42501';end if;
 select * into r from cl360_saas_private.gc_web_queue_route(p_slug);
 if not found then raise exception 'gc_intake_closed' using errcode='42501';end if;
 perform 1 from public.cl360_saas_vacancies v join public.cl360_saas_vacancy_recruiters a on (a.workspace_id,a.vacancy_id)=(v.workspace_id,v.id)
 join public.cl360_saas_memberships m on (m.workspace_id,m.user_id)=(a.workspace_id,a.user_id)
 join public.workspace_members wm on (wm.workspace_id,wm.user_id)=(a.workspace_id,a.user_id)
 join public.cl360_saas_workspaces s on s.workspace_id=v.workspace_id join public.workspaces w on w.id=v.workspace_id join public.organizations o on o.id=w.organization_id
 where (v.workspace_id,v.id,a.user_id)=(r.workspace_id,r.vacancy_id,r.recruiter_id) and v.status='active' and a.active
 and m.role='recruiter' and m.status='active' and wm.role='chat_agent' and wm.status='active' and s.status='active' and w.status='active' and o.status='active'
 for share of v,a,m,wm,s,w,o;
 if not found then raise exception 'gc_intake_closed' using errcode='42501';end if;
 perform 1 from public.cl360_jobs where workspace_id='c7ab2a78-08e0-4a29-8a3b-fadaf244002f' and slug=p_slug and status='active' for share;
 if not found then raise exception 'gc_intake_closed' using errcode='42501';end if;
 token:=encode(extensions.hmac(convert_to('receipt:'||p_slug||'|'||lower(normalize(btrim(p_name),NFKC))||'|'||p_phone,'UTF8'),secret,'sha256'),'hex');
 limit_key:=encode(extensions.hmac(convert_to('phone:'||p_phone,'UTF8'),secret,'sha256'),'hex');
 -- No identity merge on phone. Only indistinguishable exact request/name-contact-vacancy retry within this queue.
 if exists(select 1 from cl360_saas_private.gc_web_queue q where q.id=p_request and (q.workspace_id,q.vacancy_id,q.recruiter_id,q.dedupe) is distinct from (r.workspace_id,r.vacancy_id,r.recruiter_id,token))
 then raise exception 'gc_intake_request_conflict' using errcode='22023';end if;
 if exists(select 1 from cl360_saas_private.gc_web_queue q where (q.workspace_id,q.vacancy_id,q.recruiter_id)=(r.workspace_id,r.vacancy_id,r.recruiter_id) and (q.id=p_request or q.dedupe=token))then return true;end if;
 insert into cl360_saas_private.gc_web_queue_limits(key,window_start,hits) values(limit_key,window_utc,1)
 on conflict(key,window_start) do update set hits=cl360_saas_private.gc_web_queue_limits.hits+1 where cl360_saas_private.gc_web_queue_limits.hits<6 returning gc_web_queue_limits.hits into hits;
 if hits is null then raise exception 'gc_intake_limit' using errcode='54000';end if;
 insert into cl360_saas_private.gc_web_queue_limits(key,window_start,hits) values('global',window_utc,1)
 on conflict(key,window_start) do update set hits=cl360_saas_private.gc_web_queue_limits.hits+1 where cl360_saas_private.gc_web_queue_limits.hits<80 returning gc_web_queue_limits.hits into hits;
 if hits is null or (select count(*) from cl360_saas_private.gc_web_queue where workspace_id=r.workspace_id and taken_at is null)>=250 then raise exception 'gc_intake_limit' using errcode='54000';end if;
 insert into cl360_saas_private.gc_web_queue(id,workspace_id,vacancy_id,recruiter_id,slug,name,phone,dedupe,notice_version,screening)
 values(p_request,r.workspace_id,r.vacancy_id,r.recruiter_id,p_slug,btrim(p_name),p_phone,token,p_notice_version,
 jsonb_build_object('experience_level',p_screening->>'experience_level','availability',p_screening->>'availability')) on conflict do nothing;
 -- A concurrent key collision is never accepted across a different scope/receipt.
 if exists(select 1 from cl360_saas_private.gc_web_queue q where q.id=p_request and (q.workspace_id,q.vacancy_id,q.recruiter_id,q.dedupe) is distinct from (r.workspace_id,r.vacancy_id,r.recruiter_id,token)) then raise exception 'gc_intake_request_conflict' using errcode='22023';end if;
 return true;
end $$;

-- Access only the real recruiter in current canonical assignment; no phone until explicit take.
create or replace function public.cl360_gc_web_queue_my(p_workspace uuid,p_vacancy uuid)
returns table(id uuid,name text,received_at timestamptz,screening jsonb,taken boolean)
language sql stable security definer set search_path='' as $$
 select q.id,coalesce(q.name,p.full_name),q.received_at,q.screening,q.taken_at is not null
 from cl360_saas_private.gc_web_queue q join lateral cl360_saas_private.gc_web_queue_route(q.slug) r on (r.workspace_id,r.vacancy_id,r.recruiter_id)=(q.workspace_id,q.vacancy_id,q.recruiter_id)
 left join public.cl360_saas_applications a on (a.workspace_id,a.id,a.assigned_user_id)=(q.workspace_id,q.application_id,q.recruiter_id)
 left join public.cl360_saas_people p on (p.workspace_id,p.id)=(a.workspace_id,a.person_id)
 where q.workspace_id=p_workspace and q.vacancy_id=p_vacancy and q.recruiter_id=auth.uid()
 and cl360_saas_private.caller_recruitment_role(p_workspace)='recruiter'
 and (q.taken_at is null or p.id is not null) and q.received_at>now()-interval '30 days'
 order by (q.taken_at is null) desc,q.received_at desc,q.id limit 40
$$;

create or replace function public.cl360_gc_web_queue_take(p_workspace uuid,p_vacancy uuid,p_request uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare q cl360_saas_private.gc_web_queue%rowtype;saved jsonb;created_id uuid;
begin
 if auth.uid() is null or cl360_saas_private.caller_recruitment_role(p_workspace) is distinct from 'recruiter' then raise exception 'gc_intake_unavailable' using errcode='42501';end if;
 perform 1 from public.cl360_saas_workspaces s where s.workspace_id=p_workspace and s.status='active' for share;
 if not found then raise exception 'gc_intake_unavailable' using errcode='42501';end if;
 select i.* into q from cl360_saas_private.gc_web_queue i join lateral cl360_saas_private.gc_web_queue_route(i.slug) r on (r.workspace_id,r.vacancy_id,r.recruiter_id)=(i.workspace_id,i.vacancy_id,i.recruiter_id)
 where i.id=p_request and i.workspace_id=p_workspace and i.vacancy_id=p_vacancy and i.recruiter_id=auth.uid() and i.received_at>now()-interval '30 days' for update of i;
 if not found then raise exception 'gc_intake_unavailable' using errcode='42501';end if;
 if q.taken_at is not null then return true;end if;
 saved:=public.cl360_saas_create_linked_application(q.workspace_id,q.id,q.name,q.phone,q.vacancy_id);
 created_id:=(saved->>'id')::uuid;
 if created_id is null or (saved->>'created')::boolean is distinct from true then raise exception 'gc_intake_unavailable' using errcode='42501';end if;
 update cl360_saas_private.gc_web_queue set application_id=created_id,taken_at=statement_timestamp(),name=null,phone=null where id=q.id;
 return true;
end $$;
revoke all on function cl360_saas_private.gc_web_queue_route(text),public.cl360_gc_web_queue_ready(text),public.cl360_gc_web_queue_receive(uuid,text,text,text,boolean,text,jsonb,boolean,boolean,boolean),public.cl360_gc_web_queue_my(uuid,uuid),public.cl360_gc_web_queue_take(uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.cl360_gc_web_queue_ready(text),public.cl360_gc_web_queue_receive(uuid,text,text,text,boolean,text,jsonb,boolean,boolean,boolean) to service_role;
grant execute on function public.cl360_gc_web_queue_my(uuid,uuid),public.cl360_gc_web_queue_take(uuid,uuid,uuid) to authenticated;
commit;
