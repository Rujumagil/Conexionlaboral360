import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {PGlite} from '@electric-sql/pglite';

test('Ruta privada de ANDY con PostgreSQL y datos sintéticos', async t=>{
 const db=new PGlite();
 t.after(()=>db.close());
 await db.exec(`
  create role anon;
  create role authenticated;
  create schema auth;
  create table auth.users(id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create table workspaces(id uuid primary key,status text);
  create table workspace_members(workspace_id uuid,user_id uuid,role text,status text);
  create table conversations(id uuid primary key,workspace_id uuid,channel text,assigned_user_id uuid,status text);
  create table cl360_candidates(id uuid primary key,workspace_id uuid,full_name text,stage text,assigned_user_id uuid,consent_at timestamptz,last_contact_at timestamptz,updated_at timestamptz,next_followup_at timestamptz);
  create table cl360_messenger_candidate_links(conversation_id uuid,workspace_id uuid,candidate_id uuid);
  create table cl360_followups(id uuid primary key default gen_random_uuid(),workspace_id uuid,candidate_id uuid,assigned_user_id uuid,created_by uuid,title text,status text,due_at timestamptz,created_at timestamptz default now(),updated_at timestamptz);
  create table cl360_events(workspace_id uuid,candidate_id uuid,kind text,origin text,actor_user_id uuid,note text);
  create function cl360_set_stage(p_candidate uuid,p_stage text) returns void language sql as $$update public.cl360_candidates set stage=p_stage where id=p_candidate$$;
 `);
 const sql=await readFile(new URL('../../supabase/migrations/20261202205000_cl360_andy_handoff_outcome.sql',import.meta.url),'utf8');
 await db.exec(sql);
 const ws='c7ab2a78-08e0-4a29-8a3b-fadaf244002f',owner='18181000-0000-4000-8000-000000000001',other='18181000-0000-4000-8000-000000000002',chat='18181000-0000-4000-8000-000000000003',candidate='18181000-0000-4000-8000-000000000004';
 await db.query('insert into auth.users values ($1),($2)',[owner,other]);
 await db.query("insert into workspaces values ($1,'active')",[ws]);
 await db.query("insert into workspace_members values ($1,$2,'manager','active'),($1,$3,'manager','active')",[ws,owner,other]);
 await db.query("insert into conversations values ($1,$2,'messenger',null,'open')",[chat,ws]);
 await db.query("insert into cl360_candidates(id,workspace_id,full_name,stage,assigned_user_id,consent_at) values ($1,$2,'Candidata QA','new',$3,now())",[candidate,ws,owner]);
 await db.query("insert into cl360_messenger_candidate_links values ($1,$2,$3)",[chat,ws,candidate]);
 await db.query("insert into cl360_followups(candidate_id,workspace_id,assigned_user_id,title,status,due_at) values ($1,$2,$3,'Revisar postulación recibida por Messenger','pending',now()+interval '1 day')",[candidate,ws,owner]);
 const act=(who,fn)=>db.transaction(async tx=>{
  await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[who]);
  await tx.exec('set local role authenticated');return fn(tx);
 });
 const rpc=(who,outcome=null,next=null,confirm=false,stage=null,revision=null)=>act(who,tx=>tx.query(
  'select cl360_messenger_handoff_outcome($1,$2,$3,$4,$5,$6) as data',[chat,outcome,next,confirm,stage,revision]
 )).then(r=>r.rows[0].data);
 const pending=who=>act(who,tx=>tx.query('select cl360_messenger_handoff_pending() as data')).then(r=>r.rows[0].data);
 const getStage=async()=> (await db.query('select stage from cl360_candidates where id=$1',[candidate])).rows[0].stage;
 const getTasks=async()=> (await db.query('select title,status from cl360_followups where candidate_id=$1',[candidate])).rows;
 const date=new Date(Date.now()+86_400_000).toISOString();
 await t.test('antes de tomar el chat no muestra la pregunta ni permite actualizar',async()=>{
  assert.deepEqual(await pending(owner),[]);
  await assert.rejects(rpc(owner,'interview',date,true,'new'),/human_control_required/);
  assert.equal(await getStage(),'new');
 });
 await db.query('update conversations set assigned_user_id=$1 where id=$2',[owner,chat]);
 await t.test('solo el responsable ve la pregunta y la consulta no mueve la etapa',async()=>{
  assert.deepEqual(await pending(other),[]);
  assert.equal((await pending(owner))[0].full_name,'Candidata QA');
  assert.equal((await rpc(owner)).stage,'new');
  assert.equal(await getStage(),'new');
  await assert.rejects(rpc(other,'interview',date,true,'new'),/human_control_required/);
 });
 await t.test('entrevista exige confirmación y una fecha futura',async()=>{
  await assert.rejects(rpc(owner,'interview',date,false,'new'),/explicit_confirmation_required/);
  await assert.rejects(rpc(owner,'interview',null,true,'new'),/invalid_next_date/);
  assert.equal(await getStage(),'new');
 });
 await t.test('sin respuesta conserva la etapa y pospone una sola pregunta',async()=>{
  await rpc(owner,'no_answer',date,true,'new');
  assert.equal(await getStage(),'new');
  assert.deepEqual(await getTasks(),[{title:'Revisar seguimiento · Messenger',status:'pending'}]);
  assert.deepEqual(await pending(owner),[]);
  await assert.rejects(rpc(owner,'contacted',null,true,'new'),/stale_outcome/);
 });
 await t.test('contactado solo cambia cuando Astrid confirma',async()=>{
  const read=await rpc(owner);
  await rpc(owner,'contacted',null,true,'new',read.updated_at);
  assert.equal(await getStage(),'contacted');
  assert.equal((await db.query('select last_contact_at is not null as saved from cl360_candidates')).rows[0].saved,true);
 });
 await t.test('la entrevista confirmada aparece una vez en la agenda y desaparece de pendientes',async()=>{
  const read=await rpc(owner);
  const input=[owner,'interview',date,true,'contacted',read.updated_at];
  await rpc(...input);
  await rpc(...input);
  assert.equal(await getStage(),'interview');
  assert.deepEqual((await getTasks()).filter(f=>f.status==='pending'),[{title:'Entrevista confirmada · Messenger',status:'pending'}]);
  assert.deepEqual(await pending(owner),[]);
 });
 await t.test('al soltar el chat el servidor bloquea incluso una confirmación anterior',async()=>{
  await db.query('update conversations set assigned_user_id=null where id=$1',[chat]);
  await assert.rejects(rpc(owner,'interview',date,true,'interview'),/human_control_required/);
 });
});
