const API="https://qwxydjotwhniahaovrff.supabase.co",KEY="sb_publishable_17NekbDHp_ssL_Pf-CnqPg_v0acxqn3";
const VERSION="gc-candidatos-2026-12-23-v1",NOTICE="https://conexionlaboral360.app/aviso-gc-candidatos/";
const zones=Object.freeze({"coto-la-cima":"Miravalle","obra-sutaj":"Revolución","coto-magnolias":"San Agustín","coto-montero":"Parián","servicio-colon":"Colón / Centro Sur"});
const $=id=>document.getElementById(id), slug=new URL(location.href).searchParams.get("vacante"), sessionKey="gc_web_v2:"+slug;
let tok=null, busy=false, started=false, attempted=false;
const status=text=>$("status").textContent=text;
const validToken=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
function save(){try{sessionStorage.setItem(sessionKey,JSON.stringify({token:tok,attempted}));}catch{}}
function lock(){busy=true;$("start").disabled=true;$("submit").disabled=true;$("check").disabled=true;}
function unlock(){busy=false;$("start").disabled=false;$("check").disabled=false;sync();}
function sync(){const active=started&&!busy&&!attempted&&$("consent").checked;$("fields").disabled=!active;$("submit").disabled=!active;}
function accepted(){attempted=true;save();$("application").reset();$("application").hidden=true;$("start").hidden=true;$("check").hidden=false;status("Tu postulación ya está registrada. Astrid revisará tu información. No es necesario volver a enviarla.");sync();}
async function call(payload){const res=await fetch(API+"/functions/v1/cl360-gc-web-v2",{method:"POST",headers:{"Content-Type":"application/json",apikey:KEY},body:JSON.stringify(payload),cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15000)});const data=await res.json();return data;}
$("consent").addEventListener("change",sync);
$("start").addEventListener("click",async()=>{
 if(busy||tok||!Object.hasOwn(zones,slug))return;lock();status("Comprobando la recepción autorizada…");
 try{const v=await call({action:"begin",slug});if(!validToken(v.token)||v.noticeVersion!==VERSION||v.noticeUrl!==NOTICE)throw Error();
  tok=v.token;attempted=false;save();started=true;$("notice").href=NOTICE;$("application").hidden=false;$("start").hidden=true;$("check").hidden=false;status("Consulta el aviso y acepta antes de completar tus datos.");
 }catch{status("Por ahora la recepción nueva no está disponible. No se ha registrado ninguna postulación por este formulario.");}
 finally{unlock();}
});
async function check(){
 if(!tok||busy)return;lock();
 try{const v=await call({action:"status",token:tok});
  if(v.status==="received"){accepted();return;}
  if(v.status==="not_received"){attempted=false;started=true;save();$("notice").href=NOTICE;$("application").hidden=false;$("start").hidden=true;$("check").hidden=false;status("No hay un registro confirmado para esta sesión. Si deseas continuar, confirma tus datos y envía una sola vez.");}
  else{status("No se pudo confirmar el registro. No lo reenvíes por otra vía; solicita orientación a Astrid.");$("application").hidden=true;attempted=true;save();}
 }catch{status("No pudimos consultar el estado. No reenvíes la postulación; vuelve a consultar este botón.");}
 finally{unlock();}
}
$("check").addEventListener("click",check);
$("application").addEventListener("submit",async event=>{
 event.preventDefault();if(!started||busy||attempted||!$("consent").checked||!tok)return;
 const name=$("name").value.trim().replace(/\s+/g," "),phone=$("phone").value.replace(/[ ()-]/g,"");
 if(name.length<3||name.length>120||!/^\+?[0-9]{10,15}$/.test(phone))return status("Verifica nombre y teléfono.");
 const screening={experience_level:$("experience").value,availability:$("availability").value};
 if(!["si","no","prefiero_comentarlo"].includes(screening.experience_level)||!["si","no","consultar"].includes(screening.availability))return status("Completa las respuestas.");
 attempted=true;save();lock();$("check").hidden=false;status("Registrando una sola postulación…");
 try{const v=await call({action:"submit",token:tok,name,phone,consent:true,noticeVersion:VERSION,screening});
  if(v.status==="received"){accepted();return;}
  status("No se confirmó la postulación. Consulta su estado antes de intentar otra acción; no la reenvíes por otra vía.");
 }catch{status("No se confirmó la postulación. Consulta su estado antes de intentar otra acción; no la reenvíes por otra vía.");}
 finally{unlock();}
});
if(!Object.hasOwn(zones,slug))status("Esta ficha no corresponde a una vacante habilitada para esta recepción.");
else{
 $("zone").textContent="Zona de trabajo: "+zones[slug];
 try{const saved=JSON.parse(sessionStorage.getItem(sessionKey)||"null");if(validToken(saved?.token)){tok=saved.token;attempted=!!saved.attempted;}}catch{}
 if(tok){$("check").hidden=false;status("Hay una sesión anterior. Consulta su estado antes de continuar.");}
 else{$("start").hidden=false;status("Puedes consultar si la recepción estructurada está disponible para esta ficha.");}
}
