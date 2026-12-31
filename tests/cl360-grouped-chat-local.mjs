import vm from 'node:vm';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
class El{
 constructor(tag='div',value=''){this.tagName=tag;this.children=[];this.dataset={};this.attrs={};this.handlers={};this._text=value;this.hidden=false;this.disabled=false;this.value='';this.scrollTop=0;this.clientHeight=80;this.checked=false;this.open=false;}
 set textContent(t){this._text=String(t);this.children=[]}get textContent(){return this._text+this.children.map(c=>c.textContent).join(' ')}
 append(...nodes){for(const n of nodes){if(n.parentElement){const i=n.parentElement.children.indexOf(n);if(i>=0)n.parentElement.children.splice(i,1)}n.parentElement=this;this.children.push(n);if(this.tagName==='select'&&this.children.length===1)this.value=n.value}}
 replaceChildren(...nodes){for(const n of this.children)n.parentElement=null;this.children=[];this._text='';this.append(...nodes)}
 after(n){if(!this.parentElement)return;const p=this.parentElement,i=p.children.indexOf(this);n.parentElement=p;p.children.splice(i+1,0,n)}
 querySelectorAll(tag){return this.children.flatMap(c=>[...(c.tagName===tag?[c]:[]),...c.querySelectorAll(tag)])}
 querySelector(tag){return this.querySelectorAll(tag)[0]||null}
 setAttribute(k,v){this.attrs[k]=String(v)}addEventListener(k,f){(this.handlers[k]??=[]).push(f)}
 async emit(k){for(const f of this.handlers[k]??[])await f({preventDefault(){}})}dispatchEvent(e){void this.emit(e.type);return true}focus(){}scrollIntoView(){}
 get scrollHeight(){return this.children.length*40}
}
const ids=['inbox-layout','inbox-label-filter','inbox-label-editor','inbox-label-save','inbox-label-status','inbox-link','messenger-threads','messenger-history','messenger-detail','messenger-application','messenger-confirm','messenger-status','messenger-detail-status','inbox-empty','inbox-avatar','messenger-contact','messenger-link-state','messenger-search','inbox-channel-state','inbox-back','messenger-refresh','messenger-link','messenger-unlink','messenger-open-candidate','inbox-thay-detail','inbox-thay-resume','inbox-thay-resume-status','inbox-andy-assist','inbox-andy-proposal','inbox-andy-use','inbox-andy-notice'];
const flush=async()=>{for(let i=0;i<12;i++)await Promise.resolve()};
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}};
const file=n=>fs.readFileSync(new URL('../saas/recruiter/'+n,import.meta.url),'utf8');
const W='10000000-0000-0000-0000-000000000001',U='20000000-0000-0000-0000-000000000001',T='30000000-0000-0000-0000-000000000001',T2='30000000-0000-0000-0000-000000000002';
const row=(id,body,direction='outgoing',status='sent')=>({id,direction,body,status,created_at:'2026-01-01T12:00:00Z'});
function setup(workspace=W){
 const els=new Map(ids.map(id=>[id,new El(id==='messenger-history'?'ul':['inbox-label-filter','inbox-label-editor','messenger-application'].includes(id)?'select':'div')]));
 els.get('inbox-label-filter').value='all';els.get('inbox-link').append(new El('summary'));const detail=els.get('messenger-detail');detail.append(els.get('messenger-history'));
 const win={matchMedia:()=>({matches:false})};
 const document={getElementById:id=>id==='cl360-compose-body'?detail.querySelector('textarea'):els.get(id),createElement:t=>new El(t),querySelectorAll:()=>[]};
 function Option(name,value){const e=new El('option',name);e.value=value;return e;}
 const v={window:win,document,Option,Event:class{constructor(type){this.type=type}},crypto:{randomUUID},setInterval:()=>1,clearInterval:()=>{},Date,Intl,console};vm.createContext(v);vm.runInContext(file('messenger-composer.js'),v);vm.runInContext(file('messenger.js'),v);
 let ctx={workspace,user:U,role:'recruiter',active:true},responses=0,listReads=0,historyReads=0,linkReads=0,fail=false,permission=true,send=deferred(),holdList=null;
 let thayResponse=null,resumeCalls=[],resumeAllowed=true;let rows=[row('before','Respuesta QA'),row('in','Pregunta QA','incoming','received')];let threads=[{id:T,display_name:'Candidato sintético',last_message_at:'2026-01-01T12:00:00Z',last_message_preview:'Pregunta QA'},{id:T2,display_name:'Segundo sintético',last_message_preview:'QA'}];
 const rpc=async(name,args)=>{if(name==='cl360_saas_messenger_my_inbox'){if(!args.p_conversation){listReads++;const result=threads.slice(),hold=holdList;holdList=null;if(hold)await hold.promise;return {data:result}}historyReads++;if(fail)return {error:{code:fail}};return {data:rows.slice()};}
 if(name==='cl360_saas_messenger_thay_states')return thayResponse??{error:true};
 if(name==='cl360_thay_resume_conversation'){resumeCalls.push(args);if(!resumeAllowed)return {data:false};thayResponse={data:{workspace_id:workspace,recruiter_id:U,supported:true,states:[{conversation_id:T,state:'active'},{conversation_id:T2,state:'human'}]}};return {data:true};}
 if(name==='cl360_saas_my_conversation_labels')return {data:{workspace_id:ctx.workspace,recruiter_id:ctx.user,channel:'messenger',labels:[]}};
 if(name==='cl360_saas_messenger_application_link'){linkReads++;return {data:{application_id:null}};}throw Error(name);};
 const transport=async(action,args)=>{if(action==='availability')return {canSend:permission,windowClosesAt:new Date(Date.now()+3600000).toISOString(),scopeClosesAt:new Date(Date.now()+3600000).toISOString(),operatorMode:'GC_STAFF'};responses++;return send.promise};
 const panel=win.cl360SaasMessenger.mount(()=>ctx,rpc,()=>[],()=>{},transport,()=>{});panel.enter();
 return {els,detail,panel,resumeCalls,setResumeAllowed:v=>resumeAllowed=v,setThay:v=>thayResponse=v,rows:()=>rows,setRows:r=>rows=r,setFail:v=>fail=v,setScope:r=>ctx=r,setPermission:v=>permission=v,setThreads:v=>threads=v,delayList:()=>holdList=deferred(),newSend:()=>send=deferred(),resolve:x=>send.resolve(x),counts:()=>({responses,listReads,historyReads,linkReads}),history:els.get('messenger-history'),open:i=>els.get('messenger-threads').querySelectorAll('button')[i].emit('click'),form:()=>detail.querySelector('form'),box:()=>detail.querySelector('textarea'),btn:()=>detail.querySelector('button'),refresh:()=>els.get('messenger-refresh').emit('click')};
}
let n=0;const check=(x,l)=>{assert(x,l);n++;console.log('PASS '+l)};
async function ready(s){await flush();await s.open(0);await flush();}
async function type(s,body){s.box().value=body;await s.box().emit('input');}
const s=setup();await ready(s);const existing=s.history.children[0],form=s.form();check(s.counts().listReads===1&&s.counts().historyReads===1,'initial inbox loaded once');
await type(s,'Respuesta QA');const action=form.emit('submit');await flush();
check(s.history.children.filter(x=>x.dataset.pendingRequest).length===1&&s.history.textContent.includes('Enviando · aún sin confirmar'),'immediate pending bubble');
check(s.counts().responses===1&&s.btn().disabled,'one send; duplicate disabled');
s.setRows([...s.rows(),row('new1','Respuesta QA')]);s.resolve({outcome:'ACCEPTED_RECORDED'});await action;await flush();
check(s.counts().listReads===1&&s.counts().linkReads===1&&s.counts().historyReads===2,'accepted send reads selected history only');
check(s.form()===form&&s.history.children[0]===existing,'composer and existing message keep identity');
check(s.history.children.filter(x=>x.dataset.messageId==='new1').length===1&&!s.history.children.some(x=>x.dataset.pendingRequest),'canonical message shown once; pending gone');
check(s.box().value===''&&s.btn().disabled,'accepted clears input; empty send disabled');
await type(s,'Borrador QA');await s.refresh();await flush();check(s.box().value==='Borrador QA'&&s.form()===form&&s.counts().listReads===2,'manual refresh updates sidebar and preserves draft and selection');
s.newSend();const failed=form.emit('submit');await flush();s.setFail('NETWORK');s.resolve({outcome:'ACCEPTED_RECORDED'});await failed;await flush();
check(s.history.textContent.includes('historial pendiente')&&s.btn().disabled,'accepted history unavailable; pending warning and blocked');
s.setFail(false);s.setRows([...s.rows(),row('new2','Borrador QA')]);await s.refresh();await flush();
check(s.history.children.some(x=>x.dataset.messageId==='new2')&&!s.history.children.some(x=>x.dataset.pendingRequest),'manual targeted refresh reconciles accepted pending');
await type(s,'Igual QA');s.newSend();const ambiguous=form.emit('submit');await flush();s.setRows([...s.rows(),row('new3','Igual QA'),row('new4','Igual QA')]);s.resolve({outcome:'ACCEPTED_RECORDED'});await ambiguous;await flush();
check(s.history.children.filter(x=>x.dataset.messageId==='new3'||x.dataset.messageId==='new4').length===2&&s.history.children.find(x=>x.dataset.pendingRequest)?.textContent.includes('falta identificarla')&&s.btn().disabled,'ambiguous canonical matches not guessed or resent');
const u=setup();await ready(u);await type(u,'Incierto QA');const ua=u.form().emit('submit');await flush();u.resolve({outcome:'DELIVERY_UNCONFIRMED'});await ua;await flush();
check(u.history.textContent.includes('Resultado sin confirmar')&&u.btn().disabled&&u.counts().historyReads===1,'uncertain transport no auto-retry or history guess');
u.setRows([...u.rows(),row('late','Incierto QA')]);await u.refresh();await flush();
check(u.history.children.filter(x=>x.dataset.messageId==='late').length===1&&!u.history.children.find(x=>x.dataset.pendingRequest).textContent.includes('Incierto QA')&&u.btn().disabled,'late same body visible canonically but unresolved send still blocked without duplicate text');
const a=setup();await ready(a);await type(a,'Aislamiento QA');const aa=a.form().emit('submit');await flush();a.setScope({workspace:'other',user:'other',role:'recruiter',active:true});a.panel.reset();a.resolve({outcome:'ACCEPTED_RECORDED'});await aa;await flush();
check(a.history.children.length===0&&a.counts().historyReads===1,'stale tenant result cannot repaint or fetch old thread');
const sc=setup();sc.setRows(Array.from({length:8},(_,i)=>row('long'+i,'Mensaje QA '+i,'incoming','received')));await ready(sc);sc.history.scrollTop=40;await type(sc,'Scroll QA');const sa=sc.form().emit('submit');await flush();check(sc.history.scrollTop===40,'pending bubble does not jump a scrolled-up history');sc.setRows([...sc.rows(),row('sc-new','Scroll QA')]);sc.resolve({outcome:'ACCEPTED_RECORDED'});await sa;await flush();check(sc.history.scrollTop===40,'targeted confirmed history preserves scroll position');
const deny=setup();await ready(deny);await type(deny,'Permiso QA');const da=deny.form().emit('submit');await flush();deny.setFail('42501');deny.resolve({outcome:'ACCEPTED_RECORDED'});await da;await flush();check(deny.history.children.length===0&&deny.detail.hidden,'revoked thread does not retain stale message data');
const old=setup();await ready(old);await type(old,'Viejo QA');const oa=old.form().emit('submit');await flush();old.setRows([...old.rows(),{...row('old-not-in-baseline','Viejo QA'),created_at:'2025-01-01T12:00:00Z'}]);old.resolve({outcome:'ACCEPTED_RECORDED'});await oa;await flush();check(old.history.children.some(x=>x.dataset.pendingRequest)&&old.btn().disabled,'earlier unseen matching text cannot establish receipt');
const manual=setup();await ready(manual);await type(manual,'Borrador persistente');const mf=manual.form();manual.setThreads([{id:T,display_name:'Contacto QA'}, {id:T2,display_name:'Segundo QA'},{id:'new-inbox',display_name:'Nuevo contacto QA'}]);await manual.refresh();await flush();check(manual.els.get('messenger-threads').querySelectorAll('button').length===3&&manual.form()===mf&&manual.box().value==='Borrador persistente','manual refresh discovers new thread without resetting composer or draft');
const race=setup();await ready(race);const held=race.delayList();await race.refresh();await flush();check(race.counts().listReads===2&&race.counts().historyReads===1,'manual refresh reaches delayed list RPC before old tenant history query');race.setScope({workspace:'other',user:'other',role:'recruiter',active:true});race.setThreads([]);race.panel.reset();race.panel.enter();await flush();held.resolve();await flush();check(race.els.get('messenger-threads').textContent.includes('Sin conversaciones habilitadas')&&race.history.children.length===0&&race.counts().historyReads===1,'delayed list release after tenant switch cannot repaint or read old history');
console.log('PASS '+n+' isolated synthetic chat tests; no real sends');

const indicator=setup();await ready(indicator);await type(indicator,'Borrador no se pierde');
const formBefore=indicator.form();
indicator.setThay({data:{workspace_id:W,recruiter_id:U,supported:true,states:[{conversation_id:T,state:'active'},{conversation_id:T2,state:'human_pending'}]}});
await indicator.refresh();await flush();
check(indicator.els.get('messenger-threads').textContent.includes('THAY ON')&&indicator.els.get('messenger-threads').textContent.includes('THAY OFF · seguimiento'),'actual state renders per-thread badges');
check(indicator.els.get('inbox-thay-detail').textContent==='THAY ON'&&!indicator.els.get('inbox-thay-detail').hidden,'selected header shows THAY ON');
indicator.setThay({data:{workspace_id:W,recruiter_id:U,supported:true,states:[{conversation_id:T,state:'human'}]}});
await indicator.refresh();await flush();
check(indicator.els.get('inbox-thay-detail').textContent==='THAY OFF · humano'&&indicator.form()===formBefore&&indicator.box().value==='Borrador no se pierde','human takeover flips badge without destroying draft');
indicator.setThay({data:{workspace_id:'other',recruiter_id:U,supported:true,states:[{conversation_id:T,state:'active'}]}});
await indicator.refresh();await flush();
check(indicator.els.get('inbox-thay-detail').hidden&&!indicator.els.get('messenger-threads').textContent.includes('THAY ON'),'foreign state is not rendered');
indicator.setThay({error:true});await indicator.refresh();await flush();check(indicator.els.get('inbox-thay-detail').hidden,'failed status never displays stale green');
console.log('PASS '+n+' synthetic chat/status tests');

const urgent=setup();await ready(urgent);urgent.setThay({data:{workspace_id:W,recruiter_id:U,supported:true,states:[{conversation_id:T,state:'urgent'}]}});await urgent.refresh();await flush();
check(urgent.els.get('messenger-threads').textContent.includes('URGENTE · Tomar conversación')&&!urgent.els.get('inbox-andy-assist').hidden,'urgent badge and ANDY internal suggestion shown');
await type(urgent,'Mi borrador previo');await urgent.els.get('inbox-andy-use').emit('click');await flush();check(urgent.box().value==='Mi borrador previo'&&urgent.counts().responses===0,'ANDY does not overwrite manual draft or send');
await type(urgent,'');await urgent.els.get('inbox-andy-use').emit('click');await flush();check(urgent.box().value.includes('Voy a confirmar esa información')&&urgent.counts().responses===0,'ANDY inserts editable draft but never dispatches');
urgent.setThay({data:{workspace_id:W,recruiter_id:U,supported:true,states:[{conversation_id:T,state:'human'}]}});await urgent.refresh();await flush();check(urgent.els.get('inbox-andy-assist').hidden&&urgent.box().value.includes('Voy a confirmar'),'confirmed handoff hides urgent card and preserves draft');
console.log('PASS '+n+' chat/status/ANDY synthetic tests');

