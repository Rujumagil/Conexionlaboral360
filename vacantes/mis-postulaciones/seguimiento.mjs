import {validToken,trackingApi} from "../../assets/cl360-candidate-tracking.mjs?v=folio1";
const $=id=>document.getElementById(id);
const stages={
 received:["Postulación recibida","Recepción","Tu entrevista fue registrada. CLab360 podrá revisarla.","Espera la revisión","Mantente atento al contacto que proporcionaste. No repitas la entrevista ni envíes documentos.",false],
 review:["En revisión","Reclutamiento","Tu postulación fue incorporada al proceso de reclutamiento.","Revisa tu teléfono","El equipo revisará tu postulación. No necesitas volver a registrarte. Una cita aún no está confirmada.",false],
 contacted:["Contacto registrado","Reclutamiento","El equipo registró una acción de contacto contigo.","Continúa por el canal acordado","Si ya recibiste un mensaje, responde por ese medio. Si todavía no lo has recibido, mantente atento; este registro no confirma su entrega.",false],
 interview:["Etapa de entrevista","Reclutamiento","Tu postulación está en etapa de entrevista.","Confirma la cita","Consulta con el reclutador la fecha, hora, ubicación y documentos que debes llevar. No acudas sin confirmar esos datos.",false],
 evaluation:["En evaluación","Reclutamiento","El equipo de reclutamiento está evaluando tu postulación.","Espera la resolución","Mantente atento al canal acordado. No se ha confirmado una contratación por mostrar esta etapa.",false],
 hired:["Contratación registrada","Resultado","El equipo registró la etapa de contratación.","Confirma tu incorporación","Consulta directamente las condiciones y fecha de inicio con el reclutador. Este portal no sustituye los documentos de contratación.",false],
 closed:["Proceso cerrado","Resultado","El equipo de reclutamiento cerró el proceso de esta postulación.","Explora otras oportunidades","Puedes revisar las vacantes disponibles y elegir otra que se adapte a ti.",true]
};
let token=null,busy=false,generation=0;
const timeZone="America/Mexico_City";
const defaultMessage="No compartas tu enlace ni documentos personales.";
function extract(raw){const val=raw.trim();if(validToken(val))return val;try{const u=new URL(val);return u.origin===location.origin&&u.pathname==="/vacantes/mis-postulaciones/"&&!u.search&&validToken(u.hash.slice(1))?u.hash.slice(1):null;}catch{return null;}}
function resetResult(){
 $("result").hidden=true;$("result").removeAttribute("data-stage");$("other-jobs").hidden=true;
 for(const id of ["ref","description","expiry","result-title","stage-group","action-title","action-copy","checked-at"])$(id).textContent="";
}
function controls({pending=false,retry=false,active=false}={}){
 $("check").disabled=pending;$("refresh").disabled=pending;
 $("lookup-actions").hidden=!active;$("retry").hidden=!retry;$("retry").disabled=pending;
}
function clear(message=defaultMessage){
 generation++;token=null;busy=false;$("code").value="";resetResult();controls();$("message").textContent=message;
}
function render(d){
 const [title,group,copy,next,detail,other]=stages[d.status];
 $("result-title").textContent=title;$("stage-group").textContent=group;$("description").textContent=copy;$("ref").textContent="Vacante "+d.ref;
 $("action-title").textContent=next;$("action-copy").textContent=detail;$("other-jobs").hidden=!other;
 $("expiry").textContent=new Intl.DateTimeFormat("es-MX",{dateStyle:"long",timeZone}).format(new Date(d.expiresAt));
 $("checked-at").textContent=new Intl.DateTimeFormat("es-MX",{dateStyle:"medium",timeStyle:"short",timeZone}).format(new Date())+" (centro de México)";
 $("result").dataset.stage=d.status;$("result").hidden=false;
 $("message").textContent="Consulta realizada. Conserva tu enlace privado.";controls();$("result-title").focus({preventScroll:true});
}
async function lookup(value){
 if(busy)return;if(!validToken(value)){clear("Verifica el enlace o código privado.");return;}
 token=value;const request=++generation;busy=true;resetResult();controls({pending:true,active:true});$("message").textContent="Consultando el avance…";$("code").value="";
 try{
  const r=await trackingApi({action:"status",token:value});if(request!==generation)return;const d=r.data;
  if(r.status===200&&d?.ok===true&&Object.hasOwn(stages,d.status)&&typeof d.ref==="string"&&d.ref.length>0&&d.ref.length<=128&&Number.isFinite(Date.parse(d.expiresAt))){render(d);return;}
  if(r.status===404){clear("No encontramos una postulación disponible con ese enlace. Puede haber vencido. Revisa tu enlace o continúa con reclutamiento.");return;}
  if(r.status===429){$("message").textContent="Demasiadas consultas. Intenta más tarde con tu enlace privado.";token=null;controls();return;}
  $("message").textContent="No pudimos consultar el estado por ahora. Puedes volver a intentar.";controls({retry:true,active:true});
 }catch{
  if(request!==generation)return;$("message").textContent="No pudimos consultar el estado por ahora. Puedes volver a intentar.";controls({retry:true,active:true});
 }finally{if(request===generation){busy=false;$("check").disabled=false;$("refresh").disabled=false;}}
}
$("lookup").addEventListener("submit",e=>{e.preventDefault();void lookup(extract($("code").value));});
for(const id of ["refresh","retry"])$(id).addEventListener("click",()=>void lookup(token));
for(const id of ["clear","cancel"])$(id).addEventListener("click",()=>{clear();$("code").focus();});
const fragment=location.hash.slice(1);if(fragment){history.replaceState(null,"",location.pathname);if(validToken(fragment))void lookup(fragment);else clear("Verifica el enlace o código privado.");}
