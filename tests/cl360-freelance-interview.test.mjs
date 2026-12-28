import {handler as realHandler} from '../supabase/functions/cl360-eterni-web-intake/index.ts';
import {PGlite} from '@electric-sql/pglite';
import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const db=new PGlite({extensions:{pgcrypto}}),read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const w='e0000000-0000-4000-9000-000000000002',a='e0000000-0000-4000-9000-000000000003',o='e0000000-0000-4000-9000-000000000001',v='e0000000-0000-4000-9000-000000000005',v2='e0000000-0000-4000-9000-000000000006',other='e0000000-0000-4000-9000-000000000004';
const exec=s=>db.exec(s),q=(s,p=[])=>db.query(s,p),rpc=async(s,p=[])=>(await q(s,p)).rows[0].r,root=()=>exec('reset role');
const as=async(role,actor='')=>{await root();await q("select set_config('request.jwt.claim.sub',$1,false)",[actor]);await exec('set role '+role)};
const digest='eef63848ef6b85ec4c2f9d875c783fb2b922bd423d02b95d9817785eed1d20a3',invite='f'.repeat(64);
const begin=(ref,code=invite,dig=digest)=>rpc('select public.cl360_freelance_interview_begin($1,$2,$3) r',[ref,code,dig]);
const step=(token,rev,action,key=null,value=null,name=null,phone=null,notice=action==='consent_accept'?digest:null)=>rpc('select public.cl360_freelance_interview_step($1,$2,$3,$4,$5,$6,$7,$8) r',[token,rev,action,key,value,name,phone,notice]);
const evidence=app=>rpc('select public.cl360_saas_freelance_interview_evidence($1,$2) r',[w,app]);
let count=0;const check=async(name,fn)=>{await fn();console.log('PASS',++count,name)};
const answers={traslado:'si',experiencia:'no',disponibilidad:'confirmar',estudios:'revisar',licencia:'si',documentacion:'revisar',cv:'preparar'};
async function complete(ref){const b=await begin(ref);let s=await step(b.token,b.revision,'begin');s=await step(b.token,s.revision,'consent_accept');const questions=[];while(s.status==='questions'){questions.push(s.question);s=await step(b.token,s.revision,'answer',s.question,answers[s.question]);}return {token:b.token,s,questions}}
try {
 await exec(read('./lab/cl360-freelance-interview-fixture.sql'));
 await q('insert into organizations values($1,\'active\')',[o]);await q("insert into workspaces(id,organization_id,status,workspace_type,slug) values($1,$2,'inactive','client','cl360-trial')",[w,o]);
 await q("insert into cl360_saas_workspaces values($1,'active')",[w]);await q("insert into workspace_members values($1,$2,'viewer','inactive')",[w,a]);await q("insert into cl360_saas_memberships values($1,$2,'recruiter','active')",[w,a]);
 await q("insert into cl360_saas_trial_access(workspace_id,user_id,internal_granted_at,expires_at) values($1,$2,now(),now()+interval '1 day')",[w,a]);
 for(const [id,code,title,loc,target] of [[v,'SPCE-VAC-024','Guardia de seguridad · 12x12','Cuauhtémoc, CDMX',1],[v2,'SPCE-VAC-067','Operador de quinta rueda','Tultitlán, Cuautitlán y Azcapotzalco',19]]){
 await q("insert into cl360_saas_vacancies(workspace_id,id,code,title,location,target,created_by) values($1,$2,$3,$4,$5,$6,$7)",[w,id,code,title,loc,target,a]);
 await q("insert into cl360_saas_vacancy_recruiters(workspace_id,vacancy_id,user_id,assigned_by) values($1,$2,$3,$3)",[w,id,a]);}
 await exec(read('../docs/cl360-eterni-freelance-public-listings.sql'));await exec(read('../docs/cl360-eterni-freelance-web.sql'));await exec(read('../docs/cl360-saas-freelance-preinterview.sql'));await exec(read('../docs/cl360-saas-freelance-preinterview-notice-approved.sql'));
 await exec('update cl360_saas_private.eterni_web_gate set enabled=true');
 await as('service_role');await check('new gate defaults closed',async()=>assert.rejects(begin('ET-024')));
 await root();await exec('select cl360_saas_private.freelance_interview_prune()');await q("update cl360_saas_private.freelance_interview_gate set enabled=true,notice_digest=$1,invite_digest=extensions.digest(convert_to($2,'UTF8'),'sha256'),pilot_refs=array['ET-024','ET-067'],expires_at=now()+interval '1 day'",[digest,invite]);
 for(const role of ['anon','authenticated']){await as(role,a);await check(role+' cannot invoke interview or read sessions',async()=>{await assert.rejects(begin('ET-024'));await assert.rejects(q('select * from cl360_saas_private.freelance_interview_sessions'))})}
 await as('service_role');await check('unapproved ref denied',async()=>assert.rejects(begin('ET-066')));
 await check('pilot invitation and notice exact',async()=>{await assert.rejects(begin('ET-024','b'.repeat(64)));await assert.rejects(begin('ET-024',invite,'a'.repeat(64)));});
 const b=await begin('ET-024');assert.equal(b.status,'orientation');
 await check('token is opaque and invalid credentials rejected',async()=>{assert.match(b.token,/^[a-f0-9]{64}$/);await assert.rejects(step('f'.repeat(64),1,'read'))});
 await check('no structured answer or contact before consent',async()=>{await assert.rejects(step(b.token,1,'answer','traslado','si'));await assert.rejects(step(b.token,1,'submit',null,null,'Persona Ficticia','0000000001'))});
 let s=await step(b.token,1,'begin');assert.equal(s.status,'consent_pending');
 await check('invalid consent transition does not advance',async()=>{await assert.rejects(step(b.token,s.revision,'answer','traslado','si'));assert.equal((await step(b.token,null,'read')).status,'consent_pending')});
 await check('consent requires exact notice digest',async()=>{await assert.rejects(step(b.token,s.revision,'consent_accept',null,null,null,null,'b'.repeat(64)));assert.equal((await step(b.token,null,'read')).status,'consent_pending');});
 s=await step(b.token,s.revision,'consent_accept');assert.equal(s.question,'traslado');
 await check('question and value allowlist',async()=>{await assert.rejects(step(b.token,s.revision,'answer','cv','si'));await assert.rejects(step(b.token,s.revision,'answer','traslado','nombre falso'));});
 const old=s.revision;s=await step(b.token,old,'answer','traslado','si');assert.equal(s.question,'experiencia');
 await check('resume persisted and stale replay does not advance next answer',async()=>{const current=await step(b.token,null,'read');assert.equal(current.question,'experiencia');const stale=await step(b.token,old,'answer','traslado','si');assert.equal(stale.stale,true);assert.equal(stale.question,'experiencia')});
 while(s.status==='questions')s=await step(b.token,s.revision,'answer',s.question,answers[s.question]);
 assert.equal(s.status,'await_contact');
 await check('invalid contact fails atomically, no receipt',async()=>{await assert.rejects(step(b.token,s.revision,'submit',null,null,'Persona Ficticia','123'));assert.equal((await step(b.token,null,'read')).status,'await_contact')});
 const submit=await step(b.token,s.revision,'submit',null,null,'Persona Ficticia','0000000001');assert.equal(submit.status,'complete');
 await check('submit retry has one receipt and no second request',async()=>{assert.equal((await step(b.token,s.revision,'submit',null,null,'Persona Ficticia','0000000001')).status,'complete');await root();assert.equal(await rpc('select count(*)::int r from cl360_saas_private.eterni_web_queue'),1);assert.equal(await rpc("select count(*)::int r from cl360_saas_private.freelance_interview_sessions where answers='{}' and status='complete'"),1);assert.equal(await rpc("select count(*)::int r from cl360_saas_private.freelance_interview_sessions where encode(token_digest,'hex')=$1",[b.token]),0)});
 const receipt=await rpc('select id r from cl360_saas_private.eterni_web_queue');
 await as('authenticated',a);await check('canonical actual intake take creates application',async()=>assert.equal(await rpc('select public.cl360_eterni_web_take($1,$2,$3) r',[w,v,receipt]),true));
 await root();const app=await rpc('select application_id r from cl360_saas_private.eterni_web_queue');
 await as('authenticated',a);await check('verified completion visible only to assigned recruiter, no PII',async()=>{const e=await evidence(app);assert.equal(e.application_id,app);assert.equal(e.preinterview.notice_version,'eterni-freelance-interview-v2');assert(!JSON.stringify(e).includes(receipt));assert(!JSON.stringify(e).includes('Persona'));assert.deepEqual(Object.keys(e.preinterview).sort(),['completed_at','notice_version'])});
 await as('authenticated',other);await check('other recruiter denied exact evidence',async()=>assert.rejects(evidence(app)));
 await as('service_role');await check('service cannot impersonate recruiter reader',async()=>assert.rejects(evidence(app)));
 const duplicate=await complete('ET-024');await check('dedupe does not adopt old receipt or mark completed',async()=>{const d=await step(duplicate.token,duplicate.s.revision,'submit',null,null,'Persona Ficticia','0000000001');assert.equal(d.status,'await_contact');assert.equal(d.reason,'existing_intake_review')});
 const truck=await complete('ET-067');await check('questions scoped to actual vacancy, objective license and study',async()=>assert.deepEqual(truck.questions,['traslado','experiencia','disponibilidad','estudios','licencia','documentacion','cv']));
 const decline=await begin('ET-024');let d=await step(decline.token,1,'begin');d=await step(decline.token,d.revision,'consent_decline');await check('declined consent terminal, no answers',async()=>{assert.equal(d.status,'withdrawn');assert.equal((await step(decline.token,d.revision,'consent_accept')).status,'withdrawn')});
 await check('human handoff never collects contact',async()=>{const h=await begin('ET-024');assert.equal((await step(h.token,1,'human')).status,'handoff')});
 await root();await exec("update cl360_saas_private.freelance_interview_gate set enabled=false");
 await as('service_role');await check('closure blocks progression but permits withdrawal',async()=>{await assert.rejects(step(truck.token,null,'read'));assert.equal((await step(b.token,null,'withdraw')).status,'withdrawn')});
 await as('authenticated',a);await check('withdrawal makes preinterview evidence disappear',async()=>assert.equal((await evidence(app)).preinterview,null));
 await root();await as('service_role');await check('withdrawal can be repeated once without duplicate ARCO',async()=>assert.equal((await step(b.token,null,'withdraw')).status,'withdrawn'));await root();await check('withdrawal queues one internal ARCO event, canonical data retained',async()=>{assert.equal(await rpc('select count(*)::int r from cl360_saas_private.freelance_interview_arco'),1);assert.equal(await rpc('select count(*)::int r from cl360_saas_private.eterni_web_queue'),1);});await as('authenticated',a);await check('withdrawal hides receipt and blocks taking it',async()=>{assert.equal((await q('select * from public.cl360_eterni_web_my($1,$2)',[w,v])).rows.length,0);await assert.rejects(rpc('select public.cl360_eterni_web_take($1,$2,$3) r',[w,v,receipt]));});
 await root();await exec("update cl360_saas_private.freelance_interview_gate set enabled=true");
 await as('service_role');
 const edge=async raw=>{const req=new Request('https://qa.invalid',{method:'POST',headers:{origin:'https://conexionlaboral360.app',apikey:'sb_publishable_17NekbDHp_ssL_Pf-CnqPg_v0acxqn3','content-type':'application/json'},body:JSON.stringify(raw)});const out=await handler(req,k=>k==='SUPABASE_URL'?'https://qa.invalid':k==='CL360_FREELANCE_INTERVIEW_V2'?'true':'synthetic',async(url,init)=>{const name=url.split('/').at(-1),args=JSON.parse(init.body);assert(['cl360_freelance_interview_begin','cl360_freelance_interview_step'].includes(name));const keys=Object.keys(args);try{const val=await rpc('select public.'+name+'('+keys.map((k,i)=>k+' => $'+(i+1)).join(',')+') r',keys.map(k=>args[k]));return new Response(JSON.stringify(val))}catch(e){return new Response(JSON.stringify({code:e.code}),{status:400})}});return {status:out.status,data:await out.json()}};
 await check('real Edge handler through service-role SQL resumes and receives exact structured application',async()=>{
  const start=await edge({action:'guided_begin',ref:'ET-067',invite,noticeDigest:digest});assert.equal(start.status,200);
  const tok=start.data.token;let z=start.data;
  const go=async(op,extra={})=>{const result=await edge({action:'guided_step',token:tok,revision:z.revision,op,...extra});assert.equal(result.status,200);z=result.data};
  await go('begin');await go('consent_accept',{noticeDigest:digest});assert.equal(z.question,'traslado');
  const retained=(await edge({action:'guided_step',token:tok,op:'read'})).data;assert.equal(retained.revision,z.revision);
  while(z.status==='questions')await go('answer',{question:z.question,value:answers[z.question]});
  await go('submit',{name:'Persona Ficticia E2E',phone:'0000000002',website:''});assert.equal(z.status,'complete');assert(!('token'in z));
 });
 await root();assert.equal(await rpc("select count(*)::int r from cl360_saas_private.eterni_web_queue where screening->>'licencia'='si'"),1);
 await root();await exec("update cl360_saas_private.freelance_interview_gate set invite_digest=extensions.digest(convert_to(repeat('a',64),'UTF8'),'sha256')");await as('service_role');await check('rotating invitation closes prior sessions',async()=>await assert.rejects(step(truck.token,null,'read')));await root();await q("update cl360_saas_private.freelance_interview_gate set invite_digest=extensions.digest(convert_to($1,'UTF8'),'sha256')",[invite]);
 await root();await exec("update cl360_saas_private.freelance_interview_gate set last_pruned_at=now()-interval '27 hours'");await as('service_role');await check('stale prune heartbeat closes new session',async()=>await assert.rejects(begin('ET-024')));await root();await exec('select cl360_saas_private.freelance_interview_prune()');
 await root();await check('ordinary reader has no direct table access',async()=>{for(const role of ['anon','authenticated','service_role'])assert.equal(await rpc("select has_table_privilege($1,'cl360_saas_private.freelance_interview_sessions','SELECT') r",[role]),false)});
 await exec("update cl360_saas_private.freelance_interview_sessions set started_at=now()-interval '25 hours',expires_at=now()-interval '1 hour' where receipt_id is null;select cl360_saas_private.freelance_interview_prune()");
 await check('expired unsubmitted session answers pruned',async()=>assert.equal(await rpc('select count(*)::int r from cl360_saas_private.freelance_interview_sessions where receipt_id is null'),0));
 console.log('TOTAL',count,'PASS');
}finally{await db.close()}

function handler(req,env,fetcher){return realHandler(req,env,(url,opt)=>String(url).endsWith("/rpc/cl360_public_abuse_take")?Promise.resolve(new Response("true")):fetcher(url,opt))}
