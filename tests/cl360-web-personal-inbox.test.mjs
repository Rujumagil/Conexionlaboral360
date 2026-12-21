import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
test('exclusive web assignments, optional history, expiry and scoped human takeover',async()=>{
 const db=new PGlite();try{
 const w='c7ab2a78-08e0-4a29-8a3b-fadaf244002f',other='40000000-0000-4000-8000-000000000001',a='10000000-0000-4000-8000-000000000001',b='10000000-0000-4000-8000-000000000002',t='20000000-0000-4000-8000-000000000001',t2='20000000-0000-4000-8000-000000000002',c='30000000-0000-4000-8000-000000000001',c2='30000000-0000-4000-8000-000000000002';
 await db.exec("create role anon; create role authenticated; create role service_role; create schema auth; create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$; grant usage on schema auth to authenticated;");
 await db.exec("create table workspace_members(workspace_id uuid,user_id uuid,status text,role text); create table cl360_candidates(id uuid,workspace_id uuid,assigned_user_id uuid,full_name text,job_slug text,consent_at timestamptz,last_submitted_at timestamptz); create table cl360_jobs(workspace_id uuid,slug text,title text); create table cl360_conversations(id uuid,workspace_id uuid,candidate_id uuid,status text,handler_id uuid,last_message_at timestamptz,browser_transcript_saved_at timestamptz,live_chat_enabled bool,fly_session_hash text); create table cl360_chat_messages(id uuid default gen_random_uuid(),workspace_id uuid,conversation_id uuid,source text,visibility text,body text,created_at timestamptz default now());");
 // These two minimal fixtures only record calls. The wrapper itself must deny before it delegates.
 await db.exec("create function cl360_take_conversation(uuid,text) returns text language sql as $$ update public.cl360_conversations set handler_id=auth.uid(),status='human' where id=$1 returning status $$; create function cl360_staff_send_candidate_message(uuid,text) returns uuid language sql as $$ insert into public.cl360_chat_messages(workspace_id,conversation_id,source,visibility,body) select workspace_id,id,'staff','candidate',$2 from public.cl360_conversations where id=$1 and handler_id=auth.uid() and status='human' returning id $$;");
 await db.exec(readFileSync(new URL('../docs/cl360-web-personal-inbox.sql',import.meta.url),'utf8'));
 await db.query("insert into workspace_members values($1,$2,'active','sales'),($1,$3,'active','sales')",[w,a,b]);
 await db.query("insert into cl360_candidates values($1,$2,$3,'Persona web A','demo-a',now(),now()),($4,$5,$6,'Persona ajena','demo-b',now(),now())",[c,w,a,c2,other,b]);
 await db.query("insert into cl360_conversations values($1,$2,$3,'waiting',null,now(),now(),true,'hash-hidden'),($4,$5,$6,'waiting',null,now(),now(),true,'hash-hidden')",[t,w,c,t2,other,c2]);
 await db.query("insert into cl360_chat_messages(workspace_id,conversation_id,source,visibility,body) values($1,$2,'fly','internal','Respuesta THAY de prueba'),($1,$2,'staff','internal','Nota equipo no visible'),($1,$2,'candidate','candidate','Hola web')",[w,t]);
 const as=async(uid,q,args=[])=>{await db.exec('set role authenticated');try{await db.query("select set_config('request.jwt.claim.sub',$1,false)",[uid]);return (await db.query(q,args)).rows[0]?.x;}finally{await db.exec('reset role');}};
 const own=await as(a,"select cl360_web_my_threads() x");assert.deepEqual(own.map(x=>x.id),[t]);assert.equal(JSON.stringify(own).includes('hash-hidden'),false);
 assert.deepEqual(await as(b,"select cl360_web_my_threads() x"),[]);
 const history=await as(a,"select cl360_web_my_history($1) x",[t]);assert.deepEqual(new Set(history.map(x=>x.body)),new Set(['Respuesta THAY de prueba','Hola web']));
 await assert.rejects(as(b,"select cl360_web_my_history($1) x",[t]),x=>x.code==='42501');
 await assert.rejects(as(a,"select cl360_web_act_on_my_thread($1,'take') x",[t2]),x=>x.code==='42501');
 assert.equal(await as(a,"select cl360_web_act_on_my_thread($1,'take') x",[t]),'human');
 assert.equal(typeof await as(a,"select cl360_web_act_on_my_thread($1,'send','Prueba de respuesta') x",[t]),'string');
 await db.query("update cl360_candidates set assigned_user_id=$1 where id=$2",[b,c]);
 await assert.rejects(as(a,"select cl360_web_act_on_my_thread($1,'send','No debe salir') x",[t]),x=>x.code==='42501');
 await assert.rejects(as(b,"select cl360_web_my_history($1) x",[t]),x=>x.code==='42501'); // Open, owned already by prior handler.
 await db.query("update cl360_conversations set handler_id=null,browser_transcript_saved_at=null where id=$1",[t]);
 assert.equal((await as(b,"select cl360_web_my_history($1) x",[t])).some(x=>x.body==='Respuesta THAY de prueba'),false);
 await db.query("update cl360_candidates set last_submitted_at=now()-interval '31 days' where id=$1",[c]);
 assert.deepEqual(await as(b,"select cl360_web_my_threads() x"),[]);
 assert.equal((await db.query("select has_function_privilege('anon','public.cl360_web_my_threads()','EXECUTE') x")).rows[0].x,false);
 }finally{await db.close();}
});