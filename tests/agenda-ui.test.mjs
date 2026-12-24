import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('../saas/recruiter/agenda-offers.js',import.meta.url),'utf8');
const recruiter=await readFile(new URL('../saas/recruiter/recruiter.js',import.meta.url),'utf8');
const html=await readFile(new URL('../saas/recruiter/index.html',import.meta.url),'utf8');
test('module initializes without network and accepts valid civil time, rejects invalid and DST ambiguity',()=>{
 const env={window:{},Date,Number,Intl};vm.createContext(env);vm.runInContext(source,env);
 const p=env.window.cl360AgendaOffers.parseLocal;
 if(process.env.TZ==='America/New_York')assert.equal(p('2027-11-07T01:30'),null);
 assert.equal(p('2027-02-30T10:00'),null);assert.equal(p('2027-01-04T14:00'),new Date('2027-01-04T14:00').toISOString());assert.equal(p('bad'),null);
});
test('pinned recruiter wiring preserves legacy interview API, adds optional lifecycle and versioned module',()=>{
 assert.ok(html.indexOf('agenda-offers.js?v=agenda-pilot2')<html.indexOf('recruiter.js?v=closure1'));
 for(const anchor of ["client.rpc('cl360_saas_interview_command'","client.rpc('cl360_saas_interview_history'","agendaOffers?.open(app,$('interview-panel'))","agendaOffers?.reset()","agendaReminders?.reset()","agendaOffers.setTarget(r)"])assert.ok(recruiter.includes(anchor));
 assert.doesNotMatch(source,/className='interview-card'/);
 assert.doesNotMatch(source,/service_role|fetch\(|postMessage\(|setInterval\(/);
 assert.match(source,/Registrar aceptación del candidato/);assert.match(source,/No se enviará ningún mensaje/);
});
test('initial unauthenticated #inicio and #agenda execute syncWorkbench without module TDZ',()=>{
 const decl=recruiter.match(/let agendaOffers=null,agendaReminders=null;/)?.[0];
 const start=recruiter.indexOf('const workbenchAreas='),stop=recruiter.indexOf('function showWorkbench(');
 assert.ok(decl&&recruiter.indexOf(decl)<recruiter.indexOf('syncWorkbench();\nfunction addVacancyFilters'));
 const sync=recruiter.slice(start,stop);
 for(const hash of ['#inicio','#agenda']){
  const calls=[]; const env={location:{hash},document:{querySelectorAll:()=>[]},toolbar:{close(){}},$:()=>({hidden:true,classList:{toggle(){}}}),workspaceRoles:new Map(),workspace:null,user:null,rows:[],candidateWorkbench:null,messenger:null,freelancePipeline:null,gcCampaign:null,gcLegacyWork:null,dashboard:null,thayIntake:null,vacancyCenter:null,vacancyEditor:null,gcCatalogAdmin:null,agendaOverview:{reset(){calls.push('reset');}}};
  vm.createContext(env);assert.doesNotThrow(()=>vm.runInContext(decl+sync+'syncWorkbench();',env));assert.deepEqual(calls,['reset']);
 }
});
