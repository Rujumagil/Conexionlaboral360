const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
(async()=>{
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
try{
 for(const state of ['authorized','denied','invalid']){
  const page=await browser.newPage({viewport:{width:390,height:900}});const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  const current={user_id:'00000000-0000-4000-8000-000000000002',company_name:'Empresa nueva QA',industry:'Logística',job_title:'Auxiliar',city:'Zapopan',region:'Jalisco',shift:'Día',job_description:'',has_logo:false,received_at:'2026-12-29T12:00:00Z',state:'received',blocked_reason:null,onboarding_declaration:{version:'cl360-company-intake-v1',customer_kind:'agency',notice_status:'needs_guidance',preferred_channel:state==='invalid'?'unknown':'whatsapp',authorized:true,no_candidate_documents:true}};
  const legacy={...current,user_id:'00000000-0000-4000-8000-000000000003',company_name:'Empresa anterior QA',onboarding_declaration:null};
  const overview={month:'2026-12-01',clients:[],billing_configured:false,monetary_usage_attributed:false,candidate_quality_certified:false,recent_access:[],trials:{received:2,prepared:0,activated:0,current:0}};
  await page.route('**/*',route=>{
   const u=new URL(route.request().url());
   if(u.hostname==='cdn.jsdelivr.net')return route.fulfill({contentType:'application/javascript',body:`window.__calls=[];window.supabase={createClient:()=>({auth:{getUser:async()=>({data:{user:{id:'00000000-0000-4000-8000-000000000001'}}}),onAuthStateChange(){},mfa:{getAuthenticatorAssuranceLevel:async()=>({data:{currentLevel:'aal2',nextLevel:'aal2'}})}},rpc:async(fn,args)=>{window.__calls.push(fn);if(fn==='cl360_saas_commercial_owner_state')return {data:${JSON.stringify(state==='denied'?'denied':'authorized')}};if(fn==='cl360_saas_commercial_overview')return {data:${JSON.stringify(overview)}};if(fn==='cl360_saas_commercial_trial_queue')return {data:${JSON.stringify([current,legacy])}};throw Error('unexpected RPC '+fn)}})};`});
   if(u.hostname!=='cl360.test')return route.abort();
   if(u.pathname.endsWith('cl360-google-auth.js'))return route.fulfill({contentType:'application/javascript',body:'window.cl360GoogleAuth={mount:()=>({check:async()=>{}})};'});
   let rel=u.pathname.replace(/^\//,'');if(rel.endsWith('/'))rel+='index.html';const f=path.resolve(root,rel);
   if(!f.startsWith(root+path.sep)||!fs.existsSync(f))return route.fulfill({status:404,body:''});return route.fulfill({path:f});
  });
  await page.goto('https://cl360.test/saas/platform/commercial/');
  if(state==='authorized'){
    await page.locator('#trial-requests li').first().waitFor({state:'visible'});
    assert.equal(await page.locator('#trial-requests li').count(),2);
    const text=await page.locator('#trial-requests').textContent();
    assert.match(text,/Requiere orientación sobre aviso/);assert.match(text,/WhatsApp Business/);
    assert.match(text,/Solicitud anterior: declaración pendiente/);assert.match(text,/Contrato, aviso validado y conexión de Meta: pendientes de revisión/);
    assert.match(text,/Aprobar y activar prueba/);
  }else if(state==='denied'){
    await page.getByText('No se comprobó autorización del titular comercial. El panel permanece cerrado.').waitFor();
    assert.equal(await page.locator('#workspace').isVisible(),false);
    assert.equal(await page.locator('#trial-requests li').count(),0);
    assert.ok(!(await page.evaluate(()=>window.__calls)).includes('cl360_saas_commercial_trial_queue'));
  }else{
    await page.getByText('No se pudo confirmar el estado de las solicitudes. Actualiza antes de aprobar.').waitFor();
    assert.equal(await page.locator('#trial-requests li').count(),0);
  }
  assert.ok(!(await page.evaluate(()=>window.__calls)).some(x=>/approve|publish|connect/.test(x)));
  assert.deepEqual(errors,[]);console.log('CL360 DIRECCIÓN '+state+' OK');await page.close();
 }
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
