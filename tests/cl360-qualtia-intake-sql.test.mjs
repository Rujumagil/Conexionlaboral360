import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const [ws,job,eterni,gc,other,org]=[1,2,3,4,5,6].map(id);
test('disabled by default, routed only to the assigned Eterni recruiter, consented receipt and transactional claim',async()=>{
 const db=new PGlite();
 try{
 await db.exec(`
 create role anon; create role authenticated; create role service_role;
 create schema cl360_saas_private; create schema auth;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
 create table public.workspaces(id uuid primary key,organization_id uuid,status text,workspace_type text);
 create table public.organizations(id uuid primary key,status text);
 create table public.workspace_members(workspace_id uuid,user_id uuid,role text,status text);
 create table public.cl360_saas_trial_access(workspace_id uuid, user_id uuid, vacancy_id uuid, activated_at timestamptz, expires_at timestamptz,revoked_at timestamptz);
 create table public.cl360_saas_vacancies(workspace_id uuid,id uuid,code text,title text,location text,status text);
 create table public.cl360_saas_vacancy_recruiters(workspace_id uuid,vacancy_id uuid,user_id uuid,active boolean);
 create table public.cl360_saas_workspaces(workspace_id uuid,status text);
 create table public.cl360_saas_memberships(workspace_id uuid,user_id uuid,role text,status text);
 create table public.cl360_saas_applications(workspace_id uuid,id uuid,actor uuid,vacancy_id uuid,primary key(workspace_id,id));
 create function public.cl360_saas_create_linked_application(p_workspace uuid,p_request uuid,p_name text,p_phone text,p_vacancy_id uuid)
 returns jsonb language sql security definer as $$
 insert into public.cl360_saas_applications values(p_workspace,p_request,auth.uid(),p_vacancy_id) returning jsonb_build_object('id',id)
 $$;
 `);
 await db.query("insert into auth.users values($1,'somos.eterni.mx@gmail.com',now()),($2,'gc@example.invalid',now())",[eterni,gc]);
 await db.query("insert into organizations values($1,'active')",[org]);
 await db.query("insert into workspaces values($1,$3,'inactive','client'),($2,$3,'inactive','client')",[ws,other,org]);
 await db.query("insert into workspace_members values($1,$2,'viewer','inactive'),($1,$3,'manager','active')",[ws,eterni,gc]);
 await db.query("insert into cl360_saas_trial_access values($1,$2,$3,now()-interval '1 hour',now()+interval '1 day',null)",[ws,eterni,job]);
 await db.query("insert into cl360_saas_vacancies values($1,$2,'QUALTIA-PROD','Qualtia · Operario de producción / Ayudante general','San Nicolás de los Garza, Nuevo León','active')",[ws,job]);
 await db.query("insert into cl360_saas_vacancy_recruiters values($1,$2,$3,true),($1,$2,$4,true)",[ws,job,eterni,gc]);
 await db.query("insert into cl360_saas_workspaces values($1,'active')",[ws]);
 await db.query("insert into cl360_saas_memberships values($1,$2,'recruiter','active'),($1,$3,'recruiter','active')",[ws,eterni,gc]);
 await db.exec(readFileSync(new URL('../docs/cl360-qualtia-intake.sql',import.meta.url),'utf8'));
 const roles=new Set(['anon','authenticated','service_role']);
 async function as(role,actor,q,args=[]){
   assert.ok(roles.has(role));
   await db.query("select set_config('request.jwt.claim.sub',$1,false)",[actor||'']);
   await db.exec('set role '+role);
   try {return (await db.query(q,args)).rows;} finally{await db.exec('reset role');}
 }
 const ready=async()=> (await as('anon',null,'select cl360_qualtia_intake_ready() x'))[0].x;
 const receive=(i,{consent=true,dedupe='a'.repeat(64),key='c'.repeat(64),version='qual-intake-v1',role='service_role'}={})=>as(role,null,"select cl360_qualtia_intake_receive($1,'Persona Ficticia','5500000000',$2,$3,$4,$5) x",[id(i),consent,version,dedupe,key]);
 const list=(actor,space=ws)=>as('authenticated',actor,'select * from cl360_qualtia_intake_my($1,$2)',[space,job]);
 const take=(actor,space,i)=>as('authenticated',actor,'select cl360_qualtia_intake_take($1,$2,$3) x',[space,job,id(i)]);
 assert.equal(await ready(),false);
 await assert.rejects(receive(11),e=>e.code==='42501');
 await db.exec('update cl360_saas_private.qual_intake_gate set enabled=true');
 assert.equal(await ready(),true);
 await assert.rejects(receive(11,{consent:false}),e=>e.code==='22023');
 await assert.rejects(receive(11,{version:'g-and-c'}),e=>e.code==='22023');
 await assert.rejects(receive(11,{role:'anon'}),e=>e.code==='42501');
 assert.equal((await receive(11))[0].x,true);
 await receive(11);
 await receive(12);
 assert.deepEqual(await list(gc),[]);
 assert.deepEqual(await list(eterni,other),[]);
 const got=await list(eterni);
 assert.equal(got.length,1); assert.equal(got[0].id,id(11));
 assert.equal('phone' in got[0],false);
 await assert.rejects(take(gc,ws,11),e=>e.code==='42501');
 await assert.rejects(take(eterni,other,11),e=>e.code==='42501');
 await take(eterni,ws,11); await take(eterni,ws,11);
 assert.deepEqual(await list(eterni),[]);
 const apps=(await db.query('select actor,workspace_id,vacancy_id from cl360_saas_applications')).rows;
 assert.deepEqual(apps,[{actor:eterni,workspace_id:ws,vacancy_id:job}]);
 const consent=(await db.query('select name,phone,notice_version,application_id from cl360_saas_private.qual_intake_queue')).rows;
 assert.deepEqual(consent,[{name:null,phone:null,notice_version:'qual-intake-v1',application_id:id(11)}]);
 for(let i=1;i<=5;i++)await receive(20+i,{dedupe:String(i).repeat(64)});
 await assert.rejects(receive(30,{dedupe:'9'.repeat(64)}),e=>e.code==='54000');
 await db.query("update cl360_saas_trial_access set expires_at=now() where workspace_id=$1",[ws]);
 assert.equal(await ready(),false);assert.deepEqual(await list(eterni),[]);
 await assert.rejects(receive(31,{key:'d'.repeat(64)}),e=>e.code==='42501');
 await db.exec("update cl360_saas_private.qual_intake_queue set received_at=now()-interval '31 days'; select cl360_saas_private.qual_intake_prune()");
 const retained=(await db.query("select id,dedupe from cl360_saas_private.qual_intake_queue")).rows;
 assert.deepEqual(retained,[{id:id(11),dedupe:null}]);
 }finally{await db.close();}
});
