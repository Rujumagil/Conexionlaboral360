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
 await exec('create table auth.users(id uuid primary key);');await exec(read('../docs/cl360-saas-f3-autoregistration.candidate.sql'));
 await exec('update cl360_saas_private.eterni_web_gate set enabled=true');
 await exec('select cl360_saas_private.freelance_interview_prune()');await q("update cl360_saas_private.freelance_interview_gate set enabled=true,notice_digest=$1,invite_digest=extensions.digest(convert_to($2,'UTF8'),'sha256'),pilot_refs=array['ET-024','ET-067'],expires_at=now()+interval '1 day'",[digest,invite]);

 await as('service_role');
 const first=await complete('ET-024');const original=await step(first.token,first.s.revision,'submit',null,null,'Persona Ficticia A','0000000011');assert.equal(original.status,'complete');
 await root();await check('default no automatic registration: queue still pending',async()=>assert.equal(await rpc("select count(*)::int r from cl360_saas_private.eterni_web_queue where taken_at is null"),1));
 await q("insert into cl360_saas_private.f3_registration_scope(workspace_id,vacancy_id,recruiter_id,enabled,expires_at,max_registrations) values($1,$2,$3,true,now()+interval '1 hour',3)",[w,v,a]);
 const actor=await rpc('select technical_actor_id r from cl360_saas_private.f3_registration_scope');
 await as('service_role');const second=await complete('ET-024');
 const submitted=await step(second.token,second.s.revision,'submit',null,null,'Persona Ficticia B','0000000012');assert.equal(submitted.status,'complete');
 await root();const app=await rpc("select application_id r from cl360_saas_private.f3_registration_ledger where state='registered'"),receipt=await rpc("select receipt_id r from cl360_saas_private.f3_registration_ledger where state='registered'");
 await check('exact technical actor plus actual assigned recruiter, no fake human creator',async()=>{
 const d=(await q("select created_by,assigned_user_id,stage,request_id from public.cl360_saas_applications where id=$1",[app])).rows[0];assert.equal(d.created_by,actor);assert.notEqual(actor,a);assert.equal(d.assigned_user_id,a);assert.equal(d.stage,'new');assert.equal(d.request_id,receipt);
 assert.equal(await rpc("select actor_user_id r from public.cl360_saas_application_events where application_id=$1",[app]),actor);
 assert.equal(await rpc("select count(*)::int r from cl360_saas_private.eterni_web_queue where id=$1 and taken_at is not null and name is null and phone is null",[receipt]),1);
 });
 await as('authenticated',a);await check('manual take replay after auto-registration does not create duplicate',async()=>assert.equal(await rpc("select public.cl360_eterni_web_take($1,$2,$3) r",[w,v,receipt]),true));
 await root();assert.equal(await rpc('select count(*)::int r from public.cl360_saas_applications'),1);
 await as('authenticated',a);await check('authenticated exact owner sees technical evidence but no actor or contact ID',async()=>{const z=await rpc('select public.cl360_saas_f3_registered_evidence($1,$2) r',[w,app]);assert.equal(z.automatic_registration.source,'thay_web');assert(!JSON.stringify(z).includes(actor));assert(!JSON.stringify(z).includes(receipt));});
 await check('manual linked creation shares exclusion barrier with technical registration',async()=>{await assert.rejects(rpc("select public.cl360_saas_create_linked_application($1,$2,'Persona nueva','0000000012',$3) r",[w,'f0000000-0000-4000-9000-000000000001',v]));});
 await as('authenticated',other);await check('wrong owner cannot read technical evidence',async()=>assert.rejects(rpc('select public.cl360_saas_f3_registered_evidence($1,$2) r',[w,app])));
 await as('service_role');const dup=await complete('ET-024');await step(dup.token,dup.s.revision,'submit',null,null,'Persona Variacion','0000000012');await root();
 await check('same phone, different name triggers human review rather than merge/duplicate',async()=>{assert.equal(await rpc("select count(*)::int r from cl360_saas_private.f3_registration_ledger where state='possible_duplicate'"),1);assert.equal(await rpc('select count(*)::int r from public.cl360_saas_applications'),1)});
 await as('service_role');const wrong=await complete('ET-067');await step(wrong.token,wrong.s.revision,'submit',null,null,'Persona otra vacante','0000000013');await root();
 await check('other vacancy stays ordinary manual queue, not inferred from similar role',async()=>assert.equal(await rpc("select count(*)::int r from cl360_saas_private.eterni_web_queue where vacancy_id=$1 and taken_at is null",[v2]),1));
 await as('service_role');await step(second.token,null,'withdraw');await as('authenticated',a);
 await check('withdraw revokes evidence, preserves canonical human-review record',async()=>{assert.equal((await rpc('select public.cl360_saas_f3_registered_evidence($1,$2) r',[w,app])).automatic_registration,null)});
 await root();await check('no direct client/service access to private scope/ledger',async()=>{for(const role of ['anon','authenticated','service_role']) assert.equal(await rpc("select has_table_privilege($1,'cl360_saas_private.f3_registration_ledger','SELECT') r",[role]),false)});
 await exec('update cl360_saas_private.f3_registration_scope set enabled=false');await as('authenticated',a);
 await check('manual creation unchanged outside active technical pilot',async()=>{const d=await rpc("select public.cl360_saas_create_linked_application($1,$2,'Persona nueva','0000000012',$3) r",[w,'f0000000-0000-4000-9000-000000000002',v]);assert.equal(d.created,true)});
 console.log('TOTAL',count,'PASS');
}finally{await db.close()}
