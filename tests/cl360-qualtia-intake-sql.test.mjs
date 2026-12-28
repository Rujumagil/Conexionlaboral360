import {cl360PublicGuard,readBoundedJson} from "../supabase/functions/_shared/cl360-public-abuse.ts";
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {runInNewContext} from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {webcrypto} from 'node:crypto';
import {stops} from '../vacantes/qualtia/rutas.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const [ws,job,eterni,gc,other,org]=[1,2,3,4,5,6].map(id);
test('disabled by default, routed only to the assigned Eterni recruiter, consented receipt and transactional claim',async()=>{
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
 create table public.cl360_saas_trial_access(workspace_id uuid, user_id uuid, vacancy_id uuid, activated_at timestamptz, expires_at timestamptz,revoked_at timestamptz);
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
 await db.exec(readFileSync(new URL('../docs/cl360-qualtia-retention.sql',import.meta.url),'utf8'));
 await db.exec("create function cl360_saas_private.eterni_internal_grant(uuid,uuid,timestamptz,timestamptz) returns boolean language sql as $$select false$$; alter table public.cl360_saas_trial_access add column if not exists internal_granted_at timestamptz;");
 await db.exec("CREATE FUNCTION cl360_saas_private.thay_qualtia_stops() RETURNS jsonb LANGUAGE sql IMMUTABLE AS $catalog$ SELECT $data$"+JSON.stringify(stops)+"$data$::jsonb $catalog$; REVOKE ALL ON FUNCTION cl360_saas_private.thay_qualtia_stops() FROM PUBLIC,anon,authenticated,service_role;");
 const candidate=readFileSync(new URL('../docs/cl360-qualtia-transport-web.candidate.sql',import.meta.url),'utf8');
 await db.exec(candidate.slice(candidate.indexOf('CREATE OR REPLACE FUNCTION public.cl360_qualtia_intake_receive'),candidate.lastIndexOf('COMMIT;')));
 const roles=new Set(['anon','authenticated','service_role']);
 async function as(role,actor,q,args=[]){
   assert.ok(roles.has(role));
   await db.query("select set_config('request.jwt.claim.sub',$1,false)",[actor||'']);
   await db.exec('set role '+role);
   try {return (await db.query(q,args)).rows;} finally{await db.exec('reset role');}
 }
 const ready=async()=> (await as('anon',null,'select cl360_qualtia_intake_ready() x'))[0].x;
 const receive=(i,{consent=true,version='qual-intake-v3',role='service_role',screening={traslado:'revisar',experiencia:'no',disponibilidad:'confirmar'}}={})=>as(role,null,"select cl360_qualtia_intake_receive($1,$2,'5500000000',$3,$4,$5) x",[id(i),i===11?'Persona Ficticia':('Persona de prueba '+i),consent,version,screening]);
 const list=(actor,space=ws)=>as('authenticated',actor,'select * from cl360_qualtia_intake_my($1,$2)',[space,job]);
 const take=(actor,space,i)=>as('authenticated',actor,'select cl360_qualtia_intake_take($1,$2,$3) x',[space,job,id(i)]);
 assert.equal(await ready(),false);
 await assert.rejects(receive(11),e=>e.code==='42501');
 await db.exec('update cl360_saas_private.qual_intake_gate set enabled=true');
 assert.equal(await ready(),false);
 await db.exec('update cl360_saas_private.qual_intake_gate set release_verified=true');
 assert.equal(await ready(),true);
 await assert.rejects(receive(11,{consent:false}),e=>e.code==='22023');
 await assert.rejects(receive(11,{version:'g-and-c'}),e=>e.code==='22023');
 await assert.rejects(receive(11,{role:'anon'}),e=>e.code==='42501');
 await assert.rejects(receive(11,{screening:{traslado:'invalid'}}),e=>e.code==='22023');
 let handler;
 const env={SUPABASE_URL:'https://fixture.example',SUPABASE_SERVICE_ROLE_KEY:'fixture-service-role'};
 const edgeSource=stripTypeScriptTypes(readFileSync(new URL('../supabase/functions/cl360-qual-intake/index.ts',import.meta.url),'utf8'),{mode:'strip'}).replace(/^import .*?;\r?\n/gm,'');
 runInNewContext(edgeSource,{Deno:{env:{get:k=>env[k]},serve:fn=>{handler=fn}},Request,Response,TextEncoder,TextDecoder,AbortSignal,crypto:webcrypto,cl360PublicGuard,readBoundedJson,fetch:async(url,opt)=>{
  if(String(url).endsWith("/rpc/cl360_public_abuse_take"))return new Response("true");
  assert.equal(url,'https://fixture.example/rest/v1/rpc/cl360_qualtia_intake_receive');
  const x=JSON.parse(opt.body);
  try{
   const out=await as('service_role',null,'select cl360_qualtia_intake_receive($1,$2,$3,$4,$5,$6) x',[x.p_request,x.p_name,x.p_phone,x.p_consent,x.p_version,x.p_screening]);
   return new Response(JSON.stringify(out[0].x),{status:200});
  }catch(e){return new Response(JSON.stringify({code:e.code}),{status:400});}
 }});
 const payload={requestId:id(11),name:'Persona Ficticia',phone:'5500000000',consent:true,version:'qual-intake-v3',screening:{traslado:'revisar',experiencia:'no',disponibilidad:'confirmar'}};
 const post=()=>new Request('https://fixture.example',{method:'POST',headers:{origin:'https://conexionlaboral360.app','content-type':'application/json'},body:JSON.stringify(payload)});
 assert.equal((await handler(post())).status,202);
 assert.equal((await handler(post())).status,202);
 assert.deepEqual(await list(gc),[]);
 assert.deepEqual(await list(eterni,other),[]);
 const got=await list(eterni);
 assert.equal(got.length,1); assert.equal(got[0].id,id(11));
 assert.equal('phone' in got[0],false);
 assert.deepEqual(got[0].screening,{traslado:'revisar',experiencia:'no',disponibilidad:'confirmar'});
 await assert.rejects(take(gc,ws,11),e=>e.code==='42501');
 await assert.rejects(take(eterni,other,11),e=>e.code==='42501');
 await take(eterni,ws,11); await take(eterni,ws,11);
 assert.equal((await list(eterni))[0].taken,true);
 assert.equal((await list(eterni))[0].name,'Persona Ficticia');
 assert.equal((await db.query('select retention_person_id from cl360_saas_private.qual_intake_queue where id=$1',[id(11)])).rows[0].retention_person_id,id(11));
 const apps=(await db.query('select actor,workspace_id,vacancy_id from cl360_saas_applications')).rows;
 assert.deepEqual(apps,[{actor:eterni,workspace_id:ws,vacancy_id:job}]);
 const consent=(await db.query('select name,phone,notice_version,application_id from cl360_saas_private.qual_intake_queue')).rows;
 assert.deepEqual(consent,[{name:null,phone:null,notice_version:'qual-intake-v3',application_id:id(11)}]);
 for(const traslado of ['route_q09-01','pending_q01-16','route_q99-99'])await assert.rejects(receive(50,{screening:{traslado,experiencia:'no',disponibilidad:'confirmar'}}),e=>e.code==='22023');
 const choices=['route_q01-16','own_confirmed','pending_q09-01','revisar','si'];
 for(let i=1;i<=5;i++)await receive(20+i,{screening:{traslado:choices[i-1],experiencia:'no',disponibilidad:'confirmar'}});
 const received=await list(eterni); for(const traslado of choices)assert.ok(received.some(r=>r.screening.traslado===traslado));
 await assert.rejects(receive(30),e=>e.code==='54000');
 await db.query("update cl360_saas_trial_access set expires_at=now() where workspace_id=$1",[ws]);
 assert.equal(await ready(),false);assert.deepEqual(await list(eterni),[]);
 await assert.rejects(receive(31),e=>e.code==='42501');
 await db.exec("update cl360_saas_private.qual_intake_queue set received_at=now()-interval '31 days'; select cl360_saas_private.qual_intake_prune()");
 const retained=(await db.query("select id,dedupe from cl360_saas_private.qual_intake_queue")).rows;
 assert.deepEqual(retained,[{id:id(11),dedupe:null}]);
 }finally{await db.close();}
});
