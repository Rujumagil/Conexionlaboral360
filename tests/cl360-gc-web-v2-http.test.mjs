import test from 'node:test';
import assert from 'node:assert/strict';
import {createGcWebV2} from '../supabase/functions/cl360-gc-web-v2/handler.mjs';
const ORIGIN='https://conexionlaboral360.app',TOKEN='a'.repeat(64),VERSION='gc-candidatos-2026-12-23-v1';
const valid={action:'submit',token:TOKEN,name:'Candidata ficticia',phone:'5500000011',consent:true,noticeVersion:VERSION,screening:{experience_level:'no',availability:'consultar'}};
const req=(body,origin=ORIGIN)=>new Request(ORIGIN+'/v2',{method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
const env=k=>({CL360_GC_WEB_V2_EDGE_ENABLED:'true',SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'fixture-only-key'})[k];
test('v2 is closed, strict request, one private exact RPC, no PII on response or fallback',async()=>{
 const calls=[];
 const handler=createGcWebV2({env,fetcher:async(url,opts)=>{calls.push({url,body:JSON.parse(opts.body)});return Response.json({status:'received'});}});
 let res=await createGcWebV2({env:()=>undefined,fetcher:()=>{throw Error('not expected')}})(req(valid));assert.equal(res.status,503);assert.deepEqual(await res.json(),{status:'closed'});
 for(const input of [{...valid,workspace:'other'},{...valid,consent:false},{...valid,noticeVersion:'old'},{...valid,historyConsent:true},{...valid,screening:{...valid.screening,phone:'not allowed'}},{action:'begin',slug:'qualtia'},{action:'submit',token:'fake'}])assert.equal((await handler(req(input))).status,400);
 assert.equal((await handler(req(valid,'https://other.example'))).status,403);assert.equal(calls.length,0);
 res=await handler(req(valid));assert.equal(res.status,201);assert.deepEqual(await res.json(),{status:'received'});assert.equal(calls.length,1);assert.match(calls[0].url,/cl360_gc_web_v2_submit$/);assert.equal(calls[0].body.p_token,TOKEN);assert.equal(Object.hasOwn(calls[0].body,'p_workspace'),false);
 let attempts=0;const uncertain=createGcWebV2({env,fetcher:async()=>{attempts++;throw Error('synthetic')}});
 res=await uncertain(req(valid));assert.equal(res.status,503);assert.deepEqual(await res.json(),{status:'not_confirmed'});assert.equal(attempts,1);
});
test('begin returns exact opaque token and approved notice only; status never leaks arbitrary upstream fields',async()=>{
 const h=createGcWebV2({env,fetcher:async(url)=>Response.json(url.endsWith('_begin')?{token:TOKEN,noticeVersion:VERSION,noticeUrl:ORIGIN+'/aviso-gc-candidatos/',expiresAt:'2026-12-23T19:00:00Z'}:{status:'received',candidateId:'private'})});
 let res=await h(req({action:'begin',slug:'coto-la-cima'}));assert.equal(res.status,200);assert.equal((await res.json()).token,TOKEN);
 res=await h(req({action:'status',token:TOKEN}));assert.equal(res.status,503);assert.deepEqual(await res.json(),{status:'closed'});
});