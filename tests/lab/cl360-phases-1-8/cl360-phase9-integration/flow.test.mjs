import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {planInterview} from '../cl360-phase3-interview-local/engine/interview.mjs';
import {propose,accept,approveBooking,scheduleCommand,observeScheduled,confirmationCommand,observeConfirmed,actionCommand,reminderDraft} from '../cl360-phase5-agenda-local/agenda-planner.mjs';
import {proposeKnowledge,reviewKnowledge} from '../cl360-phase7-8-local/src/andy-supervised-learning.mjs';
const tracker=createRequire(import.meta.url)('../cl360-night-integration-local/saas/recruiter/candidate-tracker.js');
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const db=new PGlite(),id=n=>'90000000-0000-4000-8000-'+String(n).padStart(12,'0');
const [w,w2,u,u2,sup,v,v2,o,session,receipt,receipt2]=Array.from({length:11},(_,i)=>id(i+1));
const exec=s=>db.exec(s),one=async(s,p=[])=>(await db.query(s,p)).rows[0],rpc=async(s,p=[])=>Object.values(await one(s,p))[0];
const actor=async(a,r='authenticated')=>{await exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[a]);await exec('set role '+r)};
const root=async()=>exec("reset role;");
let pass=0;
const check=async(name,f)=>{await f();console.log('PASS',++pass,name)};
const ms=()=>Date.now(),iso=n=>new Date(n).toISOString();
const calls=(name,args)=>rpc('select public.'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+')',args);
const no=async(f)=>await assert.rejects(f);
try{
await exec(read('../cl360-central-motor-local/tests/fixture.sql'));
const actual=read('./fixtures/cl360-saas-recruiter-applications.sql');
// Only exact current public/privileged transition and history definitions, not old lock / creation functions.
const start=actual.indexOf('create or replace function cl360_saas_private.advance_application');
const end=actual.indexOf('revoke all on function cl360_saas_private.lock_recruiter',start);
assert(start>=0&&end>start);await exec(actual.slice(start,end));
const lines=actual.split('\n');
for(const f of ['advance_application','application_history','recruiter_snapshot']){
 const l=lines.find(x=>x.startsWith('create or replace function public.cl360_saas_'+f+'('));assert(l);await exec(l);
}
await exec("revoke all on function cl360_saas_private.advance_application(uuid,uuid,integer,text),cl360_saas_private.application_history(uuid,uuid),cl360_saas_private.recruiter_snapshot(uuid) from public,anon,authenticated,service_role; revoke all on function public.cl360_saas_advance_application(uuid,uuid,integer,text),public.cl360_saas_application_history(uuid,uuid),public.cl360_saas_recruiter_snapshot(uuid) from public,anon,authenticated,service_role; grant execute on function public.cl360_saas_advance_application(uuid,uuid,integer,text),public.cl360_saas_application_history(uuid,uuid),public.cl360_saas_recruiter_snapshot(uuid),cl360_saas_private.advance_application(uuid,uuid,integer,text),cl360_saas_private.application_history(uuid,uuid),cl360_saas_private.recruiter_snapshot(uuid) to authenticated;");
for(const p of ['./fixtures/cl360-saas-interviews.sql','./fixtures/cl360-saas-followups.sql','../cl360-central-motor-local/docs/cl360-central-intake-v1.candidate.sql','../cl360-phase5-agenda-local/agenda-verify-slots.sql','../cl360-phase6-dossier-local/docs/cl360-dossier-v1.candidate.sql','../cl360-phase7-8-local/docs/cl360-saas-cohort-supervision.candidate.sql'])await exec(read(p));
await db.query("insert into organizations values($1,'active')",[o]);
for(const [ws,usr,job] of [[w,u,v],[w2,u2,v2]]){
 await db.query("insert into workspaces values($1,$2,'active','client')",[ws,o]);
 await db.query("insert into cl360_saas_workspaces values($1,'active')",[ws]);
 await db.query("insert into workspace_members values($1,$2,'chat_agent','active')",[ws,usr]);
 await db.query("insert into cl360_saas_memberships values($1,$2,'recruiter','active')",[ws,usr]);
 await db.query("insert into cl360_saas_vacancies(workspace_id,id,code,title,location,target,created_by) values($1,$2,$3,'Synthetic job','Synthetic zone',5,$4)",[ws,job,ws===w?'QUALTIA-PROD':'SPCE-VAC-068',usr]);
 await db.query("insert into cl360_saas_vacancy_recruiters(workspace_id,vacancy_id,user_id,assigned_by) values($1,$2,$3,$3)",[ws,job,usr]);
}
await db.query("insert into workspace_members values($1,$2,'chat_agent','active')",[w,sup]);
await db.query("insert into cl360_saas_memberships values($1,$2,'supervisor','active')",[w,sup]);
await db.query("insert into cl360_saas_supervisor_activation values($1,$2,true)",[w,sup]);
const now=ms(),until=iso(now+86400000),scope={workspace_id:w,vacancy_id:v,revision:1},notice='synthetic-notice-v1';
const vacancy={...scope,roleType:'production',questions:[{...scope,key:'traslado',variant:'zone',status:'approved',source_ref:'synthetic-fixture',valid_until:until},{...scope,key:'experiencia',variant:'related',status:'approved',source_ref:'synthetic-fixture',valid_until:until}],title:'Synthetic job',reference:'QA-001',zone:'Synthetic zone',status:'active',verified_at:iso(now-1000),valid_until:until,notice:{...scope,version:notice,path:'/aviso-privacidad/',controller:'Empresa ficticia',status:'approved',valid_until:until},facts:[{...scope,topic:'shift',text:'Disponibilidad de horario.',status:'approved',valid_until:until}]};
const context={...scope,verified:true,automationOn:true,humanOwner:false,optedOut:false,session_id:session,channel:'web',authenticatedSession:true,sessionExpiresAt:until};
let state=null;
const event=(kind,extra={})=>{const result=planInterview({vacancy,context,now,state,event:{kind,id:randomUUID(),received_at:iso(now),...extra}});if(result.state)state=result.state;return result};
await check('F3 orientation and consent before structured answers',async()=>{assert.equal(event('start').kind,'orientation');assert.equal(event('action',{action:'begin'}).kind,'consent_required');assert.equal(event('text',{text:'sí'}).kind,'consent_required');assert.equal(state.consent,null);assert.equal(event('action',{action:'consent_accept'}).kind,'question');assert.equal(state.consent.notice_version,notice);assert.equal(event('text',{text:'sí'}).kind,'question');assert.equal(event('text',{text:'no'}).kind,'await_contact');assert.deepEqual(state.answers,{traslado:'si',experiencia:'no'})});
// Synthetic trusted adapter: actual contact writer and persistence are pending, not exercised.
await check('F3 receipt exact scope, then F1 authenticated canonical intake',async()=>{
 const proof={...scope,verified:true,id:receipt,session_id:session,notice_version:notice,consent_event_id:state.consent.event_id};
 assert.equal(event('contact_receipt',{receipt:{...proof,workspace_id:w2}}).kind,'blocked');
 assert.equal(event('contact_receipt',{receipt:proof}).kind,'complete');
 await db.query("insert into cl360_saas_private.qual_intake_queue(id,workspace_id,vacancy_id,recruiter_id,name,phone,notice_version) values($1,$2,$3,$4,'Synthetic person','0000000000',$5)",[receipt,w,v,u,notice]);
});
await actor(u);const taken=await calls('cl360_saas_central_intake_take',[w,'web_qualtia',v,receipt,true]),a=taken.application_id;
const evidence=()=>calls('cl360_saas_central_intake_evidence',[w,a]);
const dossier=()=>calls('cl360_dossier_snapshot',[w,a]);
const history=()=>calls('cl360_saas_application_history',[w,a]);
const interviews=()=>calls('cl360_saas_interview_history',[w,a]);
const app=async()=>{const z=await calls('cl360_saas_recruiter_snapshot',[w]);return z.applications.find(x=>x.id===a)};
const view=async()=>tracker.derive(await app(),w,{history:await history(),intake:await evidence(),interviews:await interviews(),dossier:await dossier()});
const step=(x,k)=>x.steps.find(s=>s.id===k).state;
await check('F1 idempotent application + F2 only verified points green',async()=>{assert.equal(taken.created,true);assert.equal((await calls('cl360_saas_central_intake_take',[w,'web_qualtia',v,receipt,true])).application_id,a);assert.equal((await evidence()).sources[0].receipt_id,receipt);const x=await view();assert.equal(step(x,'registered'),'verified');assert.equal(step(x,'intake'),'verified');assert.equal(step(x,'preinterview'),'pending');assert.equal(step(x,'hired'),'pending')});
await root();const person=(await one('select person_id from cl360_saas_applications where workspace_id=$1 and id=$2',[w,a])).person_id;
await db.query("insert into cl360_saas_private.eterni_web_queue(id,workspace_id,vacancy_id,recruiter_id,name,phone,notice_version) values($1,$2,$3,$4,'Other synthetic person','0000000000',$5)",[receipt2,w2,v2,u2,notice]);
await actor(u2);const other=await calls('cl360_saas_central_intake_take',[w2,'web_freelance',v2,receipt2,true]);
await check('same number in another tenant remains independent, foreign access denied',async()=>{assert.notEqual(other.application_id,a);await no(evidence);await no(dossier);await no(history);await no(interviews);await no(()=>rpc('select public.cl360_saas_cohort_report($1,current_date-2,current_date+2)',[w]))});
await actor(u);
await check('F6 checklist from actual receipt; explicit verification vs declaration',async()=>{
 assert.equal(await calls('cl360_dossier_publish_profile',[w,v,0,['shift_availability','relevant_experience'],true]),1);
 const record=(key,seq,r,state,method)=>calls('cl360_dossier_record',[w,a,1,key,seq,r,'web_qualtia',receipt,state,method,true]);
 const declared=await record('relevant_experience',0,id(20),'declared_no','self_report');assert.equal((await dossier()).humanConfirmedCount,0);assert.equal(step(await view(),'dossier'),'review');
 await record('relevant_experience',declared,id(21),'human_confirmed','human_interview');await record('shift_availability',0,id(22),'human_confirmed','human_interview');assert.equal((await dossier()).documentationComplete,true);assert.equal(step(await view(),'dossier'),'verified');
});
// Messenger fixtures are synthetic provider receipts, not a real network signature or transport.
await root();
await exec(`alter table public.conversations add column metadata jsonb default '{}'::jsonb;
create table public.channel_connections(id uuid,workspace_id uuid,provider text,channel text,external_resource_id text,display_name text,status text,ownership_mode text,capabilities jsonb,legacy_config_table text,legacy_config_id text);
create table public.messenger_channel_configs(id uuid,workspace_id uuid,page_id text,status text,access_token_secret_id uuid);
create table public.conversation_messages(id uuid primary key,workspace_id uuid,conversation_id uuid,contact_id uuid,direction text,message_type text,external_message_id text,sent_at timestamptz,body text,status text,metadata jsonb);
create table public.webhook_receipts(provider text,page_id text,status text,external_event_id text,payload jsonb);
create table public.cl360_saas_messenger_send_claims(workspace_id uuid,conversation_id uuid,completed_at timestamptz);
create table public.ai_agent_conversations(workspace_id uuid,conversation_id uuid,human_takeover bool);
create table public.ai_auto_reply_jobs(workspace_id uuid,page_id text,status text);
create table public.automation_delivery_jobs(workspace_id uuid,channel text,status text);`);
for(const p of ['../cl360-thay-tenants-local/private/thay-tenant-config.sql','../cl360-thay-tenants-local/private/thay-tenant-draft-queue.sql','../cl360-thay-tenants-local/private/thay-tenant-egress-v2.sql','../cl360-phase4-followup-local/private/thay-followup.sql'])await exec(read(p));
const [conn,cfg,conv,contact,incoming,outgoing,draft,lease]=Array.from({length:8},(_,i)=>id(80+i));
const page='9000100',psid='9000101',mid='synthetic-in',outmid='synthetic-out',external=page+':'+mid;
await db.query("insert into messenger_channel_configs values($1,$2,$3,'connected',$4)",[cfg,w,page,id(88)]);
await db.query("insert into channel_connections values($1,$2,'meta_direct','messenger',$3,'Synthetic company','connected','client_owned',$5,'messenger_channel_configs',$4)",[conn,w,page,cfg,JSON.stringify({receive_messages:true,send_messages:true})]);
await db.query("insert into cl360_saas_private.thay_tenant_admin(workspace_id,actor_id,enabled) values($1,$2,true)",[w,u]);
await actor(u);
const settings=await calls('cl360_saas_thay_config_write',[w,conn,0,'automatic','professional',3,['zone','shift']]);assert.equal(settings.dispatch_enabled,false);
await root();
await db.query("insert into cl360_saas_private.thay_tenant_runtime values($1,$2,1,now()-interval '5 minutes',now()+interval '1 hour',true,10)",[w,conn]);
await db.query("insert into cl360_saas_private.thay_tenant_transport_owner(workspace_id,connection_id,page_id,mode) values($1,$2,$3,'thay')",[w,conn,page]);
await db.query("insert into public.contacts values($1,$2)",[w,contact]);
await db.query("insert into public.conversations values($1,$2,$3,'open','messenger',$4,jsonb_build_object('page_id',$5::text,'psid',$6::text))",[w,conv,contact,u,page,psid]);
await db.query("insert into public.cl360_saas_messenger_thread_access values($1,$2,true)",[w,conv]);
await db.query("insert into conversation_messages values($1,$2,$3,$4,'incoming','text',$5,now()-interval '75 seconds','Hola','received','{}')",[incoming,w,conv,contact,external]);
await db.query("insert into webhook_receipts values('messenger',$1,'completed',$2,$3)",[page,external,JSON.stringify({page_id:page,event:{sender:{id:psid},recipient:{id:page},message:{mid,text:'Hola'}}})]);
await db.query("insert into cl360_saas_private.thay_tenant_draft_jobs(id,workspace_id,connection_id,conversation_id,incoming_id,provider_event_id,settings_revision,state) values($1,$2,$3,$4,$5,$6,1,'completed')",[draft,w,conn,conv,incoming,external]);
await db.query("insert into cl360_saas_private.thay_tenant_egress_leases(id,workspace_id,connection_id,conversation_id,request_id,owner_generation,sender_kind,draft_id,state,provider_mid,created_at) values($1,$2,$3,$4,$5,1,'thay',$6,'recorded',$7,now()-interval '70 seconds')",[lease,w,conn,conv,id(89),draft,outmid]);
await db.query("insert into conversation_messages values($1,$2,$3,$4,'outgoing','text',$5,now()-interval '65 seconds','Synthetic response','sent',jsonb_build_object('page_id',$6::text,'psid',$7::text))",[outgoing,w,conv,contact,page+':'+outmid,page,psid]);
await actor(u);
await check('F1 Messenger human link does not fabricate consent; same candidate stays one record',async()=>{
 const r=await calls('cl360_saas_messenger_application_link_command',[w,conv,a,'link',true]);assert.equal(r.changed,true);
 const src=(await evidence()).sources.find(x=>x.source==='messenger_link');assert.equal(src.notice_version,null);assert.equal(src.receipt_id,null);
 assert.equal((await calls('cl360_saas_recruiter_snapshot',[w])).total,1);
});
const reserve=()=>calls('cl360_thay_followup_reserve',[w,conn,lease]);
await check('F4 no follow-up without separate opt-in, then one draft; takeover cancels',async()=>{
 await no(reserve);await actor(u,'service_role');assert.equal(await reserve(),null);await root();
 await db.query("insert into cl360_saas_private.thay_followup_gate values($1,$2,1,true,now()+interval '1 hour',10)",[w,conn]);
 await actor(u,'service_role');assert.equal(await reserve(),null);await root();
 await db.query("insert into cl360_saas_private.thay_followup_consent values($1,$2,$3,$4,(select sent_at from conversation_messages where id=$4),null)",[w,conn,conv,incoming]);
 await actor(u,'service_role');const job=await reserve();assert(job);assert.equal(await reserve(),null);
 const f=await calls('cl360_thay_followup_materialize',[w,conn,job]);assert.equal(f.template_key,'gentle_followup_v1');assert.equal(f.dispatch_enabled,false);assert.equal(await calls('cl360_thay_followup_materialize',[w,conn,job]),null);
 await root();await db.query("insert into ai_agent_conversations values($1,$2,true)",[w,conv]);await actor(u,'service_role');
 assert.equal(await calls('cl360_thay_followup_materialize',[w,conn,job]),null);await root();
 assert.equal((await one("select state from cl360_saas_private.thay_followup_jobs where id=$1",[job])).state,'cancelled');await actor(u);
});
const advance=(version,stage)=>calls('cl360_saas_advance_application',[w,a,version,stage]);
await check('human contact is a canonical explicit transition, stale requests fail',async()=>{assert.equal((await advance(1,'contacted')).stage,'contacted');await no(()=>advance(1,'contacted'));assert.equal(step(await view(),'contacted'),'verified')});
const subject={workspaceId:w,applicationId:a,recruiterId:u,personId:person}, staff={workspaceId:w,userId:u,authenticated:true};
const t=ms(),slot={slotId:id(50),startsAt:iso(t+15000),endsAt:iso(t+20000),mode:'phone',location:null};
const getAvailability=()=>calls('cl360_saas_agenda_verify_slots',[w,a,JSON.stringify([slot]),iso(t-1000),iso(t+3600000),null]);
const doInterview=p=>calls('cl360_saas_interview_command',Object.values(p));
let offer,book,confirmed,missed;
await check('F5 actual scheduling and reprogramming, no invented confirmation',async()=>{
 const req=(request,action,interview,version,start,end)=>[w,a,request,action,interview,version,start,end,'phone',null];
 const initial=await calls('cl360_saas_interview_command',req(id(41),'schedule',null,null,iso(t+4000),iso(t+6500)));
 const reprogrammed=await calls('cl360_saas_interview_command',req(id(42),'reschedule',initial.id,initial.version,iso(t+7500),iso(t+10000)));
 assert.equal(reprogrammed.status,'scheduled');assert.equal(reprogrammed.version,2);missed=reprogrammed;
 await no(()=>calls('cl360_saas_interview_command',[w,a,id(43),'no_show',missed.id,missed.version,null,null,null,null]));
});
await check('F5 actual slot verifier plus accepted offer and canonical schedule',async()=>{
 const available=await getAvailability();
 offer=propose({subject,availability:available,now:iso(ms()),expiresAt:iso(t+10000),timezone:'America/Mexico_City',offerId:id(51),scheduleRequestId:id(52),confirmRequestId:id(53)});
 const accepted=await accept(offer,null,{now:iso(ms()),verifyAcceptance:async()=>({...subject,offerId:offer.offerId,slotId:slot.slotId,evidenceId:id(54),explicit:true,origin:'candidate_authenticated'})});
 const fresh=await getAvailability(); const approved=approveBooking(accepted,{actor:staff,now:iso(ms()),availability:fresh,expectedRevision:accepted.revision});
 const cmd=scheduleCommand(approved,staff);const saved=await doInterview(cmd);
 const retry=await doInterview(cmd);assert.equal(retry.id,saved.id);assert.equal(retry.recorded,false);
 const canonical=(await interviews()).interviews.find(i=>i.id===saved.id);
 book=observeScheduled(approved,{...subject,requestId:cmd.p_request,requestAction:'schedule',id:saved.id,version:canonical.version,status:canonical.status,startsAt:canonical.starts_at,endsAt:canonical.ends_at,mode:canonical.mode,location:canonical.location},staff);
 assert.equal(step(await view(),'appointment'),'verified');assert.equal(step(await view(),'attendance'),'pending');
 assert.equal((await getAvailability()).declaredSlots.length,0);
});
await check('F5 confirmation receipt distinct, reminder cannot send',async()=>{
 const cmd=confirmationCommand(book,staff,iso(ms())),r=await doInterview(cmd);
 const c=(await interviews()).interviews.find(x=>x.id===r.id);
 confirmed=observeConfirmed(book,{...subject,requestId:cmd.p_request,requestAction:'confirm',id:c.id,version:c.version,status:c.status},staff);
 assert.equal(confirmed.status,'confirmed');assert.equal(reminderDraft(confirmed,{now:iso(ms()),consent:null,transport:null}).send,false);
 await no(()=>doInterview({...cmd,p_request:id(55),p_action:'attend',p_version:c.version}));
});
await check('F7 report and ANDY follow-up worklist only current recruiter',async()=>{
 const task=await calls('cl360_saas_followup_command',[w,a,id(61),'create',null,null,iso(t+3600000),'review','synthetic fixture']);
 assert.equal(task.recorded,true);const att=await calls('cl360_saas_andy_operational_attention',[w]);assert(att.items.some(x=>x.application_id===a));assert(!JSON.stringify(att).includes('synthetic fixture'));
 await actor(sup);const r=await rpc("select public.cl360_saas_cohort_report($1,current_date-2,current_date+2)",[w]);assert.equal(r.scope,'workspace_aggregate');assert.equal(r.counts.people,1);assert.equal(r.effective_contracts,null);await no(history);await actor(u);
});
await new Promise(resolve=>setTimeout(resolve,Math.max(0,t+15300-ms())));
await check('F5 no-show recorded only after end, not counted as attended',async()=>{
 const r=await calls('cl360_saas_interview_command',[w,a,id(44),'no_show',missed.id,missed.version,null,null,null,null]);
 assert.equal(r.status,'no_show');assert.equal(step(await view(),'attendance'),'review');
 const rep=await rpc("select public.cl360_saas_cohort_report($1,current_date-2,current_date+2)",[w]);
 assert.equal(rep.attendance.no_show_interviews,1);assert.equal(rep.attendance.attended_interviews,0);
});
await check('attendance and hiring use separate authenticated canonical RPCs',async()=>{
 const command=actionCommand(confirmed,{actor:staff,requestId:id(56),action:'attend',expectedVersion:confirmed.interview.version,now:iso(ms())});
 const result=await doInterview(command);assert.equal(result.status,'attended');assert.equal(step(await view(),'attendance'),'verified');
 assert.equal((await advance(2,'evaluation')).stage,'evaluation');assert.equal(step(await view(),'hired'),'pending');
 assert.equal((await advance(3,'hired')).stage,'hired');assert.equal(step(await view(),'hired'),'verified');
 const r=await rpc("select public.cl360_saas_cohort_report($1,current_date-2,current_date+2)",[w]);assert.equal(r.counts.people,1);assert.equal(r.counts.hired_stage_people,1);assert.equal(r.attendance.attended_interviews,1);assert.equal(r.attendance.no_show_interviews,1);assert.equal(r.attendance_rate_interviews,50);assert.equal(r.effective_contracts,null);
});
await check('F8 reviewed knowledge never auto-publishes or crosses company',async()=>{
 const contextFor=(actorId,role,workspaceId=w)=>({actorId,role,workspaceId,active:true});const factVacancy={workspaceId:w,vacancyId:v,revision:1,active:true};
 const p=proposeKnowledge(contextFor(u,'recruiter'),factVacancy,{proposalId:id(70),topic:'start',fact:'immediate',evidenceKind:'staff_verified_vacancy_fact'},iso(ms()));
 const cmd={expectedRevision:1,decision:'approve_for_reviewed_catalog'};
 assert.throws(()=>reviewKnowledge(contextFor(u,'recruiter'),factVacancy,p,cmd,iso(ms())));
 assert.throws(()=>reviewKnowledge(contextFor(u2,'supervisor',w2),factVacancy,p,cmd,iso(ms())));
 assert.equal(reviewKnowledge(contextFor(sup,'supervisor'),factVacancy,p,cmd,iso(ms())).publishable,false);
});
console.log('TOTAL',pass,'INTEGRATED CHECKPOINTS PASS — simulated adapter and PGlite only, no production/no sends');
}finally{await db.close()}
