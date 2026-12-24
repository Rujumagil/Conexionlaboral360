import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
if(!process.env.PGLITE_MODULE)throw Error('Set PGLITE_MODULE');
const {PGlite}=await import(process.env.PGLITE_MODULE);
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
test('durable agenda with pinned canonical interviews: access, idempotence, conflict, evidence, reminder and stale invalidation',async()=>{
 const db=new PGlite();const [w,w2,a,a2,actor,other,p,p2,o,o2]=Array.from({length:10},(_,i)=>uuid(i+1));
 try{
 await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;create schema cl360_saas_private;
 grant usage on schema cl360_saas_private,auth to authenticated;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.actor',true),'')::uuid$$;
 create function cl360_saas_private.caller_recruitment_role(uuid) returns text language sql stable as $$select case when $1='${w}'::uuid and auth.uid() in ('${actor}'::uuid,'${other}'::uuid) then 'recruiter' end$$;
 create function cl360_saas_private.lock_recruiter(uuid) returns void language plpgsql security definer as $$begin if cl360_saas_private.caller_recruitment_role($1) is null then raise exception 'recruiter_denied' using errcode='42501';end if;end$$;
 create table public.cl360_saas_people(workspace_id uuid,id uuid,full_name text,primary key(workspace_id,id));
 create table public.cl360_saas_applications(workspace_id uuid,id uuid,assigned_user_id uuid,person_id uuid,stage text,primary key(workspace_id,id));
 insert into public.cl360_saas_people values ('${w}','${p}','QA uno'),('${w}','${p2}','QA dos');
 insert into public.cl360_saas_applications values ('${w}','${a}','${actor}','${p}','contacted'),('${w}','${a2}','${actor}','${p2}','contacted');`);
 for(const name of ['fixtures/canonical-interviews.sql','../docs/cl360-saas-agenda-verify-slots.sql','../docs/cl360-saas-agenda-offers.sql','../docs/cl360-saas-agenda-offers.sql']) await db.exec(await readFile(new URL(name,import.meta.url),'utf8'));
 const ts=(h)=>new Date(Date.now()+h*3600000).toISOString();
 await db.exec(`set role authenticated;select set_config('test.actor','${actor}',false)`);
 const command='select public.cl360_saas_agenda_offer_command($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) data';
 const run=async(app,offer,req,action,version,rest=[])=> (await db.query(command,[w,app,offer,req,action,version,...Array.from({length:9},(_,i)=>rest[i]??null)])).rows[0].data;
 const snap=async(app)=>(await db.query('select public.cl360_saas_agenda_offer_snapshot($1,$2) data',[w,app])).rows[0].data;
 const start=ts(4),end=ts(5),expires=ts(1),newSlots=[start,end,'phone',null,'America/Mexico_City',expires];
 const one=await run(a,o,uuid(21),'offer',null,newSlots); assert.equal(one.status,'offered');
 const duplicate=await run(a,o,uuid(21),'offer',null,newSlots);assert.equal(duplicate.recorded,false);
 await assert.rejects(run(a,o,uuid(21),'offer',null,[ts(6),ts(7),'phone',null,'America/Mexico_City',expires]),/agenda_request_unavailable/);
 await assert.rejects(run(a,o,uuid(22),'book',1),/agenda_transition_denied/);
 await assert.rejects(run(a,uuid(90),uuid(91),'offer',null,newSlots),/open_offer_exists/);
 const second=await run(a2,o2,uuid(23),'offer',null,newSlots);assert.equal(second.status,'offered');
 assert.equal((await run(a,o,uuid(24),'accept_manual',1)).status,'accepted');
 await assert.rejects(run(a,o,uuid(26),'book',1),/agenda_version_conflict/);
 assert.equal((await run(a,o,uuid(25),'book',2)).status,'scheduled');
 assert.equal((await run(a,o,uuid(25),'book',2)).recorded,false);
 assert.equal((await run(a2,o2,uuid(27),'accept_manual',1)).status,'accepted');
 await assert.rejects(run(a2,o2,uuid(28),'book',2),/interview_time_conflict/);
 assert.equal((await run(a,o,uuid(29),'confirm',3)).status,'confirmed');
 assert.equal((await run(a,o,uuid(30),'reminder_create',4,[null,null,null,null,null,null,null,null,ts(3)])).status,'confirmed');
 const reminders=async()=> (await db.query('select public.cl360_saas_agenda_reminder_snapshot($1) data',[w])).rows[0].data;assert.equal((await reminders()).total,1);
 let row=(await snap(a)).offers[0];assert.equal(row.canonical_status,'confirmed');assert.ok(row.reminder_due_at);assert.equal(row.reminder_completed_at,null);
 await assert.rejects(run(a,o,uuid(31),'reminder_create',5,[null,null,null,null,null,null,null,null,ts(2)]));
 assert.equal((await run(a,o,uuid(32),'reminder_complete',5)).status,'confirmed');
 assert.ok((await snap(a)).offers[0].reminder_completed_at);assert.equal((await reminders()).total,0);
 // New offer reprograms a real existing interview only after a new explicit acceptance.
 const res=uuid(50), future=[ts(7),ts(8),'video',null,'America/Mexico_City',expires,row.interview_id,row.interview_version];
 assert.equal((await run(a,res,uuid(51),'offer',null,future)).status,'offered');
 assert.equal((await run(a,res,uuid(52),'accept_manual',1)).status,'accepted');
 assert.equal((await run(a,res,uuid(53),'book',2)).status,'scheduled');
 assert.equal((await run(a,res,uuid(54),'confirm',3)).status,'confirmed');
 await run(a,res,uuid(55),'reminder_create',4,[null,null,null,null,null,null,null,null,ts(6)]);
 const newer=(await snap(a)).offers.find(x=>x.id===res);assert.equal(newer.interview_id,row.interview_id);assert.equal((await reminders()).total,1);
 // Canonical legacy path remains intact; its cancellation invalidates old pending reminder projection.
 await db.query('select public.cl360_saas_interview_command($1,$2,$3,$4,$5,$6,null,null,null,null)',[w,a,uuid(33),'cancel',newer.interview_id,newer.interview_version]);
 row=(await snap(a)).offers.find(x=>x.id===res);assert.equal(row.canonical_status,'cancelled');assert.equal(row.reminder_due_at,null);assert.equal((await reminders()).total,0);
 assert.equal((await db.query('select has_function_privilege($1,$2,$3) yes',['anon','public.cl360_saas_agenda_offer_snapshot(uuid,uuid)','execute'])).rows[0].yes,false);
 await db.exec(`select set_config('test.actor','${other}',false)`);await assert.rejects(snap(a),/agenda_unavailable/);await assert.rejects(run(a,o,uuid(34),'withdraw',6),/agenda_unavailable/);
 }finally{await db.close();}
});
