// Only disposable PostgreSQL from cl360-saas-calendar.sql.
const assert=require('node:assert/strict'),{execFile}=require('node:child_process'),{promisify}=require('node:util'),{randomUUID}=require('node:crypto');
const run=promisify(execFile),w='00000000-0000-0000-0000-00000000000a',actor='10000000-0000-0000-0000-000000000002';
async function sql(query){const{stdout}=await run('psql',['-X','-w','-Atq','-h','127.0.0.1','-U','postgres','-d','cl360_test','-v','ON_ERROR_STOP=1','-c',query],{env:{PATH:process.env.PATH,PGPASSWORD:'disposable_test_only',PGCONNECT_TIMEOUT:'3'},timeout:10000});return stdout.trim().split('\n').at(-1);}
const auth=q=>"set role authenticated; select set_config('request.jwt.claim.sub','"+actor+"',false); "+q;
(async()=>{
 const vacancy=await sql("select id from public.cl360_saas_vacancies where workspace_id='"+w+"' and code='G01'");
 assert.match(vacancy,/^[0-9a-f-]{36}$/);
 const apps=[];for(let i=1;i<=2;i++)apps.push(JSON.parse(await sql(auth("select public.cl360_saas_create_linked_application('"+w+"','"+randomUUID()+"','Calendar concurrent QA "+i+"',null,'"+vacancy+"')"))).id);
 const at="(date_trunc('day',now())+interval '20 days 10 hours')";
 const command=(app,offset)=>auth("select public.cl360_saas_interview_command('"+w+"','"+app+"','"+randomUUID()+"','schedule',null,null,"+at+"+interval '"+offset+" minutes',"+at+"+interval '"+(offset+60)+" minutes','video',null)");
 const both=await Promise.allSettled([sql(command(apps[0],0)),sql(command(apps[1],30))]);
 assert.equal(both.filter(x=>x.status==='fulfilled').length,1);assert.match(both.find(x=>x.status==='rejected').reason.stderr,/interview_time_conflict/);
 assert.equal(await sql("select count(*) from public.cl360_saas_interviews where workspace_id='"+w+"' and application_id in ('"+apps.join("','")+"')"),'1');
 assert.equal(await sql("select count(*) from public.cl360_saas_interview_events e join public.cl360_saas_interviews i on (e.workspace_id,e.interview_id)=(i.workspace_id,i.id) where i.workspace_id='"+w+"' and i.application_id in ('"+apps.join("','")+"')"),'1');
 console.log('PASS: distinct people same recruiter concurrent overlap rejected; one interview/event');
})().catch(e=>{console.error(e.message);process.exitCode=1});
