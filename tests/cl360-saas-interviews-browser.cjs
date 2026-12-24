const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
async function routeArea(page,id){
 await page.evaluate(id=>{window.history.pushState(null,'','#'+id);window.dispatchEvent(new PopStateEvent('popstate'));},id);
 await page.locator('[data-work-area="'+id+'"]').waitFor();
}
const {chromium}=require('playwright-core');
(async()=>{const executable=process.env.CHROME_PATH||['/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>fs.existsSync(p));const browser=await chromium.launch({...(executable?{executablePath:executable}:{}),headless:true,args:['--no-sandbox']});try{
const page=await browser.newPage({viewport:{width:1200,height:850},timezoneId:'America/Mexico_City'});
await page.route('https://cdn.jsdelivr.net/**',r=>r.fulfill({status:200,contentType:'application/javascript',body:''}));
await page.addInitScript(()=>{
 const rows={a:[{id:'app-a',full_name:'Persona A QA',vacancy_label:'Guardia',stage:'contacted',version:1}],b:[{id:'app-b',full_name:'Persona B QA',vacancy_label:'Operador',stage:'new',version:1}]};
 const interviews={a:[],b:[]},events={a:[],b:[]},requests=new Map();window.testCalls=[];window.delayInterview=false;
 const session={user:{id:'test-user'}};
 window.supabase={createClient:()=>({auth:{onAuthStateChange:()=>{},getSession:async()=>({data:{session}}),signOut:async()=>({error:null})},rpc:async(name,p)=>{
 if(name==='cl360_saas_my_workspaces')return{data:[{id:'a',organization:'A',name:'Equipo',role:'recruiter'},{id:'b',organization:'B',name:'Equipo',role:'recruiter'}]};
 if(name==='cl360_saas_recruiter_snapshot')return{data:{workspace_id:p.p_workspace,total:1,counts:{new:1},applications:rows[p.p_workspace]}};
 if(name==='cl360_saas_my_vacancies')return{data:[]};
 if(name==='cl360_saas_interview_history'){const ws=p.p_workspace;if(window.delayInterview)await new Promise(r=>setTimeout(r,450));return{data:{workspace_id:ws,application_id:p.p_application,total:interviews[ws].length,event_total:events[ws].length,interviews:interviews[ws],events:events[ws]}}}
 if(name==='cl360_saas_interview_command'){
  window.testCalls.push({...p});const ws=p.p_workspace;if(requests.has(p.p_request))return{data:requests.get(p.p_request)};
  let item,before=null;if(p.p_action==='schedule'){item={id:crypto.randomUUID(),status:'scheduled',version:1,starts_at:p.p_starts_at,ends_at:p.p_ends_at,mode:p.p_mode,location:p.p_location};interviews[ws].push(item);}
  else{item=interviews[ws].find(x=>x.id===p.p_interview);if(!item||item.version!==p.p_version)return{error:true};before={...item};item.version++;
  if(p.p_action==='reschedule'){Object.assign(item,{status:'scheduled',starts_at:p.p_starts_at,ends_at:p.p_ends_at,mode:p.p_mode,location:p.p_location});}
  else item.status=({confirm:'confirmed',cancel:'cancelled',attend:'attended',no_show:'no_show'})[p.p_action];}
  events[ws].unshift({interview_id:item.id,version:item.version,action:p.p_action,occurred_at:new Date().toISOString(),before_state:before,after_state:{...item}});
  const result={id:item.id,version:item.version,status:item.status,recorded:true};requests.set(p.p_request,result);return{data:result};
 }
 return{error:true};
 }})};
});
await page.goto(pathToFileURL(path.resolve(__dirname,'../saas/recruiter/index.html')).href);
await routeArea(page,'candidatos');
if(!await page.locator('#applications details').getAttribute('open')){if(!await page.locator('#applications details').evaluate(e=>e.open))await page.locator('#applications summary').click();}await page.getByRole('button',{name:'Entrevistas',exact:true}).click();
await page.getByText('No hay entrevistas registradas para esta postulación.').waitFor();
const date=await page.evaluate(()=>{let d=new Date(Date.now()+3*86400000);d.setHours(10,0,0,0);const f=x=>new Date(x.getTime()-x.getTimezoneOffset()*60000).toISOString().slice(0,16);return [f(d),f(new Date(d.getTime()+3600000)),f(new Date(d.getTime()+86400000)),f(new Date(d.getTime()+90000000))]});
async function schedule(start,end,location){await page.locator('#interview-start').fill(start);await page.locator('#interview-end').fill(end);await page.locator('#interview-location').fill(location);await page.getByRole('button',{name:'Programar entrevista'}).click();}
await schedule(date[0],date[1],'<img src=x onerror=alert(1)>');
await page.locator('.interview-card').waitFor();assert.equal(await page.locator('#interview-list img').count(),0);
await page.getByRole('button',{name:'Confirmar cita'}).click();await page.getByText('Confirmada (registro manual)',{exact:true}).waitFor();
await page.getByRole('button',{name:'Reprogramar'}).click();await page.locator('#interview-start').fill(date[2]);await page.locator('#interview-end').fill(date[3]);await page.getByRole('button',{name:'Guardar nueva fecha'}).click();await page.getByText('Programada',{exact:true}).waitFor();
assert.equal(await page.locator('.interview-card').count(),1);assert.equal(await page.locator('#interview-events li').count(),3);await page.locator('#interview-events').getByText('Reprogramación',{exact:false}).waitFor();
await schedule(date[0],date[1],'Segunda cita QA');
await page.waitForFunction(()=>document.querySelectorAll('.interview-card').length===2);
assert.equal(await page.evaluate(()=>window.testCalls.length),4);
assert.equal(await page.evaluate(()=>window.testCalls[0].p_application),'app-a');
assert.ok((await page.evaluate(()=>window.testCalls[0].p_starts_at)).endsWith('Z'));
page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Cancelar cita'}).first().click();await page.getByText('Cancelada',{exact:true}).waitFor();
await page.setViewportSize({width:390,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
await page.getByRole('button',{name:'Cerrar',exact:true}).click();await page.evaluate(()=>window.delayInterview=true);
if(!await page.locator('#applications details').getAttribute('open')){if(!await page.locator('#applications details').evaluate(e=>e.open))await page.locator('#applications summary').click();}await page.getByRole('button',{name:'Entrevistas',exact:true}).click();await page.locator('#workspace').selectOption('b');
await page.getByText('Persona B QA',{exact:true}).waitFor();await page.waitForTimeout(550);
assert.equal(await page.locator('#interview-panel').isVisible(),false);assert.equal(await page.locator('#interview-list').innerText(),'');
if(!await page.locator('#applications details').getAttribute('open')){if(!await page.locator('#applications details').evaluate(e=>e.open))await page.locator('#applications summary').click();}await page.getByRole('button',{name:'Entrevistas',exact:true}).click();await page.getByText('No hay entrevistas registradas para esta postulación.').waitFor();
assert.equal(await page.locator('#interview-name').textContent(),'Persona B QA');
if(await page.locator('#mobile-more summary').isVisible()&&!await page.locator('#mobile-more').evaluate(n=>n.open))await page.locator('#mobile-more summary').click();await page.getByRole('button',{name:'Cerrar sesión'}).click();await page.getByRole('button',{name:'Iniciar sesión'}).waitFor();assert.equal(await page.locator('#interview-panel').isVisible(),false);
console.log('PASS: multiple appointments, confirmation, rescheduling history, cancel, safe text, timezone, mobile, stale workspace response and signout (mock RPC)');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});

