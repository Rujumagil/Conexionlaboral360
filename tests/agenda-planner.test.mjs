import test from 'node:test';
import assert from 'node:assert/strict';
import { propose,accept,approveBooking,scheduleCommand,observeScheduled,confirmationCommand,observeConfirmed,actionCommand,reminderDraft,formatSlot } from '../src/cl360-agenda-planner.mjs';
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const subject={workspaceId:uuid(1),applicationId:uuid(2),recruiterId:uuid(3),personId:uuid(4)};
const actor={workspaceId:subject.workspaceId,userId:subject.recruiterId,authenticated:true};
const now='2027-01-04T10:00:00-06:00', expiresAt='2027-01-04T11:00:00-06:00';
const slot1={slotId:uuid(5),startsAt:'2027-01-04T14:00:00-06:00',endsAt:'2027-01-04T15:00:00-06:00',mode:'phone',location:null};
const slot2={...slot1,slotId:uuid(6),startsAt:slot1.endsAt,endsAt:'2027-01-04T16:00:00-06:00'};
const base={...subject,checkedAt:now,source:'authorized_recruiter_and_canonical_conflicts',complete:true,from:now,until:'2027-01-05T17:00:00-06:00',declaredSlots:[slot1,slot2],busy:[]};
const offer=(availability=base)=>propose({subject,availability,now,expiresAt,timezone:'America/Mexico_City',offerId:uuid(7),scheduleRequestId:uuid(8),confirmRequestId:uuid(9)});
const verification=(o)=>({...subject,offerId:o.offerId,slotId:slot1.slotId,evidenceId:uuid(10),explicit:true,origin:'candidate_authenticated'});
const accepted=async()=>{const o=offer();return accept(o,null,{now,verifyAcceptance:async()=>verification(o)})};
const approved=async()=>{const o=await accepted();return approveBooking(o,{actor,now,availability:base,expectedRevision:o.revision})};
const scheduled=async()=>{const o=await approved();return observeScheduled(o,{...subject,requestId:o.scheduleRequestId,requestAction:'schedule',id:uuid(11),version:1,status:'scheduled',startsAt:slot1.startsAt,endsAt:slot1.endsAt,mode:'phone',location:null},actor)};
const confirmed=async()=>{const o=await scheduled();return observeConfirmed(o,{...subject,requestId:o.confirmRequestId,requestAction:'confirm',id:o.interview.id,version:2,status:'confirmed'},actor)};
test('requires positive declared availability and canonical conflict coverage',()=>{
 for(const availability of [{...base,declaredSlots:[]},{...base,source:'personal_calendar_only'},{...base,complete:false},{...base,recruiterId:uuid(111)},{...base,checkedAt:'2027-01-04T09:58:00-06:00'}])assert.throws(()=>offer(availability));
});
test('actual explicit offer filters overlap and keeps adjacent half-open slot; shows local time',()=>{
 const o=offer({...base,busy:[{...slot1,status:'confirmed'}]}); assert.deepEqual(o.slots.map(s=>s.slotId),[slot2.slotId]); assert.match(formatSlot(o.slots[0],o.timezone).start,/3:00|15:00/);
});
test('offset-less and impossible dates blocked',()=>{
 for(const startsAt of ['2027-01-04T14:00:00','2027-02-30T14:00:00Z'])assert.throws(()=>offer({...base,declaredSlots:[{...slot1,startsAt}]}));
});
test('offer expiration cannot equal or exceed selected start',()=>{
 assert.throws(()=>offer({...base,declaredSlots:[{...slot1,startsAt:expiresAt}]}),/no_verified/);
});
test('acceptance must be explicit, scoped, independently verified; unknown slot blocked',async()=>{
 const o=offer();for(const patch of [{explicit:false},{origin:'untrusted_text'},{workspaceId:uuid(99)},{slotId:uuid(99)}])await assert.rejects(accept(o,null,{now,verifyAcceptance:async()=>({...verification(o),...patch})}));
});
test('duplicate identical acceptance is idempotent, altered/expired acceptance blocked',async()=>{
 const o=offer(), a=await accept(o,null,{now,verifyAcceptance:async()=>verification(o)});
 assert.equal(await accept(a,null,{now,verifyAcceptance:async()=>verification(o)}),a);
 await assert.rejects(accept(a,null,{now,verifyAcceptance:async()=>({...verification(o),evidenceId:uuid(99)})}));
 await assert.rejects(accept(o,null,{now:expiresAt,verifyAcceptance:async()=>verification(o)}));
});
test('approval requires assigned authenticated recruiter, current version and fresh availability',async()=>{
 const o=await accepted();for(const patch of [{actor:{...actor,userId:uuid(99)}},{expectedRevision:1},{availability:{...base,busy:[{...slot1,status:'scheduled'}]}}])assert.throws(()=>approveBooking(o,{actor,now,availability:base,expectedRevision:o.revision,...patch}));
});
test('schedule payload matches existing exact RPC and retry uses exact same request UUID',async()=>{
 const o=await approved(), p=scheduleCommand(o,actor);
 assert.deepEqual(p,{p_workspace:subject.workspaceId,p_application:subject.applicationId,p_request:o.scheduleRequestId,p_action:'schedule',p_interview:null,p_version:null,p_starts_at:'2027-01-04T20:00:00.000Z',p_ends_at:'2027-01-04T21:00:00.000Z',p_mode:'phone',p_location:null});
 assert.deepEqual(scheduleCommand(o,actor),p); assert.throws(()=>confirmationCommand(o,actor,now));
});
test('unknown or stale schedule receipt never becomes confirmed',async()=>{
 const o=await approved(); assert.throws(()=>observeScheduled(o,{...subject,requestAction:'schedule',requestId:uuid(100)},actor));
 assert.throws(()=>observeScheduled(o,{...subject,requestAction:'schedule',requestId:o.scheduleRequestId,status:'cancelled'},actor));
});
test('confirmation is separate canonical command, receipt and version',async()=>{
 const s=await scheduled(), p=confirmationCommand(s,actor,now);
 assert.equal(p.p_action,'confirm');assert.equal(p.p_version,1); assert.equal(p.p_request,s.confirmRequestId);assert.equal(p.p_starts_at,null);
 const c=await confirmed();assert.equal(c.status,'confirmed');assert.equal(c.interview.version,2);
});
test('reschedule with verified new slot, cancel and attendance remain separate actions',async()=>{
 const c=await confirmed(), cmd=(action,opts={})=>actionCommand(c,{actor,requestId:uuid(21),action,expectedVersion:2,now,...opts});
 assert.throws(()=>cmd('reschedule',{availability:base}),/reschedule_acceptance_required/);
 const newOffer=propose({subject,availability:base,now,expiresAt,timezone:'America/Mexico_City',offerId:uuid(20),scheduleRequestId:uuid(21),confirmRequestId:uuid(22)});
 const acceptedNew=await accept(newOffer,null,{now,verifyAcceptance:async()=>({...verification(newOffer),slotId:slot2.slotId})});
 assert.equal(cmd('reschedule',{rescheduleOffer:acceptedNew,rescheduleOfferRevision:acceptedNew.revision,availability:base}).p_starts_at,'2027-01-04T21:00:00.000Z');
 assert.equal(cmd('cancel').p_action,'cancel');assert.throws(()=>cmd('attend'));assert.throws(()=>cmd('no_show'));
 assert.equal(cmd('attend',{now:slot1.startsAt}).p_action,'attend');assert.equal(cmd('no_show',{now:slot1.endsAt}).p_action,'no_show');assert.throws(()=>cmd('hire'));
 assert.throws(()=>cmd('cancel',{expectedVersion:1}));
});
test('reminders are only drafts under consent and transport, no actual send',async()=>{
 const c=await confirmed();assert.equal(reminderDraft(c,{now}).reason,'consent_required');assert.equal(reminderDraft(c,{now,consent:{...subject,granted:true}}).reason,'transport_not_authorized');
 const d=reminderDraft(c,{now,consent:{...subject,granted:true},transport:{...subject,authorized:true,channel:'web'}});assert.equal(d.status,'draft');assert.equal(d.send,false);
});
