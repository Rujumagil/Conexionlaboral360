import {validToken,trackingApi} from "../../assets/cl360-candidate-tracking.mjs?v=folio1";
const $=id=>document.getElementById(id);
const stages={received:["Postulación recibida","Tu entrevista fue registrada. CLab360 podrá revisarla."],review:["En revisión","Tu postulación fue incorporada al proceso de reclutamiento."],contacted:["Contacto registrado","El equipo de reclutamiento registró contacto contigo."],interview:["Etapa de entrevista","Tu postulación pasó a la etapa de entrevista. Confirma horario y ubicación con el reclutador."],evaluation:["En evaluación","El equipo de reclutamiento está evaluando tu postulación."],hired:["Contratación registrada","El equipo registró la contratación. Confirma los detalles directamente con reclutamiento."],closed:["Proceso cerrado","El equipo de reclutamiento cerró el proceso de esta postulación. Puedes explorar otras vacantes."]};
let token=null,busy=false;
function extract(raw){const val=raw.trim();if(validToken(val))return val;try{const u=new URL(val);return u.origin===location.origin&&u.pathname==="/vacantes/mis-postulaciones/"&&!u.search&&validToken(u.hash.slice(1))?u.hash.slice(1):null;}catch{return null;}}
function clear(){token=null;$("code").value="";$("result").hidden=true;$("ref").textContent="";$("description").textContent="";$("expiry").textContent="";$("result-title").textContent="";$("message").textContent="No compartas tu enlace ni documentos personales.";}
async function lookup(value){
 if(busy)return;token=value;if(!validToken(token)){clear();$("message").textContent="Verifica el enlace o código privado.";return;}
 busy=true;$("check").disabled=true;$("refresh").disabled=true;$("clear").disabled=true;$("result").hidden=true;$("message").textContent="Consultando el avance…";$("code").value="";
 try{const r=await trackingApi({action:"status",token});const d=r.data;if(r.status===200&&d?.ok===true&&Object.hasOwn(stages,d.status)&&typeof d.ref==="string"&&Number.isFinite(Date.parse(d.expiresAt))){const [title,copy]=stages[d.status];$("result-title").textContent=title;$("description").textContent=copy;$("ref").textContent="Vacante "+d.ref;$("expiry").textContent="Consulta disponible hasta el "+new Intl.DateTimeFormat("es-MX",{dateStyle:"long"}).format(new Date(d.expiresAt))+".";$("result").hidden=false;$("message").textContent="Consulta realizada. Guarda tu enlace para volver después.";return;}$("message").textContent=r.status===404?"No encontramos una postulación disponible con ese enlace. Puede haber vencido.":r.status===429?"Demasiadas consultas. Intenta más tarde.":"No pudimos consultar el estado por ahora. Intenta de nuevo."; }
 catch{$("message").textContent="No pudimos consultar el estado por ahora. Intenta de nuevo.";}
 finally{busy=false;$("check").disabled=false;$("refresh").disabled=false;$("clear").disabled=false;}
}
$("lookup").addEventListener("submit",e=>{e.preventDefault();void lookup(extract($("code").value));});
$("refresh").addEventListener("click",()=>void lookup(token));$("clear").addEventListener("click",clear);
const fragment=location.hash.slice(1);if(fragment){history.replaceState(null,"",location.pathname);if(validToken(fragment))void lookup(fragment);}
