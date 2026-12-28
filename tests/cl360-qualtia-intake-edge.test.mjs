import {cl360PublicGuard,readBoundedJson} from "../supabase/functions/_shared/cl360-public-abuse.ts";
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {webcrypto} from 'node:crypto';
const source=stripTypeScriptTypes(readFileSync(new URL('../supabase/functions/cl360-qual-intake/index.ts',import.meta.url),'utf8'),{mode:'strip'}).replace(/^import .*?;\r?\n/gm,'');
const site='https://conexionlaboral360.app';
function fixture({enabled=true,code=202}={}){
 let handler;
 const calls=[];
 const env={SUPABASE_URL:'https://fixture.example',SUPABASE_SERVICE_ROLE_KEY:enabled?'fixture-server-key':undefined};
 runInNewContext(source,{Deno:{env:{get:k=>env[k]},serve:fn=>{handler=fn}},Request,Response,TextEncoder,TextDecoder,AbortSignal,crypto:webcrypto,cl360PublicGuard,readBoundedJson,fetch:async(url,opt)=>{
  if(String(url).endsWith("/rpc/cl360_public_abuse_take"))return new Response("true");
  calls.push({url,opt});
  return new Response(JSON.stringify(code===202?true:{code:'54000'}),{status:code});
 }});
 const form=(extras={},origin=site)=>new Request('https://fixture.example',{method:'POST',headers:{origin,'content-type':'application/json','cf-connecting-ip':'198.51.100.9'},body:JSON.stringify({requestId:'11beb35a-fa55-4ea9-8bca-09dd8484e883',name:'Persona ficticia',phone:'+52 5500000000',consent:true,version:'qual-intake-v3',screening:{traslado:'revisar',experiencia:'no',disponibilidad:'confirmar'},...extras})});
 return {handler,calls,form};
}
test('no writes until edge is enabled and no tenant override',async()=>{
 const closed=fixture({enabled:false});
 assert.equal((await closed.handler(closed.form())).status,503);
 assert.equal(closed.calls.length,0);
 const opened=fixture();
 assert.equal((await opened.handler(opened.form({},'https://wrong.example'))).status,403);
 for(const input of [{workspace:'g-and-c'},{consent:false},{name:'a'.repeat(3000)},{version:'old'},{phone:'111'},{screening:{traslado:'otra',experiencia:'no',disponibilidad:'confirmar'}}]){
  assert.equal((await opened.handler(opened.form(input))).status,400);
 }
 assert.equal(opened.calls.length,0);
 assert.equal((await opened.handler(opened.form({website:'trap'}))).status,202);
 assert.equal(opened.calls.length,0);
 const response=await opened.handler(opened.form());
 assert.equal(response.status,202);
 assert.deepEqual(await response.json(),{ok:true});
 assert.equal(opened.calls[0].url,'https://fixture.example/rest/v1/rpc/cl360_qualtia_intake_receive');
 const body=JSON.parse(opened.calls[0].opt.body);
 assert.equal(body.p_phone,'5500000000');assert.equal(body.p_consent,true);assert.deepEqual(body.p_screening,{traslado:'revisar',experiencia:'no',disponibilidad:'confirmar'});
 assert.doesNotMatch(opened.calls[0].opt.body,/198\.51\.100\.9|workspace|vacancy_id|p_limit_key/);
 assert.equal((await opened.handler(opened.form({name:'    Persona ficticia',phone:'5500000000'}))).status,202);
 assert.equal(JSON.parse(opened.calls[1].opt.body).p_name,body.p_name);
 const limit=fixture({code:400});
 assert.equal((await limit.handler(limit.form())).status,429);
});

test('only exact route and self transport codes reach the private receiver',async()=>{
 const opened=fixture();
 for(const traslado of ['route_q01-16','pending_q09-01','own_confirmed']) {
  assert.equal((await opened.handler(opened.form({screening:{traslado,experiencia:'no',disponibilidad:'confirmar'}}))).status,202);
 }
 for(const traslado of ['route_q09-01','pending_q01-16','route_q99-99','home address']) {
  assert.equal((await opened.handler(opened.form({screening:{traslado,experiencia:'no',disponibilidad:'confirmar'}}))).status,400);
 }
 assert.equal(opened.calls.length,3);
});
