import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
const doc=p=>readFileSync(new URL('../docs/'+p,import.meta.url),'utf8');
const workspace='495bbfc3-6389-4fcc-b175-12b0f2167bac';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
test('internal sponsorship affects exactly Eterni; Qualtia, revocation and shared-product separation survive',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`
 create role anon; create role authenticated; create role service_role;
 create schema cl360_saas_private; create schema auth; create schema extensions;
 -- These fixtures stand in for hosted pgcrypto; no test keys or hashes enter production.
 create function extensions.gen_random_bytes(n int) returns bytea language sql as $$select decode(repeat('0a',n),'hex')$$;
 create function extensions.hmac(data bytea,secret bytea,algorithm text) returns bytea language sql as $$select decode(repeat(md5(encode(data,'hex')||encode(secret,'hex')||algorithm),2),'hex')$$;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
 create table public.workspaces(id uuid primary key,organization_id uuid,status text,workspace_type text);
 create table public.organizations(id uuid primary key,status text);
 create table public.workspace_members(workspace_id uuid,user_id uuid,role text,status text);
 create table public.cl360_saas_trial_access(workspace_id uuid primary key, user_id uuid, vacancy_id uuid, activated_at timestamptz, expires_at timestamptz,revoked_at timestamptz);
 create table public.cl360_saas_vacancies(workspace_id uuid,id uuid,code text,title text,location text,status text);
 create table public.cl360_saas_vacancy_recruiters(workspace_id uuid,vacancy_id uuid,user_id uuid,active boolean);
 create table public.cl360_saas_workspaces(workspace_id uuid,status text);
 create table public.cl360_saas_memberships(workspace_id uuid,user_id uuid,role text,status text);
 create table public.cl360_saas_people(workspace_id uuid,id uuid,full_name text,created_by uuid,created_at timestamptz default now());
 create table public.cl360_saas_applications(workspace_id uuid,id uuid,actor uuid,vacancy_id uuid,assigned_user_id uuid,person_id uuid,request_id uuid,created_by uuid,created_at timestamptz default now(),stage text default 'new',version int default 1,primary key(workspace_id,id));
 create table public.cl360_saas_application_events(workspace_id uuid,application_id uuid,version integer,before_stage text,after_stage text,occurred_at timestamptz);
 create function public.cl360_saas_create_linked_application(p_workspace uuid,p_request uuid,p_name text,p_phone text,p_vacancy_id uuid)
 returns jsonb language sql security definer as $$
 with person as (insert into public.cl360_saas_people(workspace_id,id,full_name,created_by) values(p_workspace,p_request,p_name,auth.uid()) returning id)
 insert into public.cl360_saas_applications(workspace_id,id,actor,vacancy_id,assigned_user_id,person_id,request_id,created_by)
 select p_workspace,p_request,auth.uid(),p_vacancy_id,auth.uid(),id,p_request,auth.uid() from person returning jsonb_build_object('id',id,'created',true)
 $$;

 create table public.cl360_saas_supervisor_activation(workspace_id uuid,user_id uuid,enabled bool);
 create function public.cl360_saas_trial_google_user() returns bool language sql stable as $$select auth.uid() is not null$$;
 `);
  const [owner,peer,vac,org,other,otherVac]=[1,2,3,4,5,6].map(id);
  await db.query("insert into auth.users values($1,'somos.eterni.mx@gmail.com',now()),($2,'other@example.invalid',now())",[owner,peer]);
  await db.query("insert into organizations values($1,'active')",[org]);
  await db.query("insert into workspaces values($1,$3,'inactive','client'),($2,$3,'inactive','client')",[workspace,other,org]);
  for(const [s,u,v] of [[workspace,owner,vac],[other,peer,otherVac]]){
   await db.query("insert into workspace_members values($1,$2,'viewer','inactive')",[s,u]);
   await db.query("insert into cl360_saas_workspaces values($1,'active')",[s]);
   await db.query("insert into cl360_saas_memberships values($1,$2,'recruiter','active')",[s,u]);
   await db.query("insert into cl360_saas_trial_access values($1,$2,$3,now()-interval '35 days',now()-interval '5 days',null)",[s,u,v]);
   await db.query("insert into cl360_saas_vacancies values($1,$2,'QUALTIA-PROD','Qualtia · Operario de producción / Ayudante general','San Nicolás de los Garza, Nuevo León','active')",[s,v]);
   await db.query("insert into cl360_saas_vacancy_recruiters values($1,$2,$3,true)",[s,v,u]);
  }
  await db.exec(doc('cl360-qualtia-intake.sql'));
  await db.exec(doc('cl360-eterni-internal-sponsorship.sql'));
  const value=async(q,params=[])=> (await db.query(q,params)).rows[0]?.x;
  const role=async(s,u)=>{await db.query("select set_config('request.jwt.claim.sub',$1,false)",[u]);return value("select cl360_saas_private.caller_product_role($1) x",[s]);};
  const ready=()=>value('select public.cl360_qualtia_intake_ready() x');
  const board=()=>value('select public.cl360_qualtia_board_visible() x');
  await db.exec('update cl360_saas_private.qual_intake_gate set enabled=true,release_verified=true');
  assert.equal(await role(workspace,owner),null);assert.equal(await ready(),false);assert.equal(await board(),false);
  await db.exec("update public.cl360_saas_trial_access set internal_granted_at=now()");
  assert.equal(await role(other,peer),null);assert.equal(await role(workspace,peer),null);
  assert.equal(await role(workspace,owner),'recruiter');assert.equal(await ready(),true);assert.equal(await board(),true);
  assert.deepEqual(await value('select public.cl360_saas_my_trial() x'),{state:'active',expires_at:null,billing:'no_charge',access_mode:'internal',owner_display:'Rubén Martínez'});
  await db.query("select cl360_saas_private.lock_recruiter($1)",[workspace]);
  await db.query("select public.cl360_qualtia_intake_receive($1,'Persona de prueba','5500000000',true,'qual-intake-v3',$2)",[id(7),{traslado:'si',experiencia:'si',disponibilidad:'disponible'}]);
  assert.equal(await value("select count(*)::int x from cl360_saas_private.qual_intake_queue where (workspace_id,recruiter_id)=($1,$2)",[workspace,owner]),1);
  await db.query("update public.cl360_saas_trial_access set revoked_at=now() where workspace_id=$1",[workspace]);
  assert.equal(await role(workspace,owner),null);assert.equal(await ready(),false);assert.equal(await board(),false);
  await assert.rejects(db.query("select cl360_saas_private.lock_recruiter($1)",[workspace]),e=>e.code==='42501');
  assert.equal(await value("select status x from workspace_members where workspace_id=$1 and user_id=$2",[workspace,owner]),'inactive');
 } finally {await db.close();}
});
