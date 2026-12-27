(()=>{'use strict';
const origin='https://conexionlaboral360.app';
const routes=new Set(['/crm/','/saas/recruiter/','/saas/alta/','/saas/platform/commercial/']);
const authArgs=['code','error','error_code','error_description'];
const pendingMs=10*60*1000;
function mount({client,serviceUrl,publicKey,form,message}){
 const route=location.pathname;
 if(!client||!form||location.origin!==origin||!routes.has(route))return null;
 const entry=route==='/saas/alta/'?'trial':route==='/saas/recruiter/'?'recruiter':route==='/saas/platform/commercial/'?'commercial':null,callback='/crm/';
 const service=new URL(serviceUrl),redirectTo=origin+callback,key='cl360.google.pending:'+callback,intentKey=key+':trial';
 function clearIntent(){try{sessionStorage.removeItem(intentKey);}catch{}}
 function takeIntent(){try{const value=route===callback?sessionStorage.getItem(intentKey):null;clearIntent();return ['trial','recruiter','commercial'].includes(value)?value:null;}catch{return null;}}
 function returnToEntry(value,failed){
  const path=value==='trial'?'/saas/alta/':value==='commercial'?'/saas/platform/commercial/':'/saas/recruiter/';
  location.replace(origin+path+(failed?'?inicio=fallido':value==='recruiter'?'#vacantes':''));
  return value;
 }
 function removePending(){try{sessionStorage.removeItem(key);}catch{}}
 function setPending(){try{sessionStorage.setItem(key,String(Date.now()));return true;}catch{return false;}}
 function takePending(){try{const t=Number(sessionStorage.getItem(key));removePending();const age=Date.now()-t;return t>0&&age>=0&&age<pendingMs;}catch{return false;}}
 const button=document.createElement('button');
 button.type='button';button.hidden=true;button.className='btn ghost';
 button.textContent='Continuar con Google';
 button.style.cssText='display:block;width:100%;margin-top:10px';
 button.style.display='none';form.append(button);
 let busy=false;
 async function start(){
  if(busy||button.hidden)return;
  busy=true;button.disabled=true;message('');
  try{
   clearIntent();
   if(!setPending())throw Error();
   if(entry)sessionStorage.setItem(intentKey,entry);
   const {data,error}=await client.auth.signInWithOAuth({provider:'google',options:{redirectTo,skipBrowserRedirect:true,queryParams:{prompt:'select_account'}}});
   if(error||!data?.url)throw Error();
   const outgoing=new URL(data.url);
   if(outgoing.origin!==service.origin||outgoing.pathname!=='/auth/v1/authorize'||outgoing.username||outgoing.password||outgoing.searchParams.get('provider')!=='google'||outgoing.searchParams.get('redirect_to')!==redirectTo)throw Error();
   location.assign(outgoing.href);
  }catch{removePending();clearIntent();message(entry?'No se pudo abrir Google. Intenta de nuevo.':'No se pudo abrir Google. Intenta de nuevo o usa tu contraseña.');busy=false;button.disabled=false;}
 }
 button.addEventListener('click',()=>void start());
 async function finish(){
  if(entry)return false;
  const url=new URL(location.href),p=url.searchParams,hasReturn=authArgs.some(k=>p.has(k));
  const hasLegacyTokens=/^#(?:.*&)?(?:access_token|refresh_token|provider_token)=/.test(url.hash);
  if(!hasReturn&&!hasLegacyTokens)return false;
  const ours=takePending(),entryReturn=takeIntent(),codes=p.getAll('code'),failed=p.has('error')||p.has('error_code')||p.has('error_description');
  for(const k of authArgs)p.delete(k);
  history.replaceState(null,'',url.pathname+url.search+(hasLegacyTokens?'':url.hash));
  if(!ours||failed||hasLegacyTokens||codes.length!==1||!/^[-A-Za-z0-9_.~]{8,1024}$/.test(codes[0])){
   if(ours&&entryReturn)return returnToEntry(entryReturn,true);
   message('El inicio con Google no se completó. Vuelve a intentarlo o usa tu contraseña.');return false;
  }
  try{
   const {data,error}=await client.auth.exchangeCodeForSession(codes[0]);
   if(error||!data?.session?.user?.id)throw Error();
   return entryReturn?returnToEntry(entryReturn,false):true;
  }catch{if(entryReturn)return returnToEntry(entryReturn,true);message('El inicio con Google caducó o no se pudo verificar. Vuelve a intentarlo.');return false;}
 }
 async function check(){
  try{
   const r=await fetch(new URL('/auth/v1/settings',service),{headers:{apikey:publicKey},credentials:'omit',cache:'no-store'});
   if(!r.ok)return;
   const d=await r.json();
   if(d.external?.google===true){button.hidden=false;button.style.display='';}
  }catch{/* Password access remains available if the provider cannot be verified. */}
 }
 return {finish,check};
}
globalThis.cl360GoogleAuth={mount};
})();
