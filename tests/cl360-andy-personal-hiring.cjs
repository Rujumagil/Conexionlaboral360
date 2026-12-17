const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../crm/app.js'),'utf8');
const part=(first,last)=>{const a=source.indexOf(first),b=source.indexOf(last,a+first.length);assert.ok(a>=0&&b>a);return source.slice(a,b);};
const run=new Function(
  part('function andyUnderstand(','\nfunction ')+'\n'+
  part('function andySmallTalk(','function andySpeechText(')+'\n'+
  part('function andyTeamPeriod(','function mountPrivateAndy(')+
  "\nreturn andyTeamWeeklyAnswer;",
);
function fixture(){
 const calls=[];
 const user={id:'fixture-recruiter'},WS='fixture-workspace';
 const db={from(table){calls.push(['table',table]);const q={};for(const k of ['select','eq','not','gte','lt','order'])q[k]=(...a)=>{calls.push([k,...a]);return q;};q.range=async()=>({data:[row]});return q;}};
 let row={recruiter_user_id:user.id,hired:'si',hired_on:'2026-12-17'};
 const appointmentLocalDay=()=> '2026-12-17',weeklyWorkPeriod=()=>({start:'2026-12-14'});
 const appointmentShiftDay=(s,n)=>{const d=new Date(s+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
 const andyDossierTerms=()=>null,andyPersonSearch=()=>null;
 const appointmentStatus=r=>r.appointment_status||"pending";
 const appointmentDayCounts=rows=>({active:rows.filter(r=>r.appointment_status!=="cancelled").length,pending:rows.filter(r=>r.appointment_status==="pending").length,attended:0,no_show:0,cancelled:rows.filter(r=>r.appointment_status==="cancelled").length});
 const fn=new Function('user','WS','db','appointmentLocalDay','weeklyWorkPeriod','appointmentShiftDay','andyDossierTerms','andyPersonSearch','appointmentStatus','appointmentDayCounts','return ('+run.toString()+')();')(user,WS,db,appointmentLocalDay,weeklyWorkPeriod,appointmentShiftDay,andyDossierTerms,andyPersonSearch,appointmentStatus,appointmentDayCounts);
 return {call:(q,prior=null)=>fn(q,{actorId:user.id},()=>true,prior,Date.parse('2026-12-17T20:00:00Z')),calls,other:()=>{row={...row,recruiter_user_id:'fixture-other'};},appointment:()=>{row={recruiter_user_id:user.id,appointment_at:'2026-12-17T22:00:00Z',appointment_status:'pending',full_name:'Candidato ficticio'};}};
}
(async()=>{
 const f=fixture();
 const personal=await f.call('hola andi cuantos contratos tenemos el dia de ohy');
 assert.match(personal.text,/tu gestión hoy hay 1 contratación registrada/);
 assert.match(personal.text,/no confirma contratos firmados/);
 assert.equal(personal.context.scope,'mine');
 assert.ok(f.calls.some(c=>c[0]==='eq'&&c[1]==='workspace_id'&&c[2]==='fixture-workspace'));
 assert.ok(f.calls.some(c=>c[0]==='eq'&&c[1]==='recruiter_user_id'&&c[2]==='fixture-recruiter'));
 assert.ok(f.calls.some(c=>c[0]==='gte'&&c[1]==='hired_on'&&c[2]==='2026-12-17'));
 assert.ok(f.calls.some(c=>c[0]==='lt'&&c[1]==='hired_on'&&c[2]==='2026-12-18'));
 f.calls.length=0;
 assert.equal((await f.call('¿Cuántos contratos tenemos hoy del equipo?')).target,'shared-performance');
 assert.match((await f.call('¿Cuántos contratos firmados hoy?')).text,/No puedo confirmar contratos firmados/);
 assert.match((await f.call('registra una contratación hoy')).text,/No hice cambios/);
 assert.equal(f.calls.length,0);
 f.other();
 await assert.rejects(f.call('Cuántos contratos hoy'),/andy_weekly_read/);
 console.log('PASS: personal scope, explicit team, signed contracts, read-only and foreign row rejection');
 const flow=fixture();
 const first=await flow.call('¿Cuántas contrataciones tengo hoy?');
 const yesterday=await flow.call('¿Y ayer?',first.context);
 assert.equal(yesterday.context.mode,'hired');
 assert.equal(yesterday.context.period.from,'2026-12-16');
 const sameDay=await flow.call('¿Y cuántos hay?',yesterday.context);
 assert.equal(sameDay.context.period.from,'2026-12-16');
 const greeting=await flow.call('Gracias',yesterday.context);
 assert.equal(greeting.context,undefined);
 flow.appointment();
 const switched=await flow.call('¿Qué citas tengo?',yesterday.context);
 assert.equal(switched.context.mode,'agenda');
 assert.equal(switched.context.period.from,'2026-12-17');
 assert.match(switched.text,/La próxima es con Candidato ficticio/);
 const count=await flow.call('¿Cuántas citas tengo hoy?',switched.context);
 assert.equal(count.text,'Hoy: 1 cita registrada.');
 flow.calls.length=0;
 const multi=await flow.call('¿Cuántas citas y contrataciones tengo hoy?',switched.context);
 assert.match(multi.text,/¿Quieres empezar por las citas o por las contrataciones\?/);
 assert.equal((await flow.call('¿Y el total del equipo?',switched.context)).context,null);
 assert.equal((await flow.call('Cambiemos de tema',switched.context)).context,null);
 const foreign=await flow.call('¿Y ayer?',{...yesterday.context,actor:'another-session'});
 assert.match(foreign.text,/¿Qué quieres revisar ayer/);
 assert.equal(flow.calls.length,0);
 console.log('PASS: natural follow-ups, greeting, topic switch, concise answer, clarification and session isolation');
})().catch(e=>{console.error(e);process.exitCode=1;});