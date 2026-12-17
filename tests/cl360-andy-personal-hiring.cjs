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
 const fn=new Function('user','WS','db','appointmentLocalDay','weeklyWorkPeriod','appointmentShiftDay','andyDossierTerms','andyPersonSearch','return ('+run.toString()+')();')(user,WS,db,appointmentLocalDay,weeklyWorkPeriod,appointmentShiftDay,andyDossierTerms,andyPersonSearch);
 return {call:q=>fn(q,{actorId:user.id},()=>true,null,Date.parse('2026-12-17T20:00:00Z')),calls,other:()=>{row={...row,recruiter_user_id:'fixture-other'};}};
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
})().catch(e=>{console.error(e);process.exitCode=1;});