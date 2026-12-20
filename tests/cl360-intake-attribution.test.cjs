const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {stripTypeScriptTypes}=require('node:module');
const {webcrypto}=require('node:crypto');
const read=p=>fs.readFileSync(p,'utf8');
const vacancies=read('vacantes/index.html');
const helper=read('assets/cl360-vacancy-attribution.js');
const assistant=read('asistente/index.html');
const src=stripTypeScriptTypes(read('supabase/functions/cl360-apply/index.ts'),{mode:'strip'});
function tag(source,target){
 const window={};let href=target;
 const anchor={getAttribute:()=>href,setAttribute:(_,v)=>{href=v}};
 vm.runInNewContext(helper,{location:{href:source},URL,URLSearchParams,document:{querySelectorAll:()=>[]},window});
 window.cl360CarryVacancyAttribution(anchor);
 return new URL(href,source);
}
test('landing links carry safe UTM data into existing assistant attribution',()=>{
 for(const origin of ['https://conexionlaboral360.app','https://rujumagil.github.io/Conexionlaboral360']){
   const url=tag(origin+'/vacantes/?utm_source=google&utm_medium=cpc&utm_campaign=almacen&utm_content=anuncio-2','../asistente/?vacante=auxiliar-almacen');
   assert.equal(url.href,origin+'/asistente/?vacante=auxiliar-almacen&utm_source=google&utm_medium=cpc&utm_campaign=almacen&utm_content=anuncio-2');
 }
 assert.match(vacancies,/cl360-vacancy-attribution\.js/);
 assert.match(vacancies,/cl360CarryVacancyAttribution\?\.\(card\.querySelector\("a\.apply"\)\)/);
 assert.match(assistant,/attribution:campaignAttribution/);
});
test('does not pass unknown or personalized parameters to links or override vacancy',()=>{
 const base='https://conexionlaboral360.app/vacantes/';
 const result=tag(base+'?utm_source=meta&utm_source=google&utm_term=dos%20palabras&utm_campaign=demo-02&gclid=abc&phone=5550101234&campana=guardias-de-seguridad&vacante=otra','../asistente/?vacante=almacen');
 assert.deepEqual([...result.searchParams],[['vacante','almacen'],['utm_campaign','demo-02']]);
 assert.equal(tag(base+'?utm_source=meta','https://otro.example/asistente/').href,'https://otro.example/asistente/');
 assert.equal(tag(base,'../asistente/?vacante=almacen').search,'?vacante=almacen');
});
function harness(){
 let handle, attribution={}, returnRow='11111111-2222-4333-8444-555555555555', creates=0,patch=0,upstreamFail=false;
 const body={name:'Persona Demo',phone:'2025550101',job:'almacen-demo',experience:'Experiencia ficticia',consent:true,screening:{experience_level:'si',availability:'si'}};
 const ctx={Deno:{serve:f=>handle=f,env:{get:k=>k==='SUPABASE_URL'?'https://fixture.example':'demo-service-not-a-real-credential'}},URL,URLSearchParams,Response,AbortSignal,TextEncoder,crypto:webcrypto,console,
   fetch:async (raw,opts)=>{
     const u=new URL(raw),input=JSON.parse(opts.body);
     if(u.pathname.endsWith('/rpc/cl360_submit_screened_application')){assert.equal(input.p_consent,true);assert.equal(input.p_job_slug,body.job);assert.equal(Object.hasOwn(input,'workspace_id'),false);creates++;return upstreamFail?Response.json({message:'job_not_available'},{status:400}):Response.json(returnRow);}
     assert.equal(u.pathname,'/rest/v1/cl360_candidates');assert.equal(opts.method,'PATCH');assert.match(u.searchParams.get('workspace_id'),/^eq\.[0-9a-f-]{36}$/);assert.equal(u.searchParams.get('id'),'eq.'+returnRow);assert.equal(u.searchParams.get('campaign_attribution'),'eq.{}');
     assert.equal(opts.headers.prefer,'return=representation');patch++;
     if(Object.keys(attribution).length)return Response.json([]);
     attribution=input.campaign_attribution;return Response.json([{id:returnRow}]);
   }};
 vm.runInNewContext(src,ctx);
 return {post:async opts=>{const r=await handle(new Request('https://fixture.example/functions/v1/cl360-apply',{method:'POST',headers:{'content-type':'application/json',origin:'https://conexionlaboral360.app'},body:JSON.stringify({...body,...opts})}));return [r.status,await r.json()];}, state:()=>({attribution,creates,patch}),badId:()=>returnRow='bad',fail:()=>upstreamFail=true};
}
test('keeps first stored tags when the same application receipt is returned on retry',async()=>{
 const h=harness();
 const first=await h.post({attribution:{utm_source:'meta',utm_campaign:'almacen',phone:'2025550101',utm_medium:'dato inválido'}});
 assert.equal(first[0],201);assert.equal(first[1].attributionSaved,true);
 const second=await h.post({attribution:{utm_source:'google',utm_campaign:'otra'}});
 assert.equal(second[0],201);assert.equal(second[1].attributionSaved,false);
 assert.deepEqual(h.state(),{attribution:{utm_source:'meta',utm_campaign:'almacen'},creates:2,patch:2});
});
test('no campaign storage on missing consent, unavailable vacancy, missing receipt or no tags',async()=>{
 const h=harness();assert.equal((await h.post({consent:false,attribution:{utm_source:'meta'}}))[0],400);assert.equal(h.state().creates,0);
 assert.equal((await h.post({}))[0],201);assert.equal(h.state().patch,0);
 h.badId();assert.equal((await h.post({attribution:{utm_source:'meta'}}))[1].attributionSaved,false);assert.equal(h.state().patch,0);
 h.fail();assert.equal((await h.post({attribution:{utm_source:'meta'}}))[0],400);assert.equal(h.state().patch,0);
});
