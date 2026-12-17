// Real, disposable GoTrue + PostgreSQL + PostgREST, loopback only.
const assert=require('node:assert/strict'),{createHmac,randomUUID}=require('node:crypto'),{execFileSync}=require('node:child_process');
const auth='http://127.0.0.1:9999',rest='http://127.0.0.1:3000';
assert.equal(process.env.PGDATABASE,'cl360_auth_qa');
assert.equal(process.env.PGHOST,'127.0.0.1');
assert.match(process.env.QA_JWT_SECRET??'',/^[a-f0-9]{96}$/);
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const secret=process.env.QA_JWT_SECRET,sign=p=>{const b=x=>Buffer.from(JSON.stringify(x)).toString('base64url');const s=b({alg:'HS256',typ:'JWT'})+'.'+b(p);return s+'.'+createHmac('sha256',secret).update(s).digest('base64url');};
const service=sign({role:'service_role',iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+1800});
async function call(base,path,{method='POST',body,token}={}){
 const r=await fetch(base+path,{method,headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(12000)});
 const data=await r.json().catch(()=>null);return {ok:r.ok,status:r.status,data};
}
function ok(r,label){assert.ok(r.ok,label+' returned HTTP '+r.status+' '+(r.data?.code??r.data?.error_code??''));return r.data;}
function denied(r,label){assert.ok([401,403].includes(r.status),label+' expected denial, HTTP '+r.status);}
const rpc=(name,body={},token)=>call(rest,'/rpc/'+name,{body,token});
const sql=(query)=>execFileSync('psql',['-X','-q','-A','-t','-v','ON_ERROR_STOP=1'],{input:query,encoding:'utf8'}).trim();
const safe=x=>{assert.match(x,uuid);return "'"+x+"'";};
async function user(label){
 const email=label+'@example.invalid',password='Qa-'+randomUUID()+'!';
 const u=ok(await call(auth,'/admin/users',{token:service,body:{email,password,email_confirm:true}}),'create synthetic '+label);
 const id=u.id??u.user?.id; safe(id);
 const s=ok(await call(auth,'/token?grant_type=password',{body:{email,password}}),'GoTrue sign-in '+label);
 assert.equal(s.user?.id,id,label+' identity');assert.equal(typeof s.access_token,'string');
 return {id,token:s.access_token};
}
const A='00000000-0000-0000-0000-00000000000a',B='00000000-0000-0000-0000-00000000000b';
const W=(id)=>({p_workspace:id});
(async()=>{
 const [operator,coordinator,recruiter,outsider,unassigned,owner]=await Promise.all(['operator','coordinator','recruiter-one','other-company','unassigned','owner-fixture'].map(user));
 console.log('PASS: six distinct GoTrue accounts signed in with real access tokens');
 // Provisioning never confers access, even for the platform administrator.
 denied(await rpc('cl360_saas_register_client',{p_request_id:randomUUID(),p_organization_name:'Alta ficticia',p_organization_slug:'alta-ficticia',p_workspace_name:'Onboarding QA',p_workspace_slug:'onboarding-qa'},operator.token),'operator cannot bypass provisioning');
 const provision={p_request_id:randomUUID(),p_organization_name:'Alta ficticia',p_organization_slug:'alta-ficticia',p_workspace_name:'Onboarding QA',p_workspace_slug:'onboarding-qa'};
 const created=ok(await rpc('cl360_saas_register_client',provision,service),'service onboarding');
 const retry=ok(await rpc('cl360_saas_register_client',provision,service),'onboarding retry');
 assert.equal(created.created,true);assert.equal(retry.created,false);assert.equal(retry.workspace_id,created.workspace_id);
 assert.equal(sql('select status from public.cl360_saas_workspaces where workspace_id='+safe(created.workspace_id)+';'),'pending');
 assert.equal(sql('select count(*) from public.cl360_saas_memberships where workspace_id='+safe(created.workspace_id)+';'),'0');
 console.log('PASS: audited service onboarding is idempotent, pending and grants no account access');
 sql(`insert into public.profiles(id,display_name) values
 (${safe(operator.id)},'Operador QA'),(${safe(coordinator.id)},'Coordinación QA'),(${safe(recruiter.id)},'Reclutadora 1 QA'),
 (${safe(outsider.id)},'Otra empresa QA'),(${safe(unassigned.id)},'Sin asignar QA'),(${safe(owner.id)},'Owner QA');
 insert into public.organizations(id,name,slug,status) values ('00000000-0000-0000-0001-00000000000a','Empresa A QA','empresa-a-qa','active'),('00000000-0000-0000-0001-00000000000b','Empresa B QA','empresa-b-qa','active');
 insert into public.workspaces(id,organization_id,name,slug,workspace_type,status) values
 ('${A}','00000000-0000-0000-0001-00000000000a','Empresa A QA','reclutamiento','client','active'),('${B}','00000000-0000-0000-0001-00000000000b','Empresa B QA','reclutamiento','client','active');
 insert into public.cl360_saas_workspaces(workspace_id,status) values ('${A}','active'),('${B}','active');
 insert into public.workspace_members(workspace_id,user_id,role,status) values
 ('${A}',${safe(owner.id)},'viewer','active'),('${A}',${safe(coordinator.id)},'viewer','active'),('${A}',${safe(recruiter.id)},'viewer','active'),('${B}',${safe(outsider.id)},'viewer','active');
 insert into public.cl360_saas_memberships(workspace_id,user_id,role,status) values
 ('${A}',${safe(owner.id)},'owner','active'),('${A}',${safe(coordinator.id)},'supervisor','active'),('${A}',${safe(recruiter.id)},'recruiter','active'),('${B}',${safe(outsider.id)},'recruiter','active');
 insert into public.cl360_saas_supervisor_activation(workspace_id,user_id,enabled) values ('${A}',${safe(coordinator.id)},true);
 insert into public.cl360_saas_platform_operators values (${safe(operator.id)},true);
 insert into public.cl360_saas_support_contacts values ('${A}',${safe(operator.id)});`);
 const overview=ok(await rpc('cl360_saas_platform_overview',{},operator.token),'platform overview');assert.deepEqual(overview.counts,{companies:3,spaces:3,active:2,pending:1,suspended:0,unavailable:0});
 denied(await rpc('cl360_saas_platform_overview',{},coordinator.token),'coordinator cannot use platform panel');
 denied(await rpc('cl360_saas_platform_overview',{},recruiter.token),'recruiter cannot use platform panel');
 denied(await rpc('cl360_saas_platform_overview',{},unassigned.token),'signed-in account without roles');
 denied(await rpc('cl360_saas_recruiter_snapshot',W(A),operator.token),'operator cannot see A candidate list');
 assert.deepEqual(ok(await rpc('cl360_saas_my_workspaces',{},operator.token),'operator workspaces'),[]);
 assert.deepEqual(ok(await rpc('cl360_saas_my_workspaces',{},unassigned.token),'unassigned workspaces'),[]);
 console.log('PASS: independent platform grants and recruiter scope');
 const v=ok(await rpc('cl360_saas_create_vacancy',{...W(A),p_code:'QA01',p_title:'Vacante QA',p_location:'Zona prueba',p_target:2},owner.token),'vacancy fixture');
 safe(v);
 for(const u of [coordinator,recruiter])ok(await rpc('cl360_saas_set_vacancy_recruiter',{...W(A),p_vacancy:v,p_user:u.id,p_active:true},owner.token),'vacancy assignment');
 const mine=ok(await rpc('cl360_saas_create_linked_application',{...W(A),p_request:randomUUID(),p_name:'Expediente R1 Ficticio',p_phone:'2025550101',p_vacancy_id:v},recruiter.token),'recruiter records case');
 const other=ok(await rpc('cl360_saas_create_linked_application',{...W(A),p_request:randomUUID(),p_name:'Expediente Coordinación Ficticio',p_phone:'2025550102',p_vacancy_id:v},coordinator.token),'coordinator records personal case');
 assert.notEqual(mine.id,other.id);
 const snap=async u=>ok(await rpc('cl360_saas_recruiter_snapshot',W(A),u.token),'personal snapshot');
 assert.deepEqual((await snap(recruiter)).applications.map(x=>x.id),[mine.id]);
 assert.deepEqual((await snap(coordinator)).applications.map(x=>x.id),[other.id]);
 denied(await rpc('cl360_saas_recruiter_snapshot',W(A),outsider.token),'company B cannot read A');
 denied(await rpc('cl360_saas_candidate_timeline',{...W(A),p_application:mine.id,p_page:1},coordinator.token),'coordinator cannot open same-company recruiter case');
 const date='2026-03-04';
 sql("update public.cl360_saas_application_events set occurred_at='2026-03-04T18:00:00Z' where workspace_id="+safe(A)+";");
 const args={...W(A),p_anchor:date};
 const report=ok(await rpc('cl360_saas_supervisor_report',args,coordinator.token),'authorized team report');
 assert.equal(report.self.captured,1);assert.equal(report.team[0].captured,1);
 assert.ok(!/Expediente|202555010|person_id/.test(JSON.stringify(report)));
 denied(await rpc('cl360_saas_supervisor_report',args,recruiter.token),'recruiter cannot open team report');
 denied(await rpc('cl360_saas_supervisor_report',{...W(B),p_anchor:date},coordinator.token),'coordinator cannot open other-company report');
 console.log('PASS: recruiter and coordinator keep their own cases, team view is aggregate-only');
 const ticket=ok(await rpc('cl360_saas_support_request',{...W(A),p_reason:'access'},coordinator.token),'company authorizes named support');
 safe(ticket);const diagnostic=ok(await rpc('cl360_saas_support_read_access',{p_ticket:ticket},operator.token),'support limited diagnosis');
 assert.equal(diagnostic.recruiters_active,1);assert.equal(diagnostic.coordinators_active,1);
 denied(await rpc('cl360_saas_recruiter_snapshot',W(A),operator.token),'support never permits candidate access');
 ok(await rpc('cl360_saas_support_revoke',{p_ticket:ticket},coordinator.token),'company revokes');
 denied(await rpc('cl360_saas_support_read_access',{p_ticket:ticket},operator.token),'support stops after revocation using identical JWT');
 assert.deepEqual((await snap(recruiter)).applications.map(x=>x.id),[mine.id]);
 assert.equal(sql("select legacy_note from public.cl360_weekly_work_records where id='legacy-sentinel';"),'unchanged fixture');
 console.log('PASS: revocation takes effect on existing session; recruiter and legacy fixture unchanged');

 // Exercise the control-plane rollback without deleting companies, membership, or legacy records.
 sql('update public.cl360_saas_platform_operators set active=false where user_id='+safe(operator.id)+';');
 denied(await rpc('cl360_saas_platform_overview',{},operator.token),'platform role rollback applies to existing session');
 assert.deepEqual((await snap(recruiter)).applications.map(x=>x.id),[mine.id]);
 assert.deepEqual((await snap(coordinator)).applications.map(x=>x.id),[other.id]);
 assert.equal(sql("select legacy_note from public.cl360_weekly_work_records where id='legacy-sentinel';"),'unchanged fixture');
 console.log('PASS: platform rollback revokes only the separate control-plane role, leaves existing recruiter work unchanged');

})().catch(e=>{console.error(e.message);process.exitCode=1});
