import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {createHash} from 'node:crypto';import {mountGuided,NOTICE_DIGEST} from '../vacantes/eterni/guided-interview.mjs';import {steps,classify} from '../vacantes/eterni/dialogo.mjs';
function harness(initial){
 const nodes=new Map(),messages=[],requests=[],writes=[];
 class Node{
  constructor(){this.children=[];this.listeners={};this.hidden=false;this.disabled=false;this.textContent='';this.value='';}
  addEventListener(key,cb){(this.listeners[key]??=[]).push(cb)}
  append(el){this.children.push(el)} replaceChildren(){this.children=[]}
  reset(){this.resetCalled=true} async fire(type){for(const cb of this.listeners[type]||[])await cb({preventDefault(){}});await new Promise(r=>setImmediate(r));}
 }
 const doc={getElementById(id){if(!nodes.has(id))nodes.set(id,new Node());return nodes.get(id)},createElement(){return new Node()}};
 const storage={getItem(){return initial??null},setItem(k,v){writes.push([k,v])},removeItem(k){writes.push([k,null])}};
 let revision=1,status='orientation',question=null;const token='a'.repeat(64),invite='b'.repeat(64);
 const mock=async b=>{requests.push(b);if(b.action==='guided_begin')return {status:200,data:{ok:true,status,revision,ref:'ET-067',expiresAt:'2026-12-24T12:00:00Z',noticeVersion:'eterni-freelance-interview-v2',noticeDigest:NOTICE_DIGEST,question,token}};
 if(b.op==='begin'){status='consent_pending';revision++}if(b.op==='consent_accept'){status='questions';question='traslado';revision++}if(b.op==='answer'){question='experiencia';revision++}if(b.op==='withdraw'){status='withdrawn';question=null;revision++}
 return {status:200,data:{ok:true,status,revision,ref:'ET-067',expiresAt:'2026-12-24T12:00:00Z',noticeVersion:'eterni-freelance-interview-v2',noticeDigest:NOTICE_DIGEST,question}}};
 const run=()=>mountGuided({job:{reference:'ET-067',roleType:'logistica',name:'Prueba',zone:'Zona QA',state:'QA',activities:[]},api:mock,say:(role,msg)=>messages.push([role,msg]),steps,classify,doc,storage,invite});
 const $=doc.getElementById, click=async label=>{const btn=$('options').children.find(n=>n.textContent===label);assert(btn,label);await btn.fire('click')};
 return {run,$,click,messages,requests,writes,token,invite};
}
test('invitation pilot UI records no answers until consent and sends only exact options',async()=>{const h=harness();await h.run();assert.equal(h.requests.length,1);assert.equal(h.requests[0].invite,h.invite);assert.equal(h.requests[0].noticeDigest,NOTICE_DIGEST);assert.deepEqual(h.writes,[['cl360.guided.v2.ET-067',h.token]]);assert(h.$('contact').hidden);await h.click('Quiero postularme');assert.equal(h.requests.at(-1).op,'begin');assert.equal(h.$('consent-panel').hidden,false);assert.equal(h.$('guided-privacy').hidden,false);assert(h.$('contact').hidden);h.$('consent').checked=true;await h.$('consent').fire('change');assert.equal(h.requests.at(-1).op,'consent_accept');assert.equal(h.requests.at(-1).noticeDigest,NOTICE_DIGEST);assert(h.$('contact').hidden);await h.click('Sí, puedo trasladarme');assert.equal(h.requests.at(-1).question,'traslado');assert.equal(h.requests.at(-1).value,'si');assert(h.$('contact').hidden);assert(!JSON.stringify(h.writes).includes(h.invite));});
test('withdraw leaves no contact data and removes sessionStorage token',async()=>{const h=harness();await h.run();await h.click('Retirar autorización / salir');assert.equal(h.requests.at(-1).op,'withdraw');assert.deepEqual(h.writes.at(-1),['cl360.guided.v2.ET-067',null]);assert(h.$('contact').hidden);});
test('resumption reads stored opaque token without invitation or repeat submission',async()=>{const h=harness('d'.repeat(64));await h.run();assert.equal(h.requests[0].op,'read');assert.equal(h.requests[0].token,'d'.repeat(64));assert(!('invite'in h.requests[0]));});
test('versioned notice digest matches actual artifact and no medical interview field',()=>{assert.equal(createHash('sha256').update(readFileSync(new URL('../vacantes/eterni/aviso-preentrevista.html',import.meta.url))).digest('hex'),NOTICE_DIGEST);const q=steps({roleType:'logistica',zone:'x',name:'x'});assert(!q.some(x=>/médic|salud|pensión|edad/i.test(x.question)));});
