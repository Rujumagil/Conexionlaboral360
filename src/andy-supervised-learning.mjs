// Domain-only candidate. No data access, candidate text, messaging, logs, or write side effects.
// Trust prerequisites: server derives actor/workspace and validates active membership, role,
// and vacancy/version; never accept authority derived from browser or language model.
const TOPICS = Object.freeze({
  workPattern: ['4x3','5x2','6x1','12x36','rotating','confirm_with_recruiter'],
  shift: ['day','night','rotating','multiple','confirm_with_recruiter'],
  training: ['provided','required','confirm_with_recruiter'],
  certificate: ['primary','secondary','high_school','confirm_with_recruiter'],
  start: ['immediate','scheduled','confirm_with_recruiter'],
  benefits: ['statutory','above_statutory','confirm_with_recruiter'],
  compensation: ['confirm_with_recruiter'],
  interview: ['recruiter_coordinates'],
  location: ['public_vacancy_zone'],
  cv: ['attach_with_consent','ask_recruiter']
});
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const requireId = x => { if (typeof x !== 'string' || !ID.test(x)) throw Error('INVALID_ID'); return x; };
const fields = (obj, expected) => {
 if (!obj || Object.getPrototypeOf(obj)!==Object.prototype ||
   Object.keys(obj).sort().join('|')!==expected.slice().sort().join('|')) throw Error('INVALID_FIELDS');
};
function auth(ctx,vacancy) {
 fields(ctx,['workspaceId','actorId','role','active']);
 fields(vacancy,['workspaceId','vacancyId','revision','active']);
 requireId(ctx.workspaceId);requireId(ctx.actorId);requireId(vacancy.vacancyId);requireId(vacancy.workspaceId);
 if(ctx.active!==true||vacancy.active!==true||ctx.workspaceId!==vacancy.workspaceId||
 !['recruiter','supervisor'].includes(ctx.role)||!Number.isSafeInteger(vacancy.revision)||vacancy.revision<1) throw Error('ACCESS_DENIED');
}
function instant(value) {
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)||
   !Number.isFinite(Date.parse(value))||new Date(value).toISOString()!==value) throw Error('INVALID_TIME');
 return value;
}
export function proposeKnowledge(ctx,vacancy,proposal,now) {
 auth(ctx,vacancy);
 fields(proposal,['proposalId','topic','fact','evidenceKind']);
 requireId(proposal.proposalId);instant(now);
 if(!Object.hasOwn(TOPICS,proposal.topic)||!TOPICS[proposal.topic].includes(proposal.fact)||
 proposal.evidenceKind!=='staff_verified_vacancy_fact') throw Error('UNSUPPORTED_FACT');
 return Object.freeze({
  workspaceId:ctx.workspaceId, vacancyId:vacancy.vacancyId,vacancyRevision:vacancy.revision,
  proposalId:proposal.proposalId,topic:proposal.topic,fact:proposal.fact,evidenceKind:proposal.evidenceKind,
  proposedBy:ctx.actorId,proposedAt:now,revision:1,state:'pending_review',reviewedBy:null,reviewedAt:null,
  publishable:false
 });
}
export function reviewKnowledge(ctx,vacancy,stored,command,now) {
 auth(ctx,vacancy); instant(now);
 fields(stored,['workspaceId','vacancyId','vacancyRevision','proposalId','topic','fact','evidenceKind','proposedBy','proposedAt','revision','state','reviewedBy','reviewedAt','publishable']);
 requireId(stored.proposalId); requireId(stored.proposedBy); instant(stored.proposedAt);
 if(stored.workspaceId!==ctx.workspaceId||stored.vacancyId!==vacancy.vacancyId||ctx.role!=='supervisor'||
 stored.proposedBy===ctx.actorId) throw Error('ACCESS_DENIED');
 if(stored.vacancyRevision!==vacancy.revision) throw Error('STALE_VACANCY');
 fields(command,['expectedRevision','decision']);
 if(stored.revision!==command.expectedRevision||stored.revision!==1||stored.state!=='pending_review')throw Error('STALE_REVISION');
 if(Date.parse(now)<Date.parse(stored.proposedAt)||stored.reviewedBy!==null||stored.reviewedAt!==null||stored.publishable!==false||
 !Object.hasOwn(TOPICS,stored.topic)||!TOPICS[stored.topic].includes(stored.fact)||stored.evidenceKind!=='staff_verified_vacancy_fact'||
 !['approve_for_reviewed_catalog','reject'].includes(command.decision))throw Error('INVALID_REVIEW');
 return Object.freeze({...stored,state:command.decision==='reject'?'rejected':'reviewed_draft',
  reviewedBy:ctx.actorId,reviewedAt:now,revision:2,publishable:false});
}
