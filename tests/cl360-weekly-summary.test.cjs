const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const app=fs.readFileSync(path.join(__dirname,"../crm/app.js"),"utf8");
const metrics=new Function(app.slice(app.indexOf("function appointmentLocalDay("),app.indexOf("function renderWeeklyWork("))+"\nreturn weeklyReportMetrics;")();
test("weekly summary separates origin records, unique phones, dated appointments and dated hires",()=>{
 const records=Array.from({length:13},(_,i)=>({phone:"33"+String(i).padStart(8,"0")}));
 records.push({phone:"+52 "+records[0].phone});
 const appointments=[...Array.from({length:5},()=>({appointment_status:"attended"})),...Array.from({length:8},()=>({appointment_status:"no_show"})),...Array.from({length:2},()=>({appointment_status:"cancelled"}))];
 const hires=[{full_name:"D",hired_on:"2026-12-18",week_start:"2026-12-14"},{full_name:"A",hired_on:"2026-12-15",week_start:"2026-12-07"},{full_name:"C",hired_on:"2026-12-17",week_start:"2026-12-14"},{full_name:"B",hired_on:"2026-12-16",week_start:"2026-12-14"}];
 const m=metrics(records,appointments,hires);assert.deepEqual([m.records,m.uniquePhones,m.appointments,m.attended,m.noShow,m.cancelled,m.pending,m.hires.length],[14,13,15,5,8,2,0,4]);assert.equal(m.hires[0].week_start,"2026-12-07");assert.deepEqual(m.hires.map(x=>x.full_name),["A","B","C","D"]);
});
test("missing phones and unresolved appointments are explicit",()=>{const m=metrics([{phone:null}],[{appointment_status:"pending"}],[]);assert.equal(m.uniquePhones,0);assert.equal(m.missingPhones,1);assert.equal(m.pending,1);assert.equal(m.noShow,0);});
test("weekly date and workspace filters and visible hire list are wired",()=>{assert.ok(app.includes('.gte("appointment_at",p.start+"T00:00:00-06:00").lt("appointment_at",hireUntil+"T00:00:00-06:00")'));assert.ok(app.includes("q=weeklyScope(q)"));assert.ok(app.includes("hiresPanel.dataset.weeklyHiresList"));});