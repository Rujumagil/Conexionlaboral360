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
 async emit(k){for(const f of this.handlers[k]??[])await f({preventDefault(){}})}focus(){}scrollIntoView(){}
 get scrollHeight(){return this.children.length*40}
}
const ids=['inbox-layout','inbox-label-filter','inbox-label-editor','inbox-label-save','inbox-label-status','inbox-link','messenger-threads','messenger-history','messenger-detail','messenger-application','messenger-confirm','messenger-status','messenger-detail-status','inbox-empty','inbox-avatar','messenger-contact','messenger-link-state','messenger-search','inbox-channel-state','inbox-back','messenger-refresh','messenger-link','messenger-unlink','messenger-open-candidate'];
const flush=async()=>{for(let i=0;i<12;i++)await Promise.resolve()};
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}};
const file=n=>fs.readFileSync(new URL('../saas/recruiter/'+n,import.meta.url),'utf8');
const W='10000000-0000-0000-0000-000000000001',U='20000000-0000-0000-0000-000000000001',T='30000000-0000-0000-0000-000000000001',T2='30000000-0000-0000-0000-000000000002';
const row=(id,body,direction='outgoing',status='sent')=>({id,direction,body,status,created_at:'2026-01-01T12:00:00Z'});
function setup(){
 const els=new Map(ids.map(id=>[id,new El(id==='messenger-history'?'ul':['inbox-label-filter','inbox-label-editor','messenger-application'].includes(id)?'select':'div')]));
 els.get('inbox-label-filter').value='all';els.get('inbox-link').append(new El('summary'));const detail=els.get('messenger-detail');detail.append(els.get('messenger-history'));
 const win={matchMedia:()=>({matches:false})};
 const document={getElementById:id=>els.get(id),createElement:t=>new El(t),querySelectorAll:()=>[]};
 function Option(name,value){const e=new El('option',name);e.value=value;return e;}
 const v={window:win,document,Option,crypto:{randomUUID},setInterval:()=>1,clearInterval:()=>{},Date,Intl,console};vm.createContext(v);vm.runInContext(file('messenger.js'),v);
 let ctx={workspace:W,user:U,role:'recruiter',active:true},responses=0,listReads=0,historyReads=0,linkReads=0,fail=false,permission=true,send=deferred();
 let rows=[row('before','Respuesta QA'),row('in','Pregunta QA','incoming','received')];let threads=[{id:T,display_name:'Candidato sintético',last_message_at:'2026-01-01T12:00:00Z',last_message_preview:'Pregunta QA'},{id:T2,display_name:'Segundo sintético',last_message_preview:'QA'}];
 const rpc=async(name,args)=>{if(name==='cl360_saas_messenger_my_inbox'){if(!args.p_conversation){listReads++;return {data:threads}}historyReads++;if(fail)return {error:{code:fail}};return {data:rows.slice()};}
 if(name==='cl360_saas_my_conversation_labels')return {data:{workspace_id:ctx.workspace,recruiter_id:ctx.user,channel:'messenger',labels:[]}};
 if(name==='cl360_saas_messenger_application_link'){linkReads++;return {data:{application_id:null}};}throw Error(name);};
 const transport=async(action,args)=>{if(action==='availability')return {canSend:permission,windowClosesAt:new Date(Date.now()+3600000).toISOString(),scopeClosesAt:new Date(Date.now()+3600000).toISOString(),operatorMode:'GC_STAFF'};responses++;return send.promise};
 const panel=win.cl360SaasMessenger.mount(()=>ctx,rpc,()=>[],()=>{},transport,()=>{});panel.enter();
 return {els,detail,panel,rows:()=>rows,setRows:r=>rows=r,setFail:v=>fail=v,setScope:r=>ctx=r,setPermission:v=>permission=v,newSend:()=>send=deferred(),resolve:x=>send.resolve(x),counts:()=>({responses,listReads,historyReads,linkReads}),history:els.get('messenger-history'),open:i=>els.get('messenger-threads').querySelectorAll('button')[i].emit('click'),form:()=>detail.querySelector('form'),box:()=>detail.querySelector('textarea'),btn:()=>detail.querySelector('button'),refresh:()=>els.get('messenger-refresh').emit('click')};
}
const s=setup();const ok=await s.panel.openById(T);await flush();assert.equal(ok,true);assert.equal(s.counts().listReads,1);assert.equal(s.counts().historyReads,1);assert.equal(await s.panel.openById('not-authorized'),false);assert.equal(s.counts().historyReads,1);s.setScope({workspace:'other',user:'other',role:'viewer',active:true});assert.equal(await s.panel.openById(T),false);assert.equal(s.counts().historyReads,1);console.log('PASS deep-link waits for exact authorized list, unknown/unauthorized IDs never query history');