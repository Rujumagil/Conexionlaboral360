-- CL360 public intake guard. Install before deploying the corresponding Edge Functions.
-- No existing application, role, function or candidate rows are modified.
begin;
create table cl360_saas_private.public_abuse_routes(
 route text primary key, mode text not null default 'off' check(mode in ('off','observe','enforce')),
 global_limit integer not null check(global_limit between 1 and 5000),
 global_hour_limit integer check(global_hour_limit between global_limit and 5000),
 source_limit integer not null check(source_limit between 1 and global_limit),
 subject_limit integer check(subject_limit between 1 and global_limit)
);
create table cl360_saas_private.public_abuse_buckets(
 route text not null references cl360_saas_private.public_abuse_routes(route),
 kind text not null check(kind in ('global','global_hour','source','subject')),
 key_hash text not null check((kind in ('global','global_hour') and key_hash='global') or (kind not in ('global','global_hour') and key_hash ~ '^[0-9a-f]{64}$')),
 window_start timestamptz not null, hits integer not null check(hits between 1 and 5001),
 primary key(route,kind,key_hash,window_start)
);
create index cl360_public_abuse_bucket_expiry on cl360_saas_private.public_abuse_buckets(window_start);
alter table cl360_saas_private.public_abuse_routes enable row level security;
alter table cl360_saas_private.public_abuse_buckets enable row level security;
revoke all on cl360_saas_private.public_abuse_routes,cl360_saas_private.public_abuse_buckets from public,anon,authenticated,service_role;
-- One-minute limits are generous relative to the existing 8-second chat poll. No per-source identity is trusted.
-- Observe first; existing intake quotas, privacy withdrawal and recruiter access remain unchanged.
insert into cl360_saas_private.public_abuse_routes(route,global_limit,global_hour_limit,source_limit,subject_limit) values
 ('gc_apply',30,240,20,6),('qual_apply',60,300,30,6),('lvp_apply',60,300,30,6),('eterni_apply',60,300,30,6),
 ('eterni_salary',600,null,120,null),('eterni_begin',240,null,60,6),('eterni_step',1200,null,240,40),
 ('candidate_poll',1200,null,240,30),('candidate_send',600,null,120,20),
 ('fly_health',600,null,120,null),('fly_turn',300,null,90,null),('funnel_event',1200,null,240,20);
create function public.cl360_public_abuse_take(p_route text,p_source_hash text,p_subject_hash text)
returns boolean language plpgsql security definer set search_path='' as $guard$
declare
  cfg cl360_saas_private.public_abuse_routes%rowtype;
  bucket timestamptz:=date_trunc('minute',clock_timestamp());
  lim integer; h integer; k text; v text; slot timestamptz; denied boolean:=false;
begin
 if (p_source_hash is not null and p_source_hash !~ '^[0-9a-f]{64}$')
 or (p_subject_hash is not null and p_subject_hash !~ '^[0-9a-f]{64}$') then return false; end if;
 select * into cfg from cl360_saas_private.public_abuse_routes where route=p_route;
 if not found then return false; end if;
 if cfg.mode='off' then return true; end if;
 -- Global always goes first. Once it saturates, arbitrary source/subject IDs cannot
 -- create additional rows even in observe mode (and saturation remains measurable).
 for k,v,lim,slot in
  select kind,key_hash,max_hits,window_at from (values (1,'global','global',cfg.global_limit,bucket),
    (2,'global_hour','global',cfg.global_hour_limit,date_trunc('hour',bucket)),
    (3,'source',p_source_hash,cfg.source_limit,bucket),(4,'subject',p_subject_hash,cfg.subject_limit,bucket)) x(ord,kind,key_hash,max_hits,window_at) order by ord
 loop
  if v is null or lim is null then continue; end if;
  h:=null;
  insert into cl360_saas_private.public_abuse_buckets as b(route,kind,key_hash,window_start,hits)
   values(p_route,k,v,slot,1)
   on conflict(route,kind,key_hash,window_start) do update set hits=b.hits+1
    where b.hits<=lim returning hits into h;
  if k='global' and h=1 then
   delete from cl360_saas_private.public_abuse_buckets where window_start<bucket-interval '48 hours';
  end if;
  if h is null or h>lim then denied:=true;exit;end if;
 end loop;
 return cfg.mode='observe' or not denied;
end
$guard$;
revoke all on function public.cl360_public_abuse_take(text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.cl360_public_abuse_take(text,text,text) to service_role;
commit;
