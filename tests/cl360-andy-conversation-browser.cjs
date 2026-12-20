const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),{chromium}=require("playwright-core");
const app=fs.readFileSync(path.join(__dirname,"../crm/app.js"),"utf8"),css=fs.readFileSync(path.join(__dirname,"../crm/app.css"),"utf8");
const cut=(a,b)=>{const i=app.indexOf(a),j=app.indexOf(b,i);assert.ok(i>=0&&j>i);return app.slice(i,j);};
const fixture=`
const WS="qa",staffRole="viewer",user={id:"staff-a"},canLoad=true,operationsLoaded=true,messengerUnavailable=false,conversationsLoadError=false;
const $=id=>document.getElementById(id),candidates=[],followups=[],messengerContacts=[],threads=[],jobs=[];
const buildOperationsGroups=()=>[];
const navigate=target=>window.lastTarget=target;
const row={workspace_id:WS,week_start:"2026-12-14",source_sheet:"synthetic",imported_at:"2026-12-15T12:00:00Z",recruiter:"Reclutador QA",recruiter_user_id:user.id,work_date:"2026-12-16",appointment_status:"pending",viable:"SI"};
const records=[
  {...row,source_row:2,full_name:"Ana Ejemplo",phone:"5550100000",appointment_at:"2026-12-16T09:00:00-06:00",hired:"SI",hired_on:"2026-12-16"},
  {...row,source_row:3,full_name:"Persona Mañana",appointment_at:"2026-12-17T09:00:00-06:00"},
  {...row,source_row:4,full_name:"Otra reclutadora",recruiter_user_id:"staff-b",appointment_at:"2026-12-17T10:00:00-06:00"},
  {...row,source_row:5,full_name:"Cita Cancelada",appointment_at:"2026-12-17T10:00:00-06:00",appointment_status:"cancelled"},
  {...row,source_row:6,full_name:"Fuera de empresa",workspace_id:"other",appointment_at:"2026-12-17T09:00:00-06:00"},
  {...row,source_row:7,full_name:"Doble Registro"},
  {...row,source_row:8,full_name:"Doble Registro",recruiter_user_id:"staff-b"},
  {...row,source_row:9,full_name:"Doble Registro"},
  {...row,source_row:10,full_name:"No asignado",recruiter_user_id:null,appointment_at:"2026-12-17T12:00:00-06:00"},
  {...row,source_row:11,full_name:"Solo De Otra Cuenta",recruiter_user_id:"staff-b",hired:"SI",hired_on:"2026-12-16"}
];
const task={workspace_id:WS,assigned_user_id:user.id,status:"pending",due_at:"2026-12-16T09:00:00-06:00",title:"Revisar documentos"};
const tasks=[{...task,id:"task-a"},{...task,id:"task-b",due_at:"2026-12-16T12:00:00-06:00",title:"Seguimiento"},
 {...task,id:"task-interview",title:"Entrevista"},
 {...task,id:"task-future",due_at:"2026-12-17T12:00:00-06:00"},
 {...task,id:"task-done",status:"done"},
 {...task,id:"task-other",assigned_user_id:"staff-b"},
 {...task,id:"task-unassigned",assigned_user_id:null},
 {...task,id:"task-other-company",workspace_id:"other"}];
window.fixture={records,tasks,reads:[],fail:false,ignoreScope:false};
const db={from(table){
  let fields="",predicates=[],request;
  const run=(from,to)=>Promise.resolve(window.fixture.fail?{error:"offline"}:{data:(table==="cl360_weekly_work_records"?records:table==="cl360_followups"?tasks:[]).filter(r=>predicates.every(p=>p(r))).slice(from,to+1).map(r=>Object.fromEntries(fields.split(",").map(k=>[k,r[k]])))});
  const q={select(v){fields=v;request={table,fields,eq:{}};window.fixture.reads.push(request);return q},eq(k,v){request.eq[k]=v;if(!(window.fixture.ignoreScope&&["recruiter_user_id","assigned_user_id"].includes(k)))predicates.push(r=>r[k]===v);return q},neq(k,v){predicates.push(r=>r[k]!==v);return q},not(k){predicates.push(r=>r[k]!=null);return q},gte(k,v){predicates.push(r=>r[k]!=null&&r[k]>=v);return q},lt(k,v){predicates.push(r=>r[k]!=null&&r[k]<v);return q},order(){return q},range:run,limit(n){return run(0,n-1)},then(resolve,reject){return run(0,999).then(resolve,reject)}};
  return q;
}};
`;
const source=fixture+cut("function andySmallTalk(","function andyIntakeStep(")+cut("function andyUnderstand(","// Only fixed, non-personal prompts")+cut("function andyProactiveSnapshot(","function andyMarketingIntent(")+cut("async function andyMarketingAnswer(","function andyStrategyIntent(")+cut("function andyMarketingIntent(","function andyCampaignSummary(")+cut("function andyStrategyIntent(","function andyGoalNumber(")+cut("function andyMemoryIntent(","function andyProactiveSnapshot(")+cut("function andyTeamPeriod(","function mountAndyExecutive(")+cut("function weeklyWorkPeriod(","let weeklyWorkVersion=")+cut("function appointmentLocalDay(","function weeklyPhoneKey(")+`
 const andyRegistrationAnswer=()=>null,andyGeneralTopic=()=>null;
 const dossiersAllowed=()=>false;
 const followupKind=title=>title==="Entrevista"?"interview":"other";
 const ANDY_PREFS={};
`;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||"/usr/bin/google-chrome",args:["--no-sandbox","--disable-dev-shm-usage"]});
 try{for(const [width,mode] of [[390,"pilot"],[390,"staff"],[1440,"staff"]]){
  const page=await browser.newPage({viewport:{width,height:844}}),errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.clock.setFixedTime(new Date("2026-12-16T21:00:00Z"));await page.route(/^https?:\/\//,r=>r.abort());
  await page.route("https://cl360.test/crm/",r=>r.fulfill({contentType:"text/html",body:"<!doctype html>"}));
  let assetRequests=0;
  await page.route("https://cl360.test/assets/agents/andy-v3.png",r=>{
   assetRequests++;
   return r.fulfill({contentType:"image/png",path:path.join(__dirname,"../assets/agents/andy-v3.png")});
  });
  await page.goto("https://cl360.test/crm/");
  await page.setContent('<!doctype html><html lang="es"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="dashboard"></div><nav style="position:fixed;bottom:0;z-index:70">Menú del CRM</nav></html>');
  await page.addStyleTag({content:css});await page.addScriptTag({content:source+(mode==="pilot"?'mountPrivateAndy({root:$("dashboard"),actorId:user.id,valid:()=>true,openWeekly:(r,t,personal,day)=>{window.lastTarget=t||"resumen";window.lastPersonal=personal;window.lastDay=day;},openDirectory:()=>window.lastTarget="candidatos"});':'mountPrivateAndy();')});
  const launcher=page.getByRole("button",{name:/Hablar con Andy/});
  const avatar=await launcher.evaluate(el=>getComputedStyle(el,"::before").backgroundImage);
  assert.equal(avatar,'url("https://cl360.test/assets/agents/andy-v3.png")');
  await launcher.click();
  assert.equal(await page.locator(".andy-identity").evaluate(el=>getComputedStyle(el,"::before").backgroundImage),avatar);
  const dimensions=await page.evaluate(async()=>{
   const img=new Image();img.src="/assets/agents/andy-v3.png";await img.decode();return [img.naturalWidth,img.naturalHeight];
  });
  assert.deepEqual(dimensions,[358,355]);assert.ok(assetRequests>0);
  const dialog=page.getByRole("dialog",{name:"Chat privado con Andy"}),input=dialog.getByRole("textbox",{name:"Pregunta privada"}),options=dialog.locator("summary").filter({hasText:"Opciones"});
  const last=dialog.locator(".andy-private-bubble:not(.mine)").last();
  assert.equal(await dialog.getByText("Leer respuestas en voz alta").isVisible(),false);
  await options.click();assert.equal(await dialog.getByText("Leer respuestas en voz alta").isVisible(),true);
  if(mode==="staff")assert.equal(await dialog.getByLabel("Seleccionar candidato o conversación").isVisible(),true);
  await options.click();
  assert.equal(await input.isVisible(),true);
  const metrics=await page.evaluate(()=>{const a=document.querySelector(".andy-private-pane").getBoundingClientRect(),log=document.querySelector(".andy-private-log").getBoundingClientRect();return {top:a.top,width:a.width,log:log.height,scroll:document.documentElement.scrollWidth,viewport:innerWidth};});
  assert.ok(metrics.scroll<=width&&metrics.log>150);if(width===390){assert.equal(metrics.top,0);assert.equal(metrics.width,width);}
  const ask=async(q,pattern)=>{await input.fill(q);await dialog.getByRole("button",{name:"Enviar"}).click();await page.waitForFunction(p=>new RegExp(p).test([...document.querySelectorAll(".andy-private-bubble:not(.mine)")].at(-1)?.textContent||""),pattern);return last.innerText();};
  if(mode==="pilot"){
   await ask("¿Qué citas tengo hoy?","1 cita por atender");
   const tomorrow=await ask("¿Y mañana?","Mañana: 1 cita por atender");assert.doesNotMatch(tomorrow,/Otra reclutadora|No asignado|Fuera de empresa/);
   const first=await ask("¿Qué hago primero?","Persona Mañana");assert.doesNotMatch(first,/Otra reclutadora|Fuera de empresa/);
   await last.getByRole("button",{name:"Ver mi agenda"}).click();assert.deepEqual(await page.evaluate(()=>[window.lastTarget,window.lastPersonal,window.lastDay]),["agenda",true,"2026-12-17"]);
   await page.getByRole("button",{name:/Hablar con Andy/}).click();
   await ask("Háblame de Ana Ejemplo","Encontré el expediente de Ana Ejemplo");
   assert.equal(await page.evaluate(()=>window.fixture.reads.some(r=>r.fields.includes("phone"))),false);
   await ask("¿Y su teléfono?","5550100000");
   await ask("¿Y ella asistió?","sin resultado");
   await ask("Reprograma su cita","No hice cambios");
   await ask("Háblame de Doble Registro","2 registros que coinciden");
   const beforeAmbiguous=await page.evaluate(()=>window.fixture.reads.length);
   const unresolved=await ask("¿Y su teléfono?","¿Quieres revisar tus citas");
   assert.doesNotMatch(unresolved,/5550100000/);
   assert.equal(await page.evaluate(()=>window.fixture.reads.length),beforeAmbiguous);
   const reads=await page.evaluate(()=>window.fixture.reads.length);
   await ask("¿Cuántas contrataciones del equipo esta semana?","Para ver el total del equipo, abre Rendimiento compartido");
   assert.equal(await page.evaluate(()=>window.fixture.reads.length),reads);
   await ask("¿Cuántas contrataciones registré esta semana?","1 contratación registrada");
   await ask("¿Y la semana pasada?","0 contrataciones registradas");
   await ask("Háblame de Solo De Otra Cuenta","No encontré ese expediente asignado");
   assert.equal(await page.evaluate(()=>window.fixture.reads.every(r=>(r.table==="cl360_followups"?r.eq.assigned_user_id:r.eq.recruiter_user_id)==="staff-a"&&r.eq.workspace_id==="qa")),true);
   await ask("¿Qué seguimientos tengo vencidos?","2 seguimientos vencidos");
   assert.match(await last.innerText(),/Empieza por el de.*9:00/);
   await ask("¿Cuál atiendo primero?","2 seguimientos vencidos");
   await ask("¿Qué seguimientos tengo mañana?","1 seguimiento pendiente");
   await ask("¿Qué seguimientos tengo vencidos mañana?","No encontré seguimientos vencidos");
   const beforeTeam=await page.evaluate(()=>window.fixture.reads.length);
   await ask("¿Qué seguimientos vencidos tiene todo el equipo?","Para ver el total del equipo, abre Rendimiento compartido");
   assert.equal(await page.evaluate(()=>window.fixture.reads.length),beforeTeam);
   await ask("Manda recordatorio a los seguimientos vencidos","No hice cambios");
   assert.equal(await page.evaluate(()=>window.fixture.reads.filter(r=>r.table==="cl360_followups").every(r=>r.eq.assigned_user_id==="staff-a"&&r.eq.workspace_id==="qa"&&r.eq.status==="pending")),true);
   await page.evaluate(()=>window.fixture.ignoreScope=true);
   await ask("¿Qué seguimientos tengo vencidos?","No pude verificar los datos");
   await ask("Citas de mañana","No pude verificar los datos");
   await page.evaluate(()=>window.fixture.ignoreScope=false);
   await ask("Cambiemos de tema","Qué quieres revisar primero");
   await ask("¿Y mañana?","Qué quieres revisar mañana: citas");
   await ask("¿Cuántas citas tengo hoy?","Hoy: 1 cita registrada");
   await page.evaluate(()=>window.fixture.fail=true);
   await ask("Citas de hoy","No pude verificar los datos");
  }else{
   await dialog.getByRole("button",{name:"Citas de hoy"}).click();
   await last.getByText(/Resumen semanal: 1 citas con fecha/).waitFor();
   await ask("¿Y mañana?","Persona Mañana");
   assert.doesNotMatch(await last.innerText(),/Cita Cancelada|Otra reclutadora|Fuera de empresa/);
  }
  await options.click();await dialog.getByRole("button",{name:"Empezar otra conversación"}).click();
  assert.equal(await dialog.locator(".andy-private-bubble").count(),1);
  await input.press("Escape");assert.equal(await dialog.isVisible(),false);
  assert.equal(await page.getByRole("button",{name:/Hablar con Andy/}).getAttribute("aria-expanded"),"false");
  assert.deepEqual(errors,[]);
  console.log("PASS Andy: "+mode+" "+width+"px · continuidad, lectura autorizada y diseño compacto");
  await page.close();
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
