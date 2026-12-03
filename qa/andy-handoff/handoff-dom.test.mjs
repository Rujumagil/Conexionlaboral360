import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {test} from 'node:test';
import {JSDOM} from 'jsdom';
import {PGlite} from '@electric-sql/pglite';

const checkout=fileURLToPath(new URL('../../',import.meta.url));
const workspace='c7ab2a78-08e0-4a29-8a3b-fadaf244002f';
const actor='dcc12000-0000-4000-8000-000000000002';
const chat='dcc12000-0000-4000-8000-000000000004';
const candidate='dcc12000-0000-4000-8000-000000000005';
const read=(root,path)=>readFile(join(root,path),'utf8');
async function waitUntil(predicate) {
 for(let i=0;i<100;i++){const x=predicate();if(x)return x;await delay(20);}
 assert.fail('The expected interface state did not appear');
}

test('Mensajes and the actual Agenda renderer display one synthetic interview only after human confirmation', async t=>{
 const db=new PGlite();
 t.after(()=>db.close());
 await db.exec(await readFile(new URL('./handoff-dom-schema.sql',import.meta.url),'utf8'));
 for(const path of ['docs/cl360-messenger-control.sql','supabase/migrations/20261202205000_cl360_andy_handoff_outcome.sql']) await db.exec(await read(checkout,path));
 const query=async(q,p=[])=> (await db.query(q,p)).rows;
 await query('insert into auth.users values ($1)',[actor]);
 await query("insert into workspaces values ($1,'active')",[workspace]);
 await query("insert into workspace_members values ($1,$2,'manager','active')",[workspace,actor]);
 // A returning Messenger conversation has a linked expediente but no person currently in control.
 await query("insert into conversations(id,workspace_id,channel,status) values ($1,$2,'messenger','open')",[chat,workspace]);
 await query("insert into cl360_candidates(id,workspace_id,full_name,job_slug,stage,assigned_user_id,consent_at) values ($1,$2,'Candidata de prueba','vacante-qa','new',$3,now())",[candidate,workspace,actor]);
 await query("insert into cl360_messenger_candidate_links values ($1,$2,$3,$4)",[chat,workspace,candidate,actor]);
 await query("insert into cl360_messenger_handoff_pilot(conversation_id,actor_id,expires_at) values ($1,$2,now()+interval '1 hour')",[chat,actor]);

 const data=(d)=>({data:d,error:null});
 const recorded=[];
 const dbRpc=async (name,a={})=>{
  if(name==='cl360_messenger_pipeline') return data((await query('select id,assigned_user_id,status from conversations')).map(x=>({...x,candidate_id:candidate,last_message_at:new Date().toISOString()})));
  if(name==='cl360_messenger_inbox') return data([{direction:'incoming',body:'Quiero información de la vacante QA',created_at:new Date().toISOString()}]);
  if(name==='cl360_messenger_live_intake') return data(null);
  const paths={
   cl360_messenger_control:['select cl360_messenger_control($1,$2) value',['p_conversation','p_action']],
   cl360_messenger_handoff_outcome:['select cl360_messenger_handoff_outcome($1,$2,$3,$4,$5,$6) value',['p_conversation','p_outcome','p_next_at','p_confirm','p_expected_stage','p_expected_updated_at']],
  };
  assert.ok(Object.hasOwn(paths,name),`Unexpected RPC: ${name}`);
  const [statement,args]=paths[name];
  if(a.p_outcome) recorded.push([name,{...a}]);
  const row=await db.transaction(async tx=>{
   await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[actor]);
   await tx.exec('set local role authenticated');
   return (await tx.query(statement,args.map(k=>a[k]??null))).rows[0];
  });
  return data(row.value);
 };
 const tables=async table=>{
  if(table==='workspace_members')return data({role:'manager',status:'active'});
  if(table==='cl360_candidates')return data(await query('select * from cl360_candidates'));
  if(table==='cl360_jobs')return data([{slug:'vacante-qa',title:'Vacante QA',status:'active'}]);
  return data([]);
 };
 const dom=new JSDOM(await read(checkout,'mensajes/index.html'),{url:'http://qa.test/mensajes/?conversation='+chat,runScripts:'outside-only'});
 t.after(()=>dom.window.close());
 const w=dom.window;
 if(!w.HTMLDialogElement.prototype.showModal)w.HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};
 if(!w.HTMLDialogElement.prototype.close)w.HTMLDialogElement.prototype.close=function(){this.removeAttribute('open');this.dispatchEvent(new w.Event('close'));};
 w.supabase={createClient:()=>({
  auth:{getUser:async()=>data({user:{id:actor}})},
  from:(name)=>{const q={select:()=>q,eq:()=>q,order:()=>q,limit:()=>q,maybeSingle:()=>tables(name),then:(yes,no)=>tables(name).then(yes,no)};return q;},
  rpc:dbRpc,
 })};
 const button=(label)=>[...w.document.querySelectorAll('button')].find(b=>b.textContent.trim()===label);
 w.eval(await read(checkout,'mensajes/app.js'));
 const take=await waitUntil(()=>button('Tomar control humano'));
 assert.equal(button('Revisar resultado'),undefined);
 assert.equal((await query("select count(*)::int n from cl360_followups")).at(0).n,0);
 take.click();
 (await waitUntil(()=>button('Revisar resultado'))).click();
 const dialog=await waitUntil(()=>w.document.querySelector('dialog[open]'));
 assert.match(dialog.textContent,/Candidata de prueba/);
 const select=dialog.querySelector('select');
 select.value='interview';
 select.dispatchEvent(new w.Event('change'));
 const date=dialog.querySelector('input[type=datetime-local]');
 const target=new Date(Date.now()+86400000);
 date.value=new Date(target.getTime()-target.getTimezoneOffset()*60000).toISOString().slice(0,16);
 const submit=()=>dialog.querySelector('form').dispatchEvent(new w.Event('submit',{cancelable:true}));
 submit();
 assert.equal(recorded.length,0);
 dialog.querySelector('input[type=checkbox]').checked=true;
 submit();
 await waitUntil(()=>w.document.getElementById('reply-hint').textContent.includes('Entrevista confirmada en la Agenda'));
 assert.equal(recorded.length,1);
 await dbRpc(...recorded[0]);
 const followups=await query('select * from cl360_followups');
 assert.equal(followups.length,1);
 const agenda=new JSDOM('<main id="followups"></main>',{runScripts:'outside-only'});
 t.after(()=>agenda.window.close());
 agenda.window.followups=followups;
 agenda.window.candidates=await query('select * from cl360_candidates');
 agenda.window.user={id:actor};
 const crm=await read(checkout,'crm/app.js');
 const start=crm.indexOf('let agendaFilter="all",agendaKind="all",agendaOwner="all";');
 const end=crm.indexOf('async function renderDetail(',start);
 const helpersStart=crm.indexOf('function flyInsightsAt(');
 const helpersEnd=crm.indexOf('function historicalStats(',helpersStart);
 assert.ok(start>=0&&end>start&&helpersStart>=0&&helpersEnd>helpersStart);
 agenda.window.eval(`
  const $=id=>document.getElementById(id);
  ${crm.slice(helpersStart,helpersEnd)}
  const openCandidate=()=>{};
  ${crm.slice(start,end)}
  renderFollowups();
 `);
 const filter=agenda.window.document.querySelector('select[aria-label="Tipo de actividad"]');
 filter.value='interview';
 filter.dispatchEvent(new agenda.window.Event('change'));
 const rows=[...agenda.window.document.querySelectorAll('.fly-action-row')];
 assert.equal(rows.length,1);
 assert.match(rows[0].textContent,/Entrevista confirmada · Messenger.*Candidata de prueba/);
 assert.match(rows[0].textContent,/Entrevista · Mi tarea/);
});
