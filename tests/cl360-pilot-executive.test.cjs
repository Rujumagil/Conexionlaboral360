const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const app=fs.readFileSync(path.join(__dirname,'../crm/app.js'),'utf8');
const cut=(a,b)=>app.slice(app.indexOf(a),app.indexOf(b,app.indexOf(a)));
const {pilotExecutiveMetrics:metrics,pilotExecutiveRange:range}=new Function(cut('function appointmentLocalDay(','function weeklyPhoneKey(')+cut('function recruiterMonthSummary(','async function readRecruiterMonth(')+cut('function pilotExecutiveRange(','function mountRecruiterMonth(')+cut('function pilotDirectoryStatus(','function pilotDirectoryAppointment(')+';return {pilotExecutiveRange,pilotExecutiveMetrics};')();
const base={recruiter_user_id:'a',hired:'',departure:'',viable:'',appointment_status:'pending'};
const records=[
 {...base,appointment_at:'2026-12-01T06:00:00Z',appointment_status:'attended',hired:'SI',hired_on:'2026-12-02'},
 {...base,appointment_at:'2026-12-05T12:00:00Z',appointment_status:'no_show'},
 {...base,appointment_at:'2026-12-31T23:00:00Z',appointment_status:'cancelled'},
 {...base,appointment_at:'2026-11-01T06:00:00Z',appointment_status:'attended'},
 {...base,appointment_at:'2027-01-01T06:00:00Z',hired:'SI',hired_on:'2027-01-01'},
 {...base,recruiter_user_id:'b',appointment_at:'2026-12-17T18:00:00Z',viable:'SI'}
];
test('civil day, ISO week and month boundaries',()=>{assert.deepEqual(range('month','2026-12-15'),{start:'2026-12-01',end:'2027-01-01',previous:'2026-11-01'});assert.deepEqual(range('week','2027-01-01'),{start:'2026-12-28',end:'2027-01-04',previous:'2026-12-21'});assert.equal(range('day','2026-02-30'),null);});
test('same scope, real appointment and hire dates, cancellation and separate previous period',()=>{const a=metrics(records,'a','mine','month','2026-12-16');assert.deepEqual(a.current,{hired:1,scheduled:3,attended:1,noShow:1,pending:0,cancelled:1});assert.equal(a.prior.attended,1);assert.equal(a.trend.reduce((n,t)=>n+t.scheduled,0),a.current.scheduled);assert.equal(a.trend.reduce((n,t)=>n+t.hired,0),a.current.hired);assert.equal(a.total,5);assert.equal(Object.values(a.situations).reduce((a,b)=>a+b),5);assert.equal(metrics(records,'a','team','month','2026-12-16').current.scheduled,4);});
test('unknown hire dates and non-SI do not count, empty previous and current are honest zero',()=>{const a=metrics([{...base,hired:'SI',hired_on:null},{...base,hired:'NO',hired_on:'2026-12-03'}],'a','mine','month','2026-12-16');assert.equal(a.current.hired,0);assert.equal(a.current.scheduled,0);assert.equal(a.prior.scheduled,0);});

test('each evidence list reconciles with its selected indicator; attendance omits pending and cancelled',()=>{
 const a=metrics(records,'a','mine','month','2026-12-16');
 for (const [key,total] of Object.entries(a.current)) assert.equal(a.evidence[key].length,total,key);
 assert.equal(a.evidence.attendanceRate.length,2);
 assert.ok(Object.values(a.evidence).flat().every(x=>x.record.recruiter_user_id==='a'));
 assert.equal(a.evidence.hired[0].date,'2026-12-02');
 assert.equal(a.evidence.scheduled[0].date,'2026-12-01');
 assert.equal(metrics(records,'a','team','month','2026-12-16').evidence.scheduled.length,4);
});
