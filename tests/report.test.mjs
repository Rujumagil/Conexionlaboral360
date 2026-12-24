import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {PGlite} from '../../eterni-web-intake-local/node_modules/@electric-sql/pglite/dist/index.js';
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
await db.exec(await load('./lab/cl360-reporting-base-fixture.sql'));
await db.exec(await load('./lab/cl360-reporting-actual-ddl.sql'));
await db.exec(await load('../docs/cl360-saas-freelance-pipeline.sql'));
await db.exec(await load('../docs/cl360-saas-freelance-pipeline-multi.sql'));
await db.exec(await load('../docs/cl360-saas-cohort-supervision.sql'));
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
// Actual private pipeline DDL, synthetic 22 enabled vacancy scopes plus unauthorized scope.
for(let n=101;n<=123;n++){
 const v=id(n),u=n===123?teammate:actor;
 await q("insert into public.cl360_saas_vacancies(workspace_id,id,code,title,location,target,created_by) values($1,$2,$3,'QA','QA',1,$4)",[w,v,'QA'+n,u]);
 await q("insert into public.cl360_saas_vacancy_recruiters(workspace_id,vacancy_id,user_id,assigned_by) values($1,$2,$3,$3)",[w,v,u]);
 await q("insert into cl360_saas_private.freelance_pipeline_scope(workspace_id,vacancy_id,recruiter_id,enabled,title,partner_label,employer_label,entry_amount_mxn,retention_amount_mxn,potential_bonus_mxn,template) values($1,$2,$3,true,'QA','QA','QA',500,700,1000,'standard')",[w,v,u]);
}
await application(w,id(38),id(21),actor,'hired',4,{old:true}); await event(w,id(38),actor,'new','contacted',2); await event(w,id(38),actor,'contacted','evaluation',3); await event(w,id(38),actor,'evaluation','hired',4);
await q("update public.cl360_saas_applications set vacancy_id=$1,created_at=now()-interval '40 days',hired_at=now()-interval '20 days' where id=$2",[id(101),id(38)]);
await q("update public.cl360_saas_application_events set occurred_at=now()-interval '40 days' where application_id=$1 and version=1",[id(38)]);
await q("update public.cl360_saas_applications set vacancy_id=$1 where id=$2",[id(102),id(32)]);
await q("update public.cl360_saas_applications set vacancy_id=$1 where id=$2",[id(123),id(36)]);
async function pe(app,vac,u,ver,cmd,milestone,amount,days){
 await q("insert into cl360_saas_private.freelance_pipeline_events(workspace_id,application_id,vacancy_id,actor_id,version,request_id,command,milestone,amount_mxn,recorded_at) values($1,$2,$3,$4,$5,gen_random_uuid(),$6,$7,$8,now()-($9::int*interval '1 day'))",[w,app,vac,u,ver,cmd,milestone,amount,days]);
}
await pe(id(38),id(101),actor,1,'advance','hired',null,20);
await pe(id(38),id(101),actor,2,'advance','day3',null,17);
await pe(id(38),id(101),actor,3,'advance','day7',null,13);
await pe(id(38),id(101),actor,4,'advance','day15',null,5);
await pe(id(38),id(101),actor,5,'paid_entry',null,500,4);
await pe(id(38),id(101),actor,6,'paid_retention',null,null,3);
await pe(id(32),id(102),actor,1,'paid_entry',null,999,0); // no hire: must not enter report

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
test('portfolio reports exact 22 own scopes, separates paid markers and unverified contracts/receipt',async()=>{
 await as(actor);const r=await scalar("select public.cl360_saas_freelance_portfolio_report($1,current_date-7,current_date+1)",[w]);
 assert.equal(r.scope_count,22);assert.equal(r.distinct_people,1);assert.equal(r.pipelines.length,22);
 const one=r.pipelines.find(x=>x.code==='QA101');assert.equal(one.hired_stage,1);assert.equal(one.due15,1);assert.equal(one.verified15,1);
 assert.equal(one.recorded_markers,2);assert.equal(one.recorded_entry_mxn,500);assert.equal(one.recorded_retention_mxn,null);
 assert.equal(one.markers_without_amount,1);assert.equal(r.effective_contracts,null);assert.equal(r.verified_bank_receipts_mxn,null);
 assert.equal(r.pipelines.find(x=>x.code==='QA102').recorded_markers,0);assert.equal(r.pipelines.find(x=>x.code==='QA102').unverified_markers,1);
 assert(!r.pipelines.some(x=>x.code==='QA123'));assert(!JSON.stringify(r).includes('SYNTHETIC PRIVATE'));
 await assert.rejects(scalar("select public.cl360_saas_freelance_portfolio_report($1,current_date-7,current_date+1)",[other]),/portfolio_unavailable/);
 await as(supervisor);await assert.rejects(scalar("select public.cl360_saas_freelance_portfolio_report($1,current_date-7,current_date+1)",[w]),/portfolio_unavailable/);
});
test.after(async()=>await db.close());
