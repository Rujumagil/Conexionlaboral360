const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
async function routeArea(page,id){
 await page.evaluate(id=>{window.history.pushState(null,'','#'+id);window.dispatchEvent(new PopStateEvent('popstate'));},id);
 await page.locator('[data-work-area="'+id+'"]').waitFor();
}
const {chromium}=require('playwright-core');
(async()=>{const executable=process.env.CHROME_PATH||['/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>fs.existsSync(p));const browser=await chromium.launch({...(executable?{executablePath:executable}:{}),headless:true,args:['--no-sandbox']});try{
const page=await browser.newPage({viewport:{width:1280,height:850},timezoneId:'America/Mexico_City'});
await page.route('https://cdn.jsdelivr.net/**',r=>r.fulfill({status:200,contentType:'application/javascript',body:''}));
await page.addInitScript(()=>{
 const apps={a:[{id:'app-a',full_name:'Persona A QA',vacancy_label:'Guardia QA',stage:'contacted',version:1}],b:[{id:'app-b',full_name:'Persona B QA',vacancy_label:'Operador QA',stage:'new',version:1}]};
 const f={a:[{id:'late',application_id:'app-a',full_name:'Persona A QA',vacancy_label:'Guardia QA',stage:'contacted',status:'pending',kind:'call',note:'Nota QA',version:1,due_at:new Date(Date.now()-3600000).toISOString(),overdue:true,outcome_at:null}],b:[]};
 const events={a:[{id:'e1',application_id:'app-a',source:'application',action:'stage',occurred_at:new Date().toISOString(),vacancy_label:'Guardia QA',before_state:{status:'new'},after_state:{status:'contacted'}}],b:[]};
 window.followCalls=[];window.delayFollow=false;window.badTimeline=false;const session={user:{id:'uid'}};
 window.supabase={createClient:()=>({auth:{onAuthStateChange:()=>{},getSession:async()=>({data:{session}}),signOut:async()=>({error:null})},rpc:async(name,p)=>{
 if(name==='cl360_saas_my_workspaces')return{data:[{id:'a',organization:'A',name:'Equipo',role:'recruiter'},{id:'b',organization:'B',name:'Equipo',role:'recruiter'}]};
 if(name==='cl360_saas_recruiter_snapshot')return{data:{workspace_id:p.p_workspace,total:1,counts:{},applications:apps[p.p_workspace]}};
 if(name==='cl360_saas_my_vacancies')return{data:[]};
 if(name==='cl360_saas_followup_snapshot'){const ws=p.p_workspace,app=p.p_application;if(window.delayFollow)await new Promise(r=>setTimeout(r,400));const rows=f[ws].filter(x=>!app||x.application_id===app),counts={pending:0,overdue:0,completed:0,cancelled:0};for(const r of rows){counts[r.status]++;if(r.overdue&&r.status==='pending')counts.overdue++;}
 const filtered=rows.filter(x=>p.p_filter==='all'||p.p_filter==='overdue'&&x.overdue&&x.status==='pending'||x.status===p.p_filter);
 return{data:{workspace_id:ws,application_id:app,filter:p.p_filter,page:p.p_page,page_size:200,total:filtered.length,counts,as_of:new Date().toISOString(),followups:filtered}};}
 if(name==='cl360_saas_candidate_timeline'){const ws=p.p_workspace;if(window.delayFollow)await new Promise(r=>setTimeout(r,400));return{data:{workspace_id:window.badTimeline?'wrong':ws,application_id:p.p_application,page:p.p_page,page_size:200,total:events[ws].length,events:events[ws]}};}
 if(name==='cl360_saas_followup_command'){window.followCalls.push({...p});const ws=p.p_workspace;let r,before=null;if(p.p_action==='create'){const app=apps[ws].find(x=>x.id===p.p_application);r={id:crypto.randomUUID(),application_id:app.id,full_name:app.full_name,vacancy_label:app.vacancy_label,stage:app.stage,status:'pending',kind:p.p_kind,note:p.p_note,version:1,due_at:p.p_due_at,overdue:false,outcome_at:null};f[ws].push(r);}else{r=f[ws].find(x=>x.id===p.p_followup);if(!r||r.version!==p.p_version)return{error:true};before={...r};r.version++;if(p.p_action==='reschedule')Object.assign(r,{due_at:p.p_due_at,kind:p.p_kind,note:p.p_note,overdue:false});else Object.assign(r,{status:p.p_action==='complete'?'completed':'cancelled',outcome_at:new Date().toISOString(),overdue:false});}
 events[ws].unshift({id:crypto.randomUUID(),application_id:r.application_id,vacancy_label:r.vacancy_label,source:'followup',action:p.p_action,occurred_at:new Date().toISOString(),before_state:before,after_state:{due_at:r.due_at,kind:r.kind,status:r.status}});return{data:{id:r.id,recorded:true,version:r.version,status:r.status}};}
 return{error:true};}})};
});
await page.goto(pathToFileURL(path.resolve(__dirname,'../saas/recruiter/index.html')).href);
await routeArea(page,'seguimientos');
await page.getByRole('button',{name:'Abrir seguimientos'}).click();await page.getByText('Vencido',{exact:true}).waitFor();
await page.locator('#follow-filter').selectOption('overdue');await page.locator('.follow-card').waitFor();
page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Completar tarea'}).click();await page.getByText('Sin seguimientos en este filtro.',{exact:true}).waitFor();
await routeArea(page,'candidatos');await page.getByRole('button',{name:'Actividad y seguimiento'}).click();await page.locator('#follow-context').getByText('Persona A QA',{exact:true}).waitFor();
await page.locator('#activity-list').getByText('Etapa · Nuevo → Contactado',{exact:false}).waitFor();
const dates=await page.evaluate(()=>{const d=new Date(Date.now()+3*86400000);const f=x=>new Date(x.getTime()-x.getTimezoneOffset()*60000).toISOString().slice(0,16);return [f(d),f(new Date(d.getTime()+86400000))];});
await page.locator('#follow-kind').selectOption('documents');await page.locator('#follow-due').fill(dates[0]);await page.locator('#follow-note').fill('<img src=x onerror=alert(1)>');await page.getByRole('button',{name:'Crear seguimiento'}).click();await page.locator('.follow-card').getByText('Persona A QA · Documentos',{exact:true}).waitFor();assert.equal(await page.locator('#follow-list img').count(),0);
await page.getByRole('button',{name:'Reprogramar tarea'}).click();await page.locator('#follow-due').fill(dates[1]);await page.getByRole('button',{name:'Guardar cambio'}).click();await page.locator('#activity-list').getByText('Reprogramación',{exact:false}).waitFor();
page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Cancelar tarea'}).click();await page.locator('.follow-card').getByText('Cancelado',{exact:true}).waitFor();
assert.equal(await page.evaluate(()=>window.followCalls.length),4);assert.ok((await page.evaluate(()=>window.followCalls[1].p_due_at)).endsWith('Z'));
await page.evaluate(()=>window.badTimeline=true);await page.getByRole('button',{name:'Actualizar'}).click();await routeArea(page,'candidatos');await page.getByRole('button',{name:'Actividad y seguimiento'}).click();await page.getByText('No se pudo verificar el acceso o cargar seguimientos.',{exact:false}).waitFor();assert.equal(await page.locator('.follow-card').count(),0);
await page.evaluate(()=>{window.badTimeline=false;window.delayFollow=true;});await routeArea(page,'candidatos');await page.getByRole('button',{name:'Actividad y seguimiento'}).click();await page.locator('#workspace').selectOption('b');await routeArea(page,'candidatos');await page.getByText('Persona B QA',{exact:true}).waitFor();await page.waitForTimeout(500);assert.equal(await page.locator('#follow-body').isVisible(),false);assert.equal(await page.locator('.follow-card').count(),0);
await routeArea(page,'seguimientos');await page.getByRole('button',{name:'Abrir seguimientos'}).click();await page.getByText('Sin seguimientos en este filtro.',{exact:true}).waitFor();
await page.setViewportSize({width:390,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));if(await page.locator('#mobile-more summary').isVisible()&&!await page.locator('#mobile-more').evaluate(n=>n.open))await page.locator('#mobile-more summary').click();await page.getByRole('button',{name:'Cerrar sesión'}).click();await page.getByRole('button',{name:'Iniciar sesión'}).waitFor();assert.equal(await page.locator('#follow-body').isVisible(),false);
console.log('PASS: overdue queue, completion, candidate timeline, create/reschedule/cancel, safe text, stale/foreign responses, mobile and logout (mock RPC)');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});

