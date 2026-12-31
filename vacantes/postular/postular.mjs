import {fetchConectalenBoardListings,conectalenWebFor} from "../../assets/cl360-board-conectalen.mjs?v=direct2";
const $=id=>document.getElementById(id);
const ref=new URL(location.href).searchParams.get("vacante"),endpoint="https://qwxydjotwhniahaovrff.supabase.co/functions/v1/cl360-conectalen-web-intake",key="sb_publishable_17NekbDHp_ssL_Pf-CnqPg_v0acxqn3",version="cl360-conectalen-web-v1";
const fields=["traslado","experiencia","disponibilidad","documentacion","cv","estudios"];
let job=null,pending=null,busy=false,done=false;
const status=(text,error=false)=>{$("status").textContent=text;$("status").classList.toggle("error",error)};
function sync(){const yes=!!job&&!done&&$("consent").checked&&fields.every(k=>!!$(k).value)&&(ref!=="CL-101"||!!$("licencia").value);$("contact").hidden=!yes;$("contact").disabled=!yes||busy;if(!yes&&!pending){$("name").value="";$("phone").value="";}}
$("screening").addEventListener("change",()=>{if(pending)return;sync()});$("consent").addEventListener("change",()=>{if(pending)return;sync()});
$("application").addEventListener("submit",async e=>{
 e.preventDefault();if(!job||busy||done||!$("consent").checked)return;
 if(!pending){if(!$("application").reportValidity())return;const screening=Object.fromEntries(fields.map(k=>[k,$(k).value]));screening.licencia=ref==="CL-101"?$("licencia").value:"no_aplica";
 const name=$("name").value.trim(),phone=$("phone").value.trim(),requestId=crypto.randomUUID();pending={ref,requestId,name,phone,consent:true,version,website:$("website").value,screening};}
 busy=true;$("name").readOnly=true;$("phone").readOnly=true;$("screening").disabled=true;$("consentBlock").disabled=true;$("contact").disabled=true;status("Enviando tu postulación…");
 try{const r=await fetch(endpoint,{method:"POST",credentials:"omit",cache:"no-store",headers:{apikey:key,"Content-Type":"application/json"},body:JSON.stringify(pending),signal:AbortSignal.timeout(12500)});const result=await r.json().catch(()=>null);
 if(r.status===202&&result?.ok===true){done=true;pending=null;$("application").reset();$("application").hidden=true;$("success").hidden=false;status("Registro confirmado.");return;}
 if(r.status===409){done=true;pending=null;$("application").reset();$("application").hidden=true;status("La postulación se cerró. Consulta otras vacantes.",true);return;}
 if(r.status===400){pending=null;$("name").readOnly=false;$("phone").readOnly=false;$("screening").disabled=false;$("consentBlock").disabled=false;status("Revisa tus datos y respuesta de autorización.",true);}
 else status(r.status===429?"Recepción temporalmente limitada. Intenta más tarde con los mismos datos.":"No se pudo confirmar el registro. Reintenta con los mismos datos.",true);
 }catch{status("No se pudo confirmar el registro. Reintenta con los mismos datos.",true)}finally{busy=false;if(!done){$("contact").disabled=false;sync();}}
});
async function init(){
 if(!/^CL-1(0[1-9]|1[0-4])$/.test(ref||"")){status("Referencia no válida.",true);return;}
 const catalog=await fetchConectalenBoardListings();job=catalog.find(x=>x.reference===ref);
 if(!job||!conectalenWebFor(job,catalog)){job=null;status("La postulación directa no está disponible por el momento. Consulta la bolsa.",true);return;}
 $("title").textContent=job.name;$("zone").textContent=job.zone;$("duties").textContent=job.activities.join(" ");$("requirements").textContent=job.confirmedRequirements;$("shift").textContent=job.confirmedShift;$("details").hidden=false;$("back").href="../?vacante="+encodeURIComponent(job.slug)+"#vacantes";$("license").hidden=ref!=="CL-101";$("licencia").disabled=ref!=="CL-101";$("application").hidden=false;status("Completa tus respuestas y autoriza el registro.");sync();
}void init();