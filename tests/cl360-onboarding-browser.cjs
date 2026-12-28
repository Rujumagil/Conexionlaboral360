const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
let pw;try{pw=require('playwright-core')}catch{pw=require('playwright')}
const {chromium}=pw,root=path.join(__dirname,'..'),origin='https://conexionlaboral360.app';
const expectedUser='a0000000-0000-4000-8000-000000000001';
const fixture=(mode)=>`window.__intake={calls:[],rows:[],hasRequest:${mode==='pending'},mode:${JSON.stringify(mode)}};
window.supabase={createClient(){const f=window.__intake;
return {auth:{getUser:async()=>({data:{user:f.mode==='signed-out'?null:{id:'${expectedUser}',email:'qa@example.invalid',email_confirmed_at:'2026-12-28',identities:[{provider:'google'}]}}}),onAuthStateChange(){},signOut:async()=>({})},
rpc:async(name)=>{f.calls.push(name);if(name==='cl360_saas_my_trial')return {data:f.mode==='active'?{state:'active'}:f.mode==='expired'?{state:'expired'}:null};if(name==='cl360_saas_my_workspaces')return f.mode==='error'?{error:{}}:{data:f.mode==='existing'?[{id:'fixture',role:'recruiter'}]:[]};if(name==='cl360_saas_start_my_trial')return {data:{state:'pending'}};throw Error(name)},
from(name){if(name!=='cl360_saas_trial_intake')throw Error(name);const q={select(){f.calls.push('lookup');return q},eq(){return q},maybeSingle:async()=>({data:f.hasRequest?{user_id:'${expectedUser}'}:null}),insert:async(row)=>{f.rows.push(row);f.hasRequest=true;return {error:null}}};return q;}}}};`;
async function start(browser,mode,width){
 const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});
 const errors=[];page.on('pageerror',err=>errors.push(err.message));
 await page.route('**/*',async r=>{
  const u=new URL(r.request().url());
  if(u.hostname==='cdn.jsdelivr.net')return r.fulfill({contentType:'application/javascript',body:fixture(mode)});
  if(u.hostname==='qwxydjotwhniahaovrff.supabase.co'&&u.pathname==='/auth/v1/settings')return r.fulfill({contentType:'application/json',body:'{"external":{"google":true}}'});
  if(u.origin!==origin)return r.abort();
  const name=u.pathname.endsWith('/')?u.pathname+'index.html':u.pathname;
  let file=path.resolve(root,'.'+name);
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file))return r.fulfill({status:404,body:''});
  const ext=path.extname(file),types={'.html':'text/html','.css':'text/css','.js':'application/javascript','.mjs':'application/javascript','.svg':'image/svg+xml','.woff':'font/woff','.webp':'image/webp'};
  return r.fulfill({path:file,contentType:types[ext]||'application/octet-stream'});
 });
 await page.goto(origin+'/saas/alta/');
 return {page,errors};
}
async function audit(page,errors){
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'horizontal overflow');
 assert.deepEqual(errors,[],'page errors');
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  let {page,errors}=await start(browser,'signed-out',390);
  await page.getByRole('button',{name:'Continuar con Google'}).waitFor();assert.equal(await page.locator('#setup').isVisible(),false);await audit(page,errors);await page.close();
  for(const width of [320,390,1280]){
   ({page,errors}=await start(browser,'new',width));await page.locator('#setup').waitFor();await audit(page,errors);
   await page.getByRole('button',{name:'Continuar',exact:true}).click();assert.equal(await page.locator('#step-company').isVisible(),true);
   await page.locator('[name=company]').fill('Empresa de prueba');await page.locator('[name=industry]').fill('Logística');await page.getByRole('button',{name:'Continuar',exact:true}).click();await page.locator('#step-vacancy').waitFor();await audit(page,errors);
   await page.locator('[name=job]').fill('Auxiliar de almacén');await page.locator('[name=city]').fill('Zapopan');await page.locator('[name=region]').fill('Jalisco');await page.locator('[name=shift]').fill('Matutino');await page.locator('[name=description]').fill('Inventario y organización de mercancía.');
   await page.getByRole('button',{name:'Revisar solicitud'}).click();await page.locator('#step-review').waitFor();assert.equal(await page.locator('#review-job').innerText(),'Auxiliar de almacén');assert.equal(await page.locator('#review-location').innerText(),'Zapopan, Jalisco');await audit(page,errors);
   await page.getByRole('button',{name:'Anterior'}).click();assert.equal(await page.locator('[name=job]').inputValue(),'Auxiliar de almacén');await page.getByRole('button',{name:'Revisar solicitud'}).click();
   await page.getByRole('button',{name:'Enviar solicitud de prueba'}).click();assert.equal(await page.evaluate(()=>window.__intake.rows.length),0,'unchecked privacy must not insert');
   await page.locator('#consent').focus();
   if(process.env.QA_DIR&&width!==320)await page.screenshot({path:path.join(process.env.QA_DIR,`onboarding-review-${width}.png`),fullPage:true});
   await page.locator('#consent').check();await page.getByRole('button',{name:'Enviar solicitud de prueba'}).click();await page.locator('#request-state').waitFor();const rows=await page.evaluate(()=>window.__intake.rows);assert.equal(rows.length,1);assert.equal(rows[0].job_title,'Auxiliar de almacén');assert.equal(rows[0].user_id,expectedUser);assert.equal(rows[0].consent_version,'cl360-trial-v1');assert.equal(await page.locator('#setup').isVisible(),false);
   await page.getByRole('button',{name:'Consultar estado'}).click();await page.locator('#request-state').waitFor();assert.equal(await page.evaluate(()=>window.__intake.rows.length),1);await audit(page,errors);await page.close();
   console.log('ONBOARDING '+width+'px: validación, volver, vista previa, consentimiento, solicitud única y estado');
  }
  for(const mode of ['existing','pending','expired','error']){
   ({page,errors}=await start(browser,mode,390));
   await page.locator('#status').filter({hasText:mode==='existing'?'Cuenta:':mode==='pending'?'Solicitud recibida':mode==='expired'?'Consulta con el equipo':'No pudimos verificar'}).waitFor();
   assert.equal(await page.locator('#setup').isVisible(),false);if(mode==='existing')assert.equal(await page.locator('#existing-access').isVisible(),true);if(mode==='pending')assert.equal(await page.locator('#request-state').isVisible(),true);
   assert.equal(await page.evaluate(()=>window.__intake.rows.length),0);if(mode==='existing'||mode==='error')assert.equal(await page.evaluate(()=>window.__intake.calls.includes('lookup')),false);
   await audit(page,errors);await page.close();console.log('ONBOARDING '+mode+' OK');
  }
  ({page}=await start(browser,'active',390));await page.waitForURL('**/saas/recruiter/#vacantes');await page.close();console.log('ONBOARDING active redirect OK');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
