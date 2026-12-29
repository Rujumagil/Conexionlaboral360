(()=>{'use strict';
const $=id=>document.getElementById(id);
const auth=window.supabase?.createClient('https://qwxydjotwhniahaovrff.supabase.co','sb_publishable_17NekbDHp_ssL_Pf-CnqPg_v0acxqn3',{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,flowType:'pkce'}});
const workspace=$('workspace'),login=$('login'),logout=$('logout'),status=$('status'),more=$('more'),verify=$('verification'),factorForm=$('factor-form');
const consent=$('enrollment-consent'),setup=$('enrollment-setup'),secrets=$('secret-view'),recheck=$('recheck'),enroll=$('enroll');
const trialLabels={received:'Solicitudes recibidas',prepared:'Preparadas',activated:'Activaciones registradas',current:'Pruebas no vencidas'};
const metricLabels={active_memberships:'Accesos activos',vacancies:'Vacantes activas',application_records:'Registros ATS',hiring_records:'Registros de contratación',thay_reservations:'Reservas THAY',thay_confirmed:'Respuestas confirmadas',thay_unreconciled:'Por conciliar'};
const fmt=new Intl.DateTimeFormat('es-MX',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Mexico_City'});
const labels={active:'Activo',pending:'Pendiente',suspended:'Pausado',unavailable:'No disponible'};
const ownerStates=new Set(['authorized','challenge','enroll','pending','awaiting_activation','recovery_required','denied']);
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const count=x=>Number.isSafeInteger(x)&&x>=0;
const node=(tag,text)=>{const el=document.createElement(tag);el.textContent=text;return el;};
let revision=0,actor=null,busy=false,cursor=null,factorId=null,setupData=null,setupTimer=null,mode=null,rows=[];
let trialRows=[],trialCursor=null,trialBusy=false;
const trialBlocked={self:'No puedes aprobar tu propia solicitud.',consent:'El consentimiento no está verificado.',identity:'La cuenta requiere verificación de identidad.',membership:'La cuenta ya tiene acceso a una empresa.'};
function clearTrial(){trialRows=[];trialCursor=null;trialBusy=false;$('trial-requests').replaceChildren();$('trial-more').hidden=true;$('trial-more').disabled=false;$('trial-refresh').disabled=false;$('trial-empty').hidden=true;$('trial-status').textContent='Consultando solicitudes…';}
function hideSecrets(){
 secrets.hidden=true;$('setup-qr').removeAttribute('src');$('setup-qr').hidden=true;
 $('manual-key').value='';$('manual-key').type='password';$('manual-key-label').hidden=true;
 $('reveal-key').textContent='Mostrar clave manual';
}
function forgetSetup(){hideSecrets();if(setupTimer!==null)clearTimeout(setupTimer);setupTimer=null;setupData=null;factorId=null;setup.hidden=true;$('factor-code').value='';}
function clear(){revision++;clearTrial();actor=null;busy=false;mode=null;forgetSetup();cursor=null;rows=[];workspace.hidden=true;verify.hidden=true;factorForm.hidden=true;consent.hidden=true;recheck.hidden=true;enroll.disabled=true;$('understood').checked=false;more.hidden=true;more.disabled=false;$('clients').replaceChildren();$('trials').replaceChildren();$('recent-access').replaceChildren();$('period').textContent='';$('loaded').textContent='';}
function showLogin(){clear();login.hidden=false;logout.hidden=true;status.textContent='Inicia sesión para verificar tu acceso privado.';}
function deny(){clear();login.hidden=true;logout.hidden=false;status.textContent='No se comprobó autorización del titular comercial. El panel permanece cerrado.';}
function pending(message){forgetSetup();consent.hidden=true;verify.hidden=false;factorForm.hidden=true;mode=null;recheck.hidden=false;$('verification-note').textContent=message;status.textContent='Panel privado cerrado.';}
async function ownerState(v){const r=await auth.rpc('cl360_saas_commercial_owner_state');if(v!==revision)return null;if(r.error||!ownerStates.has(r.data))throw Error();return r.data;}
function valid(data){return data&&/^\d{4}-\d{2}-01$/.test(data.month)&&Array.isArray(data.clients)&&data.clients.length<=50&&
  data.billing_configured===false&&data.monetary_usage_attributed===false&&data.candidate_quality_certified===false&&Array.isArray(data.recent_access)&&data.recent_access.length<=12&&
  data.recent_access.every(x=>x&&typeof x.company==='string'&&typeof x.workspace==='string'&&Object.hasOwn(labels,x.previous_status)&&Object.hasOwn(labels,x.next_status)&&Number.isFinite(Date.parse(x.at)))&&
  Object.keys(trialLabels).every(k=>count(data.trials?.[k]))&&data.clients.every(x=>x&&uuid.test(x.workspace_id)&&
  typeof x.company==='string'&&typeof x.workspace==='string'&&Object.hasOwn(labels,x.status)&&typeof x.can_pause==='boolean'&&typeof x.can_resume==='boolean'&&['standard','trial_or_internal'].includes(x.access_mode)&&
  (x.access_mode==='standard'||(!x.can_pause&&!x.can_resume))&&
  (!x.can_pause||x.status==='active')&&(!x.can_resume||x.status==='suspended')&&
  Object.keys(metricLabels).every(k=>count(x[k]))&&x.thay_confirmed<=x.thay_reservations&&x.thay_unreconciled<=x.thay_reservations);}
function metricList(dest,metrics,values){dest.replaceChildren();for(const [key,title] of Object.entries(metrics)){const d=document.createElement('div');d.append(node('dt',title),node('dd',String(values[key])));dest.append(d);}}
async function changeAvailability(x,button,v){
 if(v!==revision||mode!=='authorized'||busy||trialBusy||(!x.can_pause&&!x.can_resume))return;
 const expected=x.status,next=x.can_pause?'suspended':'active',label=x.can_pause?'Pausar':'Reanudar';
 if(!confirm(label+' el acceso CL360 de '+x.company+' · '+x.workspace+'? Estado actual: '+labels[expected]+'. No modifica cuentas, otros productos ni facturación.'))return;
 busy=true;button.disabled=true;status.textContent='Verificando autorización de titular…';
 try{
   if(await ownerState(v)!=='authorized'){if(v===revision)deny();return;}
   const r=await auth.rpc('cl360_saas_commercial_set_availability',{p_workspace:x.workspace_id,p_expected:expected,p_next:next});if(v!==revision)return;
   if(r.error||r.data!==next){busy=false;await load();if(v===revision&&mode==='authorized')status.textContent='No se confirmó el cambio. Consulta el estado actualizado antes de reintentar.';return;}
   busy=false;await load();if(v===revision&&mode==='authorized')status.textContent='Cambio confirmado y auditado.';
 }catch{if(v===revision)deny();}finally{if(v===revision){busy=false;button.disabled=false;}}
}
const intakeKinds={direct_employer:'Empresa',agency:'Agencia',independent_recruiter:'Reclutador independiente'};
const intakeNotices={available:'Aviso declarado disponible',needs_guidance:'Requiere orientación sobre aviso'};
const intakeChannels={web:'Bolsa web',messenger:'Messenger',whatsapp:'WhatsApp Business',multiple:'Varios canales'};
function validDeclaration(d){return d==null||(d&&typeof d==='object'&&!Array.isArray(d)&&Object.keys(d).length===6&&d.version==='cl360-company-intake-v1'&&Object.hasOwn(intakeKinds,d.customer_kind)&&Object.hasOwn(intakeNotices,d.notice_status)&&Object.hasOwn(intakeChannels,d.preferred_channel)&&d.authorized===true&&d.no_candidate_documents===true);}
function validTrial(data){return Array.isArray(data)&&data.length<=25&&data.every(x=>x&&uuid.test(x.user_id)&&Number.isFinite(Date.parse(x.received_at))&&['received','prepared'].includes(x.state)&&
  ['company_name','industry','job_title','city','region','shift','job_description'].every(k=>typeof x[k]==='string')&&typeof x.has_logo==='boolean'&&validDeclaration(x.onboarding_declaration)&&(x.blocked_reason===null||Object.hasOwn(trialBlocked,x.blocked_reason)));}
function renderTrialRequests(v){
 const list=$('trial-requests');list.replaceChildren();
 for(const x of trialRows){
  const li=node('li','');li.className='commercial-trial-card';const head=node('div','');head.className='trial-card-head';const group=node('div','');
  group.append(node('h3',x.company_name),node('p',x.industry||'Giro por confirmar'));const badge=node('span',x.state==='prepared'?'Preparada':'Recibida');badge.className='commercial-status pending';head.append(group,badge);li.append(head);
  const job=node('div','');job.className='trial-card-job';job.append(node('strong',x.job_title),node('p',x.city+', '+x.region),node('p',x.shift||'Horario por confirmar'));
  if(x.job_description)job.append(node('p',x.job_description));li.append(job);
  const when=node('p','Recibida: '+fmt.format(new Date(x.received_at))+' · '+(x.has_logo?'Logo recibido':'Sin logo'));when.className='hint';li.append(when);
  const d=x.onboarding_declaration;const compliance=node('div','');compliance.className='trial-card-job';compliance.append(node('strong','Privacidad y canales'));
  if(d){compliance.append(node('p',intakeKinds[d.customer_kind]+' · '+intakeNotices[d.notice_status]),node('p','Canal de interés: '+intakeChannels[d.preferred_channel]),node('p','Declaraciones recibidas: autorización y sin documentos de candidatos.'));}
  else{compliance.append(node('p','Solicitud anterior: declaración pendiente.'));}
  compliance.append(node('p','Contrato, aviso validado y conexión de Meta: pendientes de revisión; la prueba privada no los activa.'));li.append(compliance);
  if(x.blocked_reason){const warning=node('p',trialBlocked[x.blocked_reason]);warning.className='trial-warning';li.append(warning);}
  else{const b=node('button','Aprobar y activar prueba');b.type='button';b.className='commercial-access-button trial-approve';b.onclick=()=>void approveTrial(x,b,v);li.append(b);}
  list.append(li);
 }
 $('trial-empty').hidden=trialRows.length!==0;
}
async function loadTrialQueue(v=revision,append=false){
 if(v!==revision||mode!=='authorized'||trialBusy)return;
 trialBusy=true;$('trial-refresh').disabled=true;$('trial-more').disabled=true;$('trial-status').textContent='Consultando solicitudes…';
 if(!append){trialRows=[];trialCursor=null;$('trial-requests').replaceChildren();$('trial-empty').hidden=true;$('trial-more').hidden=true;}
 try{
   const r=await auth.rpc('cl360_saas_commercial_trial_queue',{p_after:append?trialCursor?.received_at:null,p_after_user:append?trialCursor?.user_id:null});if(v!==revision)return;
   if(r.error?.code==='42501'){deny();return;}
   if(r.error||!validTrial(r.data)||new Set(r.data.map(x=>x.user_id)).size!==r.data.length||r.data.some(x=>trialRows.some(y=>y.user_id===x.user_id)))throw Error();
   trialRows=trialRows.concat(r.data);trialCursor=r.data.at(-1)??trialCursor;
   renderTrialRequests(v);$('trial-more').hidden=r.data.length!==25;$('trial-status').textContent=trialRows.length+' '+(trialRows.length===1?'solicitud pendiente':'solicitudes pendientes');
 }catch{if(v===revision){trialRows=[];trialCursor=null;$('trial-requests').replaceChildren();$('trial-empty').hidden=true;$('trial-more').hidden=true;$('trial-status').textContent='No se pudo confirmar el estado de las solicitudes. Actualiza antes de aprobar.';}}
 finally{if(v===revision){trialBusy=false;$('trial-refresh').disabled=false;$('trial-more').disabled=false;}}
}
async function approveTrial(x,button,v){
 if(v!==revision||mode!=='authorized'||busy||trialBusy||x.blocked_reason!==null||!trialRows.some(y=>y===x))return;
 if(!confirm('¿Aprobar la prueba de 30 días para '+x.company_name+' · '+x.job_title+'? Se habilitará su espacio privado y una vacante. No se publica, no se conecta ningún canal y no hay cobro automático.'))return;
 busy=true;button.disabled=true;$('trial-status').textContent='Verificando autorización de Dirección…';
 try{
  if(await ownerState(v)!=='authorized'){if(v===revision)deny();return;}
  const r=await auth.rpc('cl360_saas_commercial_approve_trial',{p_applicant:x.user_id,p_expected_received_at:x.received_at,p_expected_state:x.state});if(v!==revision)return;
  const ok=!r.error&&r.data?.state==='activated'&&Number.isFinite(Date.parse(r.data.expires_at));
  if(r.error?.code==='42501'){busy=false;await load();if(v===revision&&mode==='authorized')$('trial-status').textContent='La solicitud no está habilitada para activación. Consulta el estado actualizado.';return;}
  busy=false;await load();if(v!==revision||mode!=='authorized')return;
  $('trial-status').textContent=ok?'Prueba activada. El cliente puede entrar a su espacio; falta configurar la publicación.':'No se confirmó la activación. Consulta el estado actualizado antes de reintentar.';
 }catch{if(v===revision){busy=false;await load();if(v===revision&&mode==='authorized')$('trial-status').textContent='No se confirmó la activación. Consulta el estado actualizado antes de reintentar.';}}
 finally{if(v===revision){busy=false;button.disabled=false;}}
}
$('trial-refresh').onclick=()=>{if(!busy&&mode==='authorized')void loadTrialQueue();};
$('trial-more').onclick=()=>{if(!busy&&mode==='authorized'&&trialCursor)void loadTrialQueue(revision,true);};
function renderAudit(events){const list=$('recent-access');list.replaceChildren();for(const e of events){const li=document.createElement('li'),d=document.createElement('div'),at=node('time',fmt.format(new Date(e.at)));at.className='commercial-audit-date';at.dateTime=e.at;d.append(node('strong',e.company+' · '+e.workspace),node('p',labels[e.previous_status]+' → '+labels[e.next_status]));li.append(d,at);list.append(li);}$('audit-empty').hidden=events.length>0;}
function render(){const list=$('clients'),v=revision;list.replaceChildren();for(const x of rows){const li=document.createElement('li');li.className='commercial-client';li.append(node('h3',x.company),node('p',x.workspace));const badge=node('span',labels[x.status]);badge.className='commercial-status '+x.status;li.append(badge);if(x.access_mode==='trial_or_internal'){const kind=node('p','Autorización de prueba o interna · consulta únicamente');kind.className='hint';li.append(kind);}const metrics=document.createElement('dl');metricList(metrics,metricLabels,x);li.append(metrics);if(x.can_pause||x.can_resume){const b=node('button',x.can_pause?'Pausar acceso CL360':'Reanudar acceso CL360');b.type='button';b.className='commercial-access-button';b.onclick=()=>void changeAvailability(x,b,v);li.append(b);}list.append(li);} $('loaded').textContent=rows.length+' '+(rows.length===1?'espacio cargado':'espacios cargados');$('empty').hidden=rows.length!==0;}
async function load(append=false){if(!actor||busy||trialBusy||mode!=='authorized')return;const v=revision;busy=true;more.disabled=true;status.textContent='Verificando autorización y registros…';
  if(!append){workspace.hidden=true;rows=[];$('clients').replaceChildren();$('trials').replaceChildren();$('recent-access').replaceChildren();$('period').textContent='';}
  try{const result=await auth.rpc('cl360_saas_commercial_overview',{p_after:append?cursor:null});if(v!==revision)return;
    if(result.error||!valid(result.data))throw Error();const data=result.data;
    if(append&&$('period').textContent!==data.month)throw Error();
    if(append&&data.clients.some(x=>rows.some(y=>y.workspace_id===x.workspace_id)))throw Error();
    rows=append?rows.concat(data.clients):data.clients;cursor=data.clients.at(-1)?.workspace_id??cursor;
    $('period').textContent=data.month;metricList($('trials'),trialLabels,data.trials);render();renderAudit(data.recent_access);more.hidden=data.clients.length!==50;if(!append)await loadTrialQueue(v);if(v!==revision||mode!=='authorized')return;workspace.hidden=false;status.textContent='Control comercial autorizado. Solo cambios explícitos de acceso CL360; sin operaciones de cobro.';
  }catch{if(v===revision)deny();}finally{if(v===revision){busy=false;more.disabled=false;}}}
async function factors(v){const r=await auth.auth.mfa.listFactors();if(v!==revision)return null;if(r.error||!Array.isArray(r.data?.all)||!Array.isArray(r.data?.totp))throw Error();return r.data;}
async function start(){clear();const v=revision;
 try{const r=await auth.auth.getUser();if(v!==revision)return;if(r.error||!r.data?.user?.id){showLogin();return;}
   actor=r.data.user.id;login.hidden=true;logout.hidden=false;
   const state=await ownerState(v);if(v!==revision)return;
   if(state==='denied'){deny();return;}
   if(state==='pending'){pending('Se requiere una autorización específica de esta sesión reciente. Inicia sesión y solicita la revisión del titular.');return;}
   if(state==='recovery_required'){pending('La cuenta requiere recuperación supervisada. Esta vista no sustituye ni borra autenticadores.');return;}
   if(state==='awaiting_activation'){pending('El segundo factor quedó verificado. Falta la activación explícita del titular; todavía no se mostrará información comercial.');return;}
   const assurance=await auth.auth.mfa.getAuthenticatorAssuranceLevel();if(v!==revision)return;
   if(assurance.error)throw Error();
   if(state==='authorized'){if(assurance.data?.currentLevel!=='aal2'||assurance.data?.nextLevel!=='aal2')throw Error();mode='authorized';await load();return;}
   if(assurance.data?.currentLevel!=='aal1')throw Error();
   const list=await factors(v);if(v!==revision)return;
   verify.hidden=false;status.textContent='Se requiere segunda verificación. El panel permanece cerrado.';
   if(state==='challenge'){
      const verified=list.totp.find(f=>f.status==='verified'&&f.factor_type==='totp'&&uuid.test(f.id));
      if(!verified)throw Error();mode='challenge';factorId=verified.id;factorForm.hidden=false;
      $('verification-note').textContent='Introduce el código del autenticador ya registrado.';return;
   }
   if(state==='enroll'){
      if(list.all.length!==0){pending('Existe un factor registrado o pendiente. No se generará otro; solicita una revisión segura.');return;}
      mode='enroll';consent.hidden=false;$('verification-note').textContent='La sesión del titular puede configurar un autenticador. Esta autorización no concede todavía acceso a los registros.';return;
   }
   throw Error();
 }catch{if(v===revision)deny();}
}
// Supabase returns SVG QR. It is rendered only as a local data image and never as HTML.
function qrData(raw){
 if(typeof raw!=='string'||raw.length>400000)return null;
 let svg=raw.replace(/^data:image\/svg\+xml(?:;utf-8|;charset=utf-8)?,/i,'').trim();
 if(svg.startsWith('%3C')||svg.startsWith('%3c')){try{svg=decodeURIComponent(svg);}catch{return null;}}
 if(!svg.startsWith('<'))return null;
 const doc=new DOMParser().parseFromString(svg,'image/svg+xml');
 if(doc.documentElement.localName!=='svg'||doc.documentElement.namespaceURI!=='http://www.w3.org/2000/svg'||doc.querySelector('parsererror,script,foreignObject,image,use,iframe,object,a,style'))return null;
 for(const el of doc.querySelectorAll('*'))for(const at of el.attributes)if(/^on/i.test(at.name)||/(^|:)href$|^src$|^style$/i.test(at.name)||/url\s*\(/i.test(at.value))return null;
 return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(doc.documentElement));
}
function renderSecrets(){
 if(!setupData||document.hidden||Date.now()>=setupData.deadline)return;
 hideSecrets();secrets.hidden=false;
 if(setupData.qr){$('setup-qr').src=setupData.qr;$('setup-qr').hidden=false;}
}
async function checkSetupVisibility(){
 if(document.hidden){hideSecrets();$('factor-code').value='';return;}
 if(!setupData||mode!=='enroll')return;
 const v=revision;try{if(Date.now()>=setupData.deadline||await ownerState(v)!=='enroll'){if(v===revision)pending('La autorización de configuración venció o cambió. No se crearán nuevos factores.');return;}
 if(v===revision)renderSecrets();}catch{if(v===revision)deny();}
}
$('understood').onchange=()=>{enroll.disabled=!$('understood').checked||busy};
enroll.onclick=async()=>{
 if(mode!=='enroll'||busy||setupData||!$('understood').checked)return;const v=revision;busy=true;enroll.disabled=true;
 try{
   if(await ownerState(v)!=='enroll'){if(v===revision)deny();return;}
   const list=await factors(v);if(v!==revision)return;if(list.all.length!==0){pending('Existe un factor pendiente o registrado. No se generará otro.');return;}
   // The Auth method operates exclusively on the signed-in user's account.
   const r=await auth.auth.mfa.enroll({factorType:'totp',friendlyName:'CL360 titular'});if(v!==revision)return;
   if(r.error||r.data?.type!=='totp'||!uuid.test(r.data.id)||!(/^[A-Z2-7]{16,128}$/i.test(r.data.totp?.secret??'')))throw Error();
   if(await ownerState(v)!=='enroll'){if(v===revision)pending('La autorización cambió. No se mostrarán materiales de configuración.');return;}
   if(v!==revision)return;
   factorId=r.data.id;setupData={secret:r.data.totp.secret,qr:qrData(r.data.totp.qr_code),deadline:Date.now()+5*60*1000};
   consent.hidden=true;setup.hidden=false;factorForm.hidden=false;renderSecrets();
   $('verification-note').textContent='Escanea el QR o usa la clave manual, guarda el autenticador y verifica el código de seis dígitos.';
   setupTimer=setTimeout(()=>{if(v===revision)pending('El tiempo de configuración terminó. Solicita revisión del factor no verificado.');},5*60*1000);
 }catch{if(v===revision)pending('No se confirmó la configuración. Si hay un factor pendiente, solicita una revisión; no se creará otro automáticamente.');}
 finally{if(v===revision){busy=false;enroll.disabled=true;}}
};
$('reveal-key').onclick=()=>{
 if(!setupData||secrets.hidden||document.hidden||Date.now()>=setupData.deadline)return;
 const label=$('manual-key-label'),field=$('manual-key');
 if(label.hidden){field.value=setupData.secret;label.hidden=false;field.type='text';$('reveal-key').textContent='Ocultar clave manual';}
 else{field.value='';field.type='password';label.hidden=true;$('reveal-key').textContent='Mostrar clave manual';}
};
$('cancel-setup').onclick=()=>{if(!setupData||busy)return;revision++;busy=false;pending('Configuración cancelada. No se han eliminado factores ni concedido acceso. El factor pendiente requiere revisión.');};
factorForm.onsubmit=async e=>{
 e.preventDefault();if(!factorId||busy||!['challenge','enroll'].includes(mode))return;
 const v=revision,b=$('factor-submit'),code=$('factor-code').value,expected=mode; $('factor-code').value='';
 if(!/^\d{6}$/.test(code))return;busy=true;b.disabled=true;$('cancel-setup').disabled=true;
 try{
   if(await ownerState(v)!==expected){if(v===revision)deny();return;}
   if(expected==='enroll'){
     if(!setupData||Date.now()>=setupData.deadline){pending('La configuración venció. No se verificó el factor.');return;}
     const list=await factors(v);if(v!==revision)return;
     if(!list.all.some(f=>f.id===factorId&&f.status==='unverified'&&f.factor_type==='totp')||list.all.some(f=>f.status==='verified')){deny();return;}
   }
   const r=await auth.auth.mfa.challengeAndVerify({factorId,code});if(v!==revision)return;
   if(r.error)throw Error();forgetSetup();await start(); // re-check live Auth, database session and activation
 }catch{if(v===revision){busy=false;status.textContent='No se pudo comprobar el código. No se mostraron datos.';}}
 finally{$('factor-code').value='';b.disabled=false;$('cancel-setup').disabled=false;}
};
$('login-form').onsubmit=async e=>{e.preventDefault();if(!auth)return;const v=revision,b=e.currentTarget.querySelector('button');b.disabled=true;
 try{const r=await auth.auth.signInWithPassword({email:$('email').value,password:$('password').value});if(v!==revision)return;if(r.error)throw Error();await start();}
 catch{if(v===revision)status.textContent='No se pudo iniciar sesión.';}finally{$('password').value='';b.disabled=false;}};
logout.onclick=async()=>{clear();try{await auth.auth.signOut({scope:'local'});}catch{}showLogin();};
$('refresh').onclick=()=>void start();more.onclick=()=>void load(true);recheck.onclick=()=>void start();
document.addEventListener('visibilitychange',()=>{
 if(mode==='authorized'){
   if(document.hidden){workspace.hidden=true;return;}
   void start();return;
 }
 void checkSetupVisibility();
});
window.addEventListener('pagehide',()=>{clear();$('password').value='';});window.addEventListener('pageshow',e=>{if(e.persisted)void start();});
if(!auth){status.textContent='Autenticación no disponible. El panel permanece cerrado.';return;}
auth.auth.onAuthStateChange((event,session)=>{
 if(event==='SIGNED_OUT'){showLogin();return;}
 if(actor&&session?.user?.id!==actor){showLogin();return;}
 if(actor&&['SIGNED_IN','TOKEN_REFRESHED','MFA_CHALLENGE_VERIFIED'].includes(event)){
   if(setupData){hideSecrets();setTimeout(()=>void checkSetupVisibility(),0);}
   else if(mode==='authorized'&&!busy){workspace.hidden=true;setTimeout(()=>void start(),0);}
 }
});
const googleAuth=window.cl360GoogleAuth?.mount({client:auth,serviceUrl:'https://qwxydjotwhniahaovrff.supabase.co',publicKey:'sb_publishable_17NekbDHp_ssL_Pf-CnqPg_v0acxqn3',form:$('login-form'),message:t=>{status.textContent=t;}});
void googleAuth?.check();
void start();
})();

