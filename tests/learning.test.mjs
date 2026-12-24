import test from 'node:test';
import assert from 'node:assert/strict';
import {proposeKnowledge,reviewKnowledge} from '../src/andy-supervised-learning.mjs';
const id=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');
const recruiter={actorId:id(1),workspaceId:id(2),role:'recruiter',active:true};
const supervisor={actorId:id(3),workspaceId:id(2),role:'supervisor',active:true};
const vacancy={vacancyId:id(4),workspaceId:id(2),revision:7,active:true};
const input={proposalId:id(5),topic:'workPattern',fact:'4x3',evidenceKind:'staff_verified_vacancy_fact'};
const start='2026-12-24T02:00:00.000Z',now='2026-12-24T02:01:00.000Z';
const pending=()=>proposeKnowledge(recruiter,vacancy,input,start);
const approval={expectedRevision:1,decision:'approve_for_reviewed_catalog'};
test('proposal is pending, bound to vacancy revision, immutable and non-publishable',()=>{
 const p=pending();assert.equal(p.state,'pending_review');assert.equal(p.vacancyRevision,7);assert.equal(p.publishable,false);assert(Object.isFrozen(p));
});
test('only different supervisor approves reviewed draft, no auto publication or mutation',()=>{
 const p=pending(),reviewed=reviewKnowledge(supervisor,vacancy,p,approval,now);
 assert.equal(reviewed.state,'reviewed_draft');assert.equal(reviewed.revision,2);assert.equal(reviewed.publishable,false);assert.equal(p.state,'pending_review');
 assert.throws(()=>reviewKnowledge(recruiter,vacancy,p,approval,now),/ACCESS_DENIED/);
 assert.throws(()=>reviewKnowledge({...supervisor,actorId:id(1)},vacancy,p,approval,now),/ACCESS_DENIED/);
 assert.throws(()=>reviewKnowledge(supervisor,vacancy,reviewed,approval,now),/STALE_REVISION/);
});
test('reject explicitly preserves nonpublication',()=>{
 const r=reviewKnowledge(supervisor,vacancy,pending(),{...approval,decision:'reject'},now);
 assert.equal(r.state,'rejected');assert.equal(r.publishable,false);
});
test('candidate transcript, arbitrary names/phone, sensitive selection and unsupported facts rejected',()=>{
 for(const extra of [{candidateName:'QA'},{rawTranscript:'QA'},{phone:'0000000000'}])
  assert.throws(()=>proposeKnowledge(recruiter,vacancy,{...input,...extra},start),/INVALID_FIELDS/);
 for(const change of [{fact:'0000000000'},{topic:'age',fact:'18'},{topic:'pension',fact:'none'},{evidenceKind:'candidate_transcript'}])
  assert.throws(()=>proposeKnowledge(recruiter,vacancy,{...input,...change},start),/UNSUPPORTED_FACT/);
});
test('cross-tenant, inactivated membership, changed vacancy and stale/invalid command rejected',()=>{
 const p=pending();
 assert.throws(()=>proposeKnowledge({...recruiter,workspaceId:id(9)},vacancy,input,start),/ACCESS_DENIED/);
 assert.throws(()=>reviewKnowledge({...supervisor,active:false},vacancy,p,approval,now),/ACCESS_DENIED/);
 assert.throws(()=>reviewKnowledge(supervisor,{...vacancy,revision:8},p,approval,now),/STALE_VACANCY/);
 assert.throws(()=>reviewKnowledge(supervisor,vacancy,p,{...approval,expectedRevision:2},now),/STALE_REVISION/);
 assert.throws(()=>reviewKnowledge(supervisor,vacancy,p,approval,'2026-12-23T02:00:00.000Z'),/INVALID_REVIEW/);
});
