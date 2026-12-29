const { chromium }=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
 try{
  for(const width of [320,390,1280]){
   const page=await browser.newPage({viewport:{width,height:900}});let errors=[];page.on('pageerror',e=>errors.push(String(e)));
   await page.route('**/*',async route=>{
    const u=new URL(route.request().url());
    if(u.hostname==='cdn.jsdelivr.net'){return route.fulfill({contentType:'application/javascript',body:`window.__payload=null;window.supabase={createClient:()=>({auth:{getUser:async()=>({data:{user:{id:'00000000-0000-4000-8000-000000000002',email:'qa@example.invalid',email_confirmed_at:'2026-01-01',identities:[{provider:'google'}]}}}),onAuthStateChange(){},signOut:async()=>({})},rpc:async f=>({data:f==='cl360_saas_my_workspaces'?[]:f==='cl360_saas_start_my_trial'?{state:'pending'}:null}),from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:window.__payload?{user_id:'qa'}:null})})}),insert:async p=>{window.__payload=p;return {error:null}}})})};`})}
    if(u.hostname!=='cl360.test')return route.abort();
    if(u.pathname.endsWith('cl360-google-auth.js'))return route.fulfill({contentType:'application/javascript',body:'window.cl360GoogleAuth={mount:()=>({finish:async()=>{},check:async()=>{}})};'});
    let rel=u.pathname.replace(/^\//,'');if(rel.endsWith('/'))rel+='index.html';const local=path.resolve(root,rel);
    if(!local.startsWith(root+path.sep)||!fs.existsSync(local))return route.fulfill({status:404,body:''});
    return route.fulfill({path:local});
   });
   await page.goto('https://cl360.test/saas/alta/');
   await page.locator('#setup').waitFor({state:'visible'});
   await page.locator('[name=company]').fill('Empresa QA');
   await page.locator('#next-step').click();await page.locator('[name=job]').fill('Puesto QA');
   await page.locator('[name=city]').fill('Zapopan');await page.locator('[name=region]').fill('Jalisco');
   await page.locator('#next-step').click();assert(await page.locator('#step-compliance').isVisible());
   await page.locator('#next-step').click();assert(await page.locator('#step-compliance').isVisible());
   await page.locator('[name=customer_kind]').selectOption('agency');await page.locator('[name=notice_status]').selectOption('needs_guidance');await page.locator('[name=preferred_channel]').selectOption('whatsapp');
   await page.locator('#authority-confirm').check();await page.locator('#no-documents-confirm').check();
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'horizontal overflow at privacy '+width);
   await page.locator('#next-step').click();assert(await page.locator('#step-review').isVisible());
   assert.match(await page.locator('#review-channel').textContent(),/WhatsApp Business/);
   await page.locator('button[type=submit]').click();assert.equal(await page.evaluate(()=>window.__payload),null);
   await page.locator('#consent').check();await page.locator('button[type=submit]').click();await page.locator('#request-state').waitFor({state:'visible'});
   const payload=await page.evaluate(()=>window.__payload);assert.equal(payload.onboarding_declaration.version,'cl360-company-intake-v1');assert.equal(payload.onboarding_declaration.preferred_channel,'whatsapp');assert.equal(payload.onboarding_declaration.authorized,true);assert.equal(payload.onboarding_declaration.no_candidate_documents,true);assert.deepEqual(errors,[]);
   console.log('CL360 REGISTRO PRIVACIDAD '+width+'px OK');await page.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
