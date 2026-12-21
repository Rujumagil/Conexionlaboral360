const SERVICE="https://qwxydjotwhniahaovrff.supabase.co";
const KEY="sb_publishable_17NekbDHp_ssL_Pf-CnqPg_v0acxqn3";
const VERSION="qual-intake-v2";
const form=document.getElementById("qual-form"), fields=document.getElementById("qual-fields");
const status=document.getElementById("qual-status"), button=document.getElementById("qual-send");
let ready=false,busy=false,retryId;
async function check(){
 try{
  const r=await fetch(SERVICE+"/rest/v1/rpc/cl360_qualtia_intake_ready",{headers:{apikey:KEY},credentials:"omit",cache:"no-store",signal:AbortSignal.timeout(4500)});
  ready=r.ok&&(await r.json())===true;
 }catch{ready=false;}
 if(ready){fields.disabled=false;status.textContent="Comparte solo los datos que se solicitan.";}
}
form.addEventListener("input",()=>{if(!busy)retryId=undefined;});
form.addEventListener("submit",async e=>{
 e.preventDefault();
 if(!ready||busy||!form.reportValidity())return;
 const f=new FormData(form);
 retryId ||= crypto.randomUUID();
 busy=true;button.disabled=true;
 status.textContent="Enviando…";
 try{
  const response=await fetch(SERVICE+"/functions/v1/cl360-qual-intake",{method:"POST",credentials:"omit",cache:"no-store",
   headers:{apikey:KEY,"Content-Type":"application/json"},signal:AbortSignal.timeout(12000),
   body:JSON.stringify({requestId:retryId,name:f.get("name"),phone:f.get("phone"),website:f.get("website"),consent:f.get("consent")==="on",version:VERSION,screening:{traslado:f.get("traslado"),experiencia:f.get("experiencia"),disponibilidad:f.get("disponibilidad")}})});
  const result=await response.json().catch(()=>null);
  if(response.ok&&result?.ok===true){ready=false;form.reset();fields.disabled=true;status.textContent="Tu postulación fue recibida. El equipo de Eterni la revisará.";return;}
  status.textContent=response.status===400?"Revisa las respuestas, el nombre, el teléfono y la autorización.":response.status===429?"Se alcanzó temporalmente el límite de recepción. Intenta más tarde.":"No se pudo confirmar el envío. Intenta de nuevo más tarde.";
 }catch{status.textContent="No se pudo confirmar el envío. Intenta de nuevo con los mismos datos.";}
 finally{busy=false;button.disabled=!ready;}
});
void check();
