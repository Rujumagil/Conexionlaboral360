import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const base='https://conexionlaboral360.app',service='https://example.supabase.co';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const source=read('assets/cl360-google-auth.js');
function mount(path, shared=new Map(), {exchangeError=false}={}){
 let click, authCalls=[], redeemed=[], assigned=[];
 const here=new URL(path,base), button={hidden:true,style:{},addEventListener:(e,fn)=>{click=fn;}};
 const location={origin:base,pathname:here.pathname,href:here.href,assign:url=>assigned.push(url),replace:url=>assigned.push(url)};
 const ctx={URL,location,sessionStorage:{getItem:k=>shared.get(k),setItem:(k,v)=>shared.set(k,v),removeItem:k=>shared.delete(k)},
 history:{replaceState:()=>{}},document:{createElement:()=>button},fetch:async()=>({ok:true,json:async()=>({external:{google:true}})})};
 runInNewContext(source,ctx);
 const helper=ctx.cl360GoogleAuth.mount({client:{auth:{
 signInWithOAuth:async a=>{authCalls.push(a);return {data:{url:service+'/auth/v1/authorize?provider=google&redirect_to='+encodeURIComponent(a.options.redirectTo)}};},
 exchangeCodeForSession:async code=>{redeemed.push(code);return exchangeError?{error:{}}:{data:{session:{user:{id:'test'}}}};}
 }},serviceUrl:service,publicKey:'public',form:{append:()=>{}},message:()=>{}});
 return {helper,authCalls,redeemed,assigned,click:()=>click()};
}
test('trial redirects via the existing exact callback and returns only to the intake',async()=>{
 const memory=new Map();
 const start=mount('/saas/alta/',memory);await start.helper.check();await start.click();
 assert.equal(start.authCalls[0].options.redirectTo,base+'/crm/');
 const finish=mount('/crm/?code=fixture-code',memory);
 assert.equal(await finish.helper.finish(),'trial');
 assert.deepEqual(finish.assigned,[base+'/saas/alta/']);
 assert.deepEqual(finish.redeemed,['fixture-code']);
 assert.match(read('crm/app.js'),/oauthReturn==='trial'\|\|oauthReturn==='recruiter'\|\|oauthReturn==='commercial'\)return;await checkAuth\(\)/);
 const replay=mount('/crm/?code=fixture-code',memory);
 assert.equal(await replay.helper.finish(),false);
 assert.deepEqual(replay.redeemed,[]);
});
test('ordinary Google sign-in remains in CRM even after trial in the same tab',async()=>{
 const memory=new Map();
 const trial=mount('/saas/alta/',memory);await trial.helper.check();await trial.click();
 const crm=mount('/crm/',memory);await crm.helper.check();await crm.click();
 const cb=mount('/crm/?code=fixture-2',memory);
 assert.equal(await cb.helper.finish(),true);
 assert.deepEqual(cb.assigned,[]);
});
test('duplicate parameters and failed exchanges never open CRM through a trial callback',async()=>{
 for(const [params,options] of [['?code=fixture-3&code=fixture-4',{}],['?code=fixture-5',{exchangeError:true}]]){
  const memory=new Map();const start=mount('/saas/alta/',memory);await start.helper.check();await start.click();
  const cb=mount('/crm/'+params,memory,options);assert.equal(await cb.helper.finish(),'trial');
  assert.deepEqual(cb.assigned,[base+'/saas/alta/?inicio=fallido']);
 }
});
test('intake stores only its private request and never activates a role or uses billing',()=>{
 const js=read('saas/alta/alta.js'),html=read('saas/alta/index.html'),sql=read('docs/cl360-saas-trial-intake.sql');
 assert.match(js,/cl360_saas_trial_intake/);
 assert.match(js,/auth\.getUser\(/);
 assert.match(html,/Enviar solicitud de prueba/);
 assert.match(sql,/enable row level security/);
 assert.match(sql,/user_id=\(select auth.uid\(\)\)/);
 assert.deepEqual([...js.matchAll(/\.rpc\('([^']+)'/g)].map(m=>m[1]),['cl360_saas_my_trial','cl360_saas_my_workspaces','cl360_saas_start_my_trial']);
 assert.doesNotMatch(js,/checkout|stripe|workspace_members|activate_trial|prepare_trial/);
});

test('the recruiter can start Google from the normal route and returns to private Vacantes',async()=>{
 const memory=new Map();
 const start=mount('/saas/recruiter/#vacantes',memory);await start.helper.check();await start.click();
 assert.equal(start.authCalls[0].options.redirectTo,base+'/crm/');
 const cb=mount('/crm/?code=fixture-reclutador',memory);
 assert.equal(await cb.helper.finish(),'recruiter');
 assert.deepEqual(cb.assigned,[base+'/saas/recruiter/#vacantes']);
 assert.deepEqual(cb.redeemed,['fixture-reclutador']);
 assert.match(read('crm/app.js'),/rpc\("cl360_saas_my_workspaces"\)/);
});
test('failed recruiter return goes back to recruiter login without granting CRM access',async()=>{
 const memory=new Map();const start=mount('/saas/recruiter/',memory);await start.helper.check();await start.click();
 const cb=mount('/crm/?error=access_denied',memory);
 assert.equal(await cb.helper.finish(),'recruiter');
 assert.deepEqual(cb.assigned,[base+'/saas/recruiter/?inicio=fallido']);
 assert.deepEqual(cb.redeemed,[]);
});

test('an active user is routed before the intake lookup or form',()=>{
 const script=read('saas/alta/alta.js');
 assert.ok(script.indexOf("client.rpc('cl360_saas_my_trial')")<script.indexOf('client.from(table).select'));
 assert.match(script,/if\(terminalState\(state\.data\)\)return/);
 assert.match(script,/location\.replace\('\/saas\/recruiter\/#vacantes'\)/);
 assert.match(read('saas/alta/index.html'),/Acceso a Conexión Laboral 360/);
});

test('public access asks to choose an account without discarding an existing session',()=>{
 const home=read('index.html'),script=read('crm/app.js'),html=read('crm/index.html');
 assert.match(home,/href="crm\/\?elegir=1"/);
 assert.match(html,/id="use-current-account"[^>]+hidden/);
 const chooser=script.slice(script.indexOf('async function maybeShowAccountSelector'),script.indexOf('(async()=>{if(await maybeShowAccountSelector()'));
 assert.match(chooser,/url\.search!=="\?elegir=1"/);
 assert.match(chooser,/db\.auth\.getUser\(\)/);
 assert.match(chooser,/location\.replace/);
 assert.doesNotMatch(chooser,/signOut|updateUser|workspace_members/);
});

