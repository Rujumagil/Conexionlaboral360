const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const allowed=new Map([['/assets/cl360-google-auth.js','assets/cl360-google-auth.js'],['/saas/platform/commercial/','saas/platform/commercial/index.html'],['/saas/platform/commercial.js','saas/platform/commercial.js'],['/saas/platform/commercial.css','saas/platform/commercial.css'],['/saas/platform/platform.css','saas/platform/platform.css'],['/saas/team/team.css','saas/team/team.css'],['/assets/logo-oficial.svg','assets/logo-oficial.svg'],['/assets/fonts/inter-latin.woff','assets/fonts/inter-latin.woff'],['/assets/fonts/manrope-latin.woff','assets/fonts/manrope-latin.woff']]);
const sdk=`(()=>{const mode=new URLSearchParams(location.search).get('mode');const enrollment=['enroll','pending-factor','revoked-enroll','bad-qr'].includes(mode);
let level=['challenge','pending','recovery',...['enroll','pending-factor','revoked-enroll','bad-qr']].includes(mode)?'aal1':'aal2',logged=mode!=='anonymous',callback;
let active=!enrollment&&!['pending','awaiting'].includes(mode);let factor=mode==='pending-factor'?'unverified':enrollment||['pending','recovery'].includes(mode)?null:'verified';
let state='active',events=[];let pendingTrials=[{user_id:'79000000-0000-0000-0000-000000000001',company_name:'Empresa <img src=x onerror=alert(1)>',industry:'Logística',job_title:'Auxiliar de almacén',city:'Zapopan',region:'Jalisco',shift:'Matutino',job_description:'Organización de inventario',received_at:'2026-12-28T15:00:00.123456Z',has_logo:false,state:'received',blocked_reason:null},{user_id:'79000000-0000-0000-0000-000000000002',company_name:'Empresa bloqueada',industry:'',job_title:'Producción',city:'Apodaca',region:'Nuevo León',shift:'',job_description:'',received_at:'2026-12-28T15:01:00Z',has_logo:true,state:'prepared',blocked_reason:'identity'}];const id='60000000-0000-0000-0000-000000000001';
window.rpcCalls=[];window.enrollCalls=0;window.verifyCalls=0;window.denyNext=false;window.staleNext=false;window.activateOwner=()=>{active=true;};window.emitAuthRefresh=()=>callback?.('TOKEN_REFRESHED',{user:{id:'10000000-0000-0000-0000-000000000001'}});
const entry=(i)=>({workspace_id:'40000000-0000-0000-0000-'+String(i).padStart(12,'0'),company:i===1?'Empresa <img src=x onerror=alert(1)>':'Empresa '+i,workspace:'Equipo '+i,status:i===1?state:'pending',access_mode:mode==='trial'?'trial_or_internal':'standard',can_pause:mode!=='trial'&&i===1&&state==='active',can_resume:mode!=='trial'&&i===1&&state==='suspended',active_memberships:i===1&&state==='active'?3:0,vacancies:4,application_records:2,hiring_records:1,thay_reservations:3,thay_confirmed:1,thay_unreconciled:1});
function ownerState(){if(!logged||mode==='denied'||window.denyNext)return 'denied';if(mode==='pending')return 'pending';if(mode==='recovery')return 'recovery_required';if(level==='aal2')return active?'authorized':'awaiting_activation';if(factor==='verified')return 'challenge';return enrollment?'enroll':'denied';}
window.supabase={createClient:()=>({
auth:{
getUser:async()=>logged?{data:{user:{id:'10000000-0000-0000-0000-000000000001'}}}:{error:{code:'401'}},
signOut:async()=>{logged=false;callback?.('SIGNED_OUT',null);return{}},
signInWithPassword:async()=>{logged=true;return{}},
signInWithOAuth:async o=>({data:{url:'https://qwxydjotwhniahaovrff.supabase.co/auth/v1/authorize?provider='+o.provider+'&redirect_to='+encodeURIComponent(o.options.redirectTo)}}),
onAuthStateChange:f=>{callback=f},
mfa:{getAuthenticatorAssuranceLevel:async()=>({data:{currentLevel:level,nextLevel:factor==='verified'?'aal2':'aal1'}}),
listFactors:async()=>({data:{all:factor?[{factor_type:'totp',status:factor,id}]:[],totp:factor==='verified'?[{factor_type:'totp',status:'verified',id}]:[]}}),
enroll:async()=>{window.enrollCalls++;if(factor)return {error:{code:'pending_factor'}};factor='unverified';if(mode==='revoked-enroll')window.denyNext=true;
const qr=mode==='bad-qr'?'<svg xmlns="http://www.w3.org/2000/svg"><image href="https://bad.invalid/"></image></svg>':'<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>';
return {data:{id,type:'totp',totp:{secret:'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',qr_code:'data:image/svg+xml;utf-8,'+qr}}}},
challengeAndVerify:async({factorId,code})=>{window.verifyCalls++;if(factorId!==id||code!=='123456')return {error:{code:'bad_code'}};factor='verified';level='aal2';return{}}
}},
rpc:async(name,args)=>{window.rpcCalls.push({name,args});if(name==='cl360_saas_commercial_owner_state')return {data:ownerState()};
if(ownerState()!=='authorized')return {error:{code:'42501'}};
if(name==='cl360_saas_commercial_trial_queue')return mode==='queue-error'?{error:{code:'42P01'}}:{data:mode==='new-trial'?pendingTrials:[]};
if(name==='cl360_saas_commercial_approve_trial'){
 if(window.staleNext||args.p_applicant!==pendingTrials[0]?.user_id||args.p_expected_received_at!==pendingTrials[0]?.received_at||args.p_expected_state!=='received')return {error:{code:'40001'}};
 pendingTrials=pendingTrials.slice(1);return {data:{state:'activated',expires_at:'2027-01-27T15:00:00Z'}};
}
if(name==='cl360_saas_commercial_set_availability'){
 if(window.staleNext||args.p_expected!==state||args.p_workspace!=='40000000-0000-0000-0000-000000000001'||!['active','suspended'].includes(args.p_next))return {error:{code:'40001'}};
 const prev=state;state=args.p_next;events.unshift({company:'Empresa Demo',workspace:'Equipo 1',previous_status:prev,next_status:state,at:'2026-12-26T20:00:00Z'});return {data:state};
}
if(name!=='cl360_saas_commercial_overview')throw Error('unexpected rpc');
if(mode==='malformed')return {data:{clients:[{company:'wrong'}]}};
const clients=mode==='empty'?[]:mode==='page'?(args.p_after?[entry(51)]:Array.from({length:50},(_,i)=>entry(i+1))):[entry(1)];
return {data:{month:'2026-12-01',clients,trials:{received:1,prepared:1,activated:1,current:1},recent_access:events,billing_configured:false,monetary_usage_attributed:false,candidate_quality_certified:false}};
}})};})();`;
const url='https://commercial.invalid/saas/platform/commercial/';
const type=p=>p.endsWith('.js')?'text/javascript':p.endsWith('.css')?'text/css':p.endsWith('.svg')?'image/svg+xml':p.endsWith('.woff')?'font/woff':'text/html; charset=utf-8';
const csp="default-src 'none'; script-src 'self' https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/dist/umd/supabase.min.js; style-src 'self'; connect-src https://qwxydjotwhniahaovrff.supabase.co; img-src 'self' data:; font-src 'self'; form-action 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'";
const calls=(page,name)=>page.evaluate(n=>window.rpcCalls.filter(x=>x.name===n),name);
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
try{
async function open(width){const page=await browser.newPage({viewport:{width,height:900}});await page.route('**/*',async r=>{const u=new URL(r.request().url());if(u.hostname==='cdn.jsdelivr.net')return r.fulfill({body:sdk,contentType:'text/javascript'});
 if(u.hostname==='qwxydjotwhniahaovrff.supabase.co'&&u.pathname==='/auth/v1/settings')return r.fulfill({json:{external:{google:true}},headers:{'access-control-allow-origin':'https://conexionlaboral360.app'}});
 if(u.hostname==='qwxydjotwhniahaovrff.supabase.co'&&u.pathname==='/auth/v1/authorize')return r.fulfill({body:'OAuth synthetic only',contentType:'text/plain'});
 const p=allowed.get(u.pathname);if(!['commercial.invalid','conexionlaboral360.app'].includes(u.hostname)||!p)return r.fulfill({status:404,body:''});
 return r.fulfill({body:fs.readFileSync(path.join(root,p)),contentType:type(p),headers:p.endsWith('.html')?{'content-security-policy':csp,'cache-control':'no-store','referrer-policy':'no-referrer'}:undefined});});return page;}
for(const width of [1200,390,320]){
 const page=await open(width),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(url);await page.getByRole('heading',{name:'Rendimiento y consumo por cliente'}).waitFor();
 assert.equal(await page.locator('.commercial-client h3').textContent(),'Empresa <img src=x onerror=alert(1)>');assert.equal(await page.locator('.commercial-client img').count(),0);
 assert.equal(await page.locator('#trials dd').count(),4);assert.match(await page.locator('#workspace').innerText(),/no se pueden calcular ingresos/);
 assert.match(await page.locator('#workspace').innerText(),/no equivalen a contrataciones/);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 const writer='cl360_saas_commercial_set_availability';
 page.once('dialog',d=>d.dismiss());await page.getByRole('button',{name:'Pausar acceso CL360'}).click();assert.equal((await calls(page,writer)).length,0);
 page.once('dialog',d=>{assert.match(d.message(),/Estado actual: Activo/);void d.accept();});await page.getByRole('button',{name:'Pausar acceso CL360'}).click();await page.getByRole('button',{name:'Reanudar acceso CL360'}).waitFor();
 assert.deepEqual((await calls(page,writer))[0].args,{p_workspace:'40000000-0000-0000-0000-000000000001',p_expected:'active',p_next:'suspended'});
 await page.getByText('Cambio confirmado y auditado.',{exact:true}).waitFor();assert.equal(await page.locator('#recent-access li').count(),1);
 await page.evaluate(()=>window.staleNext=true);page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Reanudar acceso CL360'}).click();
 await page.getByText('No se confirmó el cambio.',{exact:false}).waitFor();assert.equal(await page.getByRole('button',{name:'Reanudar acceso CL360'}).isVisible(),true);
 await page.evaluate(()=>window.staleNext=false);page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Reanudar acceso CL360'}).click();await page.getByText('Cambio confirmado y auditado.',{exact:true}).waitFor();assert.equal(await page.locator('#recent-access li').count(),2);
 await page.evaluate(()=>window.denyNext=true);await page.getByRole('button',{name:'Actualizar',exact:true}).click();await page.getByText('No se comprobó autorización del titular comercial.',{exact:false}).waitFor();assert.equal(await page.locator('.commercial-client').count(),0);
 await page.goto(url+'?mode=denied');await page.getByText('No se comprobó autorización del titular comercial.',{exact:false}).waitFor();assert.equal(await page.locator('#workspace').isVisible(),false);assert.equal((await calls(page,'cl360_saas_commercial_overview')).length,0);
 await page.goto(url+'?mode=pending');await page.getByText('Se requiere una autorización específica',{exact:false}).waitFor();assert.equal(await page.locator('#enroll').isVisible(),false);
 await page.goto(url+'?mode=recovery');await page.getByText('La cuenta requiere recuperación supervisada.',{exact:false}).waitFor();assert.equal(await page.locator('#enroll').isVisible(),false);
 await page.goto(url+'?mode=challenge');await page.getByLabel('Código de autenticación').fill('000000');await page.getByRole('button',{name:'Verificar código'}).click();await page.getByText('No se pudo comprobar el código.',{exact:false}).waitFor();assert.equal((await calls(page,'cl360_saas_commercial_overview')).length,0);
 await page.getByLabel('Código de autenticación').fill('123456');await page.getByRole('button',{name:'Verificar código'}).click();await page.getByRole('heading',{name:'Seguimiento comercial'}).waitFor();assert.equal((await calls(page,'cl360_saas_commercial_overview')).length,1);
 await page.getByRole('button',{name:'Cerrar sesión'}).click();await page.getByRole('heading',{name:'Acceso privado'}).waitFor();assert.equal(await page.locator('.commercial-client').count(),0);
 await page.goto(url+'?mode=anonymous');await page.getByRole('heading',{name:'Acceso privado'}).waitFor();assert.equal(await page.evaluate(()=>window.rpcCalls.length),0);
 await page.goto(url+'?mode=malformed');await page.getByText('No se comprobó autorización del titular comercial.',{exact:false}).waitFor();assert.equal(await page.locator('#workspace').isVisible(),false);
 await page.goto(url+'?mode=empty');await page.getByText('No hay espacios CL360 registrados.',{exact:true}).waitFor();assert.deepEqual(errors,[]);await page.close();console.log('PASS: owner only, AAL2, challenge, pause/resume confirmation, stale action, audit and no overflow '+width);
}
const page=await open(390);
await page.goto(url+'?mode=enroll');
await page.getByRole('button',{name:'Configurar autenticador'}).waitFor();assert.equal(await page.evaluate(()=>window.enrollCalls),0);
assert.equal(await page.getByRole('button',{name:'Configurar autenticador'}).isEnabled(),false);
assert.match(await page.locator('#enrollment-consent').innerText(),/puede cerrar otras sesiones/);
await page.getByLabel('Entiendo y deseo configurar mi autenticador.').check();await page.getByRole('button',{name:'Configurar autenticador'}).click();
await page.getByRole('button',{name:'Mostrar clave manual'}).waitFor();
assert.equal(await page.evaluate(()=>window.enrollCalls),1);
assert.match(await page.locator('#setup-qr').getAttribute('src'),/^data:image\/svg\+xml/);
await page.getByRole('button',{name:'Mostrar clave manual'}).click();assert.equal(await page.locator('#manual-key').inputValue(),'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');
assert.equal(await page.evaluate(()=>JSON.stringify(localStorage).includes('AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA')||JSON.stringify(sessionStorage).includes('AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA')),false);
await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));});
assert.equal(await page.locator('#manual-key').inputValue(),'');assert.equal(await page.locator('#setup-qr').getAttribute('src'),null);
await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:false});document.dispatchEvent(new Event('visibilitychange'));});
await page.getByRole('button',{name:'Mostrar clave manual'}).waitFor();
await page.getByLabel('Código de autenticación').fill('000000');await page.getByRole('button',{name:'Verificar código'}).click();await page.getByText('No se pudo comprobar el código.',{exact:false}).waitFor();assert.equal((await calls(page,'cl360_saas_commercial_overview')).length,0);
await page.getByLabel('Código de autenticación').fill('123456');await page.getByRole('button',{name:'Verificar código'}).click();
await page.getByText('El segundo factor quedó verificado.',{exact:false}).waitFor();assert.equal(await page.locator('#setup-qr').getAttribute('src'),null);assert.equal(await page.locator('#manual-key').inputValue(),'');assert.equal((await calls(page,'cl360_saas_commercial_overview')).length,0);
await page.evaluate(()=>window.activateOwner());await page.getByRole('button',{name:'Comprobar autorización'}).click();await page.getByRole('heading',{name:'Seguimiento comercial'}).waitFor();console.log('PASS: private MFA enrollment, acknowledgement, ephemeral QR/key, hide on blur, incorrect code, explicit server activation');
await page.goto(url+'?mode=enroll');await page.getByLabel('Entiendo y deseo configurar mi autenticador.').check();await page.getByRole('button',{name:'Configurar autenticador'}).click();await page.getByRole('button',{name:'Cancelar configuración'}).waitFor();await page.getByRole('button',{name:'Cancelar configuración'}).click();await page.getByText('Configuración cancelada.',{exact:false}).waitFor();assert.equal(await page.locator('#setup-qr').getAttribute('src'),null);assert.equal(await page.evaluate(()=>window.enrollCalls),1);
await page.getByRole('button',{name:'Comprobar autorización'}).click();await page.getByText('Existe un factor registrado o pendiente.',{exact:false}).waitFor();assert.equal(await page.getByRole('button',{name:'Configurar autenticador'}).isVisible(),false);
await page.goto(url+'?mode=pending-factor');await page.getByText('Existe un factor registrado o pendiente.',{exact:false}).waitFor();assert.equal(await page.evaluate(()=>window.enrollCalls),0);
await page.goto(url+'?mode=revoked-enroll');await page.getByLabel('Entiendo y deseo configurar mi autenticador.').check();await page.getByRole('button',{name:'Configurar autenticador'}).click();await page.getByText('La autorización cambió.',{exact:false}).waitFor();assert.equal(await page.locator('#setup-qr').getAttribute('src'),null);
await page.goto(url+'?mode=enroll');await page.getByLabel('Entiendo y deseo configurar mi autenticador.').check();await page.getByRole('button',{name:'Configurar autenticador'}).click();await page.getByRole('button',{name:'Mostrar clave manual'}).waitFor();await page.getByRole('button',{name:'Mostrar clave manual'}).click();
await page.evaluate(()=>{window.denyNext=true;window.emitAuthRefresh();});await page.getByText('La autorización de configuración venció o cambió.',{exact:false}).waitFor();assert.equal(await page.locator('#setup-qr').getAttribute('src'),null);assert.equal(await page.locator('#manual-key').inputValue(),'');assert.equal(await page.locator('#factor-form').isVisible(),false);
await page.goto(url+'?mode=bad-qr');await page.getByLabel('Entiendo y deseo configurar mi autenticador.').check();await page.getByRole('button',{name:'Configurar autenticador'}).click();await page.getByRole('button',{name:'Mostrar clave manual'}).waitFor();assert.equal(await page.locator('#setup-qr').getAttribute('src'),null);assert.equal(await page.locator('#factor-form').isVisible(),true);
console.log('PASS: cancellation preserves pending factor and prevents duplicate, revoked grant never displays secret, old refreshed session clears QR, hostile QR discarded');
await page.goto(url+'?mode=trial');await page.getByText('Autorización de prueba o interna · consulta únicamente',{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'Pausar acceso CL360'}).count(),0);assert.equal(await page.getByRole('button',{name:'Reanudar acceso CL360'}).count(),0);console.log('PASS: trial/internal access record is read-only');
await page.goto(url+'?mode=page');await page.getByRole('button',{name:'Cargar más clientes'}).click();await page.getByText('51 espacios cargados').waitFor();assert.equal(await page.locator('.commercial-client').count(),51);assert.equal((await calls(page,'cl360_saas_commercial_overview')).at(-1).args.p_after,'40000000-0000-0000-0000-000000000050');assert.equal(await page.getByRole('button',{name:'Cargar más clientes'}).isVisible(),false);await page.close();console.log('PASS: keyset pagination');
// New-client approval is a separate, explicit owner-only action, with no automatic submit.
for(const width of [1200,390,320]){
 const p=await open(width);const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto(url+'?mode=new-trial');await p.getByRole('button',{name:'Aprobar y activar prueba'}).waitFor();
 assert.equal(await p.locator('.commercial-trial-card').count(),2);assert.equal(await p.locator('.commercial-trial-card img').count(),0);assert.equal(await p.getByRole('button',{name:'Aprobar y activar prueba'}).count(),1);
 assert.match(await p.locator('.commercial-trial-card').last().innerText(),/requiere verificación/);
 assert.equal((await calls(p,'cl360_saas_commercial_approve_trial')).length,0);
 p.once('dialog',d=>d.dismiss());await p.getByRole('button',{name:'Aprobar y activar prueba'}).click();assert.equal((await calls(p,'cl360_saas_commercial_approve_trial')).length,0);
 await p.evaluate(()=>window.staleNext=true);p.once('dialog',d=>d.accept());await p.getByRole('button',{name:'Aprobar y activar prueba'}).click();
 await p.getByText('No se confirmó la activación.',{exact:false}).waitFor();assert.equal(await p.getByRole('button',{name:'Aprobar y activar prueba'}).count(),1);
 await p.evaluate(()=>window.staleNext=false);p.once('dialog',d=>{assert.match(d.message(),/No se publica/);void d.accept()});await p.getByRole('button',{name:'Aprobar y activar prueba'}).click();
 await p.getByText('Prueba activada. El cliente puede entrar',{exact:false}).waitFor();assert.equal(await p.locator('.commercial-trial-card').count(),1);assert.equal(await p.getByRole('button',{name:'Aprobar y activar prueba'}).count(),0);
 assert.deepEqual((await calls(p,'cl360_saas_commercial_approve_trial')).at(-1).args,{p_applicant:'79000000-0000-0000-0000-000000000001',p_expected_received_at:'2026-12-28T15:00:00.123456Z',p_expected_state:'received'});
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);await p.close();
 console.log('PASS: scoped approval, confirmation, stale handling, blocked request, no overflow '+width);
}
const unavailable=await open(390);await unavailable.goto(url+'?mode=queue-error');await unavailable.getByText('No se pudo confirmar el estado de las solicitudes.',{exact:false}).waitFor();assert.equal(await unavailable.getByRole('button',{name:'Aprobar y activar prueba'}).count(),0);assert.equal(await unavailable.locator('#workspace').isVisible(),true);await unavailable.close();
const googlePage=await open(390);
await googlePage.goto('https://conexionlaboral360.app/saas/platform/commercial/?mode=anonymous');
await googlePage.getByRole('button',{name:'Continuar con Google'}).waitFor();
assert.equal(await googlePage.locator('#workspace').isVisible(),false);
assert.equal(await googlePage.evaluate(()=>window.rpcCalls.length),0);
await googlePage.getByRole('button',{name:'Continuar con Google'}).click();
await googlePage.waitForURL(u=>u.hostname==='qwxydjotwhniahaovrff.supabase.co'&&u.pathname==='/auth/v1/authorize');
assert.equal(new URL(googlePage.url()).searchParams.get('redirect_to'),'https://conexionlaboral360.app/crm/');
await googlePage.close();console.log('PASS: mobile owner login starts Google at existing callback; no data before authorization');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
