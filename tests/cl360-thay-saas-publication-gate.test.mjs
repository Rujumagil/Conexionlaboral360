import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
const ref=i=>'30000000-0000-4000-8000-'+String(i).padStart(12,'0');
const [wA,wB,oA,oB,vA,vB,workerA,workerB,rA,rB,vPeer,rPeer]=Array.from({length:12},(_,i)=>ref(i+1));
const dA='a'.repeat(64),dB='b'.repeat(64),dPeer='c'.repeat(64);
test('only the exact authenticated vacancy recruiter can configure a ready THAY publication',async()=>{
 const db=new PGlite();
 try{
 await db.exec(`
 create role anon; create role authenticated; create role service_role;
 create schema auth;create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create table auth.users(id uuid primary key,email_confirmed_at timestamptz);
 create table public.workspaces(id uuid primary key,organization_id uuid,status text,workspace_type text);
 create table public.organizations(id uuid primary key,status text);
 create table public.workspace_members(workspace_id uuid,user_id uuid,role text,status text);
 create table public.cl360_saas_trial_access(workspace_id uuid,user_id uuid,vacancy_id uuid,activated_at timestamptz,expires_at timestamptz,revoked_at timestamptz);
 create table public.cl360_saas_vacancies(workspace_id uuid,id uuid,status text,primary key(workspace_id,id));
 create table public.cl360_saas_vacancy_recruiters(workspace_id uuid,vacancy_id uuid,user_id uuid,active boolean,primary key(workspace_id,vacancy_id,user_id));
 create table public.cl360_saas_workspaces(workspace_id uuid,status text);
 create table public.cl360_saas_memberships(workspace_id uuid,user_id uuid,role text,status text);
 `);
 await db.query("insert into auth.users values($1,now()),($2,now())",[workerA,workerB]);
 await db.query("insert into organizations values($1,'active'),($2,'active')",[oA,oB]);
 await db.query("insert into workspaces values($1,$3,'active','client'),($2,$4,'active','client')",[wA,wB,oA,oB]);
 await db.query("insert into workspace_members values($1,$3,'recruiter','active'),($2,$4,'recruiter','active'),($1,$4,'recruiter','active')",[wA,wB,workerA,workerB]);
 await db.query("insert into cl360_saas_vacancies values($1,$3,'active'),($2,$4,'active'),($1,$5,'active')",[wA,wB,vA,vB,vPeer]);
 await db.query("insert into cl360_saas_vacancy_recruiters values($1,$3,$5,true),($2,$4,$6,true),($1,$7,$6,true)",[wA,wB,vA,vB,workerA,workerB,vPeer]);
 await db.query("insert into cl360_saas_workspaces values($1,'active'),($2,'active')",[wA,wB]);
 await db.query("insert into cl360_saas_memberships values($1,$3,'recruiter','active'),($2,$4,'recruiter','active'),($1,$4,'recruiter','active')",[wA,wB,workerA,workerB]);

 for(const file of ['cl360-intake-route-policy.sql','cl360-thay-saas-publication-gate.sql'])await db.exec(readFileSync(new URL('../docs/'+file,import.meta.url),'utf8'));
 const ready=alias=>db.query("select * from cl360_saas_private.thay_publication_ready($1)",[alias]).then(r=>r.rows[0]??null);
 const board=alias=>db.query("select * from cl360_saas_private.thay_publication_card($1)",[alias]).then(r=>r.rows[0]??null);
 async function configure(actor,workspace,vacancy,revision,publish=true){
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[actor??'']);
  return (await db.query("select cl360_saas_private.thay_publication_set($1,$2,$3,$4) x",[workspace,vacancy,revision,publish])).rows[0].x;
 }
 async function prepare(alias,workspace,vacancy,owner,version,digest){
  await db.query(`insert into cl360_saas_private.intake_notice_policy
  (workspace_id,vacancy_id,version,public_path,digest,approved_at)
  values($1,$2,$3,'/vacantes/empresa/aviso.html',$4,now())`,[workspace,vacancy,version,digest]);
  await db.query(`insert into cl360_saas_private.intake_route_registry
  (public_ref,workspace_id,vacancy_id,assigned_user_id,notice_version,mode,enabled,entitlement_verified_until,first_published_at,closes_at)
  values($1,$2,$3,$4,$5,'customer',true,now()+interval '4 hours',now()-interval '1 minute',now()+interval '3 hours')`,[alias,workspace,vacancy,owner,version]);
 }
 async function review(workspace,vacancy,version,digest,verified,alias,person){
  await db.query(`insert into cl360_saas_private.thay_publication_review
  (workspace_id,vacancy_id,notice_version,notice_digest,route_ref,reviewed_recipient,reviewed_at,web_flow_verified_until,checked_owner_and_domicile,checked_purpose_and_fields,checked_rights_and_changes,checked_retention_and_contact,checked_exact_handoff,checked_general_location,
   company_name,job_title,municipality,region)
  values($1,$2,$3,$4,$6,$7,now(),now()+interval '2 hours',$5,true,true,true,true,true,'Empresa de prueba','Operación','San Nicolás de los Garza','Nuevo León')`,[workspace,vacancy,version,digest,verified,alias,person]);
 }
 const denied=e=>e.code==='42501';
 assert.equal(await ready(rA),null);
 await assert.rejects(configure(workerA,wA,vA,0),denied);
 await prepare(rA,wA,vA,workerA,'av-a-v1',dA);
 await prepare(rB,wB,vB,workerB,'av-b-v1',dB);
 await prepare(rPeer,wA,vPeer,workerB,'av-peer-v1',dPeer);
 assert.equal(await ready(rA),null);
 await assert.rejects(configure(workerA,wA,vA,0),e=>e.code==='42501'&&/publication_not_ready/.test(e.message));
 await review(wA,vA,'av-a-v1',dA,false,rA,workerA);
 await review(wB,vB,'av-b-v1',dB,true,rB,workerB);
 await review(wA,vPeer,'av-peer-v1',dPeer,true,rPeer,workerB);
 assert.equal(await ready(rA),null);
 await db.query(`update cl360_saas_private.thay_publication_review set checked_owner_and_domicile=true where workspace_id=$1 and vacancy_id=$2`,[wA,vA]);
 await db.query('update auth.users set email_confirmed_at=null where id=$1',[workerA]);
 assert.equal(await ready(rA),null);
 await assert.rejects(configure(workerA,wA,vA,0),denied);
 await db.query('update auth.users set email_confirmed_at=now() where id=$1',[workerA]);
 await db.query('update cl360_saas_vacancy_recruiters set active=false where workspace_id=$1 and vacancy_id=$2 and user_id=$3',[wA,vA,workerA]);
 assert.equal(await ready(rA),null);
 await db.query('update cl360_saas_vacancy_recruiters set active=true where workspace_id=$1 and vacancy_id=$2 and user_id=$3',[wA,vA,workerA]);
 assert.ok(await ready(rA));
 assert.equal(await board(rA),null);
 await assert.rejects(configure(workerA,wB,vB,0),denied);
 await assert.rejects(configure(workerA,wA,vPeer,0),denied); // Active colleague in same company.
 await assert.rejects(configure(null,wA,vA,0),denied);
 assert.deepEqual(await configure(workerA,wA,vA,0),{public_ref:rA,published:true,revision:1});
 assert.deepEqual(await configure(workerB,wB,vB,0),{public_ref:rB,published:true,revision:1});
 assert.deepEqual(Object.keys(await board(rA)).sort(),['company_name','job_title','municipality','public_ref','region']);
 await assert.rejects(configure(workerA,wA,vA,0),e=>e.code==='40001');
 assert.deepEqual(await configure(workerA,wA,vA,1,false),{public_ref:rA,published:false,revision:2});
 assert.equal(await board(rA),null);
 assert.deepEqual(await configure(workerA,wA,vA,2),{public_ref:rA,published:true,revision:3});
 await db.query('update cl360_saas_private.intake_notice_policy set digest=$3 where workspace_id=$1 and vacancy_id=$2',[wA,vA,'e'.repeat(64)]);
 assert.equal(await board(rA),null);assert.ok(await board(rB));
 await assert.rejects(configure(workerA,wA,vA,3),denied);
 await db.query('update cl360_saas_private.thay_publication_review set web_flow_verified_until=now() where workspace_id=$1 and vacancy_id=$2',[wB,vB]);
 assert.equal(await board(rB),null);
 await db.query("insert into cl360_saas_vacancy_recruiters values($1,$2,$3,true)",[wA,vA,workerB]);
 await db.query("update cl360_saas_private.intake_route_registry set assigned_user_id=$2 where public_ref=$1",[rA,workerB]);
 await db.query("update cl360_saas_private.intake_notice_policy set digest=$3 where workspace_id=$1 and vacancy_id=$2",[wA,vA,dA]);
 assert.equal(await ready(rA),null); // Old handoff review was for another recruiter.
 await db.query("update cl360_saas_private.thay_publication_review set reviewed_recipient=$3 where workspace_id=$1 and vacancy_id=$2",[wA,vA,workerB]);
 assert.ok(await ready(rA));
 assert.equal(await board(rA),null); // Old publication was not made by the new recipient.
 await assert.rejects(configure(workerA,wA,vA,3),denied);
 assert.deepEqual(await configure(workerB,wA,vA,3),{public_ref:rA,published:true,revision:4});
 assert.ok(await board(rA));
 const noApi=(await db.query(`select not has_function_privilege('anon','cl360_saas_private.thay_publication_card(uuid)','execute') anon,
  not has_function_privilege('authenticated','cl360_saas_private.thay_publication_set(uuid,uuid,integer,boolean)','execute') auth,
  not has_function_privilege('service_role','cl360_saas_private.thay_publication_set(uuid,uuid,integer,boolean)','execute') service`)).rows[0];
 assert.deepEqual(noApi,{anon:true,auth:true,service:true});
 }finally{await db.close()}
});
