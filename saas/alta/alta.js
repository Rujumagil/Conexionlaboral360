(()=>{'use strict';
const q=id=>document.getElementById(id),login=q('login-action'),form=q('setup'),logo=q('logo'),preview=q('preview'),logout=q('logout'),message=t=>q('status').textContent=t;
const serviceUrl='https://qwxydjotwhniahaovrff.supabase.co',publicKey='sb_publishable_17NekbDHp_ssL_Pf-CnqPg_v0acxqn3';
const client=window.supabase?.createClient(serviceUrl,publicKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,flowType:'pkce'}});
const auth=window.cl360GoogleAuth?.mount({client,serviceUrl,publicKey,form:login,message});
const table='cl360_saas_trial_intake';let person=null,seq=0,busy=false,objectUrl=null;
function forgetLogo(){if(objectUrl)URL.revokeObjectURL(objectUrl);objectUrl=null;preview.removeAttribute('src');preview.hidden=true;}
function reset(){seq++;person=null;q('access-title').textContent='Acceso a Conexión Laboral 360';q('access-intro').textContent='Si ya tienes una cuenta, continúa con el mismo correo. El formulario solo aparece si aún no has registrado tu empresa.';form.reset();form.hidden=true;logout.hidden=true;login.hidden=true;forgetLogo();}
function pending(){form.reset();form.hidden=true;forgetLogo();message('Recibimos tu solicitud. La empresa y la vacante siguen privadas. La prueba comienza cuando activemos tu acceso.');}
logo.addEventListener('change',()=>{forgetLogo();const file=logo.files?.[0];if(!file)return;if(!['image/png','image/jpeg'].includes(file.type)||file.size>131072){logo.value='';message('Elige un PNG o JPG de hasta 128 KB.');return;}objectUrl=URL.createObjectURL(file);preview.src=objectUrl;preview.hidden=false;});
async function encodeLogo(file){
 if(!file)return null;
 if(file.size>131072)throw Error('logo');
 const b=new Uint8Array(await file.arrayBuffer());
 const png=b[0]===137&&b[1]===80&&b[2]===78&&b[3]===71&&b[4]===13&&b[5]===10&&b[6]===26&&b[7]===10;
 const jpg=b[0]===255&&b[1]===216&&b[2]===255;
 if(!png&&!jpg)throw Error('logo');
 let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));
 return 'data:image/'+(png?'png':'jpeg')+';base64,'+btoa(s);
}
async function load(continueAfterSubmit=false){
 reset();const n=seq;
 if(!auth){message('No se pudo abrir el acceso.');return;}
 const {data,error}=await client.auth.getUser();
 if(n!==seq)return;
 const u=data?.user;
 if(error||!u){login.hidden=false;message(new URL(location.href).searchParams.get('inicio')==='fallido'?'No se completó el inicio con Google. Puedes intentar otra vez.':'Continúa con Google para verificar tu acceso.');await auth.check();return;}
 logout.hidden=false;
 if(!u.email_confirmed_at||!u.identities?.some(i=>i.provider==='google')){message('Usa una cuenta verificada de Google para solicitar la prueba.');return;}
 const openSpace=()=>location.replace('/saas/recruiter/#vacantes');
 const terminalState=state=>{
  if(state?.state==='active'){message('Tu prueba está activa. Abriendo tu espacio…');openSpace();return true;}
  if(state?.state==='expired'||state?.state==='closed'){message('Tu periodo de prueba ya terminó. No se hizo ningún cobro.');return true;}
  return false;
 };
 // Authorization comes from the user's verified trial, not from the presence of the onboarding form.
 let state=await client.rpc('cl360_saas_my_trial');
 if(n!==seq)return;
 if(state.error){message('No pudimos verificar tu acceso. Actualiza la página; no vuelvas a registrar tu empresa.');return;}
 if(terminalState(state.data))return;
 const rv=await client.from(table).select('user_id').eq('user_id',u.id).maybeSingle();
 if(n!==seq)return;
 if(rv.error){message('El registro de prueba no está disponible. No se guardaron datos.');return;}
 person=u.id;
 if(rv.data){
  pending();
  if(!state.data)state=await client.rpc('cl360_saas_start_my_trial');
  if(n!==seq)return;
  if(state.error){message('La solicitud está registrada; no pudimos verificar la activación.');return;}
  terminalState(state.data);
  return;
 }
 q('access-title').textContent='Configura tu empresa';
 q('access-intro').textContent='Prepara tu primera vacante en un solo formulario. La cuenta no se cobra automáticamente.';
 message('Cuenta: '+u.email);form.hidden=false;
}
form.addEventListener('submit',async ev=>{
 ev.preventDefault();if(!person||busy||!q('consent').checked)return;
 const n=seq,uid=person,b=form.querySelector('button[type="submit"]');
 busy=true;b.disabled=true;message('Enviando solicitud…');
 try{
  const fields=new FormData(form),val=k=>String(fields.get(k)||'').trim();
  const uploaded=await encodeLogo(logo.files?.[0]);if(n!==seq)return;
  const {error}=await client.from(table).insert({user_id:uid,company_name:val('company'),industry:val('industry'),job_title:val('job'),city:val('city'),region:val('region'),shift:val('shift'),job_description:val('description'),brand_logo:uploaded,consent_version:'cl360-trial-v1'});
  if(n!==seq)return;
  if(error?.code==='23505'){await load(true);return;}
  if(error)throw error;
  await load(true);
 }catch(e){if(n===seq)message(e?.message==='logo'?'Elige un PNG o JPG válido.':'No se confirmó el envío. Revisa la conexión e intenta de nuevo.');}
 finally{busy=false;b.disabled=false;}
});
logout.addEventListener('click',async()=>{reset();try{const {error}=await client.auth.signOut({scope:'local'});if(error)throw error;location.reload();}catch{message('No se pudo confirmar el cierre. Cierra esta pestaña.');}});
(async()=>{await auth?.finish();await load();if(client)client.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT')setTimeout(()=>void load(),0);});})().catch(()=>message('No se pudo verificar el acceso.'));
})();