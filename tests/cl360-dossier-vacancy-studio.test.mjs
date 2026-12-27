import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
const db=new PGlite(),read=p=>readFileSync(new URL(p,import.meta.url),'utf8'),exec=s=>db.exec(s),one=async(s,p=[])=>(await db.query(s,p)).rows[0];
const id=n=>'11111111-1111-4111-8111-'+String(n).padStart(12,'0'),w=id(1),w2=id(2),u=id(3),u2=id(4),org=id(5),v=id(6),v2=id(7),v3=id(8),multi=id(9),closed=id(10),supervisor=id(11);
const role=async(actor='',r='authenticated')=>{await exec("RESET ROLE; SELECT set_config('request.jwt.claim.sub','',false);");if(actor)await exec("SET ROLE "+r+"; SELECT set_config('request.jwt.claim.sub','"+actor+"',false);")};
await exec(read('./lab/cl360-dossier-fixture.sql'));await exec(read('../docs/cl360-saas-current-intake-evidence.sql'));await exec(read('../docs/cl360-saas-dossier-checklist.sql'));
await exec("CREATE TABLE cl360_saas_private.thay_vacancy_interview_policy(workspace_id uuid,vacancy_id uuid,revision integer,required_questions text[],enabled boolean,controller_verified boolean,rights_ready boolean,retention_ready boolean,PRIMARY KEY(workspace_id,vacancy_id,revision)); CREATE UNIQUE INDEX thay_one_vacancy_policy ON cl360_saas_private.thay_vacancy_interview_policy(workspace_id,vacancy_id) WHERE enabled; ALTER TABLE cl360_saas_private.thay_vacancy_interview_policy ENABLE ROW LEVEL SECURITY; REVOKE ALL ON cl360_saas_private.thay_vacancy_interview_policy FROM public,anon,authenticated,service_role;");
await exec(read('../docs/cl360-dossier-vacancy-studio.sql'));await exec(read('../docs/cl360-dossier-vacancy-studio.sql'));
await db.query("INSERT INTO public.organizations VALUES($1,'active')",[org]);
for(const [ws,actor] of [[w,u],[w2,u2]]){
 await db.query("INSERT INTO public.workspaces VALUES($1,$2,'active','client')",[ws,org]);
 await db.query("INSERT INTO public.cl360_saas_workspaces VALUES($1,'active')",[ws]);
 await db.query("INSERT INTO public.workspace_members VALUES($1,$2,'chat_agent','active')",[ws,actor]);
 await db.query("INSERT INTO public.cl360_saas_memberships VALUES($1,$2,'recruiter','active')",[ws,actor]);
}
await db.query("INSERT INTO public.workspace_members VALUES($1,$2,'chat_agent','active')",[w,supervisor]);
await db.query("INSERT INTO public.cl360_saas_memberships VALUES($1,$2,'supervisor','active')",[w,supervisor]);
await db.query("INSERT INTO public.cl360_saas_supervisor_activation VALUES($1,$2,true)",[w,supervisor]);
for(const [ws,actor,job,code,state,questions] of [
 [w,u,v,'QUALTIA-PROD','active',['traslado','turnos_rotativos','primaria','experiencia_produccion','disponibilidad','documentos','cv']],
 [w2,u2,v2,'GC-COTO-1','active',['certificado_primaria','experiencia_guardia','horario','traslado','documentos','cv']],
 [w,u,v3,'SPCE-VAC-067','active',['traslado','horario','certificado_secundaria','experiencia_quinta','licencia_federal','documentos','cv']],
 [w,u,multi,'MULTI-1','active',[]],[w,u,closed,'CLOSED-1','closed',[]]
]){
 await db.query("INSERT INTO public.cl360_saas_vacancies(workspace_id,id,code,title,location,target,created_by,status) VALUES($1,$2,$3,'Synthetic title','Synthetic zone',1,$4,$5)",[ws,job,code,actor,state]);
 await db.query("INSERT INTO public.cl360_saas_vacancy_recruiters(workspace_id,vacancy_id,user_id,assigned_by) VALUES($1,$2,$3,$3)",[ws,job,actor]);
 await db.query("INSERT INTO cl360_saas_private.thay_vacancy_interview_policy VALUES($1,$2,1,$3,true,true,true,true)",[ws,job,questions]);
}
await db.query("INSERT INTO public.cl360_saas_vacancy_recruiters(workspace_id,vacancy_id,user_id,assigned_by) VALUES($1,$2,$3,$4)",[w,multi,supervisor,u]);
const profiles=async(ws=w)=>(await one('select public.cl360_dossier_vacancy_profiles($1) r',[ws])).r;
const row=(vacancy_id=v,expected_revision=0,keys=['commute_feasibility'],policy_revision=1)=>({vacancy_id,expected_revision,keys,policy_revision});
const publish=async(items=[row()],approve=true,reset=false,ws=w)=>(await one('SELECT public.cl360_dossier_publish_vacancy_profiles($1,$2,$3,$4) r',[ws,JSON.stringify(items),approve,reset])).r;
await role(u);
await test('pre-candidate read, exact active exclusive assignments and no PII',async()=>{
 const z=await profiles();assert.equal(z.recruiter_id,u);assert.equal(z.profiles.length,2);
 assert.deepEqual(z.profiles.map(p=>p.vacancy_id).sort(),[v,v3].sort());assert(z.profiles.every(p=>p.revision===0&&!p.required_keys.length));
 const q=z.profiles.find(p=>p.vacancy_id===v);assert.deepEqual(q.suggested_keys.sort(),['commute_feasibility','shift_availability','start_availability','documents_ready','cv_ready'].sort());
 assert.deepEqual(q.optional_keys.sort(),['education_certificate','relevant_experience'].sort());
 const truck=z.profiles.find(p=>p.vacancy_id===v3);assert(truck.suggested_keys.includes('license_valid'));assert(truck.suggested_keys.includes('education_certificate'));assert(truck.suggested_keys.includes('relevant_experience'));
 assert(!JSON.stringify(z).match(/phone|application_id|name|score/));
});
await test('other tenant, supervisor and nonrole blocked',async()=>{await assert.rejects(profiles(w2));await assert.rejects(publish([row(v2)],true,false,w2));await role(u2);assert.equal((await profiles(w2)).profiles.length,1);await assert.rejects(profiles(w));await role(supervisor);await assert.rejects(profiles());await assert.rejects(publish());await role(u);});
await test('anon and service role lack RPC and direct ACLs',async()=>{await role();for(const a of ['anon','service_role'])assert.equal((await one("SELECT has_function_privilege($1,'public.cl360_dossier_vacancy_profiles(uuid)','EXECUTE') r",[a])).r,false);for(const a of ['anon','authenticated','service_role'])assert.equal((await one("SELECT has_table_privilege($1,'cl360_saas_private.dossier_profile','INSERT') r",[a])).r,false);await role(u);});
await test('explicit approve and payload constraints',async()=>{await assert.rejects(publish([row()],false));await assert.rejects(publish([]));await assert.rejects(publish([row(),row()]));await assert.rejects(publish([row(v,0,['age'])]));await assert.rejects(publish([row(v,0,['gender'])]));await assert.rejects(publish([row(v,0,['commute_feasibility','commute_feasibility'])]));await assert.rejects(publish([row(multi)]));await assert.rejects(publish([row(closed)]));await assert.rejects(publish([row(v,0,['cv_ready'],999)]));});
await test('batch rolls back all earlier profiles when later row fails',async()=>{await assert.rejects(publish([row(v),row(v3,2)]));assert((await profiles()).profiles.every(p=>p.revision===0));});
await test('explicit new batch saves both without creating applicants',async()=>{const p=await publish([row(v),row(v3,0,['license_valid'])]);assert.equal(p.profiles.length,2);assert((await profiles()).profiles.every(x=>x.revision===1));await role();assert.equal(Number((await one('select count(*) c from public.cl360_saas_applications')).c),0);assert.equal(Number((await one('select count(*) c from cl360_saas_private.dossier_event')).c),0);await role(u);});
await test('stale, unchanged, revision reset and bulk updates blocked',async()=>{await assert.rejects(publish([row(v)]));await assert.rejects(publish([row(v,1,['cv_ready'])]));await assert.rejects(publish([row(v,1)],true,true));await assert.rejects(publish([row(v,1,['cv_ready']),row(v3,1,['cv_ready'])],true,true));assert.equal((await publish([row(v,1,['cv_ready'])],true,true)).profiles[0].revision,2);});
await test('stale interview policy rejected; unverified policy gives no suggestion',async()=>{await role();await db.query("UPDATE cl360_saas_private.thay_vacancy_interview_policy SET controller_verified=false WHERE vacancy_id=$1",[v]);await role(u);const p=(await profiles()).profiles.find(x=>x.vacancy_id===v);assert.equal(p.policy_revision,null);assert.deepEqual(p.suggested_keys,[]);await assert.rejects(publish([row(v,2,['documents_ready'],1)],true,true));});
await test('revoked recruiter and empty actor denied',async()=>{await role();await db.query("UPDATE public.cl360_saas_memberships SET status='inactive' WHERE workspace_id=$1 AND user_id=$2",[w,u]);await role(u);await assert.rejects(profiles());await assert.rejects(publish());await role();await exec("SET ROLE authenticated");await assert.rejects(profiles());await role();});
await db.close();
