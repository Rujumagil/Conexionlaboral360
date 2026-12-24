// CL360 Phase 5 candidate. Pure local planner; no network, DB, timers or sends.
import { randomUUID } from 'node:crypto';
const MODES = new Set(['in_person','phone','video']);
const ACTIVE = new Set(['scheduled','confirmed']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;
const DAY = 86400000, HOUR = 3600000;
function require_(ok, reason) { if (!ok) throw new Error(reason); }
function id(value) { require_(typeof value === 'string' && UUID.test(value), 'invalid_id'); return value.toLowerCase(); }
function instant(value) { require_(typeof value === 'string' && ISO.test(value), 'explicit_offset_required'); const n=Date.parse(value); const [y,m,d]=value.slice(0,10).split('-').map(Number); require_(Number.isFinite(n)&&m>=1&&m<=12&&d>=1&&d<=new Date(Date.UTC(y,m,0)).getUTCDate()&&Number(value.slice(11,13))<24,'invalid_instant'); return n; }
function iso(value) { return new Date(instant(value)).toISOString(); }
function scope(input) { return {workspaceId:id(input.workspaceId), applicationId:id(input.applicationId), recruiterId:id(input.recruiterId), personId:id(input.personId)}; }
function sameScope(a,b) { const x=scope(a), y=scope(b); return Object.keys(x).every(k=>x[k]===y[k]); }
function tz(zone) { new Intl.DateTimeFormat('es-MX',{timeZone:zone}).format(0); require_(typeof zone==='string' && zone.includes('/'),'timezone_iana_required'); return zone; }
function overlap(a,b) { return instant(a.startsAt)<instant(b.endsAt) && instant(b.startsAt)<instant(a.endsAt); }
function slot(input) {
 const start=instant(input.startsAt), end=instant(input.endsAt);
 require_(end>start && end-start<=8*HOUR,'invalid_slot_duration');
 require_(MODES.has(input.mode),'invalid_mode');
 require_(input.location===null || (typeof input.location==='string' && Array.from(input.location).length<=180),'invalid_location');
 return {slotId:id(input.slotId),startsAt:iso(input.startsAt),endsAt:iso(input.endsAt),mode:input.mode,location:input.location?.trim()||null};
}
function range(a,b) { const start=instant(a),end=instant(b); require_(end>start,'invalid_range'); return [start,end]; }
function verifyAvailability(sc,evidence,now) {
 require_(sameScope(sc,evidence),'availability_scope_mismatch');
 require_(evidence.complete===true && evidence.source==='authorized_recruiter_and_canonical_conflicts','unverified_availability_snapshot');
 const check=instant(evidence.checkedAt), [from,until]=range(evidence.from,evidence.until);
 require_(check<=now && now-check<=60_000 && until-from<=43*DAY,'stale_or_excessive_snapshot');
 require_(Array.isArray(evidence.declaredSlots)&&evidence.declaredSlots.length<=20 && Array.isArray(evidence.busy),'invalid_snapshot');
 const busy=evidence.busy.map(b=>{ require_(ACTIVE.has(b.status),'unsupported_busy_state'); range(b.startsAt,b.endsAt); return b; });
 const all=evidence.declaredSlots.map(slot);
 require_(new Set(all.map(s=>s.slotId)).size===all.length,'duplicate_slot_id');
 return all.filter(s=>instant(s.startsAt)>now && instant(s.startsAt)>=from && instant(s.endsAt)<=until && !busy.some(b=>overlap(s,b)));
}
// The caller is a trusted server adapter, NOT an HTTP-request body. It must obtain
// positive recruiter availability AND complete conflict information for both axes.
export function propose({subject,availability,now,timezone,expiresAt,offerId=randomUUID(),scheduleRequestId=randomUUID(),confirmRequestId=randomUUID()}) {
 const sc=scope(subject), n=instant(now), exp=instant(expiresAt);
 require_(exp>n && exp-n<=24*HOUR,'invalid_offer_expiry');
 require_(new Set([id(offerId),id(scheduleRequestId),id(confirmRequestId)]).size===3,'request_id_collision');
 const slots=verifyAvailability(sc,availability,n).filter(s=>instant(s.startsAt)>exp);
 require_(slots.length>0,'no_verified_available_slot');
 return {offerId:id(offerId),...sc,timezone:tz(timezone),expiresAt:iso(expiresAt),status:'offered',revision:1,slots,scheduleRequestId:id(scheduleRequestId),confirmRequestId:id(confirmRequestId)};
}
export function formatSlot(s,zone) {
 const format=new Intl.DateTimeFormat('es-MX',{timeZone:tz(zone),dateStyle:'medium',timeStyle:'short'});
 return {start:format.format(instant(s.startsAt)),end:format.format(instant(s.endsAt)),timeZone:zone};
}
// Authenticated acceptance proof must be verified upstream (signed candidate
// channel or exact recruiter recording). Never infer agreement from generic text.
export async function accept(offer,claim,{now,verifyAcceptance}) {
 require_(typeof verifyAcceptance==='function','acceptance_verifier_required');
 const proof=await verifyAcceptance(claim);
 require_(proof && sameScope(offer,proof) && id(proof.offerId)===offer.offerId,'acceptance_scope_mismatch');
 const evidenceId=id(proof.evidenceId), chosen=id(proof.slotId);
 require_(['candidate_authenticated','recruiter_recorded'].includes(proof.origin),'acceptance_unverified');
 require_(proof.explicit===true,'candidate_acceptance_required');
 if(offer.status==='accepted' && offer.acceptance.evidenceId===evidenceId && offer.acceptance.slotId===chosen) return offer;
 require_(offer.status==='offered' && instant(now)<instant(offer.expiresAt),'offer_unavailable_or_expired');
 require_(offer.slots.some(s=>s.slotId===chosen),'slot_not_offered');
 return {...offer,status:'accepted',revision:offer.revision+1,acceptance:{evidenceId,slotId:chosen,origin:proof.origin}};
}
function requireActor(o,actor) { require_(id(actor.workspaceId)===o.workspaceId && id(actor.userId)===o.recruiterId && actor.authenticated===true,'recruiter_scope_denied'); }
function command(o,action,req,{interview=null,version=null,selected=null}={}) {
 return {p_workspace:o.workspaceId,p_application:o.applicationId,p_request:id(req),p_action:action,p_interview:interview,p_version:version,p_starts_at:selected?.startsAt??null,p_ends_at:selected?.endsAt??null,p_mode:selected?.mode??null,p_location:selected?.location??null};
}
// Actor-bound adapter must execute RPC using actual authenticated recruiter session;
// approval is a durable explicit action (not a frontend boolean bypass).
export function approveBooking(offer,{actor,now,availability,expectedRevision}) {
 requireActor(offer,actor);
 require_(offer.status==='accepted' && offer.revision===expectedRevision && instant(now)<instant(offer.expiresAt),'stale_or_expired_approval');
 const selected=offer.slots.find(s=>s.slotId===offer.acceptance.slotId);
 const fresh=verifyAvailability(offer,availability,instant(now));
 require_(fresh.some(s=>JSON.stringify(s)===JSON.stringify(selected)), 'slot_no_longer_available');
 return {...offer,status:'booking_requested',revision:offer.revision+1,approval:{by:actor.userId,at:iso(now)},booking:command(offer,'schedule',offer.scheduleRequestId,{selected})};
}
// Retry only the exact stored command. Unknown transport outcome remains pending.
export function scheduleCommand(state,actor) {
 requireActor(state,actor); require_(state.status==='booking_requested','booking_not_approved');
 return {...state.booking};
}
// Canonical history must be fetched/reconciled by server after schedule response,
// including retries; never use raw transport response as proof of current state.
export function observeScheduled(state,canonical,actor) {
 requireActor(state,actor); require_(state.status==='booking_requested','booking_not_approved');
 require_(canonical && canonical.requestId===state.scheduleRequestId && canonical.requestAction==='schedule' && sameScope(state,canonical),'booking_receipt_mismatch');
 require_(canonical.status==='scheduled' && Number.isInteger(canonical.version) && canonical.version>0,'booking_requires_reconciliation');
 const s=state.booking;
 require_(iso(canonical.startsAt)===s.p_starts_at&&iso(canonical.endsAt)===s.p_ends_at&&canonical.mode===s.p_mode&&(canonical.location??null)===s.p_location,'booking_changed_since_approval');
 return {...state,status:'scheduled',revision:state.revision+1,interview:{id:id(canonical.id),version:canonical.version,status:'scheduled'}};
}
export function confirmationCommand(state,actor,now) {
 requireActor(state,actor); require_(state.status==='scheduled' && instant(now)<instant(state.booking.p_starts_at),'interview_not_confirmable');
 return command(state,'confirm',state.confirmRequestId,{interview:state.interview.id,version:state.interview.version});
}
export function observeConfirmed(state,canonical,actor) {
 requireActor(state,actor); require_(state.status==='scheduled','interview_not_scheduled');
 require_(sameScope(state,canonical) && canonical.requestId===state.confirmRequestId && canonical.requestAction==='confirm' && canonical.id===state.interview.id && canonical.version===state.interview.version+1 && canonical.status==='confirmed','confirmation_requires_reconciliation');
 return {...state,status:'confirmed',revision:state.revision+1,interview:{id:canonical.id,version:canonical.version,status:'confirmed'}};
}
// Administrative action remains independent of application/hiring stages.
export function actionCommand(state,{actor,requestId,action,expectedVersion,now,availability,rescheduleOffer,rescheduleOfferRevision}) {
 requireActor(state,actor);
 require_(state.interview && ACTIVE.has(state.interview.status) && expectedVersion===state.interview.version,'stale_or_terminal_interview');
 require_(id(requestId)!==state.scheduleRequestId&&id(requestId)!==state.confirmRequestId,'request_id_collision');
 require_(['cancel','attend','no_show','reschedule'].includes(action),'unsupported_action');
 if(action==='attend')require_(instant(now)>=instant(state.booking.p_starts_at),'interview_not_started');
 if(action==='no_show')require_(instant(now)>=instant(state.booking.p_ends_at),'interview_not_ended');
 if(action==='reschedule') {
  require_(rescheduleOffer && sameScope(state,rescheduleOffer) && rescheduleOffer.offerId!==state.offerId && id(requestId)===rescheduleOffer.scheduleRequestId,'reschedule_acceptance_required');
  const approved=approveBooking(rescheduleOffer,{actor,now,availability,expectedRevision:rescheduleOfferRevision});
  const s=rescheduleOffer.slots.find(x=>x.slotId===rescheduleOffer.acceptance.slotId);
  require_(approved.status==='booking_requested','reschedule_approval_required');
  // Reschedule intentionally returns scheduled, not confirmed: new confirmation required.
  return command(state,action,requestId,{interview:state.interview.id,version:expectedVersion,selected:s});
 }
 return command(state,action,requestId,{interview:state.interview.id,version:expectedVersion});
}
// Draft only. Neither this module nor any test sends or schedules background work.
export function reminderDraft(state,{now,consent,transport}) {
 if(state.status!=='confirmed' || instant(now)>=instant(state.booking.p_starts_at)) return {status:'blocked',reason:'interview_not_confirmed_or_past',send:false};
 if(!consent || consent.granted!==true || !sameScope(state,consent)) return {status:'blocked',reason:'consent_required',send:false};
 if(!transport || transport.authorized!==true || !sameScope(state,transport)) return {status:'blocked',reason:'transport_not_authorized',send:false};
 return {status:'draft',send:false,interviewId:state.interview.id,startsAt:state.booking.p_starts_at,timezone:state.timezone,channel:transport.channel};
}
