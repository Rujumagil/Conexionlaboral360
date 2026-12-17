const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'..'),A='00000000-0000-0000-0000-00000000000a',B='00000000-0000-0000-0000-00000000000b';
const actor=n=>'10000000-0000-0000-0000-'+String(n).padStart(12,'0');
const flatten=p=>fs.readFileSync(p,'utf8').replace(/^\\set.*$/gm,'').replace(/^\\ir\s+(.+)$/gm,(_,r)=>flatten(path.resolve(path.dirname(p),r.trim())));
const steps=['interviews','calendar','followups','recruiter-kpis','andy-reminders'];
const map={
 cl360_saas_my_workspaces:[],cl360_saas_my_vacancies:['p_workspace'],cl360_saas_recruiter_snapshot:['p_workspace'],
 cl360_saas_create_linked_application:['p_workspace','p_request','p_name','p_phone','p_vacancy_id'],
 cl360_saas_advance_application:['p_workspace','p_application','p_version','p_stage'],
 cl360_saas_application_history:['p_workspace','p_application'],
 cl360_saas_interview_command:['p_workspace','p_application','p_request','p_action','p_interview','p_version','p_starts_at','p_ends_at','p_mode','p_location'],
 cl360_saas_interview_history:['p_workspace','p_application'],
 cl360_saas_interview_calendar:['p_workspace','p_from','p_until','p_page'],
 cl360_saas_followup_command:['p_workspace','p_application','p_request','p_action','p_followup','p_version','p_due_at','p_kind','p_note'],
 cl360_saas_followup_snapshot:['p_workspace','p_filter','p_page','p_application'],
 cl360_saas_candidate_timeline:['p_workspace','p_application','p_page'],
 cl360_saas_recruiter_kpis:['p_workspace','p_anchor','p_period','p_zone'],
 cl360_saas_andy_reminders:['p_workspace','p_page'],
 cl360_saas_andy_reminder_consent:['p_workspace','p_enabled','p_version']
};
// Calls execute actual SQL under fixture authenticated role/session. Browser auth is synthetic;
// no Supabase HTTP, public credentials, production data, or external calls.
(async()=>{const {PGlite}=await import(process.env.PGLITE_MODULE||'@electric-sql/pglite');const db=new PGlite();let browser;
try{
const base=flatten(path.join(root,'tests/cl360-saas-vacancies.sql')).split('set role authenticated;')[0];
// Install 1A–2B using real SQL and two synthetic companies; test an unrelated legacy sentinel.
await db.exec(base);
await db.exec("create table public.cl360_weekly_work_records(id text primary key, legacy_note text); insert into public.cl360_weekly_work_records values('legacy-sentinel','unchanged fixture');");
for(const step of steps)await db.exec(fs.readFileSync(path.join(root,'docs/cl360-saas-'+step+'.sql'),'utf8'));
let chain=Promise.resolve();
function rpc(uid,name,p={}){
 const task=chain.then(async()=>{
  if(!Object.hasOwn(map,name))throw Error('unlisted RPC '+name);
  const keys=map[name];if(Object.keys(p).some(k=>!keys.includes(k))||keys.some(k=>!Object.hasOwn(p,k)))throw Error('RPC args mismatch '+name+':'+Object.keys(p).join(','));
  try{await db.exec('set role authenticated;');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[uid]);const args=keys.map((k,i)=>k+' => $'+(i+1)).join(',');const r=await db.query('select public.'+name+'('+args+') as value',keys.map(k=>p[k]));return {data:r.rows[0].value,error:null};}
  catch(e){return {data:null,error:{code:e.code,message:e.message}};}finally{await db.exec('reset role;');}
 });chain=task.catch(()=>{});return task;
}
async function as(uid,sql,params=[]){try{await db.exec('set role authenticated');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[uid]);return (await db.query(sql,params)).rows[0].value;}finally{await db.exec('reset role');}}
const vac=await as(actor(1),"select public.cl360_saas_create_vacancy($1,'E2E01','Vacante A QA','Zona A',2) value",[A]);
await as(actor(1),"select public.cl360_saas_set_vacancy_recruiter($1,$2,$3,true) value",[A,vac,actor(2)]);
await as(actor(1),"select public.cl360_saas_set_vacancy_recruiter($1,$2,$3,true) value",[A,vac,actor(6)]);
const vacB=await as(actor(4),"select public.cl360_saas_create_vacancy($1,'E2E02','Vacante B QA','Zona B',2) value",[B]);
await as(actor(4),"select public.cl360_saas_set_vacancy_recruiter($1,$2,$3,true) value",[B,vacB,actor(5)]);
const executable=process.env.CHROME_PATH||['/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>fs.existsSync(p));browser=await chromium.launch({...(executable?{executablePath:executable}:{}),headless:true,args:['--no-sandbox']});
async function open(uid){
 const page=await browser.newPage({viewport:{width:1280,height:850},timezoneId:'America/Mexico_City'});
 page.setDefaultTimeout(15000);
 const errors=[],rpcCalls=[],network=[];
 page.on('pageerror',e=>errors.push(e.message));
 // Stop the real Supabase library from replacing the synthetic auth bridge.
 // RegExp matches all HTTP(S) requests without depending on glob slash rules.
 await page.route(/^https?:\/\//,r=>{
  const url=new URL(r.request().url());
  network.push(url.hostname+url.pathname);
  return url.origin==='https://cdn.jsdelivr.net'&&url.pathname.includes('/@supabase/supabase-js@')
   ?r.fulfill({status:200,contentType:'application/javascript',body:'/* isolated QA bridge installed by addInitScript */'}):r.abort();
 });
 await page.exposeFunction('qaRpc',async(name,p)=>{try{const result=await rpc(uid,name,p);rpcCalls.push({name,code:result.error?.code||'ok'});return result;}catch(e){rpcCalls.push({name,code:e.code||'bridge_error'});throw e;}});
 await page.addInitScript(uid=>{
  const bridge={createClient:()=>({auth:{onAuthStateChange:()=>{},getSession:async()=>({data:{session:{user:{id:uid}}}}),signOut:async()=>({error:null})},rpc:(name,p={})=>window.qaRpc(name,p)})};
  Object.defineProperty(window,'supabase',{value:bridge,writable:false,configurable:false});
 },uid);
 await page.goto(pathToFileURL(path.join(root,'saas/recruiter/index.html')).href);
 try{await page.getByText('Información autorizada actualizada.').waitFor();}
 catch(e){console.error('Synthetic startup diagnostics',JSON.stringify({status:await page.locator('#status').textContent(),errors,rpcCalls,network}));throw e;}
 assert.ok(rpcCalls.some(x=>x.name==='cl360_saas_recruiter_snapshot'&&x.code==='ok'),'real SQL snapshot used');
 assert.ok(network.every(n=>n.startsWith('cdn.jsdelivr.net/')),'no calls to an external API');
 return page;
}
const page=await open(actor(2));
await page.locator('#person').fill('Persona A QA integrada');await page.locator('#vacancy').selectOption(vac);await page.getByRole('button',{name:'Registrar',exact:true}).click();await page.locator('#applications').getByText('Persona A QA integrada',{exact:true}).waitFor();const app=(await rpc(actor(2),'cl360_saas_recruiter_snapshot',{p_workspace:A})).data.applications[0].id;
await page.getByRole('button',{name:'Entrevistas',exact:true}).click();await page.getByText('No hay entrevistas registradas para esta postulación.').waitFor();
const dates=await page.evaluate(()=>{const f=d=>new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);return [2,3,4,5,6].map(n=>f(new Date(Date.now()+n*3600000)));});
await page.locator('#interview-start').fill(dates[0]);await page.locator('#interview-end').fill(dates[1]);await page.getByRole('button',{name:'Programar entrevista'}).click();await page.locator('.interview-card').waitFor();
await page.getByRole('button',{name:'Confirmar cita'}).click();await page.getByText('Confirmada (registro manual)',{exact:true}).waitFor();
await page.getByRole('button',{name:'Reprogramar'}).click();await page.locator('#interview-start').fill(dates[2]);await page.locator('#interview-end').fill(dates[3]);await page.getByRole('button',{name:'Guardar nueva fecha'}).click();await page.locator('#interview-events').getByText('Reprogramación',{exact:false}).waitFor();assert.equal(await page.locator('.interview-card').count(),1);
const interview=(await rpc(actor(2),'cl360_saas_interview_history',{p_workspace:A,p_application:app})).data.interviews[0];assert.equal(interview.version,3);
await page.getByRole('button',{name:'Abrir agenda'}).click();await page.locator('[data-calendar-view=day]').click();await page.locator('#calendar-date').fill(dates[2].slice(0,10));await page.locator('#calendar-date').dispatchEvent('change');await page.locator('.calendar-entry').first().waitFor();
await page.locator('[data-calendar-view=week]').click();await page.locator('.calendar-entry').first().waitFor();
await page.locator('[data-calendar-view=month]').click();await page.locator('.calendar-entry').first().waitFor();await page.locator('.calendar-entry').first().click();await page.locator('#interview-events').getByText('Reprogramación',{exact:false}).waitFor();

