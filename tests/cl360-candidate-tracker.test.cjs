const test=require('node:test');
const assert=require('node:assert/strict');
const tracker=require('../saas/recruiter/candidate-tracker.js');
const ws='30000000-0000-0000-0000-000000000001',other='30000000-0000-0000-0000-000000000002',aid='40000000-0000-0000-0000-000000000001',iid='50000000-0000-0000-0000-000000000001',uid='10000000-0000-0000-0000-000000000001';
const D='2026-12-24T02:00:00Z';
const app=(stage='new',version=1)=>({id:aid,stage,version});
const event=(before_stage,after_stage,version)=>({before_stage,after_stage,version,occurred_at:D});
const source=(source='web_gc',x={})=>({source,received_at:D,recorded_at:D,notice_version:'lab-v1',revoked_at:null,...x});
const interview=(status='confirmed',x={})=>({id:iid,status,starts_at:D,outcome_at:status==='attended'?D:null,...x});
const feed=(x={})=>({history:[event(null,'new',1)],intake:{application_id:aid,sources:[]},interviews:{workspace_id:ws,application_id:aid,total:0,interviews:[]},dossier:{workspace_id:ws,application_id:aid,profileRevision:null,requiredCount:0,humanConfirmedCount:0,outstandingCount:0,documentationComplete:false,items:[]},...x});
const result=(a=app(),f=feed())=>tracker.derive(a,ws,f);
const states=r=>Object.fromEntries(r.steps.map(x=>[x.id,x.state]));
test('only canonical registration starts green',()=>assert.deepEqual(states(result()),{registered:'verified',contacted:'pending',intake:'pending',preinterview:'pending',dossier:'pending',appointment:'pending',attendance:'pending',hired:'pending'}));
test('actual contact, digital intake, confirmed appointment only; not documents or hiring',()=>{
 const f=feed({history:[event('new','contacted',2),event(null,'new',1)],intake:{application_id:aid,sources:[source()]},interviews:{workspace_id:ws,application_id:aid,total:1,interviews:[interview()]}});
 assert.deepEqual(states(result(app('contacted',2),f)),{registered:'verified',contacted:'verified',intake:'verified',preinterview:'pending',dossier:'pending',appointment:'verified',attendance:'pending',hired:'pending'});
});
test('Messenger link is not preinterview or consent',()=>{const r=result(app(),feed({intake:{application_id:aid,sources:[source('messenger_link',{notice_version:null})]}}));assert.equal(states(r).intake,'pending');assert.match(r.steps[2].detail,/no prueba entrevista ni consentimiento/);});
test('revoked web receipt is not verified',()=>assert.equal(states(result(app(),feed({intake:{application_id:aid,sources:[source('web_gc',{revoked_at:D})]}}))).intake,'review'));
test('wrong intake application fails closed',()=>assert.equal(states(result(app(),feed({intake:{application_id:other,sources:[source()]}}))).intake,'review'));
test('web receipt lacking notice version fails closed',()=>assert.equal(states(result(app(),feed({intake:{application_id:aid,sources:[source('web_gc',{notice_version:null})]}}))).intake,'review'));
test('unknown or malformed source fails closed',()=>assert.equal(states(result(app(),feed({intake:{application_id:aid,sources:[source('made-up')]}}))).intake,'review'));
test('wrong agenda workspace never verifies another tenant',()=>assert.equal(states(result(app(),feed({interviews:{workspace_id:other,application_id:aid,total:1,interviews:[interview()]}}))).appointment,'review'));
test('attendance requires actual outcome timestamp',()=>{const r=result(app(),feed({interviews:{workspace_id:ws,application_id:aid,total:1,interviews:[interview('attended',{outcome_at:null})]}}));assert.equal(states(r).attendance,'review');});
test('no show requires review, not success',()=>{const r=result(app(),feed({interviews:{workspace_id:ws,application_id:aid,total:1,interviews:[interview('no_show',{outcome_at:D})]}}));assert.equal(states(r).appointment,'review');assert.equal(states(r).attendance,'review');});
test('partial agenda does not imply absence',()=>{const r=result(app(),feed({interviews:{workspace_id:ws,application_id:aid,total:101,interviews:[]}}));assert.equal(states(r).appointment,'review');assert.equal(states(r).attendance,'review');});
test('verified hiring is separate from attendance and dossier',()=>{const r=result(app('hired',4),feed({history:[event('evaluation','hired',4),event('contacted','evaluation',3),event('new','contacted',2),event(null,'new',1)]}));assert.equal(states(r).hired,'verified');assert.equal(states(r).attendance,'pending');assert.equal(states(r).dossier,'pending');});
test('hired stage without matching event requires human review',()=>{const r=result(app('hired',2),feed());assert.equal(states(r).hired,'review');});
test('verified attendance from canonical agenda',()=>{const r=result(app(),feed({interviews:{workspace_id:ws,application_id:aid,total:1,interviews:[interview('attended')]}}));assert.equal(states(r).attendance,'verified');});
test('closed case is not hiring',()=>assert.equal(states(result(app('closed',2),feed({history:[event('new','closed',2),event(null,'new',1)]}))).hired,'review'));
test('invalid app no renderable steps',()=>assert.equal(result(app('made-up',1)).valid,false));
class E {constructor(tag,doc){this.tagName=tag;this.ownerDocument=doc;this.children=[];this.dataset={};this.attrs={};this.textContent='';this.isConnected=true;}append(...xs){this.children.push(...xs)}replaceChildren(...xs){this.children=xs}setAttribute(k,v){this.attrs[k]=v}}
const doc={createElement(tag){return new E(tag,doc)}};
test('accessible labels, ordered list, noncolor cues',()=>{const host=doc.createElement('section');tracker.render(host,result());const list=host.children[2];assert.equal(list.tagName,'ol');assert.equal(list.attrs['aria-label'],'Etapas y evidencia registrada');assert.equal(list.children.length,8);assert.equal(list.children[0].children[2].textContent,'Verificado');assert.equal(list.children[1].children[2].textContent,'Pendiente');assert.equal(list.children[0].children[0].attrs['aria-hidden'],'true');});
const ctx=()=>({user:uid,workspace:ws,area:'candidatos'});
test('only five authorized read RPCs, no mutations',async()=>{const host=doc.createElement('section'),calls=[];const f=feed();
 const byName={cl360_saas_application_history:f.history,cl360_saas_interview_history:f.interviews,cl360_saas_current_intake_evidence:{application_id:aid,sources:[source()]},cl360_saas_freelance_interview_evidence:{application_id:aid,preinterview:null},cl360_dossier_snapshot:null};
 assert.equal(await tracker.load(host,{application:app(),context:ctx,rpc:async(name,args)=>{calls.push({name,args});return{data:byName[name]}}}),true);
 assert.deepEqual(calls.map(x=>x.name).sort(),Object.keys(byName).sort());assert.equal(host.children[2].children[2].dataset.state,'verified');assert.equal(host.children[2].children[4].dataset.state,'review');for(const c of calls)assert.deepEqual(c.args,{p_workspace:ws,p_application:aid});});
