import {readFileSync} from 'node:fs';import vm from 'node:vm';import assert from 'node:assert/strict';
const src=readFileSync(new URL('../frontend/candidate/recruiter.js',import.meta.url),'utf8');
const map=src.match(/const webVacancies=Object.freeze\([^\n]+\);/)[0];
const fn=src.slice(src.indexOf('async function loadQualQueue'),src.indexOf('function resetThay'));
const pending=src.slice(src.indexOf('async function readEterniPending'),src.indexOf('async function readThay'));
class E{constructor(tag){this.tag=tag;this.children=[];this.textContent='';this.disabled=false;}append(...xs){this.children.push(...xs)}replaceChildren(...xs){this.children=xs}setAttribute(){}}
const w='workspace',u='actor',v='vacancy', rid='receipt';
let calls=[],msg=[],snapshotCount=0;
let result={data:{application_id:'application',created:true}},requestPending=[{vacancy_id:v,source:'web_freelance',pending:1}];
const els={'thay-vacancy':{value:v,options:[{value:v,textContent:''}]}};
const context={vacancies:[{id:v,code:'SPCE-VAC-067',title:'Synthetic vacancy',location:'Synthetic zone'}],workspace:w,user:u,thaySeq:1,qualQueue:new E('div'),webPending:new E('p'),$:k=>els[k],document:{createElement:t=>new E(t)},client:{rpc:async(name,args)=>{calls.push({name,args});if(name.endsWith('_my'))return {data:[{id:rid,taken:false,name:'Synthetic',screening:{traslado:'si'}}]};if(name.endsWith('_pending'))return {data:requestPending};return result}},snapshot:async()=>{snapshotCount++},msg:t=>msg.push(t),console,Map,Object,Number,Array};
vm.createContext(context);vm.runInContext(map+'\n'+fn+'\n'+pending,context);
async function render(){await context.loadQualQueue(1,w,u,v);return context.qualQueue.children[2].children[0].children.find(x=>x.tag==='button')}
let passes=0;function ok(name){passes++;console.log('PASS',name)}
let button=await render();await button.onclick();assert.equal(calls.at(-1).name,'cl360_saas_central_intake_take');assert.deepEqual(JSON.parse(JSON.stringify(calls.at(-1).args)),{p_workspace:w,p_source:'web_freelance',p_vacancy:v,p_receipt:rid,p_confirm:true});assert.equal(snapshotCount,1);ok('central RPC used by existing explicit button');
assert.equal(button.disabled,true);let before=calls.length;await button.onclick();assert.equal(calls.length,before);ok('double click blocked during acceptance');
result={error:{message:'intake_identity_review_required'}};button=await render();await button.onclick();assert.equal(button.textContent,'Revisión de identidad');assert.equal(button.disabled,true);assert.equal(snapshotCount,1);ok('identity collision shown, no retry or false success');
result={error:{message:'internal'}};button=await render();await button.onclick();assert.equal(button.disabled,false);assert.equal(snapshotCount,1);ok('unknown failure no success or fallback');
result={data:{application_id:'application',created:false}};button=await render();context.user='other';before=calls.length;await button.onclick();assert.equal(calls.length,before);context.user=u;ok('stale account cannot submit');
await context.readEterniPending(1,w,u);assert.equal(context.webPending.textContent,'Postulaciones web pendientes por tomar: 1');assert.equal(calls.at(-1).name,'cl360_saas_central_intake_pending');ok('central pending counters');
requestPending=[{vacancy_id:v,source:'other',pending:1}];await context.readEterniPending(1,w,u);assert.equal(context.webPending.textContent,'Total web no disponible.');ok('invalid source response fails closed');
console.log('TOTAL',passes,'PASS');
