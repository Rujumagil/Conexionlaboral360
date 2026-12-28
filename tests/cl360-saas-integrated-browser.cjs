const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
async function routeArea(page,id){
 await page.evaluate(id=>{window.history.pushState(null,'','#'+id);window.dispatchEvent(new PopStateEvent('popstate'));},id);
 await page.locator('[data-work-area="'+id+'"]').waitFor();
}
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'..'),A='00000000-0000-0000-0000-00000000000a',B='00000000-0000-0000-0000-00000000000b';
const actor=n=>'10000000-0000-0000-0000-'+String(n).padStart(12,'0');
const flatten=p=>fs.readFileSync(p,'utf8').replace(/^\\set.*$/gm,'').replace(/^\\ir\s+(.+)$/gm,(_,r)=>flatten(path.resolve(path.dirname(p),r.trim())));
const steps=['interviews','calendar','followups','recruiter-kpis','andy-reminders','supervisor-report','thay-queue'];
const map={
 cl360_saas_freelance_interview_evidence:['p_workspace','p_application'],cl360_dossier_snapshot:['p_workspace','p_application'],
 cl360_dossier_publish_profile:['p_workspace','p_vacancy','p_expected_revision','p_keys','p_approve'],
 cl360_dossier_record:['p_workspace','p_application','p_expected_revision','p_key','p_expected_sequence','p_request','p_state','p_method','p_confirm'],
 cl360_saas_agenda_offer_snapshot:['p_workspace','p_application'],cl360_saas_agenda_reminder_snapshot:['p_workspace'],
 cl360_saas_agenda_offer_command:['p_workspace','p_application','p_request','p_offer','p_action','p_version','p_starts_at','p_ends_at','p_mode','p_location','p_timezone','p_expires_at','p_target','p_target_version','p_due_at'],
 cl360_saas_messenger_followup_review:['p_workspace'],cl360_saas_messenger_followup_propose:['p_workspace','p_conversation'],
 cl360_saas_cohort_report:['p_workspace','p_from','p_until'],cl360_saas_andy_operational_attention:['p_workspace'],cl360_saas_freelance_portfolio_report:['p_workspace','p_from','p_until'],

 cl360_saas_freelance_pipeline_catalog:['p_workspace'],cl360_saas_freelance_pipeline_v2:['p_workspace','p_vacancy','p_page'],cl360_saas_freelance_pipeline:['p_workspace','p_page'],cl360_saas_freelance_pipeline_command:['p_workspace','p_application','p_expected','p_request','p_command','p_milestone'],
 cl360_saas_thay_queue:['p_workspace','p_vacancy'],cl360_saas_my_workspaces:[],cl360_saas_supervisor_report:['p_workspace','p_anchor'],cl360_saas_my_vacancies:['p_workspace'],cl360_saas_recruiter_snapshot:['p_workspace'],cl360_saas_candidate_workbench:['p_workspace'],
 cl360_saas_create_linked_application:['p_workspace','p_request','p_name','p_phone','p_vacancy_id'],
 cl360_saas_advance_application:['p_workspace','p_application','p_version','p_stage'],
 cl360_saas_application_history:['p_workspace','p_application'],cl360_saas_current_intake_evidence:['p_workspace','p_application'],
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
(async()=>{const {PGlite}=await import(process.env.PGLITE_MODULE||'@electric-sql/pglite');const {pgcrypto}=await import('@electric-sql/pglite/contrib/pgcrypto');const db=new PGlite({extensions:{pgcrypto}});let browser;
try{
const base=flatten(path.join(root,'tests/cl360-saas-vacancies.sql')).split('set role authenticated;')[0];
// Install 1A–2B using real SQL and two synthetic companies; test an unrelated legacy sentinel.
await db.exec(base);
await db.exec("create table public.cl360_weekly_work_records(id text primary key, legacy_note text); insert into public.cl360_weekly_work_records values('legacy-sentinel','unchanged fixture');");
for(const step of steps)await db.exec(fs.readFileSync(path.join(root,'docs/cl360-saas-'+step+'.sql'),'utf8'));
await db.exec(fs.readFileSync(path.join(root,'docs/cl360-saas-candidate-workbench.candidate.sql'),'utf8'));
// Full newly integrated feature SQL against disposable canonical test DB, with synthetic bridge dependency tables.
await db.exec(fs.readFileSync(path.join(root,'tests/lab/cl360-closure-extra-fixture.sql'),'utf8'));
for(const file of ['cl360-eterni-freelance-public-listings.sql','cl360-eterni-freelance-web.sql','cl360-saas-current-intake-evidence.sql','cl360-saas-freelance-preinterview.sql','cl360-saas-freelance-preinterview-intake-revocation.sql','cl360-saas-dossier-checklist.sql','cl360-saas-agenda-verify-slots.sql','cl360-saas-agenda-offers.sql','cl360-saas-messenger-followup-review.sql'])await db.exec(fs.readFileSync(path.join(root,'docs',file),'utf8'));
await db.exec(fs.readFileSync(path.join(root,'docs/cl360-saas-freelance-pipeline.sql'),'utf8'));
await db.exec(fs.readFileSync(path.join(root,'docs/cl360-saas-freelance-pipeline-multi.sql'),'utf8'));
await db.exec(fs.readFileSync(path.join(root,'docs/cl360-saas-cohort-supervision.sql'),'utf8'));
await db.exec(fs.readFileSync(path.join(root,'docs/cl360-saas-faq-review-ledger.sql'),'utf8'));

let chain=Promise.resolve();
function rpc(uid,name,p={}){
 const task=chain.then(async()=>{
  if(!Object.hasOwn(map,name))throw Error('unlisted RPC '+name);
  const allKeys=map[name],required=name==='cl360_saas_agenda_offer_command'?allKeys.slice(0,6):allKeys;
  if(Object.keys(p).some(k=>!allKeys.includes(k))||required.some(k=>!Object.hasOwn(p,k)))throw Error('RPC args mismatch '+name+':'+Object.keys(p).join(','));
  const keys=allKeys.filter(k=>Object.hasOwn(p,k));
  try{await db.exec('set role authenticated;');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[uid]);const args=keys.map((k,i)=>k+' => $'+(i+1)).join(',');const r=await db.query('select public.'+name+'('+args+') as value',keys.map(k=>p[k]));return {data:r.rows[0].value,error:null};}
  catch(e){console.error('Fixture RPC error',name,e.code,e.message);return {data:null,error:{code:e.code,message:e.message}};}finally{await db.exec('reset role;');}
 });chain=task.catch(()=>{});return task;
}
async function as(uid,sql,params=[]){try{await db.exec('set role authenticated');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[uid]);return (await db.query(sql,params)).rows[0].value;}finally{await db.exec('reset role');}}
const vac=await as(actor(1),"select public.cl360_saas_create_vacancy($1,'E2E01','Vacante A QA','Zona A',2) value",[A]);
await as(actor(1),"select public.cl360_saas_set_vacancy_recruiter($1,$2,$3,true) value",[A,vac,actor(2)]);
await as(actor(1),"select public.cl360_saas_set_vacancy_recruiter($1,$2,$3,true) value",[A,vac,actor(6)]);
await db.query("insert into cl360_saas_private.freelance_pipeline_scope values($1,$2,$3,true,'Pipeline QA privado','Consultoría QA','Empresa QA',123,456,789)",[A,vac,actor(2)]);
const vacB=await as(actor(4),"select public.cl360_saas_create_vacancy($1,'E2E02','Vacante B QA','Zona B',2) value",[B]);
await as(actor(4),"select public.cl360_saas_set_vacancy_recruiter($1,$2,$3,true) value",[B,vacB,actor(5)]);
const executable=process.env.CHROME_PATH||['/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>fs.existsSync(p));browser=await chromium.launch({...(executable?{executablePath:executable}:{}),headless:true,args:['--no-sandbox']});
async function open(uid){const page=await browser.newPage({viewport:{width:1280,height:850},timezoneId:'America/Mexico_City'});await page.route(/^https?:\/\//,r=>r.abort());await page.route('https://cdn.jsdelivr.net/**',r=>r.fulfill({status:200,contentType:'application/javascript',body:''}));await page.exposeFunction('qaRpc',(name,p)=>rpc(uid,name,p));
 assert.match(uid,/^[0-9a-f-]{36}$/);await page.addInitScript({content:`(()=>{const session={user:{id:${JSON.stringify(uid)}}};window.qaAuthCalls=0;window.supabase={createClient:()=>({auth:{onAuthStateChange:()=>{},getSession:async()=>{window.qaAuthCalls++;return {data:{session},error:null};},signOut:async()=>({error:null})},rpc:(name,p={})=>window.qaRpc(name,p)})};})();`});
 const diagnostics=[];page.on('pageerror',e=>diagnostics.push('pageerror: '+e.message));page.on('console',m=>{if(m.type()==='error')diagnostics.push('console: '+m.text());});await page.goto(pathToFileURL(path.join(root,'saas/recruiter/index.html')).href);try{await page.getByText('Información autorizada actualizada.').waitFor();}catch(e){console.error('Initial recruiter load:',await page.locator('#status').textContent(),diagnostics,await page.evaluate(()=>({authCalls:window.qaAuthCalls??null,bridge:typeof window.qaRpc})));throw e;}return page;}
const page=await open(actor(2));
await page.getByRole('navigation',{name:'Menú de reclutamiento',exact:true}).waitFor();
assert.equal(await page.locator('#workbench-vacancy-count').textContent(),'1');
assert.equal(await page.locator('#workbench-first-step').isVisible(),true);
assert.equal(await page.locator('#workbench-pipeline-wrap').isVisible(),false);
await page.locator('#area-inicio a[href="#thay"]').click();
await page.getByText('Todavía no hay postulaciones por contactar para esta vacante.').waitFor();
assert.equal(await page.locator('[data-work-area]:visible').count(),1);
assert.equal(await page.locator('#create-form').isVisible(),false);
await page.locator('.rail-nav a[href="#vacantes"]').click();
assert.equal(await page.locator('#vacantes').isVisible(),true);
assert.equal(await page.locator('#area-inicio').isVisible(),false);
await page.locator('#workbench-vacancies-list').getByRole('link',{name:'Registrar candidato'}).click();
assert.equal(await page.locator('#vacancy').inputValue(),vac);
await page.waitForFunction(()=>document.querySelector('.rail-nav a[href="#candidatos"]').getAttribute('aria-current')==='location');
await page.setViewportSize({width:390,height:844});
await page.getByRole('navigation',{name:'Menú de reclutamiento móvil'}).waitFor();
assert.equal(await page.locator('.rail-nav').isVisible(),false);
assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'mobile horizontal overflow');
await page.setViewportSize({width:1280,height:850});
await page.locator('#person').fill('Persona A QA integrada');await page.locator('#vacancy').selectOption(vac);await page.getByRole('button',{name:'Registrar',exact:true}).click();await page.locator('#applications').getByText('Persona A QA integrada',{exact:true}).waitFor();const app=(await rpc(actor(2),'cl360_saas_recruiter_snapshot',{p_workspace:A})).data.applications[0].id;
await page.locator('[data-ops-context=candidatos] a[href="#pipeline-freelance"]').waitFor();
await routeArea(page,'pipeline-freelance');await page.locator('#freelance-pipeline').getByText('Persona A QA integrada',{exact:true}).waitFor();
assert.equal(await page.locator('.fp-card').count(),1);assert.equal(await page.getByLabel('Vacante del proceso').inputValue(),vac);
await page.getByRole('button',{name:'Confirmar Atracción y contacto',exact:true}).click();
await page.getByRole('button',{name:'Confirmar registro',exact:true}).click();
await page.locator('.fp-detail summary').getByText('1 de 17 pasos registrados',{exact:false}).waitFor();
await page.setViewportSize({width:390,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'pipeline mobile overflow');await page.setViewportSize({width:1280,height:850});
await routeArea(page,'candidatos');
assert.equal(await page.locator('#executive-pipeline button').count(),6);
assert.equal(await page.locator('#counts .executive-changed').count(),1);
const primary=(await rpc(actor(2),'cl360_saas_thay_queue',{p_workspace:A,p_vacancy:vac})).data;
assert.equal(primary.pending_total,1);
assert.equal(primary.entries[0].name,'Persona A QA integrada');
assert.equal(Object.hasOwn(primary.entries[0],'phone'),false);
assert.equal((await rpc(actor(2),'cl360_saas_thay_queue',{p_workspace:B,p_vacancy:vacB})).error.code,'42501');
assert.equal((await rpc(actor(5),'cl360_saas_thay_queue',{p_workspace:A,p_vacancy:vac})).error.code,'42501');
assert.equal((await rpc(actor(6),'cl360_saas_thay_queue',{p_workspace:A,p_vacancy:vac})).data.pending_total,0);
await routeArea(page,'inicio');await page.locator('#area-inicio a[href="#thay"]').click();
await page.locator('#thay-queue').getByText('Persona A QA integrada',{exact:true}).waitFor();
await routeArea(page,'candidatos');
await page.locator('#executive-vacancy').selectOption({index:1});
assert.match(await page.locator('#list-info').textContent(),/1 resultado · 1 de 1 postulaciones asignadas/);
await page.locator('#executive-stage').selectOption('closed');
await page.getByText('No hay postulaciones que coincidan.').waitFor();
await routeArea(page,'inicio');await page.locator('#executive-pipeline').getByRole('button',{name:'Nuevo 1',exact:true}).click();
await page.locator('#applications').getByText('Persona A QA integrada').waitFor();
assert.equal(await page.locator('#executive-stage').inputValue(),'new');
await page.locator('#applications summary').click();
const tracker=page.locator('#applications .cl360-tracker');await tracker.getByRole('list',{name:'Etapas y evidencia registrada'}).waitFor();
assert.equal(await tracker.locator('.tracker-step').count(),8);assert.equal(await tracker.locator('.tracker-verified').count(),1);
assert.equal(await tracker.locator('.tracker-pending').count(),7);
await page.setViewportSize({width:390,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'tracker mobile overflow');
await page.setViewportSize({width:1280,height:850});
await page.getByRole('button',{name:'Entrevistas',exact:true}).click();await page.getByText('No hay entrevistas registradas para esta postulación.').waitFor();
const dates=await page.evaluate(()=>{const f=d=>new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);return [2,3,4,5,6].map(n=>f(new Date(Date.now()+n*3600000)));});
await page.locator('#interview-start').fill(dates[0]);await page.locator('#interview-end').fill(dates[1]);await page.getByRole('button',{name:'Programar entrevista'}).click();await page.locator('.interview-card').waitFor();
await page.getByRole('button',{name:'Confirmar cita'}).click();await page.getByText('Confirmada (registro manual)',{exact:true}).waitFor();
await page.getByRole('button',{name:'Reprogramar'}).click();await page.locator('#interview-start').fill(dates[2]);await page.locator('#interview-end').fill(dates[3]);await page.getByRole('button',{name:'Guardar nueva fecha'}).click();await page.locator('#interview-events').getByText('Reprogramación',{exact:false}).waitFor();assert.equal(await page.locator('.interview-card').count(),1);
const interview=(await rpc(actor(2),'cl360_saas_interview_history',{p_workspace:A,p_application:app})).data.interviews[0];assert.equal(interview.version,3);
await page.locator('.rail-nav a[href="#agenda"]').click();
assert.equal(await page.locator('#calendar-body').isVisible(),true);assert.equal(await page.locator('#create-form').isVisible(),false);await page.locator('[data-calendar-view=day]').click();await page.locator('#calendar-date').fill(dates[2].slice(0,10));await page.locator('#calendar-date').dispatchEvent('change');await page.locator('.calendar-entry').first().waitFor();
await page.locator('[data-calendar-view=week]').click();await page.locator('.calendar-entry').first().waitFor();
await page.locator('[data-calendar-view=month]').click();await page.locator('.calendar-entry').first().waitFor();await page.locator('.calendar-entry').first().click();await page.locator('#interview-events').getByText('Reprogramación',{exact:false}).waitFor();

await routeArea(page,'candidatos');await page.getByRole('button',{name:'Actividad y seguimiento'}).click();await page.locator('#activity-list').getByText('Reprogramación',{exact:false}).waitFor();await page.locator('#follow-kind').selectOption('documents');await page.locator('#follow-due').fill(dates[4]);await page.getByRole('button',{name:'Crear seguimiento'}).click();await page.locator('.follow-card').waitFor();assert.equal(await page.locator('.follow-card').count(),1);
const pendingWork=(await rpc(actor(2),'cl360_saas_candidate_workbench',{p_workspace:A})).data.rows[0];assert.equal(pendingWork.id,app);const pendingTask=(await rpc(actor(2),'cl360_saas_followup_snapshot',{p_workspace:A,p_filter:'all',p_page:1,p_application:app})).data.followups[0];assert.equal(pendingWork.due_at,pendingTask.due_at);assert.equal(pendingWork.interview_at,interview.starts_at);
await routeArea(page,'prioridades');await page.getByRole('button',{name:'Abrir prioridades'}).click();await page.getByText('Desactivados. Actívalos',{exact:false}).waitFor();await page.getByRole('button',{name:'Activar recordatorios internos'}).click();await page.getByText('Entrevista próxima',{exact:true}).waitFor();await page.getByText('Seguimiento próximo',{exact:true}).waitFor();assert.equal(await page.locator('.andy-reminder-card').count(),2);
await routeArea(page,'reportes');await page.getByRole('button',{name:'Abrir indicadores'}).click();await page.getByText('Sin resultados',{exact:true}).waitFor();const text=await page.locator('#kpi-results').innerText();assert.match(text,/Entrevistas programadas\s+1/);assert.match(text,/Reprogramaciones\s+1/);
await routeArea(page,'seguimientos');page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Completar tarea'}).click();await page.locator('.follow-card').getByText('Completado',{exact:true}).waitFor();await page.waitForFunction(()=>document.querySelectorAll('.andy-reminder-card').length===1);
const workbench=(await rpc(actor(2),'cl360_saas_candidate_workbench',{p_workspace:A})).data;assert.equal(workbench.rows.length,1);assert.equal(workbench.rows[0].id,app);assert.equal(workbench.rows[0].due_at,null);assert.ok(workbench.rows[0].activity_at);assert.equal(Object.hasOwn(workbench.rows[0],'phone'),false);assert.equal((await rpc(actor(5),'cl360_saas_candidate_workbench',{p_workspace:A})).error.code,'42501');assert.equal((await rpc(actor(6),'cl360_saas_candidate_workbench',{p_workspace:A})).data.rows.length,0);
const after=(await rpc(actor(2),'cl360_saas_candidate_timeline',{p_workspace:A,p_application:app,p_page:1})).data;assert.ok(after.events.some(e=>e.action==='complete'));assert.ok(after.events.some(e=>e.action==='reschedule'));
await page.setViewportSize({width:390,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
const b=await open(actor(5));await routeArea(b,'pipeline-freelance');assert.equal(await b.locator('[data-ops-context=candidatos] a[href="#pipeline-freelance"]').isVisible(),false);assert.equal(await b.locator('#freelance-pipeline').isVisible(),false);await routeArea(b,'candidatos');assert.equal(await b.locator('#workspace option').count(),1);await b.getByText('No hay postulaciones que coincidan.').waitFor();assert.equal(await b.getByText('Persona A QA integrada',{exact:true}).count(),0);
await b.locator('#candidate-register-open').click();await b.locator('#person').fill('Persona B QA integrada');await b.locator('#vacancy').selectOption(vacB);await b.getByRole('button',{name:'Registrar',exact:true}).click();await b.locator('#applications').getByText('Persona B QA integrada',{exact:true}).waitFor();assert.equal(await page.locator('#applications').getByText('Persona B QA integrada',{exact:true}).count(),0);
await b.locator('#applications summary').click();await b.locator('#applications .cl360-tracker').getByText('Expediente de requisitos',{exact:true}).waitFor();
assert.equal(await b.locator('#applications .tracker-verified').count(),1);
await b.getByRole('button',{name:'Entrevistas',exact:true}).click();const proposals=b.getByRole('heading',{name:'Propuestas de entrevista',exact:true}).locator('..');await proposals.getByText('Propuestas autorizadas actualizadas.').waitFor();
const slots=await b.evaluate(()=>{const fmt=x=>new Date(x.getTime()-x.getTimezoneOffset()*60000).toISOString().slice(0,16);return [8,9].map(n=>fmt(new Date(Date.now()+n*3600000)))});
await proposals.getByLabel('Inicio',{exact:true}).fill(slots[0]);await proposals.getByLabel('Fin',{exact:true}).fill(slots[1]);await proposals.getByLabel('Confirmo que este horario está disponible para atender').check();await proposals.getByRole('button',{name:'Preparar oferta',exact:true}).click();
await proposals.getByText('Oferta preparada',{exact:true}).waitFor();
b.once('dialog',d=>d.accept());await proposals.getByRole('button',{name:'Registrar aceptación del candidato'}).click();await proposals.getByText('Aceptación registrada por reclutador',{exact:true}).waitFor();
b.once('dialog',d=>d.accept());await proposals.getByRole('button',{name:'Reservar cita',exact:true}).click();await proposals.getByText('Programada',{exact:true}).waitFor();
const appB=(await rpc(actor(5),'cl360_saas_recruiter_snapshot',{p_workspace:B})).data.applications[0].id;assert.equal((await rpc(actor(5),'cl360_saas_interview_history',{p_workspace:B,p_application:appB})).data.total,1);

await routeArea(b,'prioridades');await b.getByRole('button',{name:'Abrir prioridades'}).click();await b.getByText('Desactivados. Actívalos',{exact:false}).waitFor();

assert.equal((await rpc(actor(5),'cl360_saas_candidate_timeline',{p_workspace:A,p_application:app,p_page:1})).error.code,'42501');
assert.equal((await rpc(actor(6),'cl360_saas_interview_history',{p_workspace:A,p_application:app})).error.code,'42501');
await as(actor(1),"select public.cl360_saas_reassign_application($1,$2,1,$3) value",[A,app,actor(6)]);
assert.equal((await rpc(actor(2),'cl360_saas_interview_history',{p_workspace:A,p_application:app})).error.code,'42501');assert.equal((await rpc(actor(6),'cl360_saas_interview_history',{p_workspace:A,p_application:app})).data.total,1);
assert.equal((await rpc(actor(2),'cl360_saas_andy_reminders',{p_workspace:A,p_page:1})).data.total,0);
const c=await open(actor(6));await routeArea(c,'candidatos');await c.locator('#applications').getByText('Persona A QA integrada',{exact:true}).waitFor();
for(const [stage,label] of [['contacted','Contactado'],['evaluation','Evaluación'],['hired','Contratado']]){await c.locator('#applications summary').click();await c.locator('#applications select').selectOption(stage);if(stage==='hired')c.once('dialog',d=>d.accept());await c.getByRole('button',{name:'Cambiar etapa'}).click();const stageCell=c.locator('#applications td.candidate-badge[data-stage="'+stage+'"]');await stageCell.waitFor();assert.equal(await stageCell.count(),1);assert.equal(await stageCell.innerText(),label);}
const hired=(await rpc(actor(6),'cl360_saas_recruiter_kpis',{p_workspace:A,p_anchor:new Date().toISOString().slice(0,10),p_period:'month',p_zone:'UTC'})).data;assert.equal(hired.applications.hires,1);assert.equal(hired.interviews.scheduled,0);

const historical=(await rpc(actor(2),'cl360_saas_recruiter_kpis',{p_workspace:A,p_anchor:new Date().toISOString().slice(0,10),p_period:'month',p_zone:'UTC'})).data;assert.equal(historical.interviews.scheduled,1);assert.equal(historical.followups.completed,1);assert.equal(historical.applications.hires,0);
if(await page.locator('#mobile-more summary').isVisible()&&!await page.locator('#mobile-more').evaluate(n=>n.open))await page.locator('#mobile-more summary').click();await page.getByRole('button',{name:'Cerrar sesión'}).click();await page.getByRole('button',{name:'Iniciar sesión'}).waitFor();assert.equal(await page.locator('#applications tr').count(),0);
await db.exec("update public.organizations set status='inactive' where id='00000000-0000-0000-0001-00000000000a'");assert.equal((await rpc(actor(6),'cl360_saas_recruiter_snapshot',{p_workspace:A})).error.code,'42501');
await db.exec("update public.organizations set status='active' where id='00000000-0000-0000-0001-00000000000a'");
// Three recruiters and an explicitly activated supervisor in A.
for(const [n,role] of [[7,'supervisor'],[8,'recruiter']]){
 await db.query("insert into auth.users values($1,$2,now())",[actor(n),'qa'+n+'@example.invalid']);
 await db.query("insert into public.profiles values($1,$2,null)",[actor(n),'Operador QA '+n]);
 await db.query("insert into public.workspace_members values($1,$2,'viewer','active')",[A,actor(n)]);
 await db.query("insert into public.cl360_saas_memberships(workspace_id,user_id,role,status) values($1,$2,$3,'active')",[A,actor(n),role]);
}
const anchor=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
assert.equal((await rpc(actor(7),'cl360_saas_recruiter_snapshot',{p_workspace:A})).error.code,'42501');
assert.equal((await rpc(actor(7),'cl360_saas_supervisor_report',{p_workspace:A,p_anchor:anchor})).error.code,'42501');
await db.query('insert into public.cl360_saas_supervisor_activation values($1,$2,true)',[A,actor(7)]);
await as(actor(1),"select public.cl360_saas_set_vacancy_recruiter($1,$2,$3,true) value",[A,vac,actor(7)]);
assert.equal((await rpc(actor(2),'cl360_saas_supervisor_report',{p_workspace:A,p_anchor:anchor})).error.code,'42501');
assert.equal((await rpc(actor(7),'cl360_saas_supervisor_report',{p_workspace:B,p_anchor:anchor})).error.code,'42501');
assert.equal((await rpc(actor(7),'cl360_saas_application_history',{p_workspace:A,p_application:app})).error.code,'42501');
assert.equal((await rpc(actor(7),'cl360_saas_advance_application',{p_workspace:A,p_application:app,p_version:2,p_stage:'closed'})).error.code,'42501');
assert.equal((await rpc(actor(7),'cl360_saas_interview_history',{p_workspace:A,p_application:app})).error.code,'42501');
assert.equal((await as(actor(7),"select jsonb_array_length(public.cl360_saas_vacancy_snapshot($1)->'applications') value",[A])),0);
const sup=await open(actor(7));await sup.evaluate(()=>{window.history.pushState(null,'','#conversaciones');window.dispatchEvent(new PopStateEvent('popstate'));});await sup.locator('[data-work-area=inicio]').waitFor();assert.equal(await sup.locator('[data-work-area=conversaciones]').isVisible(),false);await routeArea(sup,'candidatos');
await sup.locator('#candidate-register-open').click();await sup.locator('#person').fill('Solo del Supervisor QA');
await sup.locator('#phone').fill('5550100117');await sup.locator('#vacancy').selectOption(vac);
await sup.getByRole('button',{name:'Registrar',exact:true}).click();await sup.locator('#applications').getByText('Solo del Supervisor QA').waitFor();
assert.doesNotMatch(await sup.locator('#applications').innerText(),/Persona [AB]/);
assert.equal(await b.locator('#supervisor-nav').isVisible(),false);
await sup.getByRole('button',{name:'Mi equipo',exact:true}).click();
await sup.getByText('3 reclutadores activos.',{exact:false}).waitFor();
assert.equal(await sup.locator('#content').isVisible(),false);
assert.equal(await sup.locator('#supervisor-rows tr').count(),6);
assert.equal(await sup.locator('#supervisor-cards article').count(),4);
assert.equal(await sup.locator('#supervisor-list button').count(),4);
await sup.locator('#supervisor-list').getByRole('button',{name:/Mi gestión como líder/}).click();
assert.equal(await sup.locator('#supervisor-detail-title').textContent(),'Mi gestión como líder');
assert.equal(await sup.locator('#supervisor-detail-metrics dt').count(),5);
await sup.getByText('Ver reporte completo y criterios',{exact:true}).click();
await sup.locator('#supervisor-rows tr').first().waitFor();

assert.doesNotMatch(await sup.locator('#supervisor-panel').innerText(),/Solo del Supervisor|Persona [AB]|5550100117|@example/);
assert.match(await sup.locator('#supervisor-rows').innerText(),/Equipo de reclutamiento[\s\S]*Mi gestión[\s\S]*Total del espacio/i);
await sup.getByText('Ver reporte completo y criterios',{exact:true}).click();
const report=(await rpc(actor(7),'cl360_saas_supervisor_report',{p_workspace:A,p_anchor:anchor})).data;
assert.equal(report.team.length,3);assert.ok(report.team.every(x=>x.target===null && x.effective_hires===null));assert.ok(!JSON.stringify(report).includes('recruiter_id'));
assert.equal(report.self.label,'Operador QA 7');
const historicalCut=(await rpc(actor(7),'cl360_saas_supervisor_report',{p_workspace:A,p_anchor:'2025-01-01'})).data;
assert.equal(historicalCut.start_date,'2024-12-30');assert.equal(historicalCut.end_date_exclusive,'2025-01-05');
assert.ok(historicalCut.team.every(x=>x.captured===0 && x.approved===null));
if(new Date(anchor+'T12:00:00Z').getUTCDay()!==0){assert.equal(report.self.captured,1);assert.equal(report.team.reduce((n,r)=>n+r.captured,0),1);}
await sup.setViewportSize({width:390,height:844});assert(await sup.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
const dp=sup.waitForEvent('download');await sup.getByRole('button',{name:'Descargar Excel'}).click();const dl=await dp;
assert.match(dl.suggestedFilename(),/^CL360_corte_\d{4}-\d{2}-\d{2}\.xlsx$/);
const workbook=fs.readFileSync(await dl.path());assert.equal(workbook.readUInt32LE(0),0x04034b50);assert.doesNotMatch(workbook.toString('utf8'),/Solo del Supervisor QA|Persona A QA|5550100117|@example/);
if(process.env.CL360_REPORT_QA_XLSX)fs.writeFileSync(process.env.CL360_REPORT_QA_XLSX,workbook);
await sup.getByRole('button',{name:'Mi reclutamiento',exact:true}).click();await sup.locator('#applications').getByText('Solo del Supervisor QA').waitFor();
await sup.getByRole('button',{name:'Mi equipo',exact:true}).click();await sup.locator('#supervisor-cards article').first().waitFor();
await db.query('update public.cl360_saas_supervisor_activation set enabled=false where workspace_id=$1 and user_id=$2',[A,actor(7)]);
await sup.getByRole('button',{name:'Descargar Excel'}).click();await sup.getByText('No se pudo verificar tu acceso o consultar la semana.',{exact:false}).waitFor();
assert.equal(await sup.locator('#supervisor-rows tr').count(),0);assert.equal(await sup.locator('#supervisor-cards article').count(),0);assert.equal(await sup.locator('#supervisor-list button').count(),0);assert.equal(await sup.locator('#supervisor-export').isDisabled(),true);
assert.equal((await rpc(actor(7),'cl360_saas_recruiter_snapshot',{p_workspace:A})).error.code,'42501');
assert.equal((await db.query("select has_function_privilege('anon','public.cl360_saas_supervisor_report(uuid,date)','EXECUTE') x")).rows[0].x,false);
console.log('PASS: Supervisor opted in, three staff, aggregate only, own workspace, cross-tenant denial, revocation before export and Excel');
const countSql="select (select count(*) from public.cl360_saas_applications) apps,(select count(*) from public.cl360_saas_interview_events) interview_events,(select count(*) from public.cl360_saas_followup_events) followup_events,(select count(*) from public.cl360_saas_andy_reminder_consent_events) consent_events,(select legacy_note from public.cl360_weekly_work_records where id='legacy-sentinel') legacy";
const before=(await db.query(countSql)).rows[0];for(const step of steps)await db.exec(fs.readFileSync(path.join(root,'docs/cl360-saas-'+step+'.sql'),'utf8'));assert.deepEqual((await db.query(countSql)).rows[0],before);
console.log('PASS: Chromium to real local SQL: register, schedule, confirm, reschedule, day/week/month calendar, followup, ANDY consent, KPI, completion, history, multi-company denial, reassignment, hire attribution, organization suspension, logout, mobile, idempotent installation and unchanged legacy sentinel');
console.log(JSON.stringify(before));
}finally{if(browser)await browser.close();await db.close()}})().catch(e=>{console.error(e);process.exit(1)});


