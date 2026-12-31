export const trackingEndpoint="https://qwxydjotwhniahaovrff.supabase.co/functions/v1/cl360-candidate-tracking";
const key="sb_publishable_17NekbDHp_ssL_Pf-CnqPg_v0acxqn3";
export const validToken=value=>typeof value==="string"&&/^[a-f0-9]{64}$/.test(value);
export const newToken=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,"0")).join("");
export const trackingLink=token=>validToken(token)?"https://conexionlaboral360.app/vacantes/mis-postulaciones/#"+token:null;
export async function trackingApi(payload){
 const r=await fetch(trackingEndpoint,{method:"POST",credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer",headers:{apikey:key,"Content-Type":"application/json"},signal:AbortSignal.timeout(12500),body:JSON.stringify(payload)});
 return {status:r.status,data:await r.json().catch(()=>null)};
}
export function showTracking(id,token,available){
 const box=document.getElementById(id);if(!box)return;
 box.hidden=false;box.replaceChildren();
 const note=document.createElement("p");
 if(!available||!validToken(token)){note.textContent="Si ya habías enviado esta postulación, utiliza el enlace privado anterior. No es necesario volver a registrarte.";box.append(note);return;}
 note.textContent="Guarda tu enlace privado. Podrás consultar esta postulación durante 30 días, sin contraseña. No lo compartas.";
 const link=document.createElement("a");link.className="tracking-button";link.href=trackingLink(token);link.textContent="Ver mi postulación";link.rel="noreferrer";
 const copy=document.createElement("button");copy.type="button";copy.textContent="Copiar enlace privado";copy.className="tracking-copy";copy.addEventListener("click",async()=>{try{await navigator.clipboard.writeText(link.href);copy.textContent="Enlace copiado";}catch{copy.textContent="Mantén pulsado el enlace para copiarlo";}});
 box.append(note,link,copy);
}
