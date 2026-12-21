import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';

const id=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0');
const [wsA,wsB,orgA,orgB,jobA,jobB,eterni,recruiterB,routeA,routeB]=Array.from({length:10},(_,i)=>id(i+1));
const [digestA,digestB,digestChat]=['a','b','c'].map(x=>x.repeat(64));
test('registry resolves two authorized company inboxes and keeps transcript authorization independent',async()=>{
 const db=new PGlite();
 try{
 await db.exec(`
 create role anon; create role authenticated; create role service_role;
 create schema auth;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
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
 await db.query("insert into auth.users values($1,now()),($2,now())",[eterni,recruiterB]);
 await db.query("insert into organizations values($1,'active'),($2,'active')",[orgA,orgB]);
 await db.query("insert into workspaces values($1,$3,'inactive','client'),($2,$4,'active','client')",[wsA,wsB,orgA,orgB]);
 await db.query("insert into workspace_members values($1,$3,'viewer','inactive'),($2,$4,'recruiter','active')",[wsA,wsB,eterni,recruiterB]);
 await db.query("insert into cl360_saas_trial_access values($1,$2,$3,now()-interval '2 hours',now()+interval '1 day',null)",[wsA,eterni,jobA]);
 await db.query("insert into cl360_saas_vacancies values($1,$3,'active'),($2,$4,'active')",[wsA,wsB,jobA,jobB]);
 await db.query("insert into cl360_saas_vacancy_recruiters values($1,$3,$5,true),($2,$4,$6,true)",[wsA,wsB,jobA,jobB,eterni,recruiterB]);
 await db.query("insert into cl360_saas_workspaces values($1,'active'),($2,'active')",[wsA,wsB]);
 await db.query("insert into cl360_saas_memberships values($1,$3,'recruiter','active'),($2,$4,'recruiter','active')",[wsA,wsB,eterni,recruiterB]);
 await db.exec(readFileSync(new URL('../docs/cl360-intake-route-policy.sql',import.meta.url),'utf8'));

 const read=ref=>db.query('select * from cl360_saas_private.intake_route_lookup($1)',[ref]).then(x=>x.rows[0]??null);
 const own=async(ref,actor)=>{
   await db.query("select set_config('request.jwt.claim.sub',$1,false)",[actor??'']);
   return (await db.query('select cl360_saas_private.intake_route_owned($1) x',[ref])).rows[0].x;
 };
 const plan=async(ref,notice,digest,opt=false,transcript=null,transcriptDigest=null,consent=true,experience='no')=>
  (await db.query("select cl360_saas_private.intake_submission_plan($1,$2,$3,$4,$5,'limited',$6,$7,$8) x",[ref,notice,digest,consent,experience,opt,transcript,transcriptDigest])).rows[0].x;

 // No seeded rows, even if a pilot already exists.
 assert.equal(await read(routeA),null);
 await db.query(`insert into cl360_saas_private.intake_notice_policy
 (workspace_id,vacancy_id,version,public_path,digest,approved_at,transcript_version,transcript_digest,transcript_public_path)
 values($1,$2,'eterni-v1','/vacantes/eterni/aviso.html',$3,now(),'eterni-chat-v1',$7,'/vacantes/eterni/aviso-chat.html'),
 ($4,$5,'other-v1','/vacantes/other-company/aviso.html',$6,now(),null,null,null)`,[wsA,jobA,digestA,wsB,jobB,digestB,digestChat]);
 const add=(ref,ws,job,person,version,mode)=>db.query(`insert into cl360_saas_private.intake_route_registry
 (public_ref,workspace_id,vacancy_id,assigned_user_id,notice_version,mode,entitlement_verified_until,first_published_at,closes_at)
 values($1,$2,$3,$4,$5,$6,now()+interval '4 hours',now()-interval '1 minute',now()+interval '3 hours')`,[ref,ws,job,person,version,mode]);
 await assert.rejects(add(id(99),wsA,jobB,recruiterB,'other-v1','customer'),e=>e.code==='23503');
 await assert.rejects(add(id(99),wsA,jobA,recruiterB,'eterni-v1','trial'),e=>e.code==='23503');
 await add(routeA,wsA,jobA,eterni,'eterni-v1','trial');
 await add(routeB,wsB,jobB,recruiterB,'other-v1','customer');
 assert.equal(await read(routeA),null);assert.equal(await read(routeB),null);
 await db.exec("update cl360_saas_private.intake_route_registry set enabled=true");
 const a=await read(routeA),b=await read(routeB);
 assert.deepEqual([a.workspace_id,a.vacancy_id,a.assigned_user_id],[wsA,jobA,eterni]);
 assert.deepEqual([b.workspace_id,b.vacancy_id,b.assigned_user_id],[wsB,jobB,recruiterB]);
 assert.equal(await read(eterni),null);assert.equal(await read('not-an-opaque-handle'),null);
 assert.equal(await own(routeA,eterni),true);assert.equal(await own(routeB,recruiterB),true);
 assert.equal(await own(routeA,recruiterB),false);assert.equal(await own(routeB,eterni),false);
 assert.equal(await own(routeA,null),false);

 const summary=await plan(routeA,'eterni-v1',digestA);
 assert.deepEqual(summary.structured_interview_summary,{experience:'no',availability:'limited',candidate_declared:true,human_review_required:true});
 assert.equal(summary.transcript_consent,null);
 assert.equal((await plan(routeB,'other-v1',digestB)).route.workspace_id,wsB);
 assert.equal((await plan(routeA,'eterni-v1',digestA,true,'eterni-chat-v1',digestChat)).transcript_consent.requires_verified_session,true);
 assert.equal(await plan(routeA,'eterni-v1',digestA,false,'eterni-chat-v1',digestChat),null);
 assert.equal(await plan(routeA,'eterni-v1',digestA,true,'eterni-chat-v1',digestChat,false),null);
 assert.equal(await plan(routeB,'other-v1',digestB,true,'eterni-chat-v1',digestChat),null);
 assert.equal(await plan(routeA,'other-v1',digestB),null);
 assert.equal(await plan(routeB,'other-v1',digestA),null);
 assert.equal(await plan(routeA,'eterni-v1',digestA,false,null,null,true,'candidate free text'),null);

 await db.query("update cl360_saas_vacancy_recruiters set active=false where workspace_id=$1",[wsA]);
 assert.equal(await read(routeA),null);assert.ok(await read(routeB));
 await db.query("update cl360_saas_vacancy_recruiters set active=true where workspace_id=$1",[wsA]);
 await db.query("update cl360_saas_trial_access set expires_at=now() where workspace_id=$1",[wsA]);
 assert.equal(await read(routeA),null);assert.ok(await read(routeB));
 await db.query("update cl360_saas_private.intake_route_registry set entitlement_verified_until=now() where workspace_id=$1",[wsB]);
 assert.equal(await read(routeB),null);
 const denied=(await db.query(`select not has_function_privilege('anon','cl360_saas_private.intake_route_lookup(text)','execute') as anon_denied,
 not has_function_privilege('authenticated','cl360_saas_private.intake_route_owned(text)','execute') as direct_auth_denied,
 not has_function_privilege('service_role','cl360_saas_private.intake_route_lookup(text)','execute') as direct_service_denied`)).rows[0];
 assert.deepEqual(denied,{anon_denied:true,direct_auth_denied:true,direct_service_denied:true});
 }finally{await db.close();}
});
