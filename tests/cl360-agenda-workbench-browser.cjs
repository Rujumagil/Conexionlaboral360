const {chromium}=require("playwright-core"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const app=fs.readFileSync(path.join(__dirname,"../crm/app.js"),"utf8"),css=fs.readFileSync(path.join(__dirname,"../crm/app.css"),"utf8");
const cut=(a,b)=>app.slice(app.indexOf(a),app.indexOf(b,app.indexOf(a)));
const appCode=cut("function andyGoalWeek(","function andyGoalProgress(")+cut("function weeklyWorkPeriod(","async function marketingCandidateCount(");
const fixture=`
const $=id=>document.getElementById(id),user={id:"tester"},WS="test-scope",KEY="not-a-key",URL="https://fixture.invalid",routeBase=new window.URL(location.href),canLoad=true;
const base={workspace_id:WS,recruiter:"Reclutadora de ejemplo",recruiter_user_id:"tester",week_start:"2026-12-14",work_date:"2026-12-16",source_sheet:"fixture",updated_at:"2026-12-15T18:00:00Z",phone:"5550100001",viable:"SI",experience:"SI",appointment_at:"2026-12-16T09:00:00-06:00",appointment_status:"pending"};
const records=[
 {...base,source_row:1,full_name:"Persona ficticia A"},
 {...base,source_row:2,full_name:"Persona ficticia B",appointment_status:"attended",hired:"SI",hired_on:"2026-12-16"},
 {...base,source_row:3,full_name:"Persona ficticia C",appointment_status:"cancelled"},
 {...base,source_row:4,full_name:"Persona ficticia D",appointment_at:null,information:"VIENE EL LUNES"},
 {...base,source_row:5,full_name:"Persona ficticia E",appointment_at:"2026-12-17T09:00:00-06:00"},
 {...base,source_row:6,workspace_id:"other-workspace",full_name:"Fuera del alcance"},
 {...base,source_row:7,full_name:"En otro mes",appointment_at:"2027-01-03T09:00:00-06:00"}];
window.fixture={records,events:[],fail:false};
const db={from(table){
 const filters=[];let change=null;const compare=(v,k)=>k==="appointment_at"?Date.parse(v):v;
 const q={select(){return q;},eq(k,v){filters.push(r=>r[k]===v);return q;},gte(k,v){filters.push(r=>r[k]!=null&&compare(r[k],k)>=compare(v,k));return q;},lte(k,v){filters.push(r=>r[k]!=null&&compare(r[k],k)<=compare(v,k));return q;},lt(k,v){filters.push(r=>r[k]!=null&&compare(r[k],k)<compare(v,k));return q;},order(){return q;},
 range(a,b){if(table!=="cl360_weekly_work_records")throw Error("Unexpected table: "+table);return Promise.resolve(window.fixture.fail?{error:"offline"}:{data:records.filter(r=>filters.every(f=>f(r))).slice(a,b+1)});},
 update(payload){change=payload;return q;},single(){const r=records.find(r=>filters.every(f=>f(r)));if(!r||!change)return Promise.resolve({error:"not found"});Object.assign(r,change);window.fixture.events.push({source_row:r.source_row,change});return Promise.resolve({data:{source_row:r.source_row}});}};return q;
}};
`;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||"/usr/bin/google-chrome",args:["--no-sandbox","--disable-dev-shm-usage"]});
 try{for(const [width,personal] of [[1440,false],[390,false],[390,true]]){
  const page=await browser.newPage({viewport:{width,height:900}}),errors=[];page.on("pageerror",e=>errors.push(e.message));page.on("dialog",d=>d.accept());
  await page.clock.setFixedTime(new Date("2026-12-16T20:00:00Z"));
  await page.route("**/*",r=>r.request().isNavigationRequest()?r.fulfill({contentType:"text/html",body:'<!doctype html><html lang="es"><meta name="viewport" content="width=device-width, initial-scale=1"><section id="pilot-weekly-work"></section></html>'}):r.abort());
  await page.goto("https://fixture.invalid/crm/?tab=agenda&day=2026-12-16");await page.addStyleTag({content:css});
  await page.addScriptTag({content:fixture+appCode+(personal?'window.fixture.records.push({...base,source_row:8,recruiter_user_id:"someone-else",full_name:"Otra reclutadora mismo equipo"},{...base,source_row:9,recruiter_user_id:null,full_name:"Sin asignar"});':'')+'\nrenderWeeklyWork({panel:$("pilot-weekly-work"),actorId:user.id,actorName:"Reclutadora de ejemplo",initialTab:"agenda",personal:'+personal+',isValid:()=>true});'});
  const agenda=page.locator(".ww-appointment-calendar"),list=agenda.locator(".ac-list");
  await list.getByRole("button",{name:"Persona ficticia C"}).waitFor();
  if(personal){
   await page.evaluate(()=>renderWeeklyWork({panel:document.querySelector("#pilot-weekly-work"),actorId:"tester",actorName:"Reclutadora de ejemplo",initialTab:"agenda",initialDay:"2026-12-16",initialResult:window.fixture.records[0],personal:true,isValid:()=>true}));
   const target=agenda.locator("article").filter({hasText:"Persona ficticia A"});
   await target.getByRole("button",{name:"Asistió",exact:true}).waitFor();
   assert.equal(await page.evaluate(()=>window.fixture.events.length),0);
   await target.locator("summary").click();
  }
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  assert.equal(await agenda.getAttribute("data-mode"),width===390?"day":"week");
  assert.equal(await page.getByRole("button",{name:"Exportar PDF"}).isVisible(),false);
  assert.match(await agenda.locator(".ac-counts").innerText(),/2 citas no canceladas[\s\S]*Cancelada: 1/);
  assert.equal(await list.locator("article").count(),3);
  assert.doesNotMatch(await list.innerText(),/5550100001|Fuera del alcance|Otra reclutadora mismo equipo|Sin asignar/);
  if(personal)assert.equal(await agenda.getByText("MIS CITAS · HORA CDMX").isVisible(),true);
  const focusPanel=agenda.locator(".ac-focus-panel");
  const pending=agenda.getByRole("button",{name:"Resultados pendientes: 1",exact:true});
  await pending.focus();await page.keyboard.press("Enter");
  await focusPanel.getByRole("heading",{name:"Resultados pendientes · 1"}).waitFor();
  assert.equal(await pending.getAttribute("aria-expanded"),"true");
  assert.match(await focusPanel.innerText(),/Persona ficticia A/);
  assert.doesNotMatch(await focusPanel.innerText(),/Persona ficticia [BCE]|5550100001|Fuera del alcance|Otra reclutadora mismo equipo|Sin asignar/);
  await page.keyboard.press("Escape");
  assert.equal(await focusPanel.isVisible(),false);
  assert.equal(await pending.evaluate(node=>node===document.activeElement),true);
  await pending.click();
  await focusPanel.getByRole("button",{name:/Ir a la cita de Persona ficticia A/}).click();
  const selected=list.locator("article").filter({hasText:"Persona ficticia A"});
  assert.equal(await selected.locator("summary").evaluate(node=>node===document.activeElement),true);
  assert.equal(await selected.getByRole("button",{name:"Asistió",exact:true}).isVisible(),true);
  assert.equal(await page.evaluate(()=>window.fixture.events.length),0);
  await selected.locator("summary").click();

  await agenda.getByRole("button",{name:"Semana",exact:true}).click();
  const future=agenda.getByRole("button",{name:"Próximas entrevistas: 1",exact:true});
  await future.click();
  assert.match(await focusPanel.innerText(),/Persona ficticia E/);
  assert.doesNotMatch(await focusPanel.innerText(),/Persona ficticia [ABC]|En otro mes/);
  await focusPanel.getByRole("button",{name:/Ir a la cita de Persona ficticia E/}).click();
  assert.equal(await agenda.getByLabel("Fecha de la agenda").inputValue(),"2026-12-17");
  assert.match(await agenda.locator(".ac-counts").innerText(),/Agendadas: 1[\s\S]*Sin resultado: 0/);
  assert.equal(await list.getByRole("button",{name:"Persona ficticia E"}).evaluate(node=>node===document.activeElement),true);
  await agenda.getByRole("button",{name:"Hoy",exact:true}).click();
  if(width===390){
   await agenda.getByRole("button",{name:"Día",exact:true}).click();
   await list.getByRole("button",{name:"Persona ficticia A"}).waitFor();
   await page.setViewportSize({width:320,height:900});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=320),true);
   await page.setViewportSize({width,height:900});
  }
  if(process.env.CL360_WEEK_SCREENSHOTS)await page.screenshot({path:process.env.CL360_WEEK_SCREENSHOTS+"/cl360-agenda-"+width+(personal?"-personal":"")+".png"});
  assert.equal(await agenda.getByRole("button",{name:"Posibles citas sin fecha: 1"}).count(),1);
  await agenda.getByRole("button",{name:"Posibles citas sin fecha: 1"}).click();
  assert.equal(await agenda.getByRole("button",{name:"Persona ficticia D · Agendar"}).isVisible(),true);
  await agenda.locator(".ac-notices>summary").click();
  assert.equal(await agenda.getByRole("button",{name:"Activar avisos de Andy"}).isVisible(),true);
  await agenda.locator(".ac-notices>summary").click();
  const cancelled=list.locator("article").filter({hasText:"Persona ficticia C"});
  await cancelled.locator("summary").click();
  assert.equal(await cancelled.getByRole("button",{name:"Reabrir cita"}).isVisible(),true);
  assert.equal(await cancelled.getByRole("button",{name:"Asistió",exact:true}).count(),0);
  const overdue=list.locator("article").filter({hasText:"Persona ficticia A"});
  await overdue.getByText("Registrar asistencia",{exact:true}).click();
  await overdue.getByRole("button",{name:"Asistió",exact:true}).click();
  await page.waitForFunction(()=>window.fixture.events.length===1);
  assert.deepEqual(await page.evaluate(()=>window.fixture.events),[{source_row:1,change:{appointment_status:"attended"}}]);
  await agenda.getByRole("button",{name:"Mes",exact:true}).click();
  await agenda.getByRole("button",{name:"2026-12-16, 2 no canceladas, 1 canceladas"}).waitFor();
  await agenda.getByRole("button",{name:"2026-12-17, 1 no canceladas, 0 canceladas"}).click();
  await list.getByRole("button",{name:"Persona ficticia E"}).waitFor();
  await list.locator("summary").click();
  assert.equal(await list.getByRole("button",{name:"Asistió",exact:true}).count(),0);
  await agenda.getByRole("button",{name:"Periodo siguiente"}).click();
  await agenda.getByRole("button",{name:"2027-01-03, 1 no canceladas, 0 canceladas"}).click();
  await list.getByRole("button",{name:"En otro mes"}).click();
  assert.equal(await page.getByRole("heading",{name:"Editar expediente"}).isVisible(),true);
  await page.locator(".ww-editor").getByRole("button",{name:"Cancelar",exact:true}).click();
  await page.getByRole("tab",{name:"Resumen"}).click();
  assert.equal(await page.getByRole("button",{name:"Exportar PDF"}).isVisible(),true);
  const reportView=page.locator(".ww-overview"),reportDetail=reportView.locator(".ww-report-detail");
  const kpis=reportView.locator(".ww-kpis-primary .ww-kpi");
  assert.deepEqual(await kpis.locator(".ww-kpi-label").allTextContents(),["Contrataciones efectivas","Registros de la semana","Candidatos únicos por teléfono","Citas registradas en la semana","Asistieron","No asistieron","Citas canceladas","Citas pendientes"]);
  const hiresKpi=kpis.filter({hasText:"Contrataciones efectivas"});
  assert.equal(await hiresKpi.locator("strong").textContent(),"1");
  assert.equal(await reportView.locator(".ww-funnel").count(),0);
  assert.equal(await reportDetail.getAttribute("open"),null);
  await reportView.locator(".ww-attendance-stat").first().waitFor();
  assert.match(await reportView.locator(".ww-attendance").innerText(),/Tasa de asistencia[\s\S]*100\.0%/);
  assert.match(await reportView.locator(".ww-attendance").innerText(),/Tasa: asistencias \/ resultados de asistencia confirmados/);
  assert.match(await reportView.locator(".ww-attendance").innerText(),personal?/mis registros asignados/:/registros autorizados/);
  await hiresKpi.click();
  assert.equal(await reportView.locator("[data-weekly-hires-list] h3").evaluate(node=>document.activeElement===node),true);
  assert.equal(await reportView.getByText("Distribución de edades (solo descriptiva)",{exact:true}).isVisible(),false);
  await reportView.locator(".ww-report-detail > summary").click();
  assert.equal(await reportView.getByText("Distribución de edades (solo descriptiva)",{exact:true}).isVisible(),true);
  await reportView.getByRole("button",{name:"Ver rendimiento y seguimiento"}).click();
  await page.getByRole("heading",{name:"Rendimiento de reclutamiento"}).waitFor();
  await page.getByRole("tab",{name:"Resumen"}).click();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  assert.equal(await page.evaluate(()=>window.fixture.events.length),1);
  assert.equal(await reportView.locator(".ww-kpis-primary").evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(" ").length),width===390?2:4);
  assert.equal(await kpis.first().evaluate(el=>getComputedStyle(el).backgroundColor),"rgb(255, 255, 255)");
  await page.evaluate(()=>window.scrollTo(0,0));
  if(process.env.CL360_WEEK_SCREENSHOTS)await page.screenshot({path:process.env.CL360_WEEK_SCREENSHOTS+"/cl360-semanal-"+width+(personal?"-personal":"")+".png",fullPage:true});

  if(personal){
   assert.equal(await page.getByLabel("Origen de resultados").locator("option").first().textContent(),"Registros asignados a mi cuenta");
   await page.evaluate(()=>{window.confirm=()=>false;window.open=()=>({document:document.implementation.createHTMLDocument(),focus(){},print(){window.qaReport={title:this.document.title,text:this.document.body.textContent};}});});
   await page.getByRole("button",{name:"Exportar PDF"}).click();
   const report=await page.evaluate(()=>window.qaReport);
   assert.match(report.title,/Reclutadora de ejemplo/);
   assert.match(report.text,/Contrataciones por día/);
   assert.doesNotMatch(report.text,/Persona ficticia|5550100001|Otra reclutadora|VIENE EL LUNES/);
   await page.evaluate(()=>{window.confirm=()=>true;});
   await page.getByRole("button",{name:"Exportar PDF"}).click();
   const detailed=await page.evaluate(()=>window.qaReport.text);
   assert.match(detailed,/Persona ficticia B/);
   assert.doesNotMatch(detailed,/5550100001|Otra reclutadora mismo equipo|VIENE EL LUNES/);
  }
  await page.getByRole("tab",{name:"Agenda"}).click();
  await page.evaluate(()=>window.fixture.fail=true);
  await agenda.getByRole("button",{name:"Periodo siguiente"}).click();
  await agenda.getByText("No fue posible consultar el calendario",{exact:false}).waitFor();
  assert.equal(await agenda.locator(".ac-counts").textContent(),"");
  assert.equal(await agenda.locator(".ac-priority").count(),0);
  assert.equal(await focusPanel.isVisible(),false);
  assert.equal(await agenda.getByRole("button",{name:"＋ Agendar entrevista"}).isDisabled(),true);
  const failingDay=await agenda.getByLabel("Fecha de la agenda").inputValue();
  await page.evaluate(()=>{window.fixture.fail=false;});
  await agenda.getByRole("button",{name:"Reintentar calendario"}).click();
  await agenda.getByRole("button",{name:"Resultados pendientes: 0"}).waitFor();
  assert.equal(await agenda.getByLabel("Fecha de la agenda").inputValue(),failingDay);

  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  if(personal){
   await page.evaluate(()=>{window.fixture.fail=false;renderWeeklyWork({panel:document.querySelector("#pilot-weekly-work"),actorId:user.id,actorName:"Reclutadora de ejemplo",initialTab:"people",personal:true,initialNew:true,isValid:()=>true});});
   await page.getByRole("heading",{name:"Nuevo registro diario"}).waitFor();
   assert.equal(await page.evaluate(()=>document.activeElement.closest(".ww-editor")!==null),true);
   assert.equal(await page.locator(".ww-editor").getByLabel("Fecha de trabajo",{exact:true}).inputValue(),"2026-12-16");
   assert.equal(await page.evaluate(()=>window.fixture.events.length),1);
  }
  await page.evaluate(()=>{
   const host=document.createElement("div");host.id="test-report-tabs";document.body.prepend(host);
   renderWeeklyWork({panel:document.querySelector("#pilot-weekly-work"),actorId:user.id,actorName:"Reclutadora de ejemplo",initialTab:"performance",personal:true,isValid:()=>true,reportTabsHost:host,onReportTab:name=>{window.fixture.reportTab=name;}});
  });
  const reports=page.getByRole("tablist",{name:"Pestañas de Reportes"});
  assert.deepEqual(await reports.getByRole("tab").allTextContents(),["Rendimiento","Trabajo semanal"]);
  assert.equal(await reports.getByRole("tab",{name:"Rendimiento"}).getAttribute("aria-selected"),"true");
  await reports.getByRole("tab",{name:"Rendimiento"}).focus();
  await page.keyboard.press("ArrowRight");
  const weekly=reports.getByRole("tab",{name:"Trabajo semanal"});
  assert.equal(await weekly.getAttribute("aria-selected"),"true");
  assert.equal(await weekly.evaluate(el=>el===document.activeElement),true);
  assert.equal(await page.evaluate(()=>window.fixture.reportTab),"summary");
  await page.getByRole("button",{name:/Registros de la semana/}).first().waitFor();
  await page.getByRole("button",{name:/Registros de la semana/}).first().click();
  await reports.getByRole("tab",{name:"Registros de la semana"}).waitFor();
  assert.equal(await reports.getByRole("tab",{name:"Registros de la semana"}).getAttribute("aria-selected"),"true");
  await weekly.click();
  assert.equal(await reports.getByRole("tab",{name:"Registros de la semana"}).count(),0);
  assert.equal(await page.getByRole("button",{name:"Exportar PDF"}).isVisible(),true);
  assert.equal(await page.evaluate(()=>window.fixture.events.length),1);
  console.log("PASS Reportes → Trabajo semanal, teclado, registros y exportación · "+width+"px");
  assert.deepEqual(errors,[]);await page.close();console.log("PASS agenda de entrevistas "+width+"px · "+(personal?"personal":"equipo"));
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
