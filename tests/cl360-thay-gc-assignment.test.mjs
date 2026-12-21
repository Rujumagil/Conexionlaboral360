import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
test('structured consent, exact G&C assignment, no duplicate or fake contact, confirmed human contact',async()=>{
 const db=new PGlite();
 try{
 const w='c7ab2a78-08e0-4a29-8a3b-fadaf244002f', other='10000000-0000-4000-8000-000000000009', astrid='10000000-0000-4000-8000-000000000001', b='10000000-0000-4000-8000-000000000002';
 await db.exec(`
 create role anon;create role authenticated;create role service_role;
 create schema auth;
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 create table auth.users(id uuid,email text,email_confirmed_at timestamptz);
 create table workspace_members(workspace_id uuid,user_id uuid,status text,role text);
 create table cl360_jobs(workspace_id uuid,slug text,status text,area text);
 create table cl360_submission_limits(fingerprint text,window_start timestamptz,hits int,primary key(fingerprint,window_start));
 create table cl360_candidates(id uuid default gen_random_uuid(),workspace_id uuid,phone text,job_slug text,area text,experience text,full_name text,screening_data jsonb,consent_at timestamptz,assigned_user_id uuid,last_submitted_at timestamptz,last_contact_at timestamptz,updated_at timestamptz,submission_count int default 1,stage text default 'new',unique(workspace_id,phone,job_slug));
 create table cl360_events(workspace_id uuid,candidate_id uuid,kind text,origin text,actor_user_id uuid,note text);
 `);
 await db.exec(readFileSync(new URL('../docs/cl360-thay-gc-assignment.sql',import.meta.url),'utf8'));
 await db.exec(readFileSync(new URL('../docs/cl360-thay-gc-ready.sql',import.meta.url),'utf8'));
 await db.query("insert into auth.users values($1,'astrid@conexionlaboral360.app',now()),($2,'other@example.test',now())",[astrid,b]);
 await db.query("insert into workspace_members values($1,$2,'active','sales'),($3,$2,'active','sales'),($1,$4,'active','sales')",[w,astrid,other,b]);
 await db.query("insert into cl360_jobs values($1,'coto-la-cima','active','QA'),($1,'closed','closed','QA'),($2,'foreign','active','QA')",[w,other]);
 const submit=async (phone,job='coto-la-cima',consent=true,flow='thay_web_v1')=>(await db.query("select cl360_submit_screened_application('Prueba autorizada',$1,$2,'QA',jsonb_build_object('experience_level','no','availability','consultar','intake_flow',$4::text),$3,repeat(md5($1::text),2)) id",[phone,job,consent,flow])).rows[0].id;
 const read=async id=>(await db.query('select assigned_user_id, stage, last_contact_at from cl360_candidates where id=$1',[id])).rows[0];
 await assert.rejects(submit('5550000100','coto-la-cima',false),/invalid_application/);
 await assert.rejects(submit('5550000100','foreign'),/job_not_available/);
 await assert.rejects(submit('5550000100','closed'),/job_not_available/);
 assert.equal((await db.query('select public.cl360_gc_thay_ready() yes')).rows[0].yes,true);
 const id=await submit('5550000101');
 assert.deepEqual(await read(id),{assigned_user_id:astrid,stage:'new',last_contact_at:null});
 assert.equal(await submit('5550000101','coto-la-cima',true,'guided_web'),id);
 assert.equal((await db.query("select screening_data->>'first_intake_agent' agent from cl360_candidates where id=$1",[id])).rows[0].agent,'thay');
 await db.query("update cl360_candidates set assigned_user_id=$2 where id=$1",[id,b]);
 assert.equal(await submit('5550000101'),id);
 assert.equal((await read(id)).assigned_user_id,b);
 const manual=await submit('5550000104','coto-la-cima',true,'guided_web');
 assert.equal((await read(manual)).assigned_user_id,null);
 const id2=await submit('5550000102');
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[astrid]);
 await db.query("select cl360_set_stage($1,'contacted')",[id2]);
 assert.ok((await read(id2)).last_contact_at);
 await db.query("update workspace_members set status='inactive' where workspace_id=$1 and user_id=$2",[w,astrid]);
 assert.equal((await db.query('select public.cl360_gc_thay_ready() yes')).rows[0].yes,false);
 await assert.rejects(submit('5550000103'),/job_not_available/);
 assert.equal((await db.query("select count(*)::int n from cl360_candidates where phone='5550000103'")).rows[0].n,0);
 } finally {await db.close();}
});
