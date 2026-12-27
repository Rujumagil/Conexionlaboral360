// Qualtia/Eterni intake only. No client-provided assignment or publication targets.
const SITE="https://conexionlaboral360.app";
const VERSION="qual-intake-v3";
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
 if (!url||!key)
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
 !["si","revisar","own_confirmed",...["route_q01-01","route_q01-02","route_q01-03","route_q01-04","route_q01-05","route_q01-06","route_q01-07","route_q01-08","route_q01-09","route_q01-10","route_q01-11","route_q01-12","route_q01-13","route_q01-14","route_q01-15","route_q01-16","route_q01-17","route_q01-18","route_q01-19","route_q01-20","route_q01-21","route_q01-22","route_q02-01","route_q02-02","route_q02-03","route_q02-04","route_q02-05","route_q02-06","route_q02-07","route_q02-08","route_q02-09","route_q02-10","route_q02-11","route_q02-12","route_q02-13","route_q02-14","route_q02-15","route_q02-16","route_q02-17","route_q02-18","route_q02-19","route_q02-20","route_q02-21","route_q02-22","route_q03-01","route_q03-02","route_q03-03","route_q03-04","route_q03-05","route_q03-06","route_q03-07","route_q03-08","route_q04-01","route_q04-02","route_q04-03","route_q04-04","route_q04-05","route_q04-06","route_q04-07","route_q04-08","route_q04-09","route_q04-10","route_q04-11","route_q04-12","route_q04-13","route_q04-14","route_q04-15","route_q04-16","route_q04-17","route_q04-18","route_q04-19","route_q04-20","route_q05-01","route_q05-02","route_q05-03","route_q05-04","route_q05-05","route_q05-06","route_q05-07","route_q05-08","route_q05-09","route_q05-10","route_q05-11","route_q05-12","route_q05-13","route_q05-14","route_q05-15","route_q05-16","route_q05-17","route_q05-18","route_q05-19","route_q05-20","route_q05-21","route_q05-22","route_q06-01","route_q06-02","route_q06-03","route_q06-04","route_q06-05","route_q06-06","route_q06-07","route_q06-08","route_q06-09","route_q06-10","route_q06-11","route_q06-12","route_q06-13","route_q06-14","route_q06-15","route_q06-16","route_q06-17","route_q06-18","route_q06-19","route_q06-20","route_q06-21","route_q06-22","route_q07-01","pending_q07-02","pending_q07-03","route_q07-04","route_q07-05","route_q07-06","route_q07-07","route_q07-08","route_q07-09","route_q07-10","route_q07-11","route_q07-12","route_q07-13","route_q07-14","route_q07-15","route_q08-01","route_q08-02","route_q08-03","route_q08-04","route_q08-05","route_q08-06","route_q08-07","route_q08-08","pending_q09-01","pending_q09-02","pending_q09-03","pending_q09-04","pending_q09-05","pending_q09-06","pending_q09-07","pending_q09-08","pending_q09-09","pending_q09-10","pending_q09-11","pending_q09-12","pending_q09-13","pending_q09-14","pending_q09-15","pending_q09-16","pending_q09-17","pending_q09-18","pending_q09-19","pending_q09-20","pending_q10-01","pending_q10-02","pending_q10-03","pending_q10-04","pending_q10-05","pending_q10-06","pending_q10-07","pending_q10-08"]].includes(screening.traslado)||!["si","no","comentar"].includes(screening.experiencia)||
 !["disponible","confirmar"].includes(screening.disponibilidad))return response(400,false,"invalid");
 if(!REQUEST_ID.test(typeof body.requestId==="string"?body.requestId:"")||
    name.length<3||name.length>120||!/^[0-9]{10}$/.test(phone)||
    body.consent!==true||body.version!==VERSION)return response(400,false,"invalid");
 try{
  const result=await fetch(url+"/rest/v1/rpc/cl360_qualtia_intake_receive",{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},signal:AbortSignal.timeout(8500),
   body:JSON.stringify({p_request:body.requestId,p_name:name,p_phone:phone,p_consent:true,p_version:VERSION,p_screening:{traslado:screening.traslado,experiencia:screening.experiencia,disponibilidad:screening.disponibilidad}})});
  const returned=await result.json().catch(()=>null);
  if(result.ok&&returned===true)return response(202,true);
  if(returned?.code==="54000")return response(429,false,"try_later");
  return response(503,false,"unavailable");
 }catch{return response(503,false,"unavailable");}
});
