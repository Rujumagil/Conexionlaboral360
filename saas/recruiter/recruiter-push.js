(()=>{'use strict';
const $=id=>document.getElementById(id);
function mount({client,url,key,context}){
 const host=$('recruiter-push-settings'),status=$('recruiter-push-status'),enable=$('recruiter-push-enable'),disable=$('recruiter-push-disable'),test=$('recruiter-push-test');if(!host||!status||!enable||!disable||!test)return null;
 const scope=new URL('./',location.href).href;let generation=0,busy=false;
 const same=c=>{const x=context();return !!x?.active&&x.user===c.user&&x.workspace===c.workspace&&x.role===c.role;};
 const supported=()=>window.isSecureContext&&!!window.Notification&&!!window.PushManager&&!!navigator.serviceWorker;
 const valid=()=>{const c=context();return c?.active&&c.user&&c.workspace&&['recruiter','supervisor'].includes(c.role)?c:null;};
 const disabled=()=>{enable.disabled=disable.disabled=test.disabled=true;};
 const show=(n,c,text,active=false)=>{if(n!==generation||!same(c))return;status.textContent=text;enable.disabled=active||!supported()||Notification.permission==='denied';disable.disabled=!active;test.disabled=!active;};
 async function rpc(c,action,endpoint=null,keys=null){
  if(!same(c)&&action!=='disable_all')throw Error('scope_changed');
  const {data,error}=await client.rpc('cl360_saas_push_manage',{p_workspace:c.workspace,p_action:action,p_endpoint:endpoint,p_p256dh:keys?.p256dh??null,p_auth:keys?.auth??null});
  if(error||!data?.ok)throw Error(error?.message||'unavailable');
  return data;
 }
 async function reg(create=false){
  if(!supported())throw Error('unsupported');
  let r=await navigator.serviceWorker.getRegistration(scope);
  if((!r||r.scope!==scope)&&create)r=await navigator.serviceWorker.register(new URL('sw.js',scope).href,{scope});
  if(!r||r.scope!==scope)return null;
  if(create)await r.update();
  if(create&&!r.active){await Promise.race([navigator.serviceWorker.ready,new Promise(resolve=>setTimeout(resolve,8000))]);r=await navigator.serviceWorker.getRegistration(scope);}
  if(!r?.active||r.scope!==scope)return null;
  return r;
 }
 async function config(c){
  const {data,error}=await client.auth.getSession();if(error||!data?.session?.access_token||data.session.user.id!==c.user||!same(c))throw Error('scope_changed');
  const res=await fetch(url+'/functions/v1/cl360-saas-push',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+data.session.access_token,'Content-Type':'application/json'},body:JSON.stringify({action:'config',workspace:c.workspace}),cache:'no-store',signal:AbortSignal.timeout(10000)});
  const result=await res.json();if(!res.ok||!result?.ok||!/^[A-Za-z0-9_-]{87}$/.test(result.publicKey||''))throw Error('configuration');
  return Uint8Array.from(atob(result.publicKey.replace(/-/g,'+').replace(/_/g,'/')+'='),v=>v.charCodeAt(0));
 }
 function reset(){generation++;busy=false;host.hidden=true;disabled();status.textContent='';}
 async function sync(){
  const c=valid();if(!c){reset();return;}const n=++generation;busy=false;host.hidden=false;disabled();
  if(!supported()){status.textContent='Este navegador no admite push. En iPhone abre la app desde pantalla de inicio.';return;}
  status.textContent='Consultando avisos de este dispositivo…';
  try{const r=await reg(),sub=await r?.pushManager?.getSubscription();const d=await rpc(c,'status',sub?.endpoint??null);
   show(n,c,Notification.permission==='denied'?'Permiso bloqueado. Habilítalo en ajustes del navegador.':d.enabled?'Avisos activos para esta empresa.':'Activa los avisos de esta empresa en este dispositivo.',!!d.enabled);
  }catch{show(n,c,'No se pudo comprobar el registro. Actualiza antes de activar.');if(n===generation)disabled();}
 }
 async function perform(action){
  const c=valid();if(!c||busy||!supported())return;const n=generation;busy=true;disabled();status.textContent='Procesando…';
  let created=null;
  try{
   if(action==='enable'){
    const permission=await Notification.requestPermission();if(permission!=='granted')throw Error('permission_denied');if(n!==generation||!same(c))throw Error('scope_changed');
    const publicKey=await config(c),r=await reg(true);if(!r||n!==generation||!same(c))throw Error('worker_not_ready');
    let sub=await r.pushManager.getSubscription();if(!sub){sub=await r.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:publicKey});created=sub;}
    if(n!==generation||!same(c))throw Error('scope_changed');
    await rpc(c,'enable',sub.endpoint,sub.toJSON().keys);created=null;
    show(n,c,'Avisos activos. Puedes enviar una prueba; llegará en hasta 5 minutos.',true);
   }else{
    const r=await reg(),sub=await r?.pushManager?.getSubscription();if(!sub)throw Error('device_not_registered');
    const d=await rpc(c,action,sub.endpoint);show(n,c,action==='test'?'Prueba solicitada. Comprueba la recepción en hasta 5 minutos.':'Avisos desactivados para esta empresa.',!!d.enabled);
   }
  }catch(e){
   if(created)await created.unsubscribe().catch(()=>{});
   if(n===generation&&same(c)){await sync();if(same(c))status.textContent=e.message==='permission_denied'?'No concediste el permiso. Puedes cambiarlo en ajustes del navegador.':e.message.includes('device_owned_by_other_actor')?'Este dispositivo está registrado con otra cuenta. Desactiva los avisos desde esa cuenta.':'No se completó la operación. Verifica la sesión y la configuración del dispositivo.';}
  }finally{if(n===generation)busy=false;}
 }
 async function logout(){const c=valid();if(!c||!supported())return true;try{const r=await reg(),s=await r?.pushManager?.getSubscription();if(!s)return true;await rpc(c,'disable_all',s.endpoint);await s.unsubscribe();return true;}catch{return false;}}
 enable.addEventListener('click',()=>void perform('enable'));disable.addEventListener('click',()=>void perform('disable'));test.addEventListener('click',()=>void perform('test'));
 return{sync,reset,logout};
}
window.cl360RecruiterPush={mount};
})();
