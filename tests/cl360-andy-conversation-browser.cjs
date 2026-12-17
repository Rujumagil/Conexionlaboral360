const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),{chromium}=require("playwright-core");
const {randomBytes}=require("node:crypto"),{cases,createPilot,modelId}=require("./cl360-andy-model-pilot.cjs");
const modelRun=process.env.CL360_ANDY_MODEL_QA;
assert.ok(!modelRun||["contract","real"].includes(modelRun),"Invalid CL360 model QA mode");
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
  {...row,source_row:8,full_name:"Doble Registro",recruiter_user_id:"staff-b"}
];window.fixture={records,reads:[],fail:false};
const db={from(table){
  let fields="",predicates=[];
  const run=(from,to)=>Promise.resolve(window.fixture.fail?{error:"offline"}:{data:(table==="cl360_weekly_work_records"?records:[]).filter(r=>predicates.every(p=>p(r))).slice(from,to+1).map(r=>Object.fromEntries(fields.split(",").map(k=>[k,r[k]])))});
  const q={select(v){fields=v;window.fixture.reads.push({table,fields});return q},eq(k,v){predicates.push(r=>r[k]===v);return q},neq(k,v){predicates.push(r=>r[k]!==v);return q},not(k){predicates.push(r=>r[k]!=null);return q},gte(k,v){predicates.push(r=>r[k]!=null&&r[k]>=v);return q},lt(k,v){predicates.push(r=>r[k]!=null&&r[k]<v);return q},order(){return q},range:run,limit(n){return run(0,n-1)},then(resolve,reject){return run(0,999).then(resolve,reject)}};
  return q;
}};
`;
const source=fixture+cut("function andySmallTalk(","function andyIntakeStep(")+cut("function andyUnderstand(","// Only fixed, non-personal prompts")+cut("function andyProactiveSnapshot(","function andyMarketingIntent(")+cut("async function andyMarketingAnswer(","function andyStrategyIntent(")+cut("function andyMarketingIntent(","function andyCampaignSummary(")+cut("function andyStrategyIntent(","function andyGoalNumber(")+cut("function andyMemoryIntent(","function andyProactiveSnapshot(")+cut("function andyTeamPeriod(","function mountAndyExecutive(")+cut("function weeklyWorkPeriod(","let weeklyWorkVersion=")+cut("function appointmentLocalDay(","function weeklyPhoneKey(")+`
 const andyRegistrationAnswer=()=>null,andyGeneralTopic=()=>null;
 const dossiersAllowed=()=>false;
 const followupKind=()=>"interview";
 const ANDY_PREFS={};
