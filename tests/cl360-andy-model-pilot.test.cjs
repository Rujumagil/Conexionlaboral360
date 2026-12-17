const test=require("node:test"),assert=require("node:assert/strict");
const {cases,createPilot,endpoint,modelId}=require("./cl360-andy-model-pilot.cjs");
const secret="f".repeat(64),mode="synthetic-loopback";
const input=(id="today",topic="empty")=>({secret,id,topic});
const mock=(value,status={})=>new Response(JSON.stringify({model:modelId,choices:[{finish_reason:"stop",message:{role:"assistant",content:value,...status}}]}),{status:200});
test("default is off and no unknown text, tenant, history or bad topic reaches provider",async()=>{
 let calls=0;const request=async()=>{calls++;return mock("A");};
 assert.equal(createPilot({request}),null);
 const run=createPilot({mode,fixtureSecret:secret,request});
 for(const attempt of [{...input(),history:[]},{...input(),tenant:"real"},{...input(),message:"expediente"},{...input(),secret:"x"},input("tomorrow","empty"),input("unregistered","empty")])assert.equal(await run(attempt),null);
 assert.equal(calls,0);
});
test("all answers reduce to audited local queries, bounded model requests, no tools or raw history",async()=>{
 for(const row of cases){const run=createPilot({mode,fixtureSecret:secret,request:async(url,args)=>{
  assert.equal(url,endpoint);assert.equal(args.redirect,"error");
  const payload=JSON.parse(args.body);
  assert.equal(payload.model,modelId);assert.ok(payload.max_tokens<=8);assert.equal(payload.messages.length,2);
  assert.equal(Object.hasOwn(payload,"tools"),false);assert.match(payload.messages[1].content,new RegExp(row.text.replace(/[.*+?^$${}()|[\]\\]/g,"\\$&")));
  assert.equal(args.body.includes(secret),false);return mock(row.expected);
 }});
 const actual=await run(input(row.id,row.topic));assert.equal(actual.modelStatus,"verified");assert.equal(actual.query,row.query);
 }
});
test("wrong, oversized, tool-bearing or unavailable output uses only authorized fallback",async()=>{
 for(const [request,status] of [[async()=>mock("B"),"rejected"],[async()=>mock("A",{tool_calls:[]}),"rejected"],[async()=>new Response("x".repeat(8200)),"rejected"],[async()=>{throw Error("offline");},"unavailable"]]){
  const r=await createPilot({mode,fixtureSecret:secret,request})(input());
  assert.equal(r.query,cases[0].query);assert.equal(r.modelStatus,status);
 }
});