const CL='c7ab2a78-08e0-4a29-8a3b-fadaf244002f';const rs=setup(CL);await ready(rs);
rs.setThay({data:{workspace_id:CL,recruiter_id:U,supported:true,states:[{conversation_id:T,state:'human'},{conversation_id:T2,state:'human'}]}});await rs.refresh();await flush();
const re=rs.els.get('inbox-thay-resume');check(!re.hidden&&!re.disabled,'show resume for selected human-held CL360 Messenger');await type(rs,'Mi borrador');await re.emit('click');check(rs.resumeCalls.length===0&&rs.box().value==='Mi borrador','draft protected before return');await type(rs,'');rs.setResumeAllowed(false);await re.emit('click');await flush();check(rs.resumeCalls.length===1&&rs.els.get('inbox-thay-detail').textContent==='THAY OFF · humano'&&!re.hidden,'denial leaves human control');rs.setResumeAllowed(true);await re.emit('click');await flush();check(rs.resumeCalls.length===2&&rs.resumeCalls.at(-1).p_workspace===CL&&rs.resumeCalls.at(-1).p_conversation===T,'resume only selected workspace/thread');check(re.hidden&&rs.els.get('inbox-thay-detail').textContent==='THAY ON'&&rs.counts().responses===0,'verified return without sending/replay');check(indicator.els.get('inbox-thay-resume').hidden,'non-CL360 scope never shows button');
console.log('PASS '+n+' synthetic including resume control');
