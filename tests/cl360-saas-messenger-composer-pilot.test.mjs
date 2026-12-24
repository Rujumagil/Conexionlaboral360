import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../saas/recruiter/messenger-composer.js',import.meta.url),'utf8');
class Node{
 constructor(tag){this.tag=tag;this.children=[];this.value='';this.hidden=false;this.disabled=false;}
 append(...nodes){this.children.push(...nodes);}
 after(node){this.sibling=node;}
 setAttribute(){}
 addEventListener(){}
}
function fixture(availability){
 const history=new Node('history'),window={};
 const s={user:'qa-actor',workspace:'qa-company'},r={id:'qa-thread'};
 vm.runInNewContext(source,{window,document:{createElement:t=>new Node(t),createElementNS:(_,t)=>new Node(t)},Date,setInterval:()=>1,clearInterval:()=>{}});
 const composer=window.cl360MessengerComposer.mount({history,context:()=>s,selected:()=>r,transport:async()=>availability,onRecorded:()=>{}});
 return {history,composer,s,r};
}
test('disabled and unauthorized accounts never show composer',async()=>{
 for(const reason of ['DISABLED','NOT_AUTHORIZED','UNAVAILABLE']){
  const f=fixture({canSend:false,reason});
  await f.composer.open(f.s,f.r);assert.equal(f.history.sibling.hidden,true);
 }
});
test('valid scoped permission reveals composer',async()=>{
 const f=fixture({canSend:true,windowClosesAt:new Date(Date.now()+60000).toISOString(),scopeClosesAt:new Date(Date.now()+30000).toISOString()});
 await f.composer.open(f.s,f.r);assert.equal(f.history.sibling.hidden,false);assert.equal(f.history.sibling.children[3].hidden,false);
 f.composer.reset();assert.equal(f.history.sibling.hidden,true);
});
test('reserved request shows warning but no form',async()=>{
 const f=fixture({canSend:false,reason:'ALREADY_RESERVED'});
 await f.composer.open(f.s,f.r);assert.equal(f.history.sibling.hidden,false);assert.equal(f.history.sibling.children[3].hidden,true);
});

test('identical authorization and window expiry render a single HH:MM:SS',async()=>{
 const e=new Date(Date.now()+23*3600000).toISOString(),f=fixture({canSend:true,windowClosesAt:e,scopeClosesAt:e});
 await f.composer.open(f.s,f.r);const timer=f.history.sibling.children[2].textContent;
 assert.match(timer,/^Ventana de respuesta de Messenger: \d{2}:\d{2}:\d{2}$/);
 assert.doesNotMatch(timer,/autorización restante/);
});
test('distinct authorization expiry uses hours, not unbounded minutes',async()=>{
 const f=fixture({canSend:true,windowClosesAt:new Date(Date.now()+23*3600000).toISOString(),scopeClosesAt:new Date(Date.now()+10*3600000).toISOString()});
 await f.composer.open(f.s,f.r);
 assert.match(f.history.sibling.children[2].textContent,/^Ventana de respuesta de Messenger: \d{2}:\d{2}:\d{2} · autorización restante: \d{2}:\d{2}:\d{2}$/);
});

// Header window uses the existing server availability, never local message inference.
class E{constructor(){this.children=[];this.dataset={};this.attrs={};this.listeners={};this.value='';this.hidden=false;}append(...v){this.children.push(...v)}after(n){this.next=n}setAttribute(k,v){this.attrs[k]=v}addEventListener(k,v){this.listeners[k]=v}}
function headerFixture(){
 let now=Date.UTC(2026,11,24,12),onTick=null,ctx={user:'a',workspace:'w'},row={id:'t'},response,sendCalls=0;
 class FakeDate extends Date{static now(){return now}}
 const window={},badge=new E(),history=new E();
 vm.runInNewContext(source,{window,document:{createElement:()=>new E(),createElementNS:()=>new E()},Date:FakeDate,setInterval:f=>{onTick=f;return 1},clearInterval:()=>{onTick=null},crypto:{randomUUID:()=> 'qa'}});
 const h=window.cl360MessengerComposer.mount({history,windowBadge:badge,context:()=>ctx,selected:()=>row,transport:async(action)=>{if(action==='send'){sendCalls++;return {outcome:'DELIVERY_UNCONFIRMED'}}return response},onRecorded(){}});
 const available=(w,s=w)=>({canSend:true,windowClosesAt:new Date(now+w).toISOString(),scopeClosesAt:new Date(now+s).toISOString(),operatorMode:'OFFICIAL_STAFF'});
 return {badge,history,h,available,set response(r){response=r},get sendCalls(){return sendCalls},open:()=>h.open(ctx,row),advance:ms=>{now+=ms;onTick?.()},switch:()=>{ctx={user:'b',workspace:'other'};row={id:'new'}},get timer(){return history.next.children[2]},get box(){return history.next.children[3].children[1]}};
}
test('verified 24-hour countdown beside the name, no duplicate when same scope',async()=>{const f=headerFixture();f.response=f.available(23*3600000);await f.open();assert.equal(f.badge.dataset.windowState,'active');assert.equal(f.badge.textContent,'⏱ 23:00:00');assert.equal(f.timer.hidden,true);assert.equal(f.box.disabled,false);f.advance(22.5*3600000);assert.equal(f.badge.dataset.windowState,'warning');assert.equal(f.badge.textContent,'⏱ 00:30:00');f.advance(30*60000);assert.equal(f.badge.dataset.windowState,'closed');assert.equal(f.badge.textContent,'Ventana cerrada');assert.equal(f.box.disabled,true);assert.equal(f.sendCalls,0);});
test('independent scope expiry is visible and cannot be confused with remaining Messenger time',async()=>{const f=headerFixture();f.response=f.available(23*3600000,10*60000);await f.open();assert.equal(f.badge.dataset.windowState,'warning');assert.match(f.badge.title,/Permiso restante: 00:10:00/);assert.equal(f.timer.hidden,false);f.advance(10*60000);assert.equal(f.badge.textContent,'Permiso vencido');assert.equal(f.box.disabled,true);});
test('denied, blocked or malformed server result cannot advertise remaining time',async()=>{for(const r of [{canSend:false,reason:'NOT_AUTHORIZED'},{canSend:false,reason:'ALREADY_RESERVED'},{canSend:true,windowClosesAt:'n/a',scopeClosesAt:'n/a'}]){const f=headerFixture();f.response=r;await f.open();assert.equal(f.badge.dataset.windowState,'blocked');assert.doesNotMatch(f.badge.textContent,/\d\d:\d\d:\d\d/);assert.equal(f.box.disabled,true);}});
test('changing tenant clears the previous countdown and ignores late server result',async()=>{const f=headerFixture();let release;f.response=new Promise(r=>release=r);const opening=f.open();assert.equal(f.badge.dataset.windowState,'checking');f.switch();f.h.reset();f.response={canSend:false,reason:'NOT_AUTHORIZED'};await f.open();release(f.available(23*3600000));await opening;assert.equal(f.badge.dataset.windowState,'blocked');f.h.reset();assert.equal(f.badge.hidden,true);assert.equal(f.badge.textContent,'');});
test('uncertain transport never displays an available send status or retries',async()=>{const f=headerFixture();f.response=f.available(23*3600000);await f.open();f.box.value='QA';f.box.listeners.input();const form=f.history.next.children[3];await form.listeners.submit({preventDefault(){}});await form.listeners.submit({preventDefault(){}});assert.equal(f.badge.dataset.windowState,'blocked');assert.equal(f.box.disabled,true);assert.equal(f.sendCalls,1);});

test('mobile send icon preserves the original accessible action name',async()=>{const f=headerFixture();f.response=f.available(3600000);await f.open();const button=f.history.next.children[3].children[2];assert.equal(button.attrs['aria-label'],'Enviar respuesta');assert.equal(button.children[0].textContent,'Enviar respuesta');assert.equal(button.children[1].attrs['aria-hidden'],'true');});
