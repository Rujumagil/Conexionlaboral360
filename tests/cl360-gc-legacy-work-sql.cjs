const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const A='757925c7-5dc1-4a29-bdd8-f96e5d2dda0e',G='055b611b-aefe-4f3b-a80e-74042f7ff166',L='c7ab2a78-08e0-4a29-8a3b-fadaf244002f',B='10000000-0000-0000-0000-000000000001',O='10000000-0000-0000-0000-000000000002';
(async()=>{const {PGlite}=await import('@electric-sql/pglite');const db=new PGlite();try{
await db.exec(`
create role anon; create role authenticated; create role service_role;
create schema auth; create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
create table public.cl360_saas_memberships(workspace_id uuid,user_id uuid,role text,status text);
create table public.workspace_members(workspace_id uuid,user_id uuid,role text,status text);
create table public.cl360_recruiter_profiles(workspace_id uuid,user_id uuid,status text);
create table public.cl360_weekly_work_records(workspace_id uuid,recruiter_user_id uuid,week_start date,source_sheet text,source_row int,full_name text,phone text,zone text,work_date date,appointment_at timestamptz,appointment_status text,viable text,hired text,hired_on date,departure text);
create table public.cl360_candidates(workspace_id uuid,id uuid,assigned_user_id uuid,full_name text,phone text,job_slug text,area text,stage text,source text,created_at timestamptz,last_contact_at timestamptz,next_followup_at timestamptz);
create table public.cl360_followups(workspace_id uuid,id uuid,candidate_id uuid,assigned_user_id uuid,title text,due_at timestamptz,status text);
create table public.cl360_events(workspace_id uuid,id uuid,candidate_id uuid,actor_user_id uuid,kind text,origin text,created_at timestamptz);
grant select on all tables in schema public to authenticated;
alter table public.cl360_weekly_work_records enable row level security;
create policy legacy_staff on public.cl360_weekly_work_records for select to authenticated using(workspace_id='${L}');
insert into public.cl360_saas_memberships values('${G}','${A}','recruiter','active'),('${G}','${B}','recruiter','active'),('${O}','${B}','recruiter','active');
insert into public.workspace_members values('${G}','${A}','chat_agent','active'),('${L}','${A}','manager','active'),('${L}','${B}','manager','active');
insert into public.cl360_recruiter_profiles values('${L}','${A}','active'),('${L}','${B}','active');
insert into public.cl360_weekly_work_records values
('${L}','${A}','2026-11-23','fixture',1,'Own synthetic','123','Zone','2026-11-23','2026-12-21T06:00:00Z','attended','SI','SÍ','2026-12-21',null),
('${L}','${A}','2026-12-21','fixture',2,'Own second','123','Zone','2026-12-21',null,'pending','SI','NO','2026-12-21',null),
('${L}','${B}','2026-12-21','fixture',3,'Other legacy actor','987','Zone',null,null,'pending','SI','SI','2026-12-21',null),
('${O}','${A}','2026-12-21','fixture',4,'Other organization','789','Zone',null,null,'pending','SI','SI','2026-12-21',null);
insert into public.cl360_candidates values('${L}','${A}','${A}','Own web','123','job','zone','new','web',now(),null,null),('${L}','${B}','${B}','Other own app','456','job','zone','new','web',now(),null,null),('${O}','${B}','${A}','Other org app','456','job','zone','new','web',now(),null,null);
insert into public.cl360_followups values('${L}','${A}','${A}','${A}','Own task',now(),'pending'),('${L}','${B}','${B}','${A}','Other candidate task',now(),'pending');
insert into public.cl360_events values('${L}','${A}','${A}','${A}','Own action','web',now()),('${L}','${B}','${B}','${A}','Other candidate action','web',now());
`);
const sql=fs.readFileSync(path.join(__dirname,'../docs/cl360-gc-legacy-work.candidate.sql'),'utf8');await db.exec(sql);await db.exec(sql);
const call=async(s,w=G,pg=1)=>(await db.query('select public.cl360_gc_my_legacy_work($1,$2,$3,$4) x',[w,s,pg,'2026-12-21'])).rows[0].x;
await db.exec("set role authenticated; select set_config('request.jwt.claim.sub','"+A+"',false)");
let x=await call('summary');assert.equal(x.summary.records,2);assert.equal(x.summary.source_week_records,1);assert.equal(x.summary.week_dated_hires,1);assert.equal(x.summary.week_appointments,1);assert.equal(x.summary.pending,0);assert.equal(x.summary.followups,1);assert.equal(x.summary.candidates,1);
for(const [s,n] of [['weekly',2],['agenda',1],['candidates',1],['followups',1],['activity',1]]){x=await call(s);assert.equal(x.total,n);assert.equal(x.records.length,n);assert(!JSON.stringify(x).includes('Other'));assert.equal((await call(s,G,2)).records.length,0);}
await assert.rejects(call('summary',O));await assert.rejects(call('weekly',G,0));
await db.exec("select set_config('request.jwt.claim.sub','"+B+"',false)");await assert.rejects(call('summary'));
await db.exec("reset role; update public.workspace_members set status='inactive' where workspace_id='"+L+"' and user_id='"+A+"'; set role authenticated; select set_config('request.jwt.claim.sub','"+A+"',false)");await assert.rejects(call('summary'));
await db.exec('reset role; set role anon');await assert.rejects(call('summary'));await db.exec('reset role');assert.equal((await db.query('select count(*)::int n from public.cl360_weekly_work_records')).rows[0].n,4);
console.log('PASS: source / date / identity / RLS / no duplicate summation / revoked membership / no mutation');
}finally{await db.close()}})().catch(e=>{console.error(e);process.exitCode=1});
