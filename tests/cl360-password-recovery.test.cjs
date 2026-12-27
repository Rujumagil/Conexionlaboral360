const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
const source=fs.readFileSync(path.join(__dirname,"../recuperar-contrasena/app.js"),"utf8");
const origin="https://conexionlaboral360.app",redirect=origin+"/recuperar-contrasena/";
async function setup(search="",hash="",valid=true){
 const nodes=new Map(),calls=[],local=new Map();const element=id=>{if(!nodes.has(id))nodes.set(id,{hidden:true,value:"",elements:[],handlers:{},addEventListener(k,f){this.handlers[k]=f;}});return nodes.get(id);};
 const auth={resetPasswordForEmail:async(email,opts)=>{calls.push(["request",email,opts.redirectTo]);return {error:null};},exchangeCodeForSession:async(code)=>{calls.push(["exchange",code]);return valid?{data:{session:{user:{id:"a"}}}}:{error:true};},getUser:async()=>({data:{user:{id:"a",is_anonymous:false}}}),updateUser:async()=>{calls.push(["update"]);return {};},signOut:async opts=>{calls.push(["signout",opts.scope]);return {};}};
 const context={document:{getElementById:element},location:{origin,search,hash},history:{replaceState:(_s,_t,url)=>calls.push(["strip",url])},localStorage:{getItem:k=>local.get(k)??null,setItem:(k,v)=>local.set(k,v),removeItem:k=>local.delete(k)},URLSearchParams,window:{supabase:{createClient:(_url,_key,opts)=>{calls.push(["client",opts.auth.flowType,opts.auth.storageKey]);opts.auth.storage.setItem(opts.auth.storageKey,"session");assert.equal(local.size,0);return {auth};}}}};
 vm.runInNewContext(source,context);await new Promise(resolve=>setImmediate(resolve));return {nodes,calls,element,submit:id=>element(id).handlers.submit({preventDefault(){}})};
}
test("request uses dedicated redirect and cannot update password without recovery",async()=>{const s=await setup();s.element("email").value="test@example.test";await s.submit("request-form");await s.submit("password-form");assert.deepEqual(s.calls.find(c=>c[0]==="request"),["request","test@example.test",redirect]);assert.ok(!s.calls.some(c=>c[0]==="update"));});
test("valid PKCE callback permits a matching new password and revokes sessions",async()=>{const s=await setup("?code=example");assert.equal(s.element("password-form").hidden,false);s.element("password").value="test-example-123";s.element("confirm").value="different-example";await s.submit("password-form");assert.ok(!s.calls.some(c=>c[0]==="update"));s.element("confirm").value="test-example-123";await s.submit("password-form");assert.ok(s.calls.some(c=>c[0]==="update"));assert.ok(s.calls.some(c=>c[0]==="signout"&&c[1]==="global"));assert.equal(s.element("password").value,"");});
test("failed or old token callbacks cannot update passwords",async()=>{for(const s of [await setup("?code=bad","",false),await setup("","#access_token=example&refresh_token=example")]){assert.equal(s.element("password-form").hidden,true);await s.submit("password-form");assert.ok(!s.calls.some(c=>c[0]==="update"));assert.ok(s.calls.some(c=>c[0]==="strip"));}});

