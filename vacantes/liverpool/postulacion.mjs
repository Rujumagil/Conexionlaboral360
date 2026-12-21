import {initial,steps,turn} from "./entrevista.mjs?v=3";
const SERVICE="https://qwxydjotwhniahaovrff.supabase.co";
const KEY="sb_publishable_17NekbDHp_ssL_Pf-CnqPg_v0acxqn3";
const VERSION="liverpool-intake-v1";
const form=document.getElementById("qual-form"), fields=document.getElementById("qual-fields");
const status=document.getElementById("qual-status"), button=document.getElementById("qual-send");
const chat=document.getElementById("thay-chat"),history=document.getElementById("thay-history"),options=document.getElementById("thay-options");
const progress=document.getElementById("thay-progress"),composer=document.getElementById("thay-composer"),answer=document.getElementById("thay-answer"),revise=document.getElementById("thay-revise");
let ready=false,busy=false,retryId,state=initial();
function say(role,copy){
 const li=document.createElement("li"),who=document.createElement("span");
 li.className="thay-turn"+(role==="Tú"?" thay-turn--candidate":"");who.className="thay-role";
 who.textContent=role;li.append(who,document.createTextNode(copy));history.append(li);
 while(history.children.length>28)history.firstElementChild.remove();
 history.scrollTop=history.scrollHeight;
}
function renderChoices(){
 const step=steps[state.index];options.replaceChildren();composer.hidden=!step;options.hidden=!step;
 progress.textContent=step?"Pregunta "+(state.index+1)+" de "+steps.length:"Entrevista lista";
 if(!step)return;
 for(const [value,label] of step.options){
  const item=document.createElement("button");item.type="button";item.textContent=label;
  item.addEventListener("click",()=>respond(value,true));options.append(item);
 }
}
function startInterview(focus=false){
 state=initial();retryId=undefined;form.hidden=true;fields.disabled=true;form.reset();
 history.replaceChildren();answer.value="";renderChoices();chat.hidden=false;
 say("THAY","Hola, soy THAY. Te acompaño en tu postulación para Ayudante de chofer en Liverpool. Esta vacante la gestiona Rubén Martínez / Eterni. "+state.next);
 if(focus)answer.focus();
}
function respond(value,choice=false){
 if(!ready||busy||!steps[state.index]||!String(value).trim())return;
 const result=turn(state,value,{choice});state=result.state;
 // Only echo an allowlisted option label; no raw text, even locally in the transcript.
 if(result.label)say("Tú",result.label);
 say("THAY",result.message);answer.value="";renderChoices();
 if(result.done){
  form.hidden=false;fields.disabled=false;document.getElementById("qual-contact-title").focus();
 }else answer.focus();
}
composer.addEventListener("submit",e=>{e.preventDefault();respond(answer.value);});
revise.addEventListener("click",()=>{if(ready&&!busy)startInterview(true);});
async function check(){
 try{
  const r=await fetch(SERVICE+"/rest/v1/rpc/cl360_liverpool_intake_ready",{headers:{apikey:KEY},credentials:"omit",cache:"no-store",signal:AbortSignal.timeout(4500)});
  ready=r.ok&&(await r.json())===true;
 }catch{ready=false;}
 if(ready){status.textContent="La entrevista está disponible.";startInterview();}
}
form.addEventListener("input",()=>{if(!busy)retryId=undefined;});
form.addEventListener("submit",async e=>{
 e.preventDefault();
 if(!ready||busy||state.index!==steps.length||!form.reportValidity())return;
 const f=new FormData(form);
 retryId ||= crypto.randomUUID();
 busy=true;button.disabled=true;
 status.textContent="Enviando…";
 try{
  const response=await fetch(SERVICE+"/functions/v1/cl360-lvp-intake",{method:"POST",credentials:"omit",cache:"no-store",
   headers:{apikey:KEY,"Content-Type":"application/json"},signal:AbortSignal.timeout(12000),
   body:JSON.stringify({requestId:retryId,name:f.get("name"),phone:f.get("phone"),website:f.get("website"),consent:f.get("consent")==="on",version:VERSION,screening:state.answers})});
  const result=await response.json().catch(()=>null);
  if(response.ok&&result?.ok===true){ready=false;form.reset();fields.disabled=true;form.hidden=true;status.textContent="Tu postulación fue recibida. El equipo de Eterni la revisará.";say("THAY","Listo, Eterni recibió tu postulación. El equipo te contactará si necesita continuar. Gracias por responder.");return;}
  status.textContent=response.status===400?"Revisa las respuestas, el nombre, el teléfono y la autorización.":response.status===429?"Se alcanzó temporalmente el límite de recepción. Intenta más tarde.":"No se pudo confirmar el envío. Intenta de nuevo más tarde.";
 }catch{status.textContent="No se pudo confirmar el envío. Intenta de nuevo con los mismos datos.";}
 finally{busy=false;button.disabled=!ready;}
});
void check();
