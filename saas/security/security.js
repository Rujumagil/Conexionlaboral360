(()=>{'use strict';
const $=id=>document.getElementById(id), auth=window.supabase?.createClient('https://qwxydjotwhniahaovrff.supabase.co','sb_publishable_17NekbDHp_ssL_Pf-CnqPg_v0acxqn3',{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,flowType:'pkce'}});
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
let rev=0,actor=null,state=null,factorId=null,setupData=null,expiryTimer=null,busy=false,rollout='enrollment';
const msg=t=>{$('status').textContent=t;};
const visible=(id,show=true)=>{$(id).hidden=!show;};
function hideMaterial(){const qr=$('qr');qr.removeAttribute('src');qr.hidden=true;$('manual').value='';$('manual').type='password';visible('manual-label',false);$('reveal').textContent='Mostrar clave manual';$('code').value='';}
function reset(){rev++;actor=null;state=null;factorId=null;busy=false;rollout='enrollment';setupData=null;clearTimeout(expiryTimer);hideMaterial();for(const id of ['login','enrollment','setup','verify','protected','audit','grace-return'])visible(id,false);$('audit-results').replaceChildren();$('understood').checked=false;$('enroll').disabled=true;$('submit').disabled=false;$('cancel').disabled=false;}
function blocked(t){reset();msg(t);visible('login',true);}
async function live(n){const r=await auth.rpc('cl360_saas_mfa_status');if(n!==rev)return null;if(r.error||!['denied','verified','challenge','enroll','legacy_grace','recovery_required'].includes(r.data))throw Error();return r.data;}
async function stage(n){const r=await auth.rpc('cl360_saas_mfa_rollout_state');if(n!==rev)return null;if(r.error||!['enrollment','enforced'].includes(r.data))throw Error();return r.data;}
async function own(n){const r=await auth.auth.getUser();if(n!==rev)return null;if(r.error||!uuid.test(r.data?.user?.id??''))return null;return r.data.user.id;}
async function factors(n){const r=await auth.auth.mfa.listFactors();if(n!==rev)return null;if(r.error||!Array.isArray(r.data?.all))throw Error();return r.data.all;}
function qrData(raw){
 if(typeof raw!=='string'||raw.length>400000)return null;
 let svg=raw.replace(/^data:image\/svg\+xml(?:;utf-8|;charset=utf-8)?,/i,'').trim();
 if(/^%3c/i.test(svg)){try{svg=decodeURIComponent(svg);}catch{return null;}}
 if(!svg.startsWith('<'))return null;
 const doc=new DOMParser().parseFromString(svg,'image/svg+xml');
 if(doc.documentElement.localName!=='svg'||doc.documentElement.namespaceURI!=='http://www.w3.org/2000/svg'||doc.querySelector('parsererror,script,foreignObject,image,use,iframe,object,a,style'))return null;
 for(const el of doc.querySelectorAll('*'))for(const at of el.attributes)if(/^on/i.test(at.name)||/(^|:)href$|^src$|^style$/i.test(at.name)||/url\s*\(/i.test(at.value))return null;
 return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(doc.documentElement));
}
function renderMaterial(){if(!setupData||document.hidden||Date.now()>=setupData.deadline)return;hideMaterial();if(setupData.qr){$('qr').src=setupData.qr;$('qr').hidden=false;}}
async function loadAudit(n){try{const r=await auth.rpc('cl360_saas_legacy_access_summary');if(n!==rev||r.error||!r.data||!Array.isArray(r.data.roles)||!Number.isSafeInteger(r.data.mfa_grace_remaining))return;const rows=$('audit-results');rows.replaceChildren();for(const x of r.data.roles.slice(0,200)){if(typeof x.workspace!=='string'||typeof x.shared_role!=='string'||!['active_shared','product','grandfathered','verified_totp'].every(k=>Number.isSafeInteger(x[k])&&x[k]>=0))return;const p=document.createElement('p'),b=document.createElement('strong');p.className='role';b.textContent=x.workspace+' · '+x.shared_role;p.append(b,document.createTextNode(x.active_shared+' accesos · '+x.product+' de producto · '+x.grandfathered+' heredados · '+x.verified_totp+' con TOTP'));rows.append(p);}$('audit-note').textContent=r.data.mfa_grace_remaining+' cuentas existentes pendientes de verificación. '+(Number.isSafeInteger(r.data.implicit_superadmin_scopes)?r.data.implicit_superadmin_scopes:0)+' alcances de administración compartida para revisar.';visible('audit');}catch{/* No audit information on unsuccessful authorization. */}}
async function start(){
 reset();const n=rev;msg('Comprobando identidad y sesión…');
 if(!auth){blocked('Servicio de autenticación no disponible.');return;}
 try{const uid=await own(n);if(n!==rev)return;if(!uid){blocked('Inicia sesión con tu cuenta autorizada.');return;}actor=uid;state=await live(n);if(n!==rev)return;
  if(state==='denied'){blocked('No se pudo verificar tu acceso de CL360.');return;}
  rollout=await stage(n);if(n!==rev)return;
  $('understood-note').textContent=rollout==='enforced'?'Entiendo que después de verificar mi código, la segunda verificación será obligatoria.':'Entiendo que guardaremos esta verificación para preparar el doble factor obligatorio y debo conservar mi autenticador.';
  if(state==='recovery_required'){msg('Tu segundo factor necesita recuperación supervisada. No podemos sustituirlo ni borrar un autenticador aquí.');return;}
  if(state==='verified'){const r=await auth.rpc('cl360_saas_confirm_mfa');if(n!==rev)return;if(r.error||r.data!==true||await live(n)!=='verified')throw Error();visible('protected');$('protected-note').textContent=rollout==='enforced'?'Tu cuenta requerirá el autenticador para consultar datos de CL360.':'Tu autenticador ya quedó verificado. Los controles obligatorios de CL360 se activarán en la siguiente etapa, después de las pruebas.';msg('Sesión y autenticador confirmados.');void loadAudit(n);return;}
  const list=await factors(n);if(n!==rev)return;
  if(state==='challenge'){const f=list.find(x=>x.status==='verified'&&x.factor_type==='totp'&&uuid.test(x.id));if(!f)throw Error();factorId=f.id;visible('verify');msg('Introduce el código de tu autenticador registrado.');return;}
  if(!['enroll','legacy_grace'].includes(state))throw Error();
  if(list.some(f=>f.factor_type==='totp')){msg('Hay un autenticador previo sin completar. Solicita revisión del factor pendiente; no crearemos otro automáticamente.');visible('grace-return',state==='legacy_grace');visible('enrollment',state==='legacy_grace');$('understood').disabled=true;return;}
  $('understood').disabled=false;visible('enrollment');visible('grace-return',state==='legacy_grace');msg(rollout==='enrollment'?'Configura tu segundo factor. Esta etapa prepara la seguridad sin cambiar los permisos actuales de CL360.':state==='legacy_grace'?'Tu acceso existente sigue provisionalmente activo. Configura el segundo factor ahora.':'Antes de consultar datos de la empresa, necesitas verificar un segundo factor.');
 }catch{if(n===rev)blocked('No se pudo verificar el estado de seguridad. Revisa tu acceso antes de reintentar.');}
}
$('understood').onchange=()=>{$('enroll').disabled=!$('understood').checked||busy||$('understood').disabled;};
$('enroll').onclick=async()=>{
 if(busy||!$('understood').checked||!['legacy_grace','enroll'].includes(state)||setupData)return;
 const n=rev,expected=state;busy=true;$('enroll').disabled=true;
 try{
  if(await own(n)!==actor||await live(n)!==expected||n!==rev)throw Error();
  const list=await factors(n);if(n!==rev)return;if(list.some(f=>f.factor_type==='totp'))throw Error();
  const r=await auth.auth.mfa.enroll({factorType:'totp',friendlyName:'CL360 autenticador'});if(n!==rev)return;
  if(r.error||r.data?.type!=='totp'||!uuid.test(r.data.id)||!(/^[A-Z2-7]{16,128}$/i.test(r.data.totp?.secret??'')))throw Error();
  if(await own(n)!==actor||await live(n)!==expected||n!==rev)throw Error();
  factorId=r.data.id;setupData={secret:r.data.totp.secret,qr:qrData(r.data.totp.qr_code),deadline:Date.now()+300000};
  visible('enrollment',false);visible('setup');visible('verify');renderMaterial();msg('Escanea el QR o muestra la clave manual; luego verifica el código de seis dígitos.');
  expiryTimer=setTimeout(()=>{if(n===rev){reset();msg('El periodo de configuración terminó. No se borró el factor pendiente. Solicita revisión segura.');}},300000);
 }catch{if(n===rev){reset();msg('No se confirmó la configuración. Puede existir un factor pendiente; no reintentaremos automáticamente.');}}
 finally{if(n===rev)busy=false;}
};
$('reveal').onclick=()=>{if(!setupData||document.hidden||Date.now()>=setupData.deadline)return;if($('manual-label').hidden){$('manual').type='text';$('manual').value=setupData.secret;visible('manual-label');$('reveal').textContent='Ocultar clave manual';}else{$('manual').value='';$('manual').type='password';visible('manual-label',false);$('reveal').textContent='Mostrar clave manual';}};
$('cancel').onclick=()=>{if(!busy){reset();msg('Configuración cancelada, sin eliminar autenticadores. Si quedó uno pendiente solicita revisión.');}};
$('verify').onsubmit=async e=>{e.preventDefault();if(busy||!factorId||!state)return;const n=rev,expected=state,code=$('code').value; $('code').value='';if(!/^\d{6}$/.test(code))return;busy=true;$('submit').disabled=true;$('cancel').disabled=true;
 try{if(await own(n)!==actor||await live(n)!==expected||n!==rev)throw Error();
  if(setupData){if(Date.now()>=setupData.deadline)throw Error();const list=await factors(n);if(n!==rev)return;if(!list.some(f=>f.id===factorId&&f.status==='unverified'&&f.factor_type==='totp'))throw Error();}
  const r=await auth.auth.mfa.challengeAndVerify({factorId,code});if(n!==rev)return;if(r.error)throw Error();hideMaterial();await start();
 }catch{if(n===rev)msg('Código no confirmado. No se concedió acceso adicional; comprueba el autenticador.');}finally{if(n===rev){busy=false;$('submit').disabled=false;$('cancel').disabled=false;} $('code').value='';}
};
$('refresh').onclick=()=>{if(!busy)void start();};
document.addEventListener('visibilitychange',()=>{if(document.hidden){hideMaterial();return;}if(setupData){const n=rev;void (async()=>{try{if(await own(n)!==actor||await live(n)!==state||n!==rev||Date.now()>=setupData.deadline)throw Error();renderMaterial();}catch{if(n===rev)blocked('Configuración vencida o identidad cambiada.');}})();}else void start();});
window.addEventListener('pagehide',reset);window.addEventListener('pageshow',e=>{if(e.persisted)void start();});
auth?.auth.onAuthStateChange((event,s)=>{if(event==='SIGNED_OUT'||actor&&s?.user?.id!==actor)setTimeout(()=>blocked('La sesión cambió. Inicia sesión nuevamente.'),0);});
void start();
})();