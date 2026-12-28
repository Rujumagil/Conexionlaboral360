const test=require("node:test"),assert=require("node:assert/strict");
const entry=require("../assets/cl360-recruiter-entry.js");
const member={role:"manager",status:"active"};
const A={id:entry.GC,role:"recruiter"},B={id:"11111111-1111-4111-8111-111111111111",role:"recruiter"};
const location={pathname:"/crm/",search:"",hash:""};
const source=entry.SLUGS.map(slug=>({slug,status:"active"}));const assigned=source.map((x,i)=>({id:"22222222-2222-4222-8222-"+String(i).padStart(12,"0"),code:entry.codeFor(x.slug),title:"Vacante QA",location:"Zona pública QA"}));
const decide=extra=>entry.decision({location,member,authorized:[A],source,assigned,...extra});
test("SaaS-only user enters common home; legacy-only remains in authorized CRM",()=>{
 assert.equal(decide({member:null,authorized:[B]}).redirect,"/saas/recruiter/#inicio");
 assert.equal(decide({authorized:[]}).redirect,null);
 assert.equal(decide({member:{role:"viewer",status:"active"},authorized:[]}).redirect,null);
});
test("verified dual G&C always opens common design by default, regardless of catalogue completeness",()=>{
 for(const data of [{source:null},{source:[]},{assigned:[]},{source:[...source,{slug:"new-unmapped",status:"active"}]},{assigned:[...assigned.slice(1)]},{assigned:[...assigned,assigned[0]]}]){
  const d=decide(data);assert.equal(d.redirect,entry.canonicalUrl(entry.GC));assert.equal(d.link,entry.canonicalUrl(entry.GC));assert.equal(d.ready,false);
 }
 assert.equal(decide({}).reconciled,true);assert.equal(decide({}).ready,false);assert.equal(decide({}).redirect,entry.canonicalUrl(entry.GC));
 assert.equal(decide({canonicalIntakeReady:true}).ready,true);assert.equal(decide({canonicalIntakeReady:true}).redirect,entry.canonicalUrl(entry.GC));
});
test("standard shortcuts use common design; explicit historical query and bookmarks stay accessible",()=>{
 for(const l of [{...location,search:"?legacy=1"},{...location,search:"?vista=resumen&tab=agenda"},{...location,hash:"#old"}])assert.equal(decide({location:l,canonicalIntakeReady:true}).redirect,null);
 for(const [path,area] of [["/crm/conversaciones/","conversaciones"],["/crm/seguimientos/","seguimientos"],["/crm/pipeline/","candidatos"],["/crm/fly/","prioridades"]])assert.equal(decide({location:{...location,pathname:path}}).redirect,entry.canonicalUrl(entry.GC,area));
 assert.equal(decide({location:{...location,search:"?elegir=1"}}).redirect,entry.canonicalUrl(entry.GC));
});
test("no foreign company history, no workspace selector spoof or role bypass",()=>{
 assert.equal(decide({authorized:[B]}).redirect,entry.canonicalUrl());assert.equal(decide({authorized:[B]}).link,entry.canonicalUrl());
 assert.equal(entry.historyAllowed({workspace:B.id,role:"recruiter",member}),false);
 assert.equal(entry.historyAllowed({workspace:entry.GC,role:"supervisor",member}),false);
 assert.equal(entry.historyAllowed({workspace:entry.GC,role:"recruiter",member:{role:"manager",status:"inactive"}}),false);
 assert.equal(entry.historyAllowed({workspace:entry.GC,role:"recruiter",member}),true);
 assert.equal(entry.selectWorkspace([B],null,A.id),B.id);
 assert.equal(entry.selectWorkspace([B,A],null,A.id),A.id);
 assert.equal(entry.selectWorkspace([B,A],B.id,A.id),B.id);
});
