const assert=require('node:assert/strict'),{execFile}=require('node:child_process'),{promisify}=require('node:util'),{randomUUID}=require('node:crypto');
const run=promisify(execFile),w='00000000-0000-0000-0000-00000000000a',actor='10000000-0000-0000-0000-000000000002';
async function sql(query){const{stdout}=await run('psql',['-X','-w','-Atq','-h','127.0.0.1','-U','postgres','-d','cl360_test','-v','ON_ERROR_STOP=1','-c',query],{env:{PATH:process.env.PATH,PGPASSWORD:'disposable_test_only',PGCONNECT_TIMEOUT:'3'},timeout:10000});return stdout.trim().split('\n').at(-1);}
const auth=q=>"set role authenticated; select set_config('request.jwt.claim.sub','"+actor+"',false); "+q;
(async()=>{
 const vacancy=await sql("select id from public.cl360_saas_vacancies where workspace_id='"+w+"' and code='G01'");
 const app=JSON.parse(await sql(auth("select public.cl360_saas_create_linked_application('"+w+"','"+randomUUID()+"','Concurrent followup QA',null,'"+vacancy+"')"))).id;
 const command=(req,day)=>auth("select public.cl360_saas_followup_command('"+w+"','"+app+"','"+req+"','create',null,null,date_trunc('day',now())+interval '"+day+" days','call',null)");
 const req=randomUUID();const same=(await Promise.all([sql(command(req,22)),sql(command(req,22))])).map(JSON.parse);
 assert.equal(same[0].id,same[1].id);assert.equal(same.filter(r=>r.recorded).length,1);
 const conflict=await Promise.allSettled([sql(command(randomUUID(),23)),sql(command(randomUUID(),23))]);
 assert.equal(conflict.filter(x=>x.status==='fulfilled').length,1);assert.match(conflict.find(x=>x.status==='rejected').reason.stderr,/followup_duplicate/);
 assert.equal(await sql("select count(*) from public.cl360_saas_followups where workspace_id='"+w+"' and application_id='"+app+"'"),'2');
 assert.equal(await sql("select count(*) from public.cl360_saas_followup_events e join public.cl360_saas_followups f on (e.workspace_id,e.followup_id)=(f.workspace_id,f.id) where f.workspace_id='"+w+"' and f.application_id='"+app+"'"),'2');
 console.log('PASS: concurrent followup retry returns identical receipt; duplicate pending task blocked; two audit events');
})().catch(e=>{console.error(e.message);process.exitCode=1});
