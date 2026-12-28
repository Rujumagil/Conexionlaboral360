// Disposable synthetic DB. Executes production-derived provisioning routines from versioned SQL.
const {PGlite}=require('@electric-sql/pglite');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const fn=(file,name)=>{const src=read(file),match=new RegExp('create (?:or replace )?function '+name.replaceAll('.','\\.')+'\\(','i').exec(src);if(!match)throw Error(name);const end=src.indexOf('$$;',src.indexOf('$$',match.index)+2);if(end<0)throw Error(name+' delimiter');return src.slice(match.index,end+3)};
const db=new PGlite(),q=async(sql,args=[])=>db.query(sql,args),exec=sql=>db.exec(sql);
const id=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0');
const sess=n=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0');
const factor=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0');
const auth=async(n,aal='aal2',session=sess(n))=>{await exec('reset role; set role authenticated');await q("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",[id(n),JSON.stringify({aal,session_id:session})])};
let n=0;const pass=label=>{n++;console.log('PASS: '+label)};
async function deny(label,sql,args=[],code='42501'){await assert.rejects(()=>q(sql,args),e=>e.code===code);pass(label)}
const epoch='2026-12-28T15:00:00.123456Z';
(async()=>{
 await exec(`
 create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
 create schema auth; grant usage on schema auth to authenticated;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,deleted_at timestamptz,banned_until timestamptz);
 create table auth.identities(user_id uuid references auth.users(id),provider text);
 create table auth.sessions(id uuid primary key,user_id uuid,aal text,not_after timestamptz,factor_id uuid,created_at timestamptz,oauth_client_id uuid);
 create table auth.mfa_factors(id uuid primary key,user_id uuid,status text,factor_type text);
 create schema cl360_saas_private; revoke all on schema cl360_saas_private from public; grant usage on schema cl360_saas_private to authenticated;
 create table cl360_saas_private.commercial_owner(singleton boolean primary key default true check(singleton),user_id uuid unique references auth.users(id),active boolean,enrollment_session_id uuid,enrollment_expires_at timestamptz);
 create table public.cl360_saas_platform_operators(user_id uuid primary key,active boolean);
 create table cl360_saas_private.trial_auto_config(singleton boolean primary key default true,enabled boolean,daily_limit int);
 insert into cl360_saas_private.trial_auto_config values(true,false,10);
 create table public.profiles(id uuid primary key references auth.users(id));
 create table public.organizations(id uuid primary key default gen_random_uuid(),name text,slug text unique,status text);
 create table public.workspaces(id uuid primary key default gen_random_uuid(),organization_id uuid references public.organizations(id),name text,slug text,business_name text,workspace_type text,status text,unique(organization_id,slug));
 create table public.cl360_saas_workspaces(workspace_id uuid primary key references public.workspaces(id),status text);
 create table public.workspace_members(workspace_id uuid references public.workspaces(id),user_id uuid references auth.users(id),role text,status text,primary key(workspace_id,user_id));
 create table public.cl360_saas_memberships(workspace_id uuid references public.cl360_saas_workspaces(workspace_id),user_id uuid references auth.users(id),role text,status text,primary key(workspace_id,user_id));
 create table public.cl360_saas_vacancies(id uuid primary key default gen_random_uuid(),workspace_id uuid references public.cl360_saas_workspaces,code text,title text,location text,target int,status text,created_by uuid,unique(workspace_id,id),unique(workspace_id,code));
 create table public.cl360_saas_vacancy_recruiters(workspace_id uuid,vacancy_id uuid,user_id uuid,assigned_by uuid,primary key(workspace_id,vacancy_id,user_id),foreign key(workspace_id,user_id) references public.workspace_members,foreign key(workspace_id,vacancy_id) references public.cl360_saas_vacancies(workspace_id,id));
 create table public.cl360_saas_vacancy_audit(workspace_id uuid,vacancy_id uuid,actor_user_id uuid,action text,details jsonb);
 create table public.cl360_saas_invitations(workspace_id uuid);
 create table public.cl360_saas_trial_access(workspace_id uuid primary key,user_id uuid unique,vacancy_id uuid,activated_by uuid,activated_at timestamptz,expires_at timestamptz check(expires_at=activated_at+interval '720 hours'),revoked_at timestamptz,source text,foreign key(workspace_id,vacancy_id) references public.cl360_saas_vacancies(workspace_id,id));
 -- Sentinel tables: no actual channel/publication/billing actions in this fixture.
 create table public.cl360_public_jobs_stub(id uuid);
 create table public.channel_connections(id uuid);
 create table cl360_saas_private.thay_tenant_runtime_stub(id uuid);
 `);
 await exec(fn('docs/cl360-saas-commercial-overview.candidate.sql','cl360_saas_private.commercial_owner_state'));
 await exec(read('docs/cl360-saas-client-provisioning.sql'));
 await exec(read('docs/cl360-saas-trial-intake.sql'));
 await exec(read('docs/cl360-saas-trial-preparation.sql'));
 await exec(fn('docs/cl360-saas-trial-activation.sql','cl360_saas_private.activate_trial'));
 await exec(fn('docs/cl360-saas-trial-activation.sql','cl360_saas_private.caller_product_role'));
 await exec("revoke all on function cl360_saas_private.activate_trial(uuid,uuid,text) from public,anon,authenticated,service_role");
 await exec(read('docs/cl360-saas-commercial-trial-approval.candidate.sql'));
 for(let i=1;i<=8;i++){
  await q('insert into auth.users values($1,$2,now(),null,null)',[id(i),'synthetic-'+i+'@example.invalid']);
  await q('insert into public.profiles values($1)',[id(i)]);
  if(i!==7)await q("insert into auth.identities values($1,'google')",[id(i)]);
 }
 for(const i of [1,2]){
  await q("insert into auth.sessions values($1,$2,'aal2',now()+interval '1 day',$3,now(),null)",[sess(i),id(i),factor(i)]);
  await q("insert into auth.mfa_factors values($1,$2,'verified','totp')",[factor(i),id(i)]);
 }
 await q('insert into cl360_saas_private.commercial_owner(user_id,active) values($1,true)',[id(1)]);
 await q('insert into public.cl360_saas_platform_operators values($1,true)',[id(2)]);
 await q('update auth.users set banned_until=now()+interval \'1 day\' where id=$1',[id(4)]);
 for(const i of [1,3,4,5,6,7,8])await q("insert into public.cl360_saas_trial_intake(user_id,company_name,job_title,city,region,consent_version,received_at) values($1,$2,$3,'Zapopan','Jalisco','cl360-trial-v1',$4)",[id(i),'Empresa ficticia '+i,i===6?'FAIL_ATOMIC':'Auxiliar '+i,epoch]);
 const existing=(await q("select public.cl360_saas_register_client(gen_random_uuid(),'Empresa ajena','otra-empresa','Operación','operacion') as d")).rows[0].d;
 await q("insert into public.cl360_saas_memberships values($1,$2,'recruiter','active')",[existing.workspace_id,id(5)]);
 const queue='select public.cl360_saas_commercial_trial_queue() as d';
 const approve='select public.cl360_saas_commercial_approve_trial($1,$2,$3) as d';
 for(const role of ['anon','service_role'])for(const sig of ['public.cl360_saas_commercial_trial_queue(timestamptz,uuid)','public.cl360_saas_commercial_approve_trial(uuid,timestamptz,text)','cl360_saas_private.commercial_trial_queue(timestamptz,uuid)','cl360_saas_private.commercial_approve_trial(uuid,timestamptz,text)']){
  assert.equal((await q('select has_function_privilege($1,$2,\'execute\') ok',[role,sig])).rows[0].ok,false);
 }
 pass('anon/service ACL blocked for all four endpoints');
 await auth(2);await deny('other active legacy operator cannot read',queue);await deny('other active legacy operator cannot approve',approve,[id(3),epoch,'received']);
 await deny('direct private endpoint still denies other operator','select cl360_saas_private.commercial_approve_trial($1,$2,$3)',[id(3),epoch,'received']);
 await auth(1,'aal1');await deny('owner token without AAL2 cannot review',queue);await deny('owner token without AAL2 cannot approve',approve,[id(3),epoch,'received']);
 await auth(1,'aal2',sess(2));await deny('wrong real session cannot approve',approve,[id(3),epoch,'received']);
 await auth(1);const list=(await q(queue)).rows[0].d;
 assert.equal(list.length,7);assert.equal(list.find(x=>x.user_id===id(1)).blocked_reason,'self');assert.equal(list.find(x=>x.user_id===id(4)).blocked_reason,'identity');assert.equal(list.find(x=>x.user_id===id(5)).blocked_reason,'membership');assert.equal(list.find(x=>x.user_id===id(7)).blocked_reason,'identity');assert.equal(list.find(x=>x.user_id===id(3)).blocked_reason,null);
 assert.equal(JSON.stringify(list).includes('@example.invalid'),false);assert.equal(Object.hasOwn(list[0],'brand_logo'),false);pass('authorized queue, minimal data, explicit blocked reasons');
 await deny('self approval denied',approve,[id(1),epoch,'received'],'22023');
 await deny('stale timestamp denied',approve,[id(3),'2026-12-28T15:00:00Z','received'],'40001');
 await deny('stale state denied',approve,[id(3),epoch,'prepared'],'40001');
 await deny('banned applicant denied',approve,[id(4),epoch,'received']);
 await deny('existing member denied',approve,[id(5),epoch,'received']);
 await deny('unverified Google identity denied',approve,[id(7),epoch,'received']);
 await deny('unknown applicant denied',approve,[id(9),epoch,'received'],'40001');
 await deny('incomplete cursor fails closed','select public.cl360_saas_commercial_trial_queue($1,null)',[epoch],'22023');
 await exec('reset role'); await exec("update auth.mfa_factors set status='unverified' where id='"+factor(1)+"'");
 await auth(1);await deny('revoked TOTP denies writer',approve,[id(3),epoch,'received']);
 await exec('reset role');await exec("update auth.mfa_factors set status='verified' where id='"+factor(1)+"'");
 await exec('update cl360_saas_private.commercial_owner set active=false');
 await auth(1);await deny('revoked commercial owner denies writer',approve,[id(3),epoch,'received']);
 await exec('reset role; update cl360_saas_private.commercial_owner set active=true');
 await exec("create function public.fixture_fail_trial() returns trigger language plpgsql as $$ begin if new.title='FAIL_ATOMIC' then raise exception 'fixture failure';end if;return new;end $$;create trigger fixture_fail before insert on public.cl360_saas_vacancies for each row execute function public.fixture_fail_trial()");
 await auth(1);await deny('activation failure rolls back preparation atomically',approve,[id(6),epoch,'received'],'P0001');
 await exec('reset role');assert.equal((await q('select count(*)::int n from public.cl360_saas_trial_preparation where user_id=$1',[id(6)])).rows[0].n,0);
 assert.equal((await q("select count(*)::int n from public.organizations where name='Empresa ficticia 6'")).rows[0].n,0);pass('failed activation created neither organization nor preparation');
 await auth(1);const receipt=(await q(approve,[id(3),epoch,'received'])).rows[0].d;assert.equal(receipt.state,'activated');assert.ok(Date.parse(receipt.expires_at));pass('one explicit Dirección approval activates trial');
 await deny('repeated approval is stale, never creates twice',approve,[id(3),epoch,'received'],'40001');
 assert.equal((await q(queue)).rows[0].d.some(x=>x.user_id===id(3)),false);
 await exec('reset role');const x=(await q("select t.workspace_id,t.activated_by,t.source,t.expires_at=t.activated_at+interval '720 hours' as duration,w.status shared_status,s.status product_status,wm.role shared_role,wm.status shared_member,m.role product_role,m.status product_member,v.code,v.target,v.title,v.location,(select count(*) from public.cl360_saas_vacancy_recruiters r where r.workspace_id=t.workspace_id and r.user_id=t.user_id)::int recruiter_count from public.cl360_saas_trial_access t join public.workspaces w on w.id=t.workspace_id join public.cl360_saas_workspaces s on s.workspace_id=t.workspace_id join public.workspace_members wm on wm.workspace_id=t.workspace_id and wm.user_id=t.user_id join public.cl360_saas_memberships m on m.workspace_id=t.workspace_id and m.user_id=t.user_id join public.cl360_saas_vacancies v on v.workspace_id=t.workspace_id and v.id=t.vacancy_id where t.user_id=$1",[id(3)])).rows[0];
 assert.equal(x.activated_by,id(1));assert.equal(x.source,'operator');assert.equal(x.duration,true);assert.equal(x.shared_status,'inactive');assert.equal(x.product_status,'active');assert.equal(x.shared_role,'viewer');assert.equal(x.shared_member,'inactive');assert.equal(x.product_role,'recruiter');assert.equal(x.product_member,'active');assert.equal(x.code,'PRIMERA');assert.equal(x.target,1);assert.equal(x.title,'Auxiliar 3');assert.equal(x.location,'Zapopan, Jalisco');assert.equal(x.recruiter_count,1);pass('exact one private vacancy, 30 days, shared membership stays inactive');
 assert.equal((await q("select count(*)::int n from public.cl360_saas_vacancy_audit where actor_user_id=$1 and action='created'",[id(1)])).rows[0].n,1);pass('approval actor audited');
 await auth(3);assert.equal((await q('select cl360_saas_private.caller_product_role($1) role',[x.workspace_id])).rows[0].role,'recruiter');
 await auth(4);assert.equal((await q('select cl360_saas_private.caller_product_role($1) role',[x.workspace_id])).rows[0].role,null);pass('new client isolation');
 await exec('reset role');await q("select cl360_saas_private.prepare_trial($1,$2,'operator')",[id(8),id(2)]);
 await auth(1);const p=(await q(queue)).rows[0].d.find(v=>v.user_id===id(8));assert.equal(p.state,'prepared');await q(approve,[id(8),epoch,'prepared']);pass('existing prepared private request activated without duplicate workspace');
 await exec('reset role');assert.equal((await q('select count(*)::int n from public.cl360_saas_trial_access')).rows[0].n,2);
 assert.equal((await q('select count(*)::int n from public.cl360_saas_platform_operators')).rows[0].n,1);
 assert.equal((await q("select count(*)::int n from public.cl360_saas_platform_operators where user_id=$1",[id(1)])).rows[0].n,0);
 assert.equal((await q('select enabled from cl360_saas_private.trial_auto_config')).rows[0].enabled,false);
 for(const t of ['public.channel_connections','public.cl360_public_jobs_stub','cl360_saas_private.thay_tenant_runtime_stub'])assert.equal((await q('select count(*)::int n from '+t)).rows[0].n,0);
 pass('no platform-operator grant, automatic activation, public vacancy or channel writes');
 await exec(read('docs/cl360-saas-commercial-trial-approval.rollback.sql'));
 assert.equal((await q("select to_regprocedure('public.cl360_saas_commercial_approve_trial(uuid,timestamptz,text)') is null as dropped")).rows[0].dropped,true);
 assert.equal((await q('select count(*)::int n from public.cl360_saas_trial_access')).rows[0].n,2);pass('rollback removes only endpoints, approved records preserved');
 console.log('DIRECCIÓN TRIAL SQL QA '+n+' PASS');
})().finally(()=>db.close()).catch(e=>{console.error(e);process.exitCode=1});
