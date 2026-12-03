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
  create table conversations(id uuid primary key,workspace_id uuid,channel text,assigned_user_id uuid,status text,updated_at timestamptz);
  create table cl360_candidates(id uuid primary key default gen_random_uuid(),workspace_id uuid,full_name text,phone text,job_slug text,area text,experience text,source text,screening_data jsonb,stage text,assigned_user_id uuid,consent_at timestamptz,last_contact_at timestamptz,updated_at timestamptz,next_followup_at timestamptz);
  create table cl360_messenger_candidate_links(conversation_id uuid primary key,workspace_id uuid,candidate_id uuid,linked_by uuid);
  create table profiles(id uuid primary key);
  create table cl360_jobs(workspace_id uuid,slug text,area text,status text);
  create table cl360_followups(id uuid primary key default gen_random_uuid(),workspace_id uuid,candidate_id uuid,assigned_user_id uuid,created_by uuid,title text,status text,due_at timestamptz,created_at timestamptz default now(),updated_at timestamptz);
  create table cl360_events(workspace_id uuid,candidate_id uuid,kind text,origin text,actor_user_id uuid,note text);
  create function cl360_set_stage(p_candidate uuid,p_stage text) returns void language sql as $$update public.cl360_candidates set stage=p_stage where id=p_candidate$$;
 `);
 const sql=await readFile(new URL('../../supabase/migrations/20261202205000_cl360_andy_handoff_outcome.sql',import.meta.url),'utf8');
 await db.exec(sql);
 for(const path of ['cl360-messenger-control.sql','cl360-messenger-reviewed-intake-v2.sql']) {
  await db.exec(await readFile(new URL('../../docs/'+path,import.meta.url),'utf8'));
 }
 const ws='c7ab2a78-08e0-4a29-8a3b-fadaf244002f',owner='18181000-0000-4000-8000-000000000001',other='18181000-0000-4000-8000-000000000002',chat='18181000-0000-4000-8000-000000000003';
 let candidate;
 await db.query('insert into auth.users values ($1),($2)',[owner,other]);
 await db.query("insert into workspaces values ($1,'active')",[ws]);
 await db.query("insert into workspace_members values ($1,$2,'manager','active'),($1,$3,'manager','active')",[ws,owner,other]);
 // The inbound Meta/One boundary is seeded; no external service is called here.
 await db.query("insert into conversations(id,workspace_id,channel,assigned_user_id,status) values ($1,$2,'messenger',null,'open')",[chat,ws]);
 await db.query('insert into profiles values ($1),($2)',[owner,other]);
 await db.query("insert into cl360_jobs values ($1,'vacante-qa','Zona QA','active')",[ws]);
 const act=(who,fn)=>db.transaction(async tx=>{
  await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[who]);
  await tx.exec('set local role authenticated');return fn(tx);
 });
 const rpc=(who,outcome=null,next=null,confirm=false,stage=null,revision=null)=>act(who,tx=>tx.query(
  'select cl360_messenger_handoff_outcome($1,$2,$3,$4,$5,$6) as data',[chat,outcome,next,confirm,stage,revision]
 )).then(r=>r.rows[0].data);
 const pending=who=>act(who,tx=>tx.query('select cl360_messenger_handoff_pending() as data')).then(r=>r.rows[0].data);
 const register=(who,approved=true)=>act(who,tx=>tx.query(
  "select cl360_messenger_candidate_register_v2($1,'Candidata QA','0000000000','vacante-qa','Zona QA','Datos sintéticos',$2,true,now()+interval '1 day',$3,'Turno QA','si','no') as data",
  [chat,approved,owner]
 )).then(r=>r.rows[0].data);
 const control=(who,action)=>act(who,tx=>tx.query(
  'select cl360_messenger_control($1,$2) as data',[chat,action]
 )).then(r=>r.rows[0].data);
 const getStage=async()=> (await db.query('select stage from cl360_candidates where id=$1',[candidate])).rows[0].stage;
 const getTasks=async()=> (await db.query('select title,status from cl360_followups where candidate_id=$1',[candidate])).rows;
 const date=new Date(Date.now()+86_400_000).toISOString();
 await t.test('antes de tomar el chat no muestra la pregunta ni permite actualizar',async()=>{
  assert.deepEqual(await pending(owner),[]);
  await assert.rejects(rpc(owner,'interview',date,true,'new'),/human_control_required/);
  await assert.rejects(register(owner),/conversation_not_owned/);
  assert.equal((await db.query('select count(*)::int as n from cl360_candidates')).rows[0].n,0);
 });
 await t.test('tomar control y registrar con consentimiento produce un solo expediente ante reintentos',async()=>{
  assert.equal((await control(owner,'take')).mode,'human');
  assert.deepEqual(await pending(owner),[]);
  await assert.rejects(control(other,'take'),/assigned_elsewhere/);
  await assert.rejects(register(other),/conversation_not_owned/);
  await assert.rejects(register(owner,false),/explicit_consent_and_review_required/);
  const deliveries=await Promise.all([register(owner),register(owner)]);
  assert.deepEqual(deliveries.map(r=>r.already_linked).sort(),[false,true]);
  assert.equal(deliveries[0].candidate_id,deliveries[1].candidate_id);
  candidate=deliveries[0].candidate_id;
  assert.equal((await db.query('select count(*)::int as n from cl360_candidates')).rows[0].n,1);
  assert.equal((await db.query('select count(*)::int as n from cl360_messenger_candidate_links')).rows[0].n,1);
  assert.equal(await getStage(),'new');
  assert.deepEqual(await getTasks(),[{title:'Revisar postulación recibida por Messenger',status:'pending'}]);
 });
 await t.test('se instala apagado y no muestra ni cambia casos sin habilitación',async()=>{
  assert.deepEqual(await pending(owner),[]);
  assert.deepEqual(await rpc(owner,'interview',date,true,'new'),{available:false});
  assert.equal(await getStage(),'new');
 });
 await db.query("insert into cl360_messenger_handoff_pilot(conversation_id,actor_id,expires_at) values ($1,$2,now()+interval '1 hour')",[chat,owner]);
 await t.test('habilitar un caso no abre otro del mismo responsable',async()=>{
  const otherChat='18181000-0000-4000-8000-000000000007',otherCandidate='18181000-0000-4000-8000-000000000008';
  await db.query("insert into conversations(id,workspace_id,channel,assigned_user_id,status) values ($1,$2,'messenger',$3,'open')",[otherChat,ws,owner]);
  await db.query("insert into cl360_candidates(id,workspace_id,full_name,stage,assigned_user_id,consent_at) values ($1,$2,'Otra candidata QA','new',$3,now())",[otherCandidate,ws,owner]);
  await db.query("insert into cl360_messenger_candidate_links values ($1,$2,$3,$4)",[otherChat,ws,otherCandidate,owner]);
  const data=await act(owner,tx=>tx.query("select cl360_messenger_handoff_outcome($1,'interview',$2,true,'new',null) as data",[otherChat,date])).then(r=>r.rows[0].data);
  assert.deepEqual(data,{available:false});
  assert.deepEqual((await pending(owner)).map(x=>x.id),[chat]);
  assert.equal((await db.query("select has_table_privilege('authenticated','public.cl360_messenger_handoff_pilot','SELECT') as access")).rows[0].access,false);
 });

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
  assert.equal((await db.query('select last_contact_at is not null as saved from cl360_candidates where id=$1',[candidate])).rows[0].saved,true);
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
 await t.test('expirar la prueba impide un nuevo cambio aunque el actor conserve el chat',async()=>{
  await db.query("update cl360_messenger_handoff_pilot set created_at=now()-interval '2 hours',expires_at=now()-interval '1 hour'");
  assert.deepEqual(await rpc(owner,'interview',date,true,'interview'),{available:false});
  assert.equal((await getTasks()).filter(f=>f.title==='Entrevista confirmada · Messenger').length,1);
 });
 await t.test('al soltar el chat el servidor bloquea incluso una confirmación anterior',async()=>{
  assert.equal((await control(owner,'release')).mode,'supervised');
  await assert.rejects(rpc(owner,'interview',date,true,'interview'),/human_control_required/);
 });
});
