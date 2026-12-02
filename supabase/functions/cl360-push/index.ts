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

const ws="c7ab2a78-08e0-4a29-8a3b-fadaf244002f";
const origins=["https://rujumagil.github.io","https://conexionlaboral360.app","https://conexionlaboral360.proyectocompas-info.workers.dev"];
Deno.serve(async req=>{
 const origin=req.headers.get("origin")||"";
 const headers={"access-control-allow-origin":origins.includes(origin)?origin:origins[0],"access-control-allow-headers":"authorization,apikey,content-type,x-client-info","access-control-allow-methods":"POST,OPTIONS","content-type":"application/json","cache-control":"no-store","vary":"Origin"};
 const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers});
 if(!origins.includes(origin))return reply(403,{ok:false});
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST")return reply(405,{ok:false});
 try{
 const url=Deno.env.get("SUPABASE_URL")!,key=Deno.env.get("SUPABASE_ANON_KEY")!,secret=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
 const auth=req.headers.get("authorization")||"";if(!auth.startsWith("Bearer "))return reply(401,{ok:false});
 const u=await fetch(url+"/auth/v1/user",{headers:{apikey:key,authorization:auth}});if(!u.ok)return reply(401,{ok:false});
 const user=await u.json();if(user.is_anonymous||!/^[a-f0-9-]{36}$/i.test(user.id||""))return reply(403,{ok:false});
 const priv={apikey:secret,authorization:"Bearer "+secret,"content-type":"application/json"};
 const [m,w]=await Promise.all([fetch(url+"/rest/v1/workspace_members?select=role,status&workspace_id=eq."+ws+"&user_id=eq."+user.id,{headers:priv}),fetch(url+"/rest/v1/workspaces?select=status&id=eq."+ws+"&status=eq.active",{headers:priv})]);
 if(!m.ok||!w.ok||!(await w.json()).length)return reply(403,{ok:false});
 const member=(await m.json())[0];let permitted=member?.status==="active"&&["owner","admin","manager"].includes(member.role);
 if(!permitted&&member?.role==="viewer"&&member?.status==="inactive"){
  const p=await fetch(url+"/rest/v1/cl360_recruiter_profiles?select=team_id&workspace_id=eq."+ws+"&user_id=eq."+user.id+"&status=eq.active",{headers:priv});
  if(!p.ok)return reply(403,{ok:false});const profile=(await p.json())[0];
  if(profile&&/^[a-f0-9-]{36}$/i.test(profile.team_id||"")){
   const t=await fetch(url+"/rest/v1/cl360_recruitment_teams?select=id&workspace_id=eq."+ws+"&id=eq."+profile.team_id+"&status=eq.active",{headers:priv});
   permitted=t.ok&&Boolean((await t.json()).length);
  }
 }
 if(!permitted)return reply(403,{ok:false});
 const raw=await req.text();if(raw.length>6000)return reply(413,{ok:false});const data=JSON.parse(raw);
 const rawPub=Deno.env.get("CL360_VAPID_PUBLIC_KEY"),rawPk=Deno.env.get("CL360_VAPID_PRIVATE_KEY");
 if(!rawPub||!rawPk)return reply(503,{ok:false,error:"vapid_missing"});
 let pub:string,pk:string;
 try{({pub,pk}=validatedVapid(rawPub,rawPk));}
 catch(e){const code=e instanceof Error&&e.message==="vapid_pair_mismatch"?"vapid_pair_mismatch":"vapid_format";console.warn("CL360 push configuration:",code);return reply(503,{ok:false,error:code});}
 if(data.action==="config"){console.info("CL360 push configuration: valid");return reply(200,{ok:true,publicKey:pub});}
 const endpoint=data.subscription?.endpoint??data.endpoint;
 if(typeof endpoint!=="string"||endpoint.length>2048)return reply(400,{ok:false});
 const parsed=new URL(endpoint);
 const host=parsed.hostname;
 if(parsed.protocol!=="https:"||parsed.username||parsed.password||parsed.port||parsed.hash||!(["fcm.googleapis.com","updates.push.services.mozilla.com","web.push.apple.com","wns2-par02p.notify.windows.com"].includes(host)||host.endsWith(".notify.windows.com")))return reply(400,{ok:false,error:"unsupported_push_endpoint"});
 const table=url+"/rest/v1/cl360_push_subscriptions";
 const owned=table+"?workspace_id=eq."+ws+"&user_id=eq."+user.id+"&endpoint=eq."+encodeURIComponent(endpoint);
 if(data.action==="disable"){const r=await fetch(owned,{method:"DELETE",headers:priv});return reply(r.ok?200:503,{ok:r.ok});}
 if(data.action==="register"){
 const k=data.subscription?.keys;
 if(!/^[A-Za-z0-9_-]{87}$/.test(k?.p256dh||"")||!/^[A-Za-z0-9_-]{22}$/.test(k?.auth||""))return reply(400,{ok:false,error:"invalid_keys"});
 const existing=await fetch(owned+"&select=id",{headers:priv});if(!existing.ok)return reply(503,{ok:false});
 const rows=await existing.json();
 const body={p256dh:k.p256dh,auth_key:k.auth,enabled:true,updated_at:new Date().toISOString()};
 const r=await fetch(rows.length?owned:table,{method:rows.length?"PATCH":"POST",headers:priv,body:JSON.stringify(rows.length?body:{...body,workspace_id:ws,user_id:user.id,endpoint})});
 return reply(r.ok?200:409,{ok:r.ok,error:r.ok?undefined:"registration_failed"});
 }
 if(data.action==="test"){
 const r=await fetch(owned+"&enabled=eq.true&select=id,endpoint,p256dh,auth_key,updated_at",{headers:priv});if(!r.ok)return reply(503,{ok:false});const row=(await r.json())[0];if(!row)return reply(404,{ok:false,error:"device_not_registered"});
 const last=Date.parse(row.updated_at);if(Date.now()-last<10000)return reply(429,{ok:false,error:"retry_after_10_seconds"});
 const claim=await fetch(owned+"&updated_at=eq."+encodeURIComponent(row.updated_at),{method:"PATCH",headers:{...priv,Prefer:"return=representation"},body:JSON.stringify({updated_at:new Date().toISOString()})});if(!claim.ok||!(await claim.json()).length)return reply(429,{ok:false});
 try{await webpush.sendNotification({endpoint:row.endpoint,keys:{p256dh:row.p256dh,auth:row.auth_key}},JSON.stringify({type:"test"}),{vapidDetails:{subject:"https://rujumagil.github.io/Conexionlaboral360/",publicKey:pub,privateKey:pk},TTL:120,timeout:10000});return reply(200,{ok:true,accepted:true});}catch(e:any){if([404,410].includes(e?.statusCode))await fetch(owned,{method:"DELETE",headers:priv});return reply(502,{ok:false,error:"push_provider_"+(Number(e?.statusCode)||0)});}
 }
 return reply(400,{ok:false});
 }catch{return reply(503,{ok:false,error:"push_unavailable"});}
});
