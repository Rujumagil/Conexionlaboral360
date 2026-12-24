// Public opt-in web intake; no browser-supplied tenant, assignee, or raw conversation.
const SITE="https://conexionlaboral360.app";
const PUBLIC_KEY="sb_publishable_17NekbDHp_ssL_Pf-CnqPg_v0acxqn3";
const VERSION="eterni-freelance-web-v1";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function parse(body:unknown){
 if(!body||typeof body!=="object"||Array.isArray(body))return null;
 const b=body as Record<string,unknown>;
 if(typeof b.ref!=="string"||!/^ET-[0-9]{3}$/.test(b.ref))return null;
 if(b.action==="salary"&&Object.keys(b).length===2)return {action:"salary" as const,ref:b.ref};
 if(b.action!=="submit"||Object.keys(b).some(k=>!["action","ref","requestId","name","phone","consent","version","website","screening"].includes(k)))return null;
 if(typeof b.website==="string"&&b.website.trim())return {action:"trap" as const};
 const name=typeof b.name==="string"?b.name.trim().replace(/\s+/g," "):"";
 const given=typeof b.phone==="string"?b.phone.trim().replace(/[\s().-]/g,""):"";
 const phone=given.startsWith("+52")?given.slice(3):given;
 const s=b.screening as Record<string,unknown>|null;
 if(typeof b.requestId!=="string"||!UUID.test(b.requestId)||name.length<3||name.length>120||!/^[0-9]{10}$/.test(phone)||b.consent!==true||b.version!==VERSION||!s||typeof s!=="object"||Array.isArray(s)||Object.keys(s).length!==7||!["si","revisar"].includes(String(s.traslado))||!["si","no","comentar"].includes(String(s.experiencia))||!["disponible","confirmar"].includes(String(s.disponibilidad))||!["completa","revisar"].includes(String(s.documentacion))||!["si","preparar"].includes(String(s.cv))||!["si","revisar","no_aplica"].includes(String(s.licencia))||!["si","revisar","no_aplica"].includes(String(s.estudios))||Object.values(s).some(v=>typeof v!=="string"))return null;
 return {action:"submit" as const,ref:b.ref,requestId:b.requestId,name,phone,screening:{traslado:s.traslado,experiencia:s.experiencia,disponibilidad:s.disponibilidad,documentacion:s.documentacion,cv:s.cv,licencia:s.licencia,estudios:s.estudios}};
}
async function readSmall(req:Request){
 const reader=req.body?.getReader();if(!reader)throw Error("body");
 const decoder=new TextDecoder("utf-8",{fatal:true});let value="",size=0;
 while(true){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>2048){await reader.cancel();throw Error("size");}value+=decoder.decode(part.value,{stream:true});}
 return JSON.parse(value+decoder.decode());
}
export async function handler(request:Request,env:(key:string)=>string|undefined,fetcher:typeof fetch=fetch){
 const cors={"Access-Control-Allow-Origin":SITE,"Access-Control-Allow-Headers":"content-type, apikey","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin"};
 const json=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});
 if(request.headers.get("origin")!==SITE)return json(403,{ok:false});
 if(request.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(request.method!=="POST"||request.headers.get("apikey")!==PUBLIC_KEY)return json(403,{ok:false});
 if(request.headers.get("content-type")?.split(";")[0].trim()!=="application/json")return json(415,{ok:false});
 let parsed;try{parsed=parse(await readSmall(request));}catch{return json(400,{ok:false});}
 if(!parsed)return json(400,{ok:false});
 if(parsed.action==="trap")return json(202,{ok:true});
 const url=env("SUPABASE_URL"),key=env("SUPABASE_SERVICE_ROLE_KEY")||env("SUPABASE_SECRET_KEY");
 if(!url||!key)return json(503,{ok:false});
 const salary=parsed.action==="salary";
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
