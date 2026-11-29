const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const path=require("node:path");

const source=fs.readFileSync(path.join(__dirname,"../crm/analytics.js"),"utf8");
const context={window:{}};
vm.runInNewContext(source,context,{timeout:2000});
const snapshot=context.window.CL360Analytics.snapshot;
const now=Date.parse("2026-11-29T16:00:00Z");
const people=[
 {id:"c1",stage:"new",created_at:"2026-11-28T10:00:00Z",screening_data:{source_channel:"facebook_messenger"},job_slug:"a"},
 {id:"c1",stage:"new",created_at:"2026-11-28T10:00:00Z",screening_data:{source_channel:"facebook_messenger"},job_slug:"a"},
 {id:"c2",stage:"hired",created_at:"2026-10-02T10:00:00Z",job_slug:"a"},
 {id:"c3",stage:"hired",created_at:"2026-11-29T10:00:00Z",source:"manual",job_slug:"b",campaign_attribution:{utm_source:"fb"}},
 {id:"c4",stage:"contacted",created_at:"2026-11-20T10:00:00Z",last_contact_at:"2026-11-29T11:00:00Z",job_slug:"a"},
 {id:"c5",stage:"new",created_at:null,job_slug:"b"}
];
const conversations=[
 {id:"m1",candidate_id:"c1",last_message_at:"2026-11-28T11:00:00Z"},
 {id:"m2",last_message_at:"2026-10-20T11:00:00Z"},
 {id:"m3",candidate_id:"c1",last_message_at:"2026-11-29T11:00:00Z"}
];
const jobs=[{slug:"a",title:"Vacante A",status:"active"},{slug:"b",title:"Vacante B",status:"paused"}];
const followups=[{status:"pending",due_at:"2026-11-28T11:00:00Z"},{status:"done",due_at:"2026-11-27T11:00:00Z"}];

test("solo incluye postulaciones del periodo y elimina expedientes duplicados",()=>{
 const result=snapshot(people,conversations,jobs,followups,"7",now);
 assert.equal(result.cohort.length,2);
 assert.equal(result.registered.length,5);
 assert.equal(result.stageCounts.new,1);
 assert.equal(result.stageCounts.hired,1);
 assert.equal(result.hired,1);
 assert.equal(result.trend.reduce((sum,b)=>sum+b.count,0),2);
});
test("último mensaje Messenger NO es fecha de alta ni se suma a postulaciones",()=>{
 const result=snapshot(people,conversations,jobs,followups,"7",now);
 assert.equal(result.activeChats.length,2);
 assert.equal(result.cohort.length,2);
 assert.equal(result.linked,2);
 assert.equal(result.contacts.length,1);
});
test("vacantes, origen, atribución y vencidos vienen de registros",()=>{
 const result=snapshot(people,conversations,jobs,followups,"7",now);
 assert.equal(result.vacancies.find(v=>v.slug==="a").count,1);
 assert.equal(result.vacancies.find(v=>v.slug==="b").count,1);
 assert.equal(result.jobsActive,1);
 assert.equal(result.withAttribution,1);
 assert.equal(result.sources.find(([label])=>label==="Messenger · expediente confirmado")[1],1);
 assert.equal(result.overdue.length,1);
});
test("el histórico informa registros sin fecha en lugar de inventar el mes",()=>{
 const result=snapshot(people,conversations,jobs,followups,"all",now);
 assert.equal(result.cohort.length,5);
 assert.equal(result.withoutDate,1);
 assert.equal(result.trend.reduce((sum,b)=>sum+b.count,0),4);
});
test("sin resultados no inventa contrataciones ni conversaciones",()=>{
 const result=snapshot([],[],[],[],"30",now);
 assert.equal(result.cohort.length,0);
 assert.equal(result.hired,0);
 assert.equal(result.activeChats.length,0);
 assert.equal(result.trend.reduce((sum,b)=>sum+b.count,0),0);
});
