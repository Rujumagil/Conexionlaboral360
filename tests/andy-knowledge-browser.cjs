const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const root=path.resolve(__dirname,'..'),A='10000000-0000-4000-8000-000000000001',B='10000000-0000-4000-8000-000000000002',ACT='20000000-0000-4000-8000-000000000001',VA='30000000-0000-4000-8000-000000000001',VB='30000000-0000-4000-8000-000000000002';
const item=(id,code,topic,question,answer)=>({id,kind:'knowledge',state:'approved',revision:3,own:false,payload:{vacancy_code:code,topic,question,answer}});
const groups={
 [A]:[item('40000000-0000-4000-8000-000000000001','QA-001','horarios','¿Cuál es el horario?','Lunes a viernes.')],
 [B]:[]
};
const mock=`window.supabase={createClient(){return {auth:{getUser:async()=>({data:{user:{id:'${ACT}'}},error:null}),onAuthStateChange:()=>{}},rpc:async(name,p)=>{const r=await fetch('/__rpc/'+name,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(p)});return await r.json()}}}};`;
let writes=[];
function rpc(name,p){
 if(name==='cl360_saas_my_workspaces')return [{id:A,name:'A',organization:'Empresa A',role:'recruiter'},{id:B,name:'B',organization:'Empresa B',role:'recruiter'}];
 const g=groups[p.p_workspace];assert.ok(g);
 if(name==='cl360_andy_studio_read')return {workspace_id:p.p_workspace,actor_id:ACT,role:'recruiter',can_review:false,company:null,connections:[],recruiters:[],vacancies:[p.p_workspace===A?{id:VA,code:'QA-001',title:'Vacante A'}:{id:VB,code:'QB-001',title:'Vacante B'}],items:g};
 if(name==='cl360_andy_studio_save'){writes.push({name,workspace:p.p_workspace});assert.equal(p.p_revision,0);assert.equal(p.p_kind,'knowledge');const i={id:p.p_id,kind:p.p_kind,payload:p.p_payload,state:'draft',revision:1,own:true};g.push(i);return {id:i.id,state:i.state,revision:i.revision};}
 if(name==='cl360_andy_studio_review'){assert.equal(p.p_action,'submit');writes.push({name,workspace:p.p_workspace});const i=g.find(x=>x.id===p.p_id);assert.ok(i);i.state='review';i.revision++;return {id:i.id,state:i.state,revision:i.revision};}
 throw Error('Unexpected RPC: '+name);
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{for(const width of [390,1280]){
  groups[A].splice(1);groups[B].length=0;writes=[];const page=await browser.newPage({viewport:{width,height:900}});const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await page.route('**/*',async route=>{
   const u=new URL(route.request().url());if(u.hostname==='cdn.jsdelivr.net')return route.fulfill({contentType:'text/javascript',body:mock});
   if(u.hostname!=='cl360.test')return route.abort();
   if(u.pathname.startsWith('/__rpc/')){try{return route.fulfill({contentType:'application/json',body:JSON.stringify({data:rpc(u.pathname.split('/').pop(),route.request().postDataJSON()),error:null})});}catch(e){return route.fulfill({contentType:'application/json',body:JSON.stringify({data:null,error:{message:e.message}})});}}
   const f=path.resolve(root,'.'+(u.pathname.endsWith('/')?u.pathname+'index.html':u.pathname));
   const mime={'.html':'text/html','.css':'text/css','.mjs':'text/javascript','.svg':'image/svg+xml'}[path.extname(f)]||'text/plain';
   if(!f.startsWith(root+'/'))return route.abort();
   try{return route.fulfill({contentType:mime,body:await fs.readFile(f)});}catch{return route.fulfill({status:404,body:'Not found'});}
  });
  await page.goto('https://cl360.test/saas/andy/');await page.getByText('Espacio autorizado.').waitFor();
  await page.locator('#knowledge-detail summary').click();
  assert.equal(await page.locator('#knowledge-topics [data-status=approved]').count(),1);
  assert.equal(await page.locator('#knowledge-topics [data-status=missing]').count(),3);
  await page.locator('#knowledge-topics').getByRole('button',{name:'Preparar respuesta'}).first().click();
  await page.locator('#reply').fill('Atención y apoyo operativo.');await page.getByRole('button',{name:'Continuar',exact:true}).click();
  await page.getByText('Ficha lista para revisión').waitFor();assert.equal(writes.length,0);
  await page.getByRole('button',{name:'Enviar a revisión'}).click();await page.getByText('Enviado a revisión. No se ha publicado ni activado THAY.').waitFor();
  assert.equal(writes.length,2);assert.ok(writes.every(w=>w.workspace===A));assert.equal(groups[A].at(-1).state,'review');
  await page.locator('#knowledge-import summary').click();
  const payload={workspace_id:A,items:[{vacancy_code:'QA-001',topic:'zona',question:'¿Cuál es la ubicación?',answer:'Zona centro.'},{vacancy_code:'QA-001',topic:'horarios',question:'¿Cuál es el horario?',answer:'No duplicar.'}]};
  await page.locator('#knowledge-file').setInputFiles({name:'qa.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(payload))});
  await page.getByText('2 respuestas listas para revisar. No se ha guardado nada.').waitFor();assert.equal(writes.length,2);
  assert.equal(await page.locator('#knowledge-import-list').getByRole('button',{name:'Preparar borrador'}).count(),1);
  await page.locator('#knowledge-import-list').getByRole('button',{name:'Preparar borrador'}).click();await page.getByText('Ficha lista para revisión').waitFor();assert.equal(writes.length,2);
  await page.getByRole('button',{name:'Guardar borrador'}).click();await page.getByText('Borrador guardado.').waitFor();assert.equal(writes.length,3);
  await page.locator('#workspace').selectOption(B);await page.getByText('Espacio autorizado.').waitFor();assert.equal(await page.locator('#knowledge-import-list article').count(),0);assert.equal(await page.locator('#knowledge-topics [data-status=missing]').count(),4);
  await page.locator('#knowledge-file').setInputFiles({name:'wrong.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(payload))});await page.getByText(/Paquete inválido o de otra empresa/).waitFor();assert.equal(writes.length,3);assert.equal(groups[B].length,0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);assert.deepEqual(errors,[]);
  await page.close();console.log('ANDY KNOWLEDGE '+width+'px: cobertura, borradores, revisión, deduplicación y aislamiento OK');
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
