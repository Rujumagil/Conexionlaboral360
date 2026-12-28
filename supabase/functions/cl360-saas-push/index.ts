import webpush from "npm:web-push@3.6.7";
import { createECDH } from "node:crypto";
import { Buffer } from "node:buffer";
function normalizeVapid(value:string,label:string){
 let s=value.trim().replace(new RegExp("^"+label+"\\s*:\\s*","i"),"").trim();
 if((s.startsWith('"')&&s.endsWith('"'))||(s.startsWith("'")&&s.endsWith("'")))s=s.slice(1,-1);
 s=s.replace(/\s/g,"");
 if(!/^[A-Za-z0-9+/_-]+={0,2}$/.test(s))throw Error("vapid_format");
 return s.replace(/=+$/,"").replace(/\+/g,"-").replace(/\//g,"_");
}
function validatedVapid(rawPub:string,rawPk:string){
 const pub=normalizeVapid(rawPub,"public key"),pk=normalizeVapid(rawPk,"private key");
 const p=Buffer.from(pub,"base64url"),k=Buffer.from(pk,"base64url");
 if(p.length!==65||p[0]!==4||k.length!==32||p.toString("base64url")!==pub||k.toString("base64url")!==pk)throw Error("vapid_format");
 const e=createECDH("prime256v1");e.setPrivateKey(k);
 if(!e.getPublicKey().equals(p))throw Error("vapid_pair_mismatch");
 return {pub,pk};
}


const origins=new Set(["https://conexionlaboral360.app"]);
const categories=new Set(["message","candidate","intake","overdue","interview","outcome","test"]);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function validEndpoint(value:string){
 try{const u=new URL(value);return u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&!u.hash&&(["fcm.googleapis.com","updates.push.services.mozilla.com","web.push.apple.com"].includes(u.hostname)||/^[a-z0-9-]+\.notify\.windows\.com$/.test(u.hostname));}catch{return false;}
}
Deno.serve(async req=>{
 const origin=req.headers.get("origin")||"",cors=origins.has(origin);
 const headers={"Content-Type":"application/json","Cache-Control":"no-store",...(cors?{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"POST,OPTIONS","Access-Control-Allow-Headers":"authorization,apikey,content-type","Vary":"Origin"}:{})};
 const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers});
 if(req.method==="OPTIONS")return cors?new Response(null,{status:204,headers}):reply(403,{ok:false});
 if(req.method!=="POST")return reply(405,{ok:false});
 const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 const rawPub=Deno.env.get("CL360_VAPID_PUBLIC_KEY"),rawPk=Deno.env.get("CL360_VAPID_PRIVATE_KEY");
 if(!url||!anon||!service||!rawPub||!rawPk)return reply(503,{ok:false,error:"configuration_missing"});
 let pub:string,pk:string;
 try{({pub,pk}=validatedVapid(rawPub,rawPk));}catch{return reply(503,{ok:false,error:"vapid_invalid"});}
 const call=async(name:string,data:unknown,key:string,bearer:string)=>fetch(url+"/rest/v1/rpc/"+name,{method:"POST",headers:{apikey:key,Authorization:bearer,"Content-Type":"application/json"},body:JSON.stringify(data),signal:AbortSignal.timeout(15000)});
 try{
  // Browser path only returns the public VAPID key after actual JWT + workspace authorization.
  if(cors){
   const auth=req.headers.get("authorization")||"";if(!auth.startsWith("Bearer "))return reply(401,{ok:false});
   const raw=await req.text();if(raw.length>512)return reply(413,{ok:false});
   const data=JSON.parse(raw);if(data.action!=="config"||!uuid.test(data.workspace||""))return reply(400,{ok:false});
   const checked=await call("cl360_saas_push_manage",{p_workspace:data.workspace,p_action:"config"},anon,auth);
   if(!checked.ok||!(await checked.json())?.ok)return reply(403,{ok:false});
   return reply(200,{ok:true,publicKey:pub});
  }
  // Scheduled path: no trust in request body, exact server-side Vault token.
  const token=req.headers.get("X-CL360-Dispatch")||"";
  if(origin||!(/^[a-f0-9]{64}$/.test(token)))return reply(403,{ok:false});
  const privileged="Bearer "+service;
  const claimed=await call("cl360_saas_push_claim",{p_token:token},service,privileged);
  if(!claimed.ok)return reply(claimed.status===403?403:503,{ok:false});
  const jobs=await claimed.json();if(!Array.isArray(jobs)||jobs.length>12)return reply(503,{ok:false});
  let accepted=0,failed=0,uncertain=0;
  await Promise.all(jobs.map(async job=>{
   let state="failed",gone=false;
   try{
    if(!uuid.test(job.device_id||"")||!uuid.test(job.batch_id||"")||!validEndpoint(job.endpoint)||!(/^[A-Za-z0-9_-]{87}$/.test(job.p256dh||""))||!(/^[A-Za-z0-9_-]{22}$/.test(job.auth_key||"")))throw Error("invalid_job");
    const check=await call("cl360_saas_push_current",{p_device:job.device_id,p_batch:job.batch_id},service,privileged);
    if(!check.ok||await check.json()!==true)throw Error("disabled");
    const counts=Object.fromEntries(Object.entries(job.counts||{}).filter(([k,v])=>categories.has(k)&&Number.isSafeInteger(v)&&Number(v)>0&&Number(v)<=1000));
    if(!Object.keys(counts).length)throw Error("empty");
    state="uncertain";
    // No candidate name, title, phone, message content, tenant ID or identity in payload.
    await webpush.sendNotification({endpoint:job.endpoint,keys:{p256dh:job.p256dh,auth:job.auth_key}},JSON.stringify({type:"cl360-recruiter",counts}),{vapidDetails:{subject:"https://conexionlaboral360.app/",publicKey:pub,privateKey:pk},TTL:900,timeout:10000});
    state="accepted";
   }catch(e:any){if([404,410].includes(e?.statusCode)){state="failed";gone=true;}else if(Number.isInteger(e?.statusCode))state="failed";}
   try{const saved=await call("cl360_saas_push_finish",{p_device:job.device_id,p_batch:job.batch_id,p_state:state,p_gone:gone},service,privileged);
    if(!saved.ok||await saved.json()!==true||state==="uncertain")uncertain++;else if(state==="accepted")accepted++;else failed++;
   }catch{uncertain++;}
  }));
  return reply(200,{ok:true,accepted,failed,uncertain});
 }catch{return reply(503,{ok:false});}
});
