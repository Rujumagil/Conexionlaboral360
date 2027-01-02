import {newToken,trackingApi,showTracking} from "../../assets/cl360-candidate-tracking.mjs?v=folio1";
import {fetchConectalenBoardListings,conectalenWebFor} from "../../assets/cl360-board-conectalen.mjs?v=nl3";
import {questions,interpret,replyToFaq} from "./dialogo.mjs?v=nl2";
const $=id=>document.getElementById(id);
const ref=new URL(location.href).searchParams.get("vacante"),version="cl360-conectalen-web-v1";
let job=null,qs=[],index=0,phase="loading",answers={},consent=false,name="",phone="",pending=null,busy=false,epoch=0;
const status=(text,error=false)=>{$("status").textContent=text;$("status").classList.toggle("error",error);$("status").dataset.ready=(!error&&text==="La entrevista está disponible.")?"true":"false";};
function say(who,copy){
 const li=document.createElement("li"),tag=document.createElement("span");li.className="thay-turn"+(who==="Tú"?" thay-turn--candidate":"");tag.className="thay-role";tag.textContent=who;li.append(tag,document.createTextNode(copy));$("history").append(li);while($("history").children.length>32)$("history").firstElementChild.remove();$("history").scrollTop=$("history").scrollHeight;
}
function configure({options=[],input=false,label="Tu respuesta para THAY",placeholder="Tu respuesta o pregunta…",type="text",max=160,progress="",tip="",primary=false}={}){
 const generation=++epoch;$("options").replaceChildren();$("options").hidden=!options.length;$("composer").hidden=!input;$("consent-link").hidden=phase!=="consent";$("restart").hidden=["loading","done","closed","uncertain","sending"].includes(phase);$("restart").disabled=busy;$("previous").hidden=busy||!(phase==="questions"&&index>0||phase==="consent");
 $("progress").textContent=progress;const bar=$("progress-bar"),total=Math.max(1,qs.length+4);bar.max=total;bar.value=phase==="done"?total:phase==="consent"?qs.length:phase==="name"?qs.length+1:phase==="phone"?qs.length+2:["review","sending","uncertain"].includes(phase)?qs.length+3:Math.min(index,qs.length);$("answer-label").textContent=label;$("answer").type=type;$("answer").maxLength=max;$("answer").placeholder=placeholder;$("answer").autocomplete=phase==="name"?"name":phase==="phone"?"tel":"off";$("answer").inputMode=phase==="phone"?"tel":"text";$("answer").value="";$("privacy-tip").textContent=tip;
 for(const [v,copy] of options){const b=document.createElement("button");b.type="button";b.textContent=copy;b.dataset.choice=v;if(primary&&v==="submit")b.classList.add("primary");b.addEventListener("click",()=>{if(generation===epoch&&!busy)void respond(v,true)});$("options").append(b);}
}
function question(){
 phase="questions";const q=qs[index];
 configure({options:q.options,input:true,progress:"Pregunta "+(index+1)+" de "+qs.length,tip:"Escribe o elige una respuesta. No compartas datos ni documentos; los mensajes libres no se guardan ni se envían."});
 say("THAY",q.question);
}
function askConsent(){
 phase="consent";say("THAY","Gracias por tus respuestas. ¿Autorizas el registro de tus respuestas, nombre y teléfono para que CLab360 te contacte exclusivamente sobre esta vacante? Puedes leer el aviso de privacidad antes de decidir. Al enviar podrás guardar un enlace privado de seguimiento válido durante 30 días.");
 configure({options:[["accept","Sí, autorizo el registro y contacto"],["decline","No autorizo"]],progress:"Autorización de privacidad",tip:"Todavía no se ha enviado ninguna respuesta ni dato personal."});
}
function contact(next){
 phase=next;
 if(next==="name"){say("THAY","Gracias por autorizarlo. ¿Cuál es tu nombre completo?");configure({input:true,label:"Nombre completo",placeholder:"Escribe tu nombre completo",max:120,progress:"Datos de contacto · 1 de 2",tip:"Solo guardaremos tu nombre cuando confirmes el envío."});}
 else{say("THAY","¿A qué teléfono de 10 dígitos puede contactarte CLab360?");configure({input:true,label:"Teléfono de contacto",placeholder:"Escribe tu teléfono",type:"tel",max:20,progress:"Datos de contacto · 2 de 2",tip:"Solo guardaremos tu teléfono cuando confirmes el envío."});}
}
function review(){
 phase="review";say("THAY","Revisa tus respuestas antes de enviar: "+qs.map(q=>q.options.find(x=>x[0]===answers[q.key])?.[1]).filter(Boolean).join("; ")+". Tu nombre y teléfono no aparecen aquí por privacidad. ¿Quieres enviar tu postulación? La revisión es humana y no garantiza contratación.");
 configure({options:[["submit","Enviar mi postulación"],["edit","Corregir datos de contacto"],["edit_questions","Corregir respuestas"],["cancel","Cancelar sin enviar"]],primary:true,progress:"Confirmación final",tip:"Tus respuestas se convertirán en un resumen privado para revisión humana."});
}
function clear(){name="";phone="";answers={};consent=false;pending=null;$("answer").value="";$("website").value="";}
function end(copy,kind="done"){clear();$("candidate-next").hidden=false;phase=kind;configure({progress:kind==="done"?"Entrevista finalizada":"Entrevista cerrada"});say("THAY",copy);$("input-area").hidden=true;}
function start(){
 clear();index=0;answers={licencia:"no_aplica"};$("input-area").hidden=false;$("candidate-next").hidden=true;$("history").replaceChildren();
 say("THAY","¡Hola! Soy THAY. Te acompaño en tu preentrevista para "+job.name+". Puedes preguntarme sobre sueldo, horario o requisitos. Responde "+qs.length+" preguntas, autoriza el contacto y confirma el envío. CLab360 revisará tu postulación.");question();
}
async function send(){
 if(!consent||!name||!phone||busy||!["review","uncertain"].includes(phase))return;
 if(!pending)pending={ref,requestId:crypto.randomUUID(),name,phone,consent:true,version,action:"submit",token:newToken(),website:$("website").value,screening:{...answers}};
 busy=true;phase="sending";configure({progress:"Registrando…",tip:"Espera la confirmación."});status("Enviando tu postulación…");
 try{
  const r=await trackingApi(pending);const x=r.data;
  if(r.status===202&&x?.ok===true){const token=pending.token;status("Postulación recibida por CLab360.");end(/^CL-1(2[89]|3[0-6])$/.test(ref)&&answers.documentacion!=="completa"?"Tu postulación quedó registrada para revisión. Sanmina requiere los ocho documentos físicamente completos: mientras falte alguno, no podremos confirmar una cita ni emitir un pase. No envíes documentos por chat; el equipo de reclutamiento puede orientar tu seguimiento.":"¡Gracias! Tu postulación fue recibida. CLab360 revisará el resumen y, si corresponde, te contactará para dar seguimiento. No envíes documentos en línea.");showTracking("tracking-receipt",token,x.tracking===true);return;}
  if(r.status===409){status("La recepción se cerró.",true);end("Esta vacante ya no recibe postulaciones por aquí. Puedes consultar otras vacantes en la bolsa.","closed");return;}
  if(r.status===400){pending=null;name="";phone="";status("Revisa los datos de contacto.",true);say("THAY","Necesito que confirmes nuevamente los datos de contacto.");contact("name");return;}
  status(r.status===429?"Recepción temporalmente limitada. Intenta más tarde.":"No se pudo confirmar el registro.",true);
 }catch{status("No se pudo confirmar el registro.",true);}finally{busy=false;if(phase==="sending"){phase="uncertain";say("THAY","No pude confirmar la recepción. Puedes reintentar con los mismos datos sin duplicar la postulación.");configure({options:[["retry","Reintentar envío"]],progress:"Confirmación pendiente",tip:"Conservamos esta solicitud únicamente en la página actual."});}}
}
async function respond(raw,choice=false){
 if(busy)return;const value=String(raw??"").trim();if(!value)return;$("answer").value="";
 if(phase==="questions"){
  const current=qs[index],r=interpret(current,value,choice);
  if(r.kind==="salary"){say("Tú","Consulta sobre el sueldo.");say("THAY","CLab360 te confirmará el sueldo y las condiciones económicas. No quiero darte un dato sin confirmar.");say("THAY",current.question);return;}
  if(r.kind==="confirm"){say("Tú","Indico "+r.level+" concluida.");say("THAY","Gracias. La escolaridad publicada es "+r.minimum+". ¿Confirmas que cumples con ese requisito? Los documentos se revisan presencialmente.");return;}
  if(r.kind==="info"){say("Tú","Consulta sobre la vacante.");say("THAY",replyToFaq(r.topic,job));say("THAY",current.question);return;}
  if(r.kind!=="value"){say("THAY","Para entenderte bien, elige la opción que mejor describa tu situación. No necesito datos personales ni documentos.");say("THAY",current.question);return;}
  const selected=current.options.find(x=>x[0]===r.value);if(!selected)return;
  answers[current.key]=r.value;if((current.key==="traslado"&&r.value==="revisar"||current.key==="disponibilidad"&&r.value==="confirmar")){$("candidate-next").hidden=false;}say("Tú",selected[1]);index++;
  if(index<qs.length){say("THAY",current.key==="experiencia"&&r.value==="no"&&/no se requiere experiencia/i.test(job.confirmedRequirements)?"Está bien, esta vacante no requiere experiencia previa.":current.key==="traslado"&&r.value==="revisar"?"Anotado; podrás confirmar el trayecto con reclutamiento.":"Gracias, lo tengo.");question();}else askConsent();return;
 }
 if(phase==="consent"&&choice){if(value==="accept"){consent=true;say("Tú","Sí, autorizo el registro y contacto.");contact("name");}else if(value==="decline"){status("Entrevista cerrada sin envío.");end("De acuerdo. No se ha registrado tu postulación.","closed");}return;}
 if(phase==="name"&&!choice){if(!consent||value.length<3||value.length>120||!/^\p{L}[\p{L}\p{M} .’'-]+$/u.test(value)){say("THAY","Escribe únicamente tu nombre y apellido, sin números ni otro dato.");return;}name=value;say("Tú","Nombre proporcionado.");contact("phone");return;}
 if(phase==="phone"&&!choice){const digits=value.replace(/[ ()-]/g,"");if(!consent||!/^\d{10}$/.test(digits)){say("THAY","Escribe un teléfono válido de 10 dígitos, sin otros datos.");return;}phone=digits;say("Tú","Teléfono proporcionado.");review();return;}
 if(phase==="review"&&choice){if(value==="submit")await send();else if(value==="edit"){name="";phone="";contact("name");}else if(value==="edit_questions"){name="";phone="";consent=false;index=0;answers={licencia:"no_aplica"};say("THAY","Podemos revisar tus respuestas desde el inicio, sin enviar nada.");question();}else if(value==="cancel"){status("Entrevista cerrada sin envío.");end("De acuerdo. No se ha enviado tu postulación.","closed");}return;}
 if(phase==="uncertain"&&choice&&value==="retry")await send();
}
$("composer").addEventListener("submit",e=>{e.preventDefault();void respond($("answer").value);});
$("previous").addEventListener("click",()=>{if(!busy&&!pending&&(phase==="questions"&&index>0||phase==="consent")){index=Math.max(0,index-1);delete answers[qs[index].key];say("THAY","Claro, puedes corregir esta respuesta antes de continuar.");question();}});
$("restart").addEventListener("click",()=>{if(!busy&&!pending&&job){status("La entrevista está disponible.");start();}});
async function init(){
 if(!/^CL-1(0[1-9]|[1-3][0-9]|4[0-4])$/.test(ref||"")){status("Referencia no válida.",true);return;}
 const catalog=await fetchConectalenBoardListings();job=catalog.find(x=>x.reference===ref);
 if(!job||!conectalenWebFor(job,catalog)){job=null;status("La postulación directa no está disponible por el momento. Consulta la bolsa.",true);return;}
 $("title").textContent=job.name;$("zone").textContent=job.zone;$("duties").textContent=job.activities.join(" ");$("requirements").textContent=job.confirmedRequirements;$("shift").textContent=job.confirmedShift;$("pay").textContent=job.confirmedSalary||"Por confirmar con reclutamiento";$("pay-summary").textContent="Sueldo: "+(job.confirmedSalary||"por confirmar con reclutamiento");$("benefits").textContent=job.confirmedBenefits;$("similar-jobs").href="../?similar="+encodeURIComponent(job.slug)+"#vacantes";$("detail-section").hidden=false;$("details").open=window.matchMedia("(min-width: 900px)").matches;$("back").href="../?vacante="+encodeURIComponent(job.slug)+"#vacantes";
 qs=questions(job);$("thay-chat").hidden=false;status("La entrevista está disponible.");$("status").dataset.ready="true";start();
}
void init();