test('backend denial displays uncertainty without leak',async()=>{const host=doc.createElement('section');await tracker.load(host,{application:app(),context:ctx,rpc:async()=>({error:{message:'private error'}})});assert.equal(host.children[2].children[1].dataset.state,'review');assert.doesNotMatch(JSON.stringify(host.children,(k,v)=>k==='ownerDocument'?undefined:v),/private error/);});
test('tenant switch suppresses stale results',async()=>{const host=doc.createElement('section');let current=ctx(),release;const wait=new Promise(r=>release=r);const pending=tracker.load(host,{application:app(),context:()=>current,rpc:async()=>{await wait;return {data:[]}}});current={...current,workspace:other};release();assert.equal(await pending,false);assert.equal(host.children.length,1);});
test('close/clear cancels stale requests',async()=>{const host=doc.createElement('section');let visible=true,release;const wait=new Promise(r=>release=r);const pending=tracker.load(host,{application:app(),context:ctx,visible:()=>visible,rpc:async()=>{await wait;return {data:[]}}});visible=false;tracker.clear(host);release();assert.equal(await pending,false);assert.equal(host.children.length,0);});
test('no RPC on hidden/non-candidate area',async()=>{const host=doc.createElement('section');let calls=0;assert.equal(await tracker.load(host,{application:app(),context:()=>({...ctx(),area:'agenda'}),rpc:async()=>{calls++}}),false);assert.equal(calls,0);});

test('opaque web receipt ID remains internal and unused by tracker',()=>{const r=result(app(),feed({intake:{application_id:aid,sources:[source('web_gc',{receipt_id:'opaque-test-id'})]}}));assert.equal(states(r).intake,'verified');assert.doesNotMatch(JSON.stringify(r),/opaque-test-id/);});
test('production mode never pretends unavailable digital evidence or dossier exists',()=>{const r=result(app(),feed({coreOnly:true,intake:{application_id:aid,sources:[source()]},dossier:{workspace_id:ws,application_id:aid,profileRevision:1,requiredCount:1,humanConfirmedCount:1,outstandingCount:0,documentationComplete:true,items:[{key:'relevant_experience',state:'human_confirmed',sequence:1,noticeVersion:'qual-intake-v3',reviewMethod:'human_interview'}]}}));assert.equal(states(r).intake,'pending');assert.equal(states(r).preinterview,'pending');assert.equal(states(r).dossier,'pending')});
test('integration accesses only authorized candidate details, not legacy or mirrored inbox',()=>{const fs=require('node:fs'),path=require('node:path');const js=fs.readFileSync(path.join(__dirname,'../saas/recruiter/recruiter.js'),'utf8'),html=fs.readFileSync(path.join(__dirname,'../saas/recruiter/index.html'),'utf8');assert.match(js,/meta\.prepend\(tracker\)/);assert.match(js,/visible:\(\)=>detail\.open/);assert.match(js,/window\.cl360CandidateTracker\.clear\(tracker\)/);assert.match(html,/candidate-tracker\.js\?v=(?:progress1|pipeline1|next-action1)" defer><\/script>.*<script src="recruiter\.js\?v=/)});

