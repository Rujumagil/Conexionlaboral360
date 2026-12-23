(()=>{'use strict';
const $=id=>document.getElementById(id),safe=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const states={identity_review_pending:'Pendiente de revisión humana de identidad y representación.',identity_review_recorded:'Revisión de identidad registrada. La solicitud y su respuesta privada requieren el procedimiento de G&C; esto no es una resolución.'};
// NO production transport, account creation, login redirect, or query string credentials.
// Only injected synthetic RPC on explicit local QA. Future delivery must use
// authenticated session and tested private API, not this fixture hook.
if(!['localhost','127.0.0.1','[::1]'].includes(location.hostname))return;
// Real local bridge protocol, supplied by a disposable test proxy. No
// production endpoint, refresh/session persistence, URL credential or signup.
function localBridge(){
 let token=null,user=null,notify=()=>{};
 const allowed=new Set(['cl360_gc_portal_claim','cl360_gc_portal_my_case','cl360_gc_portal_invite','cl360_gc_portal_record_identity_review','cl360_gc_privacy_owner_status','cl360_gc_privacy_queue','cl360_gc_privacy_register_external']);
 async function request(path,body,bearer){
  const r=await fetch('/__privacy_qa/'+path,{method:'POST',headers:{'Content-Type':'application/json',...(bearer?{Authorization:'Bearer '+bearer}:{})},body:JSON.stringify(body),credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});
  const data=await r.json().catch(()=>null);return{ok:r.ok,data};
 }
 return{synthetic:true,actualLocalAuth:true,getSession:async()=>user?{user}:null,onSessionChange:fn=>{notify=fn},
  signIn:async(email,password)=>{token=null;user=null;const r=await request('auth/password',{email,password});if(!r.ok||!r.data||typeof r.data.access_token!=='string'||!safe.test(r.data.user?.id??'')){notify();return false;}token=r.data.access_token;user={id:r.data.user.id};notify();return true;},
  signOut:async()=>{const prior=token;token=null;user=null;notify();if(prior)try{await request('auth/logout',{},prior)}catch{}},
  rpc:async(name,args)=>{if(!token||!allowed.has(name))return{error:true,data:null};const original=token;const r=await request('rpc/'+name,args,original);return original!==token?{error:true,data:null}:{error:!r.ok,data:r.data};}
 };
}
const local=window.CL360_GC_PRIVACY_PORTAL_LOCAL===true;
const qa=local?localBridge():window.CL360_GC_PRIVACY_PORTAL_QA;
if(!qa||qa.synthetic!==true||typeof qa.getSession!=='function'||typeof qa.rpc!=='function')return;
let seq=0,pendingCase=null;
const W='055b611b-aefe-4f3b-a80e-74042f7ff166',types=new Set(['access','rectification','cancellation','opposition','limit_use','revoke_consent','other']);
function cleanResult(){ $('result').hidden=true;for(const id of ['case-folio','case-state','access-expiry'])$(id).textContent=''; }
function clearIssued(){ $('issued-code').textContent='';$('issued-code').hidden=true;$('clear-code').hidden=true; }
function clear(){seq++;$('invite-code').value='';$('folio').value='';$('status').textContent='';cleanResult();clearIssued();$('review-folio').value='';$('review-candidate').value='';$('confirm-binding').checked=false;$('issue-status').textContent='';$('issued-procedure').textContent='';for(const id of ['identity-folio','identity-grant','identity-evidence','identity-outcome','identity-representation'])$(id).value='';$('identity-confirm').checked=false;$('identity-status').textContent='';$('owner-cases').replaceChildren();$('queue-status').textContent='';$('new-case-status').textContent='';$('new-case-folio').textContent='';pendingCase=null;}
async function sessionId(){try{const session=await qa.getSession();return typeof session?.user?.id==='string'&&safe.test(session.user.id)?session.user.id:null;}catch{return null;}}
async function open(){const id=await sessionId();$('closed').hidden=true;if(local){$('local-login').hidden=!!id;$('session').hidden=!id;$('session-account').textContent=id?'Cuenta de prueba: '+id:'';}
 if(!id)return;$('case').hidden=false;
 if(local&&window.CL360_GC_PRIVACY_PORTAL_REVIEWER_LOCAL===true){
  const n=seq;try{const r=await qa.rpc('cl360_gc_privacy_owner_status',{p_workspace:W});const latest=await sessionId();if(n===seq&&latest===id&&!r?.error&&r.data===true)$('reviewer').hidden=false;}catch{}
 }
}
async function run(claim){
 const n=++seq;cleanResult();$('status').textContent='';const folio=$('folio').value.trim();let invite=$('invite-code').value;
 $('invite-code').value='';const uid=await sessionId();
 if(n!==seq)return;
 if(!uid||!safe.test(folio)||claim&&invite.length!==72){$('status').textContent='Sesión o datos de prueba no válidos.';return;}
 try{
  if(claim){const reply=await qa.rpc('cl360_gc_portal_claim',{p_case:folio,p_code:invite});invite='';
   if(n!==seq||await sessionId()!==uid)return;
   if(reply?.error||reply?.data!==true){$('status').textContent='No se pudo vincular el folio. Verifica los datos o solicita atención privada.';return;}
  }
  const reply=await qa.rpc('cl360_gc_portal_my_case',{p_case:folio});const current=await sessionId();
  if(n!==seq||current!==uid)return;
  const d=reply?.data;
  if(reply?.error||!d||d.folio!==folio||!Object.hasOwn(states,d.state)||!Number.isFinite(Date.parse(d.expires_at))){$('status').textContent='No hay acceso autorizado a este folio.';return;}
  $('case-folio').textContent=d.folio;$('case-state').textContent=states[d.state];$('access-expiry').textContent='Acceso temporal hasta: '+new Date(d.expires_at).toLocaleString('es-MX');
  $('result').hidden=false;
 }catch{if(n===seq)$('status').textContent='No se pudo consultar el folio.';}
}
$('claim-form').addEventListener('submit',e=>{e.preventDefault();void run(true);});$('view').onclick=()=>void run(false);$('clear').onclick=clear;
if(local){
 $('login').onsubmit=async e=>{e.preventDefault();const email=$('login-email').value,password=$('login-password').value;$('login-password').value='';$('login-status').textContent='';
  try{if(!await qa.signIn(email,password))$('login-status').textContent='Inicio de sesión no autorizado.';}catch{$('login-status').textContent='No se pudo iniciar sesión.';}};
 $('sign-out').onclick=()=>void qa.signOut();$('clear-code').onclick=clearIssued;
 async function loadCases(){const n=seq,uid=await sessionId();$('owner-cases').replaceChildren();$('queue-status').textContent='';
  if(!uid||$('reviewer').hidden)return;
  try{const r=await qa.rpc('cl360_gc_privacy_queue',{p_workspace:W,p_page:0});const current=await sessionId();
   if(n!==seq||current!==uid||$('reviewer').hidden)return;
   if(r?.error||!r?.data||!Array.isArray(r.data.cases)||r.data.cases.length>50){$('queue-status').textContent='No hay acceso autorizado a los folios.';return;}
   for(const row of r.data.cases){ if(!safe.test(row.folio??'')||!types.has(row.request_type)||!['received','in_review','waiting_information','completed','rejected'].includes(row.status))continue;
    const li=document.createElement('li');li.textContent=row.folio+' · '+row.request_type+' · '+row.status+' · recepción '+new Date(row.received_at).toLocaleString('es-MX')+' · plazo '+new Date(row.due_at).toLocaleString('es-MX');$('owner-cases').append(li);}
   $('queue-status').textContent='Folios autorizados (máximo 50). Sin datos de contacto ni detalles.';
  }catch{if(n===seq)$('queue-status').textContent='No se pudo consultar los folios.';}
 }
 $('load-cases').onclick=()=>void loadCases();
 $('new-case').onsubmit=async e=>{e.preventDefault();const n=++seq,uid=await sessionId();$('new-case-status').textContent='';$('new-case-folio').textContent='';
  const type=$('request-type').value,received=new Date($('received-date').value),due=new Date($('due-date').value);
  if(n!==seq||!uid||$('reviewer').hidden||!types.has(type)||!Number.isFinite(received.getTime())||!Number.isFinite(due.getTime())||received.getTime()>Date.now()||due<received){$('new-case-status').textContent='Comprueba las fechas y el tipo de solicitud.';return;}
  const key=[type,received.toISOString(),due.toISOString()].join('|');
  if(pendingCase&&pendingCase.key!==key){$('new-case-status').textContent='Hay un registro de resultado incierto: reintenta los mismos datos o consulta los folios.';return;}
  pendingCase??={key,id:crypto.randomUUID()};const id=pendingCase.id;
  try{const r=await qa.rpc('cl360_gc_privacy_register_external',{p_workspace:W,p_request:id,p_type:type,p_received:received.toISOString(),p_due:due.toISOString()});const current=await sessionId();
   if(n!==seq||current!==uid)return;
   if(r?.error||r?.data!==true){$('new-case-status').textContent='No se confirmó el registro. Consulta los folios antes de reintentar.';return;}
   pendingCase=null;$('new-case-folio').textContent=id;$('review-folio').value=id;$('new-case-status').textContent='Folio registrado, pendiente de revisión. No se han borrado ni enviado datos.';void loadCases();
  }catch{if(n===seq)$('new-case-status').textContent='Resultado incierto. Consulta los folios y no generes otro caso.';}
 };
 $('issue').onsubmit=async e=>{e.preventDefault();const n=++seq;clearIssued();$('issue-status').textContent='';
  const folio=$('review-folio').value.trim(),candidate=$('review-candidate').value.trim(),uid=await sessionId();
  if(n!==seq||!uid||!safe.test(folio)||!safe.test(candidate)||!$('confirm-binding').checked)return;
  try{const r=await qa.rpc('cl360_gc_portal_invite',{p_workspace:'055b611b-aefe-4f3b-a80e-74042f7ff166',p_case:folio,p_candidate:candidate});const current=await sessionId();
   if(n!==seq||current!==uid)return;
   if(r?.error||!r?.data||typeof r.data.code!=='string'||r.data.code.length!==72){$('issue-status').textContent='No se emitió una invitación; confirma permisos y estado del caso.';return;}
   if(!safe.test(r.data.grant_id??'')||typeof r.data.procedure_version!=='string'||r.data.procedure_version.length>80){$('issue-status').textContent='Invitación sin confirmación completa; revisa el folio.';return;}
   $('identity-folio').value=folio;$('identity-grant').value=r.data.grant_id;$('issued-procedure').textContent='Versión del procedimiento aprobado: '+r.data.procedure_version;
   $('issued-code').textContent=r.data.code;$('issued-code').hidden=false;$('clear-code').hidden=false;$('issue-status').textContent='Código de prueba generado una vez. No compartir por chat ni URL.';
  }catch{if(n===seq)$('issue-status').textContent='No se pudo confirmar la invitación; revisa el folio antes de reemitir.';}};
 $('identity-review').onsubmit=async e=>{e.preventDefault();const n=++seq;$('identity-status').textContent='';
  const folio=$('identity-folio').value.trim(),grant=$('identity-grant').value.trim(),ref=$('identity-evidence').value.trim(),outcome=$('identity-outcome').value,representation=$('identity-representation').value,uid=await sessionId();
  if(n!==seq||!uid||![folio,grant,ref].every(v=>safe.test(v))||!['verified','needs_review'].includes(outcome)||!['self','authorized_representative','unconfirmed'].includes(representation)||outcome==='verified'&&representation==='unconfirmed'||!$('identity-confirm').checked){$('identity-status').textContent='Completa la revisión conforme al procedimiento, sin introducir datos personales.';return;}
  try{const r=await qa.rpc('cl360_gc_portal_record_identity_review',{p_workspace:'055b611b-aefe-4f3b-a80e-74042f7ff166',p_case:folio,p_grant:grant,p_review_ref:ref,p_representation:representation,p_outcome:outcome});const current=await sessionId();
   if(n!==seq||current!==uid)return;
   if(r?.error||r?.data!==true){$('identity-status').textContent='No se registró la revisión; confirma alcance, versión y estado.';return;}
   $('identity-evidence').value='';$('identity-confirm').checked=false;$('identity-status').textContent='Revisión humana registrada. No se resolvió la solicitud ni se entregaron datos.';
  }catch{if(n===seq)$('identity-status').textContent='No se pudo confirmar la revisión.';}
 };
}
if(typeof qa.onSessionChange==='function')qa.onSessionChange(()=>{clear();$('case').hidden=true;$('reviewer').hidden=true;$('session').hidden=true;$('closed').hidden=false;void open();});
void open();
})();
