const {chromium}=require('playwright');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const paths=new Map([
 ['/saas/platform/','saas/platform/index.html'],['/saas/platform/platform.js','saas/platform/platform.js'],
 ['/saas/platform/platform.css','saas/platform/platform.css'],['/saas/team/team.css','saas/team/team.css']
]);
const sdk=`window.supabase={createClient:()=>({
 auth:{getUser:async()=>({data:{user:{id:"fixture"}}}),onAuthStateChange:()=>{},signOut:async()=>({})},
 rpc:async(name,args)=>{
  if(location.search.includes("deny=1"))return {error:{code:"42501"}};
  if(name==="cl360_saas_platform_companies")return {data:[
   {workspace_id:"00000000-0000-0000-0000-00000000000a",company:"Empresa Prueba",workspace:"Equipo A",status:"active",available:true},
   {workspace_id:"00000000-0000-0000-0000-00000000000b",company:"Empresa Pendiente",workspace:"Equipo B",status:"pending",available:true}]};
  if(name==="cl360_saas_platform_overview"&&location.search.includes("empty=1"))return {data:{counts:{companies:0,spaces:0,active:0,pending:0,suspended:0,unavailable:0},recent:[]}};
  if(name==="cl360_saas_platform_overview")return {data:{counts:{companies:2,spaces:2,active:1,pending:1,suspended:0,unavailable:0},recent:[{at:"2026-12-17T16:00:00Z",company:"Empresa Prueba",workspace:"Equipo A",previous_status:"suspended",next_status:"active",by_me:true}]}};
  throw Error("Unexpected RPC "+name);
 }
})};`;
(async()=>{
 const browser=await chromium.launch();
 try{
  for(const width of [1200,390]){
   const page=await browser.newPage({viewport:{width,height:850}});
   await page.route('**/*',async r=>{
    const u=new URL(r.request().url()),p=paths.get(u.pathname);
    if(u.hostname==='cdn.jsdelivr.net')return r.fulfill({body:sdk,contentType:'text/javascript'});
    if(u.hostname!=='cl360.example.invalid'||!p)return r.fulfill({status:404,body:''});
    return r.fulfill({body:fs.readFileSync(p),contentType:p.endsWith('.js')?'text/javascript':p.endsWith('.css')?'text/css':'text/html; charset=utf-8'});
   });
   await page.goto('https://cl360.example.invalid/saas/platform/');
   await page.getByRole('heading',{name:'Estado de la plataforma'}).waitFor();
   assert.equal(await page.locator('#kpis dt').count(),3);
   await page.getByRole('heading',{name:'Requiere atención'}).waitFor();
   assert.ok(await page.evaluate(()=>document.getElementById('attention-title').offsetTop<document.getElementById('platform-state-title').offsetTop));
   assert.equal(await page.locator('#audit-preview li').count(),1);
   await page.getByRole('button',{name:'Revisar altas pendientes'}).click();
   assert.equal(await page.getByLabel('Estado de los espacios cargados').inputValue(),'pending');
   assert.equal(await page.locator('#companies li').count(),1);
   await page.getByLabel('Estado de los espacios cargados').selectOption('all');
   await page.locator('#companies').getByText('Empresa Prueba · Equipo A',{exact:true}).waitFor();
   assert.equal(await page.locator('#history').isVisible(),false);
   await page.getByLabel('Estado de los espacios cargados').selectOption('pending');
   assert.equal(await page.locator('#companies li').count(),1);
   assert.equal(await page.getByRole('button',{name:'Pausar CL360'}).count(),0);
   await page.getByRole('button',{name:'Actividad',exact:true}).click();
   await page.locator('#audit').getByText('Pausado → Activo · Por ti',{exact:true}).waitFor();
   assert.equal(await page.locator('#directory').isVisible(),false);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   await page.goto('https://cl360.example.invalid/saas/platform/?empty=1');
   await page.locator('#attention-empty').waitFor();
   assert.equal(await page.locator('#attention-list button').count(),0);
   await page.locator('#audit-preview-empty').waitFor();
   await page.goto('https://cl360.example.invalid/saas/platform/?deny=1');
   await page.getByText('No tienes acceso a este panel o no se pudo verificar tu permiso.',{exact:true}).waitFor();
   assert.equal(await page.locator('#workspace').isVisible(),false);
   await page.close();
  }
  console.log('PASS: operator dashboard desktop/mobile and non-operator denial');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
