import { cl360PublicGuard, readBoundedJson } from "../_shared/cl360-public-abuse.ts";
// Public opt-in web intake; no browser-supplied tenant, assignee, or raw conversation.
const SITE="https://conexionlaboral360.app";
const PUBLIC_KEY="sb_publishable_17NekbDHp_ssL_Pf-CnqPg_v0acxqn3";
const VERSION="eterni-freelance-web-v1";
const GUIDED_VERSION="eterni-freelance-interview-v2";
const GUIDED_DIGEST="eef63848ef6b85ec4c2f9d875c783fb2b922bd423d02b95d9817785eed1d20a3";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function parse(body:unknown){
 if(!body||typeof body!=="object"||Array.isArray(body))return null;
 const b=body as Record<string,unknown>;
 if(typeof b.ref!=="string"||!/^ET-[0-9]{3}$/.test(b.ref))return null;
 if(b.action==="salary"&&Object.keys(b).length===2)return {action:"salary" as const,ref:b.ref};
 if(b.action!=="submit"||Object.keys(b).some(k=>!["action","ref","requestId","name","phone","consent","version","website","screening"].includes(k)))return null;
 if(b.website!==undefined&&typeof b.website!=="string")return null;
 if(typeof b.website==="string"&&b.website.trim())return {action:"trap" as const};
 const name=typeof b.name==="string"?b.name.trim().replace(/\s+/g," "):"";
 const given=typeof b.phone==="string"?b.phone.trim().replace(/[\s().-]/g,""):"";
 const phone=given.startsWith("+52")?given.slice(3):given;
 const s=b.screening as Record<string,unknown>|null;
 if(typeof b.requestId!=="string"||!UUID.test(b.requestId)||name.length<3||name.length>120||!/^[0-9]{10}$/.test(phone)||b.consent!==true||b.version!==VERSION||!s||typeof s!=="object"||Array.isArray(s)||Object.keys(s).length!==7||!["si","revisar"].includes(String(s.traslado))||!["si","no","comentar"].includes(String(s.experiencia))||!["disponible","confirmar"].includes(String(s.disponibilidad))||!["completa","revisar"].includes(String(s.documentacion))||!["si","preparar"].includes(String(s.cv))||!["si","revisar","no_aplica"].includes(String(s.licencia))||!["si","revisar","no_aplica"].includes(String(s.estudios))||Object.values(s).some(v=>typeof v!=="string"))return null;
 return {action:"submit" as const,ref:b.ref,requestId:b.requestId,name,phone,screening:{traslado:s.traslado,experiencia:s.experiencia,disponibilidad:s.disponibilidad,documentacion:s.documentacion,cv:s.cv,licencia:s.licencia,estudios:s.estudios}};
}
// Guided mode is independently gated by the server and private database. No client screening blob.
export function parseGuided(body:unknown){
 if(!body||typeof body!=="object"||Array.isArray(body))return null;
 const b=body as Record<string,unknown>,fields=Object.keys(b);
 if(b.action==="guided_status"&&fields.length===1)return {rpc:"status" as const,args:{}};
 if(b.action==="guided_begin"&&fields.length===4&&typeof b.ref==="string"&&/^ET-[0-9]{3}$/.test(b.ref)&&typeof b.invite==="string"&&/^[a-f0-9]{64}$/.test(b.invite)&&b.noticeDigest===GUIDED_DIGEST)return {rpc:"begin" as const,args:{p_ref:b.ref,p_invite:b.invite,p_notice_digest:b.noticeDigest}};
 if(b.action!=="guided_step"||typeof b.token!=="string"||!/^[a-f0-9]{64}$/.test(b.token)||typeof b.op!=="string"||!["read","begin","consent_accept","consent_decline","answer","submit","human","withdraw"].includes(b.op))return null;
 const allowed=["action","token","op","revision"];
 if(b.op==="answer")allowed.push("question","value");
 if(b.op==="consent_accept"){allowed.push("noticeDigest");if(b.noticeDigest!==GUIDED_DIGEST)return null;}
 if(b.op==="submit")allowed.push("name","phone","website");
 if(fields.some(k=>!allowed.includes(k)))return null;
 if((b.op!=="read"&&b.op!=="withdraw"||b.revision!=null)&&(!Number.isSafeInteger(b.revision)||Number(b.revision)<1||Number(b.revision)>16))return null;
 if(b.op==="answer"&&(typeof b.question!=="string"||typeof b.value!=="string"||!["traslado","experiencia","disponibilidad","estudios","licencia","documentacion","cv"].includes(String(b.question))||!["si","no","revisar","comentar","disponible","confirmar","completa","preparar"].includes(String(b.value))))return null;
 const name=typeof b.name==="string"?b.name.trim().replace(/\s+/g," "):"";
 const given=typeof b.phone==="string"?b.phone.trim().replace(/[\s().-]/g,""):"";
 const phone=given.startsWith("+52")?given.slice(3):given;
 if(b.op==="submit"&&(name.length<3||name.length>120||!/^[0-9]{10}$/.test(phone)||(b.website!==undefined&&(typeof b.website!=="string"||b.website.trim()))))return null;
 return {rpc:"step" as const,args:{p_token:b.token,p_expected:b.revision??null,p_action:b.op,p_question:b.question??null,p_value:b.value??null,p_name:b.op==="submit"?name:null,p_phone:b.op==="submit"?phone:null,p_notice_digest:b.op==="consent_accept"?b.noticeDigest:null}};
}
export async function handler(request:Request,env:(key:string)=>string|undefined,fetcher:typeof fetch=fetch){
 const cors={"Access-Control-Allow-Origin":SITE,"Access-Control-Allow-Headers":"content-type, apikey","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin"};
 const json=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"}});
 if(request.headers.get("origin")!==SITE)return json(403,{ok:false});
 if(request.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(request.method!=="POST"||request.headers.get("apikey")!==PUBLIC_KEY)return json(403,{ok:false});
 if(request.headers.get("content-type")?.split(";")[0].trim()!=="application/json")return json(415,{ok:false});
 let raw:unknown;try{raw=await readBoundedJson(request,2048);}catch{return json(400,{ok:false});}
 const g=parseGuided(raw),guidedOn=env("CL360_FREELANCE_INTERVIEW_V2")==="true";
 if(g?.rpc==="status")return json(200,{ok:true,guided:guidedOn});
 if(g){
  if(!guidedOn && !(g.rpc==="step"&&g.args.p_action==="withdraw"))return json(403,{ok:false});
  const url=env("SUPABASE_URL"),key=env("SUPABASE_SERVICE_ROLE_KEY")||env("SUPABASE_SECRET_KEY");
  if(!url||!key)return json(503,{ok:false});
  if(!(g.rpc==="step"&&g.args.p_action==="withdraw")){
   const subject=g.rpc==="begin"?g.args.p_invite:g.args.p_token;
   const abuse=await cl360PublicGuard(request,g.rpc==="begin"?"eterni_begin":"eterni_step",url,key,fetcher,typeof subject==="string"?subject:null);
   if(abuse!==200)return json(abuse,{ok:false});
  }
  try{
   const r=await fetcher(url+"/rest/v1/rpc/cl360_freelance_interview_"+g.rpc,{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},signal:AbortSignal.timeout(8500),body:JSON.stringify(g.args)});
   const data=await r.json().catch(()=>null);
   if(!r.ok||!data||typeof data!=="object")return json(data?.code==="54000"?429:data?.code==="22023"?400:503,{ok:false});
   // Never forward server details or token in step responses.
   const {status,revision,ref,expiresAt,noticeVersion,noticeDigest,question,token,stale,reason}=data;
   if(!["orientation","consent_pending","questions","await_contact","complete","withdrawn","handoff"].includes(status)||!Number.isSafeInteger(revision)||!/^ET-[0-9]{3}$/.test(ref)||noticeVersion!==GUIDED_VERSION||noticeDigest!==GUIDED_DIGEST||!Number.isFinite(Date.parse(expiresAt)))return json(503,{ok:false});
   if(g.rpc==="begin"&&(typeof token!=="string"||!/^[a-f0-9]{64}$/.test(token)))return json(503,{ok:false});
   return json(200,{ok:true,status,revision,ref,expiresAt,noticeVersion,noticeDigest,question:typeof question==="string"?question:null,...(g.rpc==="begin"?{token}:{}),...(stale===true?{stale:true}:{}),...(reason==="existing_intake_review"?{reason}:{})});
  }catch{return json(503,{ok:false});}
 }
 const parsed=parse(raw);
 if(!parsed)return json(400,{ok:false});
 // Independent invitation-only pilot: ordinary legacy intake remains unchanged.
 if(parsed.action==="trap")return json(202,{ok:true});
 const url=env("SUPABASE_URL"),key=env("SUPABASE_SERVICE_ROLE_KEY")||env("SUPABASE_SECRET_KEY");
 if(!url||!key)return json(503,{ok:false});
 const salary=parsed.action==="salary";
 const abuse=await cl360PublicGuard(request,salary?"eterni_salary":"eterni_apply",url,key,fetcher,salary?null:parsed.phone);
 if(abuse!==200)return json(abuse,{ok:false});
 const name=salary?"cl360_eterni_web_salary":"cl360_eterni_web_receive";
 const body=salary?{p_ref:parsed.ref}:{p_ref:parsed.ref,p_request:parsed.requestId,p_name:parsed.name,p_phone:parsed.phone,p_consent:true,p_version:VERSION,p_screening:parsed.screening};
 try{
  const r=await fetcher(url+"/rest/v1/rpc/"+name,{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},signal:AbortSignal.timeout(8500),body:JSON.stringify(body)});
  const data=await r.json().catch(()=>null);
  if(salary&&r.ok&&typeof data==="string"&&data.length>0&&data.length<500)return json(200,{ok:true,answer:data});
  if(!salary&&r.ok&&data===true)return json(202,{ok:true});
  return json(data?.code==="54000"?429:503,{ok:false});
 }catch{return json(503,{ok:false});}
}
// verify_jwt=false supports anonymous candidates; guarded exact public key/origin, SQL gate, limits and consent.
if(typeof Deno!=="undefined")Deno.serve(req=>handler(req,k=>Deno.env.get(k)));
