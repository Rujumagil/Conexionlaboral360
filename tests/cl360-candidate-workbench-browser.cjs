const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright-core');
const root=path.resolve(__dirname,'..'),GC='055b611b-aefe-4f3b-a80e-74042f7ff166',ACTOR='757925c7-5dc1-4a29-bdd8-f96e5d2dda0e',OTHER='10000000-0000-0000-0000-000000000099';
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',args:['--no-sandbox']});try{
fs.mkdirSync('test-results/candidate-workbench',{recursive:true});
for(const width of [1440,390]){
 const p=await browser.newPage({viewport:{width,height:940},timezoneId:'America/Mexico_City'});
 await p.route(/^https?:\/\//,r=>r.abort());await p.route('https://cdn.jsdelivr.net/**',r=>r.fulfill({status:200,contentType:'application/javascript',body:''}));
 await p.addInitScript(({GC,ACTOR,OTHER})=>{window.qaCount=11;window.qaCalls=[];let session={user:{id:ACTOR}};
 const now='2026-12-23T16:00:00Z';const make=(ws,i)=>({id:ws+'-'+i,full_name:ws===GC?'Candidato QA '+String(i+1).padStart(2,'0'):'Otro equipo QA',phone:null,vacancy_label:i%2?'Guardia · Miravalle':'Guardia · Parián',stage:['contacted','new','interview','hired','closed','evaluation'][i%6],version:1,updated_at:'2026-12-22T16:00:00Z'});
 window.supabase={createClient:()=>({auth:{onAuthStateChange(){},getSession:async()=>({data:{session}}),signOut:async()=>({error:null})},rpc:async(name,a={})=>{
  qaCalls.push({name,workspace:a.p_workspace});const ws=a.p_workspace;const rows=Array.from({length:ws===GC?qaCount:1},(_,i)=>make(ws,i));
  if(name==='cl360_saas_my_workspaces')return{data:[{id:GC,organization:'G&C QA',name:'Demostración',role:'recruiter'},{id:OTHER,organization:'Otro equipo',name:'QA',role:'recruiter'}]};
  if(name==='cl360_saas_recruiter_snapshot'){let counts={};for(const r of rows)counts[r.stage]=(counts[r.stage]||0)+1;return{data:{workspace_id:ws,total:rows.length,applications:rows,counts}};}
  if(name==='cl360_saas_my_vacancies')return{data:[{id:'vac',code:'QA',title:'Guardia QA',location:'Zapopan'}]};
  if(name==='cl360_saas_candidate_workbench')return{data:{workspace_id:ws,recruiter_id:ACTOR,as_of:now,rows:rows.map((r,i)=>({id:r.id,version:r.version,stage:r.stage,activity_at:now,due_at:i===0&&ws===GC?'2026-12-22T14:00:00Z':null,interview_at:i===2&&ws===GC?'2026-12-23T18:00:00Z':null}))}};
  if(name==='cl360_gc_my_legacy_work'&&ws===GC){const total=a.p_section==='weekly'?83:0;return{data:{workspace_id:GC,section:a.p_section,page:a.p_page,total,records:Array.from({length:Math.max(0,Math.min(50,total-(a.p_page-1)*50))},(_,i)=>{const x=(a.p_page-1)*50+i+1;return{full_name:'Histórico QA '+String(x).padStart(2,'0'),record_owner:x>26?'Reclutador 1 (anterior)':'Astrid (actual)',zone:'Zona QA',appointment_status:x%2?'attended':'no_show',hired:x===1?'SI':'NO',hired_on:x===1?'2026-12-14':null,week_start:'2026-12-14'}})}}};
  return{error:true};
 }})};
 },{GC,ACTOR,OTHER});
 await p.goto(pathToFileURL(path.join(root,'saas/recruiter/index.html')).href+'#candidatos');
 await p.getByText('Información autorizada actualizada.').waitFor();await p.getByText('Seguimiento vencido',{exact:true}).waitFor();
 const count=()=>p.locator('#applications tr[data-application]').count();
 assert.equal(await count(),5);assert.match(await p.locator('#applications tr').first().innerText(),/Candidato QA 01/);
 assert.equal(await p.locator('#candidate-register-body').isVisible(),false);await p.locator('#candidate-register-open').click();assert.equal(await p.locator('#create-form').isVisible(),true);await p.locator('#candidate-register-open').click();
 await p.locator('#candidate-next').click();assert.equal(await count(),5);await p.locator('#candidate-next').click();assert.equal(await count(),1);assert.match(await p.locator('#candidate-page-info').innerText(),/Página 3 de 3/);
 await p.locator('#search').fill('Parian');assert.match(await p.locator('#candidate-page-info').innerText(),/Página 1/);assert.equal(await count(),5);await p.locator('#search').fill('');await p.locator('[data-candidate-view=attention]').click();assert.ok(await count()>0);await p.locator('[data-candidate-view=hired]').click();assert.equal(await count(),2);await p.locator('[data-candidate-view=all]').click();
 const first=p.locator('#applications details').first();await first.locator('summary').press('Enter');assert.equal(await first.evaluate(e=>e.open),true);await p.waitForFunction(()=>document.querySelector('#applications summary').getAttribute('aria-expanded')==='true');
 await p.evaluate(()=>document.getElementById('status').textContent='Vista QA · candidatos ficticios');assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);await p.evaluate(()=>window.scrollTo(0,0));await p.screenshot({path:'test-results/candidate-workbench/current-'+width+'.png',fullPage:true});
 const old=p.locator('[data-legacy-work=candidatos] [data-section=weekly]');await old.getByText('Consultar 83 registros cargados').click();assert.equal(await old.locator('.legacy-compact-list>details').count(),5);
 for(let x=1;x<17;x++)await old.getByRole('button',{name:'Siguiente',exact:true}).click();assert.equal(await old.locator('.legacy-compact-list>details').count(),3);assert.match(await old.innerText(),/Página 17 de 17/);
 await old.getByPlaceholder('Nombre, zona o vacante').fill('Histórico QA 83');assert.equal(await old.locator('.legacy-compact-list>details').count(),1);await old.locator('.legacy-compact-list>details summary').click();assert.match(await old.innerText(),/no se cambia su responsable/);assert.equal(await old.getByRole('link',{name:'Abrir gestión anterior'}).count(),0);
 await old.getByPlaceholder('Nombre, zona o vacante').fill('');await p.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));await p.screenshot({path:'test-results/candidate-workbench/history-'+width+'.png',fullPage:true});
 for(const n of [0,1,5,6,11]){await p.evaluate(n=>qaCount=n,n);await p.locator('#refresh').click();await p.getByText('Información autorizada actualizada.').waitFor();assert.equal(await count(),Math.min(n,5));if(n===0){const previous=p.locator('[data-legacy-work=candidatos] [data-section=weekly]>details');await previous.waitFor();assert.equal(await previous.evaluate(e=>e.open),true);assert.equal(await previous.locator('.legacy-compact-list>details').count(),5);}if(n>5){await p.locator('#candidate-next').click();assert.equal(await count(),Math.min(n-5,5));}}
 await p.locator('#workspace').selectOption(OTHER);await p.getByText('Otro equipo QA',{exact:true}).waitFor();assert.equal(await p.locator('[data-legacy-work=candidatos]').isVisible(),false);assert.doesNotMatch(await p.locator('#applications').innerText(),/Candidato QA/);assert.equal(await count(),1);await p.getByRole('button',{name:'Cerrar sesión'}).click();await p.getByRole('button',{name:'Iniciar sesión'}).waitFor();assert.equal(await count(),0);assert.equal(await p.locator('[data-legacy-work=candidatos] .legacy-compact').count(),0);await p.close();
}
console.log('CL360 candidate center: pages 0/1/5/6/11/83, priority, filters, keyboard, history, isolation and desktop/mobile PASS');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exit(1)});
