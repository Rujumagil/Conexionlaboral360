import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html=readFileSync(new URL('../saas/alta/index.html',import.meta.url),'utf8');
const app=readFileSync(new URL('../saas/alta/alta.js',import.meta.url),'utf8');
const admin=readFileSync(new URL('../saas/platform/commercial.js',import.meta.url),'utf8');
function harness({existing=false,pending=false,error=false}={}){
 const nodes=new Map(),fields=new Map(),panels=[],marks=[];
 function el(id,opts={}){const listeners={};return Object.assign({id,hidden:false,checked:false,value:'',type:'text',required:false,minLength:0,textContent:'',disabled:false,dataset:{},files:[],classList:{toggle(){}},addEventListener(k,f){listeners[k]=f},async fire(k){return listeners[k]?.({preventDefault(){},target:this})},setCustomValidity(v){this.invalid=v},reportValidity(){return !this.invalid&&(!this.required||(this.type==='checkbox'?this.checked:!!this.value))},setAttribute(){},removeAttribute(){},focus(){},querySelector(){return el('legend')}},opts);}
 for(const id of html.matchAll(/id="([^"]+)"/g))nodes.set(id[1],el(id[1]));
 const map={1:[['company',true],['industry',false]],2:[['job',true],['city',true],['region',true],['shift',false],['description',false]],3:[['customer_kind',true],['notice_status',true],['preferred_channel',true]],4:[]};
 for(let n=1;n<=4;n++){const inputs=map[n].map(([name,required])=>{const f=el(name,{name,required,selectedOptions:[{textContent:name}]});fields.set(name,f);return f;});for(const id of n===3?['authority-confirm','no-documents-confirm']:n===4?['consent']:[]){Object.assign(nodes.get(id),{required:true,type:'checkbox'});inputs.push(nodes.get(id));}panels.push(el('panel'+n,{dataset:{step:String(n)},querySelectorAll:()=>inputs}));marks.push(el('mark'+n,{dataset:{stepIndicator:String(n)}}));}
 const form=nodes.get('setup'),submit=el('submit');Object.assign(form,{elements:{namedItem:n=>fields.get(n)},reset(){for(const f of fields.values())f.value='';for(const id of ['authority-confirm','no-documents-confirm','consent'])nodes.get(id).checked=false;},querySelectorAll(s){if(s==='[data-step]')return panels;if(s==='[data-step-indicator]')return marks;return panels.flatMap(p=>p.querySelectorAll())},querySelector(s){if(s.includes('submit'))return submit;const match=s.match(/data-step="(\d+)"/);return match?s.includes('legend')?el('legend'):panels[+match[1]-1]:el('legend');}});
 let inserted=null,called=[],registered=pending;const user={id:'synthetic-user',email:'test@example.invalid',email_confirmed_at:'2026-01-01',identities:[{provider:'google'}]};
 const client={auth:{getUser:async()=>({data:{user}}),onAuthStateChange(){},signOut:async()=>({})},rpc:async fn=>{called.push(fn);return {data:fn==='cl360_saas_my_workspaces'?(existing?[{}]:[]):fn==='cl360_saas_start_my_trial'?{state:'pending'}:null}},from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:registered?{user_id:user.id}:null})})}),insert:async payload=>{inserted=payload;if(error)return {error:{code:'TEST'}};registered=true;return {error:null}}})};
 const win={supabase:{createClient:()=>client},cl360GoogleAuth:{mount:()=>({finish:async()=>{},check:async()=>{}})}};
 const doc={getElementById:id=>nodes.get(id)};
 const context={window:win,document:doc,location:{href:'https://example.invalid/saas/alta/',replace(){},reload(){}},URL,FormData:class{get(n){return fields.get(n)?.value}},setTimeout,btoa};
 vm.runInNewContext(app,context);
 const flush=()=>new Promise(r=>setImmediate(r));
 return {nodes,fields,panels,submit,form,flush,called,get inserted(){return inserted}};
}
const fill=(h,obj)=>{for(const [k,v] of Object.entries(obj))h.fields.get(k).value=v};
test('four steps, no candidate file upload or authorization on submission',async()=>{
 const h=harness();await h.flush();
 assert.equal(h.form.hidden,false);
 assert.equal(h.panels[0].hidden,false);
 await h.nodes.get('next-step').fire('click');assert.equal(h.panels[0].hidden,false);
 fill(h,{company:'Empresa QA',industry:'Logística'});await h.nodes.get('next-step').fire('click');assert.equal(h.panels[1].hidden,false);
 fill(h,{job:'Auxiliar QA',city:'Jalisco',region:'Jalisco'});await h.nodes.get('next-step').fire('click');assert.equal(h.panels[2].hidden,false);
 await h.nodes.get('next-step').fire('click');assert.equal(h.panels[2].hidden,false);
 fill(h,{customer_kind:'agency',notice_status:'needs_guidance',preferred_channel:'whatsapp'});
 h.nodes.get('authority-confirm').checked=true;
 await h.nodes.get('next-step').fire('click');assert.equal(h.panels[2].hidden,false);
 h.nodes.get('no-documents-confirm').checked=true;
 await h.nodes.get('next-step').fire('click');assert.equal(h.panels[3].hidden,false);
 await h.form.fire('submit');assert.equal(h.inserted,null);
 h.nodes.get('consent').checked=true;await h.form.fire('submit');
 assert.equal(h.inserted.onboarding_declaration.version,'cl360-company-intake-v1');
 assert.equal(h.inserted.onboarding_declaration.authorized,true);assert.equal(h.inserted.onboarding_declaration.no_candidate_documents,true);
 assert.equal(h.inserted.onboarding_declaration.preferred_channel,'whatsapp');assert.equal(h.inserted.consent_version,'cl360-trial-v1');
 assert.equal(h.inserted.brand_logo,null);assert.equal(h.nodes.get('request-state').hidden,false);
 assert.equal((html.match(/type="file"/g)||[]).length,1);
 assert.ok(!h.called.some(x=>/approve|publish|connect/.test(x)));
});
test('existing customers are not sent through registration',async()=>{const h=harness({existing:true});await h.flush();assert.equal(h.nodes.get('existing-access').hidden,false);assert.equal(h.form.hidden,true);assert.equal(h.inserted,null);});
test('historical request stays pending, no resubmission',async()=>{const h=harness({pending:true});await h.flush();assert.equal(h.nodes.get('request-state').hidden,false);assert.equal(h.form.hidden,true);assert.equal(h.inserted,null);});
test('approval UI keeps explicit privacy statuses and safe rendering',()=>{
 const begin=admin.indexOf('const intakeKinds='),end=admin.indexOf('function validTrial',begin);assert.ok(begin>0&&end>begin);
 const context={};vm.createContext(context);vm.runInContext(admin.slice(begin,end)+';this.check=validDeclaration;',context);
 const d={version:'cl360-company-intake-v1',customer_kind:'direct_employer',notice_status:'available',preferred_channel:'web',authorized:true,no_candidate_documents:true};
 assert.equal(context.check(d),true);assert.equal(context.check(null),true);assert.equal(context.check({...d,authorized:false}),false);assert.equal(context.check({...d,version:'fake'}),false);assert.equal(context.check({...d,extra:'secret'}),false);assert.equal(context.check({...d,preferred_channel:'x'}),false);
 assert.match(admin,/Contrato, aviso validado y conexión de Meta: pendientes de revisión/);
 assert.match(admin,/cl360_saas_commercial_approve_trial/);
 assert.doesNotMatch(admin,/onboarding_declaration\.innerHTML/);
});
