const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
async function routeArea(page,id){
 await page.evaluate(id=>{window.history.pushState(null,'','#'+id);window.dispatchEvent(new PopStateEvent('popstate'));},id);
 await page.locator('[data-work-area="'+id+'"]').waitFor();
}
let lib;try{lib=require('playwright-core')}catch{lib=require('playwright')}
(async()=>{const executable=process.env.CHROME_PATH||['/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>fs.existsSync(p));const browser=await lib.chromium.launch({...(executable?{executablePath:executable}:{}),headless:true,args:['--no-sandbox']});try{
const page=await browser.newPage({viewport:{width:1200,height:850}});
await page.route('https://cdn.jsdelivr.net/**',r=>r.fulfill({status:200,contentType:'application/javascript',body:''}));
await page.addInitScript(()=>{const rows={a:[],b:[]};const events={};const session={user:{id:'test-user'}};window.supabase={createClient:()=>({auth:{onAuthStateChange:()=>{},getSession:async()=>({data:{session}}),signOut:async()=>({error:null})},rpc:async(name,p)=>{if(name==='cl360_saas_my_workspaces')return{data:[{id:'a',organization:'A',name:'Equipo',role:'recruiter'},{id:'b',organization:'B',name:'Equipo',role:'recruiter'},{id:'c',organization:'C',name:'Equipo',role:'admin'}]};if(name==='cl360_saas_recruiter_snapshot'){const list=rows[p.p_workspace];const counts={};for(const r of list)counts[r.stage]=(counts[r.stage]||0)+1;return {data:{workspace_id:p.p_workspace,total:list.length,counts,applications:list}};}if(name==='cl360_saas_my_vacancies')return{data:p.p_workspace==='a'?[{id:'v1',code:'G1',title:'Guardia',location:'Zapopan'}]:[]};if(name==='cl360_saas_create_linked_application'){const r={id:p.p_request,full_name:p.p_name,phone:p.p_phone,vacancy_label:p.p_vacancy_id==='v1'?'Guardia':'ERROR',stage:'new',version:1};rows[p.p_workspace].push(r);events[r.id]=[{after_stage:'new',occurred_at:'2026-01-01T00:00:00Z'}];return{data:{id:r.id,created:true}};}if(name==='cl360_saas_advance_application'){const r=rows[p.p_workspace].find(x=>x.id===p.p_application);events[r.id].unshift({before_stage:r.stage,after_stage:p.p_stage,occurred_at:'2026-01-01T01:00:00Z'});r.stage=p.p_stage;r.version++;return{data:{id:r.id}};}if(name==='cl360_saas_application_history')return{data:events[p.p_application]};return{error:true};}})};});
await page.goto(pathToFileURL(path.resolve(__dirname,'../saas/recruiter/index.html')).href);
await routeArea(page,'candidatos');await page.getByRole('button',{name:'Registrar',exact:true}).waitFor();
assert.equal(await page.locator('#workspace option').count(),2);
await page.locator('#person').fill('<img src=x onerror=alert(1)>');await page.locator('#phone').fill('3312345678');await page.locator('#vacancy').selectOption('v1');await page.getByRole('button',{name:'Registrar',exact:true}).click();
await page.getByRole('button',{name:'Cambiar etapa'}).waitFor();assert.equal(await page.locator('#applications img').count(),0);
await page.getByRole('button',{name:'Cambiar etapa'}).click();await page.locator('#applications td').getByText('Contactado',{exact:true}).waitFor();
await page.getByRole('button',{name:'Historial',exact:true}).click();await page.locator('#events').getByText('Nuevo → Contactado',{exact:false}).waitFor();
await page.locator('#workspace').selectOption('b');await page.getByText('No hay postulaciones que coincidan.').waitFor();assert.equal(await page.locator('#history').isVisible(),false);assert(await page.getByRole('button',{name:'Registrar',exact:true}).isDisabled());assert.equal(await page.locator('#vacancy option').count(),0);
await page.setViewportSize({width:390,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
await page.getByRole('button',{name:'Cerrar sesión'}).click();await page.getByRole('button',{name:'Iniciar sesión'}).waitFor();assert.equal(await page.locator('#applications tr').count(),0);
console.log('PASS: create, transition, history, safe text, context isolation, mobile, signout');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
