const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
async function routeArea(page,id){
 await page.evaluate(id=>{window.history.pushState(null,'','#'+id);window.dispatchEvent(new PopStateEvent('popstate'));},id);
 await page.locator('[data-work-area="'+id+'"]').waitFor();
}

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
  const keys=map[name];if(Object.keys(p).some(k=>!keys.includes(k))||keys.some(k=>!Object.hasOwn(p,k)))throw Error('RPC args mismatch '+name+':'+Object.keys(p).join(','));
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

const cfg=await rpc(actor(2),'cl360_dossier_snapshot',{p_workspace:A,p_application:'10000000-0000-4000-9000-000000000004'});assert.ok(cfg.error);
const app=(await rpc(actor(2),'cl360_saas_create_linked_application',{p_workspace:A,p_request:'90000000-0000-4000-9000-000000000001',p_name:'Synthetic closure app',p_phone:null,p_vacancy_id:vac})).data.id;
const snapshots=[
 ['cl360_saas_freelance_interview_evidence',{p_workspace:A,p_application:app}],
 ['cl360_dossier_snapshot',{p_workspace:A,p_application:app}],
 ['cl360_saas_agenda_offer_snapshot',{p_workspace:A,p_application:app}],
 ['cl360_saas_agenda_reminder_snapshot',{p_workspace:A}],
 ['cl360_saas_messenger_followup_review',{p_workspace:A}],
 ['cl360_saas_cohort_report',{p_workspace:A,p_from:'2026-12-01',p_until:'2027-01-01'}],
 ['cl360_saas_andy_operational_attention',{p_workspace:A}],
 ['cl360_saas_freelance_portfolio_report',{p_workspace:A,p_from:'2026-12-01',p_until:'2027-01-01'}]];
for(const [name,args] of snapshots){const d=await rpc(actor(2),name,args);assert.equal(d.error,null,name);assert.ok(d.data!==undefined,name);console.log('PASS combined',name);}
assert.equal((await db.query('select enabled from cl360_saas_private.freelance_interview_gate')).rows[0].enabled,false);
console.log('PASS combined canonical installation, eight new readers, F3 gate closed');
}finally{await db.close()}})().catch(e=>{console.error(e);process.exit(1)})
