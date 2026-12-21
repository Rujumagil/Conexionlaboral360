// Qualtia/Eterni intake only. No client-provided assignment or publication targets.
const SITE="https://conexionlaboral360.app";
const VERSION="qual-intake-v2";
const encode=new TextEncoder();
const hex=(buffer:ArrayBuffer)=>Array.from(new Uint8Array(buffer),b=>b.toString(16).padStart(2,"0")).join("");
const REQUEST_ID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
async function readSmall(request:Request){
 const reader=request.body?.getReader(); if(!reader)throw Error("body");
 const decoder=new TextDecoder("utf-8",{fatal:true}); let value="",size=0;
 while(true){
  const chunk=await reader.read(); if(chunk.done)break;
  size+=chunk.value.byteLength;if(size>2048){await reader.cancel();throw Error("size");}
  value+=decoder.decode(chunk.value,{stream:true});
 }
 return JSON.parse(value+decoder.decode());
}

Deno.serve(async(request:Request)=>{
 const origin=request.headers.get("origin")||"";
 const cors={"Access-Control-Allow-Origin":SITE,"Access-Control-Allow-Headers":"content-type, apikey",
   "Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin"};
 const response=(status:number,ok:boolean,error?:string)=>new Response(JSON.stringify({ok,...(error?{error}:{})}),
  {status,headers:{...cors,"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
 if(origin!==SITE)return response(403,false,"unavailable");
 if(request.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(request.method!=="POST")return response(405,false,"unavailable");
 if(request.headers.get("content-type")?.split(";")[0].trim()!=="application/json")return response(415,false,"invalid");
 const url=Deno.env.get("SUPABASE_URL");
 const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||Deno.env.get("SUPABASE_SECRET_KEY");
 const secret=Deno.env.get("CL360_QUAL_INTAKE_HASH_SECRET");
 if (!url||!key||!secret||secret.length<32||Deno.env.get("CL360_QUAL_INTAKE_ACCEPTING")!=="true")
  return response(503,false,"unavailable");
 let body;
 try { body=await readSmall(request); }catch{return response(400,false,"invalid");}
 if(!body||typeof body!=="object"||Array.isArray(body)||
  Object.keys(body).some(k=>!["requestId","name","phone","consent","version","website","screening"].includes(k)))return response(400,false,"invalid");
 if(typeof body.website==="string"&&body.website.trim())return response(202,true);
 const name=typeof body.name==="string"?body.name.trim().replace(/\s+/g," "):"";
 const givenPhone=typeof body.phone==="string"?body.phone.trim().replace(/[\s().-]/g,""):"";
 const phone=givenPhone.startsWith("+52")?givenPhone.slice(3):givenPhone;
 const screening=body.screening;
 if(!screening||typeof screening!=="object"||Array.isArray(screening)||Object.keys(screening).length!==3||
 !["si","revisar"].includes(screening.traslado)||!["si","no","comentar"].includes(screening.experiencia)||
 !["disponible","confirmar"].includes(screening.disponibilidad))return response(400,false,"invalid");
 if(!REQUEST_ID.test(typeof body.requestId==="string"?body.requestId:"")||
    name.length<3||name.length>120||!/^[0-9]{10}$/.test(phone)||
    body.consent!==true||body.version!==VERSION)return response(400,false,"invalid");
 try{
  const cryptoKey=await crypto.subtle.importKey("raw",encode.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const tag=async(value:string)=>hex(await crypto.subtle.sign("HMAC",cryptoKey,encode.encode(value)));
  // The trusted edge strips or sets cf-connecting-ip. Unknown clients share one strict bucket.
  const remote=request.headers.get("cf-connecting-ip")?.trim()||"unknown";
  const [dedupe,limit]=await Promise.all([tag("qualtia:dedupe:"+name.normalize("NFKC").toLocaleLowerCase("es-MX")+"|"+phone),
    tag("qualtia:limit:"+remote.slice(0,100))]);
  const result=await fetch(url+"/rest/v1/rpc/cl360_qualtia_intake_receive",{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},signal:AbortSignal.timeout(8500),
   body:JSON.stringify({p_request:body.requestId,p_name:name,p_phone:phone,p_consent:true,p_version:VERSION,p_dedupe:dedupe,p_limit_key:limit,p_screening:{traslado:screening.traslado,experiencia:screening.experiencia,disponibilidad:screening.disponibilidad}})});
  const returned=await result.json().catch(()=>null);
  if(result.ok&&returned===true)return response(202,true);
  if(returned?.code==="54000")return response(429,false,"try_later");
  return response(503,false,"unavailable");
 }catch{return response(503,false,"unavailable");}
});
