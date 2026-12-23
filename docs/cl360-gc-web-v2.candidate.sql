-- Phase B gated session/receipt overlay for #200. Install only after queue candidate.
-- No rows seeded, no Edge deploy, no legacy or chat mutation, no auto cutover.
begin;
create table if not exists cl360_saas_private.gc_web_v2_gate(
 workspace_id uuid primary key check(workspace_id='055b611b-aefe-4f3b-a80e-74042f7ff166'),
 starts_at timestamptz not null,
 enabled boolean not null default false
);
create table if not exists cl360_saas_private.gc_web_v2_sessions(
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null check(workspace_id='055b611b-aefe-4f3b-a80e-74042f7ff166'),
 slug text not null check(slug in ('coto-la-cima','coto-magnolias','coto-montero','obra-sutaj','servicio-colon')),
 token_hash text not null unique check(token_hash~'^[0-9a-f]{64}$'),
 notice_version text not null check(notice_version='gc-candidatos-2026-12-23-v1'),
 issued_at timestamptz not null,
 expires_at timestamptz not null,
 scope_start timestamptz not null,
 receipt_lookup_until timestamptz not null,
 payload_hash text check(payload_hash~'^[0-9a-f]{64}$'),
 queue_id uuid references cl360_saas_private.gc_web_queue(id) on delete restrict,
 received_at timestamptz,
 check(expires_at>issued_at and receipt_lookup_until>=expires_at),
 check((payload_hash is null and queue_id is null and received_at is null) or (payload_hash is not null and queue_id is not null and received_at is not null))
);
alter table cl360_saas_private.gc_web_v2_gate enable row level security;
alter table cl360_saas_private.gc_web_v2_sessions enable row level security;
revoke all on cl360_saas_private.gc_web_v2_gate,cl360_saas_private.gc_web_v2_sessions from public,anon,authenticated,service_role;

