const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.join(__dirname,'..'), src=fs.readFileSync(path.join(root,'assets/cl360-google-auth.js'),'utf8'),origin='https://conexionlaboral360.app',service='https://qwxydjotwhniahaovrff.supabase.co',key='cl360.google.pending:/crm/';
function fixture(route,storage=new Map(),options={}){
let listener,exchange=0,assigned=null,replaced=null,clean=null,started=null;const button={style:{},addEventListener:(k,fn)=>{listener=fn;}};
const location=new URL(origin+route);location.assign=v=>assigned=v;location.replace=v=>replaced=v;
const ctx={URL,Date,location,history:{replaceState:(_,__,v)=>clean=v},sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},document:{createElement:()=>button},fetch:async()=>({ok:true,json:async()=>({external:{google:true}})}),globalThis:null};ctx.globalThis=ctx;vm.runInNewContext(src,ctx);
const client={auth:{signInWithOAuth:async v=>{started=v;return {data:{url:options.outgoing||service+'/auth/v1/authorize?provider=google&redirect_to='+encodeURIComponent(origin+'/crm/')}}},exchangeCodeForSession:async()=>{exchange++;return options.fail?{error:true}:{data:{session:{user:{id:'fake'}}}}}}};
const result=ctx.cl360GoogleAuth.mount({client,serviceUrl:service,publicKey:'test',form:{append:()=>{}},message:()=>{}});
return {result,storage,click:async()=>{await result.check();await listener();await new Promise(r=>setImmediate(r));},get:()=>({exchange,assigned,replaced,clean,started})};
}
for(const [entry,intent,target] of [['/saas/platform/commercial/','commercial','/saas/platform/commercial/'],['/saas/alta/','trial','/saas/alta/'],['/saas/recruiter/','recruiter','/saas/recruiter/#vacantes']]){
test('pinned Google callback returns '+intent+' without modifying privileges',async()=>{
const f=fixture(entry);await f.click();assert.equal(f.storage.get(key+':trial'),intent);assert.equal(f.get().started.options.redirectTo,origin+'/crm/');assert.equal(f.get().assigned.startsWith(service+'/auth/v1/authorize?'),true);
const cb=fixture('/crm/?code=abcdefgh123',f.storage);assert.equal(await cb.result.finish(),intent);assert.equal(cb.get().exchange,1);assert.equal(cb.get().replaced,origin+target);assert.equal(cb.get().clean,'/crm/');assert.equal(f.storage.size,0);
});
}
test('commercial failure is returned safely and stale pending cannot exchange',async()=>{
let f=fixture('/saas/platform/commercial/');await f.click();let cb=fixture('/crm/?error=access_denied',f.storage);assert.equal(await cb.result.finish(),'commercial');assert.equal(cb.get().replaced,origin+'/saas/platform/commercial/?inicio=fallido');assert.equal(cb.get().exchange,0);
const stale=new Map([[key,String(Date.now()-600001)],[key+':trial','commercial']]);cb=fixture('/crm/?code=abcdefgh123',stale);assert.equal(await cb.result.finish(),false);assert.equal(cb.get().exchange,0);assert.equal(cb.get().replaced,null);
});
test('foreign redirect is rejected, and unrecognized intent cannot redirect',async()=>{
const f=fixture('/saas/platform/commercial/',new Map(),{outgoing:'https://bad.invalid/auth/v1/authorize?provider=google'});await f.click();assert.equal(f.get().assigned,null);assert.equal(f.storage.size,0);
const cb=fixture('/crm/?code=abcdefgh123',new Map([[key,String(Date.now())],[key+':trial','https://bad.invalid']]));assert.equal(await cb.result.finish(),true);assert.equal(cb.get().replaced,null);
});
test('CRM skips recruiter routing only after completed fixed callback; owner remains PKCE and RPC gated',()=>{
const crm=fs.readFileSync(path.join(root,'crm/app.js'),'utf8'), commercial=fs.readFileSync(path.join(root,'saas/platform/commercial.js'),'utf8'),html=fs.readFileSync(path.join(root,'saas/platform/commercial/index.html'),'utf8');
assert.match(crm,/oauthReturn==='trial'\|\|oauthReturn==='recruiter'\|\|oauthReturn==='commercial'\)return;await checkAuth\(\)/);assert.match(commercial,/flowType:'pkce'/);assert.match(commercial,/cl360_saas_commercial_owner_state/);assert.match(commercial,/cl360_saas_commercial_overview/);assert.match(html,/cl360-google-auth\.js\?v=commercial1/);assert.doesNotMatch(html,/crm\/\?elegir=1/);
});