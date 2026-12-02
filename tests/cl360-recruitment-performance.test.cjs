const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const app=fs.readFileSync(path.join(__dirname,"../crm/app.js"),"utf8");
const fn=new Function(app.slice(app.indexOf("function appointmentLocalDay("),app.indexOf("function renderWeeklyWork("))+"\nreturn recruitmentPerformance;")();
const now=Date.parse("2026-12-02T18:00:00Z"),week="2026-11-30";
const rows=[
 {week_start:"2026-11-23",source_row:2,recruiter_user_id:"astrid",appointment_at:"2026-12-01T14:00:00Z",appointment_status:"attended",hired:"SI",hired_on:"2026-12-01"},
 {week_start:week,source_row:3,recruiter_user_id:"recruiter",appointment_at:"2026-12-02T14:00:00Z",appointment_status:"no_show"},
 {week_start:week,source_row:4,recruiter_user_id:"astrid",appointment_at:"2026-12-02T15:00:00Z",appointment_status:"pending"},
 {week_start:week,source_row:5,recruiter_user_id:"recruiter",appointment_at:"2026-12-03T15:00:00Z",appointment_status:"pending",hired:"Sí"},
 {week_start:week,source_row:6,recruiter_user_id:"recruiter",appointment_at:"2026-12-06T15:00:00Z",appointment_status:"cancelled"},
 {week_start:week,source_row:7,recruiter_user_id:"astrid",appointment_at:null,hired:"NO"},
 {week_start:"2026-11-23",source_row:8,recruiter_user_id:"astrid",appointment_at:"2026-11-24T15:00:00Z",appointment_status:"attended"}
];
test("attendance uses appointment week, includes Sunday, and excludes unknown/cancelled results",()=>{const {current,previous}=fn(rows,week,now);assert.equal(current.scheduled,5);assert.equal(current.attended,1);assert.equal(current.noShow,1);assert.equal(current.pending,2);assert.equal(current.overdue,1);assert.equal(current.cancelled,1);assert.equal(current.attendance,50);assert.equal(previous.attendance,100);});
test("hiring cohort and dated hires are separate denominators",()=>{const {current}=fn(rows,week,now);assert.equal(current.records,5);assert.equal(current.hired,1);assert.equal(current.conversion,20);assert.equal(current.hiresDated,1);});
test("scope and daily priorities never mix recruiters or fabricate absences",()=>{const r=fn(rows,week,now,"astrid");assert.equal(r.current.scheduled,2);assert.equal(r.current.attendance,100);assert.equal(r.current.noShow,0);assert.equal(r.today,1);assert.equal(r.tomorrow,0);assert.equal(r.followups.length,1);assert.equal(r.followups[0].source_row,4);});
test("undefined denominators do not render as zero effectiveness",()=>{const {current}=fn([],week,now);assert.equal(current.attendance,null);assert.equal(current.conversion,null);assert.equal(current.scheduled,0);});
test("date queries are bounded, workspace scoped and deduplicated by source record",()=>{assert.ok(app.includes('["cohort","appointments","hires","daily"]'));assert.ok(app.includes('combined.set(JSON.stringify([r.week_start,r.source_sheet,r.source_row]),r)'));assert.ok(app.includes('if(!pilot&&!teamAdmin()){if(astridTeam)q=q.in("recruiter_user_id",teamRoster);else q=q.eq("recruiter_user_id",actor);}'));});
