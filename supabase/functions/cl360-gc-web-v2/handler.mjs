// Isolated structured G&C v2. No import, fallback or writes to legacy endpoint.
const ORIGIN="https://conexionlaboral360.app";
const SLUGS=new Set(["coto-la-cima","coto-magnolias","coto-montero","obra-sutaj","servicio-colon"]);
const VERSION="gc-candidatos-2026-12-23-v1";
const NOTICE="https://conexionlaboral360.app/aviso-gc-candidatos/";
const keys=(obj,expected)=>obj&&typeof obj==="object"&&!Array.isArray(obj)&&Object.keys(obj).sort().join(",")===expected.slice().sort().join(",");
const token=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const allowed=(x)=>typeof x==="string";
export function createGcWebV2({env,fetcher=globalThis.fetch}) {
 return async request=>{
  const origin=request.headers.get("origin")||"";
  const cors={"Access-Control-Allow-Origin":ORIGIN,"Access-Control-Allow-Headers":"content-type,apikey","Access-Control-Allow-Methods":"POST,OPTIONS","Vary":"Origin"};
  const response=(status,data)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json;charset=utf-8","Cache-Control":"no-store"}});
  if(origin!==ORIGIN)return response(403,{status:"denied"});
  if(request.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
  if(request.method!=="POST")return response(405,{status:"invalid"});
  if(env("CL360_GC_WEB_V2_EDGE_ENABLED")!=="true")return response(503,{status:"closed"});
  if(!request.headers.get("content-type")?.startsWith("application/json"))return response(415,{status:"invalid"});
  const base=env("SUPABASE_URL"),key=env("SUPABASE_SERVICE_ROLE_KEY")||env("SUPABASE_SECRET_KEY");
  if(!base||!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(base)||!key)return response(503,{status:"closed"});
  let input;
  try{const raw=await request.text();if(raw.length>4096)return response(413,{status:"invalid"});input=JSON.parse(raw);}catch{return response(400,{status:"invalid"});}
  const action=input?.action;
  let rpc,params;
  if(action==="begin"&&keys(input,["action","slug"])&&SLUGS.has(input.slug)){
   rpc="cl360_gc_web_v2_begin";params={p_slug:input.slug};
  }else if(action==="status"&&keys(input,["action","token"])&&token(input.token)){
   rpc="cl360_gc_web_v2_status";params={p_token:input.token};
  }else if(action==="submit"&&keys(input,["action","token","name","phone","consent","noticeVersion","screening"])&&token(input.token)&&input.consent===true&&input.noticeVersion===VERSION&&
    allowed(input.name)&&input.name.trim().length>=3&&input.name.trim().length<=120&&allowed(input.phone)&&/^\+?[0-9]{10,15}$/.test(input.phone)&&
    keys(input.screening,["experience_level","availability"])&&["si","no","prefiero_comentarlo"].includes(input.screening.experience_level)&&["si","no","consultar"].includes(input.screening.availability)){
   rpc="cl360_gc_web_v2_submit";params={p_token:input.token,p_name:input.name.trim().replace(/\s+/g," "),p_phone:input.phone,p_consent:true,p_notice_version:VERSION,p_screening:input.screening};
  }else return response(400,{status:"invalid"});
  let data;
  try{
   const up=await fetcher(base.replace(/\/$/,"")+"/rest/v1/rpc/"+rpc,{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(params),redirect:"error",signal:AbortSignal.timeout(10000)});
   if(!up.ok)return response(503,{status:action==="submit"?"not_confirmed":"closed"});
   data=await up.json();
  }catch{return response(503,{status:action==="submit"?"not_confirmed":"closed"});}
  if(action==="begin"){
   if(data===null)return response(503,{status:"closed"});
   if(!keys(data,["token","noticeVersion","noticeUrl","expiresAt"])||!token(data.token)||data.noticeVersion!==VERSION||data.noticeUrl!==NOTICE||!Number.isFinite(Date.parse(data.expiresAt)))
    return response(503,{status:"closed"});
   return response(200,{token:data.token,noticeVersion:VERSION,noticeUrl:NOTICE,expiresAt:data.expiresAt});
  }
  const list=action==="submit"?["received","closed","expired","conflict","invalid"]:["received","not_received","expired"];
  if(!keys(data,["status"])||!list.includes(data.status))return response(503,{status:action==="submit"?"not_confirmed":"closed"});
  return response(data.status==="received"&&action==="submit"?201:data.status==="conflict"?409:data.status==="closed"?503:data.status==="invalid"?400:200,{status:data.status});
 };
}