await page.getByRole('button',{name:'Actividad y seguimiento'}).click();await page.locator('#activity-list').getByText('Reprogramación',{exact:false}).waitFor();await page.locator('#follow-kind').selectOption('documents');await page.locator('#follow-due').fill(dates[4]);await page.getByRole('button',{name:'Crear seguimiento'}).click();await page.locator('.follow-card').waitFor();assert.equal(await page.locator('.follow-card').count(),1);
await page.getByRole('button',{name:'Abrir prioridades'}).click();await page.getByText('Desactivados. Actívalos',{exact:false}).waitFor();await page.getByRole('button',{name:'Activar recordatorios internos'}).click();await page.getByText('Entrevista próxima',{exact:true}).waitFor();await page.getByText('Seguimiento próximo',{exact:true}).waitFor();assert.equal(await page.locator('.andy-reminder-card').count(),2);
await page.getByRole('button',{name:'Abrir indicadores'}).click();await page.getByText('Sin resultados',{exact:true}).waitFor();const text=await page.locator('#kpi-results').innerText();assert.match(text,/Entrevistas programadas\s+1/);assert.match(text,/Reprogramaciones\s+1/);
page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Completar tarea'}).click();await page.locator('.follow-card').getByText('Completado',{exact:true}).waitFor();await page.waitForFunction(()=>document.querySelectorAll('.andy-reminder-card').length===1);
const after=(await rpc(actor(2),'cl360_saas_candidate_timeline',{p_workspace:A,p_application:app,p_page:1})).data;assert.ok(after.events.some(e=>e.action==='complete'));assert.ok(after.events.some(e=>e.action==='reschedule'));
await page.setViewportSize({width:390,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
const b=await open(actor(5));assert.equal(await b.locator('#workspace option').count(),1);await b.getByText('No hay postulaciones que coincidan.').waitFor();assert.equal(await b.getByText('Persona A QA integrada',{exact:true}).count(),0);
await b.locator('#person').fill('Persona B QA integrada');await b.locator('#vacancy').selectOption(vacB);await b.getByRole('button',{name:'Registrar',exact:true}).click();await b.locator('#applications').getByText('Persona B QA integrada',{exact:true}).waitFor();assert.equal(await page.locator('#applications').getByText('Persona B QA integrada',{exact:true}).count(),0);
await b.getByRole('button',{name:'Abrir prioridades'}).click();await b.getByText('Desactivados. Actívalos',{exact:false}).waitFor();

assert.equal((await rpc(actor(5),'cl360_saas_candidate_timeline',{p_workspace:A,p_application:app,p_page:1})).error.code,'42501');
assert.equal((await rpc(actor(6),'cl360_saas_interview_history',{p_workspace:A,p_application:app})).error.code,'42501');
await as(actor(1),"select public.cl360_saas_reassign_application($1,$2,1,$3) value",[A,app,actor(6)]);
assert.equal((await rpc(actor(2),'cl360_saas_interview_history',{p_workspace:A,p_application:app})).error.code,'42501');assert.equal((await rpc(actor(6),'cl360_saas_interview_history',{p_workspace:A,p_application:app})).data.total,1);
assert.equal((await rpc(actor(2),'cl360_saas_andy_reminders',{p_workspace:A,p_page:1})).data.total,0);
const c=await open(actor(6));await c.locator('#applications').getByText('Persona A QA integrada',{exact:true}).waitFor();
for(const [stage,label] of [['contacted','Contactado'],['evaluation','Evaluación'],['hired','Contratado']]){await c.locator('#applications select').selectOption(stage);if(stage==='hired')c.once('dialog',d=>d.accept());await c.getByRole('button',{name:'Cambiar etapa'}).click();await c.locator('#applications td').getByText(label,{exact:true}).waitFor();}
const hired=(await rpc(actor(6),'cl360_saas_recruiter_kpis',{p_workspace:A,p_anchor:new Date().toISOString().slice(0,10),p_period:'month',p_zone:'UTC'})).data;assert.equal(hired.applications.hires,1);assert.equal(hired.interviews.scheduled,0);

const historical=(await rpc(actor(2),'cl360_saas_recruiter_kpis',{p_workspace:A,p_anchor:new Date().toISOString().slice(0,10),p_period:'month',p_zone:'UTC'})).data;assert.equal(historical.interviews.scheduled,1);assert.equal(historical.followups.completed,1);assert.equal(historical.applications.hires,0);
await page.getByRole('button',{name:'Cerrar sesión'}).click();await page.getByRole('button',{name:'Iniciar sesión'}).waitFor();assert.equal(await page.locator('#applications tr').count(),0);
await db.exec("update public.organizations set status='inactive' where id='00000000-0000-0000-0001-00000000000a'");assert.equal((await rpc(actor(6),'cl360_saas_recruiter_snapshot',{p_workspace:A})).error.code,'42501');
await db.exec("update public.organizations set status='active' where id='00000000-0000-0000-0001-00000000000a'");
const countSql="select (select count(*) from public.cl360_saas_applications) apps,(select count(*) from public.cl360_saas_interview_events) interview_events,(select count(*) from public.cl360_saas_followup_events) followup_events,(select count(*) from public.cl360_saas_andy_reminder_consent_events) consent_events,(select legacy_note from public.cl360_weekly_work_records where id='legacy-sentinel') legacy";
const before=(await db.query(countSql)).rows[0];for(const step of steps)await db.exec(fs.readFileSync(path.join(root,'docs/cl360-saas-'+step+'.sql'),'utf8'));assert.deepEqual((await db.query(countSql)).rows[0],before);
console.log('PASS: Chromium to real local SQL: register, schedule, confirm, reschedule, day/week/month calendar, followup, ANDY consent, KPI, completion, history, multi-company denial, reassignment, hire attribution, organization suspension, logout, mobile, idempotent installation and unchanged legacy sentinel');
console.log(JSON.stringify(before));
}finally{if(browser)await browser.close();await db.close()}})().catch(e=>{console.error(e);process.exit(1)});
