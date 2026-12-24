import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
const db=new PGlite();const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const id=n=>'91111111-1111-4111-8111-'+String(n).padStart(12,'0');
const [w,v,u,w2,v2,u2,org,sup]=Array.from({length:8},(_,n)=>id(n+1));
const root=()=>db.exec('reset role'),exec=s=>db.exec(s),q=(s,p=[])=>db.query(s,p),rpc=async(s,p=[])=>(await q(s,p)).rows[0].r;
const as=async(a,role='authenticated')=>{await root();await q("select set_config('request.jwt.claim.sub',$1,false)",[a]);await exec('set role '+role)};
const source=(ws,a)=>rpc('select public.cl360_saas_current_intake_evidence($1,$2) r',[ws,a]);
let tests=0;const check=async(name,fn)=>{await fn();console.log('PASS',++tests,name)};
try {
 await exec(read('./lab/cl360-current-intake-evidence-fixture.sql'));await exec(read('../docs/cl360-saas-current-intake-evidence.sql'));await exec(read('../docs/cl360-saas-current-intake-evidence.sql'));
 await exec(`create table cl360_saas_private.freelance_interview_arco (
 receipt_id uuid primary key, workspace_id uuid not null,vacancy_id uuid not null,recruiter_id uuid not null,
 requested_at timestamptz not null default clock_timestamp(),resolved_at timestamptz,
 check(resolved_at is null or resolved_at>=requested_at)
);
alter table cl360_saas_private.freelance_interview_arco enable row level security;
revoke all on cl360_saas_private.freelance_interview_arco from public,anon,authenticated,service_role;
`);await exec(read('../docs/cl360-saas-freelance-preinterview-intake-revocation.sql'));await exec(read('../docs/cl360-saas-freelance-preinterview-intake-revocation.sql'));
 await q("insert into organizations values($1,'active')",[org]);
 for (const [ws,usr] of [[w,u],[w2,u2]]){
   await q("insert into workspaces values($1,$2,'active','client')",[ws,org]);await q("insert into cl360_saas_workspaces values($1,'active')",[ws]);
   await q("insert into workspace_members values($1,$2,'chat_agent','active')",[ws,usr]);await q("insert into cl360_saas_memberships values($1,$2,'recruiter','active')",[ws,usr]);
 }
 await q("insert into workspace_members values($1,$2,'chat_agent','active')",[w,sup]);await q("insert into cl360_saas_memberships values($1,$2,'supervisor','active')",[w,sup]);await q("insert into cl360_saas_supervisor_activation values($1,$2,true)",[w,sup]);
 const routes=[
  ['qual_intake_queue','web_qualtia','QUALTIA-PROD','qual-intake-v3','cl360_qualtia_intake_take',v,w,u],
  ['lvp_intake_queue','web_liverpool','LIVERPOOL-AYUDANTE-CHOFER','liverpool-intake-v1','cl360_liverpool_intake_take',id(11),w,u],
  ['eterni_web_queue','web_freelance','SPCE-VAC-068','eterni-freelance-web-v1','cl360_eterni_web_take',v2,w2,u2]
 ];
 const records=[];
 for(const [table,kind,code,notice,take,job,ws,actor] of routes){
   await root();await q("insert into cl360_saas_vacancies(workspace_id,id,code,title,location,target,created_by) values($1,$2,$3,'Synthetic role','Synthetic zone',1,$4)",[ws,job,code,actor]);
   await q("insert into cl360_saas_vacancy_recruiters(workspace_id,vacancy_id,user_id,assigned_by) values($1,$2,$3,$3)",[ws,job,actor]);
   const receipt=randomUUID();await q("insert into cl360_saas_private."+table+"(id,workspace_id,vacancy_id,recruiter_id,name,phone,notice_version) values($1,$2,$3,$4,'Synthetic candidate','0000000000',$5)",[receipt,ws,job,actor,notice]);
   await as(actor);await check(kind+' canonical take creates existing exact receipt',async()=>assert.equal(await rpc("select public."+take+"($1,$2,$3) r",[ws,job,receipt]),true));
   await root();const app=await rpc("select application_id r from cl360_saas_private."+table+" where id=$1",[receipt]);records.push({table,app,receipt,ws,actor,job,kind,notice});
   await as(actor);await check(kind+' returns only receipt metadata, not contact, answers, ID',async()=>{const z=await source(ws,app);assert.equal(z.application_id,app);assert.equal(z.sources.length,1);assert.equal(z.sources[0].source,kind);assert.equal(z.sources[0].notice_version,notice);assert(!JSON.stringify(z).includes(receipt));assert.deepEqual(Object.keys(z.sources[0]).sort(),['notice_version','received_at','recorded_at','revoked_at','source']);});
 }
 const rec=records[0];
 await root();await q("insert into public.contacts values($1,$2)",[w,id(31)]);
 await q("insert into public.conversations values($1,$2,$3,'open','messenger',$4)",[w,id(32),id(31),u]);
 await q("insert into public.cl360_saas_messenger_thread_access values($1,$2,true)",[w,id(32)]);
 await as(u);await check('Messenger human link reveals no consent or conversation ID',async()=>{
 const linked=await rpc("select public.cl360_saas_messenger_application_link_command($1,$2,$3,'link',true) r",[w,id(32),rec.app]);assert.equal(linked.changed,true);
 const z=await source(w,rec.app);assert.equal(z.sources.length,2);assert.equal(z.sources[1].source,'messenger_link');assert.equal(z.sources[1].notice_version,null);assert(!JSON.stringify(z).includes(id(32)));
 });
 await root();const revoked=records[2];await q("insert into cl360_saas_private.freelance_interview_arco(receipt_id,workspace_id,vacancy_id,recruiter_id) values($1,$2,$3,$4)",[revoked.receipt,revoked.ws,revoked.job,revoked.actor]);await as(revoked.actor);
 await check('revoked F3 receipt no longer certifies freelance origin, canonical receipt retained',async()=>assert.deepEqual((await source(revoked.ws,revoked.app)).sources,[]));
 await root();await check('withdrawal does not erase the existing queue receipt',async()=>assert.equal(await rpc('select count(*)::int r from cl360_saas_private.eterni_web_queue where id=$1',[revoked.receipt]),1));
 await as(u);await check('Qualtia and Messenger remain verified; Liverpool unaffected',async()=>{assert.deepEqual((await source(w,rec.app)).sources.map(z=>z.source),['web_qualtia','messenger_link']);assert.deepEqual((await source(w,records[1].app)).sources.map(z=>z.source),['web_liverpool'])});
 await check('revoked Messenger link disappears without revoking unrelated web origin',async()=>{await rpc("select public.cl360_saas_messenger_application_link_command($1,$2,$3,'unlink',true) r",[w,id(32),rec.app]);const z=await source(w,rec.app);assert.equal(z.sources.length,1);assert.equal(z.sources[0].source,'web_qualtia')});

 await check('other recruiter, supervisor, anonymous and service denied',async()=>{for(const [a,role] of [[u2,'authenticated'],[sup,'authenticated'],[u,'anon'],[u,'service_role']]){await as(a,role);await assert.rejects(source(w,rec.app))}});
 await as(u);await check('manual application has no digital evidence',async()=>{const a=await rpc("select public.cl360_saas_create_linked_application($1,$2,$3,$4,$5) r",[w,id(21),'Synthetic manual','0000000001',v]);assert.deepEqual((await source(w,a.id)).sources,[])});
 await root();await q("update cl360_saas_private.qual_intake_queue set notice_version='unverified' where id=$1",[rec.receipt]);await as(u);await check('wrong notice version cannot verify',async()=>assert.deepEqual((await source(w,rec.app)).sources,[]));
 await root();await q("update cl360_saas_private.qual_intake_queue set notice_version=$2,received_at=now()-interval '31 days' where id=$1",[rec.receipt,rec.notice]);await as(u);await check('expired source not retained in tracker',async()=>assert.deepEqual((await source(w,rec.app)).sources,[]));
 await root();const a=records[1];await q("delete from cl360_saas_private.lvp_intake_queue where id=$1",[a.receipt]);await as(u);await check('deleted receipt cannot reappear',async()=>assert.deepEqual((await source(w,a.app)).sources,[]));
 const third=records[2];await root();await q("update public.cl360_saas_memberships set status='inactive' where workspace_id=$1 and user_id=$2",[w2,u2]);await as(u2);await check('revoked membership denies old digital evidence',async()=>await assert.rejects(source(w2,third.app)));
 await root();await check('exact RPC ACL and no queue read granted',async()=>{for(const r of ['anon','service_role'])assert.equal(await rpc("select has_function_privilege($1,'public.cl360_saas_current_intake_evidence(uuid,uuid)','EXECUTE') r",[r]),false);for(const table of routes.map(x=>x[0]))assert.equal(await rpc("select has_table_privilege('authenticated',$1,'SELECT') r",['cl360_saas_private.'+table]),false)});
 console.log('TOTAL',tests,'PASS');
} finally{await db.close()}