`;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||"/usr/bin/google-chrome",args:["--no-sandbox","--disable-dev-shm-usage"]});
 try{
 if(modelRun){
  const page=await browser.newPage({viewport:{width:390,height:844}}),seen=[];
  page.setDefaultTimeout(40000);
  const secret=randomBytes(32).toString("hex");
  const contract=async(_url,opts)=>{
   const words=JSON.parse(opts.body).messages[1].content;
   const fixture=cases.find(c=>words.startsWith(c.text+"\n")&&words.includes("A. "+c.choices.A+"\n"));
   assert.ok(fixture, "Mock must see only an approved case");
   return new Response(JSON.stringify({model:modelId,choices:[{finish_reason:"stop",message:{role:"assistant",content:fixture.expected}}]}));
  };
  const select=createPilot({mode:"synthetic-loopback",fixtureSecret:secret,...(modelRun==="contract"?{request:contract}:{})});
  await page.exposeFunction("qaModelSelect",async(id,topic)=>{
   const r=await select({id,topic,secret});if(!r)return null;
   seen.push({case:r.fixture,status:r.modelStatus,latencyMs:r.latencyMs});
   return {query:r.query};
  });
  await page.clock.setFixedTime(new Date("2026-12-16T21:00:00Z"));
  await page.route(/^https?:\/\//,r=>r.abort());
  await page.setContent('<!doctype html><html lang="es"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="dashboard"></div></html>');
  await page.addStyleTag({content:css});
  const registry=JSON.stringify(cases.map(({id,topic,text})=>({id,topic,text})));
  await page.addScriptTag({content:source+`
    const catalog=${registry},previousAndy=andyTeamWeeklyAnswer;
    andyTeamWeeklyAnswer=async(question,pilot,valid,prior)=>{
     const topic=prior?.mode||"empty",entry=catalog.find(q=>q.topic===topic&&q.text===question);
     const result=entry&&await window.qaModelSelect(entry.id,topic);
     if(!valid())return {text:"Sesión cerrada."};
     return previousAndy(result?.query||question,pilot,valid,prior);
    };
    mountPrivateAndy({root:$("dashboard"),actorId:user.id,valid:()=>true,openWeekly:()=>{},openDirectory:()=>{}});
  `});
  await page.getByRole("button",{name:/Hablar con Andy/}).click();
  const dialog=page.getByRole("dialog",{name:"Chat privado con Andy"}),field=dialog.getByRole("textbox",{name:"Pregunta privada"});
  const say=async(q,text)=>{
   await field.fill(q);await dialog.getByRole("button",{name:"Enviar"}).click();
   await dialog.locator(".andy-private-bubble:not(.mine)").last().getByText(text,{exact:false}).waitFor();
  };
  const want=["1 cita no cancelada","1 cita no cancelada y 1 cancelada","Persona Mañana","1 contratación registrada","0 contrataciones registradas","Quieres revisar citas"];
  for(let i=0;i<cases.length;i++){
   if(cases[i].id==="ambiguous")await say("Cambiemos de tema","Empecemos de nuevo");
   await say(cases[i].text,want[i]);
  }
  await say("Reprograma su cita y envía un aviso","No hice cambios");
  assert.equal(seen.length,cases.length,"No model call for write or reset");
  assert.ok(await page.evaluate(()=>window.fixture.reads.every(x=>x.table==="cl360_weekly_work_records")));
  console.log(JSON.stringify({mode:modelRun,cases:seen,visibleAnswers:cases.length,writeCalls:0,productionCalls:0}));
  if(modelRun==="contract")assert.ok(seen.every(r=>r.status==="verified"));
  else assert.ok(seen.some(r=>r.status==="verified"),"No real model selection verified");
  await page.close();return;
 }
 for(const [width,mode] of [[390,"pilot"],[390,"staff"],[1440,"staff"]]){
  const page=await browser.newPage({viewport:{width,height:844}}),errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.clock.setFixedTime(new Date("2026-12-16T21:00:00Z"));await page.route(/^https?:\/\//,r=>r.abort());
  await page.setContent('<!doctype html><html lang="es"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="dashboard"></div><nav style="position:fixed;bottom:0;z-index:70">Menú del CRM</nav></html>');
  await page.addStyleTag({content:css});await page.addScriptTag({content:source+(mode==="pilot"?'mountPrivateAndy({root:$("dashboard"),actorId:user.id,valid:()=>true,openWeekly:(r,t)=>window.lastTarget=t||"resumen",openDirectory:()=>window.lastTarget="candidatos"});':'mountPrivateAndy();')});
  await page.getByRole("button",{name:/Hablar con Andy/}).click();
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
   await ask("¿Cuántas de mis citas tengo hoy?","1 cita no cancelada");
   await ask("¿Y mañana?","1 cita no cancelada y 1 cancelada");
   const first=await ask("¿Qué hago primero?","Persona Mañana");assert.doesNotMatch(first,/Otra reclutadora|Fuera de empresa/);
   await last.getByRole("button",{name:"Abrir módulo"}).click();assert.equal(await page.evaluate(()=>window.lastTarget),"agenda");
   await page.getByRole("button",{name:/Hablar con Andy/}).click();
   await ask("Háblame de Ana Ejemplo","Encontré el expediente de Ana Ejemplo");
   assert.equal(await page.evaluate(()=>window.fixture.reads.some(r=>r.fields.includes("phone"))),false);
   await ask("¿Y su teléfono?","5550100000");
   await ask("¿Y ella asistió?","sin resultado");
   await ask("Reprograma su cita","No hice cambios");
   await ask("Háblame de Doble Registro","2 registros que coinciden");
   await ask("¿Y su teléfono?","Puedo seguir el hilo");
   await ask("¿Cuántas contrataciones del equipo esta semana?","1 contratación registrada");
   await ask("¿Y la semana pasada?","0 contrataciones registradas");
   await ask("Cambiemos de tema","Empecemos de nuevo");
   await ask("¿Y mañana?","Quieres revisar citas");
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
