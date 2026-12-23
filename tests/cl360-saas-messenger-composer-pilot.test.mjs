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
 vm.runInNewContext(source,{window,document:{createElement:t=>new Node(t)},Date,setInterval:()=>1,clearInterval:()=>{}});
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