import {newToken,trackingApi,showTracking} from "../../assets/cl360-candidate-tracking.mjs?v=folio1";
import {fetchEterniFreelanceListings} from "../../assets/cl360-board-eterni-freelance.mjs?v=clab360-1";
import {mountGuided} from "./guided-interview.mjs?v=clab360-1";
import {steps,classify} from "./dialogo.mjs?v=clab360-1";
const $=id=>document.getElementById(id);
const endpoint="https://qwxydjotwhniahaovrff.supabase.co/functions/v1/cl360-eterni-web-intake";
const key="sb_publishable_17NekbDHp_ssL_Pf-CnqPg_v0acxqn3",version="eterni-freelance-web-v1";
const ref=new URL(location.href).searchParams.get("vacante");
let guided=false,job=null,qs=[],index=0,answers={licencia:"no_aplica",estudios:"no_aplica"},busy=false,ready=false,pending=null;
function say(who,copy){const li=document.createElement("li"),span=document.createElement("span");li.className="thay-turn"+(who==="Tú"?" thay-turn--candidate":"");span.className="thay-role";span.textContent=who;li.append(span,document.createTextNode(copy));$("history").append(li);while($("history").children.length>28)$("history").firstElementChild.remove();$("history").scrollTop=$("history").scrollHeight;}
function render(){
 const q=qs[index];$("options").replaceChildren();$("options").hidden=!q;$("progress").textContent=q?"Pregunta "+(index+1)+" de "+qs.length:"Entrevista lista";$("progress-bar").max=Math.max(1,qs.length);$("progress-bar").value=Math.min(qs.length,index+1);
 if(q)for(const [v,label] of q.options){const b=document.createElement("button");b.type="button";b.textContent=label;b.onclick=()=>respond(v,true);$("options").append(b);}
 $("consent-panel").hidden=!!q;$("legacy-previous").hidden=busy||guided||index===0;
}
async function api(payload){
 const r=await fetch(endpoint,{method:"POST",credentials:"omit",cache:"no-store",headers:{apikey:key,"Content-Type":"application/json"},signal:AbortSignal.timeout(12000),body:JSON.stringify(payload)});
 return {status:r.status,data:await r.json().catch(()=>null)};
}
async function respond(raw,choice=false){
 if(!ready||busy||!String(raw).trim())return;
 const q=qs[index];const result=classify(q||{key:"done",options:[]},raw,choice);$("answer").value="";
 if(result.kind==="salary"){
  busy=true;try{const r=await api({action:"salary",ref});say("THAY",r.data?.ok===true&&typeof r.data.answer==="string"?r.data.answer:"Por ahora CLab360 deberá confirmarte el sueldo.");}catch{say("THAY","Por ahora CLab360 deberá confirmarte el sueldo.");}finally{busy=false;}
 }else if(result.kind==="info"){
  const topics={benefits:job.confirmedBenefits,shift:job.confirmedShift,requirements:job.confirmedRequirements,activities:job.activities.join(" "),zone:job.zone+", "+job.state,human:"Al terminar puedes autorizar el envío de la postulación para que CLab360 te contacte."};
  say("THAY",topics[result.topic]||"CLab360 te confirmará ese dato.");
 }else if(q&&result.kind==="value"){
  answers[q.key]=result.value;if(q.key==="traslado"&&result.value==="revisar"||q.key==="disponibilidad"&&result.value==="confirmar")$("legacy-next").hidden=false;say("Tú",q.options.find(x=>x[0]===result.value)[1]);index++;render();
  say("THAY",qs[index]?"Gracias. "+qs[index].question:"Ya tenemos el resumen. ¿Quieres continuar con tu postulación? Autoriza el registro y el contacto de CLab360 abajo.");
  if(!qs[index]){$("consent").focus({preventScroll:true});$("consent-panel").scrollIntoView({block:"nearest"});}
  return;
 }else say("THAY",q?"Para no interpretar mal tus respuestas, elige una opción.":"Puedes autorizar el envío de tu postulación o cerrar el chat.");
 if(q)say("THAY",q.question);
}
$("legacy-previous").addEventListener("click",()=>{if(guided||busy||pending||!ready||index<=0)return;index--;delete answers[qs[index].key];$("consent").checked=false;$("contact").hidden=true;$("contact-fields").disabled=true;$("contact").reset();render();say("THAY","Vamos a corregir esa respuesta. "+qs[index].question);});
$("composer").addEventListener("submit",e=>{e.preventDefault();if(guided)return;void respond($("answer").value);});
$("consent").addEventListener("change",()=>{if(guided)return;const ok=$("consent").checked&&ready&&index===qs.length&&!pending;$("contact").hidden=!ok;$("contact-fields").disabled=!ok;if(!ok)$("contact").reset();});
$("contact").addEventListener("submit",async e=>{
 e.preventDefault();if(guided)return;if(!ready||busy||!$("consent").checked||index!==qs.length)return;
 if(!pending){if(!$("contact").reportValidity())return;const f=new FormData($("contact"));pending={action:"submit",token:newToken(),ref,requestId:crypto.randomUUID(),name:f.get("name"),phone:f.get("phone"),website:f.get("website"),consent:true,version,screening:{...answers}};}
 busy=true;$("legacy-previous").hidden=true;$("send").disabled=true;$("contact-fields").disabled=true;$("consent").disabled=true;$("status").textContent="Enviando tu postulación…";
 try{
  const r=await trackingApi(pending);
  if(r.data?.ok===true&&r.status===202){const token=pending.token;ready=false;pending=null;$("contact").reset();$("contact").hidden=true;$("consent-panel").hidden=true;$("composer").hidden=true;$("legacy-previous").hidden=true;$("legacy-next").hidden=false;$("status").textContent="Postulación recibida por CLab360.";say("THAY","Gracias. CLab360 revisará tu postulación y podrá contactarte para el seguimiento. Enviar la postulación no garantiza contratación.");showTracking("tracking-receipt",token,r.data.tracking===true);return;}
  if(r.status===400){pending=null;$("legacy-previous").hidden=false;$("contact-fields").disabled=false;$("consent").disabled=false;$("status").textContent="Revisa tu nombre, teléfono y autorización.";}
  else $("status").textContent=r.status===429?"Recepción temporalmente limitada. Reintenta más tarde con los mismos datos.":"No se pudo confirmar el envío. Reintenta con los mismos datos.";
 }catch{$("status").textContent="No se pudo confirmar el envío. Reintenta con los mismos datos.";}finally{busy=false;$("send").disabled=!ready;}
});
async function init(){
 if(!/^ET-[0-9]{3}$/.test(ref||"")){$("status").textContent="La referencia de la vacante no es válida.";return;}
 const jobs=await fetchEterniFreelanceListings();job=jobs.find(j=>j.reference===ref);
 if(!job||job.webReady!==true){$("status").textContent="La postulación web aún no está disponible para esta vacante.";return;}
 $("return-job").href="../?vacante="+encodeURIComponent(job.slug)+"#vacantes";$("legacy-next").querySelector("a").href="../?similar="+encodeURIComponent(job.slug)+"#vacantes";$("job-title").textContent=job.name;$("job-meta").textContent=job.zone+", "+job.state;$("job-reference").textContent=ref;$("job-reference").hidden=false;
 for(const duty of job.activities){const li=document.createElement("li");li.textContent=duty;$("job-duties").append(li);}$("job-requirements").textContent=job.confirmedRequirements;$("job-schedule").textContent=job.confirmedShift;$("job-benefits").textContent=job.confirmedBenefits||"Consulta con reclutamiento";$("job-description").hidden=false;$("vacancy-details").open=window.matchMedia("(min-width: 900px)").matches;
 // Default production flow stays available while the new server and retention are staged.
 let resumed=false;try{resumed=/^[a-f0-9]{64}$/.test(sessionStorage.getItem('cl360.guided.v2.'+ref)||'')}catch{}
 if(resumed){guided=true;await mountGuided({job,api,say,steps,classify});return;}
 try{const mode=await api({action:"guided_status"});if(mode.status===200&&mode.data?.ok===true&&mode.data.guided===true){
  $("guided-pilot").hidden=false;
  $("guided-pilot-form").addEventListener("submit",async e=>{
   e.preventDefault();if(guided||busy||pending||index>0)return;
   const field=$("guided-pilot-code"),invite=field.value.trim();field.value="";
   if(!/^[a-f0-9]{64}$/.test(invite))return;
   ready=false;guided=true;$("guided-pilot").hidden=true;$("history").replaceChildren();
   await mountGuided({job,api,say,steps,classify,invite});
  });
 }}catch{/* ordinary non-pilot intake remains available */}
 qs=steps(job);ready=true;$("status").textContent="La entrevista está disponible.";$("status").dataset.ready="true";$("thay-chat").hidden=false;render();say("THAY","Hola, soy THAY, asistente virtual de reclutamiento. Te haré "+qs.length+" preguntas y podrás revisar tus respuestas antes de enviar. "+qs[0].question);
}
void init();