// Google OAuth and password recovery must remain isolated.
{
const src=fs.readFileSync(require('node:path').join(__dirname,'../assets/cl360-google-auth.js'),'utf8');
const base='https://conexionlaboral360.app',service='https://example.supabase.co',goodCode='sample-code-12345';
function build({path='/crm/',suffix='?piloto-google=1',host=base,on=true,shared=new Map(),oauth,exchange,noStorage=false}={}){
 const current=new URL(host+path+suffix),calls=[],elements=[],msgs=[];
 const g={URL,location:{href:current.href,origin:current.origin,pathname:current.pathname,assign:u=>calls.push(['navigate',u]),replace:u=>calls.push(['return',u])},
  history:{replaceState:(_s,_u,to)=>calls.push(['cleanup',to])},sessionStorage:{getItem:k=>shared.get(k),removeItem:k=>shared.delete(k),setItem:(k,v)=>{if(noStorage)throw Error();shared.set(k,v);}},
  document:{createElement:()=>({style:{},addEventListener(t,f){this[t]=f;}})},
  fetch:async(u,o)=>{calls.push(['settings',u.href,o.cache]);return {ok:true,json:async()=>({external:{google:on}})};}};
 const client={auth:{signInWithOAuth:async p=>{calls.push(['start',p]);return oauth??{data:{url:service+'/auth/v1/authorize?provider=google&redirect_to='+encodeURIComponent(base+'/crm/')}};},
  exchangeCodeForSession:async c=>{calls.push(['exchange',c]);return exchange??{data:{session:{user:{id:'fixture'}}}};}}};
 vm.runInNewContext(src,g);const api=g.cl360GoogleAuth.mount({client,serviceUrl:service,publicKey:'test-public',form:{append:b=>elements.push(b)},message:t=>msgs.push(t)});
 return {api,calls,msgs,button:elements[0],shared,settle:()=>new Promise(r=>setImmediate(r))};
}
test('only enabled provider is displayed; no redirect on tests, alternate host or unauthorised route',async()=>{
 for(const x of [{host:'https://preview.example'},{path:'/crm/vacantes/'},{path:'/recuperar-contrasena/'}])assert.equal(build(x).api,null);
 const disabled=build({path:'/saas/recruiter/',suffix:'',on:false});await disabled.api.check();disabled.button.click();await disabled.settle();assert.equal(disabled.button.hidden,true);assert.equal(disabled.calls.length,1);
 const s=build({on:false});await s.api.check();s.button.click();await s.settle();assert.equal(s.button.hidden,true);assert.equal(s.calls.length,1);
});
test('CRM and recruiter show Google on the normal route when the provider is enabled',async()=>{
 const live=build({suffix:''});await live.api.check();assert.equal(live.button.hidden,false);
 const fallback=build({suffix:'',on:false});await fallback.api.check();assert.equal(fallback.button.hidden,true);
 const saas=build({path:'/saas/recruiter/',suffix:''});await saas.api.check();assert.equal(saas.button.hidden,false);assert.equal(saas.calls.length,1);
});
test('Google uses the configured project, exact return path, PKCE code exchange once and account picker',async()=>{
 for(const path of ['/crm/','/saas/recruiter/']){
  const a=build({path});await a.api.check();assert.equal(a.button.hidden,false);a.button.click();await a.settle();
  const opts=a.calls.find(x=>x[0]==='start')[1];assert.equal(opts.provider,'google');assert.equal(opts.options.redirectTo,base+'/crm/');assert.equal(opts.options.queryParams.prompt,'select_account');assert.equal(opts.options.skipBrowserRedirect,true);
  assert.equal(a.calls.filter(x=>x[0]==='navigate').length,1);
  const b=build({path:'/crm/',shared:a.shared,suffix:'?code='+goodCode+'&vista=revision'});
  assert.equal(await b.api.finish(),path==='/crm/'?true:'recruiter');assert.equal(await b.api.finish(),false);
  assert.deepEqual(b.calls[0],['cleanup','/crm/?vista=revision']);assert.equal(b.calls.filter(x=>x[0]==='exchange').length,1);
  assert.deepEqual(b.calls.filter(x=>x[0]==='return'),path==='/crm/'?[]:[['return',base+'/saas/recruiter/#vacantes']]);
 }
});
test('reject unexpected return, duplicate code, replay, explicit error, legacy token and missing browser session',async()=>{
 for(const suffix of ['?code='+goodCode+'+','?code='+goodCode+'&code='+goodCode,'?code='+goodCode+'&error_description=private','#access_token=not-accepted']){
  const a=build();await a.api.check();a.button.click();await a.settle();const b=build({shared:a.shared,suffix});assert.equal(await b.api.finish(),false);assert.equal(b.calls.filter(x=>x[0]==='exchange').length,0);assert.ok(!b.msgs.join('').includes('private'));
 }
 const x=build({suffix:'?code='+goodCode});assert.equal(await x.api.finish(),false);assert.equal(x.calls.filter(c=>c[0]==='exchange').length,0);
});
test('do not navigate to another OAuth project, login path, or redirect; leave password available if storage fails',async()=>{
 for(const url of ['https://elsewhere.example/auth/v1/authorize?provider=google','https://example.supabase.co/auth/v1/authorize?provider=github&redirect_to='+base+'/crm/','https://example.supabase.co/auth/v1/authorize?provider=google&redirect_to=https://elsewhere.example']){
  const a=build({oauth:{data:{url}}});await a.api.check();a.button.click();await a.settle();assert.equal(a.calls.filter(c=>c[0]==='navigate').length,0);assert.equal(a.shared.size,0);assert.equal(a.button.disabled,false);
 }
 const b=build({noStorage:true});await b.api.check();b.button.click();await b.settle();assert.equal(b.calls.length,1);assert.match(b.msgs.at(-1),/contraseña/);
});
test('web clients are configured for PKCE and still call their existing access controls',()=>{
 const crm=fs.readFileSync('crm/app.js','utf8'),saas=fs.readFileSync('saas/recruiter/recruiter.js','utf8');
 for(const s of [crm,saas]){assert.match(s,/flowType:['"]pkce['"]/);assert.match(s,/detectSessionInUrl:false/);assert.match(s,/signInWithPassword/);}
 assert.match(crm,/oauthReturn==='trial'\|\|oauthReturn==='recruiter'\|\|oauthReturn==='commercial'\)return;await checkAuth\(\)/);
 assert.match(crm,/cl360_recruiter_profiles/);assert.match(saas,/cl360_saas_my_workspaces/);assert.doesNotMatch(src,/signUp|linkIdentity/);
});

}
