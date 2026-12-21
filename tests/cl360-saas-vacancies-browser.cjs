const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {chromium}=require('playwright-core');
(async()=>{const executable=['/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>fs.existsSync(p));const browser=await chromium.launch({...(executable?{executablePath:executable}:{}),headless:true,args:['--no-sandbox']});try{
const page=await browser.newPage({viewport:{width:1200,height:850}});page.on('dialog',d=>d.accept());
await page.route('https://cdn.jsdelivr.net/**',r=>r.fulfill({status:200,contentType:'application/javascript',body:''}));
await page.addInitScript(()=>{let vacancies=[],apps=[],publication=null;const recruiters=[{id:'r1',name:'Reclutador A',assigned:1,hired:0},{id:'r2',name:'Reclutador B',assigned:0,hired:0}];window.supabase={createClient:()=>({auth:{onAuthStateChange:()=>{},getSession:async()=>({data:{session:{user:{id:'u1'}}}}),signOut:async()=>({error:null})},rpc:async(n,p)=>{if(n==='cl360_saas_my_workspaces')return{data:[{id:'a',name:'A',organization:'Empresa A',role:'admin'},{id:'b',name:'B',organization:'Empresa B',role:'supervisor'}]};if(n==='cl360_saas_vacancy_snapshot')return{data:{workspace_id:p.p_workspace,role:p.p_workspace==='a'?'admin':'supervisor',vacancies:p.p_workspace==='a'?vacancies:[],applications:p.p_workspace==='a'?apps:[],recruiters:p.p_workspace==='a'?recruiters:[],legacy_unlinked:0}};if(n==='cl360_saas_job_board_snapshot')return{data:{workspace_id:p.p_workspace,enabled:p.p_workspace==='a',vacancies:p.p_workspace==='a'?vacancies.map(v=>({...v,revision:publication?.revision??0,published:publication?.published??false})):[]}};
if(n==='cl360_saas_set_job_publication'){
 if(p.p_workspace!=='a'||p.p_vacancy!=='v1'||p.p_revision!==(publication?.revision??0))return{error:true};
 publication={published:p.p_publish,revision:p.p_revision+1};return{data:publication};
}
if(n==='cl360_saas_create_vacancy'){vacancies.push({id:'v1',code:p.p_code,title:p.p_title,location:p.p_location,target:p.p_target,status:'active',hired:0,in_progress:1,recruiters:['r1']});apps=[{id:'app1',full_name:'Sintético',vacancy_id:'v1',assigned_user_id:'r1',version:1}];return{data:'v1'};}if(n==='cl360_saas_set_vacancy_recruiter'){vacancies[0].recruiters.push(p.p_user);return{data:true};}if(n==='cl360_saas_reassign_application'){apps[0].assigned_user_id=p.p_user;return{data:true};}return{error:true};}})};});
await page.goto(pathToFileURL(path.resolve(__dirname,'../saas/vacancies/index.html')).href);
await page.getByRole('button',{name:'Crear vacante'}).waitFor();await page.locator('#code').fill('G01');await page.locator('#title').fill('<b>Guardia</b>');await page.locator('#location').fill('Zapopan');await page.locator('#target').fill('2');await page.getByRole('button',{name:'Crear vacante'}).click();
await page.getByText('G01 · <b>Guardia</b> · Zapopan',{exact:true}).waitFor();assert.equal(await page.locator('#vacancies b').count(),0);
await page.locator('#vacancies select').selectOption('r2');await page.getByRole('button',{name:'Asignar',exact:true}).click();await page.getByRole('button',{name:'Reasignar',exact:true}).waitFor();await page.getByRole('button',{name:'Reasignar',exact:true}).click();await page.locator('#applications').getByText('Reclutador B',{exact:true}).waitFor();
await page.getByRole('button',{name:'Publicar en la bolsa',exact:true}).click();
await page.locator('#public-company').fill('Empresa de prueba');
await page.locator('#public-title').fill('Auxiliar de prueba');
await page.getByRole('button',{name:'Confirmar publicación',exact:true}).click();
await page.getByText('En la bolsa',{exact:true}).waitFor();
await page.getByRole('button',{name:'Retirar de la bolsa',exact:true}).click();
await page.getByText('No publicada',{exact:true}).waitFor();
await page.locator('#workspace').selectOption('b');await page.getByText('Sin vacantes registradas.').waitFor();assert.equal(await page.locator('#create-panel').isVisible(),false);assert.equal(await page.locator('#reassign-panel').isVisible(),false);assert.equal(await page.getByText('Sintético').count(),0);await page.setViewportSize({width:390,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.getByRole('button',{name:'Cerrar sesión'}).click();await page.getByRole('button',{name:'Iniciar sesión'}).waitFor();console.log('PASS: catalog, safe rendering, assign, reassign, workspace switch, supervisor read-only, mobile, logout');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});