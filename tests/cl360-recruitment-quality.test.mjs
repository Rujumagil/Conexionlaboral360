import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const base=new URL('../',import.meta.url);
const load=p=>fs.readFile(new URL(p,base),'utf8');
const db=new PGlite(),id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const w=id(1),other=id(2),u=id(3),t=id(4),v=id(5),v2=id(6),u2=id(7),sup=id(8);
const q=async(sql,p=[]) => (await db.query(sql,p)).rows, one=async(sql,p=[])=>Object.values((await q(sql,p))[0])[0];
async function actor(user,role='authenticated'){await db.exec('RESET ROLE');await q("select set_config('request.jwt.claim.sub',$1,false)",[user]);await db.exec('SET ROLE '+role)}
async function admin(){await db.exec('RESET ROLE')}
const report=(ws=w,start='current_date-7',end='current_date+1')=>one('select public.cl360_saas_recruitment_quality_report($1,'+start+','+end+')',[ws]);
await db.exec(await load('tests/lab/cl360-dossier-fixture.sql'));
await db.exec(await load('docs/cl360-saas-current-intake-evidence.sql'));
await db.exec(await load('docs/cl360-saas-dossier-checklist.sql'));
await db.exec(await load('tests/fixtures/canonical-interviews.sql'));
await db.exec(`create table public.cl360_official_staff_human_grant(grant_id uuid PRIMARY KEY,workspace_id uuid,actor_id uuid,page_id text,approved_at timestamptz);create table cl360_saas_private.official_staff_test_grants(grant_id uuid PRIMARY KEY,conversation_id uuid,expires_at timestamptz)`);
const sql=await fs.readFile(new URL('../docs/cl360-saas-recruitment-quality-report.candidate.sql',import.meta.url),'utf8');await db.exec(sql);await db.exec(sql);
for(const [ws,job,who] of [[w,v,u],[other,v2,u2]]){
 await q('insert into organizations values($1,\'active\')',[ws]);await q('insert into workspaces values($1,$1,\'active\',\'client\')',[ws]);await q('insert into cl360_saas_workspaces values($1,\'active\')',[ws]);
 for(const recruiter of ws===w?[who,t,sup]:[who]){
  await q('insert into workspace_members values($1,$2,\'chat_agent\',\'active\')',[ws,recruiter]);
  await q('insert into cl360_saas_memberships values($1,$2,$3,\'active\')',[ws,recruiter,recruiter===sup?'supervisor':'recruiter']);
 }
 await q("insert into cl360_saas_vacancies(workspace_id,id,code,title,location,target,created_by) values($1,$2,'QUALTIA-PROD','Synthetic role','Synthetic zone',1,$3)",[ws,job,who]);
 await q('insert into cl360_saas_vacancy_recruiters(workspace_id,vacancy_id,user_id,assigned_by) values($1,$2,$3,$3)',[ws,job,who]);
}
await q('insert into cl360_saas_supervisor_activation values($1,$2,true)',[w,sup]);
async function application(n,p,who,ws,job,{name='Example Person',creation=true,stage='new',version=1,hasPerson=false}={}){
 if(!hasPerson)await q('insert into cl360_saas_people(workspace_id,id,full_name,created_by) values($1,$2,$3,$4)',[ws,id(p),name,who]);
 await q("insert into cl360_saas_applications(workspace_id,id,person_id,assigned_user_id,created_by,request_id,vacancy_label,vacancy_id,stage,version,created_at,hired_at) values($1,$2,$3,$4,$4,$2,'Synthetic role',$5,$6,$7,now()-interval '1 day',case when $6='hired' then now() end)",[ws,id(n),id(p),who,job,stage,version]);
 if(creation) await q("insert into cl360_saas_application_events(workspace_id,application_id,actor_user_id,after_stage,version,occurred_at) select workspace_id,id,created_by,'new',1,created_at from cl360_saas_applications where workspace_id=$1 and id=$2",[ws,id(n)]);
}
async function event(n,version,before,after){await q("insert into cl360_saas_application_events(workspace_id,application_id,actor_user_id,before_stage,after_stage,version) values($1,$2,$3,$4,$5,$6)",[w,id(n),u,before,after,version])}
await application(20,30,u,w,v,{stage:'hired',version:4});await event(20,2,'new','contacted');await event(20,3,'contacted','evaluation');await event(20,4,'evaluation','hired');
await application(21,30,u,w,v,{hasPerson:true,stage:'contacted',version:2});await event(21,2,'new','contacted');
await application(22,31,u,w,v,{stage:'hired',version:4}); // stage without canonical event
await application(23,32,u,w,v,{creation:false});
await application(24,33,u,w,v,{name:'Prueba 7'});await application(25,33,u,w,v,{hasPerson:true}); // two apps same QA person
await application(26,34,t,w,v,{});
await application(27,35,u2,other,v2,{});
await application(28,36,u,w,v,{name:'QA CL360 ET-001'});
await application(29,37,u,w,v,{name:'Prueba auténtico apellido'}); // not a QA pattern
for(const n of [20,21,22,24,26,27]){
 const ws=n===27?other:w,who=n===27?u2:n===26?t:u,job=n===27?v2:v;
 await q("insert into cl360_saas_private.qual_intake_queue(id,workspace_id,vacancy_id,recruiter_id,name,phone,notice_version,received_at,application_id,taken_at) values($1,$2,$3,$4,null,null,'qual-intake-v3',now()-interval '2 days',$1,now())",[id(n),ws,job,who]);
}
await q("insert into cl360_saas_private.dossier_profile(workspace_id,vacancy_id,revision,approved_by,approved_at,required_keys) values($1,$2,1,$3,now()-interval '3 days',ARRAY['education_certificate','shift_availability'])",[w,v,u]);
for(const n of [20,21,22]){
 for(const [i,criterion,method] of [[1,'education_certificate','offline_document_seen'],[2,'shift_availability','human_interview']]){
  await q("insert into cl360_saas_private.dossier_event(workspace_id,application_id,vacancy_id,revision,criterion,request_id,source_kind,source_received_at,source_recorded_at,notice_version,state,review_method,reviewed_by) select workspace_id,application_id,vacancy_id,1,$2,$3,'web_qualtia',received_at,taken_at,notice_version,$4,$5,recruiter_id from cl360_saas_private.qual_intake_queue where id=$1",[id(n),criterion,id(n*100+i),n===22&&i===2?'declared_yes':'human_confirmed',n===22&&i===2?'self_report':method]);
 }
}
await q("insert into cl360_saas_interviews(workspace_id,id,application_id,starts_at,ends_at,mode,status,version,created_by,outcome_by,outcome_at) values($1,$2,$3,now()-interval '2 hours',now()-interval '1 hour','phone','attended',2,$4,$4,now())",[w,id(80),id(20),u]);
await q("insert into cl360_saas_interview_events(workspace_id,interview_id,actor_user_id,request_id,version,action,after_state,request_payload) values($1,$2,$3,$4,1,'schedule','{\"status\":\"scheduled\"}','{}')",[w,id(80),u,id(81)]);
await q("insert into cl360_saas_interview_events(workspace_id,interview_id,actor_user_id,request_id,version,action,after_state,request_payload,occurred_at) select workspace_id,id,outcome_by,$2,2,'attend','{\"status\":\"attended\"}','{}',outcome_at from cl360_saas_interviews where id=$1",[id(80),id(82)]);
test('scoped distinct people, explicit QA only, supported stages and human evidence',async()=>{
 await actor(u);const r=await report();
 assert.equal(r.qa_excluded_applications,3);assert.equal(r.excluded_missing_creation_evidence,1);
 assert.equal(r.counts.applications,4);assert.equal(r.counts.people,3);assert.equal(r.counts.contacted_people,1);
 assert.equal(r.counts.hired_stage_people,1);assert.equal(r.counts.scheduled_people,1);assert.equal(r.counts.attended_people,1);
 assert.equal(r.counts.checklist_complete_application_count,2);assert.equal(r.counts.checklist_complete_people,1);
 assert.equal(r.counts.checklist_configured_application_count,3);assert.equal(r.rates.checklist_confirmation_rate_applications,66.67);
 assert.equal(r.rates.hire_stage_rate_people,33.33);assert.equal(r.viability_rate,null);assert.equal(r.effective_contracts,null);
 const data=JSON.stringify(r);for(const s of ['Example Person','Prueba auténtico apellido',id(30),id(20)])assert(!data.includes(s));
});
test('cross-tenant/team/supervisor/anon/service unauthorized and zero denominator null',async()=>{
 await actor(u);await assert.rejects(report(other),/quality_report_unavailable/);const e=await report(w,'current_date+1','current_date+2');assert.equal(e.counts.people,0);assert(Object.values(e.rates).every(v=>v===null));
 await actor(t);assert.equal((await report()).counts.people,1);
 await actor(u2);assert.equal((await report(other)).counts.people,1);await assert.rejects(report(w),/quality_report_unavailable/);
 await actor(sup);await assert.rejects(report(w),/quality_report_unavailable/);await actor(u,'anon');await assert.rejects(report(),/permission denied/);await actor(u,'service_role');await assert.rejects(report(),/permission denied/);
});
test('explicit historical authorized test thread excludes only linked own candidate',async()=>{
 await admin();await application(91,92,u,w,v,{name:'Ordinary Name'});
 const before=await q("select count(*) from public.cl360_saas_applications where workspace_id=$1",[w]);
 await q("insert into public.contacts values($1,$2)",[w,id(93)]);
 await q("insert into public.conversations values($1,$2,$3,'open','messenger',$4)",[w,id(94),id(93),u]);
 await q("insert into public.cl360_saas_messenger_thread_access values($1,$2,true)",[w,id(94)]);
 await actor(u);await one("select public.cl360_saas_messenger_application_link_command($1,$2,$3,'link',true)",[w,id(94),id(91)]);
 await admin();await q("insert into public.cl360_official_staff_human_grant values($1,$2,$3,'synthetic-page',now()-interval '2 hours')",[id(95),w,u]);
 await q("insert into cl360_saas_private.official_staff_test_grants values($1,$2,now()-interval '1 hour')",[id(95),id(94)]);
 await actor(u);const r=await report();assert.equal(r.qa_excluded_applications,4);assert.equal(r.counts.applications,4);
 await admin();assert.deepEqual(await q("select count(*) from public.cl360_saas_applications where workspace_id=$1",[w]),before);
});
test('latest correction and expired origin never maintain human complete',async()=>{
 await admin();await q("insert into cl360_saas_private.dossier_event(workspace_id,application_id,vacancy_id,revision,criterion,request_id,source_kind,source_received_at,source_recorded_at,notice_version,state,review_method,reviewed_by) select workspace_id,application_id,vacancy_id,1,'shift_availability',$2,'web_qualtia',received_at,taken_at,notice_version,'review_required','human_interview',recruiter_id from cl360_saas_private.qual_intake_queue where id=$1",[id(20),id(999)]);
 await actor(u);assert.equal((await report()).counts.checklist_complete_application_count,1);
 await admin();await q("update cl360_saas_private.dossier_event set expires_at=now()-interval '1 minute' where application_id=$1",[id(21)]);
 await actor(u);assert.equal((await report()).counts.checklist_complete_application_count,0);
 await admin();await db.exec("update cl360_saas_private.qual_intake_queue set notice_version='revoked-source' where id='"+id(20)+"'");await actor(u);assert.equal((await report()).counts.consented_application_count,2);
});
test.after(()=>db.close());
