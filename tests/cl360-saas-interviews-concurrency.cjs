// Requires the disposable CI PostgreSQL database initialized by interviews.sql.
const assert=require('node:assert/strict'),{execFile}=require('node:child_process'),{promisify}=require('node:util'),{randomUUID}=require('node:crypto');
const run=promisify(execFile),w='00000000-0000-0000-0000-00000000000a',actor='10000000-0000-0000-0000-000000000002';
async function sql(query){const {stdout}=await run('psql',['-X','-w','-Atq','-h','127.0.0.1','-U','postgres','-d','cl360_test','-v','ON_ERROR_STOP=1','-c',query],{env:{PATH:process.env.PATH,PGPASSWORD:'disposable_test_only',PGCONNECT_TIMEOUT:'3'},timeout:10000});return stdout.trim().split('\n').at(-1);}
const auth=q=>"set role authenticated; select set_config('request.jwt.claim.sub','"+actor+"',false); "+q;
(async()=>{
 const vacancy=await sql("select id from public.cl360_saas_vacancies where workspace_id='"+w+"' and code='G01'");
 assert.match(vacancy,/^[0-9a-f-]{36}$/);
 const app=JSON.parse(await sql(auth("select public.cl360_saas_create_linked_application('"+w+"','"+randomUUID()+"','Concurrency QA',null,'"+vacancy+"')"))).id;
 const at="(date_trunc('day',now())+interval '7 days 10 hours')";
 const command=(req,offset)=>auth("select public.cl360_saas_interview_command('"+w+"','"+app+"','"+req+"','schedule',null,null,"+at+"+interval '"+offset+" minutes',"+at+"+interval '"+(offset+60)+" minutes','video',null)");
 const req=randomUUID(),same=await Promise.all([sql(command(req,0)),sql(command(req,0))]);const values=same.map(JSON.parse);
 assert.equal(values[0].id,values[1].id);assert.equal(values.filter(x=>x.recorded).length,1);
 const overlap=await Promise.allSettled([sql(command(randomUUID(),120)),sql(command(randomUUID(),150))]);
 assert.equal(overlap.filter(x=>x.status==='fulfilled').length,1);assert.match(overlap.find(x=>x.status==='rejected').reason.stderr,/interview_time_conflict/);
 assert.equal(await sql("select count(*) from public.cl360_saas_interviews where workspace_id='"+w+"' and application_id='"+app+"'"),'2');
 assert.equal(await sql("select count(*) from public.cl360_saas_interview_events e join public.cl360_saas_interviews i on (e.workspace_id,e.interview_id)=(i.workspace_id,i.id) where i.workspace_id='"+w+"' and i.application_id='"+app+"'"),'2');
 console.log('PASS: concurrent identical retry produces one interview/event; overlapping requests serialize and one is rejected');
})().catch(e=>{console.error(e.message);process.exitCode=1});