-- Server-private gate; this is NOT a redirect readiness criterion.
create or replace function public.cl360_gc_web_v2_begin(p_slug text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare gate cl360_saas_private.gc_web_queue_gate%rowtype; v cl360_saas_private.gc_web_v2_gate%rowtype;
 tok text; k text; n integer; now_at timestamptz:=statement_timestamp(); window_utc timestamptz:=date_trunc('hour',now_at,'UTC');
begin
 -- Gate lock order is always queue gate -> v2 gate -> session -> queue work.
 select * into gate from cl360_saas_private.gc_web_queue_gate where workspace_id='055b611b-aefe-4f3b-a80e-74042f7ff166' and enabled and notice_verified and retention_verified and arco_verified for share;
 if not found then return null;end if;
 select * into v from cl360_saas_private.gc_web_v2_gate where workspace_id=gate.workspace_id and enabled and starts_at<=now_at for share;
 if not found or public.cl360_gc_web_queue_ready(p_slug) is distinct from true then return null;end if;
 -- Rate-limit anonymous session issuance independently of application receipts.
 k:=encode(extensions.hmac(convert_to('web:v2:begin:global','UTF8'),gate.digest_key,'sha256'),'hex');
 insert into cl360_saas_private.gc_web_queue_limits(key,window_start,hits) values(k,window_utc,1)
 on conflict(key,window_start) do update set hits=cl360_saas_private.gc_web_queue_limits.hits+1
 where gc_web_queue_limits.hits<80 returning hits into n;
 if n is null or (select count(*) from cl360_saas_private.gc_web_v2_sessions where workspace_id=gate.workspace_id and expires_at>now_at and received_at is null)>=250 then return null;end if;
 tok:=encode(extensions.gen_random_bytes(32),'hex');
 insert into cl360_saas_private.gc_web_v2_sessions(workspace_id,slug,token_hash,notice_version,issued_at,expires_at,scope_start,receipt_lookup_until)
 values(gate.workspace_id,p_slug,encode(extensions.digest(convert_to(tok,'UTF8'),'sha256'),'hex'),gate.notice_version,now_at,now_at+interval '30 minutes',v.starts_at,now_at+interval '24 hours');
 return jsonb_build_object('token',tok,'noticeVersion',gate.notice_version,'noticeUrl','https://conexionlaboral360.app/aviso-gc-candidatos/','expiresAt',now_at+interval '30 minutes');
end $$;

-- A submission is bound to the server-issued session, exact notice, stable
-- ID, fixed slug and structured consent. No browser-supplied route, campaign,
-- free text, chat, transcript, Fly session or arbitrary candidate fields.
create or replace function public.cl360_gc_web_v2_submit(p_token text,p_name text,p_phone text,p_consent boolean,p_notice_version text,p_screening jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare gate cl360_saas_private.gc_web_queue_gate%rowtype; v cl360_saas_private.gc_web_v2_gate%rowtype;
 s cl360_saas_private.gc_web_v2_sessions%rowtype; h text; dedupe_key text; qi uuid; now_at timestamptz:=statement_timestamp();
begin
 if p_token is null or p_token!~'^[0-9a-f]{64}$' or p_consent is distinct from true or p_notice_version is distinct from 'gc-candidatos-2026-12-23-v1'
 or char_length(btrim(coalesce(p_name,''))) not between 3 and 120 or coalesce(p_phone,'')!~'^\+?[0-9]{10,15}$'
 or jsonb_typeof(p_screening) is distinct from 'object' or octet_length(coalesce(p_screening::text,''))>200
 or coalesce(p_screening->>'experience_level','') not in ('si','no','prefiero_comentarlo')
 or coalesce(p_screening->>'availability','') not in ('si','no','consultar') or p_screening-'experience_level'-'availability'<>'{}'::jsonb
 then return jsonb_build_object('status','invalid');end if;
 select * into gate from cl360_saas_private.gc_web_queue_gate where workspace_id='055b611b-aefe-4f3b-a80e-74042f7ff166' for share;
 if not found then return jsonb_build_object('status','closed');end if;
 select * into v from cl360_saas_private.gc_web_v2_gate where workspace_id=gate.workspace_id for share;
 if not found then return jsonb_build_object('status','closed');end if;
 select * into s from cl360_saas_private.gc_web_v2_sessions where workspace_id=gate.workspace_id and token_hash=encode(extensions.digest(convert_to(p_token,'UTF8'),'sha256'),'hex') for update;
 if not found or s.receipt_lookup_until<=now_at then return jsonb_build_object('status','expired');end if;
 h:=encode(extensions.hmac(convert_to(jsonb_build_array('web:v2:submission',s.slug,lower(normalize(btrim(p_name),NFKC)),p_phone,p_notice_version,p_screening)::text,'UTF8'),gate.digest_key,'sha256'),'hex');
 if s.received_at is not null then
  return jsonb_build_object('status',case when s.payload_hash=h then 'received' else 'conflict' end);
 end if;
 if not v.enabled or not gate.enabled or not gate.notice_verified or not gate.retention_verified or not gate.arco_verified
 or s.scope_start<>v.starts_at or s.issued_at<v.starts_at or s.expires_at<=now_at or p_notice_version<>s.notice_version
 or public.cl360_gc_web_queue_ready(s.slug) is distinct from true then return jsonb_build_object('status','closed');end if;
 -- One transactional call, never fallback to legacy even on uncertain result.
 if public.cl360_gc_web_queue_receive(s.id,s.slug,btrim(p_name),p_phone,true,p_notice_version,p_screening,false,false,false) is distinct from true then return jsonb_build_object('status','closed');end if;
 -- Resolve same-request or indistinguishable duplicate in the approved #200
 -- queue. The linkage is private; no application/contact IDs exposed.
 dedupe_key:=encode(extensions.hmac(convert_to('receipt:'||s.slug||'|'||lower(normalize(btrim(p_name),NFKC))||'|'||p_phone,'UTF8'),gate.digest_key,'sha256'),'hex');
 select q.id into qi from cl360_saas_private.gc_web_queue q join lateral cl360_saas_private.gc_web_queue_route(s.slug) r
 on (r.workspace_id,r.vacancy_id,r.recruiter_id)=(q.workspace_id,q.vacancy_id,q.recruiter_id)
 where q.workspace_id=s.workspace_id and q.slug=s.slug and q.dedupe=dedupe_key;
 if qi is null then raise exception 'gc_v2_receipt_unavailable' using errcode='42501';end if;
 update cl360_saas_private.gc_web_v2_sessions set payload_hash=h,queue_id=qi,received_at=now_at where id=s.id;
 return jsonb_build_object('status','received');
end $$;

-- Read own opaque receipt for 24h after issuance even while intake is paused.
-- Returns no candidate, contact, queue or application IDs, no personal facts.
create or replace function public.cl360_gc_web_v2_status(p_token text)
returns jsonb language sql stable security definer set search_path='' as $$
select coalesce((select jsonb_build_object('status',case when s.received_at is not null then 'received' when s.expires_at<=statement_timestamp() then 'expired' else 'not_received' end)
 from cl360_saas_private.gc_web_v2_sessions s where p_token~'^[0-9a-f]{64}$' and s.token_hash=encode(extensions.digest(convert_to(p_token,'UTF8'),'sha256'),'hex')
 and s.workspace_id='055b611b-aefe-4f3b-a80e-74042f7ff166' and s.receipt_lookup_until>statement_timestamp()),jsonb_build_object('status','expired'))
$$;

-- The modern THAY portal remains hidden unless intake is verified or an
-- already accepted queue must drain. No legacy banner and no public read.
create or replace function public.cl360_gc_web_queue_portal_ready(p_workspace uuid,p_vacancy uuid)
returns boolean language sql stable security definer set search_path='' as $$
select coalesce(auth.uid()='757925c7-5dc1-4a29-bdd8-f96e5d2dda0e' and p_workspace='055b611b-aefe-4f3b-a80e-74042f7ff166'
 and cl360_saas_private.caller_recruitment_role(p_workspace)='recruiter'
 and exists(select 1 from public.cl360_saas_vacancies vv join lateral cl360_saas_private.gc_web_queue_route(lower(substring(vv.code from 4))) r on (r.workspace_id,r.vacancy_id,r.recruiter_id)=(vv.workspace_id,vv.id,auth.uid()) where vv.workspace_id=p_workspace and vv.id=p_vacancy
 and ((exists(select 1 from cl360_saas_private.gc_web_v2_gate v where v.workspace_id=p_workspace and v.enabled and v.starts_at<=statement_timestamp()) and public.cl360_gc_web_queue_ready(lower(substring(vv.code from 4))))
 or exists(select 1 from cl360_saas_private.gc_web_queue q where q.workspace_id=p_workspace and q.vacancy_id=p_vacancy and q.recruiter_id=auth.uid() and q.received_at>statement_timestamp()-interval '30 days'))),false)
$$;
revoke all on function public.cl360_gc_web_v2_begin(text),public.cl360_gc_web_v2_submit(text,text,text,boolean,text,jsonb),public.cl360_gc_web_v2_status(text),public.cl360_gc_web_queue_portal_ready(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.cl360_gc_web_v2_begin(text),public.cl360_gc_web_v2_submit(text,text,text,boolean,text,jsonb),public.cl360_gc_web_v2_status(text) to service_role;
grant execute on function public.cl360_gc_web_queue_portal_ready(uuid,uuid) to authenticated;
commit;
