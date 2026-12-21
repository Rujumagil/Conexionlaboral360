import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
const id=n=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0');
const [ws,other,job,owner]=[1,2,3,4].map(id);
test('Qualtia retention is fenced to true origin, definitive closure and non-shared people',async()=>{
 const db=new PGlite();
 try{
 await db.exec(`
 create role anon;create role authenticated;create role service_role;
 create schema cl360_saas_private;create schema auth;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create table public.cl360_saas_people(workspace_id uuid,id uuid,created_by uuid,created_at timestamptz default now(),primary key(workspace_id,id));
 create table public.cl360_saas_applications(workspace_id uuid,id uuid,person_id uuid,created_by uuid,created_at timestamptz default now(),vacancy_id uuid,request_id uuid,stage text,version integer,
 primary key(workspace_id,id),foreign key(workspace_id,person_id) references public.cl360_saas_people(workspace_id,id) on delete restrict);
 create table public.cl360_saas_application_events(workspace_id uuid,application_id uuid,version integer,before_stage text,after_stage text,occurred_at timestamptz,foreign key(workspace_id,application_id) references public.cl360_saas_applications(workspace_id,id) on delete restrict);
 create table public.cl360_saas_interviews(workspace_id uuid,id uuid,application_id uuid,primary key(workspace_id,id),foreign key(workspace_id,application_id) references public.cl360_saas_applications(workspace_id,id) on delete restrict);
 create table public.cl360_saas_interview_events(workspace_id uuid,interview_id uuid,foreign key(workspace_id,interview_id) references public.cl360_saas_interviews(workspace_id,id) on delete restrict);
 create table public.cl360_saas_followups(workspace_id uuid,id uuid,application_id uuid,primary key(workspace_id,id),foreign key(workspace_id,application_id) references public.cl360_saas_applications(workspace_id,id) on delete restrict);
 create table public.cl360_saas_followup_events(workspace_id uuid,followup_id uuid,foreign key(workspace_id,followup_id) references public.cl360_saas_followups(workspace_id,id) on delete restrict);
 create table public.cl360_saas_vacancy_audit(workspace_id uuid,vacancy_id uuid,action text,details jsonb);
 create table cl360_saas_private.qual_intake_queue(
  id uuid primary key,workspace_id uuid,vacancy_id uuid,recruiter_id uuid,application_id uuid,received_at timestamptz,taken_at timestamptz,
  foreign key(workspace_id,application_id) references public.cl360_saas_applications(workspace_id,id) on delete cascade);
 create table public.protect_future(workspace_id uuid,application_id uuid,foreign key(workspace_id,application_id) references public.cl360_saas_applications(workspace_id,id) on delete restrict);
 `);
 await db.exec(readFileSync(new URL('../docs/cl360-qualtia-retention.sql',import.meta.url),'utf8'));
 const add=async(i,stage,age,{person=i,receipt=true,provenance=true,event=true,space=ws,before='evaluation'}={})=>{
   const app=id(100+i),personId=id(200+person),request=id(300+i);
   await db.query("insert into cl360_saas_people values($1,$2,$3,now()-interval '490 days') on conflict do nothing",[space,personId,owner]);
   await db.query("insert into cl360_saas_applications values($1,$2,$3,$4,now()-interval '490 days',$5,$6,$7,2)",[space,app,personId,owner,job,request,stage]);
   if(event)await db.query("insert into cl360_saas_application_events values($1,$2,2,$3,$4,now()-make_interval(days=>$5))",[space,app,before,stage,age]);
   if(receipt)await db.query("insert into cl360_saas_private.qual_intake_queue (id,workspace_id,vacancy_id,recruiter_id,application_id,received_at,taken_at,retention_person_id) values($1,$2,$3,$4,$5,now()-interval '500 days',now()-interval '490 days',$6)",[request,space,job,owner,app,provenance?personId:null]);
   return {app,personId,request};
 };
 const old=await add(1,'closed',390), shared=await add(2,'hired',390);
 const blocked=await add(3,'closed',390), recent=await add(4,'closed',20);
 const opened=await add(5,'evaluation',390), notProven=await add(6,'closed',390,{provenance:false});
 const noEvent=await add(7,'closed',390,{event:false});
 const normal=await add(8,'closed',390,{receipt:false,person:2});
 await add(1,'closed',390,{receipt:false,space:other});
 await db.query("insert into protect_future values($1,$2)",[ws,blocked.app]);
 await db.query("insert into cl360_saas_interviews values($1,$2,$3)",[ws,id(501),old.app]);
 await db.query("insert into cl360_saas_interview_events values($1,$2)",[ws,id(501)]);
 await db.query("insert into cl360_saas_followups values($1,$2,$3)",[ws,id(601),old.app]);
 await db.query("insert into cl360_saas_followup_events values($1,$2)",[ws,id(601)]);
 await db.query("insert into cl360_saas_vacancy_audit values($1,$2,'reassignment',jsonb_build_object('application_id',$3::text)),($1,$2,'status',jsonb_build_object('application_id',$3::text))",[ws,job,old.app]);
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id(99)]);
 await assert.rejects(db.query('select cl360_saas_private.qual_retention_mark($1,$2)',[notProven.request,notProven.app]),x=>x.code==='42501');
 assert.equal((await db.query("select has_function_privilege('service_role','cl360_saas_private.qual_retention_prune(boolean,integer)','execute') y")).rows[0].y,false);
 const run=async(on=false)=>(await db.query('select cl360_saas_private.qual_retention_prune($1,25) result',[on])).rows[0].result;
 assert.deepEqual(await run(),{dry_run:true,due:3});
 await assert.rejects(run(true),x=>x.code==='42501');
 await db.exec('update cl360_saas_private.qual_retention_switch set enabled=true');
 assert.deepEqual(await run(true),{dry_run:false,due:3,applications_removed:2,people_removed:1,people_preserved:1,needs_review:1});
 assert.deepEqual(await run(),{dry_run:true,due:1});
 const ids=(await db.query('select id from cl360_saas_applications where workspace_id=$1',[ws])).rows.map(x=>x.id);
 for(const still of [blocked,recent,opened,notProven,noEvent,normal])assert.ok(ids.includes(still.app));
 assert.ok(!ids.includes(old.app)&&!ids.includes(shared.app));
 assert.equal((await db.query('select count(*)::int x from cl360_saas_applications where workspace_id=$1 and id=$2',[other,old.app])).rows[0].x,1);
 assert.equal((await db.query('select count(*)::int x from cl360_saas_people where workspace_id=$1 and id=$2',[ws,shared.personId])).rows[0].x,1);
 assert.equal((await db.query('select count(*)::int x from cl360_saas_people where workspace_id=$1 and id=$2',[ws,old.personId])).rows[0].x,0);
 assert.equal((await db.query('select count(*)::int x from cl360_saas_application_events where workspace_id=$1 and application_id=$2',[ws,blocked.app])).rows[0].x,1);
 assert.equal((await db.query('select count(*)::int x from cl360_saas_interview_events')).rows[0].x,0);
 assert.equal((await db.query('select count(*)::int x from cl360_saas_followup_events')).rows[0].x,0);
 assert.equal((await db.query('select count(*)::int x from cl360_saas_vacancy_audit')).rows[0].x,1);
 assert.equal((await db.query('select count(*)::int x from cl360_saas_private.qual_intake_queue where id=$1',[old.request])).rows[0].x,0);
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
 await db.query('select cl360_saas_private.qual_retention_mark($1,$2)',[notProven.request,notProven.app]);
 assert.equal((await db.query('select retention_person_id from cl360_saas_private.qual_intake_queue where id=$1',[notProven.request])).rows[0].retention_person_id,notProven.personId);
 }finally{await db.close()}
});
