import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {runInNewContext} from 'node:vm';
import {webcrypto} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {cl360PublicGuard,readBoundedJson} from '../supabase/functions/_shared/cl360-public-abuse.ts';
import {handler as eterni} from '../supabase/functions/cl360-eterni-web-intake/index.ts';
const base='https://fixture.invalid',site='https://conexionlaboral360.app',secret='fixture-only-secret',id='11beb35a-fa55-4ea9-8bca-09dd8484e883';
const publicKey='sb_publishable_17NekbDHp_ssL_Pf-CnqPg_v0acxqn3';
const req=(b,origin=site,extra={})=>new Request(base,{method:'POST',headers:{origin,'content-type':'application/json',apikey:publicKey,'cf-connecting-ip':'198.51.100.7',...extra},body:JSON.stringify(b)});
const get=()=>new Request(base,{headers:{origin:site}});
const qual=(other={})=>({requestId:id,name:'Persona de prueba',phone:'5500000000',consent:true,version:'qual-intake-v3',screening:{traslado:'revisar',experiencia:'no',disponibilidad:'confirmar'},...other});
const lvp=()=>qual({version:'liverpool-intake-v1'});
const gc=(other={})=>({name:'Persona de prueba',phone:'5500000000',job:'coto-montero',experience:'Sin experiencia',consent:true,screening:{experience_level:'no',availability:'si',preferred_zone:'QA'},...other});
const legacy=(other={})=>({action:'submit',ref:'ET-024',requestId:id,name:'Persona de prueba',phone:'5500000000',consent:true,version:'eterni-freelance-web-v1',screening:{traslado:'revisar',experiencia:'no',disponibilidad:'confirmar',documentacion:'revisar',cv:'preparar',licencia:'no_aplica',estudios:'no_aplica'},...other});
const digest='eef63848ef6b85ec4c2f9d875c783fb2b922bd423d02b95d9817785eed1d20a3';
const guided=(other={})=>({action:'guided_step',token:'a'.repeat(64),op:'answer',revision:3,question:'traslado',value:'si',...other});
const fixture=(slug,outcome=true)=>{
 const calls=[];let handler;
 const env=k=>({SUPABASE_URL:base,SUPABASE_SERVICE_ROLE_KEY:secret,CL360_FREELANCE_INTERVIEW_V2:'true',COMPAS_GEMINI_DATA_POLICY:'restricted'})[k];
 const fetcher=async(url,opt)=>{
  assert(String(url).startsWith(base),'No real network');
  const body=opt?.body?JSON.parse(opt.body):null;
  calls.push({url:String(url),body});
  if(String(url).endsWith('/rpc/cl360_public_abuse_take')){
   assert.deepEqual(Object.keys(body).sort(),['p_route','p_source_hash','p_subject_hash']);
   assert(!JSON.stringify(body).includes('198.51.100.7'));
   assert(!JSON.stringify(body).includes('5500000000'));
   assert.equal(Object.values(body).some(x=>typeof x==='string'&&x.includes(secret)),false);
   if(outcome==='error')throw Error('DB unavailable');
   return Response.json(outcome);
  }
  if(String(url).includes('/rpc/cl360_freelance_interview_'))return Response.json({status:body.p_action==='withdraw'?'withdrawn':'questions',revision:4,ref:'ET-024',expiresAt:new Date(Date.now()+60000).toISOString(),noticeVersion:'eterni-freelance-interview-v2',noticeDigest:digest,question:'traslado',token:'b'.repeat(64)});
  if(String(url).includes('/rpc/cl360_eterni_web_salary'))return Response.json('Sueldo ficticio');
  if(String(url).includes('/rpc/cl360_submit_screened_application'))return Response.json(id);
  if(String(url).includes('/rpc/cl360_candidate_send_inapp'))return Response.json(true);
  if(String(url).includes('/cl360_conversations?'))return Response.json([{id,status:'open',candidate_id:id,live_chat_enabled:true}]);
  if(String(url).includes('/cl360_candidates?'))return Response.json([{id,consent_at:new Date().toISOString(),last_submitted_at:new Date().toISOString()}]);
  if(String(url).includes('/cl360_chat_messages?'))return Response.json([]);
  if(String(url).includes('/ai_agent_profiles?'))return Response.json([{enabled:false}]);
  return Response.json(true);
 };
 if(slug==='cl360-eterni-web-intake')handler=r=>eterni(r,env,fetcher);
 else {
  const source=stripTypeScriptTypes(readFileSync(new URL('../supabase/functions/'+slug+'/index.ts',import.meta.url),'utf8')).replace(/^import .*?;\r?\n/gm,'');
  runInNewContext(source,{Deno:{env:{get:env},serve:fn=>{handler=fn}},Request,Response,TextEncoder,TextDecoder,AbortSignal,crypto:webcrypto,
   cl360PublicGuard:(r,route,url,key,_fetch,subject)=>cl360PublicGuard(r,route,url,key,fetcher,subject),
   readBoundedJson,fetch:fetcher,console,geminiAllowsRealData:()=>false,
   createClient:()=>({rpc:async()=>({data:true}),from:()=>({insert:async()=>({})})})});
 }
 return {handler,calls};
};
test('Bounded streams count bytes rather than characters; reject invalid UTF8 and oversize chunks',async()=>{
 assert.deepEqual(await readBoundedJson(req({ok:true}),20),{ok:true});
 const chunks=[new Uint8Array(1024),new Uint8Array(1025)];
 const large=new Request(base,{method:'POST',body:new ReadableStream({start(c){chunks.forEach(x=>c.enqueue(x));c.close()}}),duplex:'half'});
 await assert.rejects(readBoundedJson(large,2048),/size/);
 await assert.rejects(readBoundedJson(req({a:'é'.repeat(1024)}),2048),/size/);
 assert.deepEqual(await readBoundedJson(req({a:'é'.repeat(1100)}),6600,2200),{a:'é'.repeat(1100)});
 await assert.rejects(readBoundedJson(req({a:'a'.repeat(2200)}),6600,2200),/size/);
 await assert.rejects(readBoundedJson(new Request(base,{method:'POST',body:new Uint8Array([0xc0,0x80])}),64));
 await assert.rejects(readBoundedJson(req({ok:true},site,{'content-length':'99999'}),64),/size/);
});
test('Rate guard never stores raw hint, subject, or body and unknown source retains global-only',async()=>{
 const calls=[]; const fetcher=async(url,opt)=>{calls.push(JSON.parse(opt.body));return Response.json(true)};
 assert.equal(await cl360PublicGuard(req({anything:'sensitive fixture'}),'gc_apply',base,secret,fetcher,'5500000000'),200);
 assert.match(calls[0].p_source_hash,/^[\da-f]{64}$/);assert.match(calls[0].p_subject_hash,/^[\da-f]{64}$/);
 assert.equal(await cl360PublicGuard(req({},site,{'cf-connecting-ip':'not an ip'}),'gc_apply',base,secret,fetcher),200);
 assert.equal(calls[1].p_source_hash,null);assert.equal(calls[1].p_subject_hash,null);
 assert.doesNotMatch(JSON.stringify(calls),/sensitive fixture|198\.51\.100\.7|5500000000|fixture-only-secret/);
 assert.equal(await cl360PublicGuard(req({}),'gc_apply',base,secret,async()=>Response.json({unexpected:true})),503);
});
const examples=[
 ['cl360-apply','gc_apply',()=>req(gc()),201],
 ['cl360-qual-intake','qual_apply',()=>req(qual()),202],
 ['cl360-lvp-intake','lvp_apply',()=>req(lvp()),202],
 ['cl360-eterni-web-intake','eterni_apply',()=>req(legacy()),202],
 ['cl360-eterni-web-intake','eterni_salary',()=>req({action:'salary',ref:'ET-024'}),200],
 ['cl360-eterni-web-intake','eterni_begin',()=>req({action:'guided_begin',ref:'ET-024',invite:'b'.repeat(64),noticeDigest:digest}),200],
 ['cl360-eterni-web-intake','eterni_step',()=>req(guided()),200],
 ['cl360-candidate-chat','candidate_poll',()=>req({action:'poll',sessionId:id}),200],
 ['cl360-candidate-chat','candidate_send',()=>req({action:'send',sessionId:id,message:'Hola'}),200],
 ['cl360-fly-chat','fly_health',get,200],
 ['cl360-fly-chat','fly_turn',()=>req({sessionId:id,message:'Hola',consent:true}),503],
 ['cl360-funnel-event','funnel_event',()=>req({event:'landing_view',campaign:'unattributed',consent:true,visitId:id},'https://rujumagil.github.io'),200]
];
for(const [slug,route,make,success] of examples)test(route+' guard executes before business calls and blocks on failure',async()=>{
 const allowed=fixture(slug); assert.equal((await allowed.handler(make())).status,success);
 assert.equal(allowed.calls[0].body.p_route,route);
 for(const [outcome,status] of [[false,429],['error',503]]){
  const blocked=fixture(slug,outcome); assert.equal((await blocked.handler(make())).status,status);
  assert.equal(blocked.calls.length,1);assert.equal(blocked.calls[0].body.p_route,route);
 }
});
test('Origin, strict shape, missing consent, honeypot and limits preserve zero candidate writes',async()=>{
 for(const [slug,good,trap] of [['cl360-apply',gc(),gc({website:'robot'})],['cl360-qual-intake',qual(),qual({website:'robot'})],['cl360-lvp-intake',lvp(),{...lvp(),website:'robot'}],['cl360-eterni-web-intake',legacy(),legacy({website:'robot'})]]){
  const f=fixture(slug);
  assert.equal((await f.handler(req(good,'https://other.invalid'))).status,403);
  assert.equal((await f.handler(req({...good,workspace:'other'}))).status,400);
  assert.equal((await f.handler(req({...good,consent:false}))).status,400);
  assert.equal((await f.handler(req({...good,website:{bad:true}}))).status,400);
  assert.ok([201,202].includes((await f.handler(req(trap))).status));
  assert.equal(f.calls.length,0);
 }
 const f=fixture('cl360-eterni-web-intake',false);
 const r=await f.handler(req({action:'guided_step',op:'withdraw',token:'a'.repeat(64)}));
 assert.equal(r.status,200);assert.equal(f.calls.length,1);assert.match(f.calls[0].url,/freelance_interview_step$/);
});
test('Actual private SQL: ACL, OFF, observe, enforce, unknown sources, spoof cap, isolation, expiry and rollback',async()=>{
 const db=new PGlite();
 try{
  await db.exec('create role anon;create role authenticated;create role service_role;create schema cl360_saas_private');
  await db.exec(readFileSync(new URL('../docs/cl360-public-abuse.candidate.sql',import.meta.url),'utf8'));
  const call=async(route,source=null,subject=null)=>{await db.exec('set role service_role');try{return (await db.query('select public.cl360_public_abuse_take($1,$2,$3) x',[route,source,subject])).rows[0].x;}finally{await db.exec('reset role')}};
  const row=async(q)=> (await db.query(q)).rows[0];
  assert.equal((await row("select count(*)::int n from cl360_saas_private.public_abuse_routes where mode<>'off'")).n,0);
  for(const role of ['anon','authenticated']){
   await db.exec('set role '+role);
   await assert.rejects(db.query("select public.cl360_public_abuse_take('gc_apply',null,null)"),e=>e.code==='42501');
   await db.exec('reset role');
  }
  assert.equal((await row("select count(*)::int n from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='cl360_saas_private' and c.relname in ('public_abuse_routes','public_abuse_buckets') and relrowsecurity")).n,2);
  assert.equal(await call('gc_apply'),true);
  assert.equal((await row('select count(*)::int n from cl360_saas_private.public_abuse_buckets')).n,0);
  assert.equal(await call('unexpected'),false);
  assert.equal(await call('gc_apply','raw-ip'),false);
  await db.exec("update cl360_saas_private.public_abuse_routes set mode='observe',global_limit=3,global_hour_limit=6,source_limit=2,subject_limit=1 where route='gc_apply'");
  for(let i=0;i<10;i++)assert.equal(await call('gc_apply','a'.repeat(64),i.toString(16).padStart(64,'b')),true);
  assert.equal((await row("select hits from cl360_saas_private.public_abuse_buckets where route='gc_apply' and kind='global'")).hits,4);
  assert.ok((await row("select count(*)::int n from cl360_saas_private.public_abuse_buckets where route='gc_apply'")).n<8);
  await db.exec("update cl360_saas_private.public_abuse_routes set mode='enforce' where route='gc_apply'");
  assert.equal(await call('gc_apply',null,null),false);assert.equal(await call('qual_apply',null,null),true);
  await db.exec("update cl360_saas_private.public_abuse_routes set mode='enforce',global_limit=7,global_hour_limit=7,source_limit=2,subject_limit=1 where route='qual_apply'");
  assert.equal(await call('qual_apply','c'.repeat(64),'d'.repeat(64)),true);
  assert.equal(await call('qual_apply','e'.repeat(64),'d'.repeat(64)),false);
  assert.equal(await call('qual_apply','c'.repeat(64),'e'.repeat(64)),true);
  assert.equal(await call('qual_apply','c'.repeat(64),'f'.repeat(64)),false);
  // Hour cap survives a fresh minute and source rotation. Seed a past minute only in this isolated fixture.
  await db.exec("update cl360_saas_private.public_abuse_routes set mode='enforce',global_limit=2,global_hour_limit=2,source_limit=2,subject_limit=1 where route='eterni_apply'; insert into cl360_saas_private.public_abuse_buckets(route,kind,key_hash,window_start,hits) values('eterni_apply','global_hour','global',date_trunc('hour',clock_timestamp()),2)");
  assert.equal(await call('eterni_apply','9'.repeat(64),'8'.repeat(64)),false);
  assert.equal((await row("select hits from cl360_saas_private.public_abuse_buckets where route='eterni_apply' and kind='global_hour'")).hits,3);
  assert.equal((await row("select count(*)::int n from cl360_saas_private.public_abuse_buckets where route='eterni_apply' and kind in ('source','subject')")).n,0);
  await db.exec("insert into cl360_saas_private.public_abuse_buckets(route,kind,key_hash,window_start,hits) values('gc_apply','global','global',now()-interval '49 hours',1); update cl360_saas_private.public_abuse_routes set mode='observe' where route='lvp_apply'");
  assert.equal(await call('lvp_apply'),true);
  assert.equal((await row("select count(*)::int n from cl360_saas_private.public_abuse_buckets where window_start<now()-interval '48 hours'")).n,0);
  await db.exec(readFileSync(new URL('../docs/cl360-public-abuse.rollback.sql',import.meta.url),'utf8'));
  assert.equal(await call('gc_apply'),true);
  assert.equal((await row("select count(*)::int n from cl360_saas_private.public_abuse_routes where mode<>'off'")).n,0);
 }finally{await db.close()}
});
