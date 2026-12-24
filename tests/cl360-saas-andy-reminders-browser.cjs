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
 const prefs={a:{enabled:false,version:0},b:{enabled:false,version:0}};window.andyCalls=[];window.andyDelay=false;window.andyBad=false;const session={user:{id:'uid'}};
 window.supabase={createClient:()=>({auth:{onAuthStateChange:()=>{},getSession:async()=>({data:{session}}),signOut:async()=>({error:null})},rpc:async(name,p)=>{
 if(name==='cl360_saas_my_workspaces')return{data:[{id:'a',organization:'A',name:'Equipo',role:'recruiter'},{id:'b',organization:'B',name:'Equipo',role:'recruiter'}]};
 if(name==='cl360_saas_recruiter_snapshot')return{data:{workspace_id:p.p_workspace,total:0,counts:{},applications:[]}};
 if(name==='cl360_saas_my_vacancies')return{data:[]};
 if(name==='cl360_saas_andy_reminders'){const ws=p.p_workspace,conf={...prefs[ws]};if(window.andyDelay)await new Promise(r=>setTimeout(r,400));const reminders=conf.enabled?[{source:'followup',id:'f',version:1,application_id:'app',vacancy_label:'Vacante QA <img src=x>',reason:'followup_overdue',action_at:new Date().toISOString()}]:[];return{data:{workspace_id:window.andyBad?'wrong':ws,recruiter_id:'uid',...conf,as_of:new Date().toISOString(),page:p.p_page,page_size:100,total:reminders.length,reminders}};}
 if(name==='cl360_saas_andy_reminder_consent'){window.andyCalls.push({...p});const ws=p.p_workspace;const conf=prefs[ws];if(p.p_version!==conf.version)return{error:true};conf.enabled=p.p_enabled;conf.version++;return{data:{workspace_id:ws,recruiter_id:'uid',...conf,recorded:true}};}
 if(name==='cl360_saas_followup_snapshot')return{data:{workspace_id:p.p_workspace,application_id:p.p_application,filter:p.p_filter,page:p.p_page,page_size:200,total:0,counts:{pending:0,overdue:0,completed:0,cancelled:0},as_of:new Date().toISOString(),followups:[]}};
 return{error:true};}})};
});
await page.goto(pathToFileURL(path.resolve(__dirname,'../saas/recruiter/index.html')).href);
await routeArea(page,'prioridades');
await page.getByRole('button',{name:'Abrir prioridades'}).click();await page.getByText('Desactivados. Actívalos',{exact:false}).waitFor();assert.equal(await page.locator('.andy-reminder-card').count(),0);
await page.getByRole('button',{name:'Activar recordatorios internos'}).click();await page.getByText('Seguimiento vencido',{exact:true}).waitFor();assert.equal(await page.locator('.andy-reminder-card img').count(),0);
await page.locator('.andy-reminder-card').getByRole('button',{name:'Abrir seguimientos'}).click();await page.getByText('Sin seguimientos en este filtro.',{exact:true}).waitFor();
await routeArea(page,'prioridades');await page.getByRole('button',{name:'Desactivar recordatorios'}).click();await page.getByText('Desactivados. Actívalos',{exact:false}).waitFor();assert.equal(await page.locator('.andy-reminder-card').count(),0);
await page.getByRole('button',{name:'Activar recordatorios internos'}).click();await page.getByText('Seguimiento vencido',{exact:true}).waitFor();
await page.evaluate(()=>window.andyBad=true);await page.getByRole('button',{name:'Actualizar prioridades'}).click();await page.getByText('No se pudo verificar tu consentimiento',{exact:false}).waitFor();assert.equal(await page.locator('.andy-reminder-card').count(),0);
await page.evaluate(()=>{window.andyBad=false;window.andyDelay=true;});await page.getByRole('button',{name:'Actualizar prioridades'}).click();await page.locator('#workspace').selectOption('b');await page.waitForTimeout(500);assert.equal(await page.locator('#andy-reminder-body').isVisible(),false);assert.equal(await page.locator('.andy-reminder-card').count(),0);
await page.getByRole('button',{name:'Abrir prioridades'}).click();await page.getByText('Desactivados. Actívalos',{exact:false}).waitFor();assert.equal(await page.evaluate(()=>window.andyCalls.length),3);
await page.setViewportSize({width:390,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));if(await page.locator('#mobile-more summary').isVisible()&&!await page.locator('#mobile-more').evaluate(n=>n.open))await page.locator('#mobile-more summary').click();await page.getByRole('button',{name:'Cerrar sesión'}).click();await page.getByRole('button',{name:'Iniciar sesión'}).waitFor();assert.equal(await page.locator('#andy-reminder-body').isVisible(),false);
console.log('PASS: opt-in/off, internal reminders, safe text, existing followup navigation, foreign/stale responses, independent workspace, mobile and logout (mock RPC)');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});

