import {PGlite} from '@electric-sql/pglite';import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';import {readFileSync} from 'node:fs';import {randomUUID} from 'node:crypto';import assert from 'node:assert/strict';
const db=new PGlite({extensions:{pgcrypto}}),read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const w='e0000000-0000-4000-9000-000000000002',a='e0000000-0000-4000-9000-000000000003',o='e0000000-0000-4000-9000-000000000001',v='e0000000-0000-4000-9000-000000000005',v2='e0000000-0000-4000-9000-000000000006',other='e0000000-0000-4000-9000-000000000004';
const exec=s=>db.exec(s),q=(s,p=[])=>db.query(s,p),rpc=async(s,p=[])=>(await q(s,p)).rows[0].r,root=()=>exec('reset role');
const as=async(role,actor='')=>{await root();await q("select set_config('request.jwt.claim.sub',$1,false)",[actor]);await exec('set role '+role)};
const board=(page=1)=>rpc('select public.cl360_saas_freelance_pipeline($1,$2) r',[w,page]);
const cmd=(id,rev,command,milestone=null,request=randomUUID())=>rpc('select public.cl360_saas_freelance_pipeline_command($1,$2,$3,$4,$5,$6) r',[w,id,rev,request,command,milestone]);
let count=0;const check=async(name,fn)=>{await fn();console.log('PASS',++count,name)};
try{
 await exec(read('./lab/cl360-freelance-pipeline-fixture.sql'));await exec(read('../docs/cl360-saas-freelance-pipeline.sql'));
 await q("insert into organizations values($1,'active')",[o]);await q("insert into workspaces(id,organization_id,status,workspace_type,slug) values($1,$2,'inactive','client','cl360-trial')",[w,o]);
 await q("insert into cl360_saas_workspaces values($1,'active')",[w]);await q("insert into workspace_members values($1,$2,'viewer','inactive')",[w,a]);await q("insert into cl360_saas_memberships values($1,$2,'recruiter','active')",[w,a]);
 await q("insert into cl360_saas_trial_access(workspace_id,user_id,internal_granted_at,expires_at) values($1,$2,now(),now()+interval '1 day')",[w,a]);
 for(const [id,code] of [[v,'QA-TEM'],[v2,'QA-OTHER']]){await q("insert into cl360_saas_vacancies(workspace_id,id,code,title,location,target,created_by) values($1,$2,$3,'Synthetic role','Synthetic zone',12,$4)",[w,id,code,a]);await q("insert into cl360_saas_vacancy_recruiters(workspace_id,vacancy_id,user_id,assigned_by) values($1,$2,$3,$3)",[w,id,a]);}
 await as('authenticated',a);await check('no default feature or data',async()=>assert.equal(await board(),null));
 const create=async(job,n)=>(await rpc("select public.cl360_saas_create_linked_application($1,$2,$3,$4,$5) r",[w,randomUUID(),'Synthetic candidate '+n,'0000000000',job])).id;
 const id=await create(v,1);for(let i=2;i<=6;i++)await create(v,i);const unrelated=await create(v2,7);
 await root();await q("insert into cl360_saas_private.freelance_pipeline_scope values($1,$2,$3,true,'Pipeline synthetic','Partner','Employer',123,456,789)",[w,v,a]);
 await as('authenticated',a);await check('only configured vacancy, five records per page',async()=>{const d=await board();assert.equal(d.total,6);assert.equal(d.items.length,5);assert.equal((await board(2)).items.length,1);assert(!d.items.some(x=>x.id===unrelated));assert.equal(d.entryAmount,123)});
 await check('other vacancy cannot be modified',async()=>assert.rejects(cmd(unrelated,0,'advance','attraction')));
 await check('no skipped or inferred steps',async()=>assert.rejects(cmd(id,0,'advance','registered')));
 const req=randomUUID(),s=await cmd(id,0,'advance','attraction',req);
 await check('explicit first milestone persists and duplicate is idempotent',async()=>{assert.equal(s.version,1);assert.equal(s.completed[0].key,'attraction');assert.equal((await cmd(id,0,'advance','attraction',req)).version,1);await assert.rejects(cmd(id,1,'advance','initial_interview',req));await assert.rejects(cmd(id,0,'advance','initial_interview'))});
 await check('hold stops progression and resume preserves progress',async()=>{assert.equal((await cmd(id,1,'hold')).held,true);await assert.rejects(cmd(id,2,'advance','initial_interview'));assert.equal((await cmd(id,2,'resume')).held,false)});
 let n=3;for(const k of ['initial_interview','documents_reviewed','registered','partner_interview','partner_references','partner_evaluations','employer_appointment','employer_validation','employer_evaluations','driving_test']){const x=await cmd(id,n,'advance',k);n=x.version}
 await check('no pipeline hire without existing canonical hired event',async()=>{await assert.rejects(cmd(id,n,'advance','hired'));await assert.rejects(cmd(id,n,'paid_entry'));});
 await root();await q("update public.cl360_saas_applications set stage='hired',hired_at=now(),version=2 where workspace_id=$1 and id=$2",[w,id]);await q("insert into public.cl360_saas_application_events(workspace_id,application_id,actor_user_id,before_stage,after_stage,version) values($1,$2,$3,'new','hired',2)",[w,id,a]);
 await as('authenticated',a);
 n=(await cmd(id,n,'advance','hired')).version;n=(await cmd(id,n,'paid_entry')).version;n=(await cmd(id,n,'advance','induction')).version;
 await check('retention and second payment cannot be prematurely confirmed',async()=>{await assert.rejects(cmd(id,n,'advance','day3'));await assert.rejects(cmd(id,n,'paid_retention'));await assert.rejects(cmd(id,n,'paid_entry'))});
 await root();await q("update public.cl360_saas_applications set hired_at=now()-interval '16 days' where workspace_id=$1 and id=$2",[w,id]);await as('authenticated',a);
 for(const k of ['day3','day7','day15','guarantee_closed'])n=(await cmd(id,n,'advance',k)).version;
 await check('confirmed retention unlocks manual payment record only',async()=>{const x=await cmd(id,n,'paid_retention');assert.equal(x.retentionPaid,true);assert.equal(x.entryPaid,true);assert.equal(x.completed.length,17);assert.equal(x.version,n+1)});
 await as('authenticated',other);await check('other account cannot see or change configured board',async()=>{assert.equal(await board(),null);await assert.rejects(cmd(id,0,'hold'))});
 await as('anon');await check('anon cannot execute pipeline reader',async()=>assert.rejects(board()));
 await as('service_role');await check('service cannot impersonate recruiter',async()=>assert.rejects(board()));
 await root();await check('no direct private table permissions',async()=>{for(const role of ['anon','authenticated','service_role'])assert.equal(await rpc("select has_table_privilege($1,'cl360_saas_private.freelance_pipeline_events','SELECT') r",[role]),false)});
 await exec(read('../docs/cl360-saas-freelance-pipeline-multi.sql'));
 await q("insert into cl360_saas_private.freelance_pipeline_scope(workspace_id,vacancy_id,recruiter_id,enabled,title,partner_label,employer_label,template) values($1,$2,$3,true,'Standard QA','Consultoría','Empresa','standard')",[w,v2,a]);
 const cat=()=>rpc('select public.cl360_saas_freelance_pipeline_catalog($1) r',[w]);
 const by=(job)=>rpc('select public.cl360_saas_freelance_pipeline_v2($1,$2,1) r',[w,job]);
 await as('authenticated',a);
 await check('multi catalog keeps private approved scopes and one board per vacancy',async()=>{assert.equal((await cat()).length,2);assert.equal((await by(v)).total,6);const d=await by(v2);assert.equal(d.total,1);assert.equal(d.items[0].id,unrelated);assert.equal(d.entryAmount,null);assert.equal(d.milestones.length,15);assert(!d.milestones.includes('driving_test'));assert(!d.milestones.includes('guarantee_closed'))});
 await check('previous TEM history preserved, template unchanged',async()=>{const d=await rpc('select public.cl360_saas_freelance_pipeline_v2($1,$2,2) r',[w,v]);const x=d.items.find(k=>k.id===id);assert.equal(x.pipeline.progress.length,17);assert.equal(x.pipeline.entryPaid,true);assert.equal(d.entryAmount,123)});
 let st=await cmd(unrelated,0,'advance','attraction');
 for(const k of ['initial_interview','documents_reviewed','registered','partner_interview'])st=await cmd(unrelated,st.version,'advance',k);
 await check('optional skip remains explicitly not applicable, not confirmed',async()=>{st=await cmd(unrelated,st.version,'skip','partner_references');assert.equal(st.progress.at(-1).status,'not_applicable');assert(!st.completed.some(x=>x.key==='partner_references'));await assert.rejects(cmd(unrelated,st.version,'skip','employer_appointment'))});
 st=await cmd(unrelated,st.version,'skip','partner_evaluations');st=await cmd(unrelated,st.version,'advance','employer_appointment');st=await cmd(unrelated,st.version,'advance','employer_validation');st=await cmd(unrelated,st.version,'skip','employer_evaluations');
 await check('standard flow has no driving test',async()=>assert.rejects(cmd(unrelated,st.version,'advance','driving_test')));
 await root();await q("update public.cl360_saas_applications set stage='hired',hired_at=now()-interval '16 days',version=2 where workspace_id=$1 and id=$2",[w,unrelated]);await q("insert into public.cl360_saas_application_events(workspace_id,application_id,actor_user_id,before_stage,after_stage,version) values($1,$2,$3,'new','hired',2)",[w,unrelated,a]);await as('authenticated',a);
 st=await cmd(unrelated,st.version,'advance','hired');await check('unknown fee is never automatically payable',async()=>assert.rejects(cmd(unrelated,st.version,'paid_entry')));
 for(const k of ['induction','day3','day7','day15'])st=await cmd(unrelated,st.version,'advance',k);
 await check('no retention commission borrowed from TEM',async()=>{assert.equal(st.progress.length,15);await assert.rejects(cmd(unrelated,st.version,'paid_retention'))});
 await as('authenticated',other);await check('foreign account cannot see any private catalog',async()=>{assert.deepEqual(await cat(),[]);assert.equal(await by(v2),null)});
 await root();
 await q("update cl360_saas_private.freelance_pipeline_scope set enabled=false where workspace_id=$1",[w]);await as('authenticated',a);await check('disabled scope immediately hides and blocks commands',async()=>{assert.equal(await board(),null);await assert.rejects(cmd(id,n+1,'hold'))});
 console.log('TOTAL',count,'PASS')
}finally{await db.close()}
