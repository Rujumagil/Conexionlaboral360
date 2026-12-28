import {cl360PublicGuard,readBoundedJson} from "../supabase/functions/_shared/cl360-public-abuse.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import test from "node:test";
import vm from "node:vm";

const read=(p)=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const policyCode=stripTypeScriptTypes(read("supabase/functions/_shared/gemini-data-policy.ts")).replace(/^export /gm,"");
const {geminiAllowsRealData}=vm.runInNewContext(policyCode+"\n({geminiAllowsRealData})");
const origin="https://conexionlaboral360.app", actor="11111111-1111-4111-8111-111111111111", conversation="22222222-2222-4222-8222-222222222222";
function fixture(fn,policy,role="admin"){
 let handler;const calls=[];
 const env={SUPABASE_URL:"https://db.invalid",SUPABASE_ANON_KEY:"fixture",SUPABASE_SERVICE_ROLE_KEY:"fixture-secret",GEMINI_API_KEY:"fixture-gemini",CL360_EXECUTIVE_ENABLED:"true",COMPAS_GEMINI_DATA_POLICY:policy};
 const code=stripTypeScriptTypes(read("supabase/functions/"+fn+"/index.ts")).replace(/^import .*?;\r?\n/gm,"");
 vm.runInNewContext(code,{
  Deno:{env:{get:k=>env[k]},serve:h=>handler=h},geminiAllowsRealData,cl360PublicGuard,readBoundedJson,Request,Response,URLSearchParams,AbortSignal,
  fetch:async url=>{if(String(url).endsWith("/rpc/cl360_public_abuse_take"))return new Response("true");calls.push(String(url));assert.ok(String(url).startsWith(env.SUPABASE_URL),"no external provider or external data");
   const u=String(url);if(u.includes("/auth/v1/user"))return Response.json({id:actor,is_anonymous:false});
   if(u.includes("/workspace_members?"))return Response.json([{role,status:"active"}]);
   if(u.includes("/ai_agent_profiles?"))return Response.json([{enabled:true,operating_mode:"supervised",provider:"gemini",monthly_ai_conversation_limit:100,monthly_budget_mxn:100,model:"gemini-test"}]);
   if(u.includes("/workspaces?"))return Response.json([{status:"active"}]);
   if(u.includes("/conversations?"))return Response.json([{id:conversation,status:"open",assigned_user_id:actor}]);
   throw Error("unexpected data/usage lookup "+u);
  },console,
 });
 return {handler,calls};
}
const get=()=>new Request("https://qa.invalid",{headers:{origin}});
const post=(body)=>new Request("https://qa.invalid",{method:"POST",headers:{origin,authorization:"Bearer fixture-token","content-type":"application/json"},body:JSON.stringify(body)});
test("policy accepts only exact verified server value",()=>{
 for(const x of [undefined,"free","unknown","true","paid_verified ","PAID_VERIFIED"])assert.equal(geminiAllowsRealData(x),false);
 assert.equal(geminiAllowsRealData("paid_verified"),true);
});
test("legacy chat health reports intentional free-tier pause; guided interview remains available",async()=>{
 const f=fixture("cl360-fly-chat","free"),r=await f.handler(get()),b=await r.json();
 assert.equal(r.status,200);assert.equal(b.ready,false);assert.equal(b.dataPolicy,"restricted");assert.equal(f.calls.length,1);
 const ui=read("asistente/index.html");assert.match(ui,/if\(!flyReady\)\{\s*await reply\(answerQuestion\(question\)\)/);
});
test("public chat refuses even synthetic-looking free-form input before quota or model",async()=>{
 const f=fixture("cl360-fly-chat",undefined),r=await f.handler(post({consent:true,message:"fixture only",dataPolicy:"paid_verified"}));
 assert.equal(r.status,503);assert.equal((await r.json()).error,"gemini_data_policy");assert.equal(f.calls.length,1);
});
test("executive protected after workspace role; no snapshot, quota or provider",async()=>{
 const f=fixture("cl360-andy-executive","free"),r=await f.handler(post({consent:true,message:"fixture confidential"}));
 assert.equal(r.status,503);assert.equal((await r.json()).error,"gemini_data_policy");assert.equal(f.calls.length,2);
 const bad=fixture("cl360-andy-executive","free","viewer");assert.equal((await bad.handler(post({}))).status,403);
});
test("Messenger draft enforces role and conversation before denying generation; no quota or send",async()=>{
 const f=fixture("cl360-messenger-draft","free"),r=await f.handler(post({conversationId:conversation,topic:"schedule",jobSlug:""}));
 assert.equal(r.status,503);assert.equal((await r.json()).code,"DATA_POLICY");assert.equal(f.calls.length,4);
 const bad=fixture("cl360-messenger-draft","free","viewer");assert.equal((await bad.handler(post({}))).status,403);
 assert.match(read("mensajes/app.js"),/DATA_POLICY[\s\S]{0,150}respuesta manual/);
});
test("live model smoke is manual only and skips if server policy is not verified",()=>{
 const s=read(".github/workflows/cl360-gemini-smoke.yml");
 assert.doesNotMatch(s,/\n  push:/);assert.match(s,/workflow_dispatch:/);
 assert.match(s,/status.get\("dataPolicy"\) != "paid_verified"[\s\S]{0,220}SystemExit\(0\)/);
});
