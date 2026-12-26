const endpoint="https://app.proyectocompas.app/api/public/cl360/registration";
const uuid=s=>typeof s==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(s);
export function extractToken(hash){const p=new URLSearchParams(hash.replace(/^#/,""));return [...p.keys()].length===1&&uuid(p.get("token"))?p.get("token"):null;}
export async function requestPortal(body,fetcher=fetch){const response=await fetcher(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},credentials:"omit",redirect:"error",cache:"no-store",referrerPolicy:"no-referrer",body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});if(!response.ok)throw Error("unavailable");return response.json();}
export async function mount(doc,loc,hist,send=requestPortal){
 const get=id=>doc.getElementById(id),form=get("form"),status=get("status"),button=get("send"),name=get("full-name"),phone=get("phone"),consent=get("consent");
 let token=extractToken(loc.hash),details;
 // Strip the fragment immediately, before any external request or navigation.
 if(loc.hash)hist.replaceState(null,"",loc.pathname);
 if(!token){status.textContent="Abre el enlace privado que te compartió tu reclutador.";return;}
 try{details=await send({action:"details",token});if(details?.status!=="ready"||typeof details.title!=="string"||typeof details.noticeVersion!=="string"||new URL(details.noticeUrl).protocol!=="https:"||!Number.isFinite(Date.parse(details.expiresAt))||Date.parse(details.expiresAt)<=Date.now())throw Error();get("vacancy").textContent=details.title;get("vacancy").hidden=false;get("notice").href=details.noticeUrl;status.textContent="Ingresa tus datos para que podamos darte seguimiento.";form.hidden=false;}catch{token=null;status.textContent="Tu enlace no está disponible o ha vencido. Solicita uno nuevo a tu reclutador.";return;}
 let busy=false;
 form.addEventListener("submit",async e=>{e.preventDefault();if(busy||!token||!consent.checked)return;const number=phone.value.replace(/[ ()-]/g,"").trim();if(!/^(\+52)?[0-9]{10}$/.test(number)){status.textContent="Introduce un número de 10 dígitos.";return;}if(name.value.trim().length<2)return;busy=true;button.disabled=true;status.textContent="Registrando tu postulación…";try{const r=await send({action:"submit",token,fullName:name.value.trim(),phone:number,noticeVersion:details.noticeVersion,confirm:true});if(r?.status==="registered"){token=null;form.reset();form.hidden=true;status.textContent="Tu postulación quedó registrada. El equipo de reclutamiento revisará tu información.";return;}throw Error();}catch{status.textContent="No pudimos confirmar el registro. Por seguridad no lo repitas; consulta con tu reclutador.";token=null;form.reset();form.hidden=true;}});
}
if(typeof document!=="undefined")void mount(document,location,history);
