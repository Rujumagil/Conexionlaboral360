import test from 'node:test';
import assert from 'node:assert/strict';
import {knowledgeCoverage,coreTopics,findKnowledgeDuplicate,parseKnowledgePackage} from '../saas/andy/studio-knowledge.mjs';
const W='00000000-0000-4000-8000-000000000001',V=[{code:'QA-001',title:'Prueba'},{code:'QA-002',title:'Prueba dos'}];
const p={vacancy_code:'QA-001',topic:'horarios',question:'¿Cuál es el horario?',answer:'De lunes a viernes.'};
const item=(x=p,state='approved',kind='knowledge')=>({payload:x,state,kind});
const data=(items=[])=>({workspace_id:W,items,vacancies:V});
const pkg=(items=[p],workspace_id=W)=>JSON.stringify({items,workspace_id});
test('four topics per active visible vacancy; no knowledge does not claim readiness',()=>{
 const d=knowledgeCoverage(data());assert.equal(d.rows.length,2);assert.equal(d.rows[0].topics.length,4);assert.ok(d.rows.every(v=>v.topics.every(t=>t.state==='missing')));
});
test('approved scoped information never covers other vacancy; general information applies to both',()=>{
 const d=knowledgeCoverage(data([item(),item({...p,vacancy_code:'',topic:'zona',question:'¿Cuál es la ubicación?'})]));
 assert.equal(d.rows[0].topics.find(x=>x.topic==='horarios').state,'approved');
 assert.equal(d.rows[1].topics.find(x=>x.topic==='horarios').state,'missing');
 assert.ok(d.rows.every(v=>v.topics.find(x=>x.topic==='zona').state==='general'));
});
test('pending draft/review, withdrawn, vacancy payload, unknown scope are not approved',()=>{
 const d=knowledgeCoverage(data([item(p,'draft'),item({...p,topic:'zona'},'review'),item({...p,topic:'prestaciones'},'withdrawn'),item({...p,topic:'funciones'},'approved','vacancy'),item({...p,vacancy_code:'QA-003'},'approved')]));
 assert.deepEqual(d.rows[0].topics.map(x=>x.state),['missing','pending','pending','missing']);
 assert.ok(d.rows[1].topics.every(x=>x.state==='missing'));
});
test('limit warning prevents a 200-item view from promising a complete inventory',()=>assert.equal(knowledgeCoverage(data(Array.from({length:200},()=>item()))).limited,true));
test('8 vacancies with one approved response for each four core topics',()=>{
 const vacancies=Array.from({length:8},(_,n)=>({code:'QA-'+n,title:'Prueba '+n}));
 const items=vacancies.flatMap(v=>coreTopics.map(t=>item({vacancy_code:v.code,topic:t.topic,question:t.question,answer:'Respuesta institucional.'})));
 const d=knowledgeCoverage({vacancies,items});assert.equal(items.length,32);assert.ok(d.rows.every(v=>v.topics.every(t=>t.state==='approved'&&t.approved===1)));
});
test('packages must be exact selected workspace, no covert extra fields or scope switching',()=>{
 assert.throws(()=>parseKnowledgePackage(pkg([p],'other'),data()));
 assert.throws(()=>parseKnowledgePackage(JSON.stringify({workspace_id:W,items:[p],approved:true}),data()));
 assert.throws(()=>parseKnowledgePackage(pkg([{...p,vacancy_code:'QA-999'}]),data()));
});
test('imports only permitted institutional fields and no personal phone, candidate IDs or attachment field',()=>{
 assert.throws(()=>parseKnowledgePackage(pkg([{...p,answer:'Llama al 3312345678'}]),data()));
 assert.throws(()=>parseKnowledgePackage(pkg([{...p,answer:'Pide el NSS'}]),data()));
 assert.throws(()=>parseKnowledgePackage(pkg([{...p,attachment:'cv.pdf'}]),data()));
 assert.throws(()=>parseKnowledgePackage(pkg([{...p,answer:123}]),data()));
});
test('valid package parsed but not stored; preserves explicit general vs vacancy scope',()=>{
 const raw=pkg([p,{...p,vacancy_code:''}]);const original=data();
 assert.deepEqual(parseKnowledgePackage(raw,original),[p,{...p,vacancy_code:''}]);assert.deepEqual(original.items,[]);
});
test('bound size, entries and malformed JSON',()=>{
 assert.throws(()=>parseKnowledgePackage(' '.repeat(65537),data()));
 assert.throws(()=>parseKnowledgePackage(pkg([]),data()));
 assert.throws(()=>parseKnowledgePackage(pkg(Array.from({length:31},()=>p)),data()));
 assert.throws(()=>parseKnowledgePackage('not JSON',data()));
});
test('normalizes duplicate questions without merging scopes; blocks both pending and approved',()=>{
 assert.throws(()=>parseKnowledgePackage(pkg([p,{...p,question:'CUAL ES EL HORARIO?'}]),data()));
 assert.ok(findKnowledgeDuplicate({...p,question:'CUAL ES EL HORARIO?'},[item(p,'review')]));
 assert.ok(findKnowledgeDuplicate(p,[item({...p,answer:undefined},'draft')]));
 assert.equal(findKnowledgeDuplicate({...p,vacancy_code:'QA-002'},[item()]),null);
 assert.equal(findKnowledgeDuplicate(p,[item(p,'withdrawn')]),null);
});
