import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const src=readFileSync(new URL('../saas/recruiter/web-attention.js',import.meta.url),'utf8');
const window={};runInNewContext(src,{window,Date,Map,Set,Number,Array,Object,Math,Error});
const {age,summarize,routes}=window.cl360WebAttention;
const timestamp='2026-12-31T12:00:00Z',now=Date.parse(timestamp),at=h=>new Date(now-h*3600000).toISOString();
const catalog=[{id:'et1',code:'SPCE-VAC-020',title:'Auxiliar',location:'CDMX'},{id:'cn1',code:'CL-CN-CL-103',title:'Limpieza',location:'Zumpango'},{id:'cn2',code:'CL-CN-CL-104',title:'Becario',location:'Zumpango'},{id:'foreign',code:'GC-01',title:'Guardia'}];
const row=(id,pending,overdue,oldest_at)=>({vacancy_id:id,pending,overdue,oldest_at});
test('portfolio-specific totals, deduplicated overlaps, oldest urgent first',()=>{
 const x=summarize([{route:routes[0],data:[row('et1',2,1,at(25)),row('cn1',50,10,at(48))]},{route:routes[1],data:[row('cn1',3,2,at(50)),row('cn2',1,0,at(2)),row('foreign',100,100,at(72))]}],catalog,now);
 assert.equal(x.total,6);assert.equal(x.overdue,3);
 assert.equal(x.entries.map(r=>r.id).join(','),'cn1,et1,cn2');
 assert.equal(Object.keys(x.entries[0]).sort().join(','),'code,id,location,oldest,overdue,pending,title');
});
test('older or invalid response cannot invent an overdue count',()=>{
 const x=summarize([{route:routes[0],data:[{vacancy_id:'et1',pending:2}]}],catalog,now);
 assert.equal(x.total,2);assert.equal(x.overdue,null);
 assert.equal(age('bad',now).known,false);assert.equal(age(at(24),now).urgent,true);assert.equal(age(at(23),now).urgent,false);
 assert.throws(()=>summarize([{route:routes[0],data:[row('et1',1,0,at(1)),row('et1',1,0,at(1))]}],catalog,now));
 assert.throws(()=>summarize([{route:routes[0],error:'denied',data:[]}],catalog,now));
});
test('main module resets on workspace switch and uses only authorized aggregate RPCs',()=>{
 const html=readFileSync(new URL('../saas/recruiter/index.html',import.meta.url),'utf8'),app=readFileSync(new URL('../saas/recruiter/recruiter.js',import.meta.url),'utf8');
 assert.match(html,/id="web-attention-home"/);
 assert.match(html,/web-attention\.js\?v=1" defer/);
 assert.match(app,/webAttention\?\.reset\(\)/);
 assert.match(app,/refreshWebAttention\(\)/);
 assert.match(src,/cl360_saas_mfa_status/);
 assert.doesNotMatch(src,/\.insert\(|\.update\(|\.delete\(|fetch\(|localStorage|sessionStorage/);
});
