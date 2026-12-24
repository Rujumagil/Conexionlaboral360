import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {PGlite} from '../../eterni-web-intake-local/node_modules/@electric-sql/pglite/dist/index.js';
const db=new PGlite(), id=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');
const w=id(1),other=id(2),v=id(3),v2=id(4),s1=id(11),s2=id(12),recruiter=id(13),external=id(14),anchor=id(21),anchor2=id(22);
const load=p=>fs.readFile(new URL(p,import.meta.url),'utf8');
const q=async(s,args=[]) => (await db.query(s,args)).rows;
const scalar=async(s,args=[])=>Object.values((await q(s,args))[0])[0];
const root=()=>db.exec('reset role');
const as=async(actor,role='authenticated')=>{await root();await q('select set_config($1,$2,false)',['request.jwt.claim.sub',actor]);await db.exec('set role '+role)};
const read=(ws=w,vacancy=v)=>scalar('select public.cl360_saas_faq_read($1,$2,1)',[ws,vacancy]);
const propose=(request=id(31),topic='workPattern',fact='4x3',src=anchor,ws=w,vacancy=v)=>scalar('select public.cl360_saas_faq_propose($1,$2,$3,$4,$5,$6)',[ws,vacancy,src,request,topic,fact]);
const decide=(proposal,request=id(41),decision='reviewed_draft',version=1,ws=w)=>scalar('select public.cl360_saas_faq_decide($1,$2,$3,$4,$5)',[ws,proposal,version,request,decision]);
await db.exec(await load('./lab/cl360-faq-ledger-fixture.sql'));
await db.exec(await load('../docs/cl360-saas-faq-review-ledger.sql'));
for(const ws of [w,other]){
 await q("insert into organizations values($1,'active')",[ws]);await q("insert into workspaces values($1,$1,'active','client')",[ws]);await q("insert into cl360_saas_workspaces values($1,'active')",[ws]);
}
for(const [ws,u,r] of [[w,s1,'supervisor'],[w,s2,'supervisor'],[w,recruiter,'recruiter'],[other,external,'supervisor']]){
 await q("insert into workspace_members values($1,$2,'chat_agent','active')",[ws,u]);await q("insert into cl360_saas_memberships values($1,$2,$3,'active')",[ws,u,r]);
 if(r==='supervisor')await q("insert into cl360_saas_supervisor_activation values($1,$2,true)",[ws,u]);
}
for(const [ws,vac,u,a] of [[w,v,s1,anchor],[other,v2,external,anchor2]]){
 await q("insert into cl360_saas_vacancies(workspace_id,id,code,title,location,target,created_by) values($1,$2,'QA','Synthetic Vacancy','QA',1,$3)",[ws,vac,u]);
 await q("insert into cl360_saas_vacancy_audit(workspace_id,id,vacancy_id,actor_user_id,action,details) values($1,$2,$3,$4,'created','{\"content\":\"SYNTHETIC PRIVATE SOURCE\"}')",[ws,a,vac,u]);
}
test('OFF by default: no workspace gate populated and supervisor cannot read or propose',async()=>{
 assert.equal(await scalar('select count(*) from cl360_saas_private.faq_review_scope'),0);await as(s1);await assert.rejects(read(),/faq_review_unavailable/);await assert.rejects(propose(),/faq_review_unavailable/);
 await root();await q('insert into cl360_saas_private.faq_review_scope(workspace_id) values($1)',[w]);await as(s1);await assert.rejects(read(),/faq_review_unavailable/);
 await root();await q('update cl360_saas_private.faq_review_scope set enabled=true where workspace_id=$1',[w]);
});
test('exact source anchor, supervisor-only and no raw details or invalid free text',async()=>{
 await as(recruiter);await assert.rejects(read(),/faq_review_unavailable/);
 await as(external);await assert.rejects(read(),/recruitment_access_denied/);
 await as(s1);await assert.rejects(propose(id(32),'workPattern','4x3',anchor2),/faq_source_unavailable_or_stale/);
 await assert.rejects(propose(id(32),'age','18'),/invalid_faq_proposal/);
 await assert.rejects(propose(id(32),'shift','SYNTHETIC PHONE'),e=>e.message==='invalid_faq_proposal'&&!e.detail);
 const r=await read();assert.equal(r.source_anchor,anchor);assert.equal(r.source_semantics,'vacancy_audit_anchor_not_fact_attestation');assert.equal(r.publishable,false);assert(!JSON.stringify(r).includes('SYNTHETIC PRIVATE SOURCE'));
});
let first,second;
test('persistent proposal, repeated request exact, conflict, supervisor independence',async()=>{
 await as(s1);first=await propose();assert.equal(first.state,'pending_review');assert.equal(first.version,1);assert.equal(first.publishable,false);
 assert.deepEqual(await propose(),first);await assert.rejects(propose(id(31),'shift','day'),/faq_request_conflict/);
 await assert.rejects(decide(first.id),/faq_review_unavailable/);
 await as(s2);const list=await read();assert.equal(list.items.length,1);assert.equal(list.items[0].can_review,true);assert.equal(list.items[0].topic,'workPattern');
 const result=await decide(first.id);assert.equal(result.state,'reviewed_draft');assert.equal(result.version,2);assert.equal(result.publishable,false);
 assert.deepEqual(await decide(first.id),result);await assert.rejects(decide(first.id,id(42),'rejected'),/faq_stale_version/);
 await as(s1);assert.equal((await propose()).state,'reviewed_draft');
 second=await propose(id(33),'shift','night');
});
test('stale audit anchor cannot approve; reviewer can reject stale proposal, no source content',async()=>{
 await root();await q("insert into cl360_saas_vacancy_audit(workspace_id,id,vacancy_id,actor_user_id,action,details) values($1,$2,$3,$4,'status','{}')",[w,id(23),v,s1]);
 await as(s2);const list=await read();assert.equal(list.items.find(x=>x.id===second.id).source_current,false);
 await assert.rejects(decide(second.id,id(43)),/faq_source_unavailable_or_stale/);
 const r=await decide(second.id,id(44),'rejected');assert.equal(r.state,'rejected');assert.equal(r.publishable,false);
 await assert.rejects(propose(id(34)),/faq_source_unavailable_or_stale/);
});
test('direct table, helper and service role/anon denied; disable immediately denies access',async()=>{
 await as(s1);await assert.rejects(q('select * from cl360_saas_private.faq_review_proposals'),/permission denied/);
 await assert.rejects(q('select cl360_saas_private.faq_latest_anchor($1,$2)',[w,v]),/permission denied/);
 await as(s1,'anon');await assert.rejects(read(),/permission denied/);await as(s1,'service_role');await assert.rejects(read(),/permission denied/);
 await root();await q('update cl360_saas_private.faq_review_scope set enabled=false where workspace_id=$1',[w]);await as(s2);await assert.rejects(read(),/faq_review_unavailable/);
 await root();assert.equal(await scalar('select count(*) from cl360_saas_private.faq_review_proposals'),2);assert.equal(await scalar('select count(*) from cl360_saas_private.faq_review_decisions'),2);
});
test.after(async()=>await db.close());