test('compact dots show actual stage independently from THAY evidence',()=>{
 let xs=tracker.compact(app('evaluation',4));assert.deepEqual(xs.map(x=>x.state),['pending','pending','verified','current']);assert.equal(xs[3].label,'Evaluación');
 xs=tracker.compact(app('closed',2));assert.equal(xs[3].state,'closed');
});
test('web receipt does not imply completed THAY preinterview',()=>{
 const x=tracker.compact(app(),{intake:{application_id:aid,sources:[source()]},loaded:true});assert.equal(x[0].state,'verified');assert.equal(x[1].state,'pending');
 assert.equal(tracker.compact(app(),{intake:{application_id:other,sources:[source()]},loaded:true})[0].state,'review');
 assert.equal(tracker.compact(app(),{intake:{application_id:aid,sources:[source('web_gc',{revoked_at:D})]},loaded:true})[0].state,'review');
});
test('web queue and Messenger contact use only their actual evidence',()=>{
 assert.deepEqual(tracker.webProgress({taken:false,screening:{traslado:'si',experiencia:'si',disponibilidad:'disponible'}}).map(s=>s.state),['verified','verified','current']);
 assert.deepEqual(tracker.webProgress({taken:true,screening:null}).map(s=>s.state),['verified','pending','verified']);
 assert.deepEqual(tracker.gcProgress({state:'thay_contacted_pending',human_message_verified:false,link_review:true}).map(s=>s.state),['verified','current','review']);
 assert.equal(tracker.gcProgress({state:'unknown'}).length,0);
});
test('compact visual has accessible noncolor labels',()=>{
 const host=doc.createElement('div');tracker.renderCompact(host,tracker.compact(app()));
 const list=host.children[0];assert.equal(list.tagName,'ul');assert.equal(list.children.length,4);assert.match(list.children[2].attrs['aria-label'],/En cartera: Registrado/);assert.equal(list.children[3].children[0].textContent,'●');
});
test('compact evidence ignores stale workspace',async()=>{
 const host=doc.createElement('div');let current=ctx(),release;const wait=new Promise(r=>release=r);
 const pending=tracker.loadCompact(host,{application:app(),context:()=>current,rpc:async()=>{await wait;return {data:{application_id:aid,sources:[source()]}}}});
 current={...current,workspace:other};release();assert.equal(await pending,false);assert.equal(host.children.length,0);
});
test('compact evidence is loaded only in the candidate area',async()=>{
 const host=doc.createElement('div');let calls=0;
 assert.equal(await tracker.loadCompact(host,{application:app(),context:()=>({...ctx(),area:'agenda'}),rpc:async()=>{calls++}}),false);assert.equal(calls,0);
});

test('THAY portal origin verifies preinterview and consent only, never hiring or documentation',()=>{
 const p=source('thay_private_portal',{preinterview_completed_at:'2026-12-24T01:59:00Z'});
 const out=tracker.derive(app(),ws,feed({intake:{application_id:aid,sources:[p]}}));
 const by=Object.fromEntries(out.steps.map(x=>[x.id,x]));
 assert.equal(by.intake.state,'verified');assert.match(by.intake.detail,/Registro privado THAY/);
 assert.equal(by.preinterview.state,'verified');assert.equal(by.dossier.state,'pending');assert.equal(by.hired.state,'pending');
 const dots=tracker.compact(app(),{intake:{application_id:aid,sources:[p]},loaded:true});
 assert.equal(dots[0].label,'Registro THAY');assert.equal(dots[0].state,'verified');assert.equal(dots[1].state,'verified');assert.equal(dots[3].state,'current');
});
test('THAY evidence with no notice, future completion or revoked receipt cannot show green dots',()=>{
 for(const p of [source('thay_private_portal'),source('thay_private_portal',{notice_version:null,preinterview_completed_at:D}),source('thay_private_portal',{preinterview_completed_at:'2026-12-24T03:00:00Z'}),source('thay_private_portal',{preinterview_completed_at:D,revoked_at:D})]){
  const dots=tracker.compact(app(),{intake:{application_id:aid,sources:[p]},loaded:true});
  assert.notEqual(dots[0].state,'verified');assert.notEqual(dots[1].state,'verified');
 }
});

