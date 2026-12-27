import {test} from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import vm from 'node:vm';
const code=await readFile(new URL('../saas/recruiter/thay-common-review.js',import.meta.url),'utf8');
const id=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0');
const incoming={receipt_id:id(1),conversation_id:id(2),vacancy_id:id(3),state:'complete_review',application_created:false};
const registered={...incoming,application_id:id(4),link_state:'pending'};
function fake(tag='host'){return {tag,children:[],hidden:true,append(...n){this.children.push(...n)},replaceChildren(){this.children=[]},setAttribute(){}}}
function all(n){return [n,...n.children.flatMap(all)]}
const pending=()=>new Promise(r=>setImmediate(r));
function setup({review=[],regs=[],ready={eligible_vacancies:5,actor_ready:true},confirm=true,actionError=false}={}){
 const calls=[],host=fake(),ctx={active:true,role:'recruiter',user:id(7),workspace:id(8),catalog:[{id:id(3),title:'Vacante QA'}]},win={confirm:()=>confirm},env={window:win,document:{createElement:fake},URL,Date};
 vm.runInNewContext(code,env);
 const panel=win.cl360CommonThayReview.mount(host,()=>ctx,async(name,args)=>{
  calls.push([name,args]);if(name==='cl360_thay_review_queue')return {data:review};if(name==='cl360_thay_registered_queue')return {data:regs};if(name==='cl360_thay_portal_readiness')return ready?{data:ready}:{error:true};
  if(name==='cl360_thay_confirm_registered_link')return actionError?{error:true}:{data:{application_id:id(4),changed:true}};
  if(name==='cl360_thay_issue_contact_link')return {data:{token:id(9),expires_at:new Date(Date.now()+60000).toISOString()}};
 },()=>{},()=>{});panel.enter();return {panel,host,ctx,calls,win};
}
const node=(host,txt)=>all(host).find(x=>x.textContent===txt);
test('actor readiness visible without any interview; no automatic issue',async()=>{
 const t=setup({ready:{eligible_vacancies:5,actor_ready:false}});await pending();assert.equal(t.host.hidden,false);assert.ok(node(t.host,'Registro privado pendiente de configuración del administrador.'));assert.equal(t.calls.length,3);
});
test('missing actor disables explicit link; never calls issue',async()=>{
 const t=setup({review:[incoming],ready:{eligible_vacancies:5,actor_ready:false}});await pending();let issue=node(t.host,'Generar enlace privado');assert.equal(issue.disabled,true);await issue.onclick();assert.equal(t.calls.length,3);
});
test('missing readiness fails closed',async()=>{const t=setup({review:[incoming],ready:null});await pending();assert.equal(node(t.host,'Generar enlace privado').disabled,true);});
test('ready actor accepts explicit approval and returns fragment token',async()=>{
 const t=setup({review:[incoming]});await pending();let issue=node(t.host,'Generar enlace privado');assert.equal(issue.disabled,false);await issue.onclick();assert.equal(t.calls.length,4);assert.equal(t.calls[3][0],'cl360_thay_issue_contact_link');assert.equal(t.calls[3][1].p_receipt,id(1));assert.ok(all(t.host).some(x=>x.value==='https://conexionlaboral360.app/postular/privado/#token='+id(9)));
});
test('registered candidate exact confirmation; concurrent read duplicate suppressed',async()=>{
 const t=setup({review:[incoming],regs:[registered]});await pending();assert.equal(node(t.host,'Generar enlace privado'),undefined);assert.ok(node(t.host,'Ver expediente'));await node(t.host,'Confirmar vínculo').onclick();
 assert.equal(t.calls[3][0],'cl360_thay_confirm_registered_link');assert.deepEqual(JSON.parse(JSON.stringify(t.calls[3][1])),{p_workspace:id(8),p_receipt:id(1),p_application:id(4),p_confirm:true});assert.ok(node(t.host,'Vínculo confirmado por reclutador.'));
});
test('confirmed and conflict rows never offer linking',async()=>{
 for(const status of ['confirmed','conflict']){const t=setup({regs:[{...registered,link_state:status}]});await pending();assert.ok(node(t.host,'Ver expediente'));assert.equal(node(t.host,'Confirmar vínculo'),undefined);assert.equal(t.calls.length,3);}
});
test('declining confirmation or switching company stops every action',async()=>{
 const t=setup({regs:[registered],confirm:false});await pending();await node(t.host,'Confirmar vínculo').onclick();assert.equal(t.calls.length,3);
 const s=setup({regs:[registered]});await pending();s.ctx.workspace=id(20);await node(s.host,'Confirmar vínculo').onclick();assert.equal(s.calls.length,3);
});
test('error does not claim confirmed status or change candidate stage',async()=>{const t=setup({regs:[registered],actionError:true});await pending();await node(t.host,'Confirmar vínculo').onclick();assert.equal(node(t.host,'Vínculo confirmado por reclutador.'),undefined);assert.ok(node(t.host,'No se confirmó el vínculo. Revisa la conversación y actualiza el panel; no se cambió de etapa al candidato.'));});
