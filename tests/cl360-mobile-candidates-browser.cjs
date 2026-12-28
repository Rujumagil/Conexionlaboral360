const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright-core');
const root=path.resolve(__dirname,'..'),GC='055b611b-aefe-4f3b-a80e-74042f7ff166',ACTOR='757925c7-5dc1-4a29-bdd8-f96e5d2dda0e',OTHER='10000000-0000-0000-0000-000000000099';
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',args:['--no-sandbox']});try{
fs.mkdirSync('test-results/mobile-candidates',{recursive:true});
for(const width of [320,390,412,1440]){
 const p=await browser.newPage({viewport:{width,height:844},timezoneId:'America/Mexico_City'});
 await p.route(/^https?:\/\//,r=>r.abort());await p.route('https://cdn.jsdelivr.net/**',r=>r.fulfill({status:200,contentType:'application/javascript',body:''}));
 await p.addInitScript(({GC,ACTOR,OTHER})=>{Object.defineProperty(navigator,'standalone',{value:true});window.qaCount=6;window.qaCalls=[];let session={user:{id:ACTOR}};
 const now='2026-12-23T16:00:00Z';const make=(ws,i)=>({id:(ws===GC?'10000000':'20000000')+'-0000-0000-0000-'+String(i+1).padStart(12,'0'),full_name:ws===GC?'Candidato QA '+String(i+1).padStart(2,'0'):'Otro equipo QA',phone:null,vacancy_label:i%2?'Guardia · Miravalle':'Guardia · Parián',stage:['contacted','new','interview','hired','closed','evaluation'][i%6],version:1,updated_at:'2026-12-22T16:00:00Z'});
 window.supabase={createClient:()=>({auth:{onAuthStateChange(){},getSession:async()=>({data:{session}}),signOut:async()=>({error:null})},rpc:async(name,a={})=>{
  qaCalls.push({name,workspace:a.p_workspace});const ws=a.p_workspace;const rows=Array.from({length:ws===GC?qaCount:1},(_,i)=>make(ws,i));
  if(name==='cl360_saas_my_workspaces')return{data:[{id:GC,organization:'CL360 QA',name:'Candidatos de demostración',role:'recruiter'},{id:OTHER,organization:'Otro equipo',name:'QA',role:'recruiter'}]};
  if(name==='cl360_saas_recruiter_snapshot'){let counts={};for(const r of rows)counts[r.stage]=(counts[r.stage]||0)+1;return{data:{workspace_id:ws,total:rows.length,applications:rows,counts}};}
  if(name==='cl360_saas_my_vacancies')return{data:[{id:'vac',code:'QA',title:'Guardia QA',location:'Zapopan'}]};
  if(name==='cl360_saas_candidate_workbench')return{data:{workspace_id:ws,recruiter_id:ACTOR,as_of:now,rows:rows.map((r,i)=>({id:r.id,version:r.version,stage:r.stage,activity_at:now,due_at:i===0&&ws===GC?'2026-12-22T14:00:00Z':null,interview_at:i===2&&ws===GC?'2026-12-23T18:00:00Z':null}))}};
  if(name==='unused_legacy_fixture'&&ws===GC){const total=a.p_section==='weekly'?83:0;return{data:{workspace_id:GC,section:a.p_section,page:a.p_page,total,records:Array.from({length:Math.max(0,Math.min(50,total-(a.p_page-1)*50))},(_,i)=>{const x=(a.p_page-1)*50+i+1;return{full_name:'Histórico QA '+String(x).padStart(2,'0'),record_owner:x>26?'Reclutador 1 (anterior)':'Astrid (actual)',zone:'Zona QA',appointment_status:x%2?'attended':'no_show',hired:x===1?'SI':'NO',hired_on:x===1?'2026-12-14':null,week_start:'2026-12-14'}})}}};
  if(name==='cl360_saas_current_intake_evidence')return{data:{application_id:a.p_application,sources:[{source:'web_freelance',received_at:now,recorded_at:now,notice_version:'qa',revoked_at:null}]}};
  if(name==='cl360_saas_freelance_interview_evidence')return{data:{application_id:a.p_application,preinterview:a.p_application.endsWith('000000000001')?{notice_version:'eterni-freelance-interview-v2',completed_at:now}:null}};
  if(name==='cl360_saas_application_history')return{data:[]};
  if(name==='cl360_saas_application_interviews')return{data:{workspace_id:ws,application_id:a.p_application,total:0,interviews:[]}};
  return{error:true};
 }})};
 },{GC,ACTOR,OTHER});
 await p.goto(pathToFileURL(path.join(root,'saas/recruiter/index.html')).href+'#candidatos');
 await p.getByText('Información autorizada actualizada.').waitFor();await p.getByText('Seguimiento vencido',{exact:true}).waitFor();
 const count=()=>p.locator('#applications tr[data-application]').count();
 assert.equal(await count(),5);assert.match(await p.locator('#applications tr').first().innerText(),/Candidato QA 01/);
 assert.equal(await p.locator('#candidate-register-body').isVisible(),false);await p.locator('#candidate-register-open').click();assert.equal(await p.locator('#create-form').isVisible(),true);await p.locator('#candidate-register-open').click();

 await p.waitForFunction(()=>document.querySelector('#applications tr[data-application] .progress-verified .cl360-progress-label')?.textContent==='Recepción web');
 const legend=p.locator('#candidate-color-legend');assert.equal(await legend.evaluate(e=>e.open),width>940);
 if(width<=940){await legend.locator('summary').click();assert.equal(await legend.evaluate(e=>e.open),true);await legend.locator('summary').click();
 const filters=p.locator('#candidate-filter-details');assert.equal(await filters.evaluate(e=>e.open),false);assert.equal(await p.locator('#executive-stage').isVisible(),false);await filters.locator('summary').click();assert.equal(await p.locator('#executive-stage').isVisible(),true);assert.equal(await p.evaluate(()=>document.querySelector('#search').getBoundingClientRect().top<document.querySelector('#executive-stage').getBoundingClientRect().top),true);await filters.locator('summary').click();
 await p.evaluate(()=>scrollTo(0,0));assert.equal(await p.evaluate(()=>document.querySelector('#applications').getBoundingClientRect().top<740),true); 
 }
 await p.evaluate(()=>document.getElementById('status').textContent='Demostración · datos ficticios');
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 await p.evaluate(()=>scrollTo(0,0));await p.screenshot({path:'test-results/mobile-candidates/top-'+width+'.png'});
 await p.locator('#applications tr[data-application]').first().evaluate(e=>e.scrollIntoView({block:'start'}));
 await p.screenshot({path:'test-results/mobile-candidates/cards-'+width+'.png'});
 const details=p.locator('#applications details').first();await details.locator('summary').click();await details.locator('.cl360-tracker .tracker-steps').waitFor();assert.equal(await details.evaluate(e=>e.open),true);assert.equal(await details.locator('.tracker-step').count(),8);await details.locator('[aria-label="Siguiente acción sugerida"]').waitFor();assert.equal(await details.locator('.tracker-next-title').count(),1);assert.equal(await details.locator('.tracker-next-action button').count(),0);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 await details.locator('summary').scrollIntoViewIfNeeded();await p.screenshot({path:'test-results/mobile-candidates/detail-'+width+'.png'});await details.locator('summary').click();
 await p.locator('#candidate-next').click();assert.equal(await count(),1);assert.match(await p.locator('#candidate-page-info').innerText(),/Página 2 de 2/);
 await p.locator('#search').fill('Parian');assert.equal(await count(),3);assert.match(await p.locator('#candidate-page-info').innerText(),/Página 1/);
 await p.locator('#search').fill('');await p.locator('[data-candidate-view=hired]').click();assert.equal(await count(),1);
 await p.locator('[data-candidate-view=all]').click();
 await p.locator('#workspace').selectOption(OTHER);await p.getByText('Otro equipo QA',{exact:true}).waitFor();assert.equal(await count(),1);assert.doesNotMatch(await p.locator('#applications').innerText(),/Candidato QA/);
 assert.equal(await p.evaluate(()=>qaCalls.some(x=>/advance_application|create_application|dossier_record|send/.test(x.name))),false);
 await p.close();
}
console.log('CL360 mobile candidates: 320/390/412/1440, real evidence dots, search, filters, pagination, dossier, isolation, no mutations PASS');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exit(1)});

