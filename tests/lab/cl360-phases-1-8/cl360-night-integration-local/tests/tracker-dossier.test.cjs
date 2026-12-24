const assert=require('node:assert/strict');
const t=require('../saas/recruiter/candidate-tracker.js');
const w='11111111-1111-4111-8111-111111111111', app='22222222-2222-4222-8222-222222222222',a={id:app,stage:'new',version:1};
const base={history:[{version:1,before_stage:null,after_stage:'new',occurred_at:'2026-12-23T01:00:00Z'}],intake:{application_id:app,sources:[]},interviews:{workspace_id:w,application_id:app,total:0,interviews:[]}};
const f=d=>t.derive(a,w,{...base,dossier:d}).steps.find(s=>s.id==='dossier');
const empty={workspace_id:w,application_id:app,profileRevision:null,requiredCount:0,humanConfirmedCount:0,outstandingCount:0,documentationComplete:false,items:[]};
const good={...empty,profileRevision:1,requiredCount:1,humanConfirmedCount:1,outstandingCount:0,documentationComplete:true,items:[{key:'experience',state:'human_confirmed'}]};
assert.equal(f(empty).state,'pending');console.log('PASS empty checklist not green');
assert.equal(f(good).state,'verified');console.log('PASS verified checklist green');
assert.equal(f({...good,application_id:w}).state,'review');console.log('PASS wrong application review');
assert.equal(f({...good,items:[{key:'experience',state:'declared_yes'}]}).state,'review');console.log('PASS claimed confirmed with no evidence rejected');
assert.equal(f({...good,humanConfirmedCount:0,outstandingCount:1,documentationComplete:false,items:[{key:'experience',state:'declared_unclear'}]}).state,'review');console.log('PASS ambiguity review');
assert.equal(f(null).state,'review');console.log('PASS unavailable dossier review');
assert.equal(t.derive(a,w,{...base,dossier:good}).steps.find(s=>s.id==='preinterview').state,'pending');console.log('PASS no inference of preinterview from dossier');
console.log('TOTAL 7 PASS')