const nextNow=Date.parse('2026-12-23T12:00:00Z');
const contactHistory=[event(null,'new',1),event('new','contacted',2)];
const verifiedDossier={workspace_id:ws,application_id:aid,profileRevision:1,requiredCount:1,humanConfirmedCount:1,outstandingCount:0,documentationComplete:true,items:[{key:'shift_availability',state:'human_confirmed',sequence:1,noticeVersion:'lab-v1',reviewMethod:'human_interview'}]};
const portalReceipt=source('thay_private_portal',{preinterview_completed_at:D});
const forAction=(a=app('contacted',2),extra={})=>result(a,feed({nowMs:nextNow,history:contactHistory,intake:{application_id:aid,sources:[portalReceipt]},...extra})).nextAction;
test('next action uses verified contact, preinterview, dossier and agenda, without mutation',()=>{
 assert.equal(forAction(app(),{history:[event(null,'new',1)]}).code,'contact');
 assert.equal(forAction().code,'configure_dossier');
 assert.equal(forAction(app('contacted',2),{intake:{application_id:aid,sources:[source()]}}).code,'review_preinterview');
 assert.equal(forAction(app('contacted',2),{dossier:verifiedDossier}).code,'schedule');
 assert.equal(forAction(app('contacted',2),{dossier:verifiedDossier,coreOnly:true}).code,'verify_dossier');
});
test('next action distinguishes scheduled, confirmed and overdue appointments, no duplicate scheduling',()=>{
 for(const [status,expected] of [['scheduled','confirm_appointment'],['confirmed','await_appointment']]){
  const v=forAction(app('contacted',2),{interviews:{workspace_id:ws,application_id:aid,total:1,interviews:[interview(status)]}});
  assert.equal(v.code,expected);
 }
 assert.equal(forAction(app('contacted',2),{nowMs:Date.parse(D)+1,interviews:{workspace_id:ws,application_id:aid,total:1,interviews:[interview('confirmed')]}}).code,'verify_outcome');
 assert.equal(forAction(app('contacted',2),{interviews:{workspace_id:ws,application_id:aid,total:1,interviews:[interview('no_show')]}}).code,'reschedule_review');
 assert.equal(forAction(app('contacted',2),{interviews:{workspace_id:ws,application_id:aid,total:1,interviews:[interview('attended',{outcome_at:null})]}}).code,'verify_outcome');
 assert.equal(forAction(app('contacted',2),{dossier:verifiedDossier,interviews:{workspace_id:ws,application_id:aid,total:1,interviews:[interview('attended')]}}).code,'human_evaluation');
});
test('privacy, malformed or partial evidence and terminal stages fail closed',()=>{
 assert.equal(forAction(app('contacted',2),{intake:{application_id:aid,sources:[source('web_gc',{revoked_at:D})]},interviews:{workspace_id:ws,application_id:aid,total:1,interviews:[interview()]}}).code,'verify_origin');
 assert.equal(forAction(app('contacted',2),{interviews:{workspace_id:other,application_id:aid,total:1,interviews:[interview()]}}).code,'verify_agenda');
 assert.equal(forAction(app('contacted',2),{interviews:{workspace_id:ws,application_id:aid,total:5,interviews:[]}}).code,'verify_agenda');
 assert.equal(forAction(app('closed',2),{history:[event(null,'new',1),event('new','closed',2)]}).code,'closed');
 assert.equal(forAction(app('hired',4),{history:[...contactHistory,event('contacted','evaluation',3),event('evaluation','hired',4)]}).code,'hired');
 assert.equal(forAction(app('hired',4)).code,'verify_hiring');
});
test('dossier outstanding and authorization are separate from viability',()=>{
 const pending={...verifiedDossier,humanConfirmedCount:0,outstandingCount:1,documentationComplete:false,items:[{key:'shift_availability',state:'declared_unclear',sequence:1,reviewMethod:'self_report'}]};
 assert.equal(forAction(app('contacted',2),{dossier:pending}).code,'complete_dossier');
 assert.equal(forAction(app('contacted',2),{dossier:{...pending,canReview:false}}).code,'review_authorization');
 assert.equal(forAction(app('contacted',2),{dossier:{...verifiedDossier,workspace_id:other}}).code,'verify_dossier');
});
test('next action is rendered as plain accessible guidance, not an automatic control',()=>{
 const host=doc.createElement('section');tracker.render(host,result());
 const section=host.children[3];assert.equal(section.tagName,'section');assert.equal(section.attrs['aria-label'],'Siguiente acción sugerida');assert.equal(section.children.length,3);assert.equal(section.children[1].textContent,'Registrar contacto');
});
