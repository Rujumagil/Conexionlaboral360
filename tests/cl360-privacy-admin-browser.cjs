let chromium;try{({chromium}=require('playwright'));}catch{({chromium}=require('playwright-core'));}const fs=require('node:fs');const path=require('node:path');const assert=require('node:assert/strict');
const root=path.join(__dirname,'..'),source=fs.readFileSync(path.join(root,'saas/recruiter/privacy-admin.js'),'utf8'),css=fs.readFileSync(path.join(root,'saas/recruiter/privacy-admin.css'),'utf8');
const id=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0');
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
try{for(const width of [1280,390]){
 const page=await browser.newPage({viewport:{width,height:width===390?844:900}});const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await page.route('http://127.0.0.1:43199/**',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><html lang="es-MX"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font-family:system-ui;margin:12px}'+css+'</style><button id="toolbar-privacy" hidden>Privacidad</button><dialog class="privacy-dialog"><header class="privacy-dialog-head"><h2>Privacidad y conservación</h2><form method="dialog"><button>Cerrar</button></form></header><div class="privacy-dialog-body" id="host"></div></dialog></html>'}));
 await page.goto('http://127.0.0.1:43199/');await page.addScriptTag({content:source});
 await page.evaluate(({user,workspace,delegated,rid,conversation,dueId})=>{
  const stamp=new Date(Date.now()-60*60000).toISOString();
  window.ctx={active:true,user,workspace};window.calls=[];window.rows=[{request_id:rid,conversation_id:conversation,kind:'withdrawal',state:'received',received_at:stamp,verified_at:null,response_at:null,closed_at:null,outcome:null,hold_request_id:null,internal_attention:false}];
  const rpc=async(n,a)=>{window.calls.push({n,a});if(n==='cl360_thay_privacy_scopes')return {data:[{workspace_id:workspace,slug:'conexion-laboral-360'},{workspace_id:delegated,slug:'gc-seguridad-privada-rh'}]};if(a.p_workspace===delegated&&['cl360_thay_privacy_case_queue','cl360_thay_retention_review_queue'].includes(n))return {data:[]};if(a.p_workspace!==workspace)throw Error('cross scope');if(n==='cl360_thay_privacy_case_queue')return {data:window.rows};if(n==='cl360_thay_retention_review_queue')return {data:[{conversation_id:dueId,last_activity:stamp,review_required:true,legacy_and_backup_review_required:true,eligible_for_deletion:false}]};
   if(n==='cl360_thay_privacy_case_open'){window.rows.push({request_id:a.p_request,conversation_id:a.p_conversation,kind:a.p_kind,state:'received',received_at:a.p_received_at,verified_at:null,response_at:null,closed_at:null,outcome:null,hold_request_id:null,internal_attention:false});return{data:{request_id:a.p_request,state:'received'}}}
   if(n==='cl360_thay_privacy_case_advance'){const t=window.rows.find(x=>x.request_id===a.p_request);if(!t||a.p_attested!==true)throw Error('attestation');if(a.p_operation==='verify'){t.state='restricted_review';t.hold_request_id=t.request_id;t.verified_at=stamp;}if(a.p_operation==='record_manual_response'){t.state='response_recorded';t.response_at=stamp;t.outcome=a.p_outcome;}if(a.p_operation==='close_manual_case'){t.state='closed';t.closed_at=stamp;}return {data:{request_id:t.request_id,state:t.state,external_send:false,automatic_deletion:false}};}
   throw Error('unexpected RPC '+n);};
  window.priv=window.cl360PrivacyAdmin.mount({trigger:document.querySelector('#toolbar-privacy'),dialog:document.querySelector('dialog'),host:document.querySelector('#host'),context:()=>window.ctx,rpc,selectedChat:()=>({id:conversation,workspace}),openChat:async()=>false});void window.priv.probe();
 },{user:id(4),workspace:id(5),delegated:id(8),rid:id(1),conversation:id(2),dueId:id(3)});
 await page.getByRole('button',{name:'Privacidad'}).click();await page.getByText('Solicitudes de privacidad · 1').waitFor();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 const rect=await page.locator('dialog').boundingBox();assert.ok(rect.x>=0&&rect.x+rect.width<=width+1);
 await page.getByRole('button',{name:'Verificar y restringir'}).click();await page.getByText('Verificada · restringida').waitFor();
 await page.getByRole('button',{name:'Registrar respuesta manual'}).click();await page.getByText('Respuesta registrada',{exact:false}).first().waitFor();
 await page.getByRole('button',{name:'Cerrar trámite manual'}).click();await page.getByText('Cerrada · bloqueo conservado').waitFor();
 await page.getByRole('button',{name:'Registrar solicitud'}).click();await page.getByText('Solicitudes de privacidad · 2').waitFor();
 await page.getByLabel('Ámbito exclusivo de privacidad').selectOption(id(8));await page.getByText('Solicitudes de privacidad · 0').waitFor();
 assert.equal(await page.getByRole('button',{name:'Abrir conversación'}).count(),0);
 assert.equal(await page.evaluate(()=>window.ctx.workspace),id(5));
 await page.getByLabel('Ámbito exclusivo de privacidad').selectOption(id(5));await page.getByText('Solicitudes de privacidad · 2').waitFor();
 if(process.env.PRIVACY_QA_SCREENSHOT)await page.screenshot({path:process.env.PRIVACY_QA_SCREENSHOT+'-'+width+'.png',fullPage:false});
 await page.evaluate(()=>{window.ctx.workspace='10000000-0000-4000-8000-000000000099';window.priv.reset();});
 assert.equal(await page.locator('dialog').evaluate(el=>el.open),false);assert.equal(await page.locator('#host').evaluate(el=>el.childNodes.length),0);assert.equal(await page.locator('#toolbar-privacy').isVisible(),false);assert.deepEqual(errors,[]);
 console.log('CL360 PRIVACIDAD UI '+width+'px OK');await page.close();
 }}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1;});
