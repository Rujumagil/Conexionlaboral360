const {test}=require('node:test'),assert=require('node:assert/strict'),{derive}=require('../saas/recruiter/candidate-tracker.js');
const w='10000000-0000-4000-8000-000000000001',id='10000000-0000-4000-8000-000000000002',a={id,stage:'new',version:1};
const state=x=>derive(a,w,{preinterview:x}).steps.find(s=>s.id==='preinterview').state;
test('exact completed receipt marks preinterview green, not hiring',()=>{const f={application_id:id,preinterview:{notice_version:'eterni-freelance-interview-v2',completed_at:'2026-01-01T12:00:00Z'}};assert.equal(state(f),'verified');assert.equal(derive(a,w,{preinterview:f}).steps.find(s=>s.id==='hired').state,'pending')});
test('legacy, revoked and wrong application remain pending',()=>{assert.equal(state(null),'pending');assert.equal(state({application_id:id,preinterview:null}),'pending');assert.equal(state({application_id:w,preinterview:{notice_version:'eterni-freelance-interview-v2',completed_at:'2026-01-01T12:00:00Z'}}),'pending')});
