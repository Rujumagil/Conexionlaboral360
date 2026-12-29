(()=>{'use strict';
const q=id=>document.getElementById(id),login=q('login-action'),form=q('setup'),logo=q('logo'),preview=q('preview'),logout=q('logout'),message=t=>q('status').textContent=t;
const serviceUrl='https://qwxydjotwhniahaovrff.supabase.co',publicKey='sb_publishable_17NekbDHp_ssL_Pf-CnqPg_v0acxqn3';
const client=window.supabase?.createClient(serviceUrl,publicKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,flowType:'pkce'}});
const auth=window.cl360GoogleAuth?.mount({client,serviceUrl,publicKey,form:login,message});
const table='cl360_saas_trial_intake';let person=null,seq=0,busy=false,objectUrl=null,step=1;
const title=q('access-title'),intro=q('access-intro'),kicker=q('access-kicker'),existing=q('existing-access'),request=q('request-state'),next=q('next-step'),back=q('back-step'),send=form.querySelector('button[type="submit"]');
function field(name){return form.elements.namedItem(name);}
function value(name){return String(field(name)?.value||'').trim();}
function review(){
 q('review-company').textContent=value('company');q('review-industry').textContent=value('industry')||'Giro por definir';
 q('review-job').textContent=value('job');q('review-location').textContent=value('city')+', '+value('region');
 q('review-shift').textContent=value('shift')||'Horario por confirmar';q('review-description').textContent=value('description')||'Descripción por completar';
 for(const [fieldName,target] of [['customer_kind','review-kind'],['notice_status','review-notice'],['preferred_channel','review-channel']]){const el=field(fieldName);q(target).textContent=el.selectedOptions[0]?.textContent||'Pendiente';}
}
function showStep(n,focus=false){
 step=n;for(const panel of form.querySelectorAll('[data-step]'))panel.hidden=Number(panel.dataset.step)!==n;
 for(const mark of form.querySelectorAll('[data-step-indicator]')){const k=Number(mark.dataset.stepIndicator);mark.classList.toggle('is-done',k<n);if(k===n)mark.setAttribute('aria-current','step');else mark.removeAttribute('aria-current');}
 back.hidden=n===1;next.hidden=n===4;send.hidden=n!==4;next.textContent=n===3?'Revisar solicitud':'Continuar';
 if(n===4)review();if(focus)form.querySelector('[data-step="'+n+'"] legend')?.focus();
}
function validateStep(n){
 const panel=form.querySelector('[data-step="'+n+'"]');
 for(const el of panel.querySelectorAll('input,textarea,select')){
  el.setCustomValidity('');
  if(el.required&&el.type!=='checkbox'&&value(el.name).length<(el.minLength>0?el.minLength:1))el.setCustomValidity('Completa este dato.');
  if(el.required&&el.type==='checkbox'&&!el.checked)el.setCustomValidity('Confirma esta declaración para continuar.');
  if(!el.reportValidity())return false;
 }
 return true;
}
form.addEventListener('input',e=>e.target.setCustomValidity?.(''));
next.addEventListener('click',()=>{if(!busy&&step<4&&validateStep(step))showStep(step+1,true);});
back.addEventListener('click',()=>{if(!busy&&step>1)showStep(step-1,true);});
q('check-status').addEventListener('click',()=>void load());
function forgetLogo(){if(objectUrl)URL.revokeObjectURL(objectUrl);objectUrl=null;preview.removeAttribute('src');preview.hidden=true;}
function reset(){seq++;person=null;title.textContent='Acceso a Conexión Laboral 360';intro.textContent='Continúa con Google para preparar tu solicitud de empresa. Si ya tienes acceso, te dirigiremos a tu espacio.';kicker.textContent='EMPIEZA A RECLUTAR';form.reset();for(const el of form.querySelectorAll('input,textarea,select'))el.setCustomValidity('');showStep(1);form.hidden=true;existing.hidden=true;request.hidden=true;logout.hidden=true;login.hidden=true;forgetLogo();}
function pending(){form.reset();form.hidden=true;forgetLogo();title.textContent='Tu solicitud está registrada';intro.textContent='Ya completaste el registro. Puedes volver aquí para consultar el estado.';kicker.textContent='SOLICITUD RECIBIDA';request.hidden=false;q('request-state-title').textContent='En revisión';q('request-state-copy').textContent='Tu empresa y tu primera vacante siguen privadas. La prueba comienza cuando activemos tu acceso.';message('Solicitud recibida. No necesitas enviarla de nuevo.');}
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
async function load(){
 reset();const n=seq;message('Verificando sesión…');
 if(!auth){message('No se pudo abrir el acceso.');return;}
 const {data,error}=await client.auth.getUser();
 if(n!==seq)return;
 const u=data?.user;
 if(error||!u){login.hidden=false;message(new URL(location.href).searchParams.get('inicio')==='fallido'?'No se completó el inicio con Google. Puedes intentar otra vez.':'Continúa con Google para verificar tu acceso.');await auth.check();return;}
 logout.hidden=false;
 
 const openSpace=()=>location.replace('/saas/recruiter/#vacantes');
 const terminalState=state=>{
  if(state?.state==='active'){message('Tu prueba está activa. Abriendo tu espacio…');openSpace();return true;}
  if(state?.state==='expired'||state?.state==='closed'){title.textContent='Tu prueba ha finalizado';intro.textContent='Tu periodo de prueba ya terminó. No se hizo ningún cobro automático.';message('Consulta con el equipo de Conexión Laboral 360 para continuar.');return true;}
  return false;
 };
 // Authorization comes from the user's verified trial, not from the presence of the onboarding form.
 let state=await client.rpc('cl360_saas_my_trial');
 if(n!==seq)return;
 if(state.error){message('No pudimos verificar tu acceso. Actualiza la página; no vuelvas a registrar tu empresa.');return;}
 if(state.data?.state==='active'&&terminalState(state.data))return;
 // Existing customers may not have a trial row. Use the already-authorized membership endpoint, never a raw table.
 const spaces=await client.rpc('cl360_saas_my_workspaces');
 if(n!==seq)return;
 if(spaces.error||!Array.isArray(spaces.data)){message('No pudimos verificar si ya tienes empresa. Actualiza la página antes de registrarte.');return;}
 if(spaces.data.length){title.textContent='Ya tienes acceso a Conexión Laboral 360';intro.textContent='Accede a tus empresas autorizadas sin repetir el registro.';kicker.textContent='CUENTA EXISTENTE';existing.hidden=false;message('Cuenta: '+u.email);return;}
 if(terminalState(state.data))return;
 if(!u.email_confirmed_at||!u.identities?.some(i=>i.provider==='google')){message('Usa una cuenta verificada de Google para solicitar la prueba.');return;}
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
 title.textContent='Configura tu empresa';
 intro.textContent='Cuatro pasos para preparar tu empresa y tu primera vacante. Revisa antes de enviar.';
 message('Cuenta: '+u.email);form.hidden=false;
}
form.addEventListener('submit',async ev=>{
 ev.preventDefault();if(!person||busy||step!==4)return;
 for(const n of [1,2,3,4]){showStep(n);if(!validateStep(n))return;}
 if(!q('consent').checked||!q('authority-confirm').checked||!q('no-documents-confirm').checked)return;
 const n=seq,uid=person,b=form.querySelector('button[type="submit"]');
 busy=true;b.disabled=true;message('Enviando solicitud…');
 try{
  const fields=new FormData(form),val=k=>String(fields.get(k)||'').trim();
  const uploaded=await encodeLogo(logo.files?.[0]);if(n!==seq)return;
  const {error}=await client.from(table).insert({user_id:uid,company_name:val('company'),industry:val('industry'),job_title:val('job'),city:val('city'),region:val('region'),shift:val('shift'),job_description:val('description'),brand_logo:uploaded,consent_version:'cl360-trial-v1',onboarding_declaration:{version:'cl360-company-intake-v1',customer_kind:val('customer_kind'),notice_status:val('notice_status'),preferred_channel:val('preferred_channel'),authorized:true,no_candidate_documents:true}});
  if(n!==seq)return;
  if(error?.code==='23505'){await load();return;}
  if(error)throw error;
  await load();
 }catch(e){if(n===seq)message(e?.message==='logo'?'Elige un PNG o JPG válido.':'No se confirmó el envío. Revisa la conexión e intenta de nuevo.');}
 finally{busy=false;b.disabled=false;}
});
logout.addEventListener('click',async()=>{reset();try{const {error}=await client.auth.signOut({scope:'local'});if(error)throw error;location.reload();}catch{message('No se pudo confirmar el cierre. Cierra esta pestaña.');}});
(async()=>{await auth?.finish();await load();if(client)client.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT')setTimeout(()=>void load(),0);});})().catch(()=>message('No se pudo verificar el acceso.'));
})();

