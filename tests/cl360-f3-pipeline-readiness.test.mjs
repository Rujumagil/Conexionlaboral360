import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { handler as realHandler } from '../supabase/functions/cl360-eterni-web-intake/index.ts';
const db=new PGlite({extensions:{pgcrypto}});
const release=path.resolve(import.meta.dirname,'..');
const read=f=>fs.readFileSync(f.startsWith('../')||path.isAbsolute(f)?f:path.resolve(release,f),'utf8');
const flatten=p=>read(p).replace(/^\\set.*$/gm,'').replace(/^\\ir\s+(.+)$/gm,(_,r)=>flatten(path.resolve(path.dirname(p),r.trim())));
const w='00000000-0000-0000-0000-00000000000a',other='00000000-0000-0000-0000-00000000000b';
const uid=n=>'10000000-0000-0000-0000-'+String(n).padStart(12,'0'), a=uid(2);
const digest='eef63848ef6b85ec4c2f9d875c783fb2b922bd423d02b95d9817785eed1d20a3',invite='a'.repeat(64);
const q=(s,p=[])=>db.query(s,p),sql=s=>db.exec(s),one=async(s,p=[])=>(await q(s,p)).rows[0]?.r;
async function role(r,user=''){await sql('reset role');await q("select set_config('request.jwt.claim.sub',$1,false)",[user]);await sql('set role '+r)}
async function root(){await sql('reset role')}
let n=0, issues=0;const pass=s=>console.log('PASS',++n,s),issue=s=>{issues++;console.log('BLOCKER',s)};
let fetches=0;
const env=k=>k==='CL360_FREELANCE_INTERVIEW_V2'?'true':k==='SUPABASE_URL'?'https://example.invalid':'fixture';
async function edge(body,expected=200){
 const res=await handler(new Request('https://example.invalid',{method:'POST',headers:{origin:'https://conexionlaboral360.app',apikey:'sb_publishable_17NekbDHp_ssL_Pf-CnqPg_v0acxqn3','content-type':'application/json'},body:JSON.stringify(body)}),env,async(url,init)=>{
   fetches++;const name=String(url).split('/').at(-1);assert(['cl360_freelance_interview_begin','cl360_freelance_interview_step'].includes(name));assert.equal(init.headers.Authorization,'Bearer fixture');const b=JSON.parse(init.body);
   try{await role('service_role');const keys=Object.keys(b);const data=await one('select public.'+name+'('+keys.map((k,i)=>k+' => $'+(i+1)).join(',')+') r',Object.values(b));return new Response(JSON.stringify(data));}
   catch(e){console.log('LOCAL RPC ERROR',name,e.code,e.message);return new Response(JSON.stringify({code:e.code}),{status:400})}finally{await root()}
 });
 const result=await res.json();if(expected===200)assert.equal(res.status,200,JSON.stringify(result));else assert.notEqual(res.status,200);
 return result;
}
async function begin(){const b=await edge({action:'guided_begin',ref:'ET-067',invite,noticeDigest:digest});return {...b}}
const step=(b,op,extra={})=>edge({action:'guided_step',token:b.token,revision:b.revision,op,...extra}).then(x=>({...x,token:b.token}));
async function interview(){
 let b=await begin();assert.equal(b.status,'orientation');
 b=await step(b,'begin');assert.equal(b.status,'consent_pending');
 b=await step(b,'consent_accept',{noticeDigest:digest});const keys=[];
 const answers={traslado:'si',experiencia:'si',disponibilidad:'disponible',estudios:'si',licencia:'si',documentacion:'completa',cv:'si'};
 while(b.status==='questions'){keys.push(b.question);b=await step(b,'answer',{question:b.question,value:answers[b.question]});}
 assert.deepEqual(keys,['traslado','experiencia','disponibilidad','estudios','licencia','documentacion','cv']);assert.equal(b.status,'await_contact');return b;
}
async function snap(app){return one('select public.cl360_dossier_snapshot($1,$2) r',[w,app])}
try{
 await sql(flatten(path.resolve(release,'tests/cl360-saas-vacancies.sql')).split('set role authenticated;')[0]);
 for(const x of ['interviews','calendar','followups','recruiter-kpis','andy-reminders','supervisor-report','thay-queue'])await sql(read('docs/cl360-saas-'+x+'.sql'));
 await sql(read('tests/lab/cl360-closure-extra-fixture.sql'));
 // Same trial authorization functions present in existing QA fixture; replace only isolated role fixtures.
 const trial=read('tests/lab/cl360-freelance-interview-fixture.sql');
 for(const name of ['caller_product_role','caller_recruitment_role','create_application','create_linked_application','lock_recruiter']){
  const start=trial.indexOf('CREATE OR REPLACE FUNCTION cl360_saas_private.'+name+'(');
  assert(start>=0);const finish=trial.indexOf('$function$\n;',trial.indexOf('AS $function$',start))+12;
  await sql(trial.slice(start,finish));
 }
 await sql("create or replace function cl360_saas_private.eterni_internal_grant(uuid,uuid,timestamptz,timestamptz) returns boolean language sql as $$select $1='"+w+"'::uuid and $2='"+a+"'::uuid and $3 is not null$$;");
 for(const x of ['cl360-eterni-freelance-public-listings','cl360-eterni-freelance-web','cl360-saas-current-intake-evidence','cl360-saas-freelance-pipeline','cl360-saas-freelance-pipeline-multi','cl360-saas-freelance-preinterview','cl360-saas-freelance-preinterview-intake-revocation','cl360-saas-messenger-followup-review','cl360-saas-agenda-verify-slots','cl360-saas-agenda-offers','cl360-saas-dossier-checklist','cl360-saas-cohort-supervision'])await sql(read('docs/'+x+'.sql'));
 await sql(read('docs/cl360-saas-freelance-preinterview-notice-approved.sql'));
 await role('authenticated',uid(1));
 const v=await one("select public.cl360_saas_create_vacancy($1,'SPCE-VAC-067','Operador de quinta rueda','Tultitlán, Cuautitlán y Azcapotzalco',19) r",[w]);
 assert.equal(await one('select public.cl360_saas_set_vacancy_recruiter($1,$2,$3,true) r',[w,v,a]),true);
 await root();
 await q("update public.workspaces set status='inactive',slug='cl360-trial' where id=$1",[w]);await q("update public.workspace_members set status='inactive' where workspace_id=$1 and user_id=$2",[w,a]);await q("insert into public.cl360_saas_trial_access(workspace_id,user_id,internal_granted_at,expires_at) values($1,$2,now(),now()+interval '1 day')",[w,a]);
 await q("insert into cl360_saas_private.freelance_pipeline_scope(workspace_id,vacancy_id,recruiter_id,enabled,title,partner_label,employer_label,template) values($1,$2,$3,true,'QA','QA','QA','tem')",[w,v,a]);
 console.log('ENGINE',await one('select version() r'));pass('canonical installed with synthetic trial, assigned vacancy and second tenant');
 await sql('update cl360_saas_private.eterni_web_gate set enabled=true;select cl360_saas_private.freelance_interview_prune()');
 await q("update cl360_saas_private.freelance_interview_gate set enabled=true,notice_digest=$1,invite_digest=extensions.digest(convert_to($2,'UTF8'),'sha256'),pilot_refs=array['ET-067'],expires_at=now()+interval '15 minutes'",[digest,invite]);
 await edge({action:'guided_begin',ref:'ET-024',invite,noticeDigest:digest},403);pass('scope rejects other vacancy');
 let b=await begin();await edge({action:'guided_step',token:b.token,revision:b.revision,op:'submit',name:'QA',phone:'0000000011'},403);assert.equal(await one('select count(*)::int r from cl360_saas_private.eterni_web_queue'),0);pass('no applicant or contact stored before consent');
 b=await interview();pass('approved notice and seven vacancy-specific typed questions via actual Edge handler and SQL');
 const done=await step(b,'submit',{name:'Persona QA manual',phone:'0000000011'});assert.equal(done.status,'complete');const replay=await step(b,'submit',{name:'Persona QA manual',phone:'0000000011'});assert.equal(replay.status,'complete');assert.equal(await one('select count(*)::int r from cl360_saas_private.eterni_web_queue'),1);pass('one durable receipt, stale retry does not duplicate');
 const receipt=await one('select id r from cl360_saas_private.eterni_web_queue');
 await role('authenticated',uid(5));await assert.rejects(one('select public.cl360_eterni_web_take($1,$2,$3) r',[w,v,receipt]));pass('other company cannot take receipt');
 await role('authenticated',a);assert.equal(await one('select public.cl360_eterni_web_take($1,$2,$3) r',[w,v,receipt]),true);assert.equal(await one('select public.cl360_eterni_web_take($1,$2,$3) r',[w,v,receipt]),true);
 await root();const app=await one('select application_id r from cl360_saas_private.eterni_web_queue where id=$1',[receipt]);assert.equal(await one('select count(*)::int r from public.cl360_saas_applications'),1);pass('manual take idempotent, exact canonical application');
 await role('authenticated',a);assert.ok((await one('select public.cl360_saas_freelance_interview_evidence($1,$2) r',[w,app])).preinterview);
 const keys=['education_certificate','relevant_experience','shift_availability','commute_feasibility','license_valid','documents_ready','cv_ready'];
 assert.equal(await one('select public.cl360_dossier_publish_profile($1,$2,0,$3,true) r',[w,v,keys]),1);
 let d=await snap(app);assert.equal(d.documentationComplete,false);assert.equal(d.humanConfirmedCount,0);
 for(const k of keys){await one("select public.cl360_dossier_record($1,$2,1,$3,0,$4,'human_confirmed',$5,true) r",[w,app,k,randomUUID(),['education_certificate','license_valid','documents_ready','cv_ready'].includes(k)?'offline_document_seen':'human_interview']);}
 d=await snap(app);assert.equal(d.documentationComplete,true);assert.equal(d.humanConfirmedCount,7);pass('seven objective dossier checks; declarations never treated as verified');
 await one("select public.cl360_saas_advance_application($1,$2,1,'contacted') r",[w,app]);
 const offer=randomUUID(),ts=h=>new Date(Date.now()+h*3600000).toISOString(),cmd=(op,ver,rest=[])=>one('select public.cl360_saas_agenda_offer_command($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) r',[w,app,offer,randomUUID(),op,ver,...Array.from({length:9},(_,i)=>rest[i]??null)]);
 assert.equal((await cmd('offer',null,[ts(4),ts(5),'phone',null,'America/Mexico_City',ts(1)])).status,'offered');await assert.rejects(cmd('book',1));assert.equal((await cmd('accept_manual',1)).status,'accepted');assert.equal((await cmd('book',2)).status,'scheduled');assert.equal((await cmd('confirm',3)).status,'confirmed');pass('agenda: explicit acceptance before booking and confirmation');
 const pp=await one('select public.cl360_saas_freelance_pipeline_v2($1,$2,1) r',[w,v]);assert.equal(pp.total,1);assert.equal(pp.items[0].id,app);pass('one candidate visible in exact private pipeline');
 await root();await sql(read('docs/cl360-saas-f3-autoregistration.candidate.sql'));await q("insert into cl360_saas_private.f3_registration_scope(workspace_id,vacancy_id,recruiter_id,enabled,expires_at,max_registrations) values($1,$2,$3,true,now()+interval '10 minutes',2)",[w,v,a]);
 await sql(read('docs/cl360-saas-f3-autoregistration-evidence.candidate.sql'));
 await sql(read('docs/cl360-saas-f3-pipeline-readiness.candidate.sql'));
 const autoB=await interview();const auto=await step(autoB,'submit',{name:'Persona QA automatica',phone:'0000000012'});assert.equal(auto.status,'complete');const autoApp=await one("select application_id r from cl360_saas_private.f3_registration_ledger where state='registered'");assert.ok(autoApp);pass('candidate auto-registration produces an actual linked application with technical actor');
 await role('authenticated',a);const te=await one('select public.cl360_saas_f3_registered_evidence($1,$2) r',[w,autoApp]);assert.ok(te.automatic_registration);
 const origin=await one('select public.cl360_saas_current_intake_evidence($1,$2) r',[w,autoApp]);const ev=await one('select public.cl360_saas_freelance_interview_evidence($1,$2) r',[w,autoApp]);const ds=await snap(autoApp);
 const progress=()=>one('select public.cl360_saas_f3_pipeline_readiness($1,$2) r',[w,autoApp]);
 let view=await progress();assert.equal(view.phase,'preinterview_complete');assert.equal(view.contactReceived,true);assert.equal(view.preinterviewComplete,true);assert.equal(view.humanContactRecorded,false);assert.equal(view.readyForCitation,false);assert.equal(view.canonicalStage,'new');assert.equal(view.pilotGateActive,true);assert.equal(view.autoRegistrationScopeActive,true);pass('projection uses trusted receipt; no invented human contact or eligibility');
 if(origin.sources.length!==1||!ev.preinterview||!ds.canReview)issue('auto registration evidence not recognized by existing origin, interview and dossier readers');
 else {pass('auto registration links all canonical evidence');
 assert.equal(ds.documentationComplete,false);
 await one("select public.cl360_dossier_record($1,$2,1,'license_valid',0,$3,'human_confirmed','offline_document_seen',true) r",[w,autoApp,randomUUID()]);
 assert.equal((await snap(autoApp)).humanConfirmedCount,1);
 pass('auto-created dossier accepts explicit human verification only');
 for(const k of keys.filter(x=>x!=='license_valid')) await one("select public.cl360_dossier_record($1,$2,1,$3,0,$4,'human_confirmed',$5,true) r",[w,autoApp,k,randomUUID(),['education_certificate','documents_ready','cv_ready'].includes(k)?'offline_document_seen':'human_interview']);
 assert.equal((await snap(autoApp)).documentationComplete,true);
 view=await progress();assert.equal(view.phase,'ready_to_cite');assert.equal(view.readyForCitation,true);assert.equal(view.humanConfirmedCount,7);assert.equal(view.canonicalStage,'new');pass('listo para citar derives only from complete explicit human dossier; ATS unchanged');
 await one("select public.cl360_saas_advance_application($1,$2,1,'contacted') r",[w,autoApp]);
 const autoStarts=Date.now()+8000,autoOffer=randomUUID(), autoCmd=(op,ver,rest=[])=>one('select public.cl360_saas_agenda_offer_command($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) r',[w,autoApp,autoOffer,randomUUID(),op,ver,...Array.from({length:9},(_,i)=>rest[i]??null)]);
 assert.equal((await autoCmd('offer',null,[new Date(autoStarts).toISOString(),new Date(autoStarts+60000).toISOString(),'phone',null,'America/Mexico_City',new Date(autoStarts-1000).toISOString()])).status,'offered');assert.equal((await autoCmd('accept_manual',1)).status,'accepted');assert.equal((await autoCmd('book',2)).status,'scheduled');assert.equal((await autoCmd('confirm',3)).status,'confirmed');pass('auto-created candidate completes human dossier and confirmed appointment');
 view=await progress();assert.equal(view.phase,'interview_confirmed');assert.equal(view.latestInterview,'confirmed');assert.equal(view.readyForCitation,false);assert.equal(view.humanContactRecorded,true);
 const offered=await one('select public.cl360_saas_agenda_offer_snapshot($1,$2) r',[w,autoApp]);const ix=offered.offers.find(x=>x.id===autoOffer);
 assert.ok(ix.interview_id);const iv=ix.canonical_version;
 const attendRequest=randomUUID(), attend=()=>one('select public.cl360_saas_interview_command($1,$2,$3,$4,$5,$6,null,null,null,null) r',[w,autoApp,attendRequest,'attend',ix.interview_id,iv]);
 await assert.rejects(attend());assert.equal((await progress()).attendanceRecorded,false);pass('cannot fabricate attendance before start');
 await one("select public.cl360_saas_advance_application($1,$2,2,'interview') r",[w,autoApp]);assert.equal((await progress()).attendanceRecorded,false);
 await new Promise(resolve=>setTimeout(resolve,Math.max(0,autoStarts-Date.now()+250)));
 const attended=await attend();assert.equal(attended.status,'attended');assert.equal(attended.recorded,true);const duplicate=await attend();assert.equal(duplicate.recorded,false);
 view=await progress();assert.equal(view.phase,'interview_attended');assert.equal(view.attendanceRecorded,true);assert.equal(view.hiredRecorded,false);pass('actual human attend, replay idempotent; no automatic hire');
 await one("select public.cl360_saas_advance_application($1,$2,3,'evaluation') r",[w,autoApp]);
 const h=await one("select public.cl360_saas_advance_application($1,$2,4,'hired') r",[w,autoApp]);
 assert.equal(h.stage,'hired');await assert.rejects(one("select public.cl360_saas_advance_application($1,$2,4,'hired') r",[w,autoApp]));
 view=await progress();assert.equal(view.phase,'hired_recorded');assert.equal(view.hiredRecorded,true);assert.equal(view.dossierComplete,true);assert.equal(view.reviewRequired,false);assert.equal(view.canonicalVersion,5);pass('actual human hiring; stale retry denied; exact canonical hire evidence');
 await root();assert.equal(await one("select count(*)::int r from public.cl360_saas_application_events where workspace_id=$1 and application_id=$2 and after_stage='hired' and actor_user_id=$3",[w,autoApp,a]),1);await role('authenticated',a);pass('one human hire event, not the technical actor');

 const apipe=await one('select public.cl360_saas_freelance_pipeline_v2($1,$2,1) r',[w,v]);assert.equal(apipe.total,2);assert.ok(apipe.items.some(x=>x.id===autoApp));pass('both records visible only in exact private vacancy pipeline');
 await role('authenticated',uid(5)); await assert.rejects(snap(autoApp));await assert.rejects(progress()); await assert.rejects(one('select public.cl360_saas_f3_registered_evidence($1,$2) r',[w,autoApp]));pass('auto-created evidence remains tenant isolated');
 await role('authenticated',a);assert.equal(await one('select public.cl360_eterni_web_take($1,$2,$3) r',[w,v,await (async()=>{await root();const receipt=await one('select receipt_id r from cl360_saas_private.f3_registration_ledger where application_id=$1',[autoApp]);await role('authenticated',a);return receipt})()]),true);
 await root();assert.equal(await one('select count(*)::int r from public.cl360_saas_applications'),2);pass('manual take replay cannot double-register auto-created candidate');
 await step(auto,'withdraw');await role('authenticated',a);
 assert.equal((await one('select public.cl360_saas_f3_registered_evidence($1,$2) r',[w,autoApp])).automatic_registration,null);
 assert.equal((await one('select public.cl360_saas_current_intake_evidence($1,$2) r',[w,autoApp])).sources.length,0);
 assert.equal((await one('select public.cl360_saas_freelance_interview_evidence($1,$2) r',[w,autoApp])).preinterview,null);
 assert.equal((await snap(autoApp)).canReview,false);assert.equal((await snap(autoApp)).documentationComplete,false);
 pass('withdrawal revokes all automatic evidence, including dossier status');
 view=await progress();assert.equal(view.phase,'hired_recorded');assert.equal(view.hiredRecorded,true);assert.equal(view.preinterviewComplete,false);assert.equal(view.dossierComplete,false);assert.equal(view.readyForCitation,false);assert.equal(view.reviewRequired,true);pass('withdrawal invalidates consent and readiness; actual human hire preserved without fabricated viability');
 await root();assert.equal(await one("select has_function_privilege('anon','public.cl360_saas_f3_pipeline_readiness(uuid,uuid)','execute') r"),false);
 assert.equal(await one("select has_function_privilege('service_role','public.cl360_saas_f3_pipeline_readiness(uuid,uuid)','execute') r"),false);
 assert.equal(await one("select has_function_privilege('authenticated','public.cl360_saas_f3_pipeline_readiness(uuid,uuid)','execute') r"),true);
 await role('authenticated',a);pass('RPC execute only authenticated, exact assigned recruiter; no direct write');

 assert.ok((await one('select public.cl360_saas_freelance_interview_evidence($1,$2) r',[w,app])).preinterview);assert.equal((await snap(app)).documentationComplete,true);pass('manual origin and dossier unchanged after candidate bridge');
 }
 // A human must explicitly record a no-show after the appointment's end. This
 // never makes a candidate hired/qualified, and exposes review instead of readiness.
 await role('authenticated',a);
 const priorOffers=await one('select public.cl360_saas_agenda_offer_snapshot($1,$2) r',[w,app]);const priorOffer=priorOffers.offers.find(x=>x.id===offer), rid=priorOffer.interview_id;
 const newStart=Date.now()+5000,newEnd=newStart+1000;
 const reschedule=()=>one("select public.cl360_saas_interview_command($1,$2,$3,'reschedule',$4,$5,$6,$7,'phone',null) r",[w,app,randomUUID(),rid,priorOffer.canonical_version,new Date(newStart).toISOString(),new Date(newEnd).toISOString()]);
 const rescheduled=await reschedule();assert.equal(rescheduled.status,'scheduled');const noShowRequest=randomUUID(),noShow=()=>one("select public.cl360_saas_interview_command($1,$2,$3,'no_show',$4,$5,null,null,null,null) r",[w,app,noShowRequest,rid,rescheduled.version]);
 await assert.rejects(noShow());await new Promise(resolve=>setTimeout(resolve,Math.max(0,newEnd-Date.now()+200)));
 assert.equal((await noShow()).status,'no_show');assert.equal((await noShow()).recorded,false);
 const manualView=await one('select public.cl360_saas_f3_pipeline_readiness($1,$2) r',[w,app]);assert.equal(manualView.latestInterview,'no_show');assert.equal(manualView.phase,'review');assert.equal(manualView.readyForCitation,false);assert.equal(manualView.hiredRecorded,false);pass('rescheduled same interview + explicit no-show after end, replay idempotent; review only');
 await root();await sql('update cl360_saas_private.freelance_interview_gate set enabled=false;update cl360_saas_private.f3_registration_scope set enabled=false');
 await role('authenticated',a);const closed=await one('select public.cl360_saas_f3_pipeline_readiness($1,$2) r',[w,app]);
 assert.equal(closed.pilotGateActive,false);assert.equal(closed.autoRegistrationScopeActive,false);assert.equal(closed.preinterviewComplete,true);assert.equal(closed.dossierComplete,true);assert.equal(closed.latestInterview,'no_show');pass('closed pilot gates do not imply active automation or erase actual historical evidence');
 console.log('TOTAL',n,'PASS',issues,'BLOCKERS',fetches,'local edge RPC calls; no external fetch');if(issues)process.exitCode=2;
}finally{await db.close()}

function handler(req,env,fetcher){return realHandler(req,env,(url,opt)=>String(url).endsWith("/rpc/cl360_public_abuse_take")?Promise.resolve(new Response("true")):fetcher(url,opt))}
