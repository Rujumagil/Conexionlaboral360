const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const app=fs.readFileSync(path.join(__dirname,"../crm/app.js"),"utf8");
const helpers=app.slice(app.indexOf("function pilotDirectoryStatus("),app.indexOf("async function mountTeamPilot("));
const appointment=app.slice(app.indexOf("function appointmentStatus("),app.indexOf("\n",app.indexOf("function appointmentStatus(")));
const {pilotDirectoryStatus:status,pilotDirectoryAppointment:cita}=vm.runInNewContext(appointment+"\n"+helpers+"\n({pilotDirectoryStatus,pilotDirectoryAppointment})");
const now=Date.parse("2026-12-16T18:00:00Z"),past="2026-12-15T18:00:00Z",future="2026-12-18T18:00:00Z";
test("explicit facts only; no inference from notes",()=>{for(const [r,key] of [[{hired:"Sí",viable:"SI"},"hired"],[{hired:"SI",departure:"SI"},"departure"],[{viable:"sí"},"viable"],[{viable:"No"},"notviable"],[{information:"contratado"},"unreviewed"]])assert.equal(status(r).key,key);});
test("past unconfirmed appointment stays pending, not no-show",()=>{assert.equal(cita({appointment_at:past},now).key,"overdue");assert.equal(cita({appointment_at:future},now).key,"scheduled");assert.equal(cita({},now).key,"none");});
test("confirmed attendance states are independent of time and notes",()=>{for(const key of ["attended","no_show","cancelled"])assert.equal(cita({appointment_at:past,appointment_status:key},now).key,key);});
test("directory filters and exact record opening, with honest total and explicit read failure",()=>{const pilot=app.slice(app.indexOf("async function mountTeamPilot("),app.indexOf("async function checkAuth("));for(const value of ["!situationFilter.value||pilotDirectoryStatus(r).key===situationFilter.value","!appointmentFilter.value||pilotDirectoryAppointment(r,now).key===appointmentFilter.value","showWeekly(r,null,r.recruiter_user_id===actor.id)","no equivale a personas únicas",'loadState="error"',"appointment_status,viable,hired,departure","ats-table"])assert.ok(pilot.includes(value),value);});
test("responsive directory and safe text rendering",()=>{assert.ok(app.includes("@media(max-width:700px){#cl360-team-pilot .ats-filters"));assert.ok(app.includes('el("p",r.information||"Sin observaciones registradas"'));assert.ok(app.includes('el("p",r.phone||"Sin teléfono registrado"'));assert.ok(app.includes('el("button",r.full_name||"Sin nombre","ats-name-open")'));});

const dateHelpers=app.slice(app.indexOf("function appointmentLocalDay("),app.indexOf("function appointmentMonth("));
const queues=vm.runInNewContext(dateHelpers+"\n"+appointment+"\n"+helpers+"\n(pilotWorkQueues)");
test("work center separates past pending, future today, upcoming and confirmed no-show in Mexico City",()=>{
 const base={week_start:"2026-12-14",source_sheet:"test",recruiter_user_id:"astrid",viable:"SI"};
 const rec=(source_row,appointment_at,appointment_status="pending",extra={})=>({...base,source_row,appointment_at,appointment_status,...extra});
 const date=Date.parse("2026-12-16T18:00:00Z");
 const input=[rec(1,"2026-12-16T17:59:00Z"),rec(2,"2026-12-17T03:00:00Z"),rec(3,"2026-12-17T06:00:00Z"),rec(4,"2026-12-15T12:00:00Z","no_show"),rec(5,"2026-12-09T12:00:00Z","no_show"),rec(6,"2026-12-16T10:00:00Z","attended"),rec(7,"2026-12-16T10:00:00Z","cancelled"),rec(8,null,"pending",{viable:"",recruiter_user_id:"other"}),rec(9,"2026-12-24T12:00:00Z")];
 const team=queues(input,"astrid","team",date),mine=queues(input,"astrid","mine",date);
 assert.equal(team.today,"2026-12-16");assert.equal(team.total,9);assert.equal(mine.total,8);
 for(const [k,want] of [["overdue",1],["today",2],["upcoming",3],["noShow",4],["unreviewed",8]]){assert.equal(team.queues[k].length,1,k);assert.equal(team.queues[k][0].source_row,want,k);}
 assert.equal(mine.queues.unreviewed.length,0);
});
