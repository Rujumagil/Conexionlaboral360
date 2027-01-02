import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const base='https://conexionlaboral360.app/vacantes/postular/?vacante=CL-101';
const listing={ref:'CL-101',title:'Chofer prueba',location:'Zona QA',area:'Logística',shift:'Turno QA',requirements:'Primaria; licencia E vigente',duties:'Reparto QA',contact_ready:true};
class Element{
 constructor(){this.children=[];this.events={};this.hidden=false;this.disabled=false;this.value='';this.textContent='';this.dataset={};this.classList={toggle(){},add(){}};}
 addEventListener(event,cb){this.events[event]=cb;}
 append(...nodes){this.children.push(...nodes);}
 replaceChildren(){this.children=[];}
 get firstElementChild(){return {remove:()=>this.children.shift()};}
}
const delay=()=>new Promise(r=>setImmediate(r));
async function fixture({ready=true,responses=[202],ref='CL-101'}={}){
 const html=readFileSync(new URL('../vacantes/postular/index.html',import.meta.url),'utf8'),nodes=new Map();
 for(const [,id] of html.matchAll(/\bid="([^"]+)"/g))nodes.set(id,new Element());
 const $=id=>{assert(nodes.has(id),id);return nodes.get(id)};
 const posts=[],mock=async(url,init={})=>{
 if(url.endsWith('cl360_conectalen_board_listings'))return Response.json([{...listing,ref}]);
 if(url.endsWith('cl360_conectalen_web_ready'))return Response.json(ready?[ref]:[]);
 assert(url.endsWith('cl360-candidate-tracking'),url);posts.push(JSON.parse(init.body));let code=responses.shift()||202;return Response.json({ok:code===202,tracking:code===202},{status:code});};
 globalThis.document={getElementById:$,createElement:()=>new Element(),createTextNode:text=>text};
 globalThis.location={href:base.replace('CL-101',ref)};globalThis.window={matchMedia:()=>({matches:false})};globalThis.fetch=mock;
 await import('../vacantes/postular/postular.mjs?test='+crypto.randomUUID());await delay();await delay();
 const answer=async value=>{$('answer').value=value;$('composer').events.submit({preventDefault(){}});await delay();};
 const choice=async value=>{const b=$('options').children.find(x=>x.dataset.choice===value);assert(b,'Option '+value+' missing');b.events.click();await delay();};
 const history=()=>JSON.stringify($('history').children);
 return {$,posts,answer,choice,history};
}
test('actual production module: seven turns, FAQs, consent, one-name/phone turn, no PII in conversation, safe retry',async()=>{
 const f=await fixture({responses:[503,202]});
 assert.match(f.history(),/Soy THAY/);assert.match(f.$('progress').textContent,/Pregunta 1/);assert.equal(f.$('progress-bar').value,0);assert.equal(f.$('progress-bar').max,11);assert.equal(f.$('status').dataset.ready,'true');
 await f.answer('¿Cuánto es el sueldo?');assert.match(f.history(),/confirmará el sueldo/);assert.match(f.$('progress').textContent,/Pregunta 1/);
 await f.answer('sí pero no puedo');assert.match(f.$('progress').textContent,/Pregunta 1/);
 await f.answer('Sí, puedo llegar');await f.answer('No tengo experiencia');
 for(const v of ['confirmar','revisar','si','revisar','preparar'])await f.choice(v);
 assert.equal(f.$('composer').hidden,true);assert.equal(f.posts.length,0);assert.equal(f.$('progress-bar').value,7);
 await f.choice('accept');assert.equal(f.$('answer').autocomplete,'name');await f.answer('Persona QA');assert.equal(f.$('answer').type,'tel');
 await f.answer('0000000000');assert.equal(f.posts.length,0);assert(!f.history().includes('Persona QA'));assert(!f.history().includes('0000000000'));
 await f.choice('submit');assert.equal(f.posts.length,1);assert.match(f.history(),/reintentar/);await f.choice('retry');
 assert.equal(f.posts.length,2);assert.deepEqual(f.posts[0],f.posts[1]);assert.deepEqual(f.posts[0].screening,{traslado:'si',experiencia:'no',disponibilidad:'confirmar',estudios:'revisar',licencia:'si',documentacion:'revisar',cv:'preparar'});
 assert.equal(f.posts[0].consent,true);assert.equal(f.posts[0].ref,'CL-101');assert(!JSON.stringify(f.posts).includes('sueldo'));assert(!('workspace_id' in f.posts[0]));assert.match(f.history(),/postulación fue recibida/);assert.equal(f.$('progress-bar').value,11);assert.equal(f.$('status').dataset.ready,'false');
});
test('consent refusal, restart, and closed vacancy never submit',async()=>{
 const f=await fixture();for(const v of ['si','no','confirmar','revisar','revisar','revisar','preparar'])await f.choice(v);
 await f.choice('decline');assert.equal(f.posts.length,0);assert.match(f.history(),/No se ha registrado/);
 const off=await fixture({ready:false});assert.match(off.$('status').textContent,/no está disponible/);assert.equal(off.posts.length,0);
});
test('400 correction and 409 closure; no retries without user',async()=>{
 const f=await fixture({responses:[400,409]});for(const v of ['si','no','confirmar','revisar','revisar','revisar','preparar'])await f.choice(v);
 await f.choice('accept');await f.answer('Persona QA');await f.answer('0000000000');await f.choice('submit');assert.equal(f.posts.length,1);
 assert.equal(f.$('answer').autocomplete,'name');await f.answer('Persona QA');await f.answer('0000000001');await f.choice('submit');assert.equal(f.posts.length,2);
 assert.notEqual(f.posts[0].requestId,f.posts[1].requestId);assert.match(f.history(),/ya no recibe postulaciones/);
});

test('correct previous answer, review summary, reopen screening without posting or retaining contact',async()=>{
 const f=await fixture();await f.choice('si');await f.choice('si');assert.match(f.$('progress').textContent,/Pregunta 3/);
 f.$('previous').events.click();assert.match(f.$('progress').textContent,/Pregunta 2/);await f.choice('no');
 for(const v of ['disponible','si','si','completa','preparar'])await f.choice(v);
 assert.match(f.$('progress').textContent,/Autorización/);f.$('previous').events.click();assert.match(f.$('progress').textContent,/Pregunta 7/);
 await f.choice('si');await f.choice('accept');await f.answer('Persona QA');await f.answer('0000000000');
 assert.match(f.history(),/Aún no/);assert.match(f.history(),/Sí, lo tengo/);assert.equal(f.posts.length,0);
 await f.choice('edit_questions');assert.match(f.$('progress').textContent,/Pregunta 1/);assert.equal(f.posts.length,0);
 for(const v of ['si','si','disponible','si','si','completa','si'])await f.choice(v);
 await f.choice('accept');await f.answer('Persona QA');await f.answer('0000000001');await f.choice('submit');assert.equal(f.posts.length,1);
 assert.equal(f.posts[0].phone,'0000000001');assert.equal(f.posts[0].screening.experiencia,'si');assert.equal(f.$('candidate-next').hidden,false);
});

test('each Apodaca reference opens conversational intake with no driver-license prompt and no submission before consent',async()=>{for(const ref of ['CL-142','CL-143','CL-144']){const f=await fixture({ref});assert.equal(f.$('status').dataset.ready,'true');assert.match(f.history(),/Soy THAY/);assert.equal(f.$('progress-bar').max,10);assert.equal(f.posts.length,0);for(const v of ['si','si','disponible','si','completa','si'])await f.choice(v);assert.equal(f.posts.length,0);await f.choice('accept');await f.answer('Persona QA');await f.answer('0000000000');await f.choice('submit');assert.equal(f.posts.length,1);assert.equal(f.posts[0].ref,ref);assert.equal(f.posts[0].screening.licencia,'no_aplica');assert.equal(f.posts[0].consent,true);assert.match(f.history(),/postulación fue recibida/);const closed=await fixture({ref,ready:false});assert.match(closed.$('status').textContent,/no está disponible/);assert.equal(closed.posts.length,0)}const unknown=await fixture({ref:'CL-145'});assert.match(unknown.$('status').textContent,/Referencia no válida/);assert.equal(unknown.posts.length,0)});
