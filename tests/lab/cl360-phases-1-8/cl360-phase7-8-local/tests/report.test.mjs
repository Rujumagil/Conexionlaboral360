import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const load=path=>fs.readFile(new URL(path,import.meta.url),'utf8');
const id=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');
const w=id(1),other=id(2),actor=id(11),teammate=id(12),supervisor=id(13),outsider=id(14);
const db=new PGlite();
const q=async(s,params=[]) => (await db.query(s,params)).rows;
const scalar=async(s,params=[]) => Object.values((await q(s,params))[0])[0];
const as=async (who,role='authenticated')=>{
 await db.exec('reset role;'); await q('select set_config($1,$2,false)',['request.jwt.claim.sub',who]);
 await db.exec('set role '+role+';');
};
const root=async()=>db.exec('reset role;');
const report=ws=>scalar("select public.cl360_saas_cohort_report($1,current_date-7,current_date+1)",[ws]);
const attention=ws=>scalar("select public.cl360_saas_andy_operational_attention($1)",[ws]);
await db.exec(await load('./base-fixture.sql'));
await db.exec(await load('./actual-ddl.sql'));
await db.exec(await load('../docs/cl360-saas-cohort-supervision.candidate.sql'));
for (const [ws,owner] of [[w,actor],[other,outsider]]) {
 await q("insert into organizations values($1,'active')",[ws]); await q("insert into workspaces values($1,$1,'active','client')",[ws]);
 await q("insert into cl360_saas_workspaces values($1,'active')",[ws]);
 for(const u of (ws===w?[actor,teammate,supervisor]:[owner])){
  const role=u===supervisor?'supervisor':'recruiter';
  await q("insert into workspace_members values($1,$2,'chat_agent','active')",[ws,u]);
  await q("insert into cl360_saas_memberships values($1,$2,$3,'active')",[ws,u,role]);
 }
}
await q("insert into cl360_saas_supervisor_activation values($1,$2,true)",[w,supervisor]);
async function person(ws,p,u){
 await q("insert into cl360_saas_people(workspace_id,id,full_name,phone,created_by) values($1,$2,'SYNTHETIC PRIVATE PERSON','0000000000',$3)",[ws,p,u]);
}
async function application(ws,app,p,u,stage,version,{evidence=true,old=false}={}){
 await q("insert into cl360_saas_applications(workspace_id,id,person_id,assigned_user_id,created_by,request_id,vacancy_label,stage,version,hired_at,created_at) values($1,$2,$3,$4,$4,$2,'synthetic vacancy',$5,$6,case when $5='hired' then now() end,now()-case when $7 then interval '30 days' else interval '2 days' end)",[ws,app,p,u,stage,version,old]);
 if(evidence) await q("insert into cl360_saas_application_events(workspace_id,application_id,actor_user_id,after_stage,version,occurred_at) select workspace_id,id,created_by,'new',1,created_at from cl360_saas_applications where workspace_id=$1 and id=$2",[ws,app]);
}
async function event(ws,app,u,from,to,v){
 await q("insert into cl360_saas_application_events(workspace_id,application_id,actor_user_id,before_stage,after_stage,version) values($1,$2,$3,$4,$5,$6)",[ws,app,u,from,to,v]);
}
for(const [ws,p,u] of [[w,id(21),actor],[w,id(22),actor],[w,id(23),teammate],[other,id(24),outsider]]) await person(ws,p,u);
await application(w,id(31),id(21),actor,'hired',4);
await event(w,id(31),actor,'new','contacted',2);
await event(w,id(31),actor,'contacted','evaluation',3);
await event(w,id(31),actor,'evaluation','hired',4);
await application(w,id(32),id(21),actor,'contacted',2); await event(w,id(32),actor,'new','contacted',2);
await application(w,id(33),id(22),actor,'hired',4); // no hired evidence
await application(w,id(34),id(22),actor,'new',1,{evidence:false});
await application(w,id(35),id(22),actor,'new',1,{old:true});
await application(w,id(36),id(23),teammate,'contacted',2); await event(w,id(36),teammate,'new','contacted',2);
await application(other,id(37),id(24),outsider,'new',1);
async function interview(app,int,u,status,valid){
 await q("insert into cl360_saas_interviews(workspace_id,id,application_id,starts_at,ends_at,mode,status,version,created_by,outcome_by,outcome_at) values($1,$2,$3,now()-interval '2 hours',now()-interval '1 hour','phone',$4,case when $4='scheduled' then 1 else 2 end,$5,case when $4='scheduled' then null else $5::uuid end,case when $4='scheduled' then null else now() end)",[w,int,app,status,u]);
 await q("insert into cl360_saas_interview_events(workspace_id,interview_id,actor_user_id,request_id,version,action,after_state,request_payload) values($1,$2,$3,gen_random_uuid(),1,'schedule','{\"status\":\"scheduled\"}','{}')",[w,int,u]);
 if(status!=='scheduled'&&valid) await q("insert into cl360_saas_interview_events(workspace_id,interview_id,actor_user_id,request_id,version,action,occurred_at,after_state,request_payload) select workspace_id,id,outcome_by,gen_random_uuid(),2,case status when 'attended' then 'attend' when 'no_show' then 'no_show' else 'cancel' end,outcome_at,jsonb_build_object('status',status),'{}' from cl360_saas_interviews where workspace_id=$1 and id=$2",[w,int]);
}
await interview(id(31),id(41),actor,'attended',true);
await interview(id(32),id(42),actor,'no_show',true);
await interview(id(32),id(43),actor,'attended',false);
await interview(id(32),id(44),actor,'scheduled',true);
await interview(id(36),id(45),teammate,'scheduled',true);
await q("insert into cl360_saas_followups(workspace_id,id,application_id,kind,due_at,note,created_by) values($1,$2,$3,'call',now()-interval '1 hour','SYNTHETIC PRIVATE NOTE',$4)",[w,id(51),id(32),actor]);
await q("insert into cl360_saas_followups(workspace_id,id,application_id,kind,due_at,note,created_by) values($1,$2,$3,'review',now()+interval '3 hours','SYNTHETIC PRIVATE NOTE',$4)",[w,id(52),id(32),actor]);
await q("insert into cl360_saas_followups(workspace_id,id,application_id,kind,due_at,note,created_by) values($1,$2,$3,'review',now()+interval '1 hour','SYNTHETIC PRIVATE NOTE',$4)",[w,id(53),id(36),teammate]);
test('cohort counts applications and distinct person identities, excludes unsupported creation and old rows',async()=>{
 await as(actor); const r=await report(w);
 assert.equal(r.counts.applications,3); assert.equal(r.counts.people,2);
 assert.equal(r.excluded_missing_creation_evidence,1); assert.equal(r.counts.contacted_people,1);
 assert.equal(r.counts.hired_stage_applications,1);assert.equal(r.counts.hired_stage_people,1);
 assert.equal(r.hire_stage_rate_people,50);assert.equal(r.effective_contracts,null);
 assert.equal(r.verified_ad_cost,null);assert.equal(r.verified_attribution_status,'unavailable');
 assert.equal(r.current_inventory.pending_tasks,2);
 assert.equal(r.attendance.attended_interviews,1);assert.equal(r.attendance.no_show_interviews,1);assert.equal(r.attendance_rate_interviews,50);
 assert.equal(r.counts.attended_people,1);
 assert.equal(r.scope,'own_current_assignment');
 assert(!JSON.stringify(r).includes('SYNTHETIC PRIVATE'));
});
test('supervisor aggregate only for enabled user, no individual identities',async()=>{
 await as(supervisor);const r=await report(w);
 assert.equal(r.scope,'workspace_aggregate');assert.equal(r.counts.applications,4); assert.equal(r.counts.people,3);
 assert.equal(r.current_inventory.pending_tasks,3);assert(!JSON.stringify(r).includes(id(36)));
 const a=await attention(w); assert.equal(a.total,0);
 await root();await q("update cl360_saas_supervisor_activation set enabled=false where workspace_id=$1",[w]);
 await as(supervisor); await assert.rejects(report(w),/report_unavailable/);
 await root();await q("update cl360_saas_supervisor_activation set enabled=true where workspace_id=$1",[w]);
});
test('ANDY own worklist sorted by urgency, no note or contact PII',async()=>{
 await as(actor);const a=await attention(w);
 assert.equal(a.total,3);assert.equal(a.read_only,true);
 assert.deepEqual(a.items.map(i=>i.reason),['INTERVIEW_OUTCOME_NEEDED','OVERDUE_FOLLOWUP','UPCOMING_FOLLOWUP']);
 assert(!JSON.stringify(a).includes('SYNTHETIC PRIVATE'));assert(!JSON.stringify(a).includes(id(36)));
 assert(a.items.every(i=>Object.keys(i).sort().join()===['application_id','deadline','evidence_id','evidence_version','priority','reason'].sort().join()));
});
test('cross-workspace and anonymous or service role RPC blocked',async()=>{
 await as(actor);await assert.rejects(report(other),/report_unavailable/);await assert.rejects(attention(other),/attention_unavailable/);
 await as(outsider);await assert.rejects(report(w),/report_unavailable/); const r=await report(other); assert.equal(r.counts.people,1);
 await as(actor,'anon');await assert.rejects(report(w),/permission denied/);
 await as(actor,'service_role');await assert.rejects(attention(w),/permission denied/);
 await as(actor);await assert.rejects(q("select public.cl360_saas_cohort_report($1,current_date,current_date)",[w]),/invalid_cohort_period/);
});
test('zero denominator is unknown and future events cannot inflate counts',async()=>{
 await as(actor);const r=await scalar("select public.cl360_saas_cohort_report($1,current_date+1,current_date+2)",[w]);
 assert.equal(r.counts.people,0);assert.equal(r.hire_stage_rate_people,null);assert.equal(r.attendance_rate_interviews,null);
});
test.after(async()=>await db.close());
