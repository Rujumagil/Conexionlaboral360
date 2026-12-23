const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const A='757925c7-5dc1-4a29-bdd8-f96e5d2dda0e',G='055b611b-aefe-4f3b-a80e-74042f7ff166',L='c7ab2a78-08e0-4a29-8a3b-fadaf244002f',B='10000000-0000-0000-0000-000000000001',O='10000000-0000-0000-0000-000000000002',Q='3d7a13a4-bc60-44dc-9927-9d8957ef88c4';
(async()=>{const {PGlite}=await import('@electric-sql/pglite');const db=new PGlite();try{
await db.exec(`
create role anon; create role authenticated; create role service_role;
create schema auth; create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
create table public.cl360_saas_memberships(workspace_id uuid,user_id uuid,role text,status text);
create table public.workspace_members(workspace_id uuid,user_id uuid,role text,status text);
create table public.cl360_recruiter_profiles(workspace_id uuid,user_id uuid,status text,team_id uuid);
create table public.cl360_weekly_work_records(workspace_id uuid,recruiter_user_id uuid,week_start date,source_sheet text,source_row int,full_name text,phone text,zone text,work_date date,appointment_at timestamptz,appointment_status text,viable text,hired text,hired_on date,departure text,imported_at timestamptz not null default '2026-12-01T00:00:00Z');
create table public.cl360_candidates(workspace_id uuid,id uuid,assigned_user_id uuid,full_name text,phone text,job_slug text,area text,stage text,source text,created_at timestamptz,last_contact_at timestamptz,next_followup_at timestamptz);
create table public.cl360_followups(workspace_id uuid,id uuid,candidate_id uuid,assigned_user_id uuid,title text,due_at timestamptz,status text);
create table public.cl360_events(workspace_id uuid,id uuid,candidate_id uuid,actor_user_id uuid,kind text,origin text,created_at timestamptz);
create table public.cl360_ats_identity_links(workspace_id uuid,a_week date,a_sheet text,a_row integer,a_imported_at timestamptz,b_week date,b_sheet text,b_row integer,b_imported_at timestamptz,revoked_at timestamptz);
grant select on all tables in schema public to authenticated;
alter table public.cl360_weekly_work_records enable row level security;
create policy legacy_staff on public.cl360_weekly_work_records for select to authenticated using(workspace_id='${L}');
insert into public.cl360_saas_memberships values('${G}','${A}','recruiter','active'),('${G}','${B}','recruiter','active'),('${O}','${B}','recruiter','active');
insert into public.workspace_members values('${G}','${A}','chat_agent','active'),('${L}','${A}','manager','active'),('${L}','${B}','manager','active'),('${L}','${Q}','viewer','inactive');
insert into public.cl360_recruiter_profiles values('${L}','${A}','active','${O}'),('${L}','${B}','active','${O}'),('${L}','${Q}','active','${O}');
insert into public.cl360_weekly_work_records(workspace_id,recruiter_user_id,week_start,source_sheet,source_row,full_name,phone,zone,work_date,appointment_at,appointment_status,viable,hired,hired_on,departure) values
('${L}','${A}','2026-11-23','fixture',1,'Own synthetic','123','Zone','2026-11-23','2026-12-21T06:00:00Z','attended','SI','SÍ','2026-12-21',null),
('${L}','${A}','2026-12-21','fixture',2,'Own second','123','Zone','2026-12-21',null,'pending','SI','NO','2026-12-21',null),
('${L}','${B}','2026-12-21','fixture',3,'Other legacy actor','987','Zone',null,null,'pending','SI','SI','2026-12-21',null),
('${O}','${A}','2026-12-21','fixture',4,'Other organization','789','Zone',null,null,'pending','SI','SI','2026-12-21',null);
insert into public.cl360_weekly_work_records(workspace_id,recruiter_user_id,week_start,source_sheet,source_row,full_name,phone,appointment_status,hired,hired_on)
select '${L}','${Q}','2026-12-21','old-fixture',i,'Prior synthetic '||i,'123','pending',case when i=1 then 'SI' else 'NO' end,case when i=1 then '2026-12-21'::date else null end from generate_series(1,57) i;
insert into public.cl360_ats_identity_links values('${L}','2026-11-23','fixture',1,'2026-12-01T00:00:00Z','2026-12-21','old-fixture',1,'2026-12-01T00:00:00Z',null);
insert into public.cl360_candidates values('${L}','${A}','${A}','Own web','123','job','zone','new','web',now(),null,null),('${L}','${B}','${B}','Other own app','456','job','zone','new','web',now(),null,null),('${O}','${B}','${A}','Other org app','456','job','zone','new','web',now(),null,null);
insert into public.cl360_followups values('${L}','${A}','${A}','${A}','Own task',now(),'pending'),('${L}','${B}','${B}','${A}','Other candidate task',now(),'pending');
insert into public.cl360_events values('${L}','${A}','${A}','${A}','Own action','web',now()),('${L}','${B}','${B}','${A}','Other candidate action','web',now());
`);
const sql=fs.readFileSync(path.join(__dirname,'../docs/cl360-gc-legacy-work.candidate.sql'),'utf8');await db.exec(sql);await db.exec(sql);
const call=async(s,w=G,pg=1)=>(await db.query('select public.cl360_gc_my_legacy_work($1,$2,$3,$4) x',[w,s,pg,'2026-12-21'])).rows[0].x;
await db.exec("set role authenticated; select set_config('request.jwt.claim.sub','"+A+"',false)");
let x=await call('summary');assert.equal(x.summary.records,2);assert.equal(x.summary.source_week_records,1);assert.equal(x.summary.week_dated_hires,1);assert.equal(x.summary.week_appointments,1);assert.equal(x.summary.pending,0);assert.equal(x.summary.followups,1);assert.equal(x.summary.candidates,1);
for(const [s,n] of [['weekly',2],['agenda',1],['candidates',1],['followups',1]]){x=await call(s);assert.equal(x.total,n);assert.equal(x.records.length,n);assert(!JSON.stringify(x).includes('Other'));assert.equal((await call(s,G,2)).records.length,0);}
await assert.rejects(db.query("select public.cl360_gc_legacy_alias_provision(true,'JR-GC-LEGACY-57-2026-12-23-1016-MX')"));
await db.exec('reset role; set role service_role');assert.equal((await db.query("select public.cl360_gc_legacy_alias_provision(true,'JR-GC-LEGACY-57-2026-12-23-1016-MX') ok")).rows[0].ok,true);await db.exec("reset role; set role authenticated; select set_config('request.jwt.claim.sub','"+A+"',false)");
x=await call('summary');assert.equal(x.summary.records,59);assert.equal(x.summary.prior_account_records,57);assert.equal(x.summary.own_records,2);assert.equal(x.summary.confirmed_links,1);assert.equal(x.summary.week_dated_hires,2);assert.equal((await call('weekly',G,2)).records.length,9);await assert.rejects(db.query('select * from cl360_saas_private.gc_legacy_alias_keys'));await db.exec("reset role; insert into public.cl360_weekly_work_records(workspace_id,recruiter_user_id,week_start,source_sheet,source_row,full_name) values('"+L+"','"+Q+"','2026-12-21','out-of-scope',1,'New not approved'); set role authenticated; select set_config('request.jwt.claim.sub','"+A+"',false)");assert.equal((await call('summary')).summary.records,59);
await assert.rejects(call('summary',O));await assert.rejects(call('weekly',G,0));
await db.exec("select set_config('request.jwt.claim.sub','"+B+"',false)");await assert.rejects(call('summary'));
await db.exec("reset role; update public.workspace_members set status='inactive' where workspace_id='"+L+"' and user_id='"+A+"'; set role authenticated; select set_config('request.jwt.claim.sub','"+A+"',false)");await assert.rejects(call('summary'));
await db.exec('reset role; set role anon');await assert.rejects(call('summary'));await db.exec('reset role');assert.equal((await db.query('select count(*)::int n from public.cl360_weekly_work_records')).rows[0].n,62);assert.equal((await db.query('select count(*)::int n from cl360_saas_private.gc_legacy_alias_audit')).rows[0].n,1);await db.exec('set role service_role');await db.query("select public.cl360_gc_legacy_alias_provision(false,'JR-GC-LEGACY-ROLLBACK-TEST')");await db.exec('reset role');assert.equal((await db.query('select count(*)::int n from cl360_saas_private.gc_legacy_alias_keys')).rows[0].n,57);
console.log('PASS: source / date / identity / RLS / no duplicate summation / revoked membership / no mutation');
}finally{await db.close()}})().catch(e=>{console.error(e);process.exitCode=1});
