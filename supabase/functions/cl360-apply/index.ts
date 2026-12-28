import { cl360PublicGuard, readBoundedJson } from "../_shared/cl360-public-abuse.ts";
// Conexión Laboral 360 — public application intake. No client-supplied tenant, role or stage.
const ALLOWED_ORIGINS=new Set(["https://rujumagil.github.io","https://conexionlaboral360.app","https://conexionlaboral360.proyectocompas-info.workers.dev"]);
Deno.serve(async (request: Request) => {
  const origin = request.headers.get("origin") || "";
  const cors = { "Access-Control-Allow-Origin":ALLOWED_ORIGINS.has(origin)?origin:"https://rujumagil.github.io", "Access-Control-Allow-Headers": "content-type, apikey, authorization, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin" };
  const response=(status:number,data:Record<string,unknown>)=>new Response(JSON.stringify(data),{status,headers:{...cors,"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
  if (!ALLOWED_ORIGINS.has(origin)) return response(403, { ok: false, error: "origen_no_permitido" });
  if (request.method === "OPTIONS") return new Response(null, {status: 204, headers: cors});
  if (request.method !== "POST") return response(405, { ok: false, error: "metodo_no_permitido" });
  if (!request.headers.get("content-type")?.startsWith("application/json")) return response(415, { ok: false, error: "formato_invalido" });
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("SUPABASE_SECRET_KEY");
  if (!url || !serviceKey) return response(503, { ok: false, error: "servicio_no_configurado" });
  let body: Record<string, unknown>;
  try {
    body = await readBoundedJson(request,55500,18500) as Record<string,unknown>;
    if (!body || typeof body !== "object" || Array.isArray(body)) throw Error("bad json");
  } catch (err) { return response(err instanceof Error&&err.message==="size"?413:400, { ok: false, error: "datos_invalidos" }); }
  if(Object.keys(body).some(k=>!["name","phone","job","experience","consent","website","attribution","flyConsent","liveChatConsent","historyConsent","transcript","flySessionId","intakeFlow","screening"].includes(k))||
    ["name","phone","job","experience"].some(k=>typeof body[k]!=="string")||(body.website!==undefined&&typeof body.website!=="string"))return response(400,{ok:false,error:"datos_invalidos"});
  // Honeypot: bots which fill the hidden field are discarded without writing PII.
  if (typeof body.website === "string" && body.website.trim()) return response(201, { ok:true });
  const name = String(body.name ?? "").trim().replace(/\s+/g, " ");
  const phone = String(body.phone ?? "").replace(/[^+0-9]/g, "");
  const job = String(body.job ?? "");
  const experience = String(body.experience ?? "").trim();
  // El historial generado por Fly solo se vincula con consentimiento y un UUID de sesión.
  // No se acepta una transcripción proporcionada por el cliente: se usa el registro del servidor.
  const flyConsent = body.flyConsent === true;
  const liveChatConsent = body.liveChatConsent === true;
  const historyConsent = body.historyConsent === true;
  const flySessionId = typeof body.flySessionId==="string" ? body.flySessionId.trim() : "";
  if((flyConsent || liveChatConsent || historyConsent) && !/^[a-f0-9-]{36}$/i.test(flySessionId))
    return response(400,{ok:false,error:"sesion_de_agente_invalida"});
  const transcript=historyConsent&&Array.isArray(body.transcript)?body.transcript:[];
  if(historyConsent&&(!transcript.length||transcript.length>40||JSON.stringify(transcript).length>15000||
    transcript.some(item=>!item||typeof item!=="object"||!["candidate","fly"].includes(item.role)||
      typeof item.body!=="string"||item.body.trim().length<1||item.body.trim().length>750)))
      return response(400,{ok:false,error:"historial_invalido"});
  const screening = (body.screening && typeof body.screening === "object" && !Array.isArray(body.screening)) ? body.screening as Record<string, unknown> : null;
  const levels = ["si", "no", "prefiero_comentarlo"];
  const availabilityValues = ["si", "no", "consultar"];
  if (!screening || Object.keys(screening).some(k=>!["experience_level","availability","preferred_zone"].includes(k)) ||
      typeof screening.experience_level!=="string" || typeof screening.availability!=="string" || (screening.preferred_zone!==undefined&&typeof screening.preferred_zone!=="string") || !levels.includes(String(screening.experience_level || "")) ||
      !availabilityValues.includes(String(screening.availability || "")) ||
      String(screening.preferred_zone ?? "").length > 120) {
    return response(400, { ok: false, error: "preentrevista_incompleta" });
  }
  const verifiedScreening = {
    experience_level: String(screening.experience_level),
    availability: String(screening.availability),
    preferred_zone: String(screening.preferred_zone ?? "").trim(),
    intake_flow: body.intakeFlow === "thay_web_v1" ? "thay_web_v1" : "guided_web"
  };
  if (body.consent !== true || name.length < 3 || name.length > 120 ||
    !/^\+?[0-9]{10,15}$/.test(phone) || !/^[a-z0-9-]{3,80}$/.test(job) ||
    experience.length < 2 || experience.length > 1000) return response(400, { ok:false, error:"verifica_los_campos_y_el_consentimiento" });
  const abuse=await cl360PublicGuard(request,"gc_apply",url,serviceKey,fetch,phone.replace(/^\+52(?=\d{10}$)/,""));
  if(abuse!==200)return response(abuse,{ok:false,error:abuse===429?"limite_de_intentos":"servicio_temporalmente_no_disponible"});
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = request.headers.get("cf-connecting-ip") || request.headers.get("x-real-ip") || forwarded || "unknown";
  const fingerprintBytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(serviceKey.slice(-24) + "|" + ip));
  const fingerprint = Array.from(new Uint8Array(fingerprintBytes)).map(n => n.toString(16).padStart(2, "0")).join("");
  let upstream: Response;
  try {
    upstream = await fetch(url + "/rest/v1/rpc/cl360_submit_screened_application", {
      method: "POST",
      headers: { "apikey": serviceKey, "authorization": "Bearer " + serviceKey, "content-type": "application/json", "prefer": "return=representation" },
      body: JSON.stringify({ p_name:name, p_phone:phone, p_job_slug:job, p_experience:experience, p_screening:verifiedScreening, p_consent:true, p_fingerprint:fingerprint }),signal:AbortSignal.timeout(8500)
    });
  } catch { return response(503, {ok:false,error:"servicio_temporalmente_no_disponible"}); }
  if (!upstream.ok) {
    const err = await upstream.json().catch(() => ({}));
    const message = String(err?.message || "");
    if (message.includes("rate_limited")) return response(429, {ok:false,error:"limite_de_intentos"});
    if (message.includes("job_not_available")) return response(400, {ok:false,error:"vacante_no_disponible"});
    if (message.includes("invalid_screening")) return response(400, {ok:false,error:"preentrevista_incompleta"});
    if (message.includes("invalid_application")) return response(400, {ok:false,error:"datos_invalidos"});
    return response(503, {ok:false,error:"no_se_pudo_registrar"});
  }
  const candidateId = await upstream.json().catch(()=>null);
  const attribution: Record<string,string> = {};
  if(body.attribution && typeof body.attribution === "object" && !Array.isArray(body.attribution)){
    const input=body.attribution as Record<string,unknown>;
    for(const key of ["utm_source","utm_medium","utm_campaign","utm_content","utm_term","campana"]){
      const value=input[key];
      if(typeof value==="string" && /^[a-zA-Z0-9_.-]{1,100}$/.test(value)) attribution[key]=value;
    }
  }
  let attributionSaved=false;
  if(Object.keys(attribution).length && typeof candidateId==="string" && /^[a-f0-9-]{36}$/i.test(candidateId)){
    try{
      const saved=await fetch(url+"/rest/v1/cl360_candidates?workspace_id=eq.c7ab2a78-08e0-4a29-8a3b-fadaf244002f&id=eq."+candidateId+"&select=id",{
        method:"PATCH",headers:{apikey:serviceKey,authorization:"Bearer "+serviceKey,"content-type":"application/json",prefer:"return=representation"},
        body:JSON.stringify({campaign_attribution:attribution}),signal:AbortSignal.timeout(5000)
      });
      const rows=saved.ok?await saved.json():[];
      attributionSaved=Array.isArray(rows)&&rows.length===1;
    }catch{console.error("cl360_campaign_attribution_failed");}
  }
  let flyHistoryLinked = false;
  let liveChatReady = false;
  let flyHistoryCount = 0;
  let browserTranscriptCount=0;
  if((flyConsent || liveChatConsent || historyConsent) && flySessionId){
    try{
      if(typeof candidateId==="string"&&/^[a-f0-9-]{36}$/i.test(candidateId)){
        const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(serviceKey.slice(-24)+"|"+flySessionId));
        const sessionHash=Array.from(new Uint8Array(bytes)).map(n=>n.toString(16).padStart(2,"0")).join("");
        const joined=await fetch(url+"/rest/v1/rpc/cl360_fly_attach_session",{
          method:"POST",
          headers:{"apikey":serviceKey,"authorization":"Bearer "+serviceKey,"content-type":"application/json"},
          body:JSON.stringify({p_candidate_id:candidateId,p_session_hash:sessionHash}),
          signal:AbortSignal.timeout(7000)
        });
        if(joined.ok){
          const count=await joined.json();
          flyHistoryLinked=Number.isInteger(count)&&count>0;
          flyHistoryCount=Number.isInteger(count)?count:0;
          if(historyConsent&&count===0){
            const stored=await fetch(url+"/rest/v1/rpc/cl360_store_browser_transcript",{
              method:"POST",headers:{"apikey":serviceKey,"authorization":"Bearer "+serviceKey,"content-type":"application/json"},
              body:JSON.stringify({p_candidate_id:candidateId,p_session_hash:sessionHash,p_messages:transcript}),
              signal:AbortSignal.timeout(7000)
            });
            if(stored.ok){
              const n=await stored.json().catch(()=>0);
              browserTranscriptCount=Number.isInteger(n)?n:0;
            }else console.error("cl360_browser_transcript_store_failed",{status:stored.status});
          }
          if(liveChatConsent){
            const enabled=await fetch(url+"/rest/v1/cl360_conversations?workspace_id=eq.c7ab2a78-08e0-4a29-8a3b-fadaf244002f&candidate_id=eq."+candidateId+"&fly_session_hash=eq."+sessionHash+"&select=id",{
              method:"PATCH",
              headers:{"apikey":serviceKey,"authorization":"Bearer "+serviceKey,"content-type":"application/json","prefer":"return=representation"},
              body:JSON.stringify({live_chat_enabled:true}),
              signal:AbortSignal.timeout(6500)
            });
            if(enabled.ok){
              const rows=await enabled.json().catch(()=>[]);
              liveChatReady=Array.isArray(rows)&&rows.length===1;
            }else console.error("cl360_live_chat_enable_failed",{status:enabled.status});
          }
        }else console.error("cl360_fly_attach_failed",{code:joined.status});
      }
    }catch(error){console.error("cl360_fly_attach_unavailable",{kind:error instanceof Error?error.name:"unknown"});}
  }
  return response(201, {ok:true,flyHistoryLinked,flyHistoryCount,browserTranscriptCount,liveChatReady,attributionSaved});
});
