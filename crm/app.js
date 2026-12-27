(()=>{'use strict';
const URL="https://qwxydjotwhniahaovrff.supabase.co";
const KEY="sb_publishable_17NekbDHp_ssL_Pf-CnqPg_v0acxqn3";
const WS="c7ab2a78-08e0-4a29-8a3b-fadaf244002f";
const db=window.supabase?.createClient(URL,KEY,{auth:{autoRefreshToken:true,persistSession:true,detectSessionInUrl:false,flowType:"pkce"}});
const $=(id)=>document.getElementById(id);
const recruiterEntry=window.cl360RecruiterEntry;
const googleAuth=window.cl360GoogleAuth?.mount({client:db,serviceUrl:URL,publicKey:KEY,form:$("login-form"),message:t=>{$("login-error").textContent=t;}});
// Own recovery route; applies to all CRM entry pages without changing shared Auth Site URL.
(()=>{const form=$("login-form");if(!form)return;const link=document.createElement("a");link.href="https://conexionlaboral360.app/recuperar-contrasena/";link.textContent="¿Olvidaste tu contraseña?";link.style.cssText="display:block;margin:14px 0;color:#145bc2;font-weight:600";form.append(link);})();
let deferredInstallPrompt=null;
window.addEventListener("beforeinstallprompt",event=>{event.preventDefault();deferredInstallPrompt=event;});
window.addEventListener("appinstalled",()=>{$("install-crm-status").textContent="App instalada";deferredInstallPrompt=null;});
async function setupCrmInstall(){
 if("serviceWorker" in navigator&&location.protocol==="https:"){
  try{await navigator.serviceWorker.register(new window.URL("sw.js",document.baseURI).href,{scope:new window.URL("./",document.baseURI).pathname});}
  catch(error){console.warn("La instalación offline no está disponible:",error?.name||"error");}
 }
 const button=$("install-crm");
 button?.addEventListener("click",async()=>{
  if(window.matchMedia("(display-mode: standalone)").matches){$("install-crm-status").textContent="Ya tienes abierta la app instalada";return;}
  if(deferredInstallPrompt){
   const prompt=deferredInstallPrompt;deferredInstallPrompt=null;
   await prompt.prompt();
   const selection=await prompt.userChoice;
   $("install-crm-status").textContent=selection?.outcome==="accepted"?"Instalación solicitada":"Puedes instalar desde el menú del navegador";
  }else{
   $("install-crm-status").textContent=/iPhone|iPad|iPod/i.test(navigator.userAgent)?
    "En Safari: Compartir → Agregar a pantalla de inicio":
    "En Chrome: menú ⋮ → Instalar aplicación o Agregar a pantalla principal";
  }
 });
}

const safe=(x)=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt=(date)=>date?new Date(date).toLocaleString('es-MX',{dateStyle:'medium',timeStyle:'short'}):"—";
function candidateReviewNotes(candidate){
 const notes=[];
 if(candidate.screening_data?.availability==="no")notes.push("El turno anunciado no coincide con su disponibilidad: explorar alternativas.");
 else if(candidate.screening_data?.availability==="consultar")notes.push("Necesita confirmar si puede cubrir el turno.");
 if(candidate.screening_data?.experience_level==="prefiero_comentarlo")notes.push("Prefiere conversar sobre su experiencia con Astrid.");
 return notes;
}
function candidatePreScreen(candidate,job){
 const d=candidate.screening_data||{};
 const normalize=value=>typeof value==="string"?value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim().replace(/\s+/g," "):"";
 const out=[];const topics=new Set();
 const active=job?.status==="active";
 const publicZone=normalize(job?.public_work_zone);
 const zone=normalize(d.preferred_zone);
 const rotation=value=>normalize(value).replace(/^(\d+)\s*[x×]\s*(\d+)$/, "$1x$2");
 const catalogShift=rotation(job?.shift);
 const declaredShift=rotation(d.declared_shift);
 if(!active){out.push("Vacante: sin vigencia confirmada. Revisar catálogo.");topics.add("vigencia de vacantes");}
 if(!active||!publicZone||!zone){out.push("Zona: falta confirmar la zona preferida o la publicada.");topics.add("cobertura por zona");}
 else if(publicZone===zone){out.push("Zona: coincide con la preferencia declarada. Confirmar traslado si hace falta.");}
 else {out.push("Zona: diferente a la preferida. Preguntar si le queda bien u ofrecer alternativas.");topics.add("alternativas por zona");}
 if(!active||!catalogShift){out.push("Turno: sin horario vigente confirmado.");topics.add("turnos de vacantes");}
 else if(d.availability==="no"){out.push("Turno: la persona dice que el horario no le funciona. Explorar alternativas.");topics.add("turnos alternativos");}
 else if(declaredShift&&declaredShift!==catalogShift){out.push("Turno: lo declarado difiere del turno publicado. Confirmar antes de avanzar.");topics.add("turnos de vacantes");}
 else if(d.availability==="si"){out.push("Turno: la persona indica que el horario le funciona; sin verificar.");}
 else {out.push("Turno: disponibilidad pendiente de confirmar.");topics.add("turnos de vacantes");}
 if(d.experience_level==="si"){out.push("Experiencia: declarada por la persona; confirmar lo que pide la vacante.");}
 else if(d.experience_level==="no"){out.push("Experiencia: la persona dijo que no tiene experiencia similar. Revisar el requisito específico sin descartarla.");topics.add("requisitos por vacante");}
 else {out.push("Experiencia: pendiente de revisar con Astrid.");topics.add("requisitos por vacante");}
 return {out,topics:[...topics]};
}
function candidateIntakeSummary(candidate){
 const screened=candidate.screening_data||{};
 const job=jobs.find(x=>x.slug===candidate.job_slug);
 const text=(v,fallback="Por confirmar")=>typeof v==="string"&&v.trim()?v.replace(/[\s\u0000-\u001f]+/g," ").trim().slice(0,900)||fallback:fallback;
 const choice=(map,value)=>typeof value==="string"&&Object.hasOwn(map,value)?map[value]:"Por confirmar";
 const experience=choice({si:"Con experiencia previa declarada",no:"Sin experiencia previa en puesto similar",prefiero_comentarlo:"Prefiere comentar la experiencia con Astrid"},screened.experience_level);
 const availability=choice({si:"Indica que el turno le funciona",no:"Indica que el turno no le funciona",consultar:"Necesita revisar el turno"},screened.availability);
 const review=candidateReviewNotes(candidate);
 const preScreen=candidatePreScreen(candidate,job);
 if(!job||job.status&&job.status!=="active")review.push("Confirmar que la vacante y sus condiciones sigan disponibles.");
 if(experience==="Por confirmar")review.push("Confirmar experiencia relevante para los requisitos de la vacante.");
 if(availability==="Por confirmar")review.push("Confirmar disponibilidad para el turno publicado.");
 if(!text(screened.preferred_zone,""))review.push("Zona preferida sin especificar.");
 review.push("Validar requisitos, sueldo y prestaciones antes de ofrecer condiciones.");
 return [
  screened.source_channel==="facebook_messenger"?"RESUMEN DE PREENTREVISTA · MESSENGER":"RESUMEN DE PREENTREVISTA · ANDY",
  "Estado: Pendiente de revisión humana",
  "Candidato: "+text(candidate.full_name),
  "Teléfono: "+text(candidate.phone),
  "Registro: "+fmt(candidate.created_at),
  "",
  "SEGÚN EL CATÁLOGO",
  "Vacante: "+text(job?.title,text(candidate.job_slug)),
  "Zona anunciada: "+text(job?.status==="active"?job?.public_work_zone:null),
  "Turno anunciado: "+text(job?.shift),
  "",
  "DECLARADO POR LA PERSONA · NO VERIFICADO",
  "Experiencia previa: "+experience,
  "Experiencia compartida: "+text(candidate.experience,"Sin descripción"),
  "Disponibilidad: "+availability,
  "Turno declarado: "+text(screened.declared_shift),
  "Zona de interés: "+text(screened.preferred_zone),
  "",
  "COMPARACIÓN PARA REVISIÓN · NO ES UNA CALIFICACIÓN",
  ...preScreen.out.map(note=>"• "+note),
  "",
  "PUNTOS PARA ASTRID",
  ...review.map(note=>"• "+note),
  "",
  ...(preScreen.topics.length?["TEMAS PARA MEJORAR LAS RESPUESTAS DE ANDY", "Revisar en la base de conocimiento: "+preScreen.topics.join(", ")+". No se guarda ni se envía información del candidato para aprendizaje.", ""]:[]),
  "CITA · No verificable desde esta preentrevista. Revisar la agenda antes de confirmar una fecha.",
  "Siguiente paso sugerido: revisar los puntos pendientes y decidir si procede ofrecer una entrevista.",
  "Este resumen no confirma una cita ni toma una decisión de contratación."
 ].join("\n");
}
const stageNames={new:"Sin contactar",contacted:"Contactado",screening:"Filtrado",interview:"Entrevista",qualified:"Calificado",hired:"Contratado",rejected:"No seleccionado",archived:"Archivado"};
let user=null, staffRole=null, candidates=[], followups=[], jobs=[], selected=null, canLoad=false;
const working=(msg)=>{if($("detail"))$("detail").innerHTML='<p class="loading">'+safe(msg)+'</p>'};
function authScreen(show){if(show){$("cl360-modern-entry")?.remove();gcLegacyInbox.reset();$("andy-private-pane")?._andyStopVoice?.();$("cl360-team-pilot")?.remove();document.querySelectorAll("dialog.ds-dialog[open]").forEach(d=>d.close());candidateListMode="preliminary";candidateDossierCount=null;dossierVersion++;$("candidate-preliminary-panel")?.replaceChildren();$("candidate-source-tabs")?.classList.add("hide");$("view-expedientes")?.replaceChildren();document.querySelector('[data-nav="expedientes"]')?.classList.add("hide");$("dossier-mobile-link")?.classList.add("hide");for(const id of ["mobile-weekly-shortcut","home-weekly-shortcut","mobile-personal-shortcut","home-personal-shortcut","mobile-team-shortcut"]){const b=$(id);if(b){b.hidden=true;b.style.display="none";}}personalProfile=null;adminRecruiterProfiles=[];personalVersion++;$("view-personal")?.replaceChildren();document.querySelector('[data-nav="personal"]')?.classList.add("hide");$("view-equipo")?.replaceChildren();document.querySelector('[data-nav="equipo"]')?.classList.add("hide");$("view-resumen")?.replaceChildren();$("andy-private-launch")?.remove();$("andy-private-pane")?._andyStopVoice?.();$("andy-private-pane")?.remove();window.CL360Sound?.reset();operationsLoaded=false;operationsFilter="all";operationsScope="team";agendaFilter="all";agendaKind="all";agendaOwner="all";pipelineQuery="";pipelineJob="";pipelineScope="all";messengerContacts=[];threads=[];candidates=[];followups=[];$("andy-executive")?.remove();browserReminderEnabled=false;executiveAlertCounts={};executiveAlertOwner=null;previousReminderSignature="";$("crm-alerts-list")?.replaceChildren();}$("auth-screen").classList.toggle("hide",!show);$("dashboard").classList.toggle("hide",show);$("signout").classList.toggle("hide",show);}
function err(error){alert(error?.message||"No se pudo completar la operación. Reintenta.");}
async function checkFlyAvailability(){
 try{
  const response=await fetch(URL+"/functions/v1/cl360-fly-chat",{headers:{apikey:KEY},cache:"no-store"});
  if(!response.ok)throw Error("unavailable");
  const health=await response.json();
  const live=health.ready===true;
  $("fly-health-badge").textContent=live?"Conversación activa":"Respuestas guiadas";
  $("fly-health-detail").textContent=live
    ?"La conversación contextual de Andy (Compás Fly) está disponible para preguntas abiertas autorizadas. El CRM conserva el control humano de entrevistas y seguimientos."
    :health.providerConfigured!==true
      ?"El backend Andy (Compás Fly) responde, pero todavía falta configurar la credencial privada GEMINI_API_KEY de Supabase. La preentrevista guiada sigue disponible."
      :"Gemini está configurado; falta habilitar el perfil supervisado Andy (Compás Fly) tras las pruebas. La preentrevista guiada continúa operativa.";
 }catch{
  $("fly-health-badge").textContent="Verificación pendiente";
  $("fly-health-detail").textContent="No se pudo comprobar el servidor de Fly. La preentrevista guiada sigue disponible.";
 }
}
// Monthly recruiter dashboard: report the actual event dates, not the registration week.
function recruiterMonthRange(day){
 if(!/^\d{4}-\d{2}(?:-\d{2})?$/.test(day||""))return null;
 const start=day.slice(0,7)+"-01";
 if(!appointmentRequestedDay(start))return null;
 const end=appointmentMonth(start,1);
 return {start,end,from:start+"T00:00:00-06:00",until:end+"T00:00:00-06:00"};
}
function recruiterMonthSummary(appointments,hires){
 const status=k=>appointments.filter(r=>appointmentStatus(r)===k).length;
 const hired=hires.filter(r=>String(r.hired??"").trim().normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase()==="SI").length;
 return {hired,scheduled:appointments.length,attended:status("attended"),noShow:status("no_show"),pending:status("pending"),cancelled:status("cancelled")};
}
async function readRecruiterMonth(client,workspace,owner,month){
 if(!workspace||!month?.start||!month?.end)throw Error("monthly scope");
 async function load(field,columns,from,until){
  const rows=[];
  for(let offset=0;offset<10000;offset+=200){
   let q=client.from("cl360_weekly_work_records").select(columns).eq("workspace_id",workspace).gte(field,from).lt(field,until);
   if(owner)q=q.eq("recruiter_user_id",owner);
   const result=await q.order("week_start").order("source_sheet").order("source_row").range(offset,offset+199);
   if(result.error||!Array.isArray(result.data))throw Error("monthly read");
   rows.push(...result.data);
   if(result.data.length<200)return rows;
  }
  throw Error("monthly limit");
 }
 const [appointments,hires]=await Promise.all([load("appointment_at","appointment_status",month.from,month.until),load("hired_on","hired",month.start,month.end)]);
 return recruiterMonthSummary(appointments,hires);
}
// Executive view: one authorized source snapshot, event-day attribution, no inferred funnel.
function pilotExecutiveRange(mode,anchor){
 if(!appointmentRequestedDay(anchor)||!['day','week','month'].includes(mode))return null;
 const start=mode==='month'?anchor.slice(0,7)+'-01':mode==='week'?appointmentShiftDay(anchor,-((new Date(anchor+'T12:00:00Z').getUTCDay()+6)%7)):anchor;
 const end=mode==='month'?appointmentMonth(start,1):appointmentShiftDay(start,mode==='week'?7:1);
 const previous=mode==='month'?appointmentMonth(start,-1):appointmentShiftDay(start,mode==='week'?-7:-1);
 return {start,end,previous};
}
function pilotExecutiveMetrics(records,actor,scope,mode,anchor){
 const range=pilotExecutiveRange(mode,anchor);if(!range||!['mine','team'].includes(scope))throw Error('invalid executive range');
 return {range,...pilotExecutiveSelection(records,actor,scope,range,mode)};
}
function pilotExecutiveSelection(records,actor,scope,range,mode){
 const visible=records.filter(r=>scope==='team'||r.recruiter_user_id===actor);
 const formatter=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Mexico_City",year:"numeric",month:"2-digit",day:"2-digit"});
 const dated=visible.map(r=>{const stamp=Date.parse(r.appointment_at);let day="";if(Number.isFinite(stamp)){const parts=formatter.formatToParts(new Date(stamp));day=["year","month","day"].map(k=>parts.find(p=>p.type===k).value).join("-");}return {record:r,day,hire:appointmentRequestedDay(r.hired_on)||""};});
 const evidence=(from,end)=>{
  const appts=dated.filter(x=>x.day>=from&&x.day<end);
  const hires=dated.filter(x=>x.hire>=from&&x.hire<end&&String(x.record.hired??"").trim().normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase()==="SI");
  const appointmentRows=list=>list.map(x=>({record:x.record,date:x.day}));
  const attended=appts.filter(x=>appointmentStatus(x.record)==="attended"),noShow=appts.filter(x=>appointmentStatus(x.record)==="no_show");
  return {hired:hires.map(x=>({record:x.record,date:x.hire})),scheduled:appointmentRows(appts),attended:appointmentRows(attended),
   noShow:appointmentRows(noShow),attendanceRate:appointmentRows([...attended,...noShow]),
   pending:appointmentRows(appts.filter(x=>appointmentStatus(x.record)==="pending")),
   cancelled:appointmentRows(appts.filter(x=>appointmentStatus(x.record)==="cancelled"))};
 };
 const asTotals=detail=>Object.fromEntries(Object.entries(detail).filter(([key])=>key!=="attendanceRate").map(([key,list])=>[key,list.length]));
 const detail=evidence(range.start,range.end),current=asTotals(detail),prior=asTotals(evidence(range.previous,range.start)),trend=[];
 for(let cursor=range.start;cursor<range.end;){const step=mode==='month'?7-((new Date(cursor+'T12:00:00Z').getUTCDay()+6)%7):1;const until=appointmentShiftDay(cursor,step);const end=until<range.end?until:range.end;trend.push({start:cursor,end,...asTotals(evidence(cursor,end))});cursor=end;}
 const situations={unreviewed:0,viable:0,notviable:0,hired:0,departure:0};for(const r of visible)situations[pilotDirectoryStatus(r).key]++;
 return {current,prior,trend,situations,total:visible.length,evidence:detail};
}

function mountRecruiterMonth(root,content,actor,valid){
 const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!=null)n.textContent=String(txt);if(cls)n.className=cls;return n;};
 const section=el("section",null,"panel");section.id="pilot-month-kpis";
 const heading=el("div"),period=el("p",null,"month-period"),head=el("div",null,"month-head"),opts=el("div",null,"month-options"),monthInput=el("input",null,"field"),mode=el("select",null,"field"),scope=el("select",null,"field"),reload=el("button","Actualizar","btn ghost");
 const caption=el("h2","Indicadores ejecutivos");heading.append(caption,period);
 monthInput.type="date";monthInput.value=appointmentLocalDay(new Date());monthInput.setAttribute("aria-label","Fecha de indicadores");mode.setAttribute("aria-label","Periodo de indicadores");scope.setAttribute("aria-label","Responsable de indicadores");
 for(const [value,label] of [["day","Día"],["week","Semana"],["month","Mes"]]){const o=el("option",label);o.value=value;mode.append(o);}mode.value="month";
 for(const [value,label] of [["mine","Mis registros"],["team","Equipo autorizado"]]){const o=el("option",label);o.value=value;scope.append(o);}reload.type="button";opts.append(mode,monthInput,scope,reload);head.append(heading,opts);section.append(head);
 const grid=el("div",null,"month-grid"),meta=el("p",null,"month-meta"),message=el("p",null,"month-meta");message.setAttribute("role","status");section.append(grid,meta,message);content.prepend(section);
 const charts=el("div",null,"pilot-charts"),trendPanel=el("section",null,"pilot-chart-panel"),statusPanel=el("section",null,"pilot-chart-panel"),trendTitle=el("h3","Evolución de resultados"),trendBody=el("div",null,"pilot-trend-bars"),situationBody=el("div",null,"pilot-situation-bars");
 trendPanel.append(trendTitle,el("p","Citas por fecha de entrevista. Sin resultado incluye citas futuras; no significa inasistencia.","small"),trendBody);
 statusPanel.append(el("h3","Estado actual de expedientes"),el("p","Total actual de registros autorizados, sin filtro de fecha. No equivale a las contrataciones del periodo.","small"),situationBody);charts.append(trendPanel,statusPanel);charts.id="pilot-performance-charts";section.after(charts);
 const cards=[["hired","Contrataciones del periodo","#18724b","Por fecha registrada"],["scheduled","Citas registradas","#24568e","Incluye canceladas"],["attended","Asistieron","#18724b","Asistencia confirmada"],["noShow","No llegaron","#a52944","Inasistencia confirmada"],["attendanceRate","Tasa de asistencia","#18724b","Asistieron ÷ resultados confirmados"]];
 const values=new Map();for(const [key,label,color,desc] of cards){const card=el("button",null,"month-card pilot-kpi-button"),value=el("strong","—"),delta=el("small","—","pilot-kpi-delta"),detail=el("small",desc);card.type="button";card.disabled=true;card.setAttribute("aria-expanded","false");card.setAttribute("aria-controls","pilot-kpi-evidence");card.dataset.metric=key;card.style.setProperty("--month-accent",color);card.append(value,el("span",label),detail,delta);grid.append(card);values.set(key,{card,value,delta,detail,label});}
 const evidence=el("section",null,"pilot-kpi-evidence"),evidenceTitle=el("h3"),evidenceContent=el("div"),evidencePage=el("p",null,"small"),evidenceNav=el("div",null,"pilot-kpi-evidence-nav");
 evidence.id="pilot-kpi-evidence";evidence.hidden=true;evidenceTitle.id="pilot-kpi-evidence-title";evidenceTitle.tabIndex=-1;evidence.setAttribute("aria-labelledby",evidenceTitle.id);
 evidence.append(evidenceTitle,evidenceContent,evidencePage,evidenceNav);section.append(evidence);
 let selection=null,detailPage=1,lastResult=null;
 const pendingPanel=el("section",null,"pilot-kpi-evidence pilot-pending-detail"),pendingTitle=el("h4"),pendingScope=el("p",null,"small"),pendingList=el("div"),pendingNav=el("div",null,"pilot-kpi-evidence-nav"),pendingClose=el("button","Volver a la gráfica","btn ghost");
 pendingPanel.hidden=true;pendingPanel.id="pilot-pending-chart-panel";pendingTitle.tabIndex=-1;pendingTitle.id="pilot-pending-chart-title";pendingPanel.setAttribute("aria-labelledby",pendingTitle.id);pendingClose.type="button";
 pendingPanel.append(pendingTitle,pendingScope,pendingList,pendingNav,pendingClose);trendPanel.append(pendingPanel);
 let pendingTrigger=null;
 function closePending(restore=false){
  const trigger=pendingTrigger;pendingTrigger=null;pendingPanel.hidden=true;pendingTitle.textContent=pendingScope.textContent="";pendingList.replaceChildren();pendingNav.replaceChildren();
  trendBody.querySelectorAll("[aria-controls=pilot-pending-chart-panel]").forEach(button=>button.setAttribute("aria-expanded","false"));
  if(restore&&trigger?.isConnected)trigger.focus();
 }
 pendingClose.onclick=()=>closePending(true);
 function openPending(bucket,response,scopeAtOpen,trigger){
  if(!valid()||state!=="ready"||lastResult!==response||scope.value!==scopeAtOpen)return;
  if(pendingTrigger?.dataset.bucket===bucket.start){closePending();trigger.focus();return;}
  closePending();pendingTrigger=trigger;
  const allowed=record=>scopeAtOpen==="team"||record.recruiter_user_id===actor.id;
  const entries=response.evidence.pending.filter(({date,record})=>date>=bucket.start&&date<bucket.end&&allowed(record)).sort((a,b)=>Date.parse(a.record.appointment_at)-Date.parse(b.record.appointment_at));
  if(!entries.length){closePending();return;}
  let page=1;const pageSize=8,pages=Math.ceil(entries.length/pageSize);
  for(const b of trendBody.querySelectorAll("[aria-controls=pilot-pending-chart-panel]"))b.setAttribute("aria-expanded",String(b.dataset.bucket===bucket.start));
  const end=dateLabel(appointmentShiftDay(bucket.end,-1));
  pendingTitle.textContent=(entries.length===1?"1 cita sin resultado":entries.length+" citas sin resultado")+" · "+(bucket.start===appointmentShiftDay(bucket.end,-1)?end:dateLabel(bucket.start)+" – "+end);
  pendingScope.textContent=(scopeAtOpen==="mine"?"Mis registros":"Equipo autorizado")+" · Una cita futura no es una inasistencia.";
  pendingPanel.hidden=false;
  const active=record=>valid()&&state==="ready"&&lastResult===response&&scope.value===scopeAtOpen&&pendingTrigger===trigger&&allowed(record);
  function renderPage(){
   pendingList.replaceChildren();pendingNav.replaceChildren();
   for(const {record,date} of entries.slice((page-1)*pageSize,page*pageSize)){
    const item=el("div",null,"pilot-kpi-evidence-row"),info=el("div"),actions=el("div",null,"pilot-home-item-actions"),open=el("button","Abrir expediente","btn ghost");
    const overdue=pilotDirectoryAppointment(record).key==="overdue";
    const localTime=new Date(record.appointment_at).toLocaleTimeString("es-MX",{timeZone:"America/Mexico_City",hour:"numeric",minute:"2-digit"});
    info.append(el("strong",record.full_name||"Sin nombre registrado"),el("small",dateLabel(date)+", "+localTime+" · "+(overdue?"Por confirmar":"Programada")));
    open.type="button";open.onclick=()=>{if(active(record))refresh.onOpen?.(record,scopeAtOpen);};
    if(overdue&&record.recruiter_user_id===actor.id){
     const resolve=el("button","Registrar resultado","btn pilot-result");resolve.type="button";
     resolve.onclick=()=>{if(active(record)&&pilotDirectoryAppointment(record).key==="overdue")refresh.onResolve?.(record);};
     actions.append(resolve);
    }
    actions.append(open);item.append(info,actions);pendingList.append(item);
   }
   if(pages>1){pendingNav.append(el("span","Página "+page+" de "+pages,"small"));for(const [label,offset] of [["Anterior",-1],["Siguiente",1]]){const b=el("button",label,"btn ghost");b.type="button";b.disabled=page+offset<1||page+offset>pages;b.onclick=()=>{if(pendingTrigger!==trigger)return;page+=offset;renderPage();pendingTitle.focus({preventScroll:true});};pendingNav.append(b);}}
  }
  renderPage();pendingTitle.focus();
 }

 function drawEvidence(focus=false){
  const authorized=valid()&&state==="ready"&&lastResult&&selection;
  evidence.hidden=!authorized;for(const [key,{card}] of values)card.setAttribute("aria-expanded",String(Boolean(authorized&&key===selection)));
  evidenceContent.replaceChildren();evidenceNav.replaceChildren();evidencePage.textContent="";evidenceTitle.textContent="";
  if(!authorized)return;
  const selected=selection,scopeAtOpen=scope.value,response=lastResult;
  const entries=[...response.evidence[selected]].sort((a,b)=>b.date.localeCompare(a.date)||pilotDossierRecordKey(a.record).localeCompare(pilotDossierRecordKey(b.record)));
  evidenceTitle.textContent=values.get(selected).label+" · "+entries.length+" registros";
  if(!entries.length){evidenceContent.append(el("p","Sin registros en este periodo.","small"));if(focus)evidenceTitle.focus();return;}
  const size=8,pages=Math.ceil(entries.length/size);detailPage=Math.min(detailPage,pages);
  for(const {record,date} of entries.slice((detailPage-1)*size,detailPage*size)){
   const row=el("div",null,"pilot-kpi-evidence-row"),text=el("div"),open=el("button","Abrir expediente","btn ghost");
   text.append(el("strong",record.full_name||"Sin nombre registrado"),el("small",dateLabel(date)+(selected==="attendanceRate"?" · "+(appointmentStatus(record)==="attended"?"Asistió":"No llegó"):"")));
   open.type="button";
   open.onclick=()=>{if(valid()&&state==="ready"&&lastResult===response&&selection===selected&&scope.value===scopeAtOpen&&(scopeAtOpen==="team"||record.recruiter_user_id===actor.id))refresh.onOpen?.(record,scopeAtOpen);};
   row.append(text,open);evidenceContent.append(row);
  }
  if(pages>1){
   evidencePage.textContent="Página "+detailPage+" de "+pages;
   for(const [label,offset] of [["Anterior",-1],["Siguiente",1]]){const b=el("button",label,"btn ghost");b.type="button";b.disabled=detailPage+offset<1||detailPage+offset>pages;b.onclick=()=>{detailPage+=offset;drawEvidence(true);};evidenceNav.append(b);}
  }
  if(focus)evidenceTitle.focus({preventScroll:true});
 }
 for(const [key,{card}] of values)card.onclick=()=>{selection=selection===key?null:key;detailPage=1;drawEvidence(Boolean(selection));};
 const dateLabel=d=>new Date(d+"T12:00:00Z").toLocaleDateString("es-MX",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});
 const rate=t=>t.attended+t.noShow?100*t.attended/(t.attended+t.noShow):null;
 const formatRate=n=>n===null?"Sin datos":new Intl.NumberFormat("es-MX",{maximumFractionDigits:1}).format(n)+"%";
 const signed=n=>(n>0?"+":"")+new Intl.NumberFormat("es-MX",{maximumFractionDigits:1}).format(n);
 let records=[],state="loading";
 function drawExecutive(){
  if(!valid())return;
  lastResult=null;drawEvidence();closePending();
  for(const {card,value,delta} of values.values()){card.disabled=true;value.textContent="—";delta.textContent="—";}values.get("attendanceRate").detail.textContent="Asistieron ÷ resultados confirmados";meta.textContent="";period.textContent="";trendBody.replaceChildren();situationBody.replaceChildren();
  if(state!=="ready"){message.textContent=state==="error"?"No se pudieron verificar los indicadores. Actualiza para reintentar.":"Consultando indicadores…";return;}
  let data;try{data=pilotExecutiveMetrics(records,actor.id,scope.value,mode.value,monthInput.value);}catch{message.textContent="Selecciona una fecha válida.";return;}
  lastResult=data;for(const {card} of values.values())card.disabled=false;drawEvidence();
  const {range,current:totals,prior,trend,situations,total}=data;
  period.textContent=dateLabel(range.start)+" – "+dateLabel(appointmentShiftDay(range.end,-1))+" · "+(scope.value==="mine"?"Mis registros":"Equipo autorizado");
  for(const [key,{value,delta,detail}] of values){if(key==="attendanceRate"){const a=rate(totals),b=rate(prior);value.textContent=formatRate(a);detail.textContent=a===null?"Sin resultados confirmados":totals.attended+" de "+(totals.attended+totals.noShow)+" con resultado";delta.textContent=a===null||b===null?"Sin comparación":signed(a-b)+" pp vs. anterior";}else{value.textContent=String(totals[key]);delta.textContent=signed(totals[key]-prior[key])+" vs. anterior";}}
  meta.textContent="Pendientes de resultado: "+totals.pending+" · Canceladas: "+totals.cancelled+". Comparación con el periodo "+dateLabel(range.previous)+" – "+dateLabel(appointmentShiftDay(range.start,-1))+".";
  message.textContent="Datos por fecha real del registro. Los periodos en curso incluyen citas futuras; no se presenta como ritmo equivalente.";
  trendTitle.textContent=mode.value==="month"?"Entrevistas por semana":mode.value==="week"?"Entrevistas por día":"Resultados de entrevistas";
  const series=[["attended","Asistieron"],["noShow","No llegaron"],["pending","Sin resultado"],["cancelled","Canceladas"]];
  const largest=Math.max(1,...trend.map(t=>t.scheduled));
  const legend=el("div",null,"pilot-chart-legend");for(const [key,label] of series){const entry=el("span",label);entry.dataset.series=key;legend.append(entry);}
  trendBody.append(legend);
  const highest=trend.reduce((pick,bucket)=>bucket.pending>(pick?.pending??0)?bucket:pick,null);
  if(highest){
   const label=mode.value==="month"?"Semana con más citas sin resultado":mode.value==="week"?"Día con más citas sin resultado":"Citas sin resultado";
   trendBody.append(el("p",label+": "+highest.pending+" de "+highest.scheduled+" · "+dateLabel(highest.start)+(highest.start===appointmentShiftDay(highest.end,-1)?"":" a "+dateLabel(appointmentShiftDay(highest.end,-1))),"pilot-chart-insight"));
  }
  const scopeAtPlot=scope.value,today=appointmentLocalDay(new Date());
  const plot=el("div",null,"pilot-outcome-plot");
  for(const t of trend){
   const last=appointmentShiftDay(t.end,-1),short=d=>new Date(d+"T12:00:00Z").toLocaleDateString("es-MX",{day:"numeric",month:"short",timeZone:"UTC"});
   const group=el("div",null,"pilot-trend-group pilot-outcome"),rangeText=t.start===last?short(t.start):short(t.start)+" – "+short(last);
   const futureEmpty=t.start>today&&!t.scheduled;
   if(futureEmpty)group.classList.add("pilot-outcome-future");
   const description=futureEmpty?(mode.value==="month"?"Semana futura sin citas programadas":"Fecha futura sin citas programadas"):series.map(([key,label])=>label+": "+t[key]).join(" · ");
   const bar=el("div",null,"pilot-outcome-bar"),track=el("div",null,"pilot-outcome-track");
   function bindPending(button,label){
    button.type="button";button.dataset.bucket=t.start;button.setAttribute("aria-controls",pendingPanel.id);button.setAttribute("aria-expanded","false");button.setAttribute("aria-label",label+" · "+rangeText);
    button.onclick=()=>openPending(t,data,scopeAtPlot,button);
   }
   for(const [key,label] of series){
    if(!t[key])continue;
    const segment=el(key==="pending"?"button":"span");segment.dataset.series=key;segment.style.width=(t[key]/largest*100)+"%";segment.title=label+": "+t[key];
    if(key==="pending")bindPending(segment,"Abrir tramo ámbar: "+t[key]+" sin resultado");else segment.setAttribute("aria-hidden","true");
    track.append(segment);
   }
   bar.append(track);group.append(el("strong",rangeText),bar,el("span",t.scheduled+(t.scheduled===1?" cita":" citas"),"pilot-outcome-total"));
   group.append(el("small",description,"pilot-outcome-counts"));
   if(t.pending){const open=el("button","Ver "+t.pending+" sin resultado","btn ghost pilot-outcome-open");bindPending(open,open.textContent);group.append(open);}
   plot.append(group);
  }
  if(!totals.scheduled)trendBody.append(el("p","No hay citas registradas en este periodo.","small"));
  trendBody.append(plot);
  for(const [key,label] of [["unreviewed","Sin valoración"],["viable","Viables"],["notviable","No viables"],["hired","Contratados"],["departure","Bajas"]]){const row=el("div",null,"pilot-situation-row"),track=el("div",null,"pilot-situation-track"),fill=el("span");fill.dataset.situation=key;fill.style.width=(total?situations[key]*100/total:0)+"%";track.append(fill);row.append(el("span",label),el("strong",String(situations[key])),track);situationBody.append(row);}
 }
 function refresh(){if(valid())refresh.onRefresh?.();}
 refresh.setRecords=(next,nextState)=>{records=next;state=nextState;reload.disabled=state==="loading";drawExecutive();};
 refresh.setScope=value=>{if(scope.value!==value){selection=null;detailPage=1;}scope.value=value;drawExecutive();};
 refresh.scope=()=>scope.value;
 refresh.closePending=closePending;
 monthInput.onchange=mode.onchange=()=>{selection=null;detailPage=1;drawExecutive();};scope.onchange=()=>{selection=null;detailPage=1;drawExecutive();refresh.onScope?.(scope.value);};reload.onclick=refresh;drawExecutive();return refresh;
}
// ATS: show only explicit recorded facts, without inferring CRM stages.
function pilotDirectoryStatus(r){
 const norm=value=>String(value??"").trim().normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase();
 if(norm(r.departure)==="SI")return {key:"departure",label:"Baja registrada"};
 if(norm(r.hired)==="SI")return {key:"hired",label:"Contratación registrada"};
 if(norm(r.viable)==="SI")return {key:"viable",label:"Viable · valoración humana"};
 if(norm(r.viable)==="NO")return {key:"notviable",label:"No viable · valoración humana"};
 return {key:"unreviewed",label:"Sin valoración registrada"};
}
function pilotDirectoryAppointment(r,now=Date.now()){
 const timestamp=Date.parse(r.appointment_at);
 if(!Number.isFinite(timestamp))return {key:"none",label:"Sin cita registrada",action:"Revisar expediente"};
 const state=appointmentStatus(r);
 if(state==="attended")return {key:"attended",label:"Asistencia confirmada",action:"Revisar resultado"};
 if(state==="no_show")return {key:"no_show",label:"Inasistencia confirmada",action:"Revisar seguimiento"};
 if(state==="cancelled")return {key:"cancelled",label:"Cancelada",action:"Revisar expediente"};
 if(timestamp<now)return {key:"overdue",label:"Resultado pendiente",action:"Confirmar resultado"};
 return {key:"scheduled",label:"Cita programada",action:"Ver cita"};
}
// ATS work center: only recorded facts, counted as source records.
function pilotWorkQueues(records,actor,scope="team",now=Date.now()){
 const today=appointmentLocalDay(now),end=appointmentShiftDay(today,7),recent=appointmentShiftDay(today,-6);
 const visible=records.filter(r=>scope!=="mine"||r.recruiter_user_id===actor),queues={overdue:[],today:[],upcoming:[],noShow:[],unreviewed:[]};
 for(const r of visible){
  const key=pilotDirectoryAppointment(r,now).key,day=appointmentLocalDay(r.appointment_at);
  if(key==="overdue")queues.overdue.push(r);
  if(key==="scheduled"&&day===today)queues.today.push(r);
  if(key==="scheduled"&&day>today&&day<=end)queues.upcoming.push(r);
  if(key==="no_show"&&day>=recent&&day<=today)queues.noShow.push(r);
  if(pilotDirectoryStatus(r).key==="unreviewed")queues.unreviewed.push(r);
 }
 const byDate=(a,b)=>Date.parse(a.appointment_at)-Date.parse(b.appointment_at)||pilotDossierRecordKey(a).localeCompare(pilotDossierRecordKey(b));
 for(const k of ["overdue","today","upcoming"])queues[k].sort(byDate);
 queues.noShow.sort((a,b)=>byDate(b,a));queues.unreviewed.sort((a,b)=>String(b.work_date||b.week_start).localeCompare(String(a.work_date||a.week_start))||pilotDossierRecordKey(a).localeCompare(pilotDossierRecordKey(b)));
 return {queues,today,total:visible.length};
}
// Phase 2A: candidate review. Phone matches are suggestions, never identity links.
function pilotDossierRecordKey(r){return JSON.stringify([r.week_start,r.source_sheet,r.source_row]);}
function pilotDossierPhone(value){
 const digits=String(value??"").replace(/\D/g,"");
 const key=/^(?:52|521)\d{10}$/.test(digits)?digits.slice(-10):digits;
 return /^[1-9]\d{9}$/.test(key)&&!/^([0-9])\1{9}$/.test(key)?key:"";
}
function pilotDossierMatches(record,records){
 const key=pilotDossierPhone(record.phone),origin=pilotDossierRecordKey(record);
 if(!key)return [];
 return records.filter(r=>pilotDossierRecordKey(r)!==origin&&pilotDossierPhone(r.phone)===key).sort((a,b)=>String(b.work_date||b.week_start).localeCompare(String(a.work_date||a.week_start))||pilotDossierRecordKey(a).localeCompare(pilotDossierRecordKey(b)));
}
function pilotIdentityGeneration(r){return JSON.stringify([r.week_start,r.source_sheet,r.source_row,r.imported_at]);}
function pilotIdentityEndpoint(link,prefix){return JSON.stringify([link[prefix+"_week"],link[prefix+"_sheet"],link[prefix+"_row"],link[prefix+"_imported_at"]]);}
function pilotIdentityCompare(a,b){
 if(a.week_start!==b.week_start)return a.week_start<b.week_start?-1:1;
 const x=Array.from(a.source_sheet),y=Array.from(b.source_sheet);
 for(let i=0;i<Math.min(x.length,y.length);i++){const d=x[i].codePointAt(0)-y[i].codePointAt(0);if(d)return d;}
 return x.length-y.length||a.source_row-b.source_row;
}
function pilotIdentityPair(a,b,workspace){
 if(!workspace||!a.imported_at||!b.imported_at||!pilotDossierPhone(a.phone)||pilotDossierPhone(a.phone)!==pilotDossierPhone(b.phone)||!pilotIdentityCompare(a,b))return null;
 if(pilotIdentityCompare(a,b)>0)[a,b]=[b,a];
 return {workspace_id:workspace,a_week:a.week_start,a_sheet:a.source_sheet,a_row:a.source_row,a_imported_at:a.imported_at,b_week:b.week_start,b_sheet:b.source_sheet,b_row:b.source_row,b_imported_at:b.imported_at};
}
// The display groups are derived from active confirmed links, never from names or phones.
// A component may change following revocation; its key is not a permanent candidate ID.
function pilotIdentityGroups(records,links){
 const byKey=new Map(),parent=new Map();
 for(const r of records){const key=pilotIdentityGeneration(r);if(byKey.has(key))throw Error("duplicate source snapshot");byKey.set(key,r);parent.set(key,key);}
 const find=key=>{let root=key;while(parent.get(root)!==root)root=parent.get(root);while(key!==root){const next=parent.get(key);parent.set(key,root);key=next;}return root;};
 for(const link of links){
  if(link.revoked_at)continue;
  const a=pilotIdentityEndpoint(link,"a"),b=pilotIdentityEndpoint(link,"b");
  if(a===b||!byKey.has(a)||!byKey.has(b))continue;
  const ra=find(a),rb=find(b);if(ra!==rb)parent.set(ra<rb?rb:ra,ra<rb?ra:rb);
 }
 const groups=new Map();
 for(const [key,record] of byKey){const root=find(key);if(!groups.has(root))groups.set(root,[]);groups.get(root).push(record);}
 return Array.from(groups,([key,members])=>({key,members:members.sort((a,b)=>String(b.work_date||b.week_start).localeCompare(String(a.work_date||a.week_start))||pilotIdentityCompare(a,b))}));
}
function pilotIdentityGroupFilter(groups,matchingRecords){
 const matches=new Set(matchingRecords.map(pilotIdentityGeneration));
 return groups.map(group=>({...group,matched:group.members.filter(r=>matches.has(pilotIdentityGeneration(r)))})).filter(group=>group.matched.length);
}
function pilotMessengerRecent(payload,actor){
 if(!actor||!Array.isArray(payload)||payload.some(x=>!x||x.assigned_user_id!==actor||typeof x.id!=="string"||!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(x.id)))return null;
 const seen=new Set();
 return [...payload].sort((a,b)=>(Date.parse(b.last_message_at)||0)-(Date.parse(a.last_message_at)||0)||a.id.localeCompare(b.id))
  .filter(x=>{if(seen.has(x.id))return false;seen.add(x.id);return true;}).slice(0,3)
  .map(x=>({id:x.id,name:typeof x.display_name==="string"?x.display_name.trim().slice(0,100)||"Contacto de Facebook":"Contacto de Facebook",
    excerpt:typeof x.last_message_preview==="string"?x.last_message_preview.trim().slice(0,100):"",
    when:typeof x.last_message_at==="string"&&Number.isFinite(Date.parse(x.last_message_at))?x.last_message_at:null}));
}
async function mountTeamPilot(actor,profile){
 canLoad=false;user=actor;staffRole=null;authScreen(true);$("auth-screen").classList.add("hide");$("signout").classList.remove("hide");$("signed").textContent=actor.email||"";
 const el=(tag,t,cls)=>{const n=document.createElement(tag);if(t!=null)n.textContent=String(t);if(cls)n.className=cls;return n;};
 const root=el("main",null,"workspace");root.id="cl360-team-pilot";$("dashboard").before(root);
 const sidebar=el("aside",null,"app-sidebar"),main=el("div",null,"app-main"),top=el("div",null,"app-toolbar"),content=el("div",null,"app-content");
 root.append(sidebar,main);main.append(top,content);
 const brand=el("div",null,"side-logo"),logo=el("img"),brandText=el("div");logo.src=new window.URL("../assets/logo-oficial.svg",document.baseURI).href;logo.alt="";
 brandText.append(el("b","Conexión 360"),el("small","Gestión de reclutamiento"));brand.append(logo,brandText);
 const menu=el("nav",null,"pilot-sidebar-nav");menu.setAttribute("aria-label","Módulos del equipo");
 const section=(label,id)=>{const group=el("div",null,"pilot-sidebar-group"),title=el("div",label,"nav-subtitle"),links=el("div",null,"app-menu");title.id=id;group.setAttribute("role","group");group.setAttribute("aria-labelledby",id);group.append(title,links);menu.append(group);return links;};
 const operations=section("Operación","pilot-operation-label"),analysis=section("Análisis","pilot-analysis-label"),settings=section("Configuración","pilot-settings-label");
 const profileName=String(profile.display_name||"").trim()||"Mi cuenta",initials=profileName.match(/\p{L}[^\s]*/gu)?.slice(0,2).map(word=>Array.from(word)[0]).join("").toLocaleUpperCase("es-MX")||"CL";
 const foot=el("div",null,"sidebar-foot"),identity=el("div",null,"pilot-nav-identity"),badge=el("span",initials,"user-dot");badge.setAttribute("aria-hidden","true");
 identity.append(el("b",profileName),el("small","Equipo de reclutamiento"));foot.append(badge,identity);sidebar.append(brand,menu,foot);
 const heading=el("div");heading.append(el("p","CONEXIÓN LABORAL 360","eyebrow"),el("h1","Gestión de candidatos"));top.append(heading);
 const symbolURL=new window.URL("../assets/icons/reclutamiento.svg?v=2",document.baseURI).href;
 const icon=key=>{
  const svg=document.createElementNS("http://www.w3.org/2000/svg","svg"),use=document.createElementNS(svg.namespaceURI,"use");
  for(const [name,value] of [["class","pilot-nav-icon"],["viewBox","0 0 24 24"],["width","20"],["height","20"],["fill","none"],["stroke","currentColor"],["stroke-width","1.75"],["stroke-linecap","round"],["stroke-linejoin","round"],["aria-hidden","true"],["focusable","false"]])svg.setAttribute(name,value);
  use.setAttribute("href",symbolURL+"#"+key);svg.append(use);return svg;
 };
 const navButton=(label,key)=>{const button=el("button",null,"nav-item");button.type="button";button.append(icon(key),el("span",label));return button;};
 const valid=()=>root.isConnected&&user?.id===actor.id&&!canLoad;
 top.append(el("p",profile.display_name+" · Equipo de Astrid","small"));
 const exit=el("button","Cerrar sesión","btn ghost");exit.type="button";exit.id="team-pilot-signout";exit.addEventListener("click",()=> $("signout").click());top.append(exit);
 const status=el("p","Consultando expedientes del equipo…"),search=el("input",null,"field"),list=el("div"),nav=el("div"),prev=el("button","‹ Anterior","btn ghost"),next=el("button","Siguiente ›","btn ghost"),pageLabel=el("span",null,"small"),refresh=el("button","Actualizar","btn ghost");search.type="search";search.placeholder="Buscar nombre, teléfono, zona o reclutador";search.setAttribute("aria-label","Buscar candidato");nav.style.cssText="display:flex;gap:8px;align-items:center;justify-content:space-between;margin-top:12px";prev.type=next.type=refresh.type="button";nav.append(prev,pageLabel,next);const tabs=el("div",null,"pilot-legacy-tabs"),dossierArea=el("section");tabs.style.cssText="display:flex;flex-wrap:wrap;gap:8px;margin:14px 0";content.append(tabs,dossierArea);dossierArea.className="panel";const ownerFilter=el("select",null,"field"),weekFilter=el("select",null,"field");ownerFilter.setAttribute("aria-label","Filtrar por responsable");weekFilter.setAttribute("aria-label","Filtrar por semana de origen");const situationFilter=el("select",null,"field"),appointmentFilter=el("select",null,"field");
 situationFilter.setAttribute("aria-label","Filtrar por situación registrada");appointmentFilter.setAttribute("aria-label","Filtrar por estado de cita");
 const options=(select,items)=>{for(const [value,label] of items){const o=el("option",label);o.value=value;select.append(o);}};
 options(ownerFilter,[["","Equipo autorizado"],[actor.id,"Mis registros"]]);
 options(situationFilter,[["","Todas las situaciones"],["hired","Contratación registrada"],["departure","Baja registrada"],["viable","Viable · valoración humana"],["notviable","No viable · valoración humana"],["unreviewed","Sin valoración registrada"]]);
 options(appointmentFilter,[["","Todas las citas"],["scheduled","Programadas"],["overdue","Resultado pendiente"],["attended","Asistencias confirmadas"],["no_show","Inasistencias confirmadas"],["cancelled","Canceladas"],["none","Sin cita registrada"]]);
 const filters=el("div",null,"ats-filters");const labeled=(label,control)=>{const field=el("label",label);field.append(control);return field;};filters.append(labeled("Semana de origen",weekFilter),labeled("Situación",situationFilter),labeled("Cita",appointmentFilter));
 const dirHead=el("div",null,"ats-dir-head"),dirCopy=el("div"),dirActions=el("div",null,"ats-home-controls ats-review-actions"),dirCreate=el("button","＋ Nuevo candidato","btn"),dirReview=el("button","Revisar fichas vinculadas","btn ghost");dirReview.type="button";dirReview.onclick=()=>showDossiers(true);dirCreate.type="button";dirCreate.onclick=()=>showWeekly(null,"people",true,null,true);dirCopy.append(el("p","GESTIÓN DE RECLUTAMIENTO","ats-directory-kicker"),el("h2","Directorio de candidatos"),el("p","Encuentra un expediente o elige qué atender primero.","small"));dirActions.append(dirCreate,dirReview,refresh);dirHead.append(dirCopy,dirActions);
 status.setAttribute("role","status");status.className="ats-result";list.className="ats-directory-list";nav.classList.add("ats-directory-pages");
 const viewMode=el("select",null,"field"),viewMessage=el("p","Consultando disponibilidad de agrupaciones…","small"),sortMode=el("select",null,"field");viewMode.setAttribute("aria-label","Vista de candidatos");options(viewMode,[["records","Registros de origen"],["groups","Expedientes agrupados"],["review","Mis grupos vinculados · revisar"]]);sortMode.setAttribute("aria-label","Orden de candidatos");options(sortMode,[["alpha","Alfabético"],["attention","Por atender"]]);
 viewMode.disabled=true;viewMessage.setAttribute("role","status");const viewBar=el("div",null,"ats-viewbar"),toolbar=el("div",null,"ats-directory-toolbar"),advanced=el("details",null,"ats-directory-advanced"),filterSummary=el("summary","Filtros");advanced.append(filterSummary,filters);
 toolbar.append(labeled("Buscar",search),labeled("Responsable",ownerFilter),labeled("Vista",viewMode),labeled("Orden",sortMode),advanced);
 const quick=el("div",null,"ats-directory-quick");quick.setAttribute("role","group");quick.setAttribute("aria-label","Filtros rápidos");quick.hidden=true;
 const quickFilters=[["Resultado pendiente","overdue","","Citas vencidas"],["Sin valoración","","unreviewed","Revisión pendiente"],["Citas programadas","scheduled","","Agenda activa"],["Todos","","","Registros en este alcance"]];
 for(const [label,appt,state,hint] of quickFilters){
  const button=el("button",null,"ats-directory-priority"),count=el("strong","—","ats-directory-count"),description=el("small",hint);
  count.id="pilot-directory-count-"+(appt||state||"all");description.id="pilot-directory-filter-"+(appt||state||"all");
  button.type="button";button.setAttribute("aria-label",label);button.setAttribute("aria-describedby",count.id+" "+description.id);
  button.dataset.appt=appt;button.dataset.state=state;button.dataset.priority=appt||state||"all";
  button.append(el("span",label),count,description);button.onclick=()=>{appointmentFilter.value=appt;situationFilter.value=state;page=1;draw();};quick.append(button);
 }
 const resultsBar=el("div",null,"ats-directory-results"),clearFilters=el("button","Limpiar filtros","btn ghost");
 clearFilters.type="button";clearFilters.hidden=true;clearFilters.onclick=()=>{search.value=weekFilter.value=situationFilter.value=appointmentFilter.value="";page=1;draw();search.focus();};
 resultsBar.append(status,clearFilters);
 viewBar.append(toolbar,viewMessage);dossierArea.append(dirHead,quick,viewBar,resultsBar,list,nav);dossierArea.classList.add("ats-directory");
 const candidatePanel=el("section",null,"panel ats-dossier"),drawer=el("dialog",null,"ats-dossier-drawer");drawer.setAttribute("aria-labelledby","pilot-dossier-title");candidatePanel.id="pilot-candidate-dossier";candidatePanel.hidden=true;content.append(candidatePanel,drawer);
 let drawerFocus=null,linksChanged=false;
 function closeDirectoryDrawer(restore=true){if(!drawer.open)return;candidatePanel.hidden=true;candidatePanel.replaceChildren();drawer.close();content.append(candidatePanel);if(restore){if(drawerFocus?.isConnected)drawerFocus.focus({preventScroll:true});else search.focus({preventScroll:true});if(linksChanged)void readDirectoryGroups(version,viewMode.value);}drawerFocus=null;linksChanged=false;}
 drawer.addEventListener("cancel",e=>{e.preventDefault();closeDirectoryDrawer();});
 const weeklyPanel=el("section",null,"app-view");weeklyPanel.id="pilot-weekly-work";content.append(weeklyPanel);const refreshMonth=mountRecruiterMonth(root,content,actor,valid);
 const reportTabsHost=el("div",null,"pilot-report-tabs-host");reportTabsHost.hidden=true;content.prepend(reportTabsHost);
 const homePanel=el("section",null,"panel ats-home");homePanel.id="pilot-work-center";homePanel.hidden=true;content.append(homePanel);root.querySelector("#pilot-month-kpis").after(homePanel);
 const homeTab=el("button","Inicio","btn"),sideHome=navButton("Inicio","inicio");
 const homeScope=el("select",null,"field"),homeReload=el("button","Actualizar","btn ghost"),homeStatus=el("p",null,"small"),homeCards=el("div",null,"ats-home-cards"),homeList=el("div",null,"ats-home-list"),homeTitle=el("h3"),homePager=el("div",null,"ats-home-pager");
 homeCards.setAttribute("role","group");homeCards.setAttribute("aria-label","Prioridades de seguimiento");
 homeScope.setAttribute("aria-label","Responsable del centro de trabajo");options(homeScope,[["mine","Mis registros"],["team","Equipo autorizado"]]);homeScope.value=refreshMonth.scope();homeStatus.setAttribute("role","status");homeReload.type=homeTab.type=sideHome.type="button";
 const topPriority=el("button",null,"pilot-top-priority");topPriority.type="button";topPriority.hidden=true;
 const homeHead=el("div",null,"ats-dir-head"),homeCopy=el("div"),homeControls=el("div",null,"ats-home-controls");homeCopy.append(el("p","OPERACIÓN DE RECLUTAMIENTO","ats-directory-kicker"),el("h2","Qué requiere seguimiento"),el("p","Elige una prioridad y continúa en la cita o el expediente, sin buscarlo de nuevo.","small"));homeControls.append(homeScope,homeReload);homeHead.append(homeCopy,homeControls);
 const homeColumns=el("div",null,"pilot-home-columns"),homePrimary=el("div",null,"pilot-home-primary"),homeAside=el("aside",null,"pilot-home-aside"),agendaSummary=el("div",null,"pilot-agenda-summary"),agendaRows=el("div",null,"pilot-agenda-rows"),agendaLink=el("button","Abrir calendario","btn ghost");
 agendaSummary.classList.add("pilot-compact-agenda");agendaLink.type="button";agendaSummary.append(el("h3","Próximas entrevistas"),el("p","Hoy y próximos 7 días · hora CDMX","small"),agendaRows,agendaLink);
 const homeSectionHead=el("header",null,"pilot-action-head"),homeHeading=el("div"),scopeSummary=el("p",null,"pilot-scope-summary");homeHeading.append(homeTitle,scopeSummary);homeSectionHead.append(homeHeading,topPriority);
 const inboxSummary=el("section",null,"pilot-agenda-summary pilot-messenger-summary");inboxSummary.id="pilot-messenger-home";inboxSummary.hidden=true;
 const inboxTitle=el("h3","Mis mensajes de Messenger");inboxTitle.id="pilot-messenger-title";inboxSummary.setAttribute("aria-labelledby",inboxTitle.id);
 const inboxState=el("p",null,"small"),inboxRecent=el("div",null,"pilot-messenger-recent"),inboxLink=el("a","Abrir mis conversaciones","btn ghost");
 const inboxURL=id=>{const url=new window.URL("../mensajes/?vista=personal",document.baseURI);if(id)url.searchParams.set("conversation",id);return url.href;};
 inboxState.setAttribute("role","status");inboxState.setAttribute("aria-live","polite");inboxLink.href=inboxURL();
 inboxSummary.append(inboxTitle,el("p","Actividad reciente de tus conversaciones asignadas.","small"),inboxState,inboxRecent,inboxLink);
 const connectionsPanel=el("section",null,"pilot-connections");connectionsPanel.hidden=true;content.append(connectionsPanel);
 const connectionsHead=el("header",null,"panel pilot-connections-head"),connectionsCopy=el("div"),connectionRefresh=el("button","Verificar mi cuenta","btn ghost");
 connectionRefresh.type="button";
 connectionsCopy.append(el("p","CUENTAS Y CANALES","eyebrow"),el("h2","Centro de conexiones"),el("p","Tu cuenta de acceso es personal. Las páginas y números de atención pertenecen al equipo que los autoriza.","small"));connectionsHead.append(connectionsCopy,connectionRefresh);connectionsPanel.append(connectionsHead);
 const connectionGroup=(title,description,id)=>{
  const section=el("section",null,"pilot-connection-group"),heading=el("h3",title),grid=el("div",null,"pilot-connection-grid");
  heading.id=id;section.setAttribute("aria-labelledby",id);section.append(heading,el("p",description,"small"),grid);connectionsPanel.append(section);return grid;
 };
 const mine=connectionGroup("Mi cuenta","Solo tu identidad. Iniciar sesión con Google no da acceso al calendario ni al correo.","pilot-connection-mine");
 const channels=connectionGroup("Herramientas disponibles","Usa tu agenda interna y la bandeja de Messenger con la misma sesión de CL360.","pilot-connection-channels");
 const upcoming=connectionGroup("Por habilitar","Son conexiones independientes. No se han autorizado desde este panel.","pilot-connection-upcoming");
 const connectionCard=(parent,title,description,state,tone)=>{
  const card=el("article",null,"panel pilot-connection-card"),header=el("div",null,"pilot-connection-card-head"),badge=el("span",state,"pilot-connection-state"),details=el("p",description,"small");
  badge.dataset.tone=tone;header.append(el("h4",title),badge);card.append(header,details);parent.append(card);return {card,badge,details};
 };
 const googleAccess=connectionCard(mine,"Google · inicio de sesión","Consulta si Google ya está asociado a tu cuenta de Conexión 360.","Por verificar","neutral");
 googleAccess.details.setAttribute("role","status");
 const ownAgenda=connectionCard(channels,"Agenda de CL360","Consulta tus entrevistas y resultados sin sincronizar un calendario externo.","Agenda interna","available");
 const agendaAction=el("button","Abrir mi agenda","btn ghost");agendaAction.type="button";agendaAction.onclick=()=>showWeekly(null,"agenda",true);ownAgenda.card.append(agendaAction);
 connectionCard(upcoming,"Google Calendar","La agenda interna sigue disponible mientras se prepara la sincronización.","En pausa","neutral");
 const messengerConnection=connectionCard(channels,"Meta · Messenger","Puedes abrir tu bandeja personal. Para sumar otra página de Facebook Business se requiere autorización de su administrador.","Bandeja personal","available");
 const messengerActions=el("div",null,"pilot-connection-actions"),messengerAction=el("a","Abrir mis conversaciones","btn ghost"),messengerCheck=el("button","Verificar bandeja","btn ghost");
 messengerAction.href=inboxURL();messengerCheck.type="button";messengerConnection.details.setAttribute("role","status");
 messengerActions.append(messengerAction,messengerCheck);messengerConnection.card.append(messengerActions);
 let messengerCheckVersion=0;
 const paintMessenger=(state,tone,body)=>{messengerConnection.badge.textContent=state;messengerConnection.badge.dataset.tone=tone;messengerConnection.details.textContent=body;};
 messengerCheck.onclick=async()=>{
  if(!valid()||connectionsPanel.hidden||messengerCheck.disabled)return;
  const check=++messengerCheckVersion;messengerCheck.disabled=true;
  const current=()=>check===messengerCheckVersion&&valid()&&!connectionsPanel.hidden;
  paintMessenger("Verificando…","neutral","Consultando el acceso a tu bandeja personal.");
  try{
   const identity=await db.auth.getUser();
   if(!current())return;
   if(identity.error||identity.data?.user?.id!==actor.id)throw Error("identity unavailable");
   const {data,error}=await db.rpc("cl360_messenger_my_inbox",{p_conversation:null});
   if(!current())return;
   const rows=error?null:pilotMessengerRecent(data,actor.id);
   if(rows===null)throw Error("inbox unavailable");
   if(rows.length)paintMessenger("Bandeja consultada","available","Hay conversaciones asignadas a tu cuenta. Abre tu bandeja para revisarlas.");
   else paintMessenger("Sin conversaciones asignadas","neutral","La consulta respondió correctamente. Por ahora no tienes conversaciones de Messenger asignadas.");
  }catch{if(current())paintMessenger("Bandeja no verificada","warning","No se pudo verificar el acceso. Reintenta. No se cambió la conexión de Meta.");}
  finally{if(current())messengerCheck.disabled=false;}
 };
 connectionCard(upcoming,"WhatsApp Business","Esta pantalla no mueve ni sustituye ningún número existente.","Pendiente de habilitar","neutral");
 connectionCard(upcoming,"Instagram profesional","La cuenta profesional del negocio requiere una autorización independiente.","Pendiente de habilitar","neutral");
 let connectionCheck=0;
 async function verifyConnectionIdentity(){
  if(!valid()||connectionsPanel.hidden)return;
  const check=++connectionCheck;connectionRefresh.disabled=true;
  const current=()=>check===connectionCheck&&valid()&&!connectionsPanel.hidden;
  const paint=(state,tone,body)=>{googleAccess.badge.textContent=state;googleAccess.badge.dataset.tone=tone;googleAccess.details.textContent=body;};
  paint("Verificando…","neutral","Consultando la identidad de esta sesión.");
  try{
   const {data,error}=await db.auth.getUser();
   if(!current())return;
   if(error||data?.user?.id!==actor.id||!Array.isArray(data.user.identities))throw Error("identity unavailable");
   if(data.user.identities.some(identity=>identity?.provider==="google"))paint("Vinculado para entrar","available","Google está asociado a tu inicio de sesión. Calendar y Gmail no están conectados por este permiso.");
   else paint("Sin vínculo de acceso","neutral","Si tu empresa ya autorizó tu correo de Google para CL360, usa «Continuar con Google» en la pantalla de acceso con ese mismo correo. No desconectes tu método actual.");
  }catch{if(current())paint("No se pudo verificar","warning","Reintenta la verificación. No se cambió tu sesión ni tu cuenta.");}
  finally{if(current())connectionRefresh.disabled=false;}
 }
 connectionRefresh.onclick=()=>void verifyConnectionIdentity();
 const followLinks=el("section",null,"pilot-agenda-summary pilot-follow-links");followLinks.hidden=true;
 const followChat=el("a","Abrir mis conversaciones","btn ghost");followChat.href=inboxURL();
 followLinks.append(el("h3","Mensajes de seguimiento"),el("p","Consulta los chats que Andy te derivó en tu bandeja personal.","small"),followChat);
 homeAside.append(inboxSummary,agendaSummary,followLinks);homePrimary.append(homeSectionHead,homeList,homePager);homeColumns.append(homePrimary,homeAside);homePanel.append(homeHead,homeStatus,homeCards,homeColumns);
 let inboxRun=0,inboxReading=false;
 async function loadHomeMessenger(){
  if(!valid()||homePanel.hidden||inboxSummary.hidden||inboxReading)return;
  const request=++inboxRun;inboxReading=true;
  if(!inboxRecent.childElementCount&&!inboxState.textContent)inboxState.textContent="Consultando tus mensajes…";
  try{
   const {data,error}=await db.rpc("cl360_messenger_my_inbox",{p_conversation:null});
   if(request!==inboxRun||!valid()||homePanel.hidden||inboxSummary.hidden)return;
   const rows=error?null:pilotMessengerRecent(data,actor.id);
   inboxRecent.replaceChildren();
   if(rows===null){inboxState.textContent="No se pudieron consultar tus mensajes. Actualiza para reintentar.";return;}
   if(!rows.length){inboxState.textContent="Aún no tienes conversaciones de Messenger asignadas.";return;}
   inboxState.textContent="";
   for(const row of rows){
    const item=el("a",null,"pilot-messenger-entry");item.href=inboxURL(row.id);
    item.append(el("strong",row.name));
    if(row.excerpt)item.append(el("span",row.excerpt));
    if(row.when)item.append(el("small",new Date(row.when).toLocaleString("es-MX",{timeZone:"America/Mexico_City",day:"numeric",month:"short",hour:"numeric",minute:"2-digit"})));
    inboxRecent.append(item);
   }
  }catch{if(request===inboxRun&&valid()&&!homePanel.hidden&&!inboxSummary.hidden){inboxRecent.replaceChildren();inboxState.textContent="No se pudieron consultar tus mensajes. Actualiza para reintentar.";}}
  finally{if(request===inboxRun)inboxReading=false;}
 }
 const inboxTimer=window.setInterval(()=>{if(!valid()){window.clearInterval(inboxTimer);return;}if(document.visibilityState==="visible")void loadHomeMessenger();},45000);
 const showScopedWeekly=tab=>showWeekly(null,tab,homeScope.value==="mine");
 agendaLink.onclick=()=>showScopedWeekly("agenda");
 let homeKey="overdue",homePage=1;
 const homeMeta=[["overdue","Resultado pendiente","Citas vencidas sin confirmar"],["today","Por atender hoy","Citas futuras de hoy"],["upcoming","Próximas citas","Siguientes 7 días"],["noShow","Inasistencias","Últimos 7 días, confirmadas"],["unreviewed","Sin valoración","Registros sin valoración humana"]];
 function drawHome(){
  if(!valid()||homePanel.hidden)return;homeCards.replaceChildren();homeList.replaceChildren();homePager.replaceChildren();homeTitle.textContent="";agendaRows.replaceChildren();topPriority.hidden=true;topPriority.textContent="";agendaSummary.classList.remove("pilot-agenda-empty");agendaRows.append(el("p",loadState==="error"?"Agenda no disponible.":"Consultando agenda…","small"));
  if(loadState!=="ready"){homeStatus.textContent=loadState==="error"?"No se pudo consultar la información. Actualiza para reintentar.":"Consultando registros autorizados…";if(root.dataset.pilotView==="home")homeList.append(el("p",homeStatus.textContent,"small"));return;}
  const data=pilotWorkQueues(rows,actor.id,homeScope.value),compact=root.dataset.pilotView==="home";agendaRows.replaceChildren();
  const urgent=[...new Set([...data.queues.overdue,...data.queues.unreviewed])];const pending=data.queues.overdue.length;
  topPriority.hidden=!compact||!urgent.length;topPriority.textContent=pending?pending+(pending===1?" resultado por confirmar":" resultados por confirmar"):"Ver expedientes sin valoración";
  topPriority.setAttribute("aria-label",pending?"Ver "+pending+(pending===1?" resultado por confirmar":" resultados por confirmar"):"Ver expedientes sin valoración");
   topPriority.onclick=()=>showHome("follow",pending?"overdue":"unreviewed");
  const items=compact?urgent:data.queues[homeKey],max=Math.max(1,Math.ceil(items.length/6));homePage=Math.min(max,Math.max(1,homePage));
  homeStatus.textContent=new Date(data.today+"T12:00:00Z").toLocaleDateString("es-MX",{weekday:"long",day:"numeric",month:"long",year:"numeric",timeZone:"America/Mexico_City"})+" · "+data.total+" registros autorizados. Las bandejas pueden coincidir; no cuentan personas únicas.";
  if(!compact)for(const [key,label,detail] of homeMeta){const card=el("button",null,"ats-home-card");card.type="button";card.dataset.queue=key;card.setAttribute("aria-pressed",String(key===homeKey));card.append(el("strong",String(data.queues[key].length)),el("span",label),el("small",detail));card.onclick=()=>{homeKey=key;homePage=1;drawHome();homeCards.querySelector('[data-queue="'+key+'"]')?.focus();};homeCards.append(card);}
  const nextAppointments=[...data.queues.today,...data.queues.upcoming].sort((a,b)=>Date.parse(a.appointment_at)-Date.parse(b.appointment_at));
  if(!nextAppointments.length){agendaSummary.classList.add("pilot-agenda-empty");agendaRows.append(el("p","Sin próximas citas registradas.","small"));}else for(const r of nextAppointments.slice(0,3)){const entry=el("button",null,"pilot-agenda-entry");entry.type="button";entry.append(el("strong",new Date(r.appointment_at).toLocaleString("es-MX",{timeZone:"America/Mexico_City",day:"numeric",month:"short",hour:"numeric",minute:"2-digit"})),el("span",r.full_name||"Sin nombre"),el("small",r.zone||"Sin zona"));entry.onclick=()=>openPilotDossier(r);agendaRows.append(entry);}if(nextAppointments.length>3)agendaRows.append(el("p","+"+(nextAppointments.length-3)+" citas más en el calendario.","small"));
  scopeSummary.textContent=compact?(homeScope.value==="mine"?"Mis registros":"Equipo autorizado"):"";homeTitle.textContent=compact?"Requiere atención":homeMeta.find(x=>x[0]===homeKey)[1]+" · "+items.length+(items.length===1?" registro":" registros");
  if(!items.length){
   const empty={overdue:"No hay citas vencidas sin resultado.",today:"No quedan entrevistas programadas para hoy.",upcoming:"No hay entrevistas programadas en los próximos 7 días.",noShow:"No hay inasistencias confirmadas en los últimos 7 días.",unreviewed:"No quedan expedientes sin valoración en este alcance."};
   homeList.append(el("p",compact?"Nada requiere atención en este momento.":empty[homeKey],"ats-empty"));return;
  }
  const scope=homeScope.value;
  for(const r of (compact?items.slice(0,3):items.slice((homePage-1)*6,homePage*6))){
   const card=el("article",null,"ats-home-item"),person=el("div",null,"ats-contact"),details=el("div",null,"ats-vertical"),btn=el("button","Abrir expediente","btn ghost ats-open");
   const own=r.recruiter_user_id===actor.id,overdue=data.queues.overdue.includes(r),date=Date.parse(r.appointment_at);
   const state=(compact?!overdue:homeKey==="unreviewed")?pilotDirectoryStatus(r):pilotDirectoryAppointment(r);
   card.dataset.followState=state.key;
   btn.type="button";btn.onclick=()=>{const queue=homeKey,previousPage=homePage;openPilotDossier(r,scope,compact?null:()=>showHome("follow",queue,previousPage));};
   person.append(el("strong",r.full_name||"Sin nombre"),el("small",r.zone||"Sin zona"));
   if(!compact&&scope==="team")person.append(el("small",own?"Asignado a mi cuenta":r.recruiter||"Sin responsable"));
   details.append(el("strong",Number.isFinite(date)?new Date(date).toLocaleString("es-MX",{timeZone:"America/Mexico_City",dateStyle:"medium",timeStyle:"short"}):"Sin cita registrada"));
   const badge=el("small",state.label,compact?"":"ats-pill");badge.dataset.state=state.key;details.append(badge);
   const actions=el("div",null,"pilot-home-item-actions");
   if(overdue&&own&&(compact||homeKey==="overdue")){
    const result=el("button","Registrar resultado","btn pilot-result");result.type="button";
    result.onclick=()=>{
     if(!valid()||loadState!=="ready"||homePanel.hidden||!rows.includes(r)||r.recruiter_user_id!==actor.id||pilotDirectoryAppointment(r).key!=="overdue")return;
     const queue=homeKey,previousPage=homePage;
     showWeekly(null,"agenda",true,appointmentLocalDay(r.appointment_at),false,r);
     if(!compact){
      const back=el("button","‹ Volver a Seguimientos","btn ghost pilot-follow-return");back.type="button";
      back.onclick=()=>showHome("follow",queue,previousPage);weeklyPanel.prepend(back);
     }
    };
    if(compact)btn.textContent="Expediente";actions.append(result);
   }
   actions.append(btn);card.append(person,details,actions);homeList.append(card);
  }
  if(compact||max===1)return;const back=el("button","‹ Anterior","btn ghost"),forward=el("button","Siguiente ›","btn ghost");back.type=forward.type="button";back.disabled=homePage===1;forward.disabled=homePage===max;back.onclick=()=>{homePage--;drawHome();};forward.onclick=()=>{homePage++;drawHome();};homePager.append(back,el("span","Página "+homePage+" de "+max,"small"),forward);
 }
 homeScope.onchange=()=>{homePage=1;refreshMonth.setScope(homeScope.value);drawHome();};refreshMonth.onScope=value=>{homeScope.value=value;homePage=1;drawHome();if(root.dataset.pilotView==="performance")showReports("performance",weeklyPanel.querySelector('input[aria-label="Fecha de la semana"]')?.value);};refreshMonth.onRefresh=()=>{void loadPilot();void loadHomeMessenger();};homeReload.onclick=()=>{void loadPilot();void loadHomeMessenger();};
 const dossierTab=el("button","Candidatos","btn ghost"),sideDossier=navButton("Candidatos","candidatos");dossierTab.type="button";tabs.append(homeTab,dossierTab);
 const sideAgenda=navButton("Agenda","agenda"),sideFollow=navButton("Seguimientos","seguimientos"),sideReports=navButton("Reportes","reportes");
 const chatLink=cls=>{const link=el("a",null,cls);link.href=inboxURL();link.append(icon("conversaciones"),el("span","Conversaciones"));return link;};
 operations.append(sideHome,sideDossier,sideAgenda,chatLink("nav-item"),sideFollow);analysis.append(sideReports);const sideConnections=navButton("Conexiones","conexiones");settings.append(sideConnections);
 const mobile=el("nav",null,"pilot-mobile-nav");mobile.setAttribute("aria-label","Navegación móvil del equipo");
 const mobileButtons=new Map();for(const [key,label,glyph,action] of [["home","Inicio","inicio",()=>showHome()],["directory","Candidatos","candidatos",()=>showDossiers()],["agenda","Agenda","agenda",()=>showScopedWeekly("agenda")],["follow","Pendientes","seguimientos",()=>showHome("follow")]]){
  const b=el("button");b.type="button";b.append(icon(glyph),el("small",label));b.onclick=action;mobile.append(b);mobileButtons.set(key,b);
 }
 const more=el("details",null,"pilot-mobile-more"),moreSummary=el("summary",null);moreSummary.append(icon("mas"),el("small","Más"));more.append(moreSummary);
 const morePanel=el("div",null,"pilot-more-panel"),mobileReport=navButton("Reportes","reportes"),mobileExit=navButton("Cerrar sesión","salir"),mobileConnections=navButton("Conexiones","conexiones");
 mobileReport.onclick=()=>{more.open=false;showReports();moreSummary.focus();};
 mobileExit.onclick=()=>{more.open=false;exit.click();};
 mobileConnections.onclick=()=>{more.open=false;showConnections();moreSummary.focus();};
 morePanel.append(chatLink("nav-item"),mobileReport,mobileConnections,mobileExit);more.append(morePanel);mobile.append(more);root.append(mobile);
 const pilotStyle=el("style");pilotStyle.textContent="#cl360-team-pilot [hidden]{display:none!important}#cl360-team-pilot .app-content{max-width:none;width:100%;box-sizing:border-box}@media(min-width:901px){#cl360-team-pilot .app-content>.pilot-legacy-tabs{display:none!important}}";pilotStyle.textContent+="#cl360-team-pilot .ats-dir-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap}\n#cl360-team-pilot .ats-dir-head h2{margin:0 0 5px;color:#142d49;font-size:23px}\n#cl360-team-pilot .ats-dir-head p{margin:0;color:#526078}\n#cl360-team-pilot .ats-filters{display:grid;grid-template-columns:minmax(190px,1.4fr) repeat(4,minmax(135px,1fr));gap:10px;margin:20px 0 12px}\n#cl360-team-pilot .ats-filters label{min-width:0;display:grid;gap:6px;font-size:12px;font-weight:650;color:#34475c}\n#cl360-team-pilot .ats-filters .field{width:100%;min-width:0;margin:0;box-sizing:border-box}\n#cl360-team-pilot .ats-result{font-size:12px;color:#54647a;padding:8px 0;margin:0}\n#cl360-team-pilot .ats-directory-list{overflow-x:auto}\n#cl360-team-pilot .ats-table{width:100%;border-collapse:collapse;text-align:left;font-size:13px}\n#cl360-team-pilot .ats-table th{background:#f1f5f9;color:#44566c;font-size:12px;padding:12px 10px;border-bottom:1px solid #dce4ef;vertical-align:bottom}\n#cl360-team-pilot .ats-table td{border-bottom:1px solid #e5eaf1;padding:14px 10px;vertical-align:top;overflow-wrap:anywhere}\n#cl360-team-pilot .ats-table tr:hover td{background:#f8fafc}\n#cl360-team-pilot .ats-contact,#cl360-team-pilot .ats-vertical{display:grid;gap:5px}\n#cl360-team-pilot .ats-contact strong{font-size:14px;color:#142d49}\n#cl360-team-pilot .ats-phone{font-variant-numeric:tabular-nums;color:#24568e;font-weight:600}\n#cl360-team-pilot .ats-table small{color:#53647b;font-size:12px}\n#cl360-team-pilot .ats-pill{display:inline-block;width:fit-content;max-width:100%;font-size:11px;font-weight:650;border-radius:8px;padding:5px 8px;background:#eef2f7;color:#43556e}\n#cl360-team-pilot .ats-pill[data-state=\"hired\"],#cl360-team-pilot .ats-pill[data-state=\"viable\"],#cl360-team-pilot .ats-pill[data-state=\"attended\"]{background:#dcfce7;color:#166534}\n#cl360-team-pilot .ats-pill[data-state=\"departure\"],#cl360-team-pilot .ats-pill[data-state=\"notviable\"],#cl360-team-pilot .ats-pill[data-state=\"no_show\"]{background:#fee2e2;color:#991b1b}\n#cl360-team-pilot .ats-pill[data-state=\"scheduled\"]{background:#dbeafe;color:#1e40af}\n#cl360-team-pilot .ats-pill[data-state=\"overdue\"]{background:#fef3c7;color:#92400e}\n#cl360-team-pilot .ats-open{white-space:normal;text-align:center;min-height:36px}\n#cl360-team-pilot .ats-note{font-size:12px;color:#506785}\n#cl360-team-pilot .ats-note summary{cursor:pointer;color:#24568e}\n#cl360-team-pilot .ats-note p{white-space:pre-wrap;margin:6px 0}\n#cl360-team-pilot .ats-empty{padding:24px;text-align:center;background:#f8fafc;border:1px dashed #cbd5e1;border-radius:10px;color:#526078}\n@media(max-width:1150px){#cl360-team-pilot .ats-filters{grid-template-columns:repeat(3,minmax(0,1fr))}}\n@media(max-width:700px){#cl360-team-pilot .ats-filters{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}#cl360-team-pilot .ats-filters label:first-child{grid-column:1/-1}#cl360-team-pilot .ats-table,#cl360-team-pilot .ats-table tbody{display:block;min-width:0;width:100%}#cl360-team-pilot .ats-directory-list{min-width:0}#cl360-team-pilot .ats-table thead{position:absolute;width:1px;height:1px;clip-path:inset(50%);overflow:hidden}#cl360-team-pilot .ats-table tr{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:9px 0;padding:13px;border:1px solid #dce4ef;border-radius:12px}#cl360-team-pilot .ats-table td{border:0;padding:0;min-width:0}#cl360-team-pilot .ats-table td:first-child,#cl360-team-pilot .ats-table td:last-child{grid-column:1/-1}#cl360-team-pilot .ats-table td:not(:first-child):not(:last-child):before{content:attr(data-label);display:block;font-size:11px;color:#64748b;margin-bottom:5px}#cl360-team-pilot .ats-open{width:100%;min-height:44px}#cl360-team-pilot .ats-table tr:hover td{background:transparent}}";pilotStyle.textContent+="#cl360-team-pilot .ats-dossier{display:grid;gap:18px;scroll-margin-top:16px}\n#cl360-team-pilot .ats-dossier-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap;border-bottom:1px solid #dce4ef;padding-bottom:16px}\n#cl360-team-pilot .ats-dossier-head h2{margin:5px 0;font-size:26px;color:#142d49}\n#cl360-team-pilot .ats-dossier-head p{margin:0}\n#cl360-team-pilot .ats-dossier-actions{display:flex;flex-wrap:wrap;gap:8px}\n#cl360-team-pilot .ats-dossier-facts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}\n#cl360-team-pilot .ats-fact{display:grid;gap:5px;min-width:0;border:1px solid #dce4ef;background:#f8fafc;border-radius:10px;padding:12px;overflow-wrap:anywhere}\n#cl360-team-pilot .ats-fact small{font-size:12px;color:#53647b}\n#cl360-team-pilot .ats-fact strong{font-size:14px;color:#142d49}\n#cl360-team-pilot .ats-dossier-section{border:1px solid #dce4ef;border-radius:12px;padding:16px}\n#cl360-team-pilot .ats-dossier-section h3{margin:0 0 8px;color:#142d49;font-size:17px}\n#cl360-team-pilot .ats-dossier-note{white-space:pre-wrap;overflow-wrap:anywhere;margin-bottom:0}\n#cl360-team-pilot .ats-match{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;border-top:1px solid #e5eaf1;margin-top:10px;padding-top:10px}\n#cl360-team-pilot .ats-match p{margin:4px 0}\n#cl360-team-pilot .ats-match-hint{color:#92400e!important;font-weight:600}\n@media(max-width:760px){#cl360-team-pilot .ats-dossier-facts{grid-template-columns:repeat(2,minmax(0,1fr))}#cl360-team-pilot .ats-dossier-actions{width:100%}#cl360-team-pilot .ats-dossier-actions button{flex:1;min-height:44px}#cl360-team-pilot .ats-match button{min-height:44px;width:100%}}\n@media(max-width:360px){#cl360-team-pilot .ats-dossier-facts{grid-template-columns:1fr}}";pilotStyle.textContent+="#cl360-team-pilot .ats-viewbar{display:flex;align-items:center;gap:12px;flex-wrap:wrap;background:#f8fafc;border:1px solid #dce4ef;border-radius:10px;margin:16px 0 0;padding:12px}\n#cl360-team-pilot .ats-viewbar label{display:grid;gap:4px;font-size:12px;font-weight:650;color:#34475c}\n#cl360-team-pilot .ats-viewbar .field{margin:0;min-width:210px}\n#cl360-team-pilot .ats-viewbar p{margin:0;flex:1;min-width:160px}\n#cl360-team-pilot .ats-group-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}\n#cl360-team-pilot .ats-group-card{display:grid;gap:12px;border:1px solid #dce4ef;border-radius:12px;padding:16px;background:#fff;min-width:0}\n#cl360-team-pilot .ats-group-head{display:flex;gap:10px;align-items:flex-start;justify-content:space-between;flex-wrap:wrap}\n#cl360-team-pilot .ats-group-head h3{font-size:17px;color:#142d49;margin:0 0 4px}\n#cl360-team-pilot .ats-group-card p{margin:0}\n#cl360-team-pilot .ats-group-facts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}\n#cl360-team-pilot .ats-group-facts>div{display:grid;gap:4px;background:#f8fafc;border-radius:8px;padding:9px;overflow-wrap:anywhere}\n#cl360-team-pilot .ats-group-facts small{font-size:11px;color:#53647b}\n#cl360-team-pilot .ats-group-facts strong{font-size:13px;color:#142d49}\n#cl360-team-pilot .ats-group-card>button{min-height:40px}\n@media(max-width:760px){#cl360-team-pilot .ats-group-grid{grid-template-columns:1fr}#cl360-team-pilot .ats-viewbar label,#cl360-team-pilot .ats-viewbar .field{width:100%;min-width:0}#cl360-team-pilot .ats-viewbar p{min-width:0}#cl360-team-pilot .ats-group-card>button{min-height:44px}}";pilotStyle.textContent+='#cl360-team-pilot .ats-pill[data-state="linked"]{background:#dcfce7;color:#166534}';pilotStyle.textContent+=`#cl360-team-pilot .ats-home-controls{display:flex;flex-wrap:wrap;gap:8px;align-items:center}#cl360-team-pilot .ats-home-controls .field{width:auto;min-width:0;margin:0}#cl360-team-pilot .ats-home-cards{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px;margin:16px 0 22px}#cl360-team-pilot .ats-home-card{display:grid;text-align:left;gap:6px;min-width:0;border:1px solid #dce4ef;background:#f8fafc;color:#142d49;border-radius:12px;padding:14px;overflow-wrap:anywhere}#cl360-team-pilot .ats-home-card strong{font-size:29px;line-height:1.15;font-variant-numeric:tabular-nums}#cl360-team-pilot .ats-home-card span{font-size:13px;font-weight:750}#cl360-team-pilot .ats-home-card small{font-size:11px;color:#526078}#cl360-team-pilot .ats-home-card[aria-pressed="true"]{border-color:#24568e;background:#eaf3ff;box-shadow:inset 0 0 0 1px #24568e}#cl360-team-pilot .ats-home-card[data-queue="overdue"] strong{color:#934a0e}#cl360-team-pilot .ats-home-card[data-queue="noShow"] strong{color:#a52944}#cl360-team-pilot .ats-home h3{font-size:17px;color:#142d49;margin:16px 0 8px}#cl360-team-pilot .ats-home-item{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr) auto;gap:12px;align-items:center;border-top:1px solid #e5eaf1;padding:14px 0;overflow-wrap:anywhere}#cl360-team-pilot .ats-home-pager{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:12px}#cl360-team-pilot .ats-home-card:focus-visible{outline:3px solid #24568e;outline-offset:2px}@media(max-width:1150px){#cl360-team-pilot .ats-home-cards{grid-template-columns:repeat(3,minmax(0,1fr))}}@media(max-width:700px){#cl360-team-pilot .ats-home-cards{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}#cl360-team-pilot .ats-home-item{grid-template-columns:minmax(0,1fr);border:1px solid #dce4ef;border-radius:10px;margin:8px 0;padding:12px}#cl360-team-pilot .ats-home-controls{width:100%}#cl360-team-pilot .ats-home-controls .field{flex:1;min-width:0}#cl360-team-pilot .ats-home-card{padding:12px;min-height:108px}}`;root.append(pilotStyle);
 function setPilotNav(view){for(const [key,tab,side] of [["home",homeTab,sideHome],["directory",dossierTab,sideDossier],["agenda",null,sideAgenda],["follow",null,sideFollow],["performance",null,sideReports],["connections",null,sideConnections]]){if(tab)tab.className=key===view?"btn":"btn ghost";side.classList.toggle("active",key===view);for(const node of [tab,side,mobileButtons.get(key)].filter(Boolean)){if(key===view)node.setAttribute("aria-current","page");else node.removeAttribute("aria-current");}}more.classList.toggle("active",view==="performance"||view==="connections");if(view==="connections")mobileConnections.setAttribute("aria-current","page");else mobileConnections.removeAttribute("aria-current");connectionsPanel.hidden=view!=="connections";if(connectionsPanel.hidden)++connectionCheck;if(view==="performance")mobileReport.setAttribute("aria-current","page");else mobileReport.removeAttribute("aria-current");more.open=false;reportTabsHost.hidden=view!=="performance";if(reportTabsHost.hidden)reportTabsHost.replaceChildren();root.querySelector("#pilot-month-kpis").hidden=!["home","performance"].includes(view);if(root.dataset.pilotView!==view)refreshMonth.closePending();root.dataset.pilotView=view;homeScope.hidden=view==="home";homeHead.hidden=view==="home";homeStatus.hidden=view==="home";const charts=root.querySelector("#pilot-performance-charts");charts.hidden=!["home","performance"].includes(view);}
 function showHome(view="home",queue="overdue",startPage=1){closeDirectoryDrawer(false);if(view!=="follow")view="home";homeKey=view==="follow"?queue:homeKey;homePage=startPage;candidatePanel.hidden=true;candidatePanel.replaceChildren();weeklyPanel.hidden=true;weeklyPanel.replaceChildren();dossierArea.hidden=true;homePanel.hidden=false;heading.lastElementChild.textContent=view==="follow"?"Seguimientos":"Mi centro de reclutamiento";setPilotNav(view);inboxSummary.hidden=view!=="home";followLinks.hidden=view!=="follow";++inboxRun;inboxReading=false;inboxRecent.replaceChildren();inboxState.textContent="";void loadPilot();if(view==="home")void loadHomeMessenger();}
 homeTab.onclick=sideHome.onclick=()=>showHome();sideFollow.onclick=()=>showHome("follow");sideAgenda.onclick=()=>showScopedWeekly("agenda");sideReports.onclick=()=>showReports();sideConnections.onclick=()=>showConnections();
 function showConnections(){
  closeDirectoryDrawer(false);homePanel.hidden=true;candidatePanel.hidden=true;candidatePanel.replaceChildren();
  dossierArea.hidden=true;weeklyPanel.hidden=true;weeklyPanel.replaceChildren();
  heading.lastElementChild.textContent="Conexiones";setPilotNav("connections");
  ++messengerCheckVersion;messengerCheck.disabled=false;
  paintMessenger("Bandeja personal","available","Abre tus conversaciones asignadas. Esta verificación no diagnostica tu página de Facebook ni su webhook.");
  void verifyConnectionIdentity();
 }
 function showReports(tab="performance",day=null){showWeekly(null,tab,homeScope.value==="mine",day,false,null,true);if(loadState==="idle")void loadPilot();}
 function showWeekly(record=null,initialTab=null,personal=false,initialDay=null,initialNew=false,initialResult=null,reportMode=false){
  closeDirectoryDrawer(false);homePanel.hidden=true;candidatePanel.hidden=true;candidatePanel.replaceChildren();dossierArea.hidden=true;weeklyPanel.hidden=false;
  reportMode=reportMode||initialTab==="performance";
  heading.lastElementChild.textContent=reportMode?"Reportes de reclutamiento":personal===true?(initialTab==="agenda"?"Mi agenda":"Mi gestión semanal"):initialTab==="agenda"?"Agenda de entrevistas":"Resumen semanal de trabajo";
  setPilotNav(reportMode?"performance":initialTab==="agenda"?"agenda":"weekly");
  const onReportTab=reportMode?name=>{
   if(root.dataset.pilotView!=="performance")return;
   root.querySelector("#pilot-month-kpis").hidden=name!=="performance";
   root.querySelector("#pilot-performance-charts").hidden=name!=="performance";
  }:null;
  onReportTab?.(initialTab);
  renderWeeklyWork({panel:weeklyPanel,actorId:actor.id,actorName:profile.display_name,personal:personal===true,initialDay,initialTab,initialNew,initialResult,initialRecord:record?.week_start?record:null,reportTabsHost:reportMode?reportTabsHost:null,onReportTab,onChange:refreshMonth,isValid:()=>valid()&&!weeklyPanel.hidden});
 }
 function showDossiers(review=false){closeDirectoryDrawer(false);homePanel.hidden=true;candidatePanel.hidden=true;candidatePanel.replaceChildren();weeklyPanel.hidden=true;weeklyPanel.replaceChildren();dossierArea.hidden=false;heading.lastElementChild.textContent="Gestión de candidatos";setPilotNav("directory");ownerFilter.value=(review===true||homeScope.value==="mine")?actor.id:"";if(review===true){search.value=weekFilter.value=situationFilter.value=appointmentFilter.value="";viewMode.value="review";}void loadPilot();}
 dossierTab.onclick=sideDossier.onclick=showDossiers;
 let rows=[],page=1,version=0,loadState="idle",identityGroups=[],identityLinks=[],groupState="idle";
 refreshMonth.onOpen=(record,scope)=>openPilotDossier(record,scope);
 refreshMonth.onResolve=record=>{
  if(valid()&&loadState==="ready"&&record.recruiter_user_id===actor.id&&rows.includes(record)&&pilotDirectoryAppointment(record).key==="overdue")showWeekly(null,"agenda",true,appointmentLocalDay(record.appointment_at),false,record);
 };
 function openPilotDossier(record,indicatorScope=null,onReturn=null){
  if(!valid()||loadState!=="ready")return;
  const personalReview=indicatorScope==="mine"||(viewMode.value==="review"&&!dossierArea.hidden);const dossierRows=personalReview?rows.filter(item=>item.recruiter_user_id===actor.id):rows;
  const r=dossierRows.find(item=>pilotDossierRecordKey(item)===pilotDossierRecordKey(record));if(!r)return;
  const now=Date.now(),state=pilotDirectoryStatus(r),appointment=pilotDirectoryAppointment(r,now),matches=pilotDossierMatches(r,dossierRows);
  const inDirectory=!dossierArea.hidden||drawer.open;homePanel.hidden=true;weeklyPanel.hidden=true;weeklyPanel.replaceChildren();candidatePanel.hidden=false;setPilotNav("directory");candidatePanel.replaceChildren();if(inDirectory){if(!drawer.open){drawerFocus=document.activeElement;drawer.append(candidatePanel);drawer.showModal();}}else{dossierArea.hidden=true;heading.lastElementChild.textContent="Expediente del candidato";}
  const btn=(label,fn)=>{const b=el("button",label,"btn ghost");b.type="button";b.onclick=()=>{if(valid()&&!candidatePanel.hidden)fn();};return b;};
  const head=el("div",null,"ats-dossier-head"),name=el("div"),buttons=el("div",null,"ats-dossier-actions");
  const dossierTitle=el("h2",r.full_name||"Sin nombre");dossierTitle.id="pilot-dossier-title";name.append(el("p","EXPEDIENTE DE ORIGEN","small"),dossierTitle,el("p",r.phone||"Sin teléfono registrado","ats-phone"));
  buttons.append(btn(onReturn?"Volver a Seguimientos":indicatorScope?"Volver a indicadores":"Volver a candidatos",()=>onReturn?onReturn():indicatorScope?showHome():inDirectory?closeDirectoryDrawer():showDossiers()),btn("Editar registro original",()=>showWeekly(r,null,r.recruiter_user_id===actor.id)));head.append(name,buttons);candidatePanel.append(head);
  const facts=el("section",null,"ats-dossier-facts");
  const fact=(label,value)=>{const item=el("div",null,"ats-fact");item.append(el("small",label),el("strong",value??"Sin dato registrado"));return item;};
  const dateTime=value=>{const timestamp=Date.parse(value);return Number.isFinite(timestamp)?new Date(timestamp).toLocaleString("es-MX",{timeZone:"America/Mexico_City",dateStyle:"medium",timeStyle:"short"}):"Sin fecha registrada";};
  facts.append(fact("Ubicación",r.zone||"Sin dato registrado"),fact("Responsable",r.recruiter||"Sin responsable"),fact("Situación",state.label),fact("Experiencia declarada",r.experience||"Sin información"),fact("Cita",dateTime(r.appointment_at)),fact("Resultado de cita",appointment.label),fact("Fecha de contratación",r.hired_on||"Sin fecha registrada"),fact("Fecha de trabajo",r.work_date||"Sin fecha individual"),fact("Semana de origen",r.week_start),fact("Última actualización",dateTime(r.updated_at)));
  candidatePanel.append(facts);
  const detail=el("section",null,"ats-dossier-section");detail.append(el("h3","Observaciones del registro"),el("p",r.information||"Sin observaciones registradas","ats-dossier-note"));candidatePanel.append(detail);
  const history=el("section",null,"ats-dossier-section"),linkMessage=el("p","Consultando vínculos confirmados…","small"),linkList=el("div");
  linkMessage.setAttribute("role","status");history.append(el("h3","Identidad y registros relacionados"),el("p","Los registros sugeridos no están vinculados ni fusionados automáticamente. Confirma únicamente si verificaste que pertenecen a la misma persona.","small"),linkMessage,linkList);
  const linkValid=()=>valid()&&!candidatePanel.hidden&&candidatePanel.contains(history);
  let linkBusy=false;
  async function loadIdentityLinks(){
   if(!linkValid())return;linkList.replaceChildren();linkMessage.textContent="Consultando vínculos confirmados…";
   try{
    const links=[];
    for(let offset=0;offset<10000;offset+=200){
     const result=await db.from("cl360_ats_identity_links").select("id,a_week,a_sheet,a_row,a_imported_at,b_week,b_sheet,b_row,b_imported_at,confirmed_at").eq("workspace_id",WS).is("revoked_at",null).order("id").range(offset,offset+199);
     if(!linkValid())return;if(result.error||!Array.isArray(result.data))throw Error("link read");links.push(...result.data);if(result.data.length<200)break;if(offset===9800)throw Error("link limit");
    }
    const origin=pilotIdentityGeneration(r),visibleKeys=new Set(dossierRows.map(pilotIdentityGeneration)),active=links.filter(l=>{const a=pilotIdentityEndpoint(l,"a"),b=pilotIdentityEndpoint(l,"b");return a===origin&&visibleKeys.has(b)||b===origin&&visibleKeys.has(a);}),related=new Set();const component=pilotIdentityGroups(dossierRows,links).find(g=>g.members.some(m=>pilotIdentityGeneration(m)===origin));const componentPeers=(component?.members||[]).filter(m=>pilotIdentityGeneration(m)!==origin);
    linkMessage.textContent=active.length+" vínculo(s) directo(s) confirmado(s) · "+(component?.members.length||1)+" registro(s) en este grupo visible. No modifica los indicadores de contratación.";
    const cardFor=other=>{const card=el("div",null,"ats-match"),info=el("div");info.append(el("strong",other.full_name||"Sin nombre"),el("p",(other.phone||"Sin teléfono")+" · "+(other.recruiter||"Sin responsable")+" · Semana "+other.week_start,"small"),el("small",pilotDirectoryStatus(other).label+" · "+pilotDirectoryAppointment(other,now).label));const details=el("details",null,"ats-compare");details.append(el("summary","Comparar fichas"));const fields=el("div",null,"ats-group-facts");const display=v=>String(v??"").trim()||"Sin dato registrado";
     for(const [label,left,right] of [
      ["Nombre",r.full_name,other.full_name],["Zona",r.zone,other.zone],["Experiencia",r.experience,other.experience],
      ["Cita",dateTime(r.appointment_at),dateTime(other.appointment_at)],["Resultado de cita",appointment.label,pilotDirectoryAppointment(other,now).label],
      ["Situación",state.label,pilotDirectoryStatus(other).label],["Fecha de contratación",r.hired_on,other.hired_on],["Fecha de registro",r.work_date,other.work_date]
     ]){const a=display(left),b=display(right);if(a===b)continue;const row=el("div");row.append(el("strong",label),el("small","Ficha abierta: "+a),el("small","Ficha vinculada: "+b));fields.append(row);}
     details.append(fields.children.length?fields:el("p","No hay diferencias en los campos comparados.","small"));info.append(details);
     card.append(info,btn("Revisar registro",()=>openPilotDossier(other)));return card;};
    async function changeLink(action,other,link){
     if(!linkValid()||linkBusy)return;
     const pair=action==="confirm"?pilotIdentityPair(r,other,WS):null;if(action==="confirm"&&!pair)return;
     const prompt=action==="confirm"?"¿Confirmas que "+(r.full_name||"este registro")+" y "+(other.full_name||"el otro registro")+" corresponden a la misma persona? No se borrará ni fusionará ningún registro.":"¿Revocar el vínculo? Los registros y la evidencia de la confirmación se conservarán. Pueden seguir agrupados si existen otros vínculos confirmados.";
     if(!window.confirm(prompt))return;linkBusy=true;
     const controls=Array.from(linkList.querySelectorAll("button"));for(const button of controls)button.disabled=true;
     try{
      const result=action==="confirm"?await db.from("cl360_ats_identity_links").insert(pair).select("id").single():await db.from("cl360_ats_identity_links").update({revoked_at:new Date().toISOString()}).eq("workspace_id",WS).eq("id",link.id).is("revoked_at",null).select("id").single();
      if(!linkValid())return;if(result.error||!result.data?.id)throw Error("link write");
      if(drawer.open)linksChanged=true;await loadIdentityLinks();
     }catch{if(linkValid()){linkMessage.textContent="No se pudo confirmar el cambio. Vuelve a consultar antes de reintentar.";for(const button of controls)button.disabled=false;}}
     finally{linkBusy=false;}
    }
    for(const link of active){
     const peer=pilotIdentityEndpoint(link,pilotIdentityEndpoint(link,"a")===origin?"b":"a");related.add(peer);
     const other=dossierRows.find(item=>pilotIdentityGeneration(item)===peer);if(!other)continue;
     const card=cardFor(other);card.append(el("strong","Vínculo confirmado"),el("small","Confirmación: "+dateTime(link.confirmed_at)),btn("Revocar vínculo",()=>changeLink("revoke",other,link)));linkList.append(card);
    }
    const indirect=componentPeers.filter(other=>!related.has(pilotIdentityGeneration(other)));if(indirect.length){linkList.append(el("h3","Otros registros del grupo confirmado"));for(const other of indirect){const card=cardFor(other);card.append(el("small","Relacionado mediante otros vínculos confirmados; no es un vínculo directo."));linkList.append(card);}}for(const peer of componentPeers)related.add(pilotIdentityGeneration(peer));linkList.append(el("h3","Coincidencias por revisar"));
    if(!pilotDossierPhone(r.phone))linkList.append(el("p","No hay un teléfono válido para comparar.","ats-empty"));
    const pending=matches.filter(other=>!related.has(pilotIdentityGeneration(other)));
    for(const other of pending){const card=cardFor(other);const confirmLink=btn("Confirmar misma persona",()=>changeLink("confirm",other,null));confirmLink.disabled=!pilotIdentityPair(r,other,WS);card.append(confirmLink);linkList.append(card);}
    if(!pending.length&&pilotDossierPhone(r.phone))linkList.append(el("p","No hay otras coincidencias de teléfono pendientes en los registros autorizados.","ats-empty"));
   }catch{if(linkValid()){linkMessage.textContent="Vinculación todavía no disponible o no autorizada. No se cambió ningún registro.";for(const other of matches){const card=el("div",null,"ats-match");card.append(el("strong",other.full_name||"Sin nombre"),el("small","Semana "+other.week_start),btn("Revisar registro",()=>openPilotDossier(other)));linkList.append(card);}}}
  }
  candidatePanel.append(history);void loadIdentityLinks();if(inDirectory)drawer.scrollTop=0;else candidatePanel.scrollIntoView({block:"start"});head.querySelector("button")?.focus({preventScroll:true});
 }
 const norm=v=>String(v??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
 function draw(){
 if(!valid()||dossierArea.hidden||loadState!=="ready")return;
 const now=Date.now(),q=norm(search.value.trim()),review=viewMode.value==="review";
 const authorized=rows.filter(r=>review?r.recruiter_user_id===actor.id:!ownerFilter.value||r.recruiter_user_id===ownerFilter.value);
 const base=authorized.filter(r=>(!weekFilter.value||r.week_start===weekFilter.value)&&(!q||[r.full_name,r.phone,r.zone,r.recruiter,r.information].some(v=>norm(v).includes(q))));
 const matches=(r,appt,state)=>(!state||pilotDirectoryStatus(r).key===state)&&(!appt||pilotDirectoryAppointment(r,now).key===appt);
 const found=base.filter(r=>matches(r,appointmentFilter.value,situationFilter.value));
 quick.hidden=review;ownerFilter.disabled=review;
 for(const b of quick.children){
  const count=base.filter(r=>matches(r,b.dataset.appt,b.dataset.state)).length;
  b.querySelector(".ats-directory-count").textContent=String(count);
  b.setAttribute("aria-pressed",String(b.dataset.appt===appointmentFilter.value&&b.dataset.state===situationFilter.value));
 }
 const activeFilters=[weekFilter,situationFilter,appointmentFilter].filter(field=>field.value).length;
 filterSummary.textContent=activeFilters?"Filtros ("+activeFilters+")":"Filtros";
 clearFilters.hidden=!(q||activeFilters);
 viewMessage.hidden=groupState==="ready"&&viewMode.value==="records";
 if(sortMode.value==="attention"){const rank=r=>{const key=pilotDirectoryAppointment(r,now).key;return key==="overdue"?0:key==="scheduled"?1:pilotDirectoryStatus(r).key==="unreviewed"?2:key==="no_show"?3:4;};found.sort((a,b)=>rank(a)-rank(b)||((rank(a)<2)?Date.parse(a.appointment_at)-Date.parse(b.appointment_at):0));}
 if((viewMode.value==="groups"||review)&&groupState==="ready"){drawGroups(found,review);return;}const max=Math.max(1,Math.ceil(found.length/12));page=Math.min(max,Math.max(1,page));status.textContent=found.length+" de "+authorized.length+" registros en este alcance · no equivale a personas únicas";pageLabel.textContent="Página "+page+" de "+max;prev.disabled=page===1;next.disabled=page===max;nav.hidden=!found.length;list.replaceChildren();
 if(!found.length){list.append(el("p","No hay registros que coincidan con los filtros.","ats-empty"));return;}
 const table=el("table",null,"ats-table"),head=el("thead"),headRow=el("tr"),body=el("tbody");
 for(const label of ["Candidato","Responsable / semana","Situación registrada","Cita / asistencia"]){const th=el("th",label);th.scope="col";headRow.append(th);}head.append(headRow);table.append(head,body);
 for(const r of found.slice((page-1)*12,page*12)){
  const tr=el("tr"),situation=pilotDirectoryStatus(r),appointment=pilotDirectoryAppointment(r,now);if(appointment.key==="overdue")tr.dataset.attention="overdue";
  const cell=(label,...children)=>{const td=el("td");td.dataset.label=label;td.append(...children);return td;};
  const name=el("button",r.full_name||"Sin nombre","ats-name-open");name.type="button";name.onclick=()=>{if(valid())openPilotDossier(r);};
  const contact=el("div",null,"ats-contact");contact.append(name,el("small",r.zone||"Sin zona"));if(pilotDossierMatches(r,rows).length)contact.append(el("small","Coincidencia por revisar","ats-match-hint"));
  const owner=el("div",null,"ats-vertical");owner.append(el("strong",r.recruiter||"Sin responsable"),el("small","Semana del "+r.week_start));
  const pill=(type)=>{const b=el("span",type.label,"ats-pill");b.dataset.state=type.key;return b;};
  const date=Date.parse(r.appointment_at),appointmentCell=el("div",null,"ats-vertical");if(Number.isFinite(date))appointmentCell.append(el("strong",new Date(date).toLocaleString("es-MX",{timeZone:"America/Mexico_City",dateStyle:"medium",timeStyle:"short"})));appointmentCell.append(pill(appointment));
  tr.append(cell("Candidato",contact),cell("Responsable / semana",owner),cell("Situación registrada",pill(situation)),cell("Cita / asistencia",appointmentCell));body.append(tr);
 }
 list.append(table);
 }
 function drawGroups(found,review=false){
  const source=review?pilotIdentityGroups(rows.filter(r=>r.recruiter_user_id===actor.id),identityLinks).filter(g=>g.members.length>1):identityGroups;
  const order=new Map(found.map((r,i)=>[pilotIdentityGeneration(r),i]));const groups=pilotIdentityGroupFilter(source,found).map(g=>({...g,matched:[...g.matched].sort((a,b)=>order.get(pilotIdentityGeneration(a))-order.get(pilotIdentityGeneration(b)))})).sort((a,b)=>order.get(pilotIdentityGeneration(a.matched[0]))-order.get(pilotIdentityGeneration(b.matched[0]))),max=Math.max(1,Math.ceil(groups.length/12));page=Math.min(max,Math.max(1,page));list.replaceChildren();nav.hidden=!groups.length;prev.disabled=page===1;next.disabled=page===max;pageLabel.textContent="Página "+page+" de "+max;
  const linked=groups.filter(g=>g.members.length>1).length,single=groups.length-linked;
  status.textContent=review?groups.length+" grupo(s) personal(es) para comparar · los registros originales siguen separados.":groups.length+" grupos visibles · "+linked+" con vínculos confirmados · "+single+" registros sin vínculo. No es un conteo de personas únicas.";
  if(!groups.length){list.append(el("p","No hay grupos que coincidan con los filtros.","ats-empty"));return;}
  const grid=el("div",null,"ats-group-grid");
  for(const group of groups.slice((page-1)*12,page*12)){
   const selected=group.matched[0],card=el("article",null,"ats-group-card"),head=el("div",null,"ats-group-head"),name=el("div"),badge=el("span",group.members.length>1?"Grupo confirmado":"Sin vínculo","ats-pill");badge.dataset.state=group.members.length>1?"linked":"unreviewed";
   name.append(el("h3",selected.full_name||"Sin nombre"),el("small",selected.zone||"Sin zona"));head.append(name,badge);card.append(head);if(review&&new Set(group.members.map(r=>norm(String(r.full_name||"").trim()))).size>1)card.append(el("p","Nombres distintos en las fichas vinculadas","ats-match-hint"));
   card.append(el("p",group.members.length+" registro(s) asociados · "+group.matched.length+" coincide(n) con los filtros","small"));
   const facts=el("div",null,"ats-group-facts");for(const [label,value] of [["Registro mostrado","Semana "+selected.week_start],["Responsable",selected.recruiter||"Sin responsable"],["Situación del registro",pilotDirectoryStatus(selected).label],["Cita del registro",pilotDirectoryAppointment(selected).label]]){const fact=el("div");fact.append(el("small",label),el("strong",value));facts.append(fact);}
   card.append(facts);const open=el("button","Ver expediente y registros","btn ghost");open.type="button";open.onclick=()=>{if(valid())openPilotDossier(selected);};card.append(open);grid.append(card);
  }list.append(grid);
 }
 async function readDirectoryGroups(current,preferredMode){
  try{
   const links=[];
   for(let offset=0;offset<10000;offset+=200){
    const result=await db.from("cl360_ats_identity_links").select("id,a_week,a_sheet,a_row,a_imported_at,b_week,b_sheet,b_row,b_imported_at,confirmed_at").eq("workspace_id",WS).is("revoked_at",null).order("id").range(offset,offset+199);
    if(!valid()||current!==version)return;if(result.error||!Array.isArray(result.data))throw Error("group read");links.push(...result.data);if(result.data.length<200)break;if(offset===9800)throw Error("group limit");
   }
   if(!valid()||current!==version)return;identityLinks=links;identityGroups=pilotIdentityGroups(rows,links);groupState="ready";viewMode.disabled=false;viewMode.value=["groups","review"].includes(preferredMode)?preferredMode:"records";viewMessage.textContent="Agrupación solo mediante vínculos confirmados. Los filtros incluyen grupos con al menos un registro coincidente.";draw();
  }catch{if(valid()&&current===version){identityGroups=[];identityLinks=[];groupState="unavailable";viewMode.value="records";viewMode.disabled=true;viewMessage.textContent="Agrupación no disponible. Se muestran únicamente registros de origen.";draw();}}
 }
 function fillFilter(select,entries,title){const previous=select.value;select.replaceChildren();const all=el("option",title);all.value="";select.append(all);for(const [value,label] of entries){const option=el("option",label);option.value=value;select.append(option);}if(entries.some(([v])=>v===previous))select.value=previous;}
 async function loadPilot(){const current=++version,preferredMode=viewMode.value;viewMode.value="records";refresh.disabled=true;quick.hidden=true;clearFilters.hidden=true;ownerFilter.disabled=false;viewMessage.hidden=false;loadState="loading";identityGroups=[];identityLinks=[];groupState="loading";viewMode.disabled=true;viewMessage.textContent="Consultando disponibilidad de agrupaciones…";nav.hidden=true;status.textContent="Consultando todos los registros autorizados…";list.replaceChildren();rows=[];refreshMonth.setRecords(rows,"loading");homeReload.disabled=true;drawHome();try{
 for(let offset=0;offset<10000;offset+=200){const res=await db.from("cl360_weekly_work_records").select("week_start,source_sheet,source_row,recruiter,recruiter_user_id,full_name,phone,zone,information,appointment_at,appointment_status,viable,hired,departure,experience,work_date,hired_on,updated_at,imported_at").eq("workspace_id",WS).order("week_start",{ascending:false}).order("source_sheet").order("source_row").range(offset,offset+199);if(!valid()||current!==version)return;if(res.error||!Array.isArray(res.data))throw Error("read");rows.push(...res.data);if(res.data.length<200)break;if(offset===9800)throw Error("limit");}
 rows.sort((a,b)=>(a.full_name||"zzz").localeCompare(b.full_name||"zzz","es")||b.week_start.localeCompare(a.week_start)||a.source_sheet.localeCompare(b.source_sheet)||a.source_row-b.source_row);
 fillFilter(ownerFilter,[[actor.id,"Mis registros"],...Array.from(new Map(rows.filter(r=>r.recruiter_user_id&&r.recruiter_user_id!==actor.id).map(r=>[r.recruiter_user_id,r.recruiter||"Sin responsable"]))).sort((a,b)=>a[1].localeCompare(b[1],"es"))],"Equipo autorizado");
 fillFilter(weekFilter,Array.from(new Set(rows.map(r=>r.week_start))).sort().reverse().map(d=>[d,"Semana del "+d]),"Todas las semanas");loadState="ready";refreshMonth.setRecords(rows,"ready");page=1;drawHome();draw();if(!dossierArea.hidden)await readDirectoryGroups(current,preferredMode);
 }catch{if(valid()&&current===version){rows=[];identityGroups=[];identityLinks=[];groupState="unavailable";viewMode.value="records";viewMode.disabled=true;viewMessage.textContent="Agrupación no disponible.";loadState="error";refreshMonth.setRecords([],"error");nav.hidden=true;list.replaceChildren();status.textContent="No se pudo verificar el acceso a los registros. Actualiza para reintentar.";drawHome();}}finally{if(valid()&&current===version){refresh.disabled=false;homeReload.disabled=false;}}}
 search.oninput=sortMode.onchange=ownerFilter.onchange=weekFilter.onchange=situationFilter.onchange=appointmentFilter.onchange=viewMode.onchange=()=>{page=1;draw();};prev.onclick=()=>{page--;draw();};next.onclick=()=>{page++;draw();};refresh.onclick=()=>{void loadPilot();};dossierArea.hidden=true;const requested=new URLSearchParams(location.search);if(requested.get("tab")==="agenda")showScopedWeekly("agenda");else if(requested.get("vista")==="resumen")showReports("summary");else if(requested.get("vista")==="conexiones")showConnections();else if(requested.get("vista")==="reportes")showReports(requested.get("tab")==="semanal"?"summary":"performance");else if(requested.get("vista")==="revision")showDossiers(true);else if(requested.get("vista")==="candidatos"||/\/candidatos\/?$/.test(location.pathname))showDossiers();else if(/\/seguimientos\/?$/.test(location.pathname))showHome("follow");else showHome();mountPrivateAndy({root,actorId:actor.id,valid,openWeekly:showWeekly,openDirectory:showDossiers});
}
// The historical screen remains fully operational until its source catalogue has
// been reconciled with the assigned canonical catalogue. No data is copied here.
function showModernRecruiterEntry(choice){
 const home=$("view-inicio");$("cl360-modern-entry")?.remove();if(!home||!choice?.link)return;
 const panel=document.createElement("section"),heading=document.createElement("strong"),body=document.createElement("p"),link=document.createElement("a");
 panel.id="cl360-modern-entry";panel.className="panel";panel.setAttribute("aria-label","Centro de reclutamiento nuevo");
 heading.textContent="Mi centro de reclutamiento";body.textContent=choice.ready?"Abre la experiencia común de Conexión Laboral 360. El historial anterior sigue disponible desde el nuevo centro.":choice.reconciled?"Tus vacantes están conciliadas. La recepción web, la agenda anterior y los reportes siguen aquí durante la transición.":"Estamos conciliando las vacantes. El nuevo centro ya está disponible para tus conversaciones de G&C; la recepción web, agenda anterior y reportes siguen aquí.";
 link.className="btn ghost";link.href=choice.link;link.textContent="Abrir centro de reclutamiento nuevo";panel.append(heading,body,link);home.prepend(panel);
}
async function entryDecision(activeUser,membership){
 if(!recruiterEntry)return null;
 try{
  const {data:authorized,error}=await db.rpc("cl360_saas_my_workspaces");if(error)return null;
  let source=null,assigned=null;
  if(recruiterEntry.legacyAllowed(membership)&&recruiterEntry.gcRecruiter(authorized)){
   const [oldCatalog,newCatalog]=await Promise.all([db.from("cl360_jobs").select("slug,status").eq("workspace_id",WS).eq("status","active"),db.rpc("cl360_saas_my_vacancies",{p_workspace:recruiterEntry.GC})]);
   if(!oldCatalog.error&&!newCatalog.error){source=oldCatalog.data;assigned=newCatalog.data;}
  }
  const {data:identity,error:identityError}=await db.auth.getUser();
  if(identityError||identity?.user?.id!==activeUser.id)return {stale:true};
  // The current cl360-apply web flow still writes to the historical CRM. Never infer canonical readiness from a complete catalogue alone.
  return recruiterEntry.decision({location,member:membership,authorized,source,assigned,canonicalIntakeReady:false});
 }catch{return null;}
}
async function checkAuth(){
  if(!db){$("login-error").textContent="No se pudo cargar la biblioteca de autenticación. Revisa tu conexión.";return;}
  const {data:{user:activeUser}}=await db.auth.getUser();
  if(!activeUser){authScreen(true);return;}
  const {data:membership,error}=await db.from("workspace_members").select("role,status").eq("workspace_id",WS).eq("user_id",activeUser.id).eq("status","active").maybeSingle();
  if(error||!membership||!["owner","admin","manager","sales","support"].includes(membership.role)){
    if(!error&&!membership){
      const [pending,profile]=await Promise.all([db.from("workspace_members").select("role,status").eq("workspace_id",WS).eq("user_id",activeUser.id).maybeSingle(),db.from("cl360_recruiter_profiles").select("user_id,display_name,status,team_id").eq("workspace_id",WS).eq("user_id",activeUser.id).maybeSingle()]);
      if(!pending.error&&!profile.error&&pending.data?.role==="viewer"&&pending.data?.status==="inactive"&&profile.data?.status==="active"&&profile.data?.team_id){await mountTeamPilot(activeUser,profile.data);return;}
    }
    if(!error){
      // Only a verified SaaS role can redirect, never granting access to CRM.
      const decision=await entryDecision(activeUser,membership);
      if(decision?.stale)return;
      if(decision?.redirect){location.replace(new window.URL(decision.redirect,location.origin).href);return;}
    }
    await db.auth.signOut();authScreen(true);$("login-error").textContent="Tu cuenta todavía no tiene acceso a este CRM.";return;
  }
  const decision=await entryDecision(activeUser,membership);
  if(decision?.stale)return;
  if(decision?.redirect){location.replace(new window.URL(decision.redirect,location.origin).href);return;}
  user=activeUser;staffRole=membership.role;canLoad=true;showModernRecruiterEntry(decision);await loadPersonalProfile(activeUser.id,staffRole);document.querySelector('[data-nav="equipo"]')?.classList.toggle("hide",!teamAdmin());syncRecruitmentShortcuts();document.querySelector('[data-nav="expedientes"]')?.classList.toggle("hide",!dossiersAllowed());$("dossier-mobile-link")?.classList.toggle("hide",!dossiersAllowed());navigate(viewFromLocation(),null,true);void checkFlyAvailability();$("signed").textContent=activeUser.email||"";authScreen(false);await load();void pollExecutiveNotifications();
}
const jobCatalogFields="id,slug,title,area,location,shift,details,status";
const publicWorkZoneUnavailable=error=>["42703","PGRST204"].includes(error?.code)&&/\bpublic_work_zone\b/i.test(error.message||"");
const loadJobCatalog=async()=>{
 const query=fields=>db.from("cl360_jobs").select(fields).eq("workspace_id",WS).order("title");
 const result=await query(jobCatalogFields+",public_work_zone");
 return publicWorkZoneUnavailable(result.error)?query(jobCatalogFields):result;
};
const validPublicWorkZone=value=>value.length<=80&&/^[\p{L}0-9][\p{L}\p{M}0-9 .,'’()\/-]*$/u.test(value)&&!/[0-9]{3,}/.test(value);
async function load(){
 if(!canLoad)return;
 $("refresh").disabled=true;
 const [c,j,f]=await Promise.all([
  db.from("cl360_candidates").select("id,full_name,phone,job_slug,area,experience,screening_data,stage,source,campaign_attribution,consent_at,assigned_user_id,last_contact_at,next_followup_at,created_at,submission_count").eq("workspace_id",WS).order("created_at",{ascending:false}).limit(500),
  loadJobCatalog(),
  db.from("cl360_followups").select("id,candidate_id,title,due_at,status,assigned_user_id,created_at,updated_at").eq("workspace_id",WS).order("due_at").limit(500)
 ]);
 $("refresh").disabled=false;
 if(c.error){working("No se pudo cargar la lista.");err(c.error);return;}
 if(j.error||f.error){err(j.error||f.error);return;}
 candidates=c.data||[];jobs=j.data||[];followups=f.data||[];
 const fromLink=new URLSearchParams(location.search).get("candidato");
 if(fromLink&&candidates.some(x=>x.id===fromLink))selected=fromLink;
 const now=Date.now(), active=new Set(["contacted","screening","interview"]);
 $("m-total").textContent=candidates.length;
 $("m-new").textContent=candidates.filter(x=>x.stage==="new").length;
 $("m-active").textContent=candidates.filter(x=>active.has(x.stage)).length;
 $("m-qualified").textContent=candidates.filter(x=>x.screening_data&&typeof x.screening_data==="object"&&Object.keys(x.screening_data).length>0).length;
 $("m-overdue").textContent=followups.filter(x=>x.status==="pending"&&new Date(x.due_at).getTime()<now).length;
 $("last-updated").textContent="Actualizado "+new Date().toLocaleTimeString("es-MX");
 renderCandidates();syncCandidateList();if(activeView==="candidatos"&&candidateListMode==="preliminary"&&dossiersAllowed())void renderDossiers("candidatos");renderFollowups();renderJobManagement();renderFlyAgents();
 renderHome();renderPipeline();renderMarketing();if(activeView==="marketing")void loadMarketingMeta();renderCrmAlerts();maybeNotifyOverdue();await loadConversations();
 if(selected){const still=candidates.find(x=>x.id===selected);if(still&&activeView==="candidatos")renderDetail(still);else if(!still){selected=null;$("detail").classList.add("hide");}}
}
function title(slug){return jobs.find(x=>x.slug===slug)?.title||slug||"Sin vacante";}
function renderJobManagement(){
 const manager=["owner","admin","manager"].includes(staffRole);
 $("new-job-form").classList.toggle("hide",!manager);
 const rows=jobs.map(j=>'<tr><td data-label="Vacante"><b>'+safe(j.title)+'</b><div class="small">'+safe(j.area)+'</div></td><td data-label="Zona pública">'+safe(j.public_work_zone||"Por confirmar")+'</td><td data-label="Estado"><span class="pill '+(j.status==="active"?"qualified":"")+'">'+safe(j.status==="active"?"Publicada":j.status==="paused"?"Pausada":"Cerrada")+'</span></td><td data-label="Acción">'+(manager?'<button type="button" class="mini-btn" data-job-toggle="'+safe(j.id)+'">'+(j.status==="active"?"Pausar":"Activar")+'</button> <button type="button" class="mini-btn" data-job-zone="'+safe(j.id)+'">Editar zona pública</button>':"—")+'</td></tr>').join("");
 $("job-management-list").innerHTML=jobs.length?'<table class="jobs-table"><thead><tr><th>Vacante</th><th>Zona pública</th><th>Estado</th><th>Acción</th></tr></thead><tbody>'+rows+'</tbody></table>':'<p class="empty">Aún no hay vacantes registradas.</p>';
 document.querySelectorAll("[data-job-zone]").forEach(btn=>btn.addEventListener("click",async()=>{
  if(!manager)return;
  const job=jobs.find(j=>j.id===btn.dataset.jobZone);if(!job)return;
  const entered=prompt("Zona pública para Andy (solo colonia o municipio, sin domicilios). Deja vacío para marcarla por confirmar.",job.public_work_zone||"");
  if(entered===null)return;
  const value=entered.trim();
  if(value&&!validPublicWorkZone(value)){err(new Error("Escribe una zona pública válida de hasta 80 caracteres, sin dirección exacta."));return;}
  const {error}=await db.from("cl360_jobs").update({public_work_zone:value||null}).eq("id",job.id).eq("workspace_id",WS);
  if(error)return err(publicWorkZoneUnavailable(error)?new Error("La zona pública aún no está habilitada en el catálogo."):error);
  await load();
 }));
 document.querySelectorAll("[data-job-toggle]").forEach(btn=>btn.addEventListener("click",async()=>{
  if(!manager)return;
  const job=jobs.find(j=>j.id===btn.dataset.jobToggle);if(!job)return;
  const next=job.status==="active"?"paused":"active";
  if(next==="active"&&!confirm("¿Publicar esta vacante en la página pública?"))return;
  const {error}=await db.from("cl360_jobs").update({status:next}).eq("id",job.id).eq("workspace_id",WS);
  if(error)return err(error);await load();
 }));
}
$("new-job-form").addEventListener("submit",async(e)=>{
 e.preventDefault();$("job-error").textContent="";
 if(!["owner","admin","manager"].includes(staffRole))return;
 const title=$("job-title").value.trim(),area=$("job-area").value.trim(),location=$("job-location").value.trim(),shift=$("job-shift").value.trim();
 const slug=title.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,70);
 const publicWorkZone=$("job-public-work-zone")?.value.trim()||"";
 if(publicWorkZone&&!validPublicWorkZone(publicWorkZone)){$("job-error").textContent="Escribe una zona pública válida, sin dirección exacta.";return;}
 const details=$("job-details").value.split("\n").map(t=>t.trim()).filter(Boolean);
 if(slug.length<3||!area||!location||!shift){$("job-error").textContent="Completa todos los campos.";return;}
 const {error}=await db.from("cl360_jobs").insert({workspace_id:WS,slug,area,title,location,shift,details,status:"paused",...(publicWorkZone?{public_work_zone:publicWorkZone}:{})});
 if(error){$("job-error").textContent=publicWorkZoneUnavailable(error)?"La zona pública aún no está habilitada en el catálogo.":"No se pudo guardar la vacante. Revisa si el nombre ya existe.";return;}
 e.target.reset();await load();
});
function renderCandidates(){
 const q=$("search").value.trim().toLocaleLowerCase("es-MX"), stage=$("filter-stage").value, turno=$("filter-turno").value;
 const matching=candidates.filter(x=>(!stage||x.stage===stage)&&(!turno||turno==="si"&&x.screening_data?.availability==="si"||turno==="revisar"&&["no","consultar"].includes(x.screening_data?.availability)||turno==="none"&&!x.screening_data?.availability)&&(!q||[x.full_name,x.phone,title(x.job_slug)].join(" ").toLocaleLowerCase("es-MX").includes(q)));
 if(!dossiersAllowed()||candidateListMode==="formal")$("result-count").textContent="("+matching.length+")";
 $("candidate-rows").innerHTML=matching.length?matching.map(x=>'<tr data-candidate="'+safe(x.id)+'" tabindex="0" role="button" aria-label="Abrir expediente de '+safe(x.full_name)+'"><td data-label="Candidato"><strong>'+safe(x.full_name)+'</strong><div class="small">'+safe(x.phone)+'</div></td><td data-label="Vacante">'+safe(title(x.job_slug))+'</td><td data-label="Etapa"><span class="pill '+safe(x.stage)+'">'+safe(stageNames[x.stage]||x.stage)+'</span></td><td data-label="Preentrevista"><span class="pill">'+safe(x.screening_data?.availability==="si"?"Turno disponible":["no","consultar"].includes(x.screening_data?.availability)?"Revisar turno":"Por confirmar")+'</span></td><td data-label="Registro">'+safe(fmt(x.created_at))+'</td></tr>').join(""):'<tr><td colspan="5" class="empty">'+(candidates.length?'No hay candidatos que coincidan con los filtros.':'Todavía no hay postulaciones. Los registros aparecerán aquí cuando una persona complete la preentrevista.')+'</td></tr>';
 document.querySelectorAll("[data-candidate]").forEach(row=>{
  const open=()=>{selected=row.dataset.candidate;renderDetail(candidates.find(x=>x.id===selected));if(window.matchMedia("(max-width: 820px)").matches){$("detail").scrollIntoView({behavior:"smooth",block:"start"});}};
  row.addEventListener("click",open);
  row.addEventListener("keydown",event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();open();}});
 });
}

function flyInsightsAt(now=Date.now()){
 const validDue=f=>Number.isFinite(new Date(f.due_at).getTime());
 const pending=followups.filter(f=>f.status==="pending"&&validDue(f));
 const overdue=pending.filter(f=>new Date(f.due_at).getTime()<now).sort((a,b)=>new Date(a.due_at)-new Date(b.due_at));
 const dueSoon=pending.filter(f=>new Date(f.due_at).getTime()>=now&&new Date(f.due_at).getTime()<=now+86400000).sort((a,b)=>new Date(a.due_at)-new Date(b.due_at));
 const newCandidates=candidates.filter(c=>c.stage==="new").sort((a,b)=>new Date(a.created_at)-new Date(b.created_at));
 const within=days=>candidates.filter(c=>{const created=new Date(c.created_at).getTime();return Number.isFinite(created)&&created>=now-days*86400000&&created<=now;}).length;
 return {overdue,dueSoon,newCandidates,pendingCount:followups.filter(f=>f.status==="pending").length,doneCount:followups.filter(f=>f.status==="done").length,
  registered7:within(7),registered30:within(30),hiredCount:candidates.filter(c=>c.stage==="hired").length,
  activeCount:candidates.filter(c=>["contacted","screening","interview"].includes(c.stage)).length};
}
function flyActionRow(heading,description,action,label){
 const row=document.createElement("div");row.className="fly-action-row";
 const info=document.createElement("div");
 const name=document.createElement("strong");name.textContent=heading;
 const detail=document.createElement("div");detail.className="small";detail.textContent=description;
 info.append(name,detail);row.append(info);
 if(action){const button=document.createElement("button");button.type="button";button.className="btn ghost";button.textContent=label;button.addEventListener("click",action);row.append(button);}
 return row;
}
// Métricas históricas derivadas exclusivamente de fechas registradas en el CRM.
function historicalStats(days,now=Date.now(),people=candidates,tasks=followups){
 const range=Number(days),start=now-range*86400000;
 const windowed=people.filter(c=>{const d=Date.parse(c.created_at);return Number.isFinite(d)&&d>=start&&d<=now;});
 const contacts=people.filter(c=>{const d=Date.parse(c.last_contact_at);return Number.isFinite(d)&&d>=start&&d<=now;});
 const created=tasks.filter(t=>{const d=Date.parse(t.created_at);return Number.isFinite(d)&&d>=start&&d<=now;});
 const completed=tasks.filter(t=>t.status==="done"&&Date.parse(t.updated_at)>=start&&Date.parse(t.updated_at)<=now);
 const count=range===7?7:range===30?5:13;
 const step=range*86400000/count;
 const buckets=Array.from({length:count},(_,i)=>{
  const from=start+i*step,to=i===count-1?now:start+(i+1)*step;
  const n=windowed.filter(c=>{const d=Date.parse(c.created_at);return d>=from&&(i===count-1?d<=to:d<to);}).length;
  const label=new Date(from).toLocaleDateString("es-MX",{day:"numeric",month:"short"});
  return {label,count:n};
 });
 return {range,registrations:windowed.length,contacts:contacts.length,tasksCreated:created.length,
  currentlyDone:completed.length,buckets};
}
function renderHistory(){
 const select=$("fly-history-period"),summary=$("fly-history-summary"),chart=$("fly-history-chart");
 if(!select||!summary||!chart)return;
 const n=historicalStats(Number(select.value));summary.replaceChildren();chart.replaceChildren();
 const stats=[
  ["Postulaciones recibidas",n.registrations],
  ["Candidatos con contacto registrado",n.contacts],
  ["Tareas creadas",n.tasksCreated],
  ["Tareas marcadas como completadas",n.currentlyDone]
 ];
 for(const [label,value] of stats){
  const block=document.createElement("div");block.className="historical-stat";
  const digit=document.createElement("strong");digit.textContent=String(value);
  const caption=document.createElement("span");caption.textContent=label;
  block.append(digit,caption);summary.append(block);
 }
 const max=Math.max(1,...n.buckets.map(b=>b.count));
 for(const b of n.buckets){
  const item=document.createElement("div");item.className="historical-bar-item";
  const count=document.createElement("span");count.textContent=String(b.count);
  const bar=document.createElement("div");bar.className="historical-bar";
  bar.style.height=Math.max(3,Math.round(110*b.count/max))+"px";
  bar.setAttribute("title",b.count+" postulaciones desde "+b.label);
  const label=document.createElement("small");label.textContent=b.label;
  item.append(count,bar,label);chart.append(item);
 }
 const foot=document.createElement("p");foot.className="small historical-foot";
 foot.textContent="Actividad histórica del CRM. Los contactos se basan en la última fecha registrada por candidato; las tareas completadas usan su última actualización. No representa llamadas de WhatsApp ni tiempos exactos de contratación. Máximo 500 candidatos y 500 tareas cargadas.";
 chart.after(foot);const previous=chart.parentElement.querySelectorAll(".historical-foot");
 for(const element of [...previous].slice(0,-1))element.remove();
}
let browserReminderEnabled=false,alertTimer=null,previousReminderSignature="";
function alertItems(now=Date.now(),tasks=followups){
 return tasks.filter(t=>t.status==="pending"&&Number.isFinite(Date.parse(t.due_at))&&Date.parse(t.due_at)<now)
  .sort((a,b)=>Date.parse(a.due_at)-Date.parse(b.due_at));
}
function renderCrmAlerts(){
 const badge=$("crm-alerts-count"),list=$("crm-alerts-list");
 list.replaceChildren();
 const events=window.CL360Alerts?.collect(messengerContacts,followups,user?.id)||[];
 badge.hidden=!events.length;badge.textContent=String(events.length);
 if(messengerUnavailable||conversationsLoadError){const p=document.createElement("p");p.className="small";p.textContent="Consulta parcial: actualiza el CRM para revisar ambos canales.";list.append(p);}
 if(!events.length){const p=document.createElement("p");p.className="small";p.textContent="Sin alertas prioritarias detectadas en los registros cargados.";list.append(p);return;}
 for(const event of events.slice(0,30)){
  const contact=messengerContacts.find(x=>x.id===event.id),task=followups.find(x=>x.id===event.id);
  const c=task&&candidates.find(x=>x.id===task.candidate_id);
  const heading=window.CL360Alerts.labels[event.type];
  const detail=contact?(contact.display_name||"Contacto de Facebook"):task?((c?.full_name||"Candidato")+" · "+fmt(task.due_at)):"Caso por revisar";
  list.append(flyActionRow(heading,detail,()=>{if(contact)openMessenger(contact);else if(c)openCandidate(c.id);else navigate("seguimientos");$("crm-alerts-panel").classList.add("hide");},"Revisar"));
 }
 if(events.length>30)list.append(flyActionRow("Más alertas","Consulta todos los casos en el centro de seguimiento.",()=>navigate("seguimientos"),"Abrir centro"));
}
let executiveAlertRunning=false,executiveAlertOwner=null,executiveAlertCounts={};
async function pollExecutiveNotifications(){
 if(!canLoad||!user?.id||!["owner","admin","manager"].includes(staffRole)||executiveAlertRunning)return;
 executiveAlertRunning=true;const owner=user.id;
 const valid=()=>canLoad&&user?.id===owner;
 try{
 const count=async(table,field,value)=>{try{const result=await db.from(table).select("id",{count:"exact",head:true}).eq("workspace_id",WS).eq(field,value);return result.error?null:result.count;}catch{return null;}};
 const [waiting,fresh]=await Promise.all([count("cl360_conversations","status","waiting"),count("cl360_candidates","stage","new")]);
 if(!valid())return;if(executiveAlertOwner!==owner){executiveAlertOwner=owner;executiveAlertCounts={};}
 const list=$("crm-alerts-list");if(!list)return;
 list.querySelector("[data-executive-alerts]")?.remove();
 const section=document.createElement("div");section.dataset.executiveAlerts="true";
 const items=[[waiting,"Conversaciones en espera","conversaciones","waiting"],[fresh,"Candidatos nuevos","candidatos","fresh"]];
 for(const [n,label,target,key] of items){
 if(n==null){section.append(flyActionRow(label,"Datos no disponibles",()=>navigate(target),"Revisar"));continue;}
 if(n>0)section.append(flyActionRow(label+" · "+n,"Pendientes actuales",()=>{navigate(target);$("crm-alerts-panel").classList.add("hide");},"Abrir"));
 if(!valid())return;executiveAlertCounts[key]=n;
 }
 if(!valid())return;list.prepend(section);
 }finally{executiveAlertRunning=false;}
}
function maybeNotifyOverdue(){
 if(!browserReminderEnabled||!canLoad||!user?.id||!operationsLoaded||messengerUnavailable||conversationsLoadError)return;
 const actor=user.id;
 const events=window.CL360Alerts?.collect(messengerContacts,followups,actor)||[];
 void window.CL360Alerts?.notify(actor,events,()=>canLoad&&user?.id===actor&&browserReminderEnabled,routeBase.href).catch(()=>{$("crm-notification-status").textContent="No se pudo mostrar el aviso. Revisa las alertas dentro del CRM.";});
}
async function pollDueTasks(){
 if(!canLoad||document.hidden)return;
 const {data,error}=await db.from("cl360_followups").select("id,candidate_id,title,due_at,status,assigned_user_id,created_at,updated_at")
  .eq("workspace_id",WS).eq("status","pending").order("due_at").limit(500);
 if(error)return;
 followups=[...followups.filter(t=>t.status!=="pending"),...(data||[])];
 renderCrmAlerts();maybeNotifyOverdue();
 if(activeView==="inicio"){if(!document.querySelector(".priority-quick-form")){renderFlyAgents();renderHome();}$("m-overdue").textContent=alertItems().length;}
 if(activeView==="fly")renderFlyAgents();
 if(activeView==="seguimientos"){renderFollowups();renderOperationsCenter();}
}
let supervisorMarketingVersion=0;
async function renderFlySupervisor(r){
 const review=$("fly-review-list");if(!review||!canLoad)return;
 const view=review.closest("[data-view]");if(!view)return;
 let panel=$("fly-supervisor");if(!panel){panel=document.createElement("section");panel.id="fly-supervisor";panel.className="panel";view.prepend(panel);}
 const version=++supervisorMarketingVersion;
 panel.replaceChildren();
 const heading=document.createElement("h2");heading.textContent="Fly Supervisor · Prioridades del equipo";panel.append(heading);
 const note=document.createElement("p");note.className="small";note.textContent="Coordinación por reglas sobre los registros disponibles del CRM. Astrid conserva el control de las decisiones y acciones.";panel.append(note);
 const items=document.createElement("div");panel.append(items);
 const add=(agent,detail,target)=>items.append(flyActionRow(agent,detail,()=>navigate(target),"Revisar"));
 if(r.overdue.length)add("P1 · Fly Operations",r.overdue.length+" seguimientos vencidos.","seguimientos");
 if(conversationsLoadError)add("P1 · Andy","Bandeja no disponible; actualiza antes de evaluar pendientes.","conversaciones");
 else {const waiting=threads.filter(t=>t.status==="waiting").length;const human=threads.filter(t=>t.status==="human").length;add(waiting?"P1 · Andy":"Andy",waiting+" conversaciones en espera; "+human+" tomadas por una persona (bandeja cargada).","conversaciones");}
 add(r.newCandidates.length?"P2 · Fly Recruitment":"Fly Recruitment",r.newCandidates.length+" expedientes nuevos sin contactar.","candidatos");
 add("P2 · Fly Operations",r.dueSoon.length+" seguimientos próximos en 24 horas.","seguimientos");
 const status=document.createElement("p");status.className="small";status.textContent="Fly Marketing: consultando sincronización…";items.append(status);
 try{const result=await db.from("evolution_meta_assigned_metrics").select("campaign_name,synced_at,spend,impressions,clicks").eq("workspace_id",WS);
 if(version!==supervisorMarketingVersion||!canLoad)return;
 status.remove();
 if(result.error||!result.data?.length)add("P2 · Fly Marketing","Estadísticas no disponibles; verifica sincronización y permisos.","marketing");
 else {const rows=result.data;const stale=rows.filter(x=>!Number.isFinite(Date.parse(x.synced_at))||Date.now()-Date.parse(x.synced_at)>3*3600000).length;const missing=rows.filter(x=>x.spend==null||x.impressions==null||x.clicks==null).length;add(stale||missing?"P2 · Fly Marketing":"Fly Marketing",rows.length+" campañas con resumen; "+stale+" desactualizadas y "+missing+" con métricas incompletas.","marketing");}
 add("Fly Reporting","Consulta y descarga el reporte diario en Marketing.","marketing");
 }catch{if(version===supervisorMarketingVersion&&canLoad)status.textContent="Fly Marketing: no fue posible consultar estadísticas.";}
}
let executiveBriefVersion=0;
async function refreshExecutiveBrief(){
 const panel=$("executive-brief");if(!panel||!canLoad||activeView!=="executive")return;
 const owner=user?.id,version=++executiveBriefVersion;
 const valid=()=>canLoad&&panel.isConnected&&user?.id===owner&&version===executiveBriefVersion;
 const content=panel.querySelector("[data-brief-content]");content.textContent="Consultando prioridades…";
 const count=async(table,filters)=>{try{let q=db.from(table).select("id",{count:"exact",head:true}).eq("workspace_id",WS);q=filters(q);const result=await q;return result.error?null:result.count;}catch{return null;}};
 const now=new Date(),date=now.toISOString();
 const [overdue,waiting,fresh,upcoming,ads]=await Promise.all([
 count("cl360_followups",q=>q.eq("status","pending").lt("due_at",date)),
 count("cl360_conversations",q=>q.eq("status","waiting")),
 count("cl360_candidates",q=>q.eq("stage","new")),
 count("cl360_followups",q=>q.eq("status","pending").gte("due_at",date).lte("due_at",new Date(now.getTime()+86400000).toISOString())),
 (async()=>{try{return await db.from("evolution_meta_assigned_metrics").select("synced_at,spend,impressions,clicks").eq("workspace_id",WS);}catch{return {error:true};}})()
 ]);
 if(!valid())return;
 content.replaceChildren();const dateLabel=document.createElement("p");dateLabel.className="small";dateLabel.textContent="Consultado: "+now.toLocaleString("es-MX",{timeZone:"America/Mexico_City"})+" · Diagnóstico por reglas, sin consumir cuota de Gemini.";content.append(dateLabel);
 const rows=[[overdue,"P1 · Seguimientos vencidos","Revisa primero las tareas atrasadas.","seguimientos"],[waiting,"P1 · Conversaciones en espera","Atiende las conversaciones pendientes de intervención humana.","conversaciones"],[fresh,"P2 · Candidatos nuevos","Revisa expedientes y organiza el primer contacto.","candidatos"],[upcoming,"P2 · Próximas 24 horas","Consulta la agenda de seguimientos.","seguimientos"]];
 let alerts=0,unknown=false;
 for(const [n,label,detail,target] of rows){if(n===null){unknown=true;content.append(flyActionRow(label,"Datos no disponibles. Verifica conexión y permisos.",()=>navigate(target),"Revisar"));}else if(n>0){alerts++;content.append(flyActionRow(label+" · "+n,detail,()=>navigate(target),"Abrir"));}}
 if(ads.error||!ads.data?.length){unknown=true;content.append(flyActionRow("P2 · Marketing","Estadísticas no disponibles. Revisa sincronización y permisos.",()=>navigate("marketing"),"Revisar"));}
 else{const stale=ads.data.filter(x=>!Number.isFinite(Date.parse(x.synced_at))||now.getTime()-Date.parse(x.synced_at)>10800000).length;const missing=ads.data.filter(x=>x.spend==null||x.impressions==null||x.clicks==null).length;if(stale||missing){alerts++;content.append(flyActionRow("P2 · Marketing",stale+" resúmenes desactualizados; "+missing+" con métricas incompletas. No evalúes el rendimiento hasta verificar los datos.",()=>navigate("marketing"),"Revisar"));}}
 if(!alerts&&!unknown)content.append(flyActionRow("Sin pendientes detectados","No se encontraron alertas en los indicadores consultados."));
}
async function refreshExecutiveGoals(){
 const panel=$("executive-goals");if(!panel||!canLoad||!["owner","admin","manager"].includes(staffRole))return;
 const owner=user?.id,valid=()=>canLoad&&panel.isConnected&&user?.id===owner;
 const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Mexico_City",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
 const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));const day=new Date(p.year+"-"+p.month+"-"+p.day+"T00:00:00Z");day.setUTCDate(day.getUTCDate()-((day.getUTCDay()+6)%7));const start=day.toISOString().slice(0,10);day.setUTCDate(day.getUTCDate()+7);const end=day.toISOString().slice(0,10);
 const from=start+"T00:00:00-06:00",until=end+"T00:00:00-06:00";
 panel.replaceChildren();const h=document.createElement("h3");h.textContent="Objetivos de la semana";panel.append(h);const note=document.createElement("p");note.className="small";note.textContent="Semana desde "+start+" hasta antes del "+end+" · Ciudad de México. Contactos: expedientes cuya última fecha de contacto corresponde a esta semana, no número de llamadas.";panel.append(note);
 const status=document.createElement("p");status.setAttribute("role","status");status.textContent="Consultando metas…";panel.append(status);
 try{
 const count=field=>db.from("cl360_candidates").select("id",{count:"exact",head:true}).eq("workspace_id",WS).gte(field,from).lt(field,until);
 const [goal,apps,contacts]=await Promise.all([db.from("cl360_weekly_goals").select("applications_target,contacts_target").eq("workspace_id",WS).eq("week_start",start).maybeSingle(),count("created_at"),count("last_contact_at")]);
 if(!valid())return;if(goal.error){status.textContent="No fue posible cargar metas. Verifica permisos.";return;}
 status.textContent=goal.data?"Metas registradas":"Configura las metas de esta semana.";
 const form=document.createElement("form");form.style.cssText="display:grid;gap:10px";
 const fields=[["Postulaciones nuevas",goal.data?.applications_target,apps],["Expedientes contactados",goal.data?.contacts_target,contacts]];
 const inputs=[];
 for(const [name,target,result] of fields){const label=document.createElement("label");label.textContent=name+" · avance: "+(result.error||result.count==null?"No disponible":result.count)+(target?" / "+target:"");const input=document.createElement("input");input.type="number";input.min="1";input.max="10000";input.step="1";input.required=true;input.className="field";input.value=target??"";input.placeholder="Meta semanal";label.append(input);form.append(label);inputs.push(input);if(target&&!result.error&&result.count!=null){const progress=document.createElement("progress");progress.max=target;progress.value=Math.min(target,result.count);progress.style.width="100%";progress.setAttribute("aria-label",name);form.append(progress);}}
 const save=document.createElement("button");save.type="submit";save.className="btn yellow";save.textContent="Guardar objetivos";form.append(save);panel.append(form);
 form.onsubmit=async e=>{e.preventDefault();if(!valid()||save.disabled)return;save.disabled=true;try{const result=await db.from("cl360_weekly_goals").upsert({workspace_id:WS,week_start:start,applications_target:Number(inputs[0].value),contacts_target:Number(inputs[1].value)},{onConflict:"workspace_id,week_start"});if(!valid())return;if(result.error){status.textContent="No se pudieron guardar los objetivos.";return;}await refreshExecutiveGoals();}catch{if(valid())status.textContent="Error al guardar objetivos.";}finally{save.disabled=false;}};
 }catch{if(valid())status.textContent="No se pudieron consultar los objetivos.";}
}
function mountExecutiveReports(){
 const panel=document.createElement("details");panel.id="executive-reports";panel.style.cssText="border:1px solid #dce6f1;border-radius:12px;padding:14px;margin:12px 0";
 const heading=document.createElement("summary");heading.textContent="Centro de reportes ejecutivos";heading.style.cssText="font-weight:700;cursor:pointer";panel.append(heading);
 const desc=document.createElement("p");desc.className="small";desc.textContent="Reportes bajo demanda con indicadores agregados del CRM. No consumen cuota de Gemini. Los periodos usan horario de Ciudad de México.";panel.append(desc);
 const select=document.createElement("select");select.className="field";select.setAttribute("aria-label","Tipo de reporte");
 for(const [value,label] of [["morning","Inicio del día"],["close","Cierre del día"],["week","Semana actual"],["month","Mes actual"]]){const o=document.createElement("option");o.value=value;o.textContent=label;select.append(o);}
 const controls=document.createElement("div");controls.style.cssText="display:flex;gap:8px;flex-wrap:wrap";const generate=document.createElement("button");generate.type="button";generate.className="btn yellow";generate.textContent="Generar reporte";const download=document.createElement("button");download.type="button";download.className="btn ghost";download.textContent="Descargar TXT";download.disabled=true;controls.append(select,generate,download);panel.append(controls);
 const output=document.createElement("div");output.setAttribute("role","status");output.style.cssText="margin-top:12px;white-space:pre-wrap;overflow-wrap:anywhere";panel.append(output);
 let saved="",filename="",version=0;
 select.onchange=()=>{version++;saved="";download.disabled=true;generate.disabled=false;output.textContent="Genera un reporte para el periodo seleccionado.";};
 download.onclick=()=>{if(!saved||!canLoad||!panel.isConnected)return;const href=window.URL.createObjectURL(new Blob([saved],{type:"text/plain;charset=utf-8"}));const a=document.createElement("a");a.href=href;a.download=filename;a.click();setTimeout(()=>window.URL.revokeObjectURL(href),1000);};
 generate.onclick=async()=>{
 if(!canLoad||!panel.isConnected||!["owner","admin","manager"].includes(staffRole))return;
 const owner=user?.id,run=++version,kind=select.value,valid=()=>canLoad&&panel.isConnected&&user?.id===owner&&run===version;
 generate.disabled=true;download.disabled=true;saved="";output.textContent="Consultando indicadores…";
 try{
 const now=new Date(),parts=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:"America/Mexico_City",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now).map(x=>[x.type,x.value]));
 const day=new Date(parts.year+"-"+parts.month+"-"+parts.day+"T00:00:00Z"),today=day.toISOString().slice(0,10),monday=new Date(day);monday.setUTCDate(day.getUTCDate()-((day.getUTCDay()+6)%7));const weekStart=monday.toISOString().slice(0,10);
 if(kind==="week")day.setTime(monday.getTime());if(kind==="month")day.setUTCDate(1);
 const start=day.toISOString().slice(0,10),from=start+"T00:00:00-06:00",until=now.toISOString();
 const count=async(table,filter)=>{try{const result=await filter(db.from(table).select("id",{count:"exact",head:true}).eq("workspace_id",WS));return result.error?null:result.count;}catch{return null;}};
 const period=(q,field)=>q.gte(field,from).lte(field,until);
 const [apps,contacts,tasks,overdue,waiting,fresh,goals,ads]=await Promise.all([
 count("cl360_candidates",q=>period(q,"created_at")),count("cl360_candidates",q=>period(q,"last_contact_at")),count("cl360_followups",q=>period(q,"created_at")),count("cl360_followups",q=>q.eq("status","pending").lt("due_at",until)),count("cl360_conversations",q=>q.eq("status","waiting")),count("cl360_candidates",q=>q.eq("stage","new")),
 Promise.resolve(db.from("cl360_weekly_goals").select("applications_target,contacts_target").eq("workspace_id",WS).eq("week_start",weekStart).maybeSingle()).catch(()=>({error:true})),
 Promise.resolve(db.from("evolution_meta_assigned_metrics").select("period_start,period_end,currency,spend,impressions,clicks,synced_at").eq("workspace_id",WS).limit(20)).catch(()=>({error:true}))
 ]);
 if(!valid())return;const v=n=>n==null?"No disponible":String(n);const lines=["CONEXIÓN LABORAL 360 · "+select.options[select.selectedIndex].textContent.toUpperCase(),"Generado: "+now.toLocaleString("es-MX",{timeZone:"America/Mexico_City"}),"Periodo operativo: "+start+" hasta el momento de consulta ("+today+").","", "RESULTADOS DEL PERIODO","Postulaciones nuevas: "+v(apps),"Expedientes cuya última fecha de contacto cae en el periodo: "+v(contacts),"Seguimientos creados: "+v(tasks),"","PENDIENTES ACTUALES (no históricos)","Seguimientos vencidos: "+v(overdue),"Conversaciones en espera: "+v(waiting),"Expedientes en etapa nueva: "+v(fresh)];
 if(kind==="week"){lines.push("","METAS SEMANALES");if(goals.error)lines.push("No disponibles");else if(!goals.data)lines.push("Sin metas configuradas");else for(const [label,actual,target] of [["Postulaciones",apps,goals.data.applications_target],["Contactos",contacts,goals.data.contacts_target]])lines.push(label+": "+v(actual)+" / "+target+(actual==null?"":" · "+Math.round(actual/target*100)+"% · faltan "+Math.max(0,target-actual)));}
 lines.push("","MARKETING · Periodos independientes del reporte operativo");if(ads.error||!ads.data?.length)lines.push("Datos no disponibles");else for(const a of ads.data)lines.push(a.period_start+" a "+a.period_end+" · inversión "+v(a.spend)+" "+(a.currency||"")+" · impresiones "+v(a.impressions)+" · clics "+v(a.clicks)+" · "+(!Number.isFinite(Date.parse(a.synced_at))||now.getTime()-Date.parse(a.synced_at)>10800000?"sincronización desactualizada":"sincronización reciente"));
 lines.push("","PRIORIDADES RECOMENDADAS (reglas Compás Fly)");if(overdue>0)lines.push("• Atender seguimientos vencidos.");if(waiting>0)lines.push("• Atender conversaciones en espera.");if(fresh>0)lines.push("• Organizar el primer contacto de expedientes nuevos.");if([overdue,waiting,fresh].some(x=>x==null))lines.push("• Verificar indicadores no disponibles.");if(overdue===0&&waiting===0&&fresh===0)lines.push("• Mantener seguimiento de la operación.");
 lines.push("","Notas: no se contabilizan entrevistas ni contrataciones del periodo sin fechas específicas. Contactos no equivale a número de llamadas. No se suman periodos publicitarios superpuestos. Este reporte no es un histórico inmutable.");
 saved=lines.join("\n");filename="CL360-"+kind+"-"+today+".txt";output.textContent=saved;download.disabled=false;
 }catch{if(valid())output.textContent="No fue posible generar el reporte.";}finally{if(valid())generate.disabled=false;}
 };
 return panel;
}

function andyRegistrationPeriod(question,now=Date.now()){
 const q=String(question||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/s\s*emana/g,"semana").replace(/candid[a-z]*tos?/g,"candidatos");
 if(!/candidat|postul|expedient|registro|registre|registrad|altas/.test(q)||!/cuant|numer|total|registr|altas/.test(q))return null;
 if(/contrat|contactad|entrevist|pendiente|sin contactar|mi[s]? candidato|por vacante/.test(q))return null;
 const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Mexico_City",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(now));
 const get=t=>Number(parts.find(x=>x.type===t).value);
 const today=new Date(Date.UTC(get("year"),get("month")-1,get("day")));
 const shift=(d,n)=>new Date(d.getTime()+n*86400000);
 let start=today,end=shift(today,1),label="hoy";
 if(/semana/.test(q)){start=shift(today,-((today.getUTCDay()+6)%7));label="esta semana";if(/pasada|anterior/.test(q)){end=start;start=shift(start,-7);label="la semana pasada";}}
 else if(/mes/.test(q)){start=new Date(Date.UTC(today.getUTCFullYear(),today.getUTCMonth(),1));label="este mes";if(/pasado|anterior/.test(q)){end=start;start=new Date(Date.UTC(today.getUTCFullYear(),today.getUTCMonth()-1,1));label="el mes pasado";}}
 else if(/ayer/.test(q)){end=today;start=shift(today,-1);label="ayer";}
 else if(/ultim[oa]s?\s+(7|30|90)\s*dias/.test(q)){const days=Number(q.match(/ultim[oa]s?\s+(7|30|90)\s*dias/)[1]);start=shift(today,-days+1);label="los últimos "+days+" días";}
 else if(!/hoy|dia de hoy/.test(q))return null;
 const iso=d=>d.toISOString().slice(0,10);
 return {from:iso(start)+"T00:00:00-06:00",until:iso(end)+"T00:00:00-06:00",label,dates:iso(start)+" a "+iso(shift(end,-1))};
}
async function andyRegistrationAnswer(question){
 const period=andyRegistrationPeriod(question);if(!period)return null;
 const result=await db.from("cl360_candidates").select("id",{count:"exact",head:true}).eq("workspace_id",WS).gte("created_at",period.from).lt("created_at",period.until);
 if(result.error||!Number.isInteger(result.count))return {text:"No pude consultar el total de postulaciones de "+period.label+". Actualiza el CRM e inténtalo nuevamente."};
 const n=result.count;return {text:(n===0?"Por ahora no encuentro postulaciones registradas "+period.label+".":n===1?"Encontré una postulación registrada "+period.label+".":"Encontré "+n+" postulaciones registradas "+period.label+".")+" Es el total del equipo, sin contar los chats de Messenger ni los expedientes eliminados. "+(n===0?"Podemos revisar las conversaciones para ver cuáles necesitan seguimiento.":"Si quieres, puedes revisar los expedientes en Candidatos."),target:"candidatos",topic:"candidatos registrados"};
}

function privateAndyAnswer(question,selected){
 const norm=v=>String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
 const q=norm(question), now=Date.now(), groups=buildOperationsGroups(messengerContacts,threads,candidates,followups,now,"mine",user?.id);
 const matches=[...candidates.map(c=>({kind:"candidate",id:c.id,name:c.full_name})),...messengerContacts.filter(x=>!x.candidate_id).map(x=>({kind:"messenger",id:x.id,name:x.display_name}))].filter(x=>norm(x.name).length>=3&&q.includes(norm(x.name)));
 const found=matches.length===1?matches[0]:matches.length===0&&/su |sus |este |esta |candidato seleccionado|expediente|experiencia|telefono|vacante|seguimiento|estado|que dijo/.test(q)&&!/mis |cuantos|cuantas|todos|general|pendientes tengo/.test(q)?selected:null;
 if(matches.length>1)return {text:"Encontré más de un registro con ese nombre. ¿A cuál te refieres? Puedes elegirlo aquí.",links:matches};
 if(found){
  const c=candidates.find(x=>found.kind==="candidate"&&x.id===found.id),m=messengerContacts.find(x=>found.kind==="messenger"&&x.id===found.id);
  if(c){const tasks=followups.filter(f=>f.candidate_id===c.id&&f.status==="pending");let text;if(/telefono|numero|celular/.test(q))text=c.phone?"El teléfono registrado de "+c.full_name+" es "+c.phone+".":"Todavía no tenemos un teléfono registrado para "+c.full_name+".";else if(/experiencia/.test(q))text=c.experience?c.full_name+" declaró esta experiencia: "+c.experience+".":"Todavía no hay experiencia declarada en su expediente.";else if(/seguimiento|pendiente|agenda/.test(q))text=tasks.length?"Tiene "+tasks.length+" tareas pendientes. "+tasks.slice(0,5).map(f=>f.title+", para "+fmt(f.due_at)).join("; ")+".":"No encuentro seguimientos pendientes en su expediente.";else if(/ultimo contacto|cuando.*contact/.test(q))text=c.last_contact_at?"El último contacto registrado fue el "+fmt(c.last_contact_at)+".":"No encuentro una fecha de último contacto registrada.";else text=c.full_name+" está en la etapa "+(stageNames[c.stage]||c.stage||"sin registrar")+", para la vacante "+title(c.job_slug)+". "+(tasks.length?"Tiene "+tasks.length+" tareas pendientes.":"No tiene tareas pendientes registradas.")+" ¿Quieres saber su experiencia, teléfono o seguimiento?";return {text,links:[found],selected:found};}
  if(m){let text="";if(/que dijo|ultimo mensaje/.test(q))text=m.last_message_preview?"El último mensaje disponible dice: «"+m.last_message_preview+"».":"No tengo disponible el último mensaje.";else if(/telefono|experiencia/.test(q))text="Todavía no hay un expediente vinculado para confirmar ese dato. Podemos revisar su conversación antes de registrarlo.";else text=(m.display_name||"Este contacto")+" nos escribió por Messenger. Aún no tiene expediente vinculado y su estado es "+conversationLabel(messengerState(m))+". "+(m.intake?.call_requested?"Hay una solicitud de llamada que conviene revisar.":"Su última actividad fue el "+fmt(m.last_message_at)+".")+" Puedes abrir su conversación aquí.";return {text,links:[found],selected:found};}
  return {text:"El registro seleccionado ya no está disponible. Actualiza el CRM."};
 }
 if(/pendiente|hoy|agenda|prioridad|vencid|seguimiento|llamada/.test(q)){
  const active=groups.filter(g=>g.items.length);
  const rows=active.flatMap(g=>g.items.map(x=>({kind:x.kind,id:x.id,name:x.label,candidateId:x.candidateId})));
  return {text:(!operationsLoaded||messengerUnavailable||conversationsLoadError?"Aviso: consulta de canales incompleta.\n":"")+"Tus casos y los que están sin asignar:\n"+(active.length?active.map(g=>g.label+": "+g.items.length+"\n"+g.items.slice(0,3).map(x=>"• "+x.label+" — "+x.description).join("\n")).join("\n\n"):"No hay pendientes detectados en los registros cargados.")+"\n\nLas solicitudes detectadas requieren revisión humana.",links:rows.slice(0,8),target:"seguimientos"};
 }
 if(/vacante|puesto/.test(q))return {text:"Vacantes activas:\n"+jobs.filter(j=>j.status==="active").map(j=>title(j.slug)+" · "+(j.location||"Ubicación sin registrar")+" · "+(j.shift||"Turno sin registrar")).join("\n"),target:"vacantes"};
 if(/mensaje|conversacion|messenger|andy|rendimiento|resultado/.test(q))return {text:(!operationsLoaded||messengerUnavailable?"Messenger no disponible.":"Messenger: "+messengerContacts.length+" conversaciones cargadas; "+messengerContacts.filter(x=>x.candidate_id).length+" vinculadas a expedientes; "+messengerContacts.filter(x=>Number(x.andy?.sent_count)>0).length+" con respuesta de Andy.")+"\nExpedientes registrados: "+candidates.length,target:"conversaciones"};
 if(/candidato|postulante|expediente/.test(q))return {text:"Hay "+candidates.length+" expedientes cargados. Para consultar uno, abre Opciones para seleccionarlo o escribe su nombre completo.",target:"candidatos"};
 return {text:"No estoy segura de qué información necesitas. ¿Te refieres a un candidato, a tus pendientes o a los resultados del reclutamiento?"};
}

function andySmallTalk(question){
 const q=String(question||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[¿?¡!.,]/g,"").trim();
 if(/^(hola( andy)?|buenos dias|buenas tardes|buenas noches|que tal|como estas)$/.test(q))return {text:"¡Hola! Estoy lista para ayudarte. ¿Revisamos tus pendientes o quieres consultar algún candidato?"};
 if(/^(gracias( andy)?|muchas gracias|perfecto|excelente|muy bien)$/.test(q))return {text:"¡Con gusto! Si necesitas revisar algo más, aquí estoy."};
 if(/^(adios|hasta luego|nos vemos)$/.test(q))return {text:"¡Hasta luego! Cuando quieras retomamos el reclutamiento."};
 return null;
}
function andySpeechText(text){
 return String(text||"").replace(/^[•*-]\s*/gm,"").replace(/\s*\n+\s*/g,". ").replace(/\.{2,}/g,".").replace(/\s+/g," ").trim();
}
function andyContextQuestion(question,previous){
 const q=String(question||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
 if(previous&&/^(y\s+)?(hoy|ayer|esta semana|la semana pasada|este mes|el mes pasado|los ultimos (7|30|90) dias)[?!. ]*$/.test(q.replace(/^¿/,"")))return "Cuantos "+previous+" "+q.replace(/^¿/,"").replace(/^y\s+/,"");
 return question;
}
function andyAgendaReadPeriod(question,now=Date.now()){
 const q=andyUnderstand(question).q;
 if(!/\b(citas?|entrevistas?|agenda|calendario|llamadas?|seguimientos?|actividades?)\b/.test(q)||andyUnderstand(question).action)return null;
 if(!/\b(cuant[oa]s?|que|cuales|tengo|tenemos|hay|ver|consulta|dime|muestra|agenda|calendario)\b/.test(q))return null;
 const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Mexico_City",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(now));const get=k=>Number(parts.find(p=>p.type===k).value),today=new Date(Date.UTC(get("year"),get("month")-1,get("day")));
 const shift=(d,n)=>new Date(+d+n*86400000);let start=today,end=shift(today,1),label="hoy";
 if(/\bpasado manana\b/.test(q)){start=shift(today,2);end=shift(start,1);label="pasado mañana";}
 else if(/\bmanana\b/.test(q)){start=shift(today,1);end=shift(start,1);label="mañana";}
 else if(/\b(?:proxima semana|semana que viene|siguiente semana|esta semana)\b/.test(q)){start=shift(today,-((today.getUTCDay()+6)%7)+(/proxima|que viene|siguiente/.test(q)?7:0));end=shift(start,7);label=/proxima|que viene|siguiente/.test(q)?"la próxima semana":"esta semana";}
 else if(/\bayer\b/.test(q)){start=shift(today,-1);end=today;label="ayer";}
 else if(!/\bhoy\b/.test(q))return null;
 const iso=d=>d.toISOString().slice(0,10);return {from:iso(start)+"T00:00:00-06:00",until:iso(end)+"T00:00:00-06:00",label,kind:/\bentrevistas?\b/.test(q)?"interview":/\bllamadas?\b/.test(q)?"call":/\bcitas?\b/.test(q)?"appointment":"all"};
}
function andyContinueStaffAgenda(question,prior){
 if(!prior)return question;
 const q=andyUnderstand(question).q.replace(/[.,;:]+/g," ").trim();
 const period=q.match(/^(?:y )?(hoy|ayer|manana|pasado manana|esta semana|la proxima semana|la semana que viene|la siguiente semana|proxima semana)$/);
 if(!period)return question;
 const kind={interview:"entrevistas",call:"llamadas",appointment:"citas",all:"agenda"}[prior.kind];
 return kind?"Que "+kind+" tengo "+period[1]:question;
}
async function andyReadAgenda(question){
 const p=andyAgendaReadPeriod(question);if(!p)return null;const actor=user?.id;if(!actor)return {text:"Inicia sesión para consultar tu agenda."};
 const results=await Promise.all([db.from("cl360_followups").select("id,candidate_id,title,due_at,status,assigned_user_id").eq("workspace_id",WS).eq("assigned_user_id",actor).eq("status","pending").gte("due_at",p.from).lt("due_at",p.until).order("due_at").limit(500),db.from("cl360_weekly_work_records").select("full_name,appointment_at,appointment_status").eq("workspace_id",WS).eq("recruiter_user_id",actor).neq("appointment_status","cancelled").gte("appointment_at",p.from).lt("appointment_at",p.until).order("appointment_at").limit(500)]);
 if(!canLoad||user?.id!==actor)return {text:"La sesión cambió. Vuelve a consultar."};
 const [tasks,weekly]=results,filter=t=>p.kind==="all"||p.kind==="appointment"&&(/\bcitas?\b/i.test(t.title)||followupKind(t.title)==="interview")||followupKind(t.title)===p.kind;
 const rows=(tasks.data||[]).filter(filter),appointments=p.kind==="all"||p.kind==="appointment"?(weekly.data||[]):[];
 const fmtAgenda=v=>new Intl.DateTimeFormat("es-MX",{timeZone:"America/Mexico_City",dateStyle:"medium",timeStyle:"short"}).format(new Date(v));
 const lines=["Para "+p.label+" ("+p.from.slice(0,10)+(p.label.includes("semana")?" en adelante":"")+", hora de Guadalajara), en tu cuenta:"];
 if(tasks.error)lines.push("No pude consultar la agenda del CRM.");else{lines.push("Agenda CRM: "+rows.length+(tasks.data?.length===500?" o más":"")+" actividades pendientes del tipo solicitado.");for(const t of rows.slice(0,8))lines.push("• "+t.title+" · "+fmtAgenda(t.due_at));}
 if(p.kind==="appointment"||p.kind==="all"){if(weekly.error)lines.push("No pude consultar las citas del resumen semanal.");else{lines.push("Resumen semanal: "+appointments.length+(weekly.data?.length===500?" o más":"")+" citas con fecha registrada.");for(const t of appointments.slice(0,8))lines.push("• "+(t.full_name||"Sin nombre")+" · "+fmtAgenda(t.appointment_at));lines.push("Las dos fuentes se muestran por separado para no contar dos veces una misma cita. No incluyo citas sin fecha confirmada.");}}
 return {text:lines.join("\n"),target:"seguimientos",staffAgenda:tasks.error||(p.kind==="appointment"||p.kind==="all")&&weekly.error?null:{kind:p.kind,label:p.label}};
}
function andyPersonSearch(question){
 const q=andyUnderstand(question).q.replace(/[.,;:]/g," ").trim();
 if(andyUnderstand(question).action)return null;
 const m=q.match(/(?:informacion|datos|expediente|estado|seguimiento|experiencia|telefono|cita|sabes|conoces|hablame|cuentame)\s+(?:(?:sobre|acerca de|de|del|de la|para)\s+)?(?:la candidata|el candidato|candidata|candidato)?\s*(.+)$/);
 if(!m)return null;const name=m[1].replace(/\s+(?:por favor|gracias)$/,"").trim();
 if(!/^[a-zñ ]{3,100}$/.test(name)||/^(los|las|mis|todos|todas|una|un|que|cuantos|cuantas|hoy|manana|esta semana|candidatos|candidatas|reclutamiento|pendientes|publicidad|campanas|mi|su|sus)\b/.test(name))return null;
 return name.split(/\s+/).filter(Boolean);
}
async function andyWeeklyPerson(question){
 const terms=andyPersonSearch(question);if(!terms?.length)return null;const actor=user?.id;if(!actor)return null;
 const norm=v=>String(v??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
 const rows=[];for(let offset=0;offset<10000;offset+=200){const res=await db.from("cl360_weekly_work_records").select("full_name,zone,experience,information,viable,hired,departure,work_date,appointment_at,hired_on,week_start,source_sheet,source_row").eq("workspace_id",WS).eq("recruiter_user_id",actor).order("week_start",{ascending:false}).order("source_sheet").order("source_row").range(offset,offset+199);if(!canLoad||user?.id!==actor)return {text:"La sesión cambió. Vuelve a consultar."};if(res.error)return {text:"No pude consultar tus registros semanales.",target:"resumen"};rows.push(...(res.data||[]));if((res.data||[]).length<200)break;if(offset===9800)return {text:"La búsqueda supera el límite de consulta. Revisa el resumen semanal.",target:"resumen"};}
 const matches=rows.filter(r=>terms.every(t=>norm(r.full_name).split(/\s+/).some(w=>w===t)));
 if(!matches.length)return null;
 const owned=candidates.filter(c=>c.assigned_user_id===actor&&terms.every(t=>norm(c.full_name).split(/\s+/).includes(t)));
 if(matches.length>1||owned.length){return {text:"Encontré "+matches.length+" coincidencias en tu resumen semanal"+(owned.length?" y "+owned.length+" en tus expedientes CRM":"")+". No voy a combinar registros sin verificar que corresponden a la misma persona.\n"+matches.slice(0,8).map(r=>"• "+r.full_name+" · "+(r.zone||"Zona sin dato")+" · semana "+r.week_start).join("\n")+"\nRevisa el resumen semanal para distinguirlos.",target:"resumen"};}
 const r=matches[0],fmt=v=>v||"Sin registrar";
 return {text:"Encontré a "+r.full_name+" en tu resumen semanal (semana "+r.week_start+").\n• Zona: "+fmt(r.zone)+"\n• Experiencia: "+fmt(r.experience)+"\n• Observaciones: "+fmt(r.information)+"\n• Viabilidad registrada: "+fmt(r.viable)+"\n• Contratación: "+fmt(r.hired)+"\n• Cita: "+(r.appointment_at?new Intl.DateTimeFormat("es-MX",{timeZone:"America/Mexico_City",dateStyle:"medium",timeStyle:"short"}).format(new Date(r.appointment_at)):"Sin fecha confirmada")+"\nLos datos son los registrados por la reclutadora; no son una nueva evaluación.",target:"resumen"};
}
function andyDossierTerms(question){
 const u=andyUnderstand(question),q=u.q.replace(/[.,;:]/g," ").replace(/\s+/g," ").trim();if(u.action||u.negated||u.hypothetical||u.count)return null;
 const m=q.match(/(?:resumen|informacion|datos|expediente|estado|seguimiento|experiencia|telefono|cita|sabes|conoces|hablame|cuentame)\s+(?:sobre |acerca de |de la |del |de |para )?(?:(?:la |el )?candidat[oa] )?(.+)$/);
 if(!m)return null;const name=m[1].replace(/\s+(?:por favor|gracias)$/,"").trim();
 if(!/^[a-z ]{3,100}$/.test(name)||/^(los|las|mis|todos|todas|una|un|que|cuantos|cuantas|hoy|manana|esta semana|candidatos|candidatas|reclutamiento|pendientes|publicidad|campanas|mi|su|sus|resultados|equipo|trabajo|general|la semana|el mes|conversaciones|mensajes|ayer|meta|marketing|actividades|entrevistas|agenda)\b/.test(name))return null;
 return name.split(/\s+/);
}
async function andyDossierAnswer(question,valid){
 const terms=andyDossierTerms(question);if(!terms||!dossiersAllowed())return null;const actor=user?.id,admin=teamAdmin();
 const matchesName=v=>{const words=String(v??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9 ]/g," ").split(/\s+/);return terms.every(t=>words.includes(t));};
 const rows=[];for(let offset=0;offset<10000;offset+=200){let q=db.from("cl360_preliminary_dossiers").select("id,source_kind,display_name,summary,evidence,pending_fields").eq("workspace_id",WS);if(!admin)q=q.eq("owner_user_id",actor);const res=await q.order("id").range(offset,offset+199);if(!valid()||user?.id!==actor||!dossiersAllowed())return {text:"La sesión cambió. Vuelve a consultar."};if(res.error||!Array.isArray(res.data))return {text:"No pude consultar los expedientes autorizados. Actualiza el CRM."};rows.push(...res.data);if(res.data.length<200)break;if(offset===9800)return {text:"La consulta alcanzó su límite. Busca el nombre en Candidatos.",target:"expedientes"};}
 const hits=rows.filter(r=>matchesName(r.display_name)||(!r.evidence?.intake?.conflicts?.name&&matchesName(r.evidence?.intake?.fields?.name?.value)));
 const formal=candidates.filter(c=>(admin||c.assigned_user_id===actor)&&matchesName(c.full_name));
 if(!hits.length&&!formal.length)return null;
 if(hits.length+formal.length>1)return {text:"Encontré varias coincidencias autorizadas. No combinaré registros sin verificar su identidad.\n"+hits.slice(0,8).map(r=>"• "+(r.display_name||"Sin nombre")+" · "+(r.source_kind==="weekly"?"Registro semanal "+(r.evidence?.week_start||""):"Messenger")).concat(formal.slice(0,8).map(r=>"• "+r.full_name+" · Postulación formal")).join("\n")+"\nConsulta los expedientes para distinguirlos.",target:"expedientes"};
 if(formal.length){const c=formal[0];return {text:c.full_name+" · Postulación formal\nVacante: "+title(c.job_slug)+"\nEtapa registrada: "+(stageNames[c.stage]||c.stage)+"\nExperiencia registrada: "+(c.experience||"Sin información"),links:[{kind:"candidate",id:c.id,name:"Abrir expediente"}]};}
 const r=hits[0],e=r.evidence||{},i=e.intake||{},f=i.fields||{},val=k=>i.conflicts?.[k]?"Información contradictoria; revisar":f[k]?.value||"Sin información",lines=[r.display_name||"Contacto sin nombre confirmado",r.source_kind==="weekly"?"Origen: registro semanal "+(e.week_start||""):"Origen: Messenger · expediente preliminar",r.summary];
 if(r.source_kind==="weekly"){for(const [label,value] of [["Zona",e.zone],["Experiencia",e.experience],["Observación original",e.original_note],["Cita",e.appointment_at],["Contratación registrada",e.human_hired]])lines.push(label+": "+(value||"Sin información"));}
 else if(!i.declined){for(const [label,key] of [["Nombre declarado","name"],["Zona","zone"],["Experiencia","experience"],["Turno","shift"]])lines.push(label+": "+val(key));}
 lines.push("Pendiente de confirmar: "+((r.pending_fields||[]).join(", ")||"Sin campos señalados"));lines.push("Información de origen, pendiente de revisión humana.");return {text:lines.join("\n"),target:"expedientes"};
}
async function andyOperationalAnswer(question){
 const weeklyPerson=await andyWeeklyPerson(question);if(weeklyPerson)return weeklyPerson;
 const agendaRead=await andyReadAgenda(question);if(agendaRead)return agendaRead;
 const q=String(question||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
 if(/publicidad|campana|marketing|meta ads|inversion|impresiones|clics/.test(q)&&!/candidato seleccionado|su campaña/.test(q)){
  const result=await db.from("evolution_meta_assigned_metrics").select("campaign_name,period_start,period_end,spend,currency,impressions,clicks,synced_at").eq("workspace_id",WS);
  if(result.error||!result.data?.length)return {text:"No tengo estadísticas publicitarias disponibles en esta sesión. Revisa la sincronización en Marketing.",target:"marketing"};
  return {text:result.data.slice(0,8).map(x=>x.campaign_name+" ("+x.period_start+" a "+x.period_end+")\nInversión: "+(x.spend==null?"No disponible":x.spend+" "+(x.currency||""))+" · Impresiones: "+(x.impressions??"No disponible")+" · Clics: "+(x.clicks??"No disponible")).join("\n\n"),target:"marketing"};
 }
 if(/cuant|total|tasa|porcentaje|rendimiento|conversion/.test(q)&&/messenger|conversacion|mensaje|andy|derivacion/.test(q)){
  if(!operationsLoaded||messengerUnavailable)return {text:"Messenger no está disponible en esta consulta.",target:"conversaciones"};
  const period=andyRegistrationPeriod("cuantos candidatos "+q), rows=[...new Map(messengerContacts.map(x=>[x.id,x])).values()].filter(x=>!period||(Date.parse(x.last_message_at)>=Date.parse(period.from)&&Date.parse(x.last_message_at)<Date.parse(period.until)));
  const linked=rows.filter(x=>x.candidate_id),answered=rows.filter(x=>Number(x.andy?.sent_count)>0),waiting=rows.filter(x=>!["closed","archived"].includes(x.status)&&!x.assigned_user_id);
  return {text:"Messenger "+(period?period.label:"en los registros cargados")+":\n• Conversaciones: "+rows.length+"\n• Con respuesta de Andy: "+answered.length+"\n• Sin asignar: "+waiting.length+"\n• Vinculadas a expediente: "+linked.length+"\n• Vinculación: "+(rows.length?(100*linked.length/rows.length).toFixed(1)+"%":"No calculable")+"\n\nEl periodo se basa en la última actividad, no en la fecha de creación. Las respuestas son acumuladas.",target:"conversaciones"};
 }
 if(/cuant|total/.test(q)&&/contactad/.test(q)&&/candidat|postul/.test(q)){
  const p=andyRegistrationPeriod("cuantos candidatos "+q.replace(/contactad[oa]s?/g,""));if(!p)return null;
  const result=await db.from("cl360_candidates").select("id",{count:"exact",head:true}).eq("workspace_id",WS).gte("last_contact_at",p.from).lt("last_contact_at",p.until);
  return {text:result.error||!Number.isInteger(result.count)?"No pude consultar los contactos.":result.count+" expedientes tienen su último contacto registrado "+p.label+". No equivale a primeros contactos.",target:"candidatos"};
 }
 if(/que (puedo|debo) hacer|como (mejor|aument|organiz)|recomienda|prioriz|estrategia|diagnostico/.test(q)){
  const groups=buildOperationsGroups(messengerContacts,threads,candidates,followups,Date.now(),"mine",user?.id);
  return {text:(!operationsLoaded||messengerUnavailable||conversationsLoadError?"La consulta es parcial. ":"")+"Te sugiero revisar primero las tareas vencidas y las solicitudes de llamada, después las derivaciones pendientes y los expedientes sin seguimiento. En tus casos y los no asignados:\n"+groups.filter(g=>g.items.length).map(g=>"• "+g.label+": "+g.items.length).join("\n")+"\nConfirma interés y consentimiento antes de crear expedientes.",target:"seguimientos"};
 }
 return null;
}


function andyIntakeStep(d,answer,availableJobs){
 const norm=v=>String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[¿?¡!.,]/g,"").trim();
 const q=String(answer||"").trim(),n=norm(q),active=availableJobs.filter(j=>j.status==="active");
 const yes=/^(si|si autorizo|confirmo|si confirmo|si por favor)$/.test(n);
 const no=/^(no|no autorizo|no confirmo)$/.test(n);
 if(/^(cancelar|cancela|salir|cancelar registro)$/.test(n))return {done:true,text:"De acuerdo, cancelé el borrador. No guardé ningún dato."};
 if(d.step==="source"){
  if(/messenger|facebook/.test(n))return {done:true,text:"Para Messenger, primero abre la conversación y usa el registro vinculado, así conservamos su origen y evitamos duplicados.",target:"conversaciones"};
  if(!/whats\s*app|guasap|wasap/.test(n))return {text:"Por ahora puedo registrar altas de WhatsApp desde aquí. ¿Llegó por WhatsApp o Messenger?"};
  d.step="name";return {text:"Perfecto. ¿Cuál es su nombre completo?"};
 }
 if(d.step==="name"){
  if(q.length<3||q.length>120||!/^[\p{L}\p{M} .'-]+$/u.test(q)||q.split(/\s+/).length<2)return {text:"Escríbeme su nombre completo, por favor."};
  d.name=q;d.step="phone";return {text:"Gracias. ¿Cuál es su teléfono de contacto?"};
 }
 if(d.step==="phone"){
  let p=q.replace(/\D/g,"");if(p.length===13&&p.startsWith("521"))p=p.slice(3);else if(p.length===12&&p.startsWith("52"))p=p.slice(2);
  if(!/^[+0-9(). -]{10,30}$/.test(q)||p.length!==10)return {text:"Necesito un teléfono mexicano de 10 dígitos, con o sin +52."};
  d.phone=p;d.step="job";return {text:"¿Para qué vacante se postula? "+(active.length?"Tenemos: "+active.map(j=>j.title||j.slug).join("; ")+".":"No hay vacantes activas cargadas. Actualiza el CRM o cancela el registro.")};
 }
 if(d.step==="job"){
  const found=active.filter(j=>norm(j.title||j.slug)===n||norm(j.slug)===n);
  if(found.length!==1)return {text:"No encontré una coincidencia exacta entre las vacantes activas. Escribe uno de estos nombres: "+active.map(j=>j.title||j.slug).join("; ")+"."};
  d.job=found[0].slug;d.jobTitle=found[0].title||found[0].slug;d.step="experience";return {text:"¿Qué experiencia laboral declaró? Si todavía no lo sabes, escribe «sin dato»."};
 }
 if(d.step==="experience"){
  if(q.length>1000)return {text:"La descripción es demasiado larga. Resume la experiencia, por favor."};
  d.experience=/^(sin dato|no se|desconocida|omitir)$/.test(n)?"":q;d.step="consent";return {text:"Antes de registrar sus datos, ¿confirmas que la persona autorizó su tratamiento para reclutamiento conforme al aviso de privacidad? Responde sí o no."};
 }
 if(d.step==="consent"){
  if(no)return {done:true,text:"Entendido. Sin autorización no registraré sus datos. Borrador cancelado."};
  if(!yes)return {text:"Necesito una confirmación explícita de la autorización del candidato. Responde sí o no."};
  d.consent=true;d.step="confirm";return {text:"Revisa conmigo el expediente antes de guardarlo:\nNombre: "+d.name+"\nTeléfono: "+d.phone+"\nVacante: "+d.jobTitle+"\nExperiencia: "+(d.experience||"Sin dato")+"\nOrigen: WhatsApp\nEstado: Sin contactar\nAutorización: confirmada por ti.\n\nSi todo es correcto, escribe «confirmo» para guardar. También puedes escribir «cancelar»."};
 }
 if(d.step==="confirm"){
  if(no)return {done:true,text:"Cancelé el borrador. No se guardó ningún dato."};
  if(n!=="confirmo")return {text:"Para guardar el expediente escribe exactamente «confirmo». Si necesitas corregir algo, escribe «cancelar» y comienza de nuevo."};
  return {save:true};
 }
 return {done:true,text:"No pude continuar el borrador. Inicia un nuevo registro."};
}


function andyEditStep(d,answer,people,selection){
 const q=String(answer||"").trim(),norm=v=>String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim(),n=norm(q);
 if(/^(cancelar|cancela|cancelar cambio|salir)$/.test(n))return {done:true,text:"Cancelé el cambio. No modifiqué el expediente."};
 if(d.step==="candidate"){
  const matches=people.filter(c=>norm(c.full_name)===n);
  const c=n==="seleccionado"&&selection?.kind==="candidate"?people.find(c=>c.id===selection.id):matches.length===1?matches[0]:null;
  if(!c)return {text:"Necesito identificar un solo expediente. Escribe el nombre completo o elige uno en el selector y escribe «seleccionado»."};
  d.id=c.id;d.name=c.full_name;d.step="field";return {text:"Encontré a "+c.full_name+". ¿Quieres cambiar su etapa o agregar una nota de seguimiento? Escribe «etapa» o «nota»."};
 }
 if(d.step==="field"){
  if(!/^(etapa|estado|nota|observacion)$/.test(n))return {text:"Por ahora puedo cambiar la etapa o agregar una nota. ¿Cuál necesitas?"};
  d.field=/etapa|estado/.test(n)?"stage":"note";d.step="value";
  return {text:d.field==="stage"?"¿A qué etapa lo cambiamos? "+Object.values(stageNames).join(", ")+".":"¿Qué nota quieres agregar a su historial?"};
 }
 if(d.step==="value"){
  const c=people.find(c=>c.id===d.id);if(!c)return {done:true,text:"El expediente ya no está disponible. No hice cambios."};
  if(d.field==="stage"){
   const match=Object.entries(stageNames).find(([k,v])=>norm(k)===n||norm(v)===n);
   if(!match)return {text:"Elige una etapa válida: "+Object.values(stageNames).join(", ")+"."};
   d.value=match[0];d.before=c.stage;
   if(d.value===d.before)return {done:true,text:"El expediente ya se encuentra en esa etapa. No hice cambios."};
  }else{if(q.length<3||q.length>1500)return {text:"Escribe una nota de entre 3 y 1500 caracteres."};d.value=q;}
  d.step="confirm";return {text:"Voy a actualizar el expediente de "+d.name+".\n"+(d.field==="stage"?"Etapa actual: "+(stageNames[d.before]||d.before)+"\nNueva etapa: "+stageNames[d.value]:"Nota que agregaré: "+d.value)+"\n\nEscribe «confirmo» para guardar o «cancelar» para descartar."};
 }
 if(d.step==="confirm"){
  if(n!=="confirmo")return {text:"Escribe «confirmo» para autorizar el cambio o «cancelar»."};
  return {save:true};
 }
 return {done:true,text:"No pude continuar el cambio."};
}


function andyAgendaDate(value,now=Date.now()){
 const q=String(value||"").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
 const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Mexico_City",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(now));
 const get=k=>Number(parts.find(p=>p.type===k).value);
 let y=get("year"),m=get("month"),d=get("day"),h,min;
 const explicit=q.match(/^(\d{4})-(\d{2})-(\d{2})[ t](\d{1,2}):(\d{2})$/);
 const relative=q.match(/^(hoy|manana|pasado manana)\s+(?:a las?\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.|de la manana|de la tarde|de la noche)?$/);
 if(explicit){[,y,m,d,h,min]=explicit.map(Number);}
 else if(relative){const day=new Date(Date.UTC(y,m-1,d)+(relative[1]==="hoy"?0:relative[1]==="manana"?1:2)*86400000);y=day.getUTCFullYear();m=day.getUTCMonth()+1;d=day.getUTCDate();h=Number(relative[2]);min=Number(relative[3]||0);const ap=relative[4];if(!ap&&!relative[3]&&h<=12)return null;if(ap){if(h<1||h>12)return null;h=h%12+(/pm|p\.m\.|tarde|noche/.test(ap)?12:0);}}
 else return null;
 if(h<0||h>23||min<0||min>59||m<1||m>12||d<1||d>31)return null;
 const check=new Date(Date.UTC(y,m-1,d,h,min));if(check.getUTCFullYear()!==y||check.getUTCMonth()+1!==m||check.getUTCDate()!==d)return null;
 const stamp=check.toISOString().slice(0,19)+"-06:00",ms=Date.parse(stamp);
 if(!Number.isFinite(ms)||ms<=now)return null;
 return new Date(ms).toISOString();
}
function andyAgendaStep(d,answer,people,selection,now=Date.now()){
 const q=String(answer||"").trim(),norm=v=>String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim(),n=norm(q);
 if(/^(cancelar|cancela|salir|cancelar tarea)$/.test(n))return {done:true,text:"De acuerdo, cancelé el borrador. No programé ninguna tarea."};
 if(d.step==="candidate"){
  const matches=people.filter(c=>norm(c.full_name)===n);
  const c=n==="seleccionado"&&selection?.kind==="candidate"?people.find(c=>c.id===selection.id):matches.length===1?matches[0]:null;
  if(!c)return {text:"Escribe el nombre completo del candidato o abre Opciones, elige su expediente y escribe «seleccionado». Necesito identificarlo sin confusiones."};
  d.id=c.id;d.name=c.full_name;d.step="title";return {text:"Perfecto, vamos a organizar la "+(d.kind==="interview"?"entrevista":"tarea")+" de "+c.full_name+". ¿Qué actividad quieres anotar? Por ejemplo, "+(d.kind==="interview"?"entrevista presencial":"llamar para confirmar disponibilidad")+"."};
 }
 if(d.step==="title"){
  if(q.length<3||q.length>180)return {text:"Describe la actividad en una frase de 3 a 180 caracteres."};
  d.title=d.kind==="interview"&&!/\bentrevistas?\b/i.test(q)?"Entrevista: "+q:q;d.step="date";return {text:"¿Para cuándo la programamos? Puedes decir «mañana a las 10 am» o escribir una fecha como 2026-12-01 14:30. Usaré la hora de Guadalajara."};
 }
 if(d.step==="date"){
  const date=andyAgendaDate(q,now);if(!date)return {text:"Necesito una fecha futura y una hora sin ambigüedad. Por ejemplo, «mañana a las 10 am» o una fecha en formato AAAA-MM-DD HH:MM."};
  d.due=date;d.step="confirm";return {text:"Voy a programar "+d.title+" para "+d.name+", el "+new Intl.DateTimeFormat("es-MX",{timeZone:"America/Mexico_City",dateStyle:"full",timeStyle:"short"}).format(new Date(date))+". Quedará pendiente y asignada a tu cuenta. Escribe «confirmo» para guardar o «cancelar»."};
 }
 if(d.step==="confirm"){if(n!=="confirmo")return {text:"Escribe «confirmo» para guardar o «cancelar»."};if(Date.parse(d.due)<=now)return {done:true,text:"La hora ya pasó. Inicia de nuevo con una fecha futura."};return {save:true};}
 return {done:true,text:"No pude continuar la programación."};
}


function andyManageAgendaStep(d,answer,people,tasks,selection,actor,now=Date.now()){
 const q=String(answer||"").trim(),norm=v=>String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim(),n=norm(q);
 const date=v=>Number.isFinite(Date.parse(v))?new Intl.DateTimeFormat("es-MX",{timeZone:"America/Mexico_City",dateStyle:"medium",timeStyle:"short"}).format(new Date(v)):"Fecha sin registrar";
 if(/^(abortar|salir|descartar|cancelar borrador)$/.test(n))return {done:true,text:"Descarté el borrador. No modifiqué ninguna actividad."};
 if(d.step==="candidate"){
  const matches=people.filter(c=>norm(c.full_name)===n);
  const c=n==="seleccionado"&&selection?.kind==="candidate"?people.find(c=>c.id===selection.id):matches.length===1?matches[0]:null;
  if(!c)return {text:"Escribe el nombre completo o elige un expediente arriba y escribe «seleccionado»."};
  d.name=c.full_name;d.candidate=c.id;
  d.options=tasks.filter(t=>t.candidate_id===c.id&&t.status==="pending"&&(!t.assigned_user_id||t.assigned_user_id===actor)&&(!d.kind||followupKind(t.title)===d.kind)).sort((a,b)=>String(a.due_at).localeCompare(String(b.due_at))).slice(0,20).map(t=>({...t}));
  if(!d.options.length)return {done:true,text:"No encontré actividades pendientes de ese tipo en tus tareas o las que están sin asignar, dentro de los registros cargados.",target:"seguimientos"};
  d.step="task";return {text:"Encontré estas actividades de "+d.name+". ¿Cuál quieres "+({move:"reprogramar",done:"completar",cancel:"cancelar"})[d.action]+"?\n"+d.options.map((t,i)=>(i+1)+". "+t.title+" · "+date(t.due_at)).join("\n")+"\nEscribe el número de la actividad."};
 }
 if(d.step==="task"){
  const i=/^\d+$/.test(n)?Number(n)-1:-1;
  if(i<0||i>=d.options.length)return {text:"Elige el número de una actividad de la lista o escribe «descartar»."};
  d.task=d.options[i];if(d.action==="move"){d.step="date";return {text:"¿Cuál será la nueva fecha y hora de "+d.task.title+"? Por ejemplo, «mañana a las 10 am»."};}
  d.step="confirm";return {text:"Voy a "+(d.action==="done"?"marcar como completada":"cancelar")+" la actividad «"+d.task.title+"» de "+d.name+", programada para "+date(d.task.due_at)+". No cambiaré la etapa del candidato. Escribe «confirmo» o «descartar»."};
 }
 if(d.step==="date"){
  const due=andyAgendaDate(q,now);if(!due)return {text:"Necesito una fecha futura y una hora clara, por ejemplo, «mañana a las 10 am» o AAAA-MM-DD HH:MM."};
  if(Date.parse(due)===Date.parse(d.task.due_at))return {text:"Esa es la fecha actual. Indícame otra fecha o escribe «descartar»."};
  d.due=due;d.step="confirm";return {text:"Voy a reprogramar «"+d.task.title+"» de "+d.name+", del "+date(d.task.due_at)+" al "+date(due)+", hora de Guadalajara. Escribe «confirmo» o «descartar»."};
 }
 if(d.step==="confirm"){
  if(n!=="confirmo")return {text:"Escribe «confirmo» para guardar o «descartar» para dejar todo como estaba."};
  if(d.action==="move"&&Date.parse(d.due)<=now)return {done:true,text:"La nueva hora ya pasó. No hice cambios."};
  return {save:true};
 }
 return {done:true,text:"No pude continuar. No hice cambios."};
}


function andyCreateChoice(value){
 const n=String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[¿?¡!.,]/g," ").replace(/\s+/g," ").trim();
 if(/^(?:cancelar|cancela|salir|descartar|ninguno|no gracias)$/.test(n))return "cancel";
 const choice=n.replace(/^(?:(?:quiero|necesito|prefiero)\s+)?(?:(?:crear|registrar|agregar|agendar|programar|dar de alta)\s+)?(?:(?:un|una|el|la|nuevo|nueva)\s+)*/,"");
 if(/^(?:1|candidat[oa]s?|contactos?|expedientes?|postulacion|whats\s*app)$/.test(choice))return "candidate";
 if(/^(?:2|registro diario|registro semanal|trabajo semanal|resumen semanal|registro de trabajo|contacto del resumen semanal)$/.test(choice))return "weekly";
 if(/^(?:3|cita|entrevista|llamada|actividad|seguimiento|tarea)$/.test(choice))return choice==="entrevista"?"interview":choice==="llamada"?"call":"agenda";
 return null;
}
function andyUnderstand(question){
 const raw=String(question||"").trim();
 let q=raw.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[¿?¡!]/g," ").replace(/\s+/g," ").trim();
 q=q.replace(/\bpendinetes?\b|\bpendietnes?\b|\bpendintes?\b/g,"pendientes").replace(/\bcondidatos?\b|\bcandidados?\b|\bcanditatos?\b/g,"candidatos").replace(/\bs\s*emana\b/g,"semana");
 const negated=/\b(no quiero|no necesito|no hagas|no debes|no cambies|no canceles|no registres|no programes|no agendes|no actualices|no guardes|no vayas a|sin (?:registrar|guardar|cancelar|cambiar))\b/.test(q);
 const hypothetical=/\b(como (?:puedo|podria|se puede|funciona)|que pasa si|que sucederia|si quisiera|es posible|podria (?:yo|hacer))\b/.test(q);
 const count=/\b(cuant[oa]s?|numero|total|cantidad)\b/.test(q);
 const person=/\b(candidatos?|postulantes?|postulaciones?|expedientes?|aspirantes?)\b/.test(q);
 const task=/\b(entrevistas?|seguimientos?|llamadas?|tareas?|citas?|actividades?)\b/.test(q);
 const agendaEdit=/\b(reprogram(?:ar|a|ame|emos)|posponer|pospone|mover|mueve|recorrer|recorre|aplazar|aplaza|cambi(?:ar|a|ame) (?:la |el )?(?:fecha|hora)|cancel(?:ar|a|ame|emos)|complet(?:ar|a|ame|amos)|finalizar|dar por (?:hech[oa]|terminad[oa])|marcar como completad[oa]|ya (?:termine|realice|hice))\b/.test(q);
 const addTask=/\b(agend(?:ar|a|ame|emos)|program(?:ar|a|ame|emos)|organiz(?:ar|a)|reserv(?:ar|a)|anot(?:ar|a|ame)|cre(?:ar|a)|registr(?:ar|a|ame)|poner|ponme|dejame|concertar)\b/.test(q);
 const edit=/\b(actualiz(?:ar|a|ame|emos)|modific(?:ar|a)|cambi(?:ar|a|ame)|edit(?:ar|a)|agreg(?:ar|a)|anot(?:ar|a)|correg(?:ir|i)|corrige|pasar|pasa|pon|poner)\b/.test(q);
 const addPerson=/\b(registr(?:ar|a|ame|emos)|dar de alta|da de alta|dame de alta|alta nueva|agreg(?:ar|a|ame)|captur(?:ar|a)|cre(?:ar|a)|inscrib(?:ir|e)|incorporar|nuevo candidato|nueva postulacion)\b/.test(q);
 let action=null;
 if(!negated&&!hypothetical&&!count){
  if(task&&agendaEdit)action="agendaEdit";
  else if(task&&addTask&&!/\b(nota|observacion)\b/.test(q))action="agenda";
  else if(edit&&(/\b(etapa|estado|nota|observacion|historial)\b/.test(q)||person&&/\b(actualiz|modific|cambi|edit|correg)\w*/.test(q)))action="edit";
  else if(/\b(?:registro diario|registro semanal|registro de trabajo)\b/.test(q)&&addPerson)action="createWeekly";
  else if(person&&addPerson)action="registration";
  else if(/\b(?:crear|crea|creame|registrar|registra|registrame|agregar|agrega|capturar|captura|dar de alta|hacer|generar|iniciar)\s+(?:(?:un|una|el|la|nuevo|nueva)\s+)*(?:registro|alta|contacto)\b/.test(q)||/^(?:ayudame a )?(?:registrar|dar de alta)$/.test(q))action="createChoice";
 }
 let read=q;
 if(/\b(que tengo por hacer|que me falta hacer|que tengo que hacer|que hay por hacer|que me toca hacer|que tengo para hoy|como esta mi agenda|que sigue hoy|que me falta atender)\b/.test(q))read="que pendientes tengo";
 else if(/^(como (?:vamos|va el reclutamiento|van los resultados)|dame un resumen(?: general| del reclutamiento| de resultados)?|como va todo|como estamos)$/.test(q)&&!/\b(publicidad|campana|candidato|entrevista)\b/.test(q))read="como van las conversaciones y resultados";
 else if(count&&person&&!/\b(contactad|contrat|entrevist|calific|pendiente|rechaz|seleccion)\w*/.test(q))read=q.replace(/\b(aspirantes?|postulaciones?|postulantes?)\b/g,"candidatos");
 return {q,read,action,negated,hypothetical,count,kind:/entrevista/.test(q)?"interview":/llamada/.test(q)?"call":null,agendaAction:/cancel/.test(q)?"cancel":/complet|finalizar|dar por|ya (?:termine|realice|hice)/.test(q)?"done":"move"};
}


// Only fixed, non-personal prompts cross the provider boundary. Never forward raw chat or drafts.
function andyGeneralTopic(question){
 const q=andyUnderstand(question).q.replace(/[.,;:]/g,"").replace(/^andy\s+/,"").trim();
 const topics=[
 ["prioridades",/^(?:que|cuales son) (?:mis |las )?prioridades(?: de hoy)?$|^que me recomiendas hacer hoy$|^que debo priorizar$/,"¿Qué tres prioridades recomiendas para el equipo hoy según los indicadores disponibles?"],
 ["estrategia",/^(?:como (?:podemos|puedo) mejorar (?:el |nuestro )?reclutamiento|que estrategia recomiendas|dame ideas para mejorar el reclutamiento)$/,"¿Qué estrategia práctica recomiendas para mejorar el reclutamiento del equipo?"],
 ["resultados",/^(?:como vamos|como va el reclutamiento|como van los resultados|como estamos|dame un resumen|dame un resumen del reclutamiento)$/,"Resume los resultados actuales del equipo y sugiere un siguiente paso."],
 ["marketing",/^(?:como podemos mejorar la publicidad|que recomiendas para la publicidad|como mejorar las campanas)$/,"¿Cómo mejorar las campañas según los indicadores agregados disponibles?"],
 ["metas",/^(?:como vamos con las metas|como van las metas|que nos falta para la meta|como alcanzar la meta semanal)$/,"¿Cómo va el avance de las metas semanales del equipo y qué acciones recomiendas?"],
 ["continuacion",/^(?:y que mas|que mas recomiendas|explicame un poco mas|puedes ampliar|dame mas ideas)$/,"Amplía la recomendación anterior con un siguiente paso concreto." ]
 ];
 const found=topics.find(x=>x[1].test(q));return found?{key:found[0],prompt:found[2]}:null;
}
async function andyGeneralAI(topic,valid){
 const {data:{session}}=await db.auth.getSession();if(!valid()||!session)return null;
 const response=await fetch(URL+"/functions/v1/cl360-andy-executive",{method:"POST",headers:{apikey:KEY,authorization:"Bearer "+session.access_token,"content-type":"application/json"},body:JSON.stringify({consent:true,message:topic.prompt,history:[]}),signal:AbortSignal.timeout(45000)});
 const result=await response.json();if(!valid())return null;
 if(!response.ok||result.ai!==true||typeof result.reply!=="string"||!result.reply.trim())return null;
 return {text:result.reply.trim(),generated:true};
}


const ANDY_PREFS={response_style:{label:"Estilo de respuesta",values:{brief:"Breve",detailed:"Detallado"}},priority:{label:"Prioridad preferida",values:{overdue:"Seguimientos vencidos",interviews:"Entrevistas",calls:"Llamadas"}},voice:{label:"Lectura automática",values:{on:"Activada",off:"Desactivada"}}};
function andyMemoryIntent(question){
 const q=String(question||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[¿?¡!.,]/g,"").trim().replace(/^andy\s+/,"");
 if(/^(que recuerdas(?: de mi| de mis preferencias)?|mis preferencias|ver memoria|consulta mi memoria)$/.test(q))return {action:"list"};
 if(/^(borra|olvida|elimina) (?:toda (?:mi |la )?memoria|todas mis preferencias|mi memoria)$/.test(q))return {action:"deleteAll"};
 const forget=q.match(/^(?:olvida|borra|elimina) (?:mi |la |mis )?(?:preferencia de )?(estilo|respuestas|prioridad|prioridades|voz|lectura automatica)$/);
 if(forget)return {action:"delete",key:/voz|lectura/.test(forget[1])?"voice":/prioridad/.test(forget[1])?"priority":"response_style"};
 const remember=q.match(/^(?:recuerda que |recuerda |guarda que |guarda mi preferencia de )(.+)$/);
 if(!remember)return null;
 const v=remember[1];
 if(/^(?:prefiero )?(?:respuestas? (?:cortas?|breves?)|estilo breve)$/.test(v))return {action:"save",key:"response_style",value:"brief"};
 if(/^(?:prefiero )?(?:respuestas? detalladas?|estilo detallado)$/.test(v))return {action:"save",key:"response_style",value:"detailed"};
 if(/^(?:prefiero |quiero )?(?:priorizar |revisar primero )?(?:los |las )?(seguimientos vencidos|entrevistas|llamadas)$/.test(v))return {action:"save",key:"priority",value:{"seguimientos vencidos":"overdue",entrevistas:"interviews",llamadas:"calls"}[v.match(/(seguimientos vencidos|entrevistas|llamadas)$/)[1]]};
 if(/^(?:prefiero |quiero )?(?:activar|desactivar) (?:la )?lectura automatica$/.test(v))return {action:"save",key:"voice",value:v.includes("desactivar")?"off":"on"};
 return {action:"unsupported"};
}


function andyProactiveSnapshot(people,tasks,external,internal,actor,now,ready,preference){
 const owned=id=>!id||id===actor;
 const restricted=new Set(external.filter(x=>x.intake?.declined).map(x=>x.candidate_id).filter(Boolean));
 const pending=tasks.filter(t=>t.status==="pending"&&owned(t.assigned_user_id)&&!restricted.has(t.candidate_id));
 const due=t=>Date.parse(t.due_at);
 const overdue=pending.filter(t=>Number.isFinite(due(t))&&due(t)<now);
 const upcoming=pending.filter(t=>followupKind(t.title)==="interview"&&due(t)>=now&&due(t)<=now+24*3600000);
 const fresh=ready?people.filter(c=>c.stage==="new"&&!c.last_contact_at&&owned(c.assigned_user_id)&&!restricted.has(c.id)):null;
 const calls=pending.filter(t=>followupKind(t.title)==="call"&&due(t)>=now&&due(t)<=now+24*3600000);
 const waiting=ready?buildOperationsGroups(external,internal,people,tasks,now,"mine",actor).filter(g=>["calls","handoff","chats"].includes(g.key)).flatMap(g=>g.items):null;
 const rows=[
  {key:"overdue",count:overdue.length,label:"Seguimientos vencidos",target:"seguimientos"},
  {key:"interviews",count:upcoming.length,label:"Entrevistas en las próximas 24 h",target:"seguimientos"},
  {key:"calls",count:calls.length,label:"Llamadas en las próximas 24 h",target:"seguimientos"},
  {key:"waiting",count:waiting===null?null:waiting.length,label:"Conversaciones por revisar",target:"conversaciones"},
  {key:"fresh",count:fresh===null?null:fresh.length,label:"Expedientes nuevos sin contacto registrado",target:"candidatos"}
 ];
 const order=["overdue",...(preference&&preference!=="overdue"?[preference]:[]),"interviews","calls","waiting","fresh"];
 rows.sort((a,b)=>order.indexOf(a.key)-order.indexOf(b.key));
 return rows;
}



function andyMarketingIntent(question){
 const q=String(question||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
 if(/\b(activar|desactivar|pausar|eliminar|publicar|cambiar presupuesto|subir presupuesto)\b/.test(q))return false;
 if(/(?:costo|coste|cuanto cuesta|cuanto gastamos).*(?:candidat|postul|conversacion|clic|interaccion|contrat|entrevist)/.test(q))return true;
 return /publicidad|marketing|meta ads|campanas?/.test(q)&&/rendimiento|resultados|inversion|gast|costo|mejor|compar|como va|recomend|metricas|resumen|impresiones|clics/.test(q);
}
function andyCampaignSummary(r,count,funnel,outcomes,now=Date.now()){
 const n=v=>v==null||v===""||!Number.isFinite(Number(v))||Number(v)<0?"No disponible":String(v);
 const money=v=>v===null||v===""||v===undefined||!Number.isFinite(Number(v))||Number(v)<0||!r.currency?"No disponible":Number(v).toFixed(2)+" "+r.currency;
 const unit=v=>money(campaignUnitCost(r.spend,r.currency,v));
 const clicks=r.clicks==null?null:Number(r.clicks);
 const age=now-Date.parse(r.synced_at),stale=!Number.isFinite(age)||age>10800000||age<0;
 const mapped=!!marketingPilotAlias[r.external_campaign_id];
 const ctr=clicks!==null&&Number.isFinite(clicks)&&clicks>=0&&Number(r.impressions)>0?(100*clicks/Number(r.impressions)).toFixed(2)+"%":"No disponible";
 return {stale,mapped,text:r.campaign_name+" · "+r.period_start+" a "+r.period_end+
 "\nInversión: "+money(r.spend)+" · Impresiones: "+n(r.impressions)+" · Clics (todos): "+n(r.clicks)+" · CTR: "+ctr+
 "\nCosto por clic: "+unit(clicks)+
 "\nExpedientes atribuidos por UTM: "+n(mapped?count:null)+" · Costo por expediente: "+unit(mapped?count:null)+
 "\nInteracciones web medidas con Andy: "+n(mapped?funnel?.[2]:null)+" · Costo por interacción: "+unit(mapped?funnel?.[2]:null)+
 "\nExpedientes actualmente en entrevista: "+n(mapped?outcomes?.interview:null)+" · Actualmente contratados: "+n(mapped?outcomes?.hired:null)+
 "\nCosto por expediente actualmente contratado: "+unit(mapped?outcomes?.hired:null)+
 (stale?"\nAdvertencia: sincronización desactualizada o fecha no válida.":"")+
 (!mapped?"\nNo existe una asociación UTM comprobada.":"")};
}
async function andyMarketingAnswer(question,valid){
 const result=await db.from("evolution_meta_assigned_metrics").select("external_campaign_id,campaign_name,period_start,period_end,currency,spend,impressions,clicks,synced_at").eq("workspace_id",WS).order("campaign_name").limit(20);
 if(!valid())return null;
 if(result.error||!result.data?.length)return {text:"No pude obtener métricas de campañas asignadas. Revisa la sincronización de Marketing.",target:"marketing"};
 const norm=v=>String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
 const q=norm(question),named=result.data.filter(r=>norm(r.campaign_name).length>=4&&q.includes(norm(r.campaign_name)));
 const rows=(named.length?named:result.data).slice(0,6);
 const summaries=await Promise.all(rows.map(async r=>{
  const validDates=/^\d{4}-\d{2}-\d{2}$/.test(r.period_start)&&/^\d{4}-\d{2}-\d{2}$/.test(r.period_end)&&r.period_start<=r.period_end&&Number.isFinite(Date.parse(r.period_start))&&Number.isFinite(Date.parse(r.period_end));
  const guarded=async fn=>{try{return await fn(r);}catch{return null;}};
  const [count,funnel,outcomes]=validDates?await Promise.all([guarded(marketingCandidateCount),guarded(marketingFunnelCounts),guarded(marketingOutcomeCounts)]):[null,null,null];
  return andyCampaignSummary(r,count,funnel,outcomes);
 }));
 if(!valid())return null;
 const recommendation=summaries.some(x=>x.stale)?"Actualiza la sincronización antes de comparar inversión.":summaries.some(x=>!x.mapped)?"Comprueba la asociación UTM de las campañas antes de comparar su costo por expediente.":"Revisa el costo por expediente y las etapas actuales, comparando únicamente periodos y monedas equivalentes.";
 return {text:"Marketing · periodos sincronizados por campaña:\n\n"+summaries.map(x=>x.text).join("\n\n")+"\n\n"+recommendation+"\nCosto por conversación Messenger: no disponible; no hay contador atribuido confirmado. Las interacciones web no son conversaciones Messenger. Los costos por etapa no son costos históricos de contratación. No modifico presupuestos. Mostrando hasta seis campañas de las veinte consultadas.",target:"marketing"};
}

function andyPerformanceIntent(question){
 const q=String(question||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
 if(/\b(registrar|agendar|cancelar|reprogramar|modificar|actualizar)\b/.test(q)&&!/\b(cuantos|cuantas|rendimiento|resultados)\b/.test(q))return null;
 if(/costo|cuanto cuesta|coste/.test(q)&&/candidat|postul/.test(q))return {kind:"cost"};
 if(/vacantes?/.test(q)&&/rendimiento|resultados|mejor|mas candidatos|mas postulaciones|conversion/.test(q))return {kind:"jobs",period:andyRegistrationPeriod("cuantos candidatos "+q.replace(/por vacante|vacantes?|contrat|contactad|entrevist/g,""))};
 if(/rendimiento|resultados|embudo|conversion|desempeno/.test(q)&&/reclutamiento|candidat|postul|equipo|general/.test(q)&&!/messenger|publicidad|campana/.test(q))return {kind:"summary",period:andyRegistrationPeriod("cuantos candidatos "+q.replace(/contrat|contactad|entrevist/g,""))};
 if(/cuant|total|numero/.test(q)&&/contratad|contrataciones|entrevist/.test(q)&&/candidat|postul|contrataciones|entrevistas/.test(q))return {kind:"stage",stage:/contrat/.test(q)?"hired":"interview",period:andyRegistrationPeriod("cuantos candidatos "+q.replace(/contrataciones|contratad[oa]s?|entrevist[a-z]*/g,""))};
 return null;
}
async function andyPerformanceAnswer(intent,valid){
 if(!intent)return null;
 if(intent.kind==="cost")return {text:"Para calcular el costo por candidato necesitamos inversión publicitaria y postulaciones únicas atribuidas a la misma campaña y periodo. No voy a dividir el gasto entre todos los expedientes ni confundir mensajes con candidatos. Consulta Marketing para revisar la atribución.",target:"marketing"};
 const p=intent.period;
 const count=async(filters={},period=p,field="created_at")=>{try{let query=db.from("cl360_candidates").select("id",{count:"exact",head:true}).eq("workspace_id",WS);for(const [key,value] of Object.entries(filters))query=query.eq(key,value);if(period)query=query.gte(field,period.from).lt(field,period.until);const result=await query;return !result.error&&Number.isInteger(result.count)?result.count:null;}catch{return null;}};
 const fmt=n=>n===null?"No disponible":String(n);
 const ratio=(n,d)=>n===null||d===null||!d?"No calculable":(100*n/d).toFixed(1)+"%";
 const label=p?"expedientes registrados "+p.label:"expedientes existentes";
 if(intent.kind==="stage"){
 const n=await count({stage:intent.stage});if(!valid())return null;
 return {text:fmt(n)+" "+label+" actualmente en etapa "+stageNames[intent.stage]+". Esto no representa "+(intent.stage==="hired"?"contrataciones realizadas":"entrevistas realizadas")+" durante el periodo: es el estado actual del expediente.",target:"candidatos"};
 }
 if(intent.kind==="jobs"){
 const active=jobs.filter(j=>j.status==="active").slice(0,25);
 const results=await Promise.all(active.map(async j=>({title:j.title,total:await count({job_slug:j.slug}),hired:await count({job_slug:j.slug,stage:"hired"})})));
 if(!valid())return null;
 results.sort((a,b)=>(b.total??-1)-(a.total??-1));
 return {text:"Rendimiento por vacante activa · "+label+":\n"+(results.length?results.map(x=>x.title+": "+fmt(x.total)+" registros · "+fmt(x.hired)+" en etapa Contratado · "+ratio(x.hired,x.total)).join("\n"):"No hay vacantes activas cargadas.")+"\nOrden por volumen de registros, no por calidad del candidato. Hasta 25 vacantes activas; las etapas son actuales.",target:"candidatos"};
 }
 const [total,interview,hired,contacted,newCount]=await Promise.all([count(),count({stage:"interview"}),count({stage:"hired"}),count({},p,"last_contact_at"),count({stage:"new"})]);
 if(!valid())return null;
 return {text:"Rendimiento del equipo · "+label+":\n• Expedientes: "+fmt(total)+"\n• Actualmente sin contactar (etapa Nueva): "+fmt(newCount)+"\n• Actualmente en entrevista: "+fmt(interview)+"\n• Actualmente contratados: "+fmt(hired)+"\n• Proporción en etapa Contratado: "+ratio(hired,total)+(p?"\n• Expedientes con último contacto en el periodo (independiente de su fecha de registro): "+fmt(contacted):"")+"\n\nLas etapas son una fotografía actual, no eventos históricos. "+(newCount>0?"Recomendación: revisa los expedientes nuevos y los seguimientos vencidos.":"Recomendación: revisa las conversaciones pendientes y la agenda."),target:"candidatos"};
}


function andyStrategyIntent(question){
 const q=String(question||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[¿?¡!]/g," ").trim();
 if(/\b(no quiero|no cambies|no guardes|como puedo|que pasa si)\b/.test(q))return null;
 if(/\b(establecer|establece|fijar|fija|configurar|configura|definir|define|cambiar|cambia|actualizar|actualiza)\b/.test(q)&&/\b(metas?|objetivos?)\b/.test(q))return {kind:"set"};
 if(/\b(metas?|objetivos?)\b/.test(q)&&/avance|como|cuanto|cuantos|falta|cumpl|revis|consult|plan|semana|resumen|ver/.test(q))return {kind:"read"};
 if(/plan (?:de trabajo|semanal|de reclutamiento)|estrategia semanal/.test(q))return {kind:"read"};
 return null;
}
function andyGoalNumber(value){const q=String(value||"").trim();return /^\d{1,5}$/.test(q)&&Number(q)>=1&&Number(q)<=10000?Number(q):null;}
function andyGoalWeek(now=Date.now()){
 const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Mexico_City",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(now));
 const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));const d=new Date(p.year+"-"+p.month+"-"+p.day+"T00:00:00Z");const weekday=(d.getUTCDay()+6)%7;
 d.setUTCDate(d.getUTCDate()-weekday);const start=d.toISOString().slice(0,10);d.setUTCDate(d.getUTCDate()+7);const end=d.toISOString().slice(0,10);
 return {start,end,from:start+"T00:00:00-06:00",until:end+"T00:00:00-06:00",days:7-weekday};
}
function andyGoalProgress(actual,target,days){
 if(!Number.isInteger(actual)||actual<0||!Number.isInteger(target)||target<=0)return null;
 const remaining=Math.max(0,target-actual);return {remaining,percent:Math.round(100*actual/target),daily:Math.ceil(remaining/days)};
}
async function andyGoalRead(week,valid){
 const count=field=>db.from("cl360_candidates").select("id",{count:"exact",head:true}).eq("workspace_id",WS).gte(field,week.from).lt(field,week.until);
 const [goal,apps,contacts]=await Promise.all([db.from("cl360_weekly_goals").select("applications_target,contacts_target").eq("workspace_id",WS).eq("week_start",week.start).maybeSingle(),count("created_at"),count("last_contact_at")]);
 if(!valid())return null;
 if(goal.error)return {text:"No pude consultar las metas semanales. Verifica los permisos.",target:"executive"};
 const actual=r=>!r.error&&Number.isInteger(r.count)?r.count:null;
 const fmt=n=>n===null?"No disponible":String(n);
 const rows=[["Postulaciones nuevas",actual(apps),goal.data?.applications_target],["Expedientes con último contacto",actual(contacts),goal.data?.contacts_target]];
 let text="Plan semanal del equipo · "+week.start+" a antes de "+week.end+" (hora de Guadalajara)\n";
 for(const [label,a,t] of rows){const p=andyGoalProgress(a,t,week.days);text+="\n"+label+": "+fmt(a)+" / "+(t??"Sin meta")+(p?" · "+p.percent+"% · Faltan "+p.remaining+" · Ritmo sugerido "+p.daily+" por día calendario":"");}
 text+="\n\nQuedan "+week.days+" días calendario contando hoy. Los contactos son expedientes cuya última fecha de contacto pertenece a la semana, no número de llamadas.";
 if(!goal.data)text+="\nAún no hay objetivos establecidos. Puedes decir «establecer metas semanales».";
 else{const pa=andyGoalProgress(actual(apps),goal.data.applications_target,week.days),pc=andyGoalProgress(actual(contacts),goal.data.contacts_target,week.days);text+="\nAcciones sugeridas: atender vencimientos primero; "+(pc?.remaining>0?"revisar expedientes pendientes de contacto; ":"mantener los seguimientos al día; ")+(pa?.remaining>0?"revisar conversaciones abiertas y la atribución publicitaria.":"mantener la calidad de los registros.");}
 return {text,target:"executive"};
}

function andyTeamPeriod(q,now=Date.now()){
 const day=appointmentLocalDay(new Date(now)), week=weeklyWorkPeriod(day).start;
 if(/todo el historico|todo el periodo|sin limite de fecha/.test(q))return {label:"todo el histórico",from:null,to:null};
 const monthShift=/\b(el )?mes (pasado|anterior)\b/.test(q)?-1:/\b(este mes|mes actual)\b/.test(q)?0:null;
 if(monthShift!==null)return {label:monthShift?"el mes pasado":"este mes",from:appointmentMonth(day,monthShift),to:appointmentMonth(day,monthShift+1)};
 const weekShift=/\b(semana pasada|semana anterior)\b/.test(q)?-7:/\b(proxima semana|semana que viene|siguiente semana)\b/.test(q)?7:/\b(esta semana)\b/.test(q)?0:null;
 if(weekShift!==null)return {label:weekShift<0?"la semana pasada":weekShift>0?"la próxima semana":"esta semana",from:appointmentShiftDay(week,weekShift),to:appointmentShiftDay(week,weekShift+7)};
 const rolling=q.match(/\bultimos (7|30|90) dias\b/);
 if(rolling)return {label:"los últimos "+rolling[1]+" días",from:appointmentShiftDay(day,1-Number(rolling[1])),to:appointmentShiftDay(day,1)};
 const match=q.match(/\b(pasado manana|manana|ayer|hoy)\b/);
 if(!match)return null;
 const delta={"pasado manana":2,manana:1,ayer:-1,hoy:0}[match[1]];
 return {label:["ayer","hoy","mañana","pasado mañana"][delta+1],from:appointmentShiftDay(day,delta),to:appointmentShiftDay(day,delta+1)};
}
async function andyTeamWeeklyAnswer(question,pilot,valid,prior=null,now=Date.now()){
 const actor=pilot?.actorId;
 if(!actor||user?.id!==actor||!valid())return {text:"No pude confirmar tu sesión. Vuelve a abrir el chat.",context:null};
 const u=andyUnderstand(question),q=u.q.replace(/[.,;:]+/g," ").replace(/\bohy\b/g,"hoy").replace(/\s+/g," ").trim();
 const reply=(text,target=null,context=undefined)=>({text,target,context});
 if(/^(?:cambiemos de tema|otro tema|empezar de nuevo|reiniciar(?: el)? contexto)$/.test(q))return reply("Claro. ¿Qué quieres revisar primero?",null,null);
 const sameTopic=prior?.actor===actor&&prior.scope==="mine";
 const justPeriod=/^(?:y )?(?:hoy|ayer|manana|pasado manana|esta semana|la semana pasada|semana anterior|este mes|el mes pasado|los ultimos (?:7|30|90) dias)$/.test(q);
 const justCount=/^(?:y )?(?:cuantos|cuantas)(?: hay| hubo| tengo| son)?$/.test(q);
 const greeting=andySmallTalk(question);if(greeting)return greeting;
 const write=/\b(?:crea|crear|registra|registrar|edita|editar|agrega|agregar|cambia|cambiar|guarda|guardar|reprograma|reprogramar|agenda(?:la|lo|me)|agendar|cancela|cancelar|elim(?:ina|inar)|borra|borrar|manda|mandar|envia|enviar|contacta|contactar|mueve|mover|marca|marcar|programa|programar)\b/;
 if(u.negated||u.hypothetical||u.action||write.test(q)) {
  if(!u.action&&!u.negated&&!u.hypothetical&&/^\b(?:cuantos|cuantas)\b/.test(q)&&/\bregistrar\b/.test(q)&&!/\b(guardar|crea|borra|envia)\b/.test(q))return reply("Puedo consultar lo registrado, no iniciar cambios. ¿Qué dato quieres revisar?",null,null);
  const appointmentChange=/\b(cita|entrevista|agenda|agendar|reprograma(?:r)?)\b/.test(q);
  return reply(appointmentChange?"No hice cambios. Si quieres ajustar una cita, hazlo desde tu agenda.":"No hice cambios. Este chat solo consulta tu gestión.",appointmentChange?"agenda":null);
 }
 if(/\b(messenger|publicidad|campanas?|marketing|pipeline|meta ads)\b/.test(q))return reply("Este chat ve el trabajo semanal y la agenda. No tengo acceso aquí a Messenger, campañas ni al pipeline formal.",null,null);
 // El plural coloquial no amplía el alcance: solo una referencia explícita al equipo.
 const asksTeam=/\b(del equipo|todo el equipo|en equipo|compartid[oa]s?|todos los reclutadores|gestion de otr[oa]|otros reclutadores|en toda la empresa|de toda la empresa|total general|general de la empresa)\b/.test(q);
 if(asksTeam)return reply("Para ver el total del equipo, abre Rendimiento compartido. Aquí puedo revisar tus propios registros.","shared-performance",null);
 const scopeLabel="tu gestión";
 const period=andyTeamPeriod(q,now);
 const followupExplicit=/\b(seguimientos?|tareas(?: pendientes| vencidas)?|pendientes vencidos)\b/.test(q);
 const asksFirst=/^(?:y )?(?:cual atiendo primero|por donde empiezo|que hago primero|cual vencio primero|quien va primero)$/.test(q);
 const followupContinuation=sameTopic&&prior.mode==="followups"&&(justPeriod||justCount||asksFirst);
 const candidateFollowup=/\b(ella|el candidato|la candidata|esta persona|ese candidato|esa candidata|su|sus)\b/.test(q);
 if((followupExplicit&&!candidateFollowup)||followupContinuation){
  const dueBefore=new Date(now).toISOString();
  const overdue=/\b(vencid[oa]s?|atrasad[oa]s?|vencio)\b/.test(q)||Boolean(followupContinuation&&prior.overdue);
  const p=period||(followupContinuation?prior.period:null);
  const rows=[],ids=new Set();
  for(let offset=0;offset<10000;offset+=200){
   let query=db.from("cl360_followups").select("id,workspace_id,assigned_user_id,status,due_at,title").eq("workspace_id",WS).eq("assigned_user_id",actor).eq("status","pending").not("due_at","is",null);
   if(overdue)query=query.lt("due_at",dueBefore);
   if(p?.from)query=query.gte("due_at",p.from+"T00:00:00-06:00").lt("due_at",p.to+"T00:00:00-06:00");
   const result=await query.order("due_at").order("id").range(offset,offset+199);
   if(!valid()||user?.id!==actor||result.error||!Array.isArray(result.data))throw Error("andy_followup_read");
   for(const r of result.data){
    const due=Date.parse(r.due_at);
    if(!r.id||ids.has(r.id)||r.workspace_id!==WS||r.assigned_user_id!==actor||r.status!=="pending"||!Number.isFinite(due)||(overdue&&due>=now)||(p?.from&&(due<Date.parse(p.from+"T00:00:00-06:00")||due>=Date.parse(p.to+"T00:00:00-06:00"))))throw Error("andy_followup_scope");
    ids.add(r.id);
    // An interview is not a follow-up in this view. Titles are not used as instructions or sent to a model.
    if(followupKind(r.title)!=="interview")rows.push(r);
   }
   if(result.data.length<200)break;
   if(offset===9800)throw Error("andy_followup_limit");
  }
  const label=overdue?"vencidos":"pendientes";
  const context={mode:"followups",scope:"mine",actor,overdue,period:p,label:"Seguimientos · "+label+" · tu gestión"};
  if(!rows.length)return reply("No encontré seguimientos "+label+" con fecha para ti"+(p?" "+p.label:"")+".",null,context);
  rows.sort((a,b)=>Date.parse(a.due_at)-Date.parse(b.due_at));
  const due=new Intl.DateTimeFormat("es-MX",{timeZone:"America/Mexico_City",dateStyle:"medium",timeStyle:"short"}).format(new Date(rows[0].due_at));
  const countLine="Tienes "+rows.length+" seguimiento"+(rows.length===1?" ":"s ")+(rows.length===1?(overdue?"vencido":"pendiente"):label)+(p?" "+p.label:"")+".";
  if(justCount||u.count)return reply(countLine,null,context);
  return reply(countLine+" Empieza por el de "+due+". Antes de contactar a alguien, revisa si ya se atendió.",null,context);
 }
 const clean=v=>String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9 ]/g," ").trim();
 const columns="week_start,source_sheet,source_row,imported_at,recruiter,full_name,appointment_at,appointment_status,viable,hired,hired_on";
 const read=async(fields,filter)=>{const rows=[];for(let offset=0;offset<10000;offset+=200){
  const query=filter(db.from("cl360_weekly_work_records").select("recruiter_user_id,"+fields).eq("workspace_id",WS).eq("recruiter_user_id",actor));
  const result=await query.order("week_start",{ascending:false}).order("source_sheet").order("source_row").range(offset,offset+199);
  if(!valid()||user?.id!==actor||result.error||!Array.isArray(result.data)||result.data.some(row=>row.recruiter_user_id!==actor))throw Error("andy_weekly_read");
  rows.push(...result.data);if(result.data.length<200)return rows;
 }throw Error("andy_weekly_limit");};
 const range=(query,field,p,timestamp=false)=>{
  const suffix=timestamp?"T00:00:00-06:00":"";
  return p.from?query.gte(field,p.from+suffix).lt(field,p.to+suffix):query;
 };
 const formatDate=v=>v?new Intl.DateTimeFormat("es-MX",{timeZone:"America/Mexico_City",dateStyle:"medium",timeStyle:"short"}).format(new Date(v)).replace(/\.$/,""):"Sin fecha confirmada";
 const state=r=>({pending:"sin resultado",attended:"asistió",no_show:"no asistió",cancelled:"cancelada"})[appointmentStatus(r)];
 const next=/\b(que (?:me recomiendas|sigue|hago primero|debo atender|atiendo primero)|por donde empiezo|cual (?:es|va) (?:la primera|primero)|quien va primero|cual es la siguiente)\b/.test(q);
 const agendaWord=/\b(agenda|citas?|entrevistas?|calendario|asistieron|asistencia|inasistencias?|canceladas?|vencidas?)\b/.test(q);
 const signedContracts=/\bcontratos? (?:firmad[oa]s?|suscrit[oa]s?)\b|\bfirm(?:a|amos|ados?) (?:\w+ ){0,2}contratos?\b/.test(q);
 if(signedContracts)return reply("No puedo confirmar contratos firmados desde este chat. Sí puedo revisar las contrataciones registradas en tu gestión por fecha efectiva.",null,null);
 const hiring=/\b(contratacion(?:es)?|contratad[oa]s|contratamos|contrate|contratos?)\b/.test(q);
 const metric=hiring?"hired":/\bviables\b/.test(q)?"viable":null;
 const candidatesWord=/\b(candidatos|postulantes|postulaciones|registros|resultados|rendimiento|productividad|resumen)\b/.test(q);
 const pronoun=/\b(ella|el candidato|la candidata|esta persona|ese candidato|esa candidata|su|sus)\b/.test(q);
 const namedText=q.match(/^(?:que paso con|busca a|como va) ([a-z ]{4,90})$/)?.[1];
 const named=(!period&&!u.count&&!next&&!pronoun&&!hiring)?andyDossierTerms(question)||andyPersonSearch(question)||(namedText&&!/^(el |la |todo|reclutamiento|equipo)/.test(namedText)?namedText.split(" "):null):null;
 const person=new Set(["person","person_field"]);
 const field=/\b(telefono|celular|numero)\b/.test(q)?"phone":/\bexperiencia\b/.test(q)?"experience":/\b(zona|vive)\b/.test(q)?"zone":/\b(?:observaciones|notas)\b/.test(q)?"information":null;
 if(named?.length || (person.has(prior?.mode)&&!period&&!u.count&&(pronoun||field||next||/\b(asistio|contrataron|que paso|su cita|seguimiento|estado|cuando es su cita)\b/.test(q)))){
  let hits;
  if(named?.length){
   const rows=await read(columns,v=>v);
   hits=rows.filter(r=>named.every(term=>clean(r.full_name).split(/\s+/).includes(term)));
  }else{
   const ref=prior.actor===actor?prior.ref:null;
   hits=ref?await read(columns+(field?","+field:""),v=>v.eq("week_start",ref.week).eq("source_sheet",ref.sheet).eq("source_row",ref.row).eq("imported_at",ref.generation)):[];
  }
  if(!hits.length)return reply("No encontré ese expediente asignado a tu cuenta. No consulté los de otros reclutadores.","resumen",null);
  if(hits.length!==1)return reply("Veo "+hits.length+" registros que coinciden. Para no confundirme de persona, abre el expediente correcto en Mis registros. No combiné los registros.","personal-records",null);
  let r=hits[0];
  const ref={week:r.week_start,sheet:r.source_sheet,row:r.source_row,generation:r.imported_at};
  const context={mode:"person",scope:"mine",actor,ref,label:r.full_name||"Expediente"};
  if(field&&!(field in r)){
   const current=await read(columns+","+field,v=>v.eq("week_start",ref.week).eq("source_sheet",ref.sheet).eq("source_row",ref.row).eq("imported_at",ref.generation));
   if(current.length!==1)return reply("No puedo confirmar ese dato en el expediente autorizado.","resumen",null);
   r=current[0];
  }
  if(field){const title={phone:"Teléfono",experience:"Experiencia",zone:"Zona",information:"Observaciones"}[field];return reply(title+" de "+context.label+": "+(r[field]||"sin registrar")+".","resumen",context);}
  const scheduled=r.appointment_at?"Su cita figura el "+formatDate(r.appointment_at)+" ("+state(r)+").":"No encuentro una cita con fecha en ese registro.";
  if(next)return reply(context.label+": "+scheduled+" "+(!r.appointment_at?"Primero confirma su disponibilidad antes de agendar.":appointmentStatus(r)==="pending"&&Date.parse(r.appointment_at)<=now?"Primero verifica si asistió y registra el resultado en la agenda.":appointmentStatus(r)==="pending"?"Primero verifica que pueda asistir.":appointmentStatus(r)==="attended"?"Revisa el resultado de la entrevista antes de decidir el siguiente paso.":"Verifica si sigue interesada la persona antes de proponer otra fecha."),"agenda",context);
  if(/asistio|cita|entrevista/.test(q)&&!named?.length)return reply(context.label+": "+scheduled,"agenda",context);
  return reply("Encontré el expediente de "+context.label+". "+scheduled+" "+(r.hired_on&&clean(r.hired)==="si"?"Contratación registrada el "+r.hired_on+".":clean(r.hired)==="si"?"Está marcada la contratación, pero sin fecha efectiva.":"No veo una contratación confirmada en ese registro.")+" ¿Te interesa la cita o algún dato del expediente?","resumen",context);
 }
 if(agendaWord&&hiring&&!pronoun)return reply("Puedo revisar las dos cosas. ¿Quieres empezar por las citas o por las contrataciones?",null,null);
 const follow=Boolean(sameTopic&&["agenda","hired","summary"].includes(prior.mode)&&!agendaWord&&!hiring&&!candidatesWord&&!metric&&(justPeriod||justCount||(next&&prior.mode==="agenda")));
 const mode=agendaWord?"agenda":hiring?"hired":metric||candidatesWord?"summary":follow?prior.mode:next||/\bpendientes\b/.test(q)?"agenda":null;
 if(!mode)return reply(period?"¿Qué quieres revisar "+period.label+": citas, contrataciones o registros?":justCount?"¿Cuántas citas, contrataciones o postulaciones?":"¿Quieres revisar tus citas, tus contrataciones o algún candidato?");
 const inherited=(follow||(sameTopic&&prior.mode===mode&&/^y\b/.test(q)))?prior.period:null;
 const p=period||inherited||andyTeamPeriod(mode==="agenda"?"hoy":"esta semana",now);
 const context={mode,scope:"mine",actor,period:p,metric:metric||(follow?prior.metric:null),label:(mode==="agenda"?"Citas":mode==="hired"?"Contrataciones":"Registros")+" · "+p.label+" · "+scopeLabel};
 if(mode==="agenda"){
  const rows=await read("appointment_at,appointment_status,full_name",v=>range(v.not("appointment_at","is",null),"appointment_at",p,true));
  rows.sort((a,b)=>Date.parse(a.appointment_at)-Date.parse(b.appointment_at));
  const tally=appointmentDayCounts(rows),pending=rows.filter(r=>appointmentStatus(r)==="pending"),overdue=pending.filter(r=>Date.parse(r.appointment_at)<now);
  const upcoming=pending.find(r=>Date.parse(r.appointment_at)>=now);
  if(next){
   const first=overdue[0]||upcoming;
   return reply(first?(overdue.length?"Primero verifica el resultado de la cita de ":"Primero revisa la próxima cita de ")+(first.full_name||"un candidato sin nombre")+" · "+formatDate(first.appointment_at)+". "+(overdue.length?"Sigue sin resultado; no la cuento como inasistencia.":"Todavía no tiene resultado."):"No hay citas pendientes de atender "+p.label+" en "+scopeLabel+".","agenda",context);
  }
  if(/\b(asistieron|asistencia|inasistencias?|no llegaron)\b/.test(q))return reply("En "+scopeLabel+" "+p.label+": "+tally.attended+" asistieron y "+tally.no_show+" no asistieron. Las "+tally.pending+" sin resultado y las "+tally.cancelled+" canceladas se cuentan aparte.","agenda",context);
  const focus=overdue[0]||upcoming,when=p.label.charAt(0).toUpperCase()+p.label.slice(1);
  if(justCount||u.count)return reply(when+": "+tally.active+" "+(tally.active===1?"cita registrada":"citas registradas")+(tally.cancelled?". "+tally.cancelled+(tally.cancelled===1?" cita cancelada no se cuenta.":" citas canceladas no se cuentan."):"."),"agenda",context);
  const pendingLine=tally.pending?tally.pending+(tally.pending===1?" cita por atender":" citas por atender")+(overdue.length?" ("+overdue.length+(overdue.length===1?" vencida":" vencidas")+")":""):"no hay citas por atender";
  const focusLine=focus?" "+(overdue.length?"Lo primero es confirmar el resultado de la cita de ":"La próxima es con ")+(focus.full_name||"un candidato sin nombre")+" · "+formatDate(focus.appointment_at)+".":"";
  return reply(when+": "+pendingLine+"."+focusLine,"agenda",context);
 }
 if(mode==="hired"){
  const rows=await read("hired,hired_on",v=>range(v.not("hired_on","is",null),"hired_on",p));
  const count=rows.filter(r=>clean(r.hired)==="si").length;
  return reply("En "+scopeLabel+" "+p.label+" hay "+count+" "+(count===1?"contratación registrada":"contrataciones registradas")+" por fecha efectiva."+(/\bcontratos?\b/.test(q)?" Este número no confirma contratos firmados.":" Una cita o asistencia no cuentan como contratación."),"performance",context);
 }
 const byWeek=p.label.includes("semana"),useWorkDate=!!p.from&&!byWeek;
 const rows=await read("viable",v=>range(v,byWeek?"week_start":"work_date",p));
 const viable=rows.filter(r=>clean(r.viable)==="si").length;
 return reply((context.metric==="viable"?"En "+scopeLabel+" "+p.label+" hay "+viable+" registros con viabilidad marcada.":"En "+scopeLabel+" "+p.label+" hay "+rows.length+" registros de trabajo; "+viable+" tienen viabilidad marcada.")+(useWorkDate?" El corte usa la fecha de trabajo registrada.":"")+(next?" Para decidir qué atender primero, revisemos los pendientes de la agenda.":""),"performance",context);
}
function mountPrivateAndy(pilot=null){
 if(!(pilot?pilot.valid():canLoad)||document.getElementById("andy-private-launch"))return;
 const owner=user?.id, root=pilot?.root||document.getElementById("dashboard");if(!root)return;const andyValid=()=>!!(pilot?pilot.valid():canLoad)&&user?.id===owner;
 const el=(tag,cls,text)=>{const x=document.createElement(tag);x.className=cls||"";if(text)x.textContent=text;return x;};
 if(!document.getElementById("andy-mobile-compact-style")){const st=document.createElement("style");st.id="andy-mobile-compact-style";st.textContent="@media(max-width:650px){ .andy-private-launch#andy-private-launch{width:56px;height:56px;min-height:56px;padding:5px!important;font-size:0!important;gap:0;right:12px;bottom:calc(82px + env(safe-area-inset-bottom,0px));justify-content:center;overflow:visible} .andy-private-launch#andy-private-launch::before{width:44px;height:44px} .andy-private-launch#andy-private-launch[data-count]:not([data-count=\"0\"])::after{content:attr(data-count);position:absolute;right:-3px;top:-3px;background:#b72d38;color:white;font-size:11px;font-weight:700;border:2px solid white;min-width:19px;height:19px;border-radius:20px;display:grid;place-items:center;box-sizing:border-box}}";document.head.append(st);}
 const launch=el("button","btn andy-private-launch","Hablar con Andy");launch.id="andy-private-launch";launch.type="button";
 const pane=el("section","andy-private-pane hide");pane.id="andy-private-pane";pane.setAttribute("role","dialog");pane.setAttribute("aria-label","Chat privado con Andy");
 const mobileChat=window.matchMedia("(max-width: 700px)"),viewport=window.visualViewport;
 const adjustViewport=()=>{if(!mobileChat.matches||!viewport)return;pane.style.setProperty("--andy-view-height",viewport.height+"px");pane.style.setProperty("--andy-view-top",viewport.offsetTop+"px");};
 const detachViewport=()=>{viewport?.removeEventListener("resize",adjustViewport);viewport?.removeEventListener("scroll",adjustViewport);};
 pane.addEventListener("keydown",e=>{
  if(e.key==="Escape"){e.preventDefault();close.click();return;}
  if(e.key!=="Tab"||!mobileChat.matches)return;
  const items=[...pane.querySelectorAll("button,input,summary,select")].filter(x=>!x.disabled&&x.getClientRects().length);
  const first=items[0],last=items.at(-1);
  if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}
  if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}
 });
 const head=el("div","andy-private-head"),h=el("div","andy-identity"),close=el("button","btn ghost","Cerrar");close.type="button";const identity=el("div","andy-identity-copy"),state=el("span","andy-state","Disponible");state.setAttribute("role","status");identity.append(el("span","","Andy · Compás Fly"),state);h.append(identity);head.append(h,close);pane.dataset.voiceState="ready";
 const brief=el("details","andy-proactive-brief"),briefTitle=el("summary","","Prioridades de hoy"),briefBody=el("div","");brief.append(briefTitle,briefBody);const note=el("p","small","Operaciones privadas con confirmación. La IA opcional recibe únicamente consultas generales predefinidas e indicadores agregados.");
 const aiToggle=el("input","");aiToggle.type="checkbox";aiToggle.disabled=!["owner","admin","manager"].includes(staffRole);
 const aiLabel=el("label","small");aiLabel.style.cssText="display:flex;gap:7px;align-items:center";aiLabel.append(aiToggle,document.createTextNode("Orientación con IA generativa"));
 let lastGeneralTopic=null;aiToggle.onchange=()=>{lastGeneralTopic=null;};
 const select=el("select","field");select.setAttribute("aria-label","Seleccionar candidato o conversación");let selected=null;
 function refreshSelect(){select.replaceChildren();const o=el("option","","Selecciona un candidato o conversación");o.value="";select.append(o);for(const [kind,rows] of [["candidate",candidates],["messenger",messengerContacts.filter(x=>!x.candidate_id)]])for(const row of rows){const op=el("option","",(row.full_name||row.display_name||"Sin nombre")+" · "+(kind==="candidate"?"Expediente":"Messenger"));op.value=kind+":"+row.id;select.append(op);}select.value=selected?selected.kind+":"+selected.id:"";}
 select.onchange=()=>{const [kind,id]=select.value.split(":");selected=id?{kind,id}:null;};
 const pilotTopic=el("p","andy-chat-topic","");pilotTopic.setAttribute("aria-live","polite");
 const log=el("div","andy-private-log");log.setAttribute("role","log");log.setAttribute("aria-live","polite");
 const form=el("form","andy-private-form"),input=el("input","field");input.placeholder="Pregunta a Andy…";input.maxLength=500;input.required=true;input.setAttribute("aria-label","Pregunta privada");const send=el("button","btn yellow","Enviar");send.type="submit";form.append(input,send);
 
 // Read-aloud is enabled by default; explicit mute and stored preferences are respected. Dictation remains opt-in and never submits or confirms a write.
 const SpeechRecognition=window.SpeechRecognition||window.webkitSpeechRecognition;
 const synth=window.speechSynthesis;
 const mic=el("button","btn ghost","🎙");mic.type="button";mic.title="Dictar mensaje";mic.setAttribute("aria-label","Dictar mensaje");mic.setAttribute("aria-pressed","false");mic.disabled=!SpeechRecognition;
 const voice=el("button","btn ghost","🔊");voice.type="button";voice.title="Leer última respuesta";voice.setAttribute("aria-label","Leer última respuesta");voice.disabled=!synth||!window.SpeechSynthesisUtterance;
 const voiceStatus=el("p","small","");voiceStatus.setAttribute("role","status");voiceStatus.setAttribute("aria-live","polite");voiceStatus.style.margin="0";
 const auto=el("input","");auto.type="checkbox";auto.disabled=voice.disabled;auto.checked=!pilot&&!auto.disabled;let voiceSessionOverride=null,greetingRead=false;
 const autoLabel=el("label","small");autoLabel.style.cssText="display:flex;align-items:center;gap:6px";autoLabel.append(auto,document.createTextNode("Leer respuestas en voz alta"));
 const voiceControls=el("div","andy-voice-options");voiceControls.append(voice,autoLabel);
 const live=el("button","btn ghost","Iniciar voz");live.type="button";live.disabled=mic.disabled||voice.disabled;live.setAttribute("aria-pressed","false");voiceControls.append(live);form.insertBefore(mic,send);
 let recognition=null,lastSpeech="",speaking=false,listening=false,utterance=null,liveActive=false,liveTimer=null;
 let neuralRun=null,neuralAudio=null,neuralUrl=null;
 const neuralGreeting="Hola, soy Andy, asistente virtual. ¿En qué puedo ayudarte?";
 const engine=el("p","small","Motor: voz del navegador");engine.setAttribute("role","status");
 const neuralButton=el("button","btn ghost","Probar saludo neuronal");neuralButton.type="button";
 const neuralAllowed=!pilot&&["owner","admin","manager"].includes(staffRole)&&location.origin==="https://conexionlaboral360.app";
 const voiceMode=el("select","field");voiceMode.setAttribute("aria-label","Motor de voz de Andy");
 for(const [value,label] of [["browser","Voz del navegador"],["neural","Celeste · frases autorizadas"]]){const option=el("option","",label);option.value=value;voiceMode.append(option);}
 const quota=el("p","small","");quota.setAttribute("role","status");
 const approvedSpeech=Object.freeze({greeting:neuralGreeting,ask_availability:"¿Tienes disponibilidad para una entrevista?",human_handoff:"Gracias por tu interés. El equipo de atención continuará contigo.",general_help:"Hola, soy tu asistente virtual. ¿Cómo puedo ayudarte hoy?",andy_open: "¡Hola! Soy Andy. Estoy aquí para ayudarte con el reclutamiento. Podemos revisar tus pendientes, hablar de un candidato o consultar cómo van los resultados. ¿Por dónde empezamos?",andy_hello: "¡Hola! Estoy lista para ayudarte. ¿Revisamos tus pendientes o quieres consultar algún candidato?",andy_thanks: "¡Con gusto! Si necesitas revisar algo más, aquí estoy.",andy_bye: "¡Hasta luego! Cuando quieras retomamos el reclutamiento.",andy_help: "No estoy segura de qué información necesitas. ¿Te refieres a un candidato, a tus pendientes o a los resultados del reclutamiento?"});
 const structuredAdvice=Object.freeze({"prioridades":["Revisa primero los seguimientos vencidos.","Confirma las entrevistas próximas.","Organiza los contactos pendientes."],"estrategia":["Define los requisitos de cada vacante.","Utiliza preguntas consistentes en las entrevistas.","Revisa los resultados y ajusta el proceso."],"marketing":["Explica claramente los requisitos de la vacante.","Prueba diferentes mensajes de difusión.","Compara los resultados de las campañas."],"metas":["Define una meta semanal alcanzable.","Revisa el avance cada día.","Ajusta las actividades según los resultados."]});
 function adviceText(payload){if(!payload||typeof payload.topic!=="string"||!Object.hasOwn(structuredAdvice,payload.topic)||!Array.isArray(payload.steps)||payload.steps.length<1||payload.steps.length>3||new Set(payload.steps).size!==payload.steps.length||!payload.steps.every(n=>Number.isInteger(n)&&n>=0&&n<3))return null;const text=payload.steps.map(n=>structuredAdvice[payload.topic][n]).join(" ");return new TextEncoder().encode(text).byteLength<=240?text:null;}
 let lastAdvice=null;
 let preferredEngine="browser";
 if(neuralAllowed){voiceControls.append(voiceMode,neuralButton,engine,quota);voiceMode.onchange=()=>{stopVoice();preferredEngine=voiceMode.value==="neural"?"neural":"browser";quota.textContent="";engine.textContent=preferredEngine==="neural"?"Motor preferido: Celeste · frases autorizadas":"Motor: voz del navegador";};}
 function clearNeural(){if(neuralRun){neuralRun.abort();neuralRun=null;}if(neuralAudio){neuralAudio.pause();neuralAudio.removeAttribute("src");neuralAudio=null;}if(neuralUrl){window.URL.revokeObjectURL(neuralUrl);neuralUrl=null;}neuralButton.disabled=false;}
 neuralButton.onclick=()=>{if(neuralRun){stopVoice();return;}void playNeural("greeting");};
 async function playNeural(phraseId,advice=null){
  const fallbackText=advice?adviceText(advice):Object.hasOwn(approvedSpeech,phraseId)?approvedSpeech[phraseId]:null;
  if(!neuralAllowed||!validVoice()||asking||!auto.checked||!fallbackText)return;
  const payload=advice?{topic:advice.topic,steps:[...advice.steps]}:{phraseId};
  const continueLive=liveActive;
  stopVoice();if(continueLive){liveActive=true;live.textContent="Terminar voz";live.setAttribute("aria-pressed","true");}const run=new AbortController();neuralRun=run;neuralButton.disabled=true;engine.textContent="Motor: verificando Compás Fly Voice";
  const current=()=>neuralRun===run&&validVoice()&&auto.checked;
  const timer=setTimeout(()=>run.abort(),15000);
  try{const {data:{session},error}=await db.auth.getSession();if(!current())return;if(error||!session?.access_token||session.user?.id!==owner)throw Error("session");
   const base="https://compas-fly-voice-gateway.proyectocompas-info.workers.dev";const headers={Authorization:"Bearer "+session.access_token};
   const status=await fetch(base+"/v1/status",{headers,signal:run.signal,redirect:"error",cache:"no-store"});if(!current())return;if(!status.ok)throw Error("status");const info=await status.json();if(!current())return;if(info.enabled!==true||info.mode!=="neural")throw Error("disabled");
   const u=info.usage;
   const integer=n=>Number.isSafeInteger(n)&&n>=0;
   if(u?.unit!=="utf8_bytes"||![u.monthlyLimit,u.dailyLimit,u.reservedCharacters,u.reservedToday,u.monthlyRemaining,u.dailyRemaining].every(integer)||u.monthlyLimit<1||u.monthlyLimit>90000||u.dailyLimit<1||u.dailyLimit>3000||u.monthlyRemaining!==Math.max(0,u.monthlyLimit-u.reservedCharacters)||u.dailyRemaining!==Math.max(0,u.dailyLimit-u.reservedToday))throw Error("quota_unknown");
   quota.textContent=(u.reservedToday/u.dailyLimit>=.8||u.reservedCharacters/u.monthlyLimit>=.8?"Aviso: presupuesto al 80% o más. ":"")+"Antes de esta muestra: "+u.dailyRemaining+" bytes diarios globales y "+u.monthlyRemaining+" bytes mensuales CL360 disponibles.";
   const required=new TextEncoder().encode(fallbackText).byteLength;
   if(required>u.dailyRemaining||required>u.monthlyRemaining)throw Error("quota");
   const response=await fetch(base+"/v1/speech",{method:"POST",headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify(payload),signal:run.signal,redirect:"error",cache:"no-store"});if(!current())return;if(!response.ok||!/^audio\/mpeg(?:;|$)/i.test(response.headers.get("Content-Type")||""))throw Error("audio");const blob=await response.blob();if(!current())return;if(!blob.size||blob.size>2000000)throw Error("size");
   neuralUrl=window.URL.createObjectURL(blob);const audio=new Audio(neuralUrl);neuralAudio=audio;audio.onended=()=>{if(!current())return;clearNeural();speaking=false;syncState();voiceStatus.textContent="";if(liveActive&&validVoice()&&!asking){liveTimer=setTimeout(()=>{liveTimer=null;if(liveActive&&validVoice()&&!asking)startDictation(true);},350);}};audio.onerror=()=>{if(!current())return;clearNeural();speaking=false;syncState();playVoice(fallbackText);engine.textContent="Motor: respaldo del navegador";};await audio.play();if(!current())return;speaking=true;syncState();engine.textContent="Motor: Compás Fly Voice · Celeste";voiceStatus.textContent="Andy está hablando…";
  }catch{if(current()){clearNeural();speaking=false;syncState();playVoice(fallbackText);engine.textContent="Motor: respaldo del navegador";}}finally{clearTimeout(timer);}
 }
 function readAndy(value){const id=Object.keys(approvedSpeech).find(key=>approvedSpeech[key]===value);if(preferredEngine==="neural"&&neuralAllowed&&auto.checked){if(lastAdvice&&adviceText(lastAdvice)===value){void playNeural(null,lastAdvice);return;}if(id){void playNeural(id);return;}}playVoice(value);}
 const validVoice=()=>andyValid()&&pane.isConnected&&!pane.classList.contains("hide");
 const syncState=()=>{const next=listening?"listening":speaking?"speaking":asking?"thinking":"ready";pane.dataset.voiceState=next;state.textContent=({ready:"Disponible",listening:"Escuchando",thinking:"Procesando",speaking:"Hablando"})[next];};
 const setListening=active=>{listening=active;syncState();mic.setAttribute("aria-pressed",String(active));mic.textContent=active?"■":"🎙";mic.title=active?"Detener dictado":"Dictar mensaje";mic.setAttribute("aria-label",mic.title);};
 function endLive(){liveActive=false;if(liveTimer!==null){clearTimeout(liveTimer);liveTimer=null;}live.textContent="Iniciar voz";live.setAttribute("aria-pressed","false");}
 function stopVoice(){clearNeural();speaking=false;engine.textContent="Motor: voz del navegador";endLive();if(recognition){const current=recognition;recognition=null;try{current.abort();}catch{}setListening(false);}if(synth&&utterance){utterance=null;speaking=false;synth.cancel();}syncState();voice.textContent="🔊";voice.setAttribute("aria-label","Leer última respuesta");voice.title="Leer última respuesta";voiceStatus.textContent="";}
 function playVoice(value){
  if(!validVoice()||!synth||!window.SpeechSynthesisUtterance||!value)return;
  clearNeural();speaking=false;engine.textContent="Motor: voz del navegador";
  if(recognition){const current=recognition;recognition=null;try{current.abort();}catch{}setListening(false);}
  if(utterance){utterance=null;speaking=false;synth.cancel();}
  const u=new SpeechSynthesisUtterance(andySpeechText(value).replace(/\*\*/g,""));u.lang="es-MX";u.rate=.96;u.pitch=1.05;
  const voices=synth.getVoices(),spanish=voices.filter(v=>/^es(?:-|_)/i.test(v.lang)&&(!pilot||v.localService===true));
  if(pilot&&!spanish.length){endLive();syncState();voiceStatus.textContent="No hay una voz local en español disponible. Puedes seguir por texto.";return;}
  const chosen=spanish.find(v=>/^es[-_]MX$/i.test(v.lang)&&/paulina|sabina|mujer|female|dalia/i.test(v.name))||spanish.find(v=>/^es[-_]MX$/i.test(v.lang))||spanish.find(v=>/paulina|sabina|monica|helena|female/i.test(v.name))||spanish[0];
  if(chosen){u.voice=chosen;u.lang=chosen.lang;}
  utterance=u;voice.textContent="■";voice.title="Detener lectura";voice.setAttribute("aria-label",voice.title);voiceStatus.textContent="Preparando voz…";u.onstart=()=>{if(utterance!==u)return;speaking=true;syncState();voiceStatus.textContent="Andy está hablando…";};
  const finish=()=>{if(utterance!==u)return;utterance=null;speaking=false;syncState();voice.textContent="🔊";voice.title="Leer última respuesta";voice.setAttribute("aria-label",voice.title);voiceStatus.textContent="";};
  u.onend=()=>{if(utterance!==u)return;finish();if(liveActive&&validVoice()&&!asking){liveTimer=setTimeout(()=>{liveTimer=null;if(liveActive&&validVoice()&&!asking)startDictation(true);},350);}};u.onerror=()=>{if(utterance!==u)return;endLive();finish();if(validVoice())voiceStatus.textContent="No se pudo reproducir la voz. Puedes seguir leyendo el chat.";};
  try{synth.speak(u);}catch{endLive();finish();voiceStatus.textContent="No se pudo iniciar la voz."; }
 }
 voice.onclick=()=>{if(utterance||neuralRun){stopVoice();return;}if(!lastSpeech){voiceStatus.textContent="Todavía no hay una respuesta para leer.";return;}readAndy(lastSpeech);};
 auto.onchange=()=>{voiceSessionOverride=auto.checked;if(!auto.checked&&(utterance||liveActive||neuralRun))stopVoice();};
 let dictationConsent=false;
 function startDictation(inLive=false){
  if(!validVoice()||!SpeechRecognition)return;
  if(recognition){const current=recognition;try{current.stop();}catch{stopVoice();}return;}
  if(asking)return;
  if(!inLive&&!dictationConsent){if(!confirm("El dictado utiliza el servicio de reconocimiento de voz de tu navegador, que puede procesar audio en servidores externos. No dictes datos personales de candidatos. El texto quedará en el campo para revisarlo antes de enviar. ¿Activar micrófono durante esta sesión?"))return;dictationConsent=true;}
  if(!inLive)stopVoice();const rec=new SpeechRecognition();let heard=false;recognition=rec;rec.lang="es-MX";rec.continuous=false;rec.interimResults=false;rec.maxAlternatives=1;
  rec.onstart=()=>{if(recognition!==rec||!validVoice()){try{rec.abort();}catch{}return;}setListening(true);voiceStatus.textContent="Escuchando…";};
  rec.onresult=e=>{if(recognition!==rec||!validVoice())return;const transcript=Array.from(e.results).filter(x=>x.isFinal).map(x=>x[0].transcript).join(" ").trim();if(transcript){heard=true;input.value=(input.value+" "+transcript).trim().slice(0,500);voiceStatus.textContent="Revisa el texto y pulsa Enviar.";input.focus();}};
  rec.onerror=e=>{if(recognition!==rec)return;endLive();recognition=null;setListening(false);voiceStatus.textContent=e.error==="not-allowed"?"Permiso de micrófono denegado.":"No se pudo reconocer la voz. Puedes escribir tu mensaje.";};
  rec.onend=()=>{if(recognition!==rec)return;recognition=null;setListening(false);if(!heard){endLive();voiceStatus.textContent="No escuché una respuesta. Pulsa el micrófono para continuar.";}};
  try{rec.start();}catch{endLive();recognition=null;setListening(false);voiceStatus.textContent="No se pudo iniciar el micrófono.";}
 }
 mic.onclick=()=>{if(liveActive){stopVoice();return;}startDictation(false);};
 live.onclick=()=>{if(liveActive){stopVoice();return;}if(!validVoice()||asking||live.disabled)return;if(!confirm("El modo voz utiliza servicios del navegador que pueden procesar audio externamente. No dictes datos personales. Cada mensaje se revisa y se envía manualmente. ¿Iniciar conversación por voz?"))return;stopVoice();liveActive=true;live.textContent="Terminar voz";live.setAttribute("aria-pressed","true");startDictation(true);};
 pane._andyStopVoice=stopVoice;
 const voiceObserver=new MutationObserver(()=>{if(!pane.isConnected){detachViewport();stopVoice();voiceObserver.disconnect();}else if(pane.classList.contains("hide"))stopVoice();});
 voiceObserver.observe(pane,{attributes:true,attributeFilter:["class"]});voiceObserver.observe(root,{childList:true});
const bubble=(who,value)=>{const b=el("div","andy-private-bubble"+(who==="Tú"?" mine":""));b.append(el("strong","",who),el("div","",value));log.append(b);while(log.children.length>30)log.firstChild.remove();log.scrollTop=log.scrollHeight;return b;};
 let prefs={},memoryDraft=null,goalDraft=null;const memoryValid=()=>andyValid()&&pane.isConnected;
 async function loadPrefs(){const result=await db.from('cl360_andy_preferences').select('preference,value').eq('workspace_id',WS).eq('user_id',owner);if(!memoryValid()||result.error)return false;prefs=Object.fromEntries((result.data||[]).filter(x=>ANDY_PREFS[x.preference]?.values[x.value]).map(x=>[x.preference,x.value]));if(!auto.disabled){auto.checked=voiceSessionOverride??(prefs.voice!=='off');if(!auto.checked&&(utterance||liveActive||neuralRun))stopVoice();}updateProactive();return true;}
 
 function updateProactive(){
  if(!memoryValid())return;
  if(pilot){briefTitle.textContent="Andy · Trabajo semanal";briefBody.replaceChildren(el("p","small","Aquí revisas solo tus citas, expedientes y resultados. Los reportes compartidos están fuera del chat."));return;}
  const ready=operationsLoaded&&!messengerUnavailable&&!conversationsLoadError;
  const rows=andyProactiveSnapshot(candidates,followups,messengerContacts,threads,owner,Date.now(),ready,prefs.priority);
  const positive=rows.filter(x=>x.count>0),unknown=rows.some(x=>x.count===null);
  briefTitle.textContent=positive.length?"Andy · "+positive.length+" áreas por revisar":unknown?"Andy · consulta parcial":"Andy · sin pendientes detectados";
  briefBody.replaceChildren();
  const summary=el("p","small","Mis casos y sin asignar · registros cargados. "+(unknown?"Bandeja incompleta: algunos indicadores no están disponibles.":"Prioridad: vencimientos antes que preferencias."));
  briefBody.append(summary);
  for(const x of rows){const line=el("button","btn ghost",x.label+": "+(x.count===null?"No disponible":x.count));line.type="button";line.onclick=()=>{if(!memoryValid())return;stopVoice();pane.classList.add("hide");navigate(x.target);};briefBody.append(line);}
  launch.textContent=positive.length?"Hablar con Andy · "+positive.length:"Hablar con Andy";launch.dataset.count=String(positive.length);launch.setAttribute("aria-label",launch.textContent);
  launch.setAttribute("aria-label",positive.length?"Hablar con Andy, "+positive.length+" áreas por revisar":"Hablar con Andy");
 }
 pane._andyProactive=updateProactive;
 let previousTopic=null,pilotContext=null,staffAgenda=null;let createChoice=false;let intake=null;let edit=null;let agenda=null;let agendaEdit=null;let asking=false;const ask=async q=>{if(asking||!andyValid()||!q.trim())return;asking=true;syncState();send.disabled=true;bubble("Tú",q);let a;try{if(pilot){a=await andyTeamWeeklyAnswer(q,pilot,()=>andyValid()&&pane.isConnected,pilotContext);}else{const understood=andyUnderstand(q);const corrected=andyDossierTerms(q)?understood.q:understood.read;const contextual=andyContextQuestion(andyContinueStaffAgenda(corrected,staffAgenda),previousTopic);const intent=understood.q;const wantsRegistration=understood.action==="registration",wantsEdit=understood.action==="edit",wantsAgenda=understood.action==="agenda",wantsAgendaEdit=understood.action==="agendaEdit";
 const memory=andyMemoryIntent(q);
 const performance=andyPerformanceIntent(contextual);const strategy=andyStrategyIntent(q);
 const dossierRequest=!createChoice&&!agendaEdit&&!agenda&&!edit&&!intake&&!memoryDraft&&!goalDraft&&andyDossierTerms(q);const dossierAnswer=dossierRequest?await andyDossierAnswer(q,()=>canLoad&&user?.id===owner&&pane.isConnected):null;
 if(!agendaEdit&&!agenda&&!edit&&!intake&&!memoryDraft&&!goalDraft&&(createChoice||understood.action==="createChoice"||understood.action==="createWeekly")){
  const pick=understood.action==="createWeekly"?"weekly":createChoice?andyCreateChoice(q):null;
  if(pick==="cancel"){createChoice=false;a={text:"De acuerdo, cancelé la solicitud. No guardé ningún dato."};}
  else if(pick==="candidate"){createChoice=false;intake={step:"source"};a={text:"Perfecto. ¿El candidato llegó por WhatsApp o por Messenger? Puedes escribir «cancelar» en cualquier momento."};}
  else if(pick==="weekly"){createChoice=false;a=weeklyShortcutAllowed()?{text:"Claro. Abre tu resumen semanal y toca «Nuevo registro diario». Ahí puedes capturar los datos que ya tengas, sin inventar información faltante. Por ahora este tipo de registro se guarda desde el formulario.",target:"resumen"}:{text:"Tu cuenta no tiene acceso al formulario de trabajo semanal."};}
  else if(pick==="agenda"||pick==="interview"||pick==="call"){createChoice=false;agenda={step:"candidate",kind:pick==="interview"?"interview":"other"};a={text:"Claro. ¿Para qué candidato con postulación formalizada quieres programar la actividad? Escribe su nombre completo. Si es un contacto del registro semanal, puedes registrar su cita desde su expediente semanal."};}
  else{createChoice=true;a={text:"¡Claro! ¿Qué quieres registrar?\n1. Un candidato nuevo.\n2. Un registro diario de trabajo semanal.\n3. Una cita, entrevista o seguimiento.\nPuedes responder con el número, el tipo de registro o «cancelar»."};}
 }else if(dossierAnswer){a=dossierAnswer;}else if(!agendaEdit&&!agenda&&!edit&&!intake&&!memoryDraft&&(goalDraft||strategy)){
  const permitted=()=>canLoad&&user?.id===owner&&pane.isConnected&&["owner","admin","manager"].includes(staffRole);
  if(!permitted()){goalDraft=null;a={text:"Las metas del equipo requieren permisos de dirección."};}
  else if(goalDraft){
   const command=String(q).trim().toLowerCase();
   if(command==="cancelar"||command==="descartar"){goalDraft=null;a={text:"Cancelé el borrador de metas. No guardé cambios."};}
   else if(goalDraft.step==="applications"||goalDraft.step==="contacts"){
    const n=andyGoalNumber(q);
    if(n===null)a={text:"Indica un número entero entre 1 y 10000, o escribe «cancelar»."};
    else if(goalDraft.step==="applications"){goalDraft.applications=n;goalDraft.step="contacts";a={text:"¿Cuál será la meta semanal de expedientes contactados?"};}
    else{goalDraft.contacts=n;goalDraft.step="confirm";a={text:"Metas del equipo para la semana que inicia "+goalDraft.week.start+": "+goalDraft.applications+" postulaciones nuevas y "+goalDraft.contacts+" expedientes contactados. Escribe «confirmo» para guardar o «cancelar»."};}
   }else if(command!=="confirmo")a={text:"Escribe «confirmo» para guardar los objetivos o «cancelar»."};
   else{const draft=goalDraft;goalDraft=null;
    if(!permitted()||andyGoalWeek().start!==draft.week.start)a={text:"La sesión o la semana cambió. No guardé las metas. Inicia otra solicitud."};
    else{
     const current=await db.from("cl360_weekly_goals").select("applications_target,contacts_target").eq("workspace_id",WS).eq("week_start",draft.week.start).maybeSingle();
     if(current.error||JSON.stringify(current.data)!==JSON.stringify(draft.original)||!permitted())a={text:"Las metas cambiaron o no pude verificarlas. No guardé cambios; vuelve a consultarlas."};
     else{const values={applications_target:draft.applications,contacts_target:draft.contacts};let query;
      if(draft.original)query=db.from("cl360_weekly_goals").update(values).eq("workspace_id",WS).eq("week_start",draft.week.start).eq("applications_target",draft.original.applications_target).eq("contacts_target",draft.original.contacts_target);
      else query=db.from("cl360_weekly_goals").insert({workspace_id:WS,week_start:draft.week.start,...values});
      const result=await query.select("applications_target,contacts_target").single();
      const verified=!result.error&&result.data?.applications_target===draft.applications&&result.data?.contacts_target===draft.contacts;
      a={text:verified?"Listo. Guardé las metas semanales del equipo: "+draft.applications+" postulaciones y "+draft.contacts+" expedientes contactados.":"No pude confirmar el guardado. Consulta las metas antes de reintentar.",target:"executive"};
      if(verified&&activeView==="executive")void refreshExecutiveGoals();
     }
    }
   }
  }else if(strategy.kind==="read")a=await andyGoalRead(andyGoalWeek(),permitted)||{text:"No pude consultar el plan semanal."};
  else{const week=andyGoalWeek();const current=await db.from("cl360_weekly_goals").select("applications_target,contacts_target").eq("workspace_id",WS).eq("week_start",week.start).maybeSingle();
   if(current.error||!permitted())a={text:"No pude consultar las metas actuales. No iniciaré cambios."};
   else{goalDraft={step:"applications",week,original:current.data};a={text:"Vamos a definir las metas del equipo para la semana que inicia "+week.start+"."+(current.data?" Actualmente están configuradas "+current.data.applications_target+" postulaciones y "+current.data.contacts_target+" contactos.":"")+" ¿Cuántas postulaciones nuevas quieres registrar? Escribe «cancelar» para salir."};}
  }
 }else if(!agendaEdit&&!agenda&&!edit&&!intake&&(memoryDraft||memory)){
  if(memoryDraft){
   const command=String(q).trim().toLowerCase();
   if(command==="cancelar"||command==="descartar"){memoryDraft=null;a={text:"Cancelé el cambio de memoria."};}
   else if(command!=="confirmo"){a={text:"Escribe «confirmo» para aplicar el cambio de memoria o «cancelar»."};}
   else{const draft=memoryDraft;memoryDraft=null;
    let result;
    if(draft.action==="save")result=await db.from("cl360_andy_preferences").upsert({workspace_id:WS,user_id:owner,preference:draft.key,value:draft.value,updated_at:new Date().toISOString()},{onConflict:"workspace_id,user_id,preference"}).select("preference,value").single();
    else{let query=db.from("cl360_andy_preferences").delete().eq("workspace_id",WS).eq("user_id",owner);if(draft.action==="delete")query=query.eq("preference",draft.key);result=await query.select("preference");}
    if(result.error||!await loadPrefs())a={text:"No pude verificar el cambio de memoria. Consulta tus preferencias antes de reintentar."};
    else{const verified=draft.action==="save"?prefs[draft.key]===draft.value:draft.action==="delete"?!prefs[draft.key]:Object.keys(prefs).length===0;a={text:verified?(draft.action==="save"?"Listo. Guardé tu preferencia: "+ANDY_PREFS[draft.key].values[draft.value]+".":"Listo. Eliminé la preferencia solicitada de tu memoria operativa."):"No pude confirmar el cambio."};}
   }
  }else if(memory.action==="list"){const ok=await loadPrefs();a={text:!ok?"No pude consultar tu memoria.":Object.keys(prefs).length?"Estas son tus preferencias guardadas:\n"+Object.entries(prefs).map(([k,v])=>ANDY_PREFS[k].label+": "+ANDY_PREFS[k].values[v]).join("\n"):"Todavía no tienes preferencias guardadas."};}
  else if(memory.action==="unsupported")a={text:"Por privacidad solo guardo preferencias predefinidas: respuestas breves o detalladas, prioridad de seguimientos vencidos, entrevistas o llamadas, y lectura automática. No guardo nombres, notas ni conversaciones."};
  else{memoryDraft=memory;a={text:(memory.action==="save"?"Guardaré "+ANDY_PREFS[memory.key].label+": "+ANDY_PREFS[memory.key].values[memory.value]:memory.action==="delete"?"Eliminaré "+ANDY_PREFS[memory.key].label:"Eliminaré todas tus preferencias de Andy")+". Escribe «confirmo» o «cancelar»."};}
 }else if(!agendaEdit&&!agenda&&!edit&&!intake&&!understood.action&&!understood.negated&&!understood.hypothetical&&andyMarketingIntent(contextual)){a=await andyMarketingAnswer(contextual,()=>canLoad&&user?.id===owner&&pane.isConnected)||{text:'No pude consultar Marketing.'};}else if(!agendaEdit&&!agenda&&!edit&&!intake&&!understood.action&&!understood.negated&&!understood.hypothetical&&performance){a=await andyPerformanceAnswer(performance,()=>canLoad&&user?.id===owner&&pane.isConnected)||{text:'No pude consultar los indicadores.'};}else if(!agendaEdit&&!agenda&&!edit&&!intake&&(understood.negated||understood.hypothetical)){a={text:understood.negated?"De acuerdo, no haré ningún cambio. Si solo quieres revisar información, dime qué necesitas consultar.":"Puedo ayudarte a registrar candidatos, actualizar su etapa y organizar su agenda. Primero revisamos los datos y después tú confirmas. ¿Qué necesitas hacer?"};}
 else if(agendaEdit||(!agenda&&!edit&&!intake&&wantsAgendaEdit)){
  if(!agendaEdit){agendaEdit={step:"candidate",action:understood.agendaAction,kind:understood.kind};a={text:"Claro. ¿De qué candidato es la actividad? Escribe su nombre completo o abre Opciones, elige su expediente y escribe «seleccionado». Puedes escribir «descartar» en cualquier momento."};}
  else{a=andyManageAgendaStep(agendaEdit,q,candidates,followups,selected,owner);if(a.done)agendaEdit=null;if(a.save){
   const draft=agendaEdit,t=draft.task;agendaEdit=null;
   if(!canLoad||user?.id!==owner||!pane.isConnected){a={text:"La sesión terminó. No hice cambios."};}
   else{
    const changes=draft.action==="move"?{due_at:draft.due}:{status:draft.action==="done"?"done":"cancelled"};
    let query=db.from("cl360_followups").update(changes).eq("workspace_id",WS).eq("id",t.id).eq("candidate_id",draft.candidate).eq("status","pending").eq("title",t.title);
    query=t.due_at?query.eq("due_at",t.due_at):query.is("due_at",null);
    query=t.assigned_user_id?query.eq("assigned_user_id",owner):query.is("assigned_user_id",null);
    if(t.updated_at)query=query.eq("updated_at",t.updated_at);
    const result=await query.select("id,status,due_at");
    const row=result.data?.[0],verified=!result.error&&result.data?.length===1&&row.id===t.id&&(draft.action==="move"?Date.parse(row.due_at)===Date.parse(draft.due):row.status===changes.status);
    a={text:verified?"Listo. "+(draft.action==="move"?"Reprogramé":draft.action==="done"?"Marqué como completada":"Cancelé")+" la actividad de "+draft.name+". No cambié la etapa del candidato.":"No pude confirmar el cambio. Puede que la actividad haya cambiado o que no tengas permiso. Revisa la agenda antes de intentarlo otra vez.",target:"seguimientos"};
    if(verified&&canLoad&&user?.id===owner&&pane.isConnected){try{await load();}catch{a.text+=" Actualiza el CRM para ver los datos recientes.";}}
   }
  }}
 }else if(agenda||(!edit&&!intake&&wantsAgenda)){
  if(!agenda){agenda={step:"candidate",kind:understood.kind==="interview"?"interview":"other"};a={text:"¡Claro! ¿Para qué candidato? Escribe su nombre completo o abre Opciones, elige su expediente y escribe «seleccionado»."};}
  else{a=andyAgendaStep(agenda,q,candidates,selected);if(a.done)agenda=null;if(a.save){
   const draft=agenda;
   const check=await db.from("cl360_candidates").select("id,full_name").eq("workspace_id",WS).eq("id",draft.id).maybeSingle();
   if(check.error||check.data?.full_name!==draft.name){agenda=null;a={text:"No pude confirmar el expediente. No programé nada."};}
   else if(!canLoad||user?.id!==owner||!pane.isConnected||Date.parse(draft.due)<=Date.now()){agenda=null;a={text:"La sesión o la fecha ya no es válida. No programé nada."};}
   else{
    const dup=await db.from("cl360_followups").select("id").eq("workspace_id",WS).eq("candidate_id",draft.id).eq("title",draft.title).eq("due_at",draft.due).eq("status","pending").limit(1);
    if(dup.error){agenda=null;a={text:"No pude comprobar si ya existe esa tarea. Revisa tu agenda antes de intentarlo de nuevo."};}
    else if(dup.data?.length){agenda=null;a={text:"Esa actividad ya está programada para ese candidato y fecha. No creé otra.",target:"seguimientos"};}
    else if(!canLoad||user?.id!==owner||!pane.isConnected||Date.parse(draft.due)<=Date.now()){agenda=null;a={text:"La sesión o la fecha ya no es válida. No programé nada."};}
    else{agenda=null;const result=await db.from("cl360_followups").insert({workspace_id:WS,candidate_id:draft.id,title:draft.title,due_at:draft.due,status:"pending",created_by:owner,assigned_user_id:owner}).select("id,due_at").single();
     a=result.error||!result.data?.id?{text:"No pude confirmar el guardado. Revisa la agenda antes de volver a intentarlo.",target:"seguimientos"}:{text:"¡Listo! Programé "+draft.title+" para "+draft.name+". Ya quedó en tu agenda como pendiente.",target:"seguimientos"};
     if(canLoad&&user?.id===owner&&pane.isConnected){try{await load();}catch{a.text+=" Actualiza el CRM para ver los datos recientes.";}}
    }
   }
  }}
 }else if(edit||(!intake&&wantsEdit)){
  if(!edit){edit={step:"candidate"};a={text:"Claro. ¿Qué expediente quieres actualizar? Escribe el nombre completo o elige uno arriba y escribe «seleccionado»."};}
  else{a=andyEditStep(edit,q,candidates,selected);if(a.done)edit=null;if(a.save){
   const draft=edit;const check=await db.from("cl360_candidates").select("id,stage,full_name").eq("workspace_id",WS).eq("id",draft.id).maybeSingle();
   if(check.error||!check.data){edit=null;a={text:"No pude verificar el expediente. No hice cambios. Actualiza el CRM e inténtalo nuevamente."};}
   else if(check.data.full_name!==draft.name||(draft.field==="stage"&&check.data.stage!==draft.before)){edit=null;a={text:"El expediente cambió desde que lo revisamos. Inicia otra consulta para confirmar los datos actuales."};}
   else if(!canLoad||user?.id!==owner||!pane.isConnected){edit=null;a={text:"La sesión terminó. No hice cambios."};}
   else{
    let result;
    if(draft.field==="stage")result=await db.rpc("cl360_set_stage",{p_candidate:draft.id,p_stage:draft.value});
    else result=await db.from("cl360_events").insert({workspace_id:WS,candidate_id:draft.id,kind:"note",origin:"human",actor_user_id:owner,note:draft.value}).select("id").single();
    edit=null;
    if(result.error||(draft.field==="note"&&!result.data?.id))a={text:"No pude confirmar el cambio. Revisa el historial antes de intentar de nuevo."};
    else if(draft.field==="stage"){const verify=await db.from("cl360_candidates").select("stage").eq("workspace_id",WS).eq("id",draft.id).maybeSingle();a={text:!verify.error&&verify.data?.stage===draft.value?"Listo. Actualicé la etapa de "+draft.name+" a "+stageNames[draft.value]+".":"La operación respondió, pero no pude verificar la etapa final. Revisa el expediente.",links:[{kind:"candidate",id:draft.id,name:"Abrir expediente"}]};}
    else a={text:"Listo. Agregué la nota al historial de "+draft.name+".",links:[{kind:"candidate",id:draft.id,name:"Abrir expediente"}]};
    if(canLoad&&user?.id===owner&&pane.isConnected){try{await load();}catch{a.text+=" Actualiza el CRM para consultar los datos recientes.";}}
   }
  }}
 }else if(intake||wantsRegistration){
 if(!intake){intake={step:"source"};a={text:"¡Claro! ¿La persona llegó por WhatsApp o por Messenger? Puedes escribir «cancelar» en cualquier momento."};}
 else{a=andyIntakeStep(intake,q,jobs);if(a.done)intake=null;if(a.save){
 const draft=intake;const result=await db.rpc("cl360_register_whatsapp_candidate",{p_name:draft.name,p_phone:draft.phone,p_job_slug:draft.job,p_zone:"",p_experience:draft.experience,p_note:"Alta conversacional mediante Andy; revisión explícita del reclutador.",p_consent:draft.consent===true,p_contacted:false,p_due_at:null});
 if(result.error||!result.data?.candidate_id){a={text:"No pude confirmar el guardado. No voy a afirmar que se registró. Puedes escribir «confirmo» para reintentar o «cancelar»."};}
 else{intake=null;const id=result.data.candidate_id;a={text:result.data.already_exists?"Ya existe un expediente con ese teléfono y vacante. No creé otro ni modifiqué el anterior.":"¡Listo! Guardé el expediente de "+draft.name+" en el CRM. Quedó sin contactar y asignado a tu cuenta.",links:[{kind:"candidate",id,name:"Abrir expediente"}]};try{await load();}catch{a.text+=" Actualiza el CRM para ver los datos recientes.";}if(canLoad&&user?.id===owner&&pane.isConnected)refreshSelect();}
 }}
 }else {
 const general=andyGeneralTopic(q);
 const topic=general?.key==="continuacion"?(lastGeneralTopic?{...lastGeneralTopic,prompt:lastGeneralTopic.prompt+" Amplía la recomendación con un siguiente paso concreto."}:null):general;
 if(neuralAllowed&&preferredEngine==="neural"&&auto.checked&&general&&Object.hasOwn(structuredAdvice,general.key)&&!selected&&!aiToggle.checked){
  const steps=prefs.response_style==="brief"?[0]:general.key==="prioridades"&&prefs.priority==="interviews"?[1,0,2]:general.key==="prioridades"&&prefs.priority==="calls"?[2,0,1]:[0,1,2];
  const advice={topic:general.key,steps};const text=adviceText(advice);a=text?{text,structuredAdvice:advice}:andySmallTalk(q)||await andyOperationalAnswer(contextual)||privateAndyAnswer(contextual,selected);
 }else if(aiToggle.checked&&["owner","admin","manager"].includes(staffRole)&&topic&&!selected){
  try{a=await andyGeneralAI({...topic,prompt:topic.prompt+(prefs.response_style==='brief'?' Responde en máximo tres frases.':prefs.response_style==='detailed'?' Explica los pasos con detalle.':'')+(prefs.priority?' Considera mi preferencia de revisar '+ANDY_PREFS.priority.values[prefs.priority]+' sin ignorar vencimientos urgentes.':'')},()=>canLoad&&user?.id===owner&&pane.isConnected&&aiToggle.checked);}catch{a=null;}
  if(a){lastGeneralTopic=topic;}else{a=await andyOperationalAnswer(contextual)||privateAndyAnswer(contextual,selected);a.text="La IA generativa no está disponible ahora. "+a.text;}
 }else a=andySmallTalk(q)||await andyOperationalAnswer(contextual)||await andyRegistrationAnswer(contextual)||privateAndyAnswer(contextual,selected);
 }if(/cuant|total|registr/i.test(contextual)){if(/messenger|conversacion|mensaje/i.test(contextual))previousTopic="conversaciones Messenger";else if(/contactad/i.test(contextual))previousTopic="candidatos contactados";else if(/candidat|postul/i.test(contextual))previousTopic="candidatos registrados";}}}catch{a=pilot?{text:"No pude verificar los datos ahora. No voy a darte un número sin confirmarlo. Intenta de nuevo.",context:null}:{text:"No pude consultar los datos del CRM. Intenta nuevamente."};}finally{asking=false;syncState();send.disabled=false;}if(!andyValid()||!pane.isConnected)return;if(pilot&&a.context!==undefined){pilotContext=a.context;pilotTopic.textContent=pilotContext?.label?"Tema actual: "+pilotContext.label:"";}
 if(!pilot&&(a.staffAgenda!==undefined||a.target)){staffAgenda=a.staffAgenda||null;pilotTopic.textContent=staffAgenda?"Agenda · "+staffAgenda.label:"";}
 updateShortcuts();
 if(a.selected){selected=a.selected;refreshSelect();}const b=bubble("Andy",a.text);b.dataset.speechText=andySpeechText(a.text);lastSpeech=b.dataset.speechText;lastAdvice=a.structuredAdvice&&adviceText(a.structuredAdvice)===lastSpeech?a.structuredAdvice:null;if((auto.checked||liveActive)&&validVoice()){if(liveActive){const safeTopic=andyGeneralTopic(q);const safeGreeting=andySmallTalk(q);if(a.generated&&safeTopic||safeGreeting||lastAdvice){readAndy(lastSpeech);}else{endLive();if(auto.checked)readAndy(lastSpeech);else voiceStatus.textContent="Respuesta disponible en texto. El modo continuo se pausó para proteger los datos del CRM.";}}else readAndy(lastSpeech);}if(a.generated)b.append(el("small","small","Orientación generativa · no ejecuta cambios"));if(lastAdvice)b.append(el("small","small","Orientación general autorizada · sin consultar expedientes"));for(const x of a.links||[]){const action=el("button","btn ghost",x.name||"Abrir registro");action.type="button";action.onclick=()=>{if(!canLoad||user?.id!==owner)return;pane.classList.add("hide");if(x.kind==="candidate")openCandidate(x.id);else if(x.kind==="messenger"){const m=messengerContacts.find(m=>m.id===x.id);if(m)openMessenger(m);}else if(x.kind==="internal"){navigate("conversaciones");void openConversation(x.id);}else if(x.candidateId)openCandidate(x.candidateId);else navigate("seguimientos");};b.append(action);}if(a.target){const label=pilot?({agenda:"Ver mi agenda",performance:"Ver mi rendimiento",resumen:"Ver mi gestión","personal-records":"Ver mis registros","shared-performance":"Abrir rendimiento compartido"})[a.target]||"Abrir módulo":"Abrir módulo";const action=el("button","btn ghost",label);action.type="button";action.onclick=()=>{if(!andyValid())return;pane.classList.add("hide");launch.setAttribute("aria-expanded","false");pane.removeAttribute("aria-modal");if(pilot){const target=a.target==="shared-performance"?"performance":a.target==="personal-records"?"people":["agenda","performance","resumen"].includes(a.target)?a.target:null;pilot.openWeekly(null,target,a.target!=="shared-performance",a.context?.period?.from||null);}else navigate(a.target);};b.append(action);}};

 form.onsubmit=e=>{e.preventDefault();const q=input.value.trim();if(asking)return;const keepLive=liveActive; if(neuralRun){clearNeural();speaking=false;} if(recognition){const current=recognition;recognition=null;try{current.abort();}catch{}setListening(false);}if(utterance){utterance=null;speaking=false;synth.cancel();}if(liveTimer!==null){clearTimeout(liveTimer);liveTimer=null;}if(!keepLive)stopVoice();input.value="";ask(q);};
 const shortcuts=el("div","andy-private-shortcuts");shortcuts.setAttribute("aria-label","Preguntas sugeridas");
 function updateShortcuts(){
  shortcuts.replaceChildren();const agendaTopic=pilotContext?.mode==="agenda"||staffAgenda;
  const suggestions=pilotContext?.mode==="followups"?[["¿Cuál atiendo primero?","¿Cuál atiendo primero?"],["Citas de hoy","¿Qué citas tengo hoy?"]]:agendaTopic?[["¿Y mañana?","¿Y mañana?"],["Esta semana","¿Qué citas tengo esta semana?"],...(pilot?[["¿Por dónde empiezo?","¿Qué hago primero?"]]:[])]:pilot?[["Citas de hoy","¿Qué citas tengo hoy?"],["Mis contrataciones","¿Cuántas contrataciones llevo esta semana en mis registros?"],["Mis resultados","¿Cómo va mi gestión esta semana?"]]:[["Citas de hoy","¿Qué citas tengo hoy?"],["Pendientes","¿Qué pendientes tengo?"],["Postulaciones","¿Cuántos candidatos registramos esta semana?"]];
  for(const [label,text] of suggestions){const item=el("button","btn ghost",label);item.type="button";item.onclick=()=>{if(asking||!andyValid())return;input.value=text;form.requestSubmit();};shortcuts.append(item);}
 }
 launch.setAttribute("aria-controls",pane.id);launch.setAttribute("aria-expanded","false");
 launch.onclick=()=>{refreshSelect();updateProactive();if(!pane.classList.contains("hide")){close.click();return;}pane.classList.remove("hide");launch.setAttribute("aria-expanded","true");if(mobileChat.matches){pane.setAttribute("aria-modal","true");adjustViewport();close.focus();}else{pane.removeAttribute("aria-modal");input.focus();}if(!greetingRead&&auto.checked&&!auto.disabled&&lastSpeech&&!asking){greetingRead=true;readAndy(lastSpeech);}};
 close.onclick=()=>{stopVoice();pane.classList.add("hide");launch.setAttribute("aria-expanded","false");pane.removeAttribute("aria-modal");launch.focus();};
 viewport?.addEventListener("resize",adjustViewport);viewport?.addEventListener("scroll",adjustViewport);
 bubble("Andy",pilot?"Hola, soy Andy. ¿Quieres que revisemos tus citas de hoy o cómo vas con tus contrataciones?":"¡Hola! ¿Vemos las citas de hoy o revisamos cómo va el reclutamiento? También puedes preguntarme por un candidato.");updateShortcuts();
 if(pilot)note.textContent="Andy consulta solo los registros asignados a tu cuenta. No cambia datos ni los envía a IA externa. La lectura usa voces locales.";
 const opts=el("details","andy-chat-options"),optsSummary=el("summary","","Opciones"),optsBody=el("div","andy-chat-option-body");
 opts.append(optsSummary,optsBody);optsBody.append(note,brief);
 const fresh=el("button","btn ghost","Empezar otra conversación");fresh.type="button";
 fresh.onclick=()=>{if(asking||!andyValid())return;stopVoice();pilotContext=staffAgenda=previousTopic=lastGeneralTopic=lastAdvice=selected=null;createChoice=false;intake=edit=agenda=agendaEdit=memoryDraft=goalDraft=null;pilotTopic.textContent="";lastSpeech="";log.replaceChildren();bubble("Andy","Empecemos de nuevo. ¿Qué te gustaría revisar?");refreshSelect();updateShortcuts();opts.open=false;input.focus();};
 optsBody.append(fresh);if(!pilot)optsBody.append(aiLabel,select);optsBody.append(voiceControls);voiceStatus.classList.add("andy-voice-status");
 const chrome=el("div","andy-chat-menu");chrome.append(pilotTopic,opts);
 const composer=el("div","andy-chat-composer");composer.append(shortcuts,form,voiceStatus);
 pane.append(head,chrome,log,composer);
 root.append(launch,pane);updateProactive();if(!pilot)void loadPrefs();lastSpeech=andySpeechText(log.lastChild?.lastChild?.textContent||"");
}

function mountAndyExecutive(){
 if(!canLoad)return;
 const view=$("view-executive");if(!view||$("andy-executive"))return;
 const panel=document.createElement("section");panel.className="panel";panel.id="andy-executive";
 const title=document.createElement("h2");title.textContent="Andy Executive · Asistente privado";panel.append(title);
 const intro=document.createElement("p");intro.className="small";intro.textContent="Asistente de solo lectura. Puedes activar Gemini para preguntas abiertas: se enviarán tus preguntas, contexto reciente e indicadores agregados. No incluyas nombres ni datos personales de candidatos.";panel.append(intro);
 const consent=document.createElement("input");consent.type="checkbox";consent.disabled=!["owner","admin","manager"].includes(staffRole);const consentLabel=document.createElement("label");consentLabel.style.cssText="display:flex;gap:8px;align-items:center;margin:12px 0";consentLabel.append(consent,document.createTextNode("Usar IA generativa (Gemini)"));panel.append(consentLabel);const mode=document.createElement("p");mode.className="small";mode.setAttribute("role","status");mode.textContent="Modo guiado";panel.append(mode);let executiveHistory=[];consent.onchange=()=>{executiveHistory=[];mode.textContent=consent.checked?"IA solicitada · pendiente de respuesta":"Modo guiado";};
 const log=document.createElement("div");log.setAttribute("role","log");log.setAttribute("aria-live","polite");log.style.cssText="height:clamp(280px,52vh,650px);overflow:auto;padding:16px;background:#f2f6fb;border-radius:12px";
 const bubble=(who,message)=>{const row=document.createElement("div");row.style.cssText="margin:10px 0;padding:12px;border-radius:14px;max-width:88%;overflow-wrap:anywhere;background:"+(who==="Tú"?"#e0ecfa;margin-left:auto":"white;margin-right:auto");const label=document.createElement("strong");label.textContent=who;const body=document.createElement("div");body.style.whiteSpace="pre-wrap";if(who==="Andy Executive · IA generativa"){const lines=String(message).split("\n");body.style.whiteSpace="normal";const inline=(node,value)=>{for(const part of value.split(/(\*\*[^*]+\*\*)/g)){if(part.startsWith("**")&&part.endsWith("**")){const b=document.createElement("strong");b.textContent=part.slice(2,-2);node.append(b);}else node.append(document.createTextNode(part));}};let list=null;for(const line of lines){const t=line.trim();if(!t){list=null;continue;}const bullet=t.match(/^[-*]\s+(.+)$/),number=t.match(/^\d+\.\s+(.+)$/);if(bullet||number){const tag=bullet?"UL":"OL";if(!list||list.tagName!==tag){list=document.createElement(tag.toLowerCase());list.style.cssText="padding-left:22px;margin:8px 0";body.append(list);}const li=document.createElement("li");inline(li,(bullet||number)[1]);list.append(li);}else{list=null;const h=t.match(/^#{1,4}\s+(.+)$/);const p=document.createElement(h?"h4":"div");p.style.margin="8px 0";inline(p,h?h[1]:t);body.append(p);}}}else body.textContent=message;row.append(label,body);log.append(row);while(log.children.length>20)log.firstChild.remove();log.scrollTop=log.scrollHeight;};
 bubble("Andy Executive","Hola. Puedo ayudarte a revisar tus prioridades, candidatos, conversaciones, publicidad y resultados de los últimos siete días.");
 const form=document.createElement("form");form.style.cssText="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap";
 const input=document.createElement("input");input.className="field";input.placeholder="Escribe tu pregunta a Andy Executive…";input.setAttribute("aria-label","Pregunta para Andy Executive");input.maxLength=500;input.required=true;input.style.flex="1 1 200px";
 const send=document.createElement("button");send.className="btn yellow";send.type="submit";send.textContent="Enviar";form.append(input,send);
 const shortcuts=document.createElement("div");shortcuts.style.cssText="display:flex;flex-wrap:wrap;gap:6px;margin:12px 0";
 let busy=false;
 const ask=async(question)=>{
 if(busy||!canLoad||!question.trim())return;busy=true;send.disabled=true;consent.disabled=true;const owner=user?.id;const valid=()=>canLoad&&panel.isConnected&&user?.id===owner;bubble("Tú",question);
 if(consent.checked){mode.textContent="Consultando IA…";try{const {data:{session}}=await db.auth.getSession();if(!valid())return;if(!session)throw Error("session");const response=await fetch(URL+"/functions/v1/cl360-andy-executive",{method:"POST",headers:{apikey:KEY,authorization:"Bearer "+session.access_token,"content-type":"application/json"},body:JSON.stringify({consent:true,message:question,history:executiveHistory.slice(-10)}),signal:AbortSignal.timeout(45000)});const result=await response.json();if(!valid())return;if(response.ok&&result.ai===true&&typeof result.reply==="string"&&result.reply.trim()){bubble("Andy Executive · IA generativa",result.reply);executiveHistory=[...executiveHistory,{role:"user",text:question},{role:"assistant",text:result.reply}].slice(-10);mode.textContent="Última respuesta: IA generativa";busy=false;send.disabled=false;consent.disabled=false;return;}mode.textContent=response.status===429?"Cuota agotada · respuesta guiada":"IA no disponible · respuesta guiada";}catch{if(!valid())return;mode.textContent="IA no disponible · respuesta guiada";}}else mode.textContent="Modo guiado";
 if(!valid())return;
 const q=question.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
 const now=Date.now(),r=flyInsightsAt(now);let answer="",target=null;
 const day=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Mexico_City",year:"numeric",month:"2-digit",day:"2-digit"});
 const today=followups.filter(f=>f.status==="pending"&&Date.parse(f.due_at)>=now&&day.format(new Date(f.due_at))===day.format(now)).length;
 try{
 if(/publicidad|campana|marketing|meta|anuncio|inversion/.test(q)){
 target="marketing";const result=await db.from("evolution_meta_assigned_metrics").select("campaign_name,period_start,period_end,spend,currency,impressions,clicks,synced_at").eq("workspace_id",WS);
 if(result.error||!result.data?.length)answer="No tengo estadísticas publicitarias disponibles. Revisa sincronización y permisos en Marketing.";
 else answer=result.data.map(x=>x.campaign_name+" · "+x.period_start+" a "+x.period_end+"\nInversión: "+(x.spend==null?"No disponible":x.spend+" "+(x.currency||""))+" · Impresiones: "+(x.impressions??"No disponible")+" · Clics: "+(x.clicks??"No disponible")+"\n"+(Date.now()-Date.parse(x.synced_at)>3*3600000?"Sincronización desactualizada; revisa Compás Evolution.":"Consulta el embudo en Marketing.")).join("\n\n");
 }else if(/semana|resultados|rendimiento/.test(q)){target="fly";answer="Últimos siete días: "+r.registered7+" postulaciones registradas. Actualmente hay "+r.activeCount+" candidatos en proceso y "+r.hiredCount+" contrataciones registradas en total (no necesariamente de esta semana).";}
 else if(/conversacion|mensaje|bandeja/.test(q)){target="conversaciones";answer=conversationsLoadError?"No puedo consultar la bandeja actualmente.":"En la bandeja cargada hay "+threads.filter(t=>t.status==="waiting").length+" conversaciones en espera y "+threads.filter(t=>t.status==="human").length+" tomadas por una persona.";}
 else if(/atrasad|vencid/.test(q)){target="seguimientos";answer="Hay "+r.overdue.length+" seguimientos vencidos. Revisa primero los más antiguos en la agenda.";}
 else if(/candidato|contactad|contacto/.test(q)){target="candidatos";answer="Hay "+r.newCandidates.length+" expedientes en etapa nueva. Revisa el primer contacto antes de cambiar su estado.";}
 else if(/pendiente|hoy|agenda|prioridad|seguimiento|entrevista/.test(q)){target="seguimientos";answer="Prioridades de hoy: "+r.overdue.length+" seguimientos vencidos, "+today+" tareas pendientes para el resto del día y "+r.newCandidates.length+" expedientes nuevos. Revisa primero los vencimientos y luego las conversaciones en espera.";}
 else answer="Todavía no puedo responder esa pregunta. Prueba con pendientes de hoy, candidatos sin contactar, conversaciones, publicidad o resultados de la semana.";
 if(!canLoad||!panel.isConnected)return;
 bubble("Andy Executive · respuesta guiada",answer+"\n\nDatos disponibles en el CRM; los conteos locales pueden estar limitados a los registros cargados.");
 if(target){const b=document.createElement("button");b.className="btn ghost";b.type="button";b.textContent="Abrir módulo relacionado";b.onclick=()=>navigate(target);log.lastChild.append(b);}
 }catch{if(canLoad&&panel.isConnected)bubble("Andy Executive","No pude consultar los datos. Intenta actualizar el CRM.");}finally{busy=false;send.disabled=false;consent.disabled=!["owner","admin","manager"].includes(staffRole);}
 };
 for(const question of ["¿Qué pendientes tengo hoy?","¿Qué candidatos no he contactado?","¿Hay conversaciones pendientes?","¿Cómo va mi publicidad?","¿Qué seguimientos están vencidos?","¿Qué resultados tuve esta semana?"]){const b=document.createElement("button");b.className="btn ghost";b.type="button";b.textContent=question;b.onclick=()=>void ask(question);shortcuts.append(b);}
 form.onsubmit=e=>{e.preventDefault();if(busy)return;const q=input.value.trim();if(q){input.value="";void ask(q);}};
 const clear=document.createElement("button");clear.type="button";clear.className="btn ghost";clear.textContent="Limpiar chat";clear.onclick=()=>{if(!busy){log.replaceChildren();executiveHistory=[];}};const brief=document.createElement("section");brief.id="executive-brief";brief.style.cssText="border:1px solid #dce6f1;border-radius:12px;padding:14px;margin:12px 0";const heading=document.createElement("h3");heading.textContent="Tu día con Andy · Prioridades";const content=document.createElement("div");content.dataset.briefContent="true";const refresh=document.createElement("button");refresh.type="button";refresh.className="btn ghost";refresh.textContent="Actualizar prioridades";refresh.onclick=()=>void refreshExecutiveBrief();brief.append(heading,content,refresh);const goals=document.createElement("section");goals.id="executive-goals";goals.style.cssText="border:1px solid #dce6f1;border-radius:12px;padding:14px;margin:12px 0";if(["owner","admin","manager"].includes(staffRole))panel.append(goals);if(["owner","admin","manager"].includes(staffRole))panel.append(mountExecutiveReports());panel.append(brief,log,form,shortcuts,clear);view.prepend(panel);
}
function renderFlyAgents(){
 if(!canLoad)return;
 const current=Date.now(),r=flyInsightsAt(current);
 if(activeView==="fly")void renderFlySupervisor(r);
 const review=$("fly-review-list"),tasks=$("fly-followup-list"),performance=$("fly-performance"),home=$("fly-home-alerts");
 if(!review||!tasks||!performance||!home)return;
 $("fly-review-count").textContent=r.newCandidates.length+" por revisar";
 review.replaceChildren();
 if(!r.newCandidates.length)review.append(flyActionRow("Sin registros nuevos pendientes","Astrid puede consultar el historial de candidatos."));
 r.newCandidates.slice(0,10).forEach(c=>{
  const notes=candidateReviewNotes(c);
  const detail=title(c.job_slug)+" · "+fmt(c.created_at)+(notes.length?" · "+notes.join(" "):" · Validar requisitos y siguiente paso.");
  review.append(flyActionRow(c.full_name,detail,()=>openCandidate(c.id),"Ver expediente"));
 });
 if(r.newCandidates.length>10)review.append(flyActionRow("Más registros pendientes","Hay "+(r.newCandidates.length-10)+" expedientes adicionales.",()=>navigate("candidatos"),"Ver todos"));
 $("fly-followup-count").textContent=r.overdue.length+" vencidos";
 tasks.replaceChildren();
 if(!r.overdue.length&&!r.dueSoon.length)tasks.append(flyActionRow("Sin vencimientos detectados","No se encontraron tareas vencidas ni programadas para las próximas 24 horas."));
 r.overdue.slice(0,8).forEach(f=>{
  const c=candidates.find(x=>x.id===f.candidate_id);
  tasks.append(flyActionRow("Vencido: "+f.title,(c?.full_name||"Candidato")+" · Debió atenderse "+fmt(f.due_at),()=>c?openCandidate(c.id):navigate("seguimientos"),"Abrir"));
 });
 r.dueSoon.slice(0,6).forEach(f=>{
  const c=candidates.find(x=>x.id===f.candidate_id);
  tasks.append(flyActionRow("Próximo: "+f.title,(c?.full_name||"Candidato")+" · Programado "+fmt(f.due_at),()=>c?openCandidate(c.id):navigate("seguimientos"),"Abrir"));
 });
 if(r.overdue.length>8||r.dueSoon.length>6)tasks.append(flyActionRow("Más tareas","Consulta la agenda para revisar todos los seguimientos.",()=>navigate("seguimientos"),"Ver agenda"));
 performance.replaceChildren();
 const metrics=[
  ["Postulaciones · últimos 7 días",r.registered7],
  ["Postulaciones · últimos 30 días",r.registered30],
  ["Expedientes sin contactar",r.newCandidates.length],
  ["Candidatos en proceso",r.activeCount],
  ["Contrataciones registradas · total actual",r.hiredCount],
  ["Tareas pendientes · total",r.pendingCount],
  ["Seguimientos vencidos",r.overdue.length],
  ["Seguimientos completados · total registrado",r.doneCount]
 ];
 const grid=document.createElement("div");grid.className="fly-metric-grid";
 metrics.forEach(([label,value])=>{
  const item=document.createElement("div");item.className="fly-mini-metric";
  const number=document.createElement("strong");number.textContent=String(value);
  const caption=document.createElement("span");caption.textContent=label;
  item.append(number,caption);grid.append(item);
 });
 performance.append(grid);
 const disclaimer=document.createElement("p");disclaimer.className="small";
 disclaimer.textContent="Indicadores calculados sobre los registros cargados del CRM (hasta 500 candidatos y 500 tareas). No mide llamadas, mensajes externos ni la fecha real de contratación.";
 performance.append(disclaimer);
 renderHistory();
 home.replaceChildren();
 const heading=document.createElement("p");heading.className="priority-intro";
 heading.textContent="Las postulaciones sin contactar y las tareas con fecha vencida son asuntos diferentes. Puedes abrir el expediente o programar una acción desde aquí.";
 home.append(heading);
 const priorityItems=[
  ...r.overdue.slice(0,5).map(f=>({kind:"overdue",candidate:candidates.find(c=>c.id===f.candidate_id),task:f})),
  ...r.dueSoon.slice(0,3).map(f=>({kind:"soon",candidate:candidates.find(c=>c.id===f.candidate_id),task:f})),
  ...r.newCandidates.filter(c=>!followups.some(f=>f.candidate_id===c.id&&f.status==="pending")).slice(0,6).map(c=>({kind:"new",candidate:c}))
 ];
 if(!priorityItems.length){
  const empty=document.createElement("div");empty.className="priority-empty";
  const message=document.createElement("strong");message.textContent="Sin acciones inmediatas detectadas";
  const text=document.createElement("p");text.textContent="No hay seguimientos vencidos, próximos en 24 horas ni expedientes nuevos sin una tarea pendiente.";
  empty.append(message,text);home.append(empty);
 }
 for(const item of priorityItems){
  const row=document.createElement("div");row.className="priority-item "+item.kind;
  const icon=document.createElement("span");icon.className="priority-icon";icon.textContent=item.kind==="overdue"?"!":item.kind==="soon"?"◷":"♙";
  const info=document.createElement("div");info.className="priority-copy";
  const name=document.createElement("strong");name.textContent=item.candidate?.full_name||"Candidato sin datos cargados";
  const detail=document.createElement("p");
  detail.textContent=item.kind==="new"?title(item.candidate.job_slug)+" · Falta primer contacto":
    (item.task.title||"Seguimiento")+" · "+fmt(item.task.due_at);
  const label=document.createElement("span");label.className="priority-label";
  label.textContent=item.kind==="new"?"Sin contactar":item.kind==="overdue"?"Seguimiento vencido":"Próximas 24 horas";
  info.append(name,detail,label);
  const actions=document.createElement("div");actions.className="priority-actions";
  if(item.candidate){
   const open=document.createElement("button");open.type="button";open.className="btn ghost";
   open.textContent="Expediente";open.addEventListener("click",()=>openCandidate(item.candidate.id));actions.append(open);
   const schedule=document.createElement("button");schedule.type="button";schedule.className="btn";
   schedule.textContent="Programar";schedule.addEventListener("click",()=>showQuickFollowup(row,item.candidate));actions.append(schedule);
  }else{
   const open=document.createElement("button");open.type="button";open.className="btn ghost";
   open.textContent="Ver agenda";open.addEventListener("click",()=>navigate("seguimientos"));actions.append(open);
  }
  row.append(icon,info,actions);home.append(row);
 }
 if(r.newCandidates.length>6||r.overdue.length>5||r.dueSoon.length>3){
  const all=document.createElement("button");all.className="btn ghost";all.textContent="Ver todos los pendientes";all.addEventListener("click",()=>navigate("fly"));home.append(all);
 }
 $("fly-agents-updated").textContent="Actualizado "+new Date(current).toLocaleTimeString("es-MX",{hour:"2-digit",minute:"2-digit"});
}
function showQuickFollowup(row,candidate){
 document.querySelectorAll(".priority-quick-form").forEach(x=>x.remove());
 const form=document.createElement("form");form.className="priority-quick-form";
 const top=document.createElement("strong");top.textContent="Programar siguiente contacto · "+candidate.full_name;
 const actions=document.createElement("div");actions.className="priority-form-fields";
 const label=document.createElement("label");label.textContent="Acción";
 const titleInput=document.createElement("input");titleInput.type="text";titleInput.maxLength=200;titleInput.required=true;
 titleInput.placeholder="Ej. Llamar para confirmar disponibilidad";titleInput.setAttribute("aria-label","Acción de seguimiento");
 label.append(titleInput);
 const dateLabel=document.createElement("label");dateLabel.textContent="Fecha y hora";
 const when=document.createElement("input");when.type="datetime-local";when.required=true;
 const now=new Date();const localNow=new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,16);
 when.min=localNow;when.setAttribute("aria-label","Fecha y hora del seguimiento");
 dateLabel.append(when);
 const controls=document.createElement("div");controls.className="priority-form-actions";
 const save=document.createElement("button");save.type="submit";save.className="btn yellow";save.textContent="Guardar tarea";
 const cancel=document.createElement("button");cancel.type="button";cancel.className="btn ghost";cancel.textContent="Cancelar";cancel.addEventListener("click",()=>form.remove());
 const feedback=document.createElement("p");feedback.className="small";feedback.setAttribute("role","status");
 controls.append(save,cancel);actions.append(label,dateLabel,controls);form.append(top,actions,feedback);
 form.addEventListener("submit",async event=>{
  event.preventDefault();const task=titleInput.value.trim(),date=new Date(when.value);
  if(task.length<3||!Number.isFinite(date.getTime())||date.getTime()<=Date.now()){
   feedback.textContent="Escribe una acción válida y selecciona una fecha futura.";return;
  }
  save.disabled=true;feedback.textContent="Guardando seguimiento…";
  const {error}=await db.from("cl360_followups").insert({
   workspace_id:WS,candidate_id:candidate.id,title:task,due_at:date.toISOString(),
   status:"pending",created_by:user.id,assigned_user_id:user.id
  });
  if(error){save.disabled=false;feedback.textContent="No se pudo programar la tarea. Verifica tus permisos e inténtalo otra vez.";return;}
  await load();
 });
 row.append(form);titleInput.focus();
}
let agendaFilter="all",agendaKind="all",agendaOwner="all";
function followupKind(title){const q=String(title||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();return /\bentrevistas?\b/.test(q)?"interview":/\b(llamar|llamada|llamadas|telefonica|telefonico|marcar)\b/.test(q)?"call":"other";}
function agendaMatches(f,kind,owner,actor){return (kind==="all"||followupKind(f.title)===kind)&&(owner==="all"||owner==="mine"&&f.assigned_user_id===actor||owner==="unassigned"&&!f.assigned_user_id);}
function validFutureFollowup(value,now=Date.now()){const ms=Date.parse(value);return Number.isFinite(ms)&&ms>now;}

function renderFollowups(){
 const panel=$("followups");if(!panel)return;
 const now=Date.now(),dayFormat=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Mexico_City",year:"numeric",month:"2-digit",day:"2-digit"});
 const day=dayFormat.format(now);
 const allPending=followups.filter(f=>f.status==="pending");
 const pending=allPending.filter(f=>agendaMatches(f,agendaKind,agendaOwner,user?.id)).sort((a,b)=>(Date.parse(a.due_at)||Infinity)-(Date.parse(b.due_at)||Infinity));
 const overdue=pending.filter(f=>Number.isFinite(Date.parse(f.due_at))&&Date.parse(f.due_at)<now);
 const today=pending.filter(f=>Date.parse(f.due_at)>=now&&dayFormat.format(new Date(f.due_at))===day);
 const future=pending.filter(f=>Date.parse(f.due_at)>=now&&dayFormat.format(new Date(f.due_at))!==day);
 const undated=pending.filter(f=>!Number.isFinite(Date.parse(f.due_at)));
 panel.replaceChildren();
 const heading=document.createElement("h3");heading.textContent="Agenda inteligente · Fly Operations";panel.append(heading);
 const intro=document.createElement("p");intro.className="small";intro.textContent="Prioridades según vencimiento registrado, hora de Ciudad de México. Incluye entrevistas cuando están programadas como seguimiento. Datos cargados del CRM.";panel.append(intro);
 const filters=document.createElement("div");filters.className="agenda-controls";
 const addFilter=(label,options,value,set)=>{const wrap=document.createElement("label");wrap.textContent=label;const select=document.createElement("select");select.className="field";select.setAttribute("aria-label",label);for(const [key,text] of options){const o=document.createElement("option");o.value=key;o.textContent=text;select.append(o);}select.value=value;select.onchange=()=>{set(select.value);renderFollowups();};wrap.append(select);filters.append(wrap);};
 addFilter("Tipo de actividad",[["all","Todas"],["call","Llamadas"],["interview","Entrevistas"],["other","Otros seguimientos"]],agendaKind,v=>{agendaKind=v;});
 addFilter("Responsable",[["all","Todo el equipo"],["mine","Mis tareas"],["unassigned","Sin asignar"]],agendaOwner,v=>{agendaOwner=v;});
 panel.append(filters);
 const groups=[["overdue","Vencidos",overdue],["today","Hoy · por atender",today],["future","Próximos días",future],["undated","Sin fecha válida",undated]];
 const summary=document.createElement("div");summary.className="fly-metric-grid";
 for(const [key,label,items] of groups){const b=document.createElement("button");b.type="button";b.className="fly-mini-metric";b.style.cssText="cursor:pointer;text-align:left;border:1px solid #dce6f1;background:white;"+(agendaFilter===key?"outline:2px solid #155486":"");b.setAttribute("aria-pressed",String(agendaFilter===key));const n=document.createElement("strong");n.textContent=String(items.length);const t=document.createElement("span");t.textContent=label;b.append(n,t);b.onclick=()=>{agendaFilter=agendaFilter===key?"all":key;renderFollowups();};summary.append(b);}panel.append(summary);
 const all=document.createElement("button");all.type="button";all.className="btn ghost";all.textContent="Mostrar todos";all.onclick=()=>{agendaFilter="all";renderFollowups();};panel.append(all);
 for(const [key,label,items] of groups){if(agendaFilter!=="all"&&agendaFilter!==key)continue;const h=document.createElement("h4");h.textContent=label+" · "+items.length;panel.append(h);
 if(!items.length){const p=document.createElement("p");p.className="small";p.textContent="Sin tareas en esta sección.";panel.append(p);continue;}
 for(const f of items){const c=candidates.find(x=>x.id===f.candidate_id);const row=flyActionRow(f.title,(c?.full_name||"Candidato")+" · "+(Number.isFinite(Date.parse(f.due_at))?new Date(f.due_at).toLocaleString("es-MX",{timeZone:"America/Mexico_City"}):"Fecha por revisar"),c?()=>openCandidate(c.id):null,"Expediente");
 const actions=document.createElement("div");actions.className="agenda-row-actions";
 const tag=document.createElement("span");tag.className="pill";tag.textContent=({call:"Llamada",interview:"Entrevista",other:"Seguimiento"})[followupKind(f.title)]+(f.assigned_user_id===user?.id?" · Mi tarea":!f.assigned_user_id?" · Sin asignar":" · Asignada");actions.append(tag);
 const feedback=document.createElement("p");feedback.className="small";feedback.setAttribute("role","status");
 const done=document.createElement("button");done.type="button";done.className="btn ghost";done.textContent="Completar";
 const move=document.createElement("button");move.type="button";move.className="btn ghost";move.textContent="Reprogramar";
 let busy=false;const actor=user?.id;
 async function updateTask(changes){
  if(busy||!canLoad||!actor||user?.id!==actor)return false;
  busy=true;done.disabled=true;move.disabled=true;
  try{let query=db.from("cl360_followups").update(changes).eq("id",f.id).eq("workspace_id",WS).eq("status","pending");
   if(f.due_at)query=query.eq("due_at",f.due_at);
   const {data,error}=await query.select("id");
   if(error||!Array.isArray(data)||data.length!==1){feedback.textContent="No se confirmó el cambio. Actualiza la agenda y revisa permisos.";return false;}
   await load();return true;
  }catch{feedback.textContent="No se confirmó el cambio. Actualiza la agenda antes de reintentar.";return false;}finally{busy=false;done.disabled=false;move.disabled=false;}
 }
 done.onclick=()=>{if(confirm("¿Confirmas que esta actividad se realizó? No se cambiará la etapa del candidato."))void updateTask({status:"done"});};
 move.onclick=()=>{if(busy||row.querySelector(".agenda-reschedule"))return;
  const form=document.createElement("form");form.className="agenda-reschedule";
  const label=document.createElement("label");label.textContent="Nueva fecha y hora (zona horaria de este dispositivo)";
  const input=document.createElement("input");input.type="datetime-local";input.className="field";input.required=true;
  const old=new Date(f.due_at);if(Number.isFinite(old.getTime()))input.value=new Date(old.getTime()-old.getTimezoneOffset()*60000).toISOString().slice(0,16);
  label.append(input);const save=document.createElement("button");save.type="submit";save.className="btn";save.textContent="Guardar nueva fecha";
  const cancel=document.createElement("button");cancel.type="button";cancel.className="btn ghost";cancel.textContent="Cancelar";cancel.onclick=()=>{if(!busy)form.remove();};
  form.append(label,save,cancel);form.onsubmit=async e=>{e.preventDefault();if(!validFutureFollowup(input.value)){feedback.textContent="Selecciona una fecha futura válida.";return;}save.disabled=true;await updateTask({due_at:new Date(input.value).toISOString()});save.disabled=false;};
  row.append(form);input.focus();
 };
 actions.append(move,done);row.append(actions,feedback);panel.append(row);}
 }
 const r=flyInsightsAt(now),unplanned=r.newCandidates.filter(c=>!allPending.some(f=>f.candidate_id===c.id));const h=document.createElement("h3");h.textContent="Candidatos nuevos sin seguimiento pendiente · "+unplanned.length;panel.append(h);
 for(const c of unplanned.slice(0,10))panel.append(flyActionRow(c.full_name,title(c.job_slug)+" · Primer contacto por revisar",()=>openCandidate(c.id),"Programar desde expediente"));
 if(unplanned.length>10)panel.append(flyActionRow("Más expedientes","Consulta los candidatos restantes.",()=>navigate("candidatos"),"Ver candidatos"));
 if(!unplanned.length){const p=document.createElement("p");p.className="small";p.textContent="Sin expedientes nuevos sin tarea pendiente entre los registros cargados.";panel.append(p);}
}
async function renderDetail(candidate){
 if(!candidate)return;
 $("detail").classList.remove("hide");
 $("detail").scrollIntoView({behavior:"smooth",block:"start"});
 const phone=String(candidate.phone).replace(/[^+0-9]/g,"");
 const dateOptions=Object.entries(stageNames).map(([v,t])=>'<option value="'+v+'" '+(candidate.stage===v?"selected":"")+'>'+safe(t)+'</option>').join("");
 $("detail").innerHTML='<h3>'+safe(candidate.full_name)+'</h3><p class="detail-sub">'+safe(title(candidate.job_slug))+' · '+safe(candidate.area)+' · Registrado '+safe(fmt(candidate.created_at))+'</p>'+
 '<div class="detail-actions"><a class="btn" target="_blank" rel="noopener noreferrer" href="https://wa.me/'+encodeURIComponent(phone.replace(/^\+/,""))+'">Abrir WhatsApp</a><a class="btn ghost" href="tel:'+encodeURIComponent(phone)+'">Llamar</a></div>'+
 '<label class="label">Teléfono</label><div>'+safe(candidate.phone)+'</div><label class="label">Experiencia declarada</label><div style="white-space:pre-wrap">'+safe(candidate.experience||"Sin información")+'</div>'+
 '<div class="section-divider"></div><b>Origen publicitario</b>'+
 '<label class="label">Canal</label><div>'+safe(candidate.campaign_attribution?.utm_source||"Sin atribución registrada")+'</div>'+
 '<label class="label">Campaña</label><div>'+safe(candidate.campaign_attribution?.utm_campaign||candidate.campaign_attribution?.campana||"—")+'</div>'+
 '<label class="label">Anuncio</label><div>'+safe(candidate.campaign_attribution?.utm_content||"—")+'</div>'+
 '<label class="label">Medio</label><div>'+safe(candidate.campaign_attribution?.utm_medium||"—")+'</div>'+
 '<div class="section-divider"></div><b>Preentrevista inicial</b>'+
 '<div class="small" style="margin-top:8px">Datos declarados por el candidato. No representan una evaluación automática ni decisión de contratación.</div>'+
 '<label class="label">Experiencia previa</label><div>'+safe(({si:"Sí",no:"No",prefiero_comentarlo:"Prefiere comentarlo"})[candidate.screening_data?.experience_level]||"Por confirmar")+'</div>'+
 '<label class="label">Disponibilidad para turno</label><div>'+safe(({si:"Disponible",no:"No disponible",consultar:"Necesita consultar"})[candidate.screening_data?.availability]||"Por confirmar")+'</div>'+
 '<label class="label">Zona preferida</label><div>'+safe(candidate.screening_data?.preferred_zone||"Sin preferencia informada")+'</div>'+
 '<label class="label">Orientación de Andy</label><div class="small">'+safe(candidateReviewNotes(candidate).join(" ")||"Datos recibidos. Astrid revisará la postulación y decidirá la siguiente etapa.")+'</div>'+
 '<div class="section-divider"></div><h3>Resumen preparado por Andy</h3>'+
 '<div class="small" style="margin-bottom:8px">Síntesis del expediente basada en datos declarados. Solo para revisión del personal autorizado.</div>'+
 '<pre id="andy-intake-summary" style="font:inherit;white-space:pre-wrap;overflow-wrap:anywhere;padding:14px;border:1px solid #dce6f1;border-radius:12px;background:#f5f9fd;color:#16334d">'+safe(candidateIntakeSummary(candidate))+'</pre>'+
 '<button type="button" class="btn ghost" id="copy-andy-summary">Copiar resumen</button><span id="andy-summary-feedback" class="small" role="status" style="margin-left:10px"></span>'+
 '<label class="label" for="candidate-stage">Etapa del candidato</label><select id="candidate-stage" class="field">'+dateOptions+'</select>'+
 '<button class="btn yellow" style="margin-top:10px" id="save-stage">Guardar etapa</button><div class="section-divider"></div>'+
 '<label class="label" for="candidate-note">Nota de seguimiento</label><textarea id="candidate-note" class="field" maxlength="1500" placeholder="Resumen de conversación, disponibilidad o siguiente acción"></textarea>'+
 '<button class="btn" id="save-note" style="margin-top:8px">Agregar nota</button>'+
 '<div class="section-divider"></div><label class="label" for="followup-title">Próxima acción</label><input class="field" id="followup-title" maxlength="200" placeholder="Llamar para entrevista"><label class="label" for="followup-date">Fecha y hora</label><input type="datetime-local" class="field" id="followup-date"><button class="btn" id="save-followup" style="margin-top:8px">Programar seguimiento</button>'+
 '<div class="section-divider"></div><b>Historial</b><div id="events" class="timeline"><p class="small">Cargando historial…</p></div>';
 $("copy-andy-summary").addEventListener("click",async()=>{
  try{
   await navigator.clipboard.writeText(candidateIntakeSummary(candidate));
   $("andy-summary-feedback").textContent="Resumen copiado";
  }catch{
   $("andy-summary-feedback").textContent="No se pudo copiar. Selecciona el texto del resumen manualmente.";
  }
 });
 $("save-stage").addEventListener("click",async()=>{
  const stage=$("candidate-stage").value;
  if(stage==="contacted"&&candidate.stage!=="contacted"&&!confirm("¿Confirmas que ya contactaste a esta persona?"))return;
  const {error}=await db.rpc("cl360_set_stage",{p_candidate:candidate.id,p_stage:stage});
  if(error)return err(error);await load();
 });
 $("save-note").addEventListener("click",async()=>{
  const note=$("candidate-note").value.trim();
  if(!note)return;
  const {error}=await db.from("cl360_events").insert({workspace_id:WS,candidate_id:candidate.id,kind:"note",origin:"human",actor_user_id:user.id,note});
  if(error)return err(error);$("candidate-note").value="";await showEvents(candidate.id);
 });
 $("save-followup").addEventListener("click",async()=>{
  const title=$("followup-title").value.trim(),date=$("followup-date").value;
  if(title.length<3||!date)return alert("Indica la acción y su fecha.");
  const {error}=await db.from("cl360_followups").insert({workspace_id:WS,candidate_id:candidate.id,title,due_at:new Date(date).toISOString(),status:"pending",created_by:user.id});
  if(error)return err(error);await load();
 });
 await showEvents(candidate.id);
}
async function showEvents(id){
 const {data,error}=await db.from("cl360_events").select("id,kind,origin,note,created_at").eq("workspace_id",WS).eq("candidate_id",id).order("created_at",{ascending:false}).limit(40);
 const target=$("events");if(!target)return;
 target.innerHTML=error?'<p class="error">No se pudo cargar el historial.</p>':data?.length?data.map(e=>'<div class="event">'+safe(e.note||e.kind)+'<small>'+safe(fmt(e.created_at))+' · '+safe(e.origin)+'</small></div>').join(""):'<p class="small">Sin actividad registrada.</p>';
}
$("login-form").addEventListener("submit",async e=>{
 e.preventDefault();$("login-error").textContent="";
 if(!db)return;
 const {error}=await db.auth.signInWithPassword({email:$("email").value.trim(),password:$("password").value});
 if(error){$("login-error").textContent="No fue posible iniciar sesión. Verifica correo y contraseña.";return;}await checkAuth();
});
$("signout").addEventListener("click",async()=>{if(!db)return;const button=$("signout"),pilotButton=$("team-pilot-signout");if(button.disabled)return;button.disabled=true;if(pilotButton)pilotButton.disabled=true;try{const {error}=await db.auth.signOut({scope:"local"});if(error)throw error;canLoad=false;user=null;staffRole=null;authScreen(true);$("signed").textContent="";}catch{alert("No se pudo cerrar la sesión. Reintenta.");}finally{button.disabled=false;if(pilotButton)pilotButton.disabled=false;}});
$("search").addEventListener("input",renderCandidates);$("filter-stage").addEventListener("change",renderCandidates);$("filter-turno").addEventListener("change",renderCandidates);$("refresh").addEventListener("click",load);

/* App navigation, pipeline and internal conversations */
const appViews={
 inicio:"Centro de operaciones",vacantes:"Vacantes",candidatos:"Candidatos",pipeline:"Pipeline de reclutamiento",
 conversaciones:"Mensajes y atención humana",seguimientos:"Seguimientos",fly:"Andy · Compás Fly",executive:"Andy Executive",marketing:"Marketing y campañas",resumen:"Resumen semanal de trabajo",equipo:"Equipo de reclutamiento",expedientes:"Expedientes preliminares",personal:"Mi espacio de reclutamiento",ajustes:"Configuración"
};

(()=>{const settings=$("view-ajustes");if(!settings)return;const nav=document.querySelector('[data-nav="fly"]');if(nav){const b=document.createElement("button");b.type="button";b.className="nav-item";b.dataset.nav="executive";b.innerHTML='<span class="nav-icon" aria-hidden="true">✦</span> Andy Executive';nav.after(b);}const view=document.createElement("section");view.id="view-executive";view.dataset.view="executive";view.className="app-view hide";settings.before(view);})();


(()=>{
 const settings=$("view-ajustes"),nav=document.querySelector('[data-nav="seguimientos"]');if(!settings||!nav)return;
 const button=document.createElement("button");button.type="button";button.className="nav-item";button.dataset.nav="resumen";button.textContent="▤ Resumen semanal de trabajo";nav.after(button);
 const view=document.createElement("section");view.className="app-view hide";view.dataset.view="resumen";view.id="view-resumen";settings.before(view);
})();
let personalProfile=null,personalVersion=0,adminRecruiterProfiles=[];
function chooseRecruiterProfile(profiles,id){return profiles.find(p=>p.user_id===id)||null;}
function openRecruiterWorkspace(id){if(!teamAdmin())return;const p=chooseRecruiterProfile(adminRecruiterProfiles,id);if(!p)return;personalVersion++;personalProfile=p;syncRecruitmentShortcuts();document.querySelector('[data-nav="personal"]')?.classList.remove("hide");navigate("personal");}
function personalAllowed(){return canLoad&&!!personalProfile&&(teamAdmin()||personalProfile.user_id===user?.id);}
(()=>{
 const settings=$("view-ajustes"),nav=document.querySelector('[data-nav="resumen"]');if(!settings||!nav)return;
 const btn=document.createElement("button");btn.type="button";btn.className="nav-item hide";btn.dataset.nav="personal";btn.textContent="◉ Mi espacio de reclutamiento";nav.after(btn);
 const view=document.createElement("section");view.className="app-view hide";view.dataset.view="personal";view.id="view-personal";settings.before(view);
})();
async function loadPersonalProfile(actor,role){
 let q=db.from("cl360_recruiter_profiles").select("user_id,display_name,status").eq("workspace_id",WS);
 const admin=["owner","admin"].includes(role);
 const res=admin?await q.order("display_name").order("user_id"):await q.eq("user_id",actor).maybeSingle();
 if(user?.id!==actor||staffRole!==role)return;
 adminRecruiterProfiles=admin&&!res.error&&Array.isArray(res.data)?res.data:[];
 personalProfile=admin?(chooseRecruiterProfile(adminRecruiterProfiles,actor)||adminRecruiterProfiles.find(p=>p.status==="active")||adminRecruiterProfiles[0]||null):res.error?null:res.data;
 const nav=document.querySelector('[data-nav="personal"]');if(nav){nav.textContent=admin?"◉ Espacios de reclutadores":"◉ Mi espacio de reclutamiento";nav.classList.toggle("hide",!personalAllowed());}
 for(const id of ["home-personal-shortcut","mobile-personal-shortcut"]){const b=$(id);if(b)b.textContent=admin?"◉ Espacios de reclutadores":"◉ Mi espacio de reclutamiento";}
}
async function renderPersonalRecruitment(){
 const panel=$("view-personal");if(!panel||!personalAllowed())return;const actor=user.id,profile={...personalProfile},version=++personalVersion,valid=()=>personalAllowed()&&user?.id===actor&&personalProfile?.user_id===profile.user_id&&version===personalVersion&&activeView==="personal";
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
 panel.replaceChildren();const style=el("style");style.textContent="#view-personal .pr-hero{background:linear-gradient(110deg,#192e4e,#7751b4);color:white;padding:25px;border-radius:18px}#view-personal .pr-hero h2{color:white;margin:0 0 6px}#view-personal .pr-tabs{display:flex;flex-wrap:wrap;gap:8px;margin:16px 0}#view-personal .pr-tabs button{border:1px solid #ddd6ef;background:white;padding:10px 15px;border-radius:10px;cursor:pointer;color:#31415f;font-weight:600}#view-personal .pr-tabs button[aria-selected=true]{background:#6c42b0;color:white}#view-personal .pr-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:12px;margin:14px 0}#view-personal .pr-card{background:white;border:1px solid #dce2ef;border-radius:13px;padding:16px;min-width:0}#view-personal .pr-card strong{display:block;font-size:28px;color:#7041b8}#view-personal .pr-table{width:100%;border-collapse:collapse;text-align:left}#view-personal .pr-table th,#view-personal .pr-table td{padding:10px;border-bottom:1px solid #e0e6ef}#view-personal .pr-table th{background:#f2eef9}#view-personal .pr-wrap{overflow:auto}#view-personal .pr-calendar{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:5px}#view-personal .pr-day{min-height:64px;background:#f6f3fc;border-radius:8px;padding:6px;overflow-wrap:anywhere}#view-personal .pr-day b{display:block}#view-personal .pr-note{background:#f4efff;padding:12px;border-radius:10px;color:#50328b}";panel.append(style);
 const hero=el("section",null,"pr-hero");hero.append(el("h2",profile.display_name),el("p",teamAdmin()?"Vista administrativa del espacio individual":"Mi espacio de trabajo · Reclutamiento"));panel.append(hero);
 if(teamAdmin()){
  const controls=el("section",null,"panel"),label=el("label","Consultar espacio de reclutador"),picker=el("select",null,"field"),back=el("button","← Volver al equipo","btn ghost");picker.setAttribute("aria-label","Reclutador a supervisar");
  for(const p of adminRecruiterProfiles){const o=el("option",p.display_name+" · "+(({active:"Activo",pending:"En preparación",inactive:"Inactivo"})[p.status]||"Estado no disponible"));o.value=p.user_id;picker.append(o);}
  picker.value=profile.user_id;picker.onchange=()=>{if(valid())openRecruiterWorkspace(picker.value);};back.type="button";back.onclick=()=>navigate("equipo");label.append(picker);controls.append(label,back,el("p","Vista administrativa de solo consulta. No cambia el usuario ni la propiedad de los registros.","pr-note"));panel.append(controls);
 }
 const tabs=el("div",null,"pr-tabs"),body=el("section",null,"panel");panel.append(tabs,body);
 let records=[],tasks=[],owned=[],preliminary=null,assignedMessages=null,ready=false;let tab="resumen";const buttons={};const fmtDate=v=>v?new Intl.DateTimeFormat("es-MX",{timeZone:"America/Mexico_City",dateStyle:"medium",timeStyle:"short"}).format(new Date(v)):"Sin fecha";const norm=v=>String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
 const table=(headers,rows)=>{const wrap=el("div",null,"pr-wrap"),t=el("table",null,"pr-table"),head=el("thead"),hr=el("tr");headers.forEach(h=>hr.append(el("th",h)));head.append(hr);t.append(head);const tb=el("tbody");for(const row of rows){const tr=el("tr");for(const v of row){const td=el("td");if(v instanceof Node)td.append(v);else td.textContent=v??"—";tr.append(td);}tb.append(tr);}t.append(tb);wrap.append(t);return wrap;};
 const metric=(label,n)=>{const c=el("div",null,"pr-card");c.append(el("span",label),el("strong",n));return c;};
 const state=r=>norm(r.departure)==="si"?"Baja":norm(r.hired)==="si"?"Contratado":r.appointment_at?"Cita registrada":norm(r.viable)==="si"?"Viable":norm(r.viable)==="no"?"No viable":"Sin valoración";
 const appointments=()=>records.filter(r=>r.appointment_at).map(r=>({name:r.full_name||"Sin nombre",date:r.appointment_at,source:"Registro semanal"})).concat(tasks.filter(t=>t.status==="pending").map(t=>({name:t.title,date:t.due_at,source:"Agenda CRM"}))).filter(x=>Number.isFinite(Date.parse(x.date))).sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
 function draw(){if(!valid())return;for(const [k,b] of Object.entries(buttons))b.setAttribute("aria-selected",String(k===tab));body.replaceChildren();if(!ready){body.append(el("p","Consultando registros propios…"));return;}
 if(tab==="resumen"){const grid=el("div",null,"pr-grid");for(const [label,n] of [["Registros de trabajo",records.length],["Viables",records.filter(r=>norm(r.viable)==="si").length],["Contratados",records.filter(r=>norm(r.hired)==="si").length],["Citas con fecha",records.filter(r=>r.appointment_at).length],["Expedientes CRM asignados",owned.length],["Seguimientos pendientes",tasks.filter(t=>t.status==="pending").length]])grid.append(metric(label,n));body.append(grid,el("p","Histórico completo de registros vinculados. El pipeline CRM y el registro semanal se mantienen separados para evitar duplicados.","pr-note"));const btn=el("button",teamAdmin()?"Ver trabajo semanal de este reclutador":"Abrir resumen semanal y PDF","btn yellow");btn.type="button";btn.onclick=()=>{if(teamAdmin()){tab="semanal";draw();}else navigate("resumen");};body.append(btn);const dossierBtn=el("button","Consultar expedientes preliminares","btn ghost");dossierBtn.type="button";dossierBtn.onclick=()=>{if(teamAdmin()){tab="expedientes";draw();}else navigate("expedientes");};body.append(dossierBtn);}
 else if(tab==="contactos"){body.append(el("h3","Base de contactos propia"),el("p","Registros de trabajo vinculados a este perfil. No se fusionan automáticamente.","small"));const search=el("input",null,"field");search.type="search";search.placeholder="Buscar por nombre, teléfono o zona";const list=el("div");body.append(search,list);const update=()=>{const q=norm(search.value);const rows=records.filter(r=>[r.full_name,r.phone,r.zone].some(x=>norm(x).includes(q)));list.replaceChildren(el("p",rows.length+" registros","small"),table(["Candidato","Teléfono","Zona","Estado","Semana"],rows.map(r=>{const p=el("div",null,"ww-person");p.style.cssText="display:flex;gap:8px;align-items:center";p.append(weeklyAvatar(r),el("span",r.full_name||"Sin nombre"));return [p,r.phone,r.zone,state(r),r.week_start];})));};search.oninput=update;update();if(!teamAdmin()){const btn=el("button","Registrar o editar desde resumen semanal","btn yellow");btn.type="button";btn.onclick=()=>navigate("resumen");body.append(btn);}}
 else if(tab==="semanal"){
  body.append(el("h3","Trabajo semanal de "+profile.display_name),el("p","Registros del responsable seleccionado, sin combinar con otros reclutadores.","small"));
  const pick=el("input",null,"field");pick.type="date";pick.setAttribute("aria-label","Semana de trabajo");pick.value=andyGoalWeek().start;const output=el("div");body.append(pick,output);
  const show=()=>{if(!valid())return;const period=weeklyWorkPeriod(pick.value);if(!period){output.replaceChildren(el("p","Selecciona una fecha válida."));return;}const rows=records.filter(r=>r.week_start===period.start);const grid=el("div",null,"pr-grid");for(const [label,n] of [["Registros",rows.length],["Citas registradas",rows.filter(r=>r.appointment_at).length],["Contrataciones registradas",rows.filter(r=>norm(r.hired)==="si").length]])grid.append(metric(label,n));output.replaceChildren(el("p","Semana "+period.start+" al "+period.end,"small"),grid,rows.length?table(["Nombre","Teléfono","Zona","Estado","Cita"],rows.map(r=>[r.full_name,r.phone,r.zone,state(r),fmtDate(r.appointment_at)])):el("p","Sin registros visibles para esta semana."));};pick.onchange=show;show();
 }
 else if(tab==="expedientes"){body.append(el("h3","Expedientes de "+profile.display_name),el("p","Registros vinculados por responsable. No se transfieren ni editan desde esta vista.","small"));body.append(el("h4","Postulaciones formalizadas"),owned.length?table(["Candidato","Vacante","Etapa"],owned.map(r=>[r.full_name,r.job_slug,stageNames[r.stage]||r.stage])):el("p","Sin postulaciones asignadas visibles."));body.append(el("h4","Expedientes preliminares"),preliminary===null?el("p","Consulta no disponible. Verifica permisos."):preliminary.length?table(["Contacto","Origen","Estado","Resumen"],preliminary.map(r=>[r.display_name,r.source_kind,r.review_status,r.summary])):el("p","Sin expedientes preliminares asignados visibles."));}
 else if(tab==="mensajes"&&teamAdmin()){body.append(el("h3","Conversaciones asignadas"),el("p","Solo conversaciones explícitamente asignadas a este usuario; no se atribuyen conversaciones sin responsable.","small"),assignedMessages===null?el("p","No fue posible consultar las asignaciones."):assignedMessages.length?table(["Contacto","Canal","Estado","Última actividad"],assignedMessages.map(r=>[r.name,r.channel,r.status,fmtDate(r.date)])):el("p","Sin conversaciones asignadas visibles."));}
 else if(tab==="pipeline"){body.append(el("h3","Pipeline de registros de trabajo"),el("p","Clasificación según estados registrados por la reclutadora; no modifica etapas del CRM.","small"));const grid=el("div",null,"pr-grid");for(const name of ["Sin valoración","Viable","No viable","Cita registrada","Contratado","Baja"]){const c=el("div",null,"pr-card"),rows=records.filter(r=>state(r)===name);c.append(el("h4",name+" · "+rows.length));for(const r of rows)c.append(el("p",(r.full_name||"Sin nombre")+" · "+(r.zone||"Sin zona")));grid.append(c);}body.append(grid);body.append(el("h3","Expedientes CRM asignados"),table(["Candidato","Vacante","Etapa"],owned.map(r=>[r.full_name,r.job_slug,stageNames[r.stage]||r.stage])));}
 else if(tab==="agenda"){body.append(el("h3",teamAdmin()?"Agenda de "+profile.display_name:"Mi agenda"),el("p","Las citas semanales y tareas CRM se presentan como fuentes distintas.","small"),table(["Actividad / candidato","Fecha","Origen"],appointments().map(x=>[x.name,fmtDate(x.date),x.source])));}
 else if(tab==="calendario"){body.append(el("h3",teamAdmin()?"Calendario de "+profile.display_name:"Mi calendario"));const month=el("input",null,"field");month.type="month";month.value=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Mexico_City",year:"numeric",month:"2-digit"}).format(new Date()).replace(/\//g,"-");const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Mexico_City",year:"numeric",month:"2-digit"}).formatToParts(new Date());month.value=parts.find(x=>x.type==="year").value+"-"+parts.find(x=>x.type==="month").value;const cal=el("div",null,"pr-calendar");body.append(month,cal);const render=()=>{cal.replaceChildren();if(!/^\d{4}-\d{2}$/.test(month.value))return;const [y,m]=month.value.split("-").map(Number);for(const d of ["Lun","Mar","Mié","Jue","Vie","Sáb","Dom"])cal.append(el("b",d));const start=(new Date(Date.UTC(y,m-1,1)).getUTCDay()+6)%7;for(let i=0;i<start;i++)cal.append(el("div"));const events=appointments();for(let d=1;d<=new Date(Date.UTC(y,m,0)).getUTCDate();d++){const day=el("div",null,"pr-day"),key=month.value+"-"+String(d).padStart(2,"0");day.append(el("b",d));for(const e of events.filter(x=>new Date(Date.parse(x.date)-21600000).toISOString().slice(0,10)===key))day.append(el("small",e.name));cal.append(day);}};month.onchange=render;render();}
 else {body.append(el("h3",tab==="mensajes"?"Mis mensajes":"Mis campañas"),el("p",tab==="mensajes"?"La bandeja independiente está pendiente de validar la asignación por canal y anuncio. No se muestran conversaciones compartidas.":"La consulta de campañas asignadas se habilitará cuando se configure la atribución por anuncio y reclutador. No se muestran métricas de otras campañas.","pr-note"));}
 }
 for(const [key,label] of [["resumen","Resumen general"],...(teamAdmin()?[["semanal","Trabajo semanal"],["expedientes","Expedientes"]]:[]),["contactos","Contactos"],["agenda","Agenda"],["calendario","Calendario"],["campanas","Campañas"],["mensajes","Mensajes"],["pipeline","Pipeline"]]){const b=el("button",label);b.type="button";b.onclick=()=>{if(valid()){tab=key;draw();}};buttons[key]=b;tabs.append(b);}draw();
 try{for(let offset=0;offset<10000;offset+=200){const q=await db.from("cl360_weekly_work_records").select("full_name,phone,zone,viable,hired,departure,appointment_at,week_start,source_sheet,source_row").eq("workspace_id",WS).eq("recruiter_user_id",profile.user_id).order("week_start",{ascending:false}).order("source_sheet").order("source_row").range(offset,offset+199);if(!valid())return;if(q.error)throw Error("records");records.push(...q.data);if(q.data.length<200)break;if(offset===9800)throw Error("limit");}const [a,c]=await Promise.all([db.from("cl360_followups").select("title,due_at,status").eq("workspace_id",WS).eq("assigned_user_id",profile.user_id).limit(500),db.from("cl360_candidates").select("full_name,job_slug,stage").eq("workspace_id",WS).eq("assigned_user_id",profile.user_id).limit(500)]);if(!valid())return;if(a.error||c.error)throw Error("assigned");tasks=a.data;owned=c.data;
 if(teamAdmin()){
  const [d,m]=await Promise.all([db.from("cl360_preliminary_dossiers").select("id,display_name,source_kind,review_status,summary").eq("workspace_id",WS).eq("owner_user_id",profile.user_id).order("id").limit(500),db.rpc("cl360_messenger_pipeline")]);if(!valid())return;
  preliminary=!d.error&&Array.isArray(d.data)?d.data:null;
  assignedMessages=!m.error&&Array.isArray(m.data)?m.data.filter(x=>x.assigned_user_id===profile.user_id).map(x=>({name:x.display_name||"Contacto de Facebook",channel:"Messenger",status:x.status,date:x.last_message_at})):null;
 }
 ready=true;draw();}catch{if(valid())body.replaceChildren(el("p","No fue posible consultar todos los datos del espacio personal.","error"));}
}
function teamAdmin(){return canLoad&&["owner","admin"].includes(staffRole);}
function dossiersAllowed(){return canLoad&&(teamAdmin()||personalProfile?.user_id===user?.id);}
let dossierVersion=0;
let candidateListMode="preliminary",candidateDossierCount=null;
(()=>{
 const view=$("view-candidatos"),formal=$("candidates-section");if(!view||!formal)return;
 const tabs=document.createElement("div");tabs.id="candidate-source-tabs";tabs.className="candidate-source-tabs hide";tabs.setAttribute("role","tablist");tabs.setAttribute("aria-label","Tipos de expediente");
 const make=(id,label,mode)=>{const b=document.createElement("button");b.type="button";b.id=id;b.textContent=label;b.setAttribute("role","tab");b.onclick=()=>setCandidateListMode(mode);tabs.append(b);};
 make("candidate-preliminary-tab","Contactos y expedientes","preliminary");make("candidate-formal-tab","Postulaciones formalizadas","formal");
 const panel=document.createElement("div");panel.id="candidate-preliminary-panel";panel.hidden=true;formal.before(tabs,panel);
 const style=document.createElement("style");style.textContent="#candidate-source-tabs{display:flex;gap:8px;margin:0 0 12px;flex-wrap:wrap}#candidate-source-tabs.hide,#candidate-preliminary-panel[hidden],#candidates-section[hidden]{display:none!important}#candidate-source-tabs button{flex:1 1 140px;padding:12px 9px;min-height:44px;border-radius:10px;border:1px solid #d7ddea;background:white;color:#3f4e69;font-weight:700;cursor:pointer}#candidate-source-tabs button[aria-selected=true]{background:#ece4fc;color:#6436ad;border-color:#cbb9ee}";document.head.append(style);
})();
function syncCandidateList(){
 const allow=dossiersAllowed(),showPreliminary=allow&&candidateListMode==="preliminary";
 $("candidate-source-tabs")?.classList.toggle("hide",!allow);const formal=$("candidates-section"),panel=$("candidate-preliminary-panel");if(formal)formal.hidden=showPreliminary;if(panel)panel.hidden=!showPreliminary;
 const p=$("candidate-preliminary-tab"),f=$("candidate-formal-tab");if(p){p.textContent="Contactos y expedientes"+(candidateDossierCount===null?"":" ("+candidateDossierCount+")");p.setAttribute("aria-selected",String(showPreliminary));}if(f){f.textContent="Postulaciones formalizadas ("+candidates.length+")";f.setAttribute("aria-selected",String(!showPreliminary));}
 if(showPreliminary)$("result-count").textContent=candidateDossierCount===null?"":"("+candidateDossierCount+")";
 else $("result-count").textContent="("+candidates.length+")";
}
function setCandidateListMode(mode,refresh=true){document.querySelectorAll("dialog.ds-dialog[open]").forEach(d=>d.close());
 candidateListMode=dossiersAllowed()&&mode==="preliminary"?"preliminary":"formal";syncCandidateList();
 if(candidateListMode==="preliminary"){selected=null;$("detail")?.classList.add("hide");if(refresh&&activeView==="candidatos")void renderDossiers("candidatos");}
 else renderCandidates();
}

(()=>{
 const settings=$("view-ajustes"),nav=document.querySelector('[data-nav="resumen"]'),actions=settings?.querySelector(".settings-actions");if(!settings||!nav)return;
 const button=document.createElement("button");button.type="button";button.className="nav-item hide";button.dataset.nav="expedientes";button.textContent="▣ Expedientes preliminares";nav.after(button);
 if(actions){const b=document.createElement("button");b.type="button";b.className="btn ghost hide";b.id="dossier-mobile-link";b.dataset.go="expedientes";b.textContent="▣ Expedientes preliminares";actions.prepend(b);}
 const view=document.createElement("section");view.className="app-view hide";view.dataset.view="expedientes";view.id="view-expedientes";settings.before(view);
})();
async function renderDossiers(view="expedientes"){
 const embedded=view==="candidatos",panel=$(embedded?"candidate-preliminary-panel":"view-expedientes");if(!panel||!dossiersAllowed())return;const actor=user.id,version=++dossierVersion,valid=()=>dossiersAllowed()&&user?.id===actor&&activeView===view&&(!embedded||candidateListMode==="preliminary")&&version===dossierVersion;
 document.querySelectorAll("dialog.ds-dialog[open]").forEach(d=>d.close());
 const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!=null)n.textContent=String(txt);if(cls)n.className=cls;return n;};
 panel.replaceChildren();const style=el("style");style.textContent=".ds-directory{padding:14px!important}.ds-head{display:flex;align-items:center;justify-content:space-between;gap:8px}.ds-head h2{margin:0;font-size:20px}.ds-head button{min-height:40px;padding:8px 12px}.ds-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;margin:12px 0}.ds-stat{background:#f2edf9;color:#5e369c;border:1px solid #ded4f1;border-radius:10px;padding:9px 6px;text-align:center;cursor:pointer;min-width:0}.ds-stat[aria-pressed=true]{outline:2px solid #7541c6;background:#eae0fb}.ds-stat strong{display:block;font-size:23px}.ds-stat span{display:block;font-size:11px;line-height:1.25}.ds-filters{display:grid;grid-template-columns:2fr 1fr;gap:8px;margin:10px 0}.ds-filters .field{width:100%;margin:0;min-width:0}.ds-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:8px}.ds-row{display:flex;align-items:center;gap:10px;width:100%;min-width:0;padding:11px;text-align:left;border:1px solid #dce4ef;border-radius:11px;background:white;color:#192e49;cursor:pointer}.ds-row:hover,.ds-row:focus-visible{border-color:#7541c6;background:#f8f5fe}.ds-avatar{display:grid;place-items:center;width:40px;height:40px;flex:none;border-radius:50%;background:#eee5ff;color:#683bb0;font-size:14px;font-weight:800}.ds-avatar[data-source=messenger]{background:#e6f0ff;color:#2365a9}.ds-main{flex:1;min-width:0}.ds-main strong{display:block;font-size:14px;line-height:1.35;overflow-wrap:anywhere}.ds-meta{display:block;font-size:12px;color:#61728b;margin-top:3px;overflow-wrap:anywhere}.ds-arrow{font-size:21px;color:#7855af;flex:none}.ds-pages{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:12px}.ds-pages[hidden]{display:none!important}.ds-pages button{min-height:44px;padding:8px 12px}.ds-info{font-size:12px;color:#53637c;margin:10px 0}.ds-info summary{cursor:pointer;color:#6436ad}.ds-info p{margin:6px 0}.ds-dialog{border:0;border-radius:18px;width:min(560px,calc(100vw - 24px));max-width:100%;max-height:85dvh;padding:0;box-shadow:0 16px 65px #14274455;color:#17283d;background:white;overflow:auto}.ds-dialog::backdrop{background:#14274488}.ds-dialog-head{position:sticky;top:0;display:flex;align-items:center;gap:10px;justify-content:space-between;background:white;border-bottom:1px solid #dce4ef;padding:14px;z-index:1}.ds-dialog-head h3{font-size:18px;margin:0;overflow-wrap:anywhere}.ds-dialog-head button{min-height:44px;flex:none}.ds-dialog-body{padding:16px;overflow-wrap:anywhere}.ds-dialog-body h4{margin:16px 0 8px}.ds-dialog-body dl{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:0}.ds-field{background:#f4f6fa;border-radius:9px;padding:10px;min-width:0}.ds-field dt{font-size:11px;color:#53637c;font-weight:700}.ds-field dd{margin:4px 0 0;font-size:14px;overflow-wrap:anywhere}.ds-tag{display:inline-block;border-radius:12px;background:#f0e9fc;color:#6435a9;padding:4px 9px;font-size:12px}.ds-pending{padding:12px;background:#f5f0ff;border-radius:10px;color:#50328b}.ds-pending ul{margin:8px 0;padding-left:20px}.ds-dialog-body p{line-height:1.45}@media(max-width:650px){.ds-list{grid-template-columns:1fr}.ds-filters{grid-template-columns:1fr}.ds-directory{padding:12px!important}.ds-row{padding:9px;min-height:64px}.ds-dialog{width:100%;height:100dvh;max-height:100dvh;margin:0;max-width:none;border-radius:0}.ds-dialog-body{padding-bottom:calc(24px + env(safe-area-inset-bottom,0px))}.ds-pages button{font-size:12px}.ds-head h2{font-size:18px}}";
 panel.append(style);
 const results=el("section",null,"panel ds-directory");results.append(el("p","Consultando expedientes protegidos…"));panel.append(results);
 try{
 const records=[];for(let offset=0;offset<10000;offset+=200){let q=db.from("cl360_preliminary_dossiers").select("id,owner_user_id,source_kind,source_key,display_name,summary,evidence,pending_fields,review_status,updated_at").eq("workspace_id",WS);if(!teamAdmin())q=q.eq("owner_user_id",actor);const r=await q.order("source_kind").order("id").range(offset,offset+199);if(!valid())return;if(r.error||!Array.isArray(r.data))throw Error("read");records.push(...r.data);if(r.data.length<200)break;if(offset===9800)throw Error("limit");}

 if(embedded){candidateDossierCount=records.length;syncCandidateList();}
 results.replaceChildren();
 const heading=el("div",null,"ds-head"),refresh=el("button","↻ Actualizar","btn ghost");refresh.type="button";refresh.onclick=()=>void renderDossiers(view);heading.append(el("h2","Base de contactos"),refresh);results.append(heading);
 const stats=el("div",null,"ds-stats"),search=el("input",null,"field");search.type="search";search.placeholder="Buscar nombre, zona o teléfono";search.setAttribute("aria-label","Buscar expedientes");
 const sort=el("select",null,"field");sort.setAttribute("aria-label","Ordenar expedientes");for(const [value,label] of [["name","Nombre A–Z"],["recent","Actualización reciente"]]){const o=el("option",label);o.value=value;sort.append(o);}
 const filters=el("div",null,"ds-filters"),tally=el("p",null,"small"),list=el("div",null,"ds-list"),pages=el("div",null,"ds-pages");
 const prev=el("button","‹ Anterior","btn ghost"),next=el("button","Siguiente ›","btn ghost"),pageLabel=el("span",null,"small");prev.type=next.type="button";pages.append(prev,pageLabel,next);
 const info=el("details",null,"ds-info");info.append(el("summary","Sobre estos registros"),el("p","Expedientes de origen, no personas únicas ni postulaciones formalizadas. Messenger conserva su responsable actual. No se han fusionado identidades ni confirmado vacantes o consentimientos."));
 const pendingOnly=el("input");pendingOnly.type="checkbox";const pendingLabel=el("label",null,"small");pendingLabel.style.cssText="display:flex;gap:7px;align-items:center;margin:0 0 10px";pendingLabel.append(pendingOnly,el("span","Solo expedientes con información pendiente"));filters.append(search,sort);results.append(stats,filters,pendingLabel,tally,list,pages,info);
 const dialog=el("dialog",null,"ds-dialog");dialog.setAttribute("aria-label","Expediente individual");panel.append(dialog);
 const norm=v=>String(v??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
 const fact=(r,k)=>r.evidence?.intake?.conflicts?.[k]?null:r.evidence?.intake?.fields?.[k]?.value;
 const name=r=>r.display_name||"Sin nombre registrado";
 const source=r=>r.source_kind==="weekly"?"Registro semanal":"Messenger";
 const initials=r=>r.display_name?String(r.display_name).trim().split(/\s+/).slice(0,2).map(x=>x[0]).join("").toUpperCase():"?";
 const open=(r,trigger)=>{
  if(!valid())return;
  dialog.replaceChildren();const e=r.evidence||{},intake=e.intake||{},head=el("div",null,"ds-dialog-head"),close=el("button","Cerrar ×","btn ghost");
  close.type="button";close.onclick=()=>dialog.close();head.append(el("h3",name(r)),close);
  const body=el("div",null,"ds-dialog-body");body.append(el("span",source(r)+(e.week_start?" · "+e.week_start:""),"ds-tag"),el("h4","Resumen"),el("p",r.summary));
  const fields=r.source_kind==="weekly"?[["Teléfono",e.phone],["Zona",e.zone],["Experiencia registrada",e.experience],["Observación original",e.original_note],["Viabilidad indicada por reclutadora",e.human_viability],["Contratación registrada",e.human_hired],["Baja registrada",e.human_departure],["Fecha de trabajo",e.work_date],["Cita registrada",e.appointment_at],["Fecha de contratación",e.hired_on]]:Object.entries({name:"Nombre extraído",phone:"Teléfono extraído",zone:"Zona extraída",experience:"Experiencia extraída",shift:"Turno extraído"}).map(([k,label])=>[label,intake.conflicts?.[k]?"Datos contradictorios · revisar conversación":intake.fields?.[k]?.value]);
  const dl=el("dl");for(const [label,value] of fields){const item=el("div",null,"ds-field");item.append(el("dt",label),el("dd",value??"Sin información"));dl.append(item);}body.append(el("h4","Información registrada"),dl);
  const pending=el("section",null,"ds-pending");pending.append(el("strong","Pendiente de confirmar"));const ul=el("ul");for(const p of (r.pending_fields||[]))ul.append(el("li",p));if(ul.children.length)pending.append(ul);else pending.append(el("p","Sin campos señalados"));body.append(el("h4","Revisión del expediente"),pending);
  if(r.source_kind==="messenger")body.append(el("p","Extracción preliminar; verificar contra el mensaje original. No constituye autorización de contacto.","small"));dialog.append(head,body);
  dialog.onclose=()=>{dialog.replaceChildren();if(valid()&&trigger.isConnected)trigger.focus({preventScroll:true});};dialog.showModal();dialog.scrollTop=0;close.focus({preventScroll:true});
 };
 let kind="all",page=1;const pageSize=8,statButtons={};for(const [k,label,count] of [["all","Total",records.length],["weekly","Trabajo semanal",records.filter(r=>r.source_kind==="weekly").length],["messenger","Messenger",records.filter(r=>r.source_kind==="messenger").length]]){const button=el("button",null,"ds-stat");button.type="button";button.append(el("strong",count),el("span",label));button.onclick=()=>{kind=k;page=1;draw();};statButtons[k]=button;stats.append(button);}
 const draw=()=>{
  if(!valid())return;for(const [k,button] of Object.entries(statButtons))button.setAttribute("aria-pressed",String(k===kind));
  const q=norm(search.value),found=records.filter(r=>(kind==="all"||kind===r.source_kind)&&(!pendingOnly.checked||r.pending_fields?.length)&&(!q||[r.display_name,r.evidence?.phone,r.evidence?.zone,fact(r,"name"),fact(r,"phone"),fact(r,"zone")].some(v=>norm(v).includes(q))));
  found.sort((a,b)=>sort.value==="recent"?(Date.parse(b.updated_at)||0)-(Date.parse(a.updated_at)||0)||a.id.localeCompare(b.id):(!a.display_name)-(!b.display_name)||name(a).localeCompare(name(b),"es",{sensitivity:"base"})||a.id.localeCompare(b.id));
  const max=Math.max(1,Math.ceil(found.length/pageSize));page=Math.min(max,Math.max(1,page));const start=(page-1)*pageSize,end=Math.min(start+pageSize,found.length);tally.textContent=found.length?"Mostrando "+(start+1)+"–"+end+" de "+found.length+" expedientes":"0 expedientes encontrados";pageLabel.textContent="Página "+page+" de "+max;prev.disabled=page===1;next.disabled=page===max;pages.hidden=found.length<=pageSize;list.replaceChildren();
  for(const r of found.slice(start,end)){const row=el("button",null,"ds-row");row.type="button";row.setAttribute("aria-label","Abrir expediente de "+name(r));const avatar=el("span",initials(r),"ds-avatar");avatar.dataset.source=r.source_kind;avatar.setAttribute("aria-hidden","true");const main=el("span",null,"ds-main"),zone=r.source_kind==="weekly"?r.evidence?.zone:fact(r,"zone");const meta=[source(r),zone?(r.source_kind==="messenger"?"Zona por verificar: ":"")+zone:null].filter(Boolean).join(" · ");main.append(el("strong",name(r)),el("span",meta,"ds-meta"),el("span",(r.pending_fields||[]).length+" campos por revisar","ds-meta"));row.append(avatar,main,el("span","›","ds-arrow"));row.onclick=()=>open(r,row);list.append(row);}
  if(!found.length)list.append(el("p","No hay coincidencias. Prueba otro nombre o filtro.","small"));
 };
 search.oninput=()=>{page=1;draw();};sort.onchange=()=>{page=1;draw();};pendingOnly.onchange=()=>{page=1;draw();};prev.onclick=()=>{page--;draw();tally.scrollIntoView({block:"nearest"});};next.onclick=()=>{page++;draw();tally.scrollIntoView({block:"nearest"});};draw();
 }catch{if(valid())results.replaceChildren(el("p","No fue posible consultar los expedientes. Verifica los permisos y la conexión.","error"));}
}
function weeklyShortcutAllowed(){return canLoad&&["owner","admin","manager"].includes(staffRole);}
function syncRecruitmentShortcuts(){
 for(const [id,allowed] of [["mobile-weekly-shortcut",weeklyShortcutAllowed()],["home-weekly-shortcut",weeklyShortcutAllowed()],["mobile-personal-shortcut",personalAllowed()],["home-personal-shortcut",personalAllowed()],["mobile-team-shortcut",teamAdmin()]]){const b=$(id);if(b){b.hidden=!allowed;b.style.display=allowed?"":"none";}}
}
(()=>{
 const actions=document.querySelector("#view-ajustes .settings-actions"),home=$("view-inicio");
 const style=document.createElement("style");style.textContent="#view-ajustes .settings-actions{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px}#view-ajustes .settings-actions>button{flex:none;min-height:48px;padding:12px;text-align:left}#view-ajustes .settings-actions>button[hidden],#cl360-home-shortcuts>button[hidden]{display:none!important}#cl360-home-shortcuts{display:flex;flex-wrap:wrap;gap:10px;margin:0 0 14px}#cl360-home-shortcuts>button{flex:1 1 180px;min-height:46px}@media(max-width:700px){#view-ajustes .settings-actions{grid-template-columns:1fr}#view-ajustes .settings-actions>button{height:auto;min-height:48px}#cl360-home-shortcuts>button{flex:1 1 140px}}";document.head.append(style);
 const make=(id,label,view,cls="btn ghost")=>{const b=document.createElement("button");b.type="button";b.id=id;b.className=cls;b.dataset.go=view;b.textContent=label;b.hidden=true;b.style.display="none";return b;};
 if(actions){actions.prepend(make("mobile-personal-shortcut","◉ Mi espacio de reclutamiento","personal"),make("mobile-weekly-shortcut","▤ Resumen semanal de trabajo","resumen"),make("mobile-team-shortcut","♙ Equipo de reclutamiento","equipo"));}
 if(home){const box=document.createElement("div");box.id="cl360-home-shortcuts";box.append(make("home-personal-shortcut","◉ Mi espacio de reclutamiento","personal"),make("home-weekly-shortcut","▤ Trabajo semanal","resumen","btn yellow"));home.prepend(box);}
})();

let teamRenderVersion=0;
(()=>{
 const settings=$("view-ajustes"),nav=document.querySelector('[data-nav="resumen"]');if(!settings||!nav)return;
 const btn=document.createElement("button");btn.type="button";btn.className="nav-item hide";btn.dataset.nav="equipo";btn.textContent="♙ Equipo de reclutamiento";nav.after(btn);
 const view=document.createElement("section");view.className="app-view hide";view.dataset.view="equipo";view.id="view-equipo";settings.before(view);
})();
async function renderRecruitmentTeam(){
 const panel=$("view-equipo");if(!panel||!teamAdmin())return;
 const actor=user?.id,version=++teamRenderVersion,valid=()=>teamAdmin()&&user?.id===actor&&version===teamRenderVersion&&activeView==="equipo";
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
 panel.replaceChildren();const style=el("style");style.textContent="#view-equipo .rt-hero{padding:24px;border-radius:18px;background:linear-gradient(115deg,#142d49,#56378e);color:white}#view-equipo .rt-hero h2{margin:0 0 8px;color:white}#view-equipo .rt-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin:16px 0}#view-equipo .rt-card{padding:16px;border:1px solid #ded7ed;border-radius:14px;background:#fff;color:#17283d}#view-equipo .rt-card strong{display:block;font-size:28px;color:#6840bb;margin-top:6px}#view-equipo .rt-table{width:100%;border-collapse:collapse;text-align:left}#view-equipo .rt-table th,#view-equipo .rt-table td{padding:12px;border-bottom:1px solid #dbe4ef}#view-equipo .rt-table th{background:#f1edf8}#view-equipo .rt-state{display:inline-block;padding:5px 9px;border-radius:12px;background:#fff1d5;color:#805600}#view-equipo .rt-note{padding:14px;border-radius:12px;background:#f4efff;color:#50328b;margin:12px 0}#view-equipo .rt-wrap{overflow-x:auto}";panel.append(style);
 const hero=el("section",null,"rt-hero");hero.append(el("h2","Equipo de reclutamiento"),el("p","Administración centralizada · perfiles y propiedad de registros"));panel.append(hero);
 const actions=el("div",null,"settings-actions"),refresh=el("button","Actualizar equipo","btn yellow");refresh.type="button";refresh.onclick=()=>void renderRecruitmentTeam();actions.append(refresh);panel.append(actions);
 const note=el("p","Selecciona un reclutador para supervisar su espacio en modo consulta. La gestión de cuentas, vacantes y canales permanece sin cambios.","rt-note");panel.append(note);
 const body=el("section",null,"panel");body.append(el("p","Consultando perfiles protegidos…"));panel.append(body);
 try{
 const result=await db.from("cl360_recruiter_profiles").select("user_id,display_name,status,created_at").eq("workspace_id",WS).order("display_name");if(!valid())return;if(result.error||!Array.isArray(result.data))throw Error("profiles");
 const profiles=result.data;adminRecruiterProfiles=profiles;
 const counts=await Promise.all(profiles.map(async p=>{const q=await db.from("cl360_weekly_work_records").select("source_row",{head:true,count:"exact"}).eq("workspace_id",WS).eq("recruiter_user_id",p.user_id);return q.error||!Number.isInteger(q.count)?null:q.count;}));if(!valid())return;
 body.replaceChildren();const grid=el("div",null,"rt-grid");const total=counts.every(n=>n!==null)?counts.reduce((a,b)=>a+b,0):"No disponible";
 for(const [label,n] of [["Perfiles preparados",profiles.length],["Perfiles activos",profiles.filter(p=>p.status==="active").length],["Registros vinculados",total]]){const c=el("div",null,"rt-card");c.append(el("span",label),el("strong",n));grid.append(c);}body.append(grid);
 body.append(el("h3","Directorio de reclutadores"));const wrap=el("div",null,"rt-wrap"),table=el("table",null,"rt-table"),head=el("thead"),hr=el("tr");for(const label of ["Reclutador","Estado del perfil","Registros vinculados","Espacio de trabajo"])hr.append(el("th",label));head.append(hr);table.append(head);const tb=el("tbody");
 profiles.forEach((p,i)=>{const tr=el("tr"),state=el("td");state.append(el("span",({pending:"En preparación",active:"Activo",inactive:"Inactivo"})[p.status]||"Desconocido","rt-state"));const action=el("td"),open=el("button","Ver área de trabajo","btn ghost");open.type="button";open.onclick=()=>{if(valid())openRecruiterWorkspace(p.user_id);};action.append(open);tr.append(el("td",p.display_name),state,el("td",counts[i]??"No disponible"),action);tb.append(tr);});table.append(tb);wrap.append(table);body.append(wrap);if(!profiles.length)body.append(el("p","No existen perfiles registrados."));
 const roadmap=el("section",null,"panel");roadmap.append(el("h3","Controles pendientes de habilitación"));for(const t of ["Alta de reclutadores","Asignación de vacantes","Solicitudes de nuevas vacantes","Canales de Andy","Suspensión y permisos individuales"]){const line=el("p",t+" · pendiente de aislamiento y autorización");roadmap.append(line);}panel.append(roadmap);
 }catch{if(valid())body.replaceChildren(el("p","No fue posible consultar los perfiles. Verifica permisos y conexión.","error"));}
}
function weeklyWorkPeriod(value){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;
 const d=new Date(value+"T00:00:00Z");if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==value)return null;
 d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));const start=d.toISOString().slice(0,10);
 d.setUTCDate(d.getUTCDate()+5);const end=d.toISOString().slice(0,10);d.setUTCDate(d.getUTCDate()+1);
 return {start,end,from:start+"T00:00:00-06:00",until:d.toISOString().slice(0,10)+"T00:00:00-06:00"};
}
let weeklyWorkVersion=0;

function weeklyHistoricalSummary(records){
 const clean=v=>String(v??"").trim();
 const norm=v=>clean(v).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase();
 const state=v=>norm(v)==="SI"?"Sí":norm(v)==="NO"?"No":clean(v)||"Sin información";
 const count=(field,value)=>records.filter(r=>state(r[field])===value).length;
 const group=fn=>[...records.reduce((m,r)=>{const k=fn(r);m.set(k,(m.get(k)||0)+1);return m;},new Map())].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],"es"));
 const ages=["Menores de 18","18–29","30–39","40–49","50–59","60–69","70 o más","Sin dato"];
 const ageGroup=r=>{if(r.age==null||!Number.isInteger(r.age)||r.age<0)return "Sin dato";return r.age<18?ages[0]:r.age<30?ages[1]:r.age<40?ages[2]:r.age<50?ages[3]:r.age<60?ages[4]:r.age<70?ages[5]:ages[6];};
 const possible=r=>/\bVIENE EL LUNES\b/.test(norm(r.information));
 const phoneCounts=records.reduce((m,r)=>{const k=clean(r.phone).replace(/\D/g,"");if(k)m.set(k,(m.get(k)||0)+1);return m;},new Map());
 return {rows:[["Registros",records.length],["Teléfonos únicos",phoneCounts.size],["Viables (valoración humana)",count("viable","Sí")],["No viables",count("viable","No")],["Sin valoración",count("viable","Sin información")],["Contratados marcados",count("hired","Sí")],["Bajas marcadas",count("departure","Sí")],["Posibles citas por confirmar",records.filter(possible).length]],sections:[
 ["Experiencia declarada",group(r=>state(r.experience))],
 ["Distribución de edades (solo descriptiva)",ages.map(k=>[k,records.filter(r=>ageGroup(r)===k).length]).filter(x=>x[1]>0)],
 ["Zona de residencia",group(r=>norm(r.zone)||"Sin información")],
 ["Información y seguimiento (observaciones originales)",group(r=>norm(r.information)||"Sin información")],
 ["Situación registrada",["viable","hired","departure"].flatMap((f,i)=>group(r=>state(r[f])).map(([k,n])=>[["Viable","Contratado","Baja"][i]+": "+k,n]))]
 ],phoneCounts,state,possible};
}

function weeklyAvatar(record){const n=document.createElement("img");n.className="ww-avatar";n.alt="Avatar 3D ilustrativo";n.title="Ilustración genérica, no fotografía del candidato";const key=String(record?.source_sheet??"")+":"+String(record?.source_row??"");let hash=0;for(const c of key)hash=(Math.imul(hash,31)+c.charCodeAt(0))>>>0;n.src=new window.URL("../assets/avatars/avatar-0"+(hash%4+1)+".webp",routeBase).href;n.width=36;n.height=36;n.loading="lazy";n.onerror=()=>{n.onerror=null;n.removeAttribute("src");};return n;}
function appointmentLocalDay(value){
 const d=new Date(value);if(!value||!Number.isFinite(+d))return "";
 const p=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Mexico_City",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(d);
 return ["year","month","day"].map(k=>p.find(x=>x.type===k).value).join("-");
}
function appointmentShiftDay(day,delta){const d=new Date(day+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+delta);return d.toISOString().slice(0,10);}
function appointmentMonth(day,delta=0){const d=new Date(day.slice(0,7)+"-01T12:00:00Z");d.setUTCMonth(d.getUTCMonth()+delta);return d.toISOString().slice(0,10);}
function appointmentRequestedDay(value){if(!/^\d{4}-\d{2}-\d{2}$/.test(value||""))return null;const d=new Date(value+"T12:00:00Z");return Number.isFinite(+d)&&d.toISOString().slice(0,10)===value?value:null;}
function appointmentViewRange(day,mode){
 const first=mode==="week"?appointmentShiftDay(day,-((new Date(day+"T12:00:00Z").getUTCDay()+6)%7)):mode==="month"?appointmentMonth(day):day;
 const end=mode==="month"?appointmentMonth(first,1):appointmentShiftDay(first,mode==="week"?7:1);
 return {first,end};
}
function appointmentDayCounts(rows){
 const counts={pending:0,attended:0,no_show:0,cancelled:0};
 for(const row of rows)counts[appointmentStatus(row)]++;
 return {...counts,active:rows.length-counts.cancelled,total:rows.length};
}
function appointmentStatus(r){return ["attended","no_show","cancelled"].includes(r.appointment_status)?r.appointment_status:"pending";}
function weeklyPhoneKey(value){const phone=String(value??"").replace(/\D/g,"");return /^(?:52|521)\d{10}$/.test(phone)?phone.slice(-10):phone;}
async function deleteWeeklyRecord(client,workspace,week,record){
 if(!workspace||!week||!record?.source_sheet||!Number.isInteger(record.source_row)||!record.updated_at)throw Error("missing record identity");
 const result=await client.from("cl360_weekly_work_records").delete().eq("workspace_id",workspace).eq("week_start",week).eq("source_sheet",record.source_sheet).eq("source_row",record.source_row).eq("updated_at",record.updated_at).select("source_row").single();
 if(result.error||result.data?.source_row!==record.source_row)throw Error("delete not confirmed");
 return true;
}
// CL360: Astrid uses two login accounts for a single operational identity.
// Group presentation and analytics only; preserve original actor IDs and RLS.
function performanceOwnerKey(r){
 const id=r.recruiter_user_id||"unassigned";
 return id==="757925c7-5dc1-4a29-bdd8-f96e5d2dda0e"||id==="3d7a13a4-bc60-44dc-9927-9d8957ef88c4"?"757925c7-5dc1-4a29-bdd8-f96e5d2dda0e":id;
}
function performanceOwnerName(r){return performanceOwnerKey(r)==="757925c7-5dc1-4a29-bdd8-f96e5d2dda0e"?"Astrid Araiza":r.recruiter||"Sin responsable";}
function performanceOwners(rows){return Array.from(new Map(rows.map(r=>[performanceOwnerKey(r),performanceOwnerName(r)]))).sort((a,b)=>a[1].localeCompare(b[1],"es"));}
function recruitmentPerformance(rows,start,now=Date.now(),owner=""){
 const end=appointmentShiftDay(start,7),prev=appointmentShiftDay(start,-7),clock=new Date(now).getTime();
 const scoped=owner?rows.filter(r=>performanceOwnerKey(r)===performanceOwnerKey({recruiter_user_id:owner})):rows;
 const calculate=(from,until)=>{
  const cohort=scoped.filter(r=>r.week_start===from),appointments=scoped.filter(r=>{const d=appointmentLocalDay(r.appointment_at);return d&&d>=from&&d<until;});
  const count=key=>appointments.filter(r=>appointmentStatus(r)===key).length;
  const attended=count("attended"),noShow=count("no_show"),cancelled=count("cancelled"),pending=count("pending"),resolved=attended+noShow;
  const overdue=appointments.filter(r=>appointmentStatus(r)==="pending"&&Date.parse(r.appointment_at)<clock).length;
  const hired=cohort.filter(r=>String(r.hired??"").trim().normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase()==="SI").length;
  const hiresDated=scoped.filter(r=>r.hired_on&&r.hired_on>=from&&r.hired_on<until&&String(r.hired??"").trim().normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase()==="SI").length;
  return {records:cohort.length,scheduled:appointments.length,attended,noShow,cancelled,pending,overdue,hired,hiresDated,attendance:resolved?100*attended/resolved:null,conversion:cohort.length?100*hired/cohort.length:null};
 };
 const today=appointmentLocalDay(new Date(clock)),tomorrow=appointmentShiftDay(today,1);
 return {current:calculate(start,end),previous:calculate(prev,start),today:scoped.filter(r=>appointmentStatus(r)==="pending"&&appointmentLocalDay(r.appointment_at)===today).length,tomorrow:scoped.filter(r=>appointmentStatus(r)==="pending"&&appointmentLocalDay(r.appointment_at)===tomorrow).length,
 followups:scoped.filter(r=>{const day=appointmentLocalDay(r.appointment_at);return day&&day>=start&&day<end&&(appointmentStatus(r)==="no_show"||appointmentStatus(r)==="pending"&&Date.parse(r.appointment_at)<clock);}).sort((a,b)=>Date.parse(a.appointment_at)-Date.parse(b.appointment_at))};
}
function weeklyReportMetrics(records,appointments,hires){
 const uniquePhones=new Set(records.map(r=>weeklyPhoneKey(r.phone)).filter(Boolean)),counts=appointmentDayCounts(appointments);
 return {records:records.length,uniquePhones:uniquePhones.size,missingPhones:records.filter(r=>!weeklyPhoneKey(r.phone)).length,appointments:counts.total,attended:counts.attended,noShow:counts.no_show,cancelled:counts.cancelled,pending:counts.pending,hires:[...hires].sort((a,b)=>String(a.hired_on).localeCompare(String(b.hired_on))||String(a.full_name||"").localeCompare(String(b.full_name||""),"es"))};
}
function weeklyXlsxWorkbook(report,owner){
 if(!report?.weekly||!Array.isArray(report.records)||!Array.isArray(report.appointments)||!appointmentRequestedDay(report.p?.start))throw Error("Reporte semanal no disponible");
 const w=report.weekly,end=appointmentShiftDay(report.p.start,6),encoder=new TextEncoder(),xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
 const esc=value=>String(value??"").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g,"").replace(/[&<>"']/g,k=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"})[k]);
 const crc=b=>{let c=0xffffffff;for(const n of b){c^=n;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0;};
function zip(entries){
 const sizes=Object.entries(entries).map(([name,data])=>[encoder.encode(name),encoder.encode(data)]),locals=sizes.reduce((n,[k,v])=>n+30+k.length+v.length,0),central=sizes.reduce((n,[k])=>n+46+k.length,0);
 const out=new Uint8Array(locals+central+22),d=new DataView(out.buffer),w16=(p,n)=>d.setUint16(p,n,true),w32=(p,n)=>d.setUint32(p,n,true);let p=0,q=locals;
 for(const [k,v] of sizes){
  const c=crc(v);w32(p,0x04034b50);w16(p+4,20);w16(p+12,33);w32(p+14,c);w32(p+18,v.length);w32(p+22,v.length);w16(p+26,k.length);out.set(k,p+30);out.set(v,p+30+k.length);
  w32(q,0x02014b50);w16(q+4,20);w16(q+6,20);w16(q+14,33);w32(q+16,c);w32(q+20,v.length);w32(q+24,v.length);w16(q+28,k.length);w32(q+42,p);out.set(k,q+46);p+=30+k.length+v.length;q+=46+k.length;
 }
 w32(q,0x06054b50);w16(q+8,sizes.length);w16(q+10,sizes.length);w32(q+12,central);w32(q+16,locals);return out;
}

 const d=value=>appointmentRequestedDay(value)?{number:Date.parse(value+"T00:00:00Z")/86400000+25569,style:3}:"";
 const dt=value=>{if(!value||!Number.isFinite(Date.parse(value)))return "";const f=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Mexico_City",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).formatToParts(new Date(value));const p=k=>f.find(v=>v.type===k)?.value;return {number:Date.parse(p("year")+"-"+p("month")+"-"+p("day")+"T"+p("hour")+":"+p("minute")+":"+p("second")+"Z")/86400000+25569,style:4};};
 const status=r=>r.appointment_at?({attended:"Asistió",no_show:"No asistió",cancelled:"Cancelada",pending:"Pendiente"})[appointmentStatus(r)]:"Sin cita";
 const phone=r=>String(r.phone??"");
 const summary=[["Resumen semanal de reclutamiento"],["Responsable / alcance",owner],["Inicio",d(report.p.start)],["Fin",d(end)],["Citas y contrataciones por fecha efectiva. Registros por semana de origen."],[],["Indicador","Total"],["Contrataciones efectivas",w.hires.length],["Registros de la semana",w.records],["Candidatos únicos por teléfono",w.uniquePhones],["Citas registradas",w.appointments],["Asistieron",w.attended],["No asistieron",w.noShow],["Canceladas",w.cancelled],["Pendientes",w.pending],["Registros adicionales con teléfono repetido",w.records-w.uniquePhones-w.missingPhones],["Registros sin teléfono",w.missingPhones],[],["Contrataciones confirmadas"],["Candidato","Fecha contratación","Teléfono","Zona","Semana de origen"],...w.hires.map(r=>[r.full_name,d(r.hired_on),phone(r),r.zone,d(r.week_start)])];
 const records=[["Registros de la semana"],["Candidato","Teléfono","Zona","Fecha registro","Cita (CDMX)","Estado cita","Viabilidad","Contratado","Fecha contratación","Responsable"],...report.records.map(r=>[r.full_name,phone(r),r.zone,d(r.work_date),dt(r.appointment_at),status(r),r.viable,r.hired,d(r.hired_on),r.recruiter])];
 const appointments=[["Citas de la semana"],["Candidato","Teléfono","Zona","Cita (CDMX)","Estado cita","Semana de origen"],...[...report.appointments].sort((a,b)=>Date.parse(a.appointment_at)-Date.parse(b.appointment_at)).map(r=>[r.full_name,phone(r),r.zone,dt(r.appointment_at),status(r),d(r.week_start)])];
 const ns="http://schemas.openxmlformats.org/spreadsheetml/2006/main";
 const sheet=(rows,widths,headers,filter=false)=>xml+'<worksheet xmlns="'+ns+'"><sheetViews><sheetView workbookViewId="0" showGridLines="0">'+(filter?'<pane ySplit="2" topLeftCell="A3" activePane="bottomLeft" state="frozen"/>':'')+'</sheetView></sheetViews><cols>'+widths.map((width,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+width+'" customWidth="1"/>').join("")+'</cols><sheetData>'+rows.map((line,i)=>'<row r="'+(i+1)+'" ht="'+(i===0?25:18)+'" customHeight="1">'+line.map((v,k)=>{const a=String.fromCharCode(65+k)+(i+1),style=i===0||i===18&&rows===summary?1:headers.includes(i)?2:v&&typeof v==="object"?v.style:0,n=v&&typeof v==="object"?v.number:v;return typeof n==="number"&&Number.isFinite(n)?'<c r="'+a+'" s="'+style+'" t="n"><v>'+n+'</v></c>':'<c r="'+a+'" s="'+style+'" t="inlineStr"><is><t xml:space="preserve">'+esc(n)+'</t></is></c>';}).join("")+'</row>').join("")+'</sheetData>'+(filter?'<autoFilter ref="A2:'+String.fromCharCode(64+widths.length)+Math.max(2,rows.length)+'"/>':'')+'</worksheet>';
 const names=["Resumen","Registros","Citas"],sheets=[sheet(summary,[46,20,18,25,19],[6,19]),sheet(records,[38,17,24,19,25,20,17,17,21,26],[1],true),sheet(appointments,[38,17,24,25,20,20],[1],true)];
 const styles=xml+'<styleSheet xmlns="'+ns+'"><numFmts count="2"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy hh:mm"/></numFmts><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF233B50"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
 const rel="http://schemas.openxmlformats.org/package/2006/relationships",office="http://schemas.openxmlformats.org/officeDocument/2006/relationships";
 return zip({
 "[Content_Types].xml":xml+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'+names.map((_,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join("")+'</Types>',
 "_rels/.rels":xml+'<Relationships xmlns="'+rel+'"><Relationship Id="rId1" Type="'+office+'/officeDocument" Target="xl/workbook.xml"/></Relationships>',
 "xl/workbook.xml":xml+'<workbook xmlns="'+ns+'" xmlns:r="'+office+'"><bookViews><workbookView activeTab="0"/></bookViews><sheets>'+names.map((name,i)=>'<sheet name="'+name+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join("")+'</sheets></workbook>',
 "xl/_rels/workbook.xml.rels":xml+'<Relationships xmlns="'+rel+'">'+names.map((_,i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+office+'/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join("")+'<Relationship Id="rId4" Type="'+office+'/styles" Target="styles.xml"/></Relationships>',
 "xl/styles.xml":styles,...Object.fromEntries(sheets.map((s,i)=>["xl/worksheets/sheet"+(i+1)+".xml",s]))
 });
}
function renderWeeklyWork(pilot=null){
 const panel=pilot?.panel||$("view-resumen");if(!panel||!(pilot?pilot.isValid():canLoad))return;
 const actor=pilot?.actorId||user?.id,personal=pilot?.personal===true,version=++weeklyWorkVersion,valid=()=>Boolean(pilot?pilot.isValid():canLoad)&&user?.id===actor&&panel.isConnected&&version===weeklyWorkVersion;
 const personalFilter=q=>personal?q.eq("recruiter_user_id",actor):q;
 const readableRows=result=>!result.error&&Array.isArray(result.data)&&(!personal||result.data.every(r=>r.recruiter_user_id===actor));
 panel.replaceChildren();const style=document.createElement("style");style.textContent="#view-resumen{width:100%;max-width:none}#view-resumen .ww-shell{display:grid;gap:15px;max-width:none}#view-resumen .ww-hero{background:linear-gradient(110deg,#fff 40%,#e9e1ff);border:1px solid #d8d0f0;border-radius:16px;padding:22px;position:relative}#view-resumen .ww-hero h2{font-size:26px;margin:0 0 5px;color:#101b40}#view-resumen .ww-toolbar{display:grid;grid-template-columns:1fr 1fr 1.4fr;gap:12px;align-items:end}#view-resumen .ww-toolbar .field{width:100%;margin:0}#view-resumen .ww-toolbar .settings-actions{margin:0;display:flex;gap:8px}#view-resumen .ww-output{display:grid;gap:14px}#view-resumen .ww-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px}#view-resumen .ww-kpi{display:flex;gap:10px;align-items:center;padding:14px;border-radius:14px;background:var(--tint);border:2px solid white;box-shadow:0 3px 10px #14274b15}#view-resumen .ww-kpi strong{display:block;font-size:28px;color:#101b40}#view-resumen .ww-kpi span{font-size:12px}#view-resumen .ww-note{background:#edf2ff;padding:10px;border-radius:10px;margin:0;font-size:12px}#view-resumen .ww-charts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;align-items:start}#view-resumen .ww-chart{background:white;border:1px solid #d5dfef;border-radius:15px;padding:16px;min-width:0;box-shadow:0 4px 12px #1f32500b}#view-resumen .ww-chart h3{font-size:16px;margin:0 0 14px}#view-resumen .ww-bar{display:grid;grid-template-columns:minmax(70px,1fr) minmax(25px,1fr) auto;gap:8px;align-items:center;font-size:12px;margin:10px 0}#view-resumen .ww-bar span{overflow-wrap:anywhere}#view-resumen .ww-track{height:9px;border-radius:9px;background:#e6e8f2;overflow:hidden}#view-resumen .ww-track i{display:block;height:100%;background:linear-gradient(90deg,#9555e8,#6733c9);border-radius:9px}#view-resumen .ww-more{background:none;border:0;color:#6634ba;text-decoration:underline;cursor:pointer}#view-resumen .ww-person{display:flex;gap:8px;align-items:center}#view-resumen .ww-avatar{width:36px;height:36px;flex:none;border-radius:50%}#view-resumen .ww-feature button{display:flex;width:100%;gap:8px;align-items:center;text-align:left;border:1px solid #d5dfef;background:#f8f9fc;padding:8px;border-radius:10px;margin:6px 0;cursor:pointer}#view-resumen .ww-feature small{display:block;color:#53637c}#view-resumen .ww-editor{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;background:white;border:1px solid #d5dfef;border-radius:15px;padding:12px}#view-resumen .ww-editor:empty{display:none}#view-resumen .ww-editor h3,#view-resumen .ww-editor p{grid-column:1/-1}#view-resumen .ww-editor .field{width:100%}@media(max-width:1100px){#view-resumen .ww-charts{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:650px){#view-resumen .ww-charts,#view-resumen .ww-toolbar,#view-resumen .ww-editor{grid-template-columns:1fr}#view-resumen .ww-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}}";panel.append(style);
 const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n;};
 const card=el("section",undefined,"ww-shell ww-report");panel.append(card);const hero=el("section",undefined,"ww-hero");card.append(hero);
 const mast=el("div",undefined,"ww-mast"),scope=el("div");
 scope.append(el("span","RECLUTAMIENTO · SEMANA DE TRABAJO","ww-kicker"),el("p",personal?"Mis registros asignados":pilot?"Registros compartidos del equipo":"Consulta de registros autorizados","ww-scope"));
 mast.append(scope);hero.append(mast);const toolbar=el("div",undefined,"ww-toolbar");hero.append(toolbar);
 style.textContent+=".app-content:has(#view-resumen:not(.hide)){max-width:none;width:100%;box-sizing:border-box}#view-resumen .ww-tabs{display:flex;gap:8px;flex-wrap:wrap;border-bottom:1px solid #d8e1ee;padding-bottom:8px}#view-resumen .ww-tabs button{border:0;background:transparent;color:#435477;border-radius:9px;padding:12px 20px;font-weight:700;cursor:pointer}#view-resumen .ww-tabs button[aria-selected=true]{background:#eee5ff;color:#6436b6}#view-resumen .ww-kpis{grid-template-columns:repeat(6,minmax(0,1fr))}#view-resumen .ww-kpi{min-height:88px;text-align:left;color:#172442}#view-resumen button.ww-kpi{cursor:pointer}#view-resumen button.ww-kpi:hover{outline:2px solid var(--accent)}#view-resumen .ww-kpi strong{font-size:30px}#view-resumen .ww-hero{padding-right:170px}#view-resumen .ww-add{margin-top:12px}#view-resumen .ww-filters{display:grid;grid-template-columns:2fr 1fr;gap:12px}#view-resumen .ww-filters .field{margin:0;width:100%}#view-resumen .ww-table{border-collapse:collapse;width:100%;font-size:14px;text-align:left}#view-resumen .ww-table th{background:#f0f4fa;padding:12px;white-space:nowrap}#view-resumen .ww-table td{padding:12px;border-bottom:1px solid #e4eaf2}#view-resumen .ww-table tr:hover{background:#faf7ff}#view-resumen .ww-status{display:inline-block;border-radius:18px;padding:5px 10px;font-size:12px;font-weight:700;background:#eef1f6;color:#47546c}#view-resumen .ww-status.hired,#view-resumen .ww-status.viable{background:#def5e7;color:#14663c}#view-resumen .ww-status.possible,#view-resumen .ww-status.appointment{background:#fff0ce;color:#8a5a00}#view-resumen .ww-status.notviable,#view-resumen .ww-status.departure{background:#fde7eb;color:#a52944}#view-resumen .ww-editor:not(:empty){position:fixed;right:0;top:0;bottom:0;width:min(560px,100vw);z-index:1000;box-sizing:border-box;overflow:auto;box-shadow:-12px 0 50px #17244240;padding:24px;grid-template-columns:1fr 1fr;align-content:start}#view-resumen .ww-editor h3{font-size:23px;margin:0 0 10px}#view-resumen .ww-editor label{font-size:13px;font-weight:600}#view-resumen .ww-editor label:has(textarea){grid-column:1/-1}#view-resumen .ww-editor .ww-person{grid-column:1/-1}#view-resumen .ww-editor .ww-avatar{width:62px;height:62px}#view-resumen .ww-actiongrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px}#view-resumen .ww-actiongrid button{background:#f5f0ff;border:1px solid #ded1fa;border-radius:12px;padding:18px;text-align:left;color:#50328b;cursor:pointer}#view-resumen .ww-actiongrid strong{display:block;font-size:27px}#view-resumen [hidden]{display:none!important}@media(max-width:1200px){#view-resumen .ww-kpis{grid-template-columns:repeat(3,minmax(0,1fr))}}@media(max-width:1000px){#view-resumen .ww-hero{padding-right:22px}}@media(max-width:650px){#view-resumen .ww-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}#view-resumen .ww-filters{grid-template-columns:1fr}#view-resumen .ww-tabs button{padding:10px}#view-resumen .ww-editor:not(:empty){grid-template-columns:1fr}}";
 style.textContent+="#view-resumen .ww-weeknav{display:grid;grid-template-columns:40px minmax(0,1fr) 40px;gap:5px;align-items:center}#view-resumen .ww-weeknav button{height:42px;border:1px solid #d5dfef;background:#fff;border-radius:9px;color:#6436b6;font-size:24px;cursor:pointer}#view-resumen .ww-weeknav input{min-width:0}#view-resumen .ww-toolbar .settings-actions>button{flex:1 1 0;min-height:44px;min-width:0;height:auto;padding:10px}#view-resumen .ww-period{margin:5px 0;font-size:19px}#view-resumen .ww-chart summary{font-weight:700;cursor:pointer;min-height:26px;list-style-position:inside}#view-resumen details.ww-chart[open] summary{margin-bottom:10px}#view-resumen .ww-chart summary span{font-size:12px;font-weight:400;color:#66778f}#view-resumen .ww-feature{order:-1}#view-resumen .ww-table td[data-label]{overflow-wrap:anywhere}@media(max-width:650px){#view-resumen .ww-shell{gap:10px}#view-resumen .ww-hero{padding:14px}#view-resumen .ww-hero h2{font-size:20px;padding-right:55px;line-height:1.25}#view-resumen .ww-hero>p{margin:4px 0 12px}#view-resumen .ww-toolbar{gap:8px}#view-resumen .ww-toolbar .settings-actions{flex-direction:row;gap:8px}#view-resumen .ww-toolbar .settings-actions>button{flex:1 1 0!important;height:44px!important;min-height:44px;white-space:normal;font-size:12px}#view-resumen .ww-add{width:100%;min-height:44px;margin-top:8px}#view-resumen .ww-tabs{position:sticky;top:0;z-index:12;background:#eaf0f6;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:3px;padding:5px 0}#view-resumen .ww-tabs button{font-size:11px;padding:10px 2px;min-height:44px;white-space:normal}#view-resumen .ww-output{gap:10px}#view-resumen .ww-kpis{grid-template-columns:repeat(3,minmax(0,1fr));gap:7px}#view-resumen .ww-kpi{display:flex;flex-direction:column;align-items:flex-start;justify-content:flex-start;gap:4px;min-height:88px;padding:8px;border-width:1px;border-radius:10px;min-width:0}#view-resumen .ww-kpi strong{font-size:24px;line-height:1.1;color:var(--accent)}#view-resumen .ww-kpi span{font-size:11px;line-height:1.25;overflow-wrap:anywhere}#view-resumen .ww-note{font-size:11px;padding:8px}#view-resumen .ww-period{font-size:17px}#view-resumen .ww-charts{gap:9px}#view-resumen .ww-chart{padding:12px}#view-resumen .ww-chart h3{font-size:15px;margin-bottom:9px}#view-resumen .ww-bar{margin:7px 0;grid-template-columns:minmax(85px,1fr) minmax(30px,1fr) auto}#view-resumen .ww-table,#view-resumen .ww-table tbody{display:block}#view-resumen .ww-table thead{position:absolute;width:1px;height:1px;clip-path:inset(50%);overflow:hidden}#view-resumen .ww-table tr{display:grid;grid-template-columns:1fr 1fr;gap:6px;border:1px solid #dce4ef;border-radius:12px;padding:12px;margin:10px 0;background:#fff}#view-resumen .ww-table td{padding:3px;border:0;min-width:0;font-size:12px}#view-resumen .ww-table td:first-child,#view-resumen .ww-table td[data-label=\"Observaciones\"],#view-resumen .ww-table td:last-child{grid-column:1/-1}#view-resumen .ww-table td:not(:first-child):not(:last-child)::before{content:attr(data-label);display:block;font-size:11px;color:#66778f}#view-resumen .ww-table td:last-child button{width:100%;min-height:44px}#view-resumen .ww-editor:not(:empty){width:100%;max-width:none;padding:16px 16px calc(20px + env(safe-area-inset-bottom,0px));border-radius:0;grid-template-columns:1fr;overscroll-behavior:contain}#view-resumen .ww-editor button{min-height:44px}#view-resumen .ww-editor input,#view-resumen .ww-editor select,#view-resumen .ww-editor textarea{font-size:16px;min-height:44px} .andy-private-launch#andy-private-launch{width:56px;height:56px;min-height:56px;padding:5px!important;font-size:0!important;gap:0;right:12px;bottom:calc(82px + env(safe-area-inset-bottom,0px));justify-content:center;overflow:visible} .andy-private-launch#andy-private-launch::before{width:44px;height:44px} .andy-private-launch#andy-private-launch[data-count]:not([data-count=\"0\"])::after{content:attr(data-count);position:absolute;right:-3px;top:-3px;background:#b72d38;color:white;font-size:11px;font-weight:700;border:2px solid white;min-width:19px;height:19px;border-radius:20px;display:grid;place-items:center;box-sizing:border-box}}@media(max-width:340px){#view-resumen .ww-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}}";
 const label=el("label","Semana de trabajo · lunes a sábado");const date=el("input",undefined,"field");date.type="date";date.value=pilot?.initialRecord?.week_start||appointmentRequestedDay(pilot?.initialDay)||andyGoalWeek().start;const weeknav=el("div",undefined,"ww-weeknav"),prev=el("button","‹"),next=el("button","›");prev.type=next.type="button";prev.setAttribute("aria-label","Semana anterior");next.setAttribute("aria-label","Semana siguiente");date.setAttribute("aria-label","Fecha de la semana");weeknav.append(prev,date,next);label.append(weeknav);toolbar.append(label);
 const source=el("select",undefined,"field");source.setAttribute("aria-label","Origen de resultados");
 // Explicit roster for the existing two-person pilot; the database RLS remains authoritative.
 const astridTeam=actor==="757925c7-5dc1-4a29-bdd8-f96e5d2dda0e";const teamRoster=["757925c7-5dc1-4a29-bdd8-f96e5d2dda0e","3d7a13a4-bc60-44dc-9927-9d8957ef88c4"];const teamScope=()=>!personal&&(!!pilot||source.value==="team");
 for(const [v,t] of (pilot?[["historical",personal?"Registros asignados a mi cuenta":"Registros compartidos del equipo"]]:[["crm","Registros del CRM"],["historical","Registros históricos de Astrid"],...(astridTeam?[["team","Equipo de Astrid · registros compartidos"]]:[])])){const o=el("option",t);o.value=v;source.append(o);}source.value="historical";const sourceField=el("label","Origen de los datos");sourceField.append(source);toolbar.append(sourceField);
 const controls=el("div",undefined,"settings-actions"),refresh=el("button","Consultar semana","btn yellow"),print=el("button","Exportar PDF","btn ghost"),excel=el("button","Descargar Excel","btn ghost");refresh.type=print.type=excel.type="button";print.disabled=excel.disabled=true;excel.dataset.weeklyExcel="true";controls.append(refresh,print,excel);toolbar.append(controls);
 const addRecord=el("button","＋ Nuevo registro diario","btn yellow ww-add");addRecord.type="button";addRecord.disabled=true;mast.append(addRecord);
 const reportMode=Boolean(pilot?.reportTabsHost),tabs=el("div",undefined,reportMode?"pilot-report-tabs":"ww-tabs");
 tabs.setAttribute("role","tablist");tabs.setAttribute("aria-label",reportMode?"Pestañas de Reportes":"Vista de trabajo semanal");
 if(reportMode)pilot.reportTabsHost.replaceChildren(tabs);else card.append(tabs);
 let currentTab=pilot?.initialRecord?"people":["agenda","performance","people","summary"].includes(pilot?.initialTab)?pilot.initialTab:new URLSearchParams(location.search).get("tab")==="agenda"?"agenda":"summary",filterJump=null,calendarView=window.matchMedia("(max-width: 700px)").matches?"day":"week",calendarDay=appointmentRequestedDay(pilot?.initialDay)||appointmentRequestedDay(new URLSearchParams(location.search).get("day"))||appointmentLocalDay(new Date());
 const tabButtons={};
 const switchTab=(name)=>{
  currentTab=name;hero.hidden=name==="agenda";
  for(const [key,btn] of Object.entries(tabButtons)){
   btn.setAttribute("aria-selected",String(key===name));
   if(reportMode){btn.hidden=key==="people"&&name!=="people";btn.tabIndex=key===name?0:-1;}
  }
  for(const node of output.querySelectorAll("[data-ww-tab]"))node.hidden=node.dataset.wwTab!==name;
  if(reportMode)output.setAttribute("aria-labelledby",tabButtons[name]?.id||tabButtons.summary.id);
  pilot?.onReportTab?.(name);
 };
 const tabEntries=reportMode?[["performance","Rendimiento"],["summary","Trabajo semanal"],["people","Registros de la semana"]]:[["summary","▥ Resumen"],["people","♙ Candidatos"],["agenda","◷ Agenda"],["performance","▥ Rendimiento"],["andy","✦ Andy"]];
 for(const [key,label] of tabEntries){
  const btn=el("button",label);btn.type="button";btn.setAttribute("role","tab");btn.onclick=()=>switchTab(key);
  if(reportMode){btn.id="pilot-report-tab-"+key;btn.setAttribute("aria-controls","pilot-report-content");}
  tabButtons[key]=btn;tabs.append(btn);
 }
 if(reportMode)tabs.addEventListener("keydown",e=>{
  const keys=["ArrowLeft","ArrowRight","Home","End"];if(!keys.includes(e.key))return;
  const shown=Object.values(tabButtons).filter(btn=>!btn.hidden);const i=shown.indexOf(document.activeElement);if(i<0)return;
  e.preventDefault();const j=e.key==="Home"?0:e.key==="End"?shown.length-1:(i+(e.key==="ArrowLeft"?-1:1)+shown.length)%shown.length;
  shown[j].click();shown[j].focus();
 });
 const output=el("div",undefined,"ww-output");output.setAttribute("role","status");card.append(output);
 if(reportMode){output.id="pilot-report-content";output.setAttribute("role","tabpanel");output.tabIndex=0;}
 switchTab(currentTab);
 let saved=null,request=0,openNew=pilot?.initialNew===true&&personal,openResult=pilot?.initialResult||null;
 const editor=el("section",undefined,"ww-editor");card.insertBefore(editor,output);
 let deletingRecord=false;
 const weeklyDeleteButton=(week,record,isCurrent=valid)=>{
  const button=el("button","Eliminar registro","btn ghost");button.type="button";button.style.color="#a52944";
  button.onclick=async()=>{
   if(deletingRecord||!valid()||!isCurrent()||!button.isConnected)return;
   if(!confirm("¿Eliminar el registro de "+(record.full_name||"Sin nombre")+" · "+(record.phone||"Sin teléfono")+"? Se quitará esta ficha y su cita de la agenda y los reportes. Los demás registros se conservarán. Quedará una copia privada para recuperación administrativa."))return;
   deletingRecord=true;const group=button.parentElement;const buttons=Array.from(group?.querySelectorAll("button")||[]);for(const b of buttons)b.disabled=true;
   try{await deleteWeeklyRecord(db,WS,week,record);}catch{if(valid()){alert("No se pudo eliminar. Verifica tus permisos o actualiza los datos si el registro cambió.");for(const b of buttons)b.disabled=false;}deletingRecord=false;return;}
   deletingRecord=false;if(!valid())return;void pilot?.onChange?.();await query();if(valid())alert("Registro eliminado. Los demás contactos se conservaron.");
  };return button;
 };
 const show=(p,rows,note,sections=[],weekly=null)=>{
  saved={p,rows,note,sections,weekly};output.replaceChildren();
  const overview=el("section",undefined,"ww-output ww-overview");overview.dataset.wwTab="summary";output.append(overview);
  const fmtDate=d=>new Date(d+"T12:00:00Z").toLocaleDateString("es-MX",{day:"numeric",month:"short",year:"numeric",timeZone:"America/Mexico_City"});
  const reportEnd=weekly?appointmentShiftDay(p.start,6):p.end;const range=p.start.slice(0,7)===reportEnd.slice(0,7)?Number(p.start.slice(8))+" – "+fmtDate(reportEnd):fmtDate(p.start)+" – "+fmtDate(reportEnd);
  const period=el("header",undefined,"ww-periodhead");period.append(el("span",weekly?"RESULTADOS SEMANALES · LUNES A DOMINGO":"SEMANA DE REGISTRO · LUNES A SÁBADO","ww-kicker"),el("h2",range,"ww-period"));overview.append(period);
  const grid=el("div",undefined,"ww-kpis ww-kpis-primary");
  const attendanceSlot=el("div",undefined,"ww-attendance-slot");
  const insights=el("details",undefined,"ww-report-detail");insights.append(el("summary","Detalle de los registros"));
  const secondary=el("div",undefined,"ww-kpis ww-kpis-secondary");
  const charts=el("div",undefined,"ww-charts");
  const inCohort=source.value!=="crm",lookup=new Map(rows);
  const primary=inCohort?["Contrataciones por fecha efectiva","Registros","Teléfonos únicos","Citas registradas en la semana","Asistieron","No asistieron","Citas canceladas","Citas pendientes"]:rows.map(([k])=>k);
  const filters={"Registros":"all","Viables (valoración humana)":"viable","No viables":"notviable","Sin valoración":"unknown","Bajas marcadas":"departure","Citas con fecha registrada":"appointment"};
  const labels={"Teléfonos únicos":"Candidatos únicos por teléfono","Registros":"Registros de la semana","Viables (valoración humana)":"Viables","Contrataciones por fecha efectiva":"Contrataciones efectivas","Posibles citas por confirmar":"Registros con cita inferida","Citas con fecha registrada":"Registros con fecha de cita"};
  const notes={"Teléfonos únicos":"No se fusionan expedientes","Citas registradas en la semana":"Incluye canceladas y citas de registros previos","Registros":"Filas, no personas únicas","Viables (valoración humana)":"Valoración humana","Sin valoración":"Sin dictamen registrado","Contrataciones por fecha efectiva":"Fecha efectiva · lunes a domingo"};
  const makeKpi=(name,n)=>{
   const filterKey=inCohort?filters[name]:null,hires=name==="Contrataciones por fecha efectiva";
   const c=el(filterKey||hires?"button":"div",undefined,"ww-kpi");
   if(filterKey||hires){c.type="button";c.onclick=()=>{if(filterKey){filterJump?.(filterKey);return;}const target=overview.querySelector("[data-weekly-hires-list]");if(target){target.querySelector("h3")?.focus();target.scrollIntoView({block:"start"});}};}
   if(name==="Sin valoración"&&n>0)c.dataset.tone="attention";else if(hires)c.dataset.tone="positive";
   const body=el("div");body.append(el("span",labels[name]||name,"ww-kpi-label"),el("strong",n===null?"—":String(n)));
   if(notes[name])body.append(el("small",notes[name]));
   c.append(body);if(filterKey||hires){const arrow=el("span","›","ww-kpi-arrow");arrow.setAttribute("aria-hidden","true");c.append(arrow);}return c;
  };
  for(const name of primary)if(lookup.has(name))grid.append(makeKpi(name,lookup.get(name)));
  for(const [name,n] of rows)if(!primary.includes(name))secondary.append(makeKpi(name,n));
  overview.append(grid);
  if((reportMode&&personal&&weekly&&source.value==="historical")||(!pilot&&canLoad&&String(user?.email||"").toLowerCase()==="astrid@conexionlaboral360.app")){
   const scopeRun=request;
   const contactPanel=el("section",undefined,"ww-chart");
   const heading=el("h3","Contacto de postulaciones · Mi cartera");
   const cards=el("div",undefined,"ww-kpis");
   const status=el("p","Consultando postulaciones del CRM…","small");
   contactPanel.append(heading,cards,status);overview.append(contactPanel);
   void (async()=>{
    try{
     const from=p.start+"T00:00:00-06:00",until=appointmentShiftDay(p.start,7)+"T00:00:00-06:00";
     const count=async kind=>{
      let q=db.from("cl360_candidates").select("id",{count:"exact",head:true}).eq("workspace_id",WS).eq("assigned_user_id",actor).gte("created_at",from).lt("created_at",until);
      if(kind==="contact")q=q.gte("last_contact_at",from).lte("last_contact_at",new Date().toISOString());
      if(kind==="thay")q=q.eq("screening_data->>first_intake_agent","thay");
      const r=await q;if(r.error||!Number.isInteger(r.count))throw Error("contact_metrics");
      return r.count;
     };
     const [total,contacted,thay]=await Promise.all([count("all"),count("contact"),count("thay")]);
     if(!valid()||scopeRun!==request||!contactPanel.isConnected)return;
     if(contacted>total||thay>total)throw Error("contact_metrics_race");
     const rate=total>0?Math.round(100*contacted/total)+"%":"Sin postulaciones";
     cards.append(makeKpi("Recibidas por mí",total),makeKpi("Entregadas por THAY",thay),makeKpi("Con contacto humano registrado",contacted),makeKpi("% con contacto humano",rate));
     status.textContent="Cada ficha nueva entregada por THAY también cuenta en tu cartera. El porcentaje mide cuántas de las postulaciones de esa semana tienen contacto registrado hasta hoy. Crear una ficha no cuenta como contacto humano.";
    }catch{if(valid()&&scopeRun===request&&contactPanel.isConnected)status.textContent="No pudimos verificar el porcentaje de contacto. Usa Consultar semana para reintentar.";}
   })();
  }
 if(weekly){
  const hiresPanel=el("section",undefined,"ww-chart");hiresPanel.dataset.weeklyHiresList="true";
  const title=el("h3","Contrataciones confirmadas ("+weekly.hires.length+")");title.tabIndex=-1;hiresPanel.append(title,el("p","Por fecha efectiva registrada, incluso si el expediente se creó una semana anterior.","small"));
  if(weekly.hires.length){
   const wrap=el("div");wrap.style.overflowX="auto";const table=el("table",undefined,"ww-table"),head=el("thead"),hr=el("tr");
   for(const label of ["Candidato","Fecha de contratación","Teléfono","Zona","Semana de origen"]){const th=el("th",label);th.scope="col";hr.append(th);}head.append(hr);table.append(head);const body=el("tbody");
   for(const row of weekly.hires){const tr=el("tr");for(const [label,value] of [["Candidato",row.full_name],["Fecha de contratación",fmtDate(row.hired_on)],["Teléfono",row.phone],["Zona",row.zone],["Semana de origen",fmtDate(row.week_start)]]){const cell=el("td",value||"Sin dato");cell.dataset.label=label;tr.append(cell);}body.append(tr);}
   table.append(body);wrap.append(table);hiresPanel.append(wrap);
  }else hiresPanel.append(el("p","No hay contrataciones con fecha efectiva en esta semana.","small"));
  const duplicates=weekly.records-weekly.uniquePhones-weekly.missingPhones;
  if(duplicates||weekly.missingPhones)hiresPanel.append(el("p",(duplicates?duplicates+" registro(s) adicional(es) con teléfono repetido. ":"")+(weekly.missingPhones?weekly.missingPhones+" registro(s) sin teléfono; no se incluyen en el conteo de teléfonos únicos.":""),"ww-note"));
  overview.append(hiresPanel);
 }
 overview.append(attendanceSlot);
  if(inCohort){
   insights.append(el("p","Estos indicadores describen los registros de la semana. Las entrevistas se agrupan aparte por fecha de cita.","small"),secondary,charts);
   overview.append(insights);
  }
  for(const [heading,items] of sections){
   const part=el("details",undefined,"ww-chart");part.append(el("summary",heading));
   if(heading==="Contrataciones por día (fecha efectiva)")part.dataset.weeklyHires="true";
   const bars=el("div");let expanded=false;const allRows=heading.startsWith("Registro diario")||heading.startsWith("Contrataciones por día"),max=Math.max(1,...items.map(x=>x[1]));
   const drawBars=()=>{
    bars.replaceChildren();
    if(!items.length)bars.append(el("p","Sin datos registrados.","small"));
    for(const [name,n] of expanded||allRows?items:items.slice(0,5)){
     const line=el("div",undefined,"ww-bar"),track=el("div",undefined,"ww-track"),fill=el("i");
     track.setAttribute("aria-hidden","true");fill.style.width=100*n/max+"%";track.append(fill);line.append(el("span",name),track,el("b",String(n)));bars.append(line);
    }
   };
   drawBars();part.append(bars);
   if(items.length>5&&!allRows){const more=el("button","Ver todo ("+items.length+")","ww-more");more.type="button";more.setAttribute("aria-expanded","false");more.onclick=()=>{expanded=!expanded;drawBars();more.setAttribute("aria-expanded",String(expanded));more.textContent=expanded?"Ver menos":"Ver todo ("+items.length+")";};part.append(more);}
   charts.append(part);
  }
  const methodology=el("details",undefined,"ww-method");methodology.append(el("summary","Cómo se cuentan los resultados"),el("p",note+(inCohort?" Las contrataciones se agrupan por su fecha efectiva y pueden venir de registros de otras semanas; no forman una tasa de conversión.":""),"ww-note"));overview.append(methodology);
  print.disabled=false;
 };

 const openEditor=(p,record=null,appointmentDay=null,workDay=p.start)=>{const openedWeek=date.value;const original=record||{};editor.replaceChildren(el("h3",record?"Editar expediente":"Nuevo registro diario"));if(record){const person=el("div",undefined,"ww-person");person.append(weeklyAvatar(record),el("strong",record.full_name||"Sin nombre"));editor.append(person);editor.append(el("p",(teamScope()?"Reclutador: "+(record.recruiter||"Sin dato")+" · ":"")+"Origen: "+record.source_sheet+" · "+record.source_row,"small"));}const fields={};const field=(key,label,type="text",choices=null)=>{const l=el("label",label),n=el(choices?"select":type==="textarea"?"textarea":"input",undefined,"field");if(choices){for(const [val,title] of choices){const o=el("option",title);o.value=val;n.append(o);}}else if(type!=="textarea")n.type=type;n.value=original[key]??"";if(choices&&original[key]&&n.value===""){const normalized=String(original[key]).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase();if(choices.some(([v])=>v===normalized))n.value=normalized;else{const opt=el("option",String(original[key]));opt.value=String(original[key]);n.append(opt);n.value=opt.value;}}if(key==="appointment_at"&&original[key])n.value=new Date(new Date(original[key]).getTime()-6*3600000).toISOString().slice(0,16);l.append(n);editor.append(l);fields[key]=n;};const yn=[["","Sin dato"],["SI","Sí"],["NO","No"]];field("full_name","Nombre");field("phone","Teléfono");field("zone","Zona");field("age","Edad (descriptiva)","number");field("experience","Experiencia","text",yn);field("information","Observaciones","textarea");field("viable","Viabilidad indicada por reclutadora","text",yn);field("hired","Contratado","text",yn);field("departure","Baja","text",yn);field("work_date","Fecha de trabajo","date");field("appointment_at","Cita (hora de Ciudad de México)","datetime-local");field("hired_on","Fecha de contratación","date");if(!record)fields.work_date.value=workDay>=p.start&&workDay<=p.end?workDay:"";if(appointmentDay&&!original.appointment_at)fields.appointment_at.value=appointmentDay+"T09:00";const save=el("button","Guardar registro","btn yellow"),cancel=el("button","Cancelar","btn ghost"),msg=el("p",undefined,"small");save.type=cancel.type="button";editor.append(save,cancel,msg);cancel.onclick=()=>{void query();};save.onclick=async()=>{if(!valid()||date.value!==openedWeek)return;const data=Object.fromEntries(Object.entries(fields).map(([k,n])=>[k,n.value.trim()||null]));if(!data.full_name&&!data.phone){msg.textContent="Indica nombre o teléfono.";return;}if(data.phone){data.phone=data.phone.replace(/\D/g,"");if(data.phone.length!==10){msg.textContent="Teléfono: 10 dígitos.";return;}}if(data.age!==null){data.age=Number(data.age);if(!Number.isInteger(data.age)||data.age<0||data.age>120){msg.textContent="Edad inválida.";return;}}if((!record&&!data.work_date)||(data.work_date&&(data.work_date<p.start||data.work_date>p.end))){msg.textContent="La fecha debe estar entre lunes y sábado de la semana seleccionada.";return;}if(data.appointment_at)data.appointment_at+=":00-06:00";if(data.hired_on&&data.hired!=="SI"){msg.textContent="Confirma contratación antes de indicar su fecha.";return;}if(!record&&data.phone&&saved?.records?.some(r=>weeklyPhoneKey(r.phone)===weeklyPhoneKey(data.phone))){if(!confirm("Este teléfono ya aparece en la semana. Revisa el expediente existente para evitar duplicados. ¿Crear de todos modos otro registro?"))return;}if(!confirm("¿Guardar los datos y estados indicados?"))return;save.disabled=true;try{let q=db.from("cl360_weekly_work_records");if(record)q=q.update(data).eq("workspace_id",WS).eq("week_start",p.start).eq("source_sheet",record.source_sheet).eq("source_row",record.source_row).eq("updated_at",record.updated_at);else q=q.insert({...data,workspace_id:WS,week_start:p.start,recruiter:pilot?.actorName||"Astrid Araiza",source_sheet:"manual:"+crypto.randomUUID(),source_row:2});const res=await q.select("source_row").single();if(!valid())return;if(res.error||!res.data)throw Error("save");editor.replaceChildren();void pilot?.onChange?.();await query();}catch{msg.textContent="No se guardó. Verifica permisos o vuelve a consultar si otro usuario modificó el registro.";save.disabled=false;}};};
 const query=async()=>{editor.replaceChildren();addRecord.disabled=true;filterJump=null;tabs.hidden=!reportMode;const run=++request;saved=null;print.disabled=excel.disabled=true;output.replaceChildren(el("p","Consultando resultados…"));const p=weeklyWorkPeriod(date.value);if(!p){output.textContent="Selecciona una fecha válida.";return;}date.value=p.start;
 if(source.value!=="crm"){
 try{
 const weeklyScope=q=>personal?personalFilter(q):!pilot?(astridTeam&&source.value==="team"?q.in("recruiter_user_id",teamRoster):q.or("recruiter.eq.Astrid Araiza,recruiter_user_id.in.("+teamRoster.join(",")+")")):q;
 const records=[];for(let offset=0;;offset+=200){let q=db.from("cl360_weekly_work_records").select("source_sheet,source_row,recruiter,recruiter_user_id,full_name,phone,zone,age,experience,information,viable,hired,departure,work_date,appointment_at,appointment_status,hired_on,updated_at").eq("workspace_id",WS).eq("week_start",p.start);q=weeklyScope(q);const result=await q.order("source_sheet").order("source_row").range(offset,offset+199);if(!valid()||run!==request)return;if(!readableRows(result))throw Error("read");records.push(...result.data);if(result.data.length<200)break;if(offset>=9800)throw Error("limit");}
 const hireEnd=new Date(p.start+"T00:00:00Z");hireEnd.setUTCDate(hireEnd.getUTCDate()+7);const hireUntil=hireEnd.toISOString().slice(0,10),weeklyHires=[];
 for(let offset=0;;offset+=200){let q=db.from("cl360_weekly_work_records").select("week_start,source_sheet,source_row,recruiter,recruiter_user_id,full_name,phone,zone,hired,hired_on").eq("workspace_id",WS).gte("hired_on",p.start).lt("hired_on",hireUntil);q=weeklyScope(q);const result=await q.order("week_start").order("source_sheet").order("source_row").range(offset,offset+199);if(!valid()||run!==request)return;if(!readableRows(result))throw Error("read");weeklyHires.push(...result.data.filter(r=>String(r.hired??"").trim().normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase()==="SI"));if(result.data.length<200)break;if(offset>=9800)throw Error("limit");}
 const weeklyAppointments=[];
 for(let offset=0;;offset+=200){let q=db.from("cl360_weekly_work_records").select("week_start,source_sheet,source_row,recruiter_user_id,full_name,phone,zone,appointment_at,appointment_status").eq("workspace_id",WS).gte("appointment_at",p.start+"T00:00:00-06:00").lt("appointment_at",hireUntil+"T00:00:00-06:00");q=weeklyScope(q);const result=await q.order("week_start").order("source_sheet").order("source_row").range(offset,offset+199);if(!valid()||run!==request)return;if(!readableRows(result))throw Error("read");weeklyAppointments.push(...result.data);if(result.data.length<200)break;if(offset>=9800)throw Error("limit");}
 const weekly=weeklyReportMetrics(records,weeklyAppointments,weeklyHires);
 addRecord.disabled=false;addRecord.onclick=()=>openEditor(p);tabs.hidden=false;
 const summary=weeklyHistoricalSummary(records);summary.rows=summary.rows.map(([name,n])=>name==="Contratados marcados"?["Contrataciones por fecha efectiva",weeklyHires.length]:[name,n]);summary.sections.push(["Contrataciones por día (fecha efectiva)",Array.from({length:7},(_,i)=>{const day=appointmentShiftDay(p.start,i);return [day,weeklyHires.filter(r=>r.hired_on===day).length];})]);summary.rows=summary.rows.map(([name,n])=>name==="Teléfonos únicos"?[name,weekly.uniquePhones]:[name,n]);summary.rows.push(["Citas registradas en la semana",weekly.appointments],["Asistieron",weekly.attended],["No asistieron",weekly.noShow],["Citas canceladas",weekly.cancelled],["Citas pendientes",weekly.pending],["Citas con fecha registrada",records.filter(r=>r.appointment_at).length]);summary.sections.push(["Registro diario (fecha declarada)",Array.from({length:6},(_,i)=>{const d=new Date(p.start+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+i);const k=d.toISOString().slice(0,10);return [k,records.filter(r=>r.work_date===k).length];}).concat([["Sin fecha individual",records.filter(r=>!r.work_date).length]])]);
 show(p,summary.rows,(personal?"Fuente: registros asignados a tu cuenta. ":teamScope()?"Fuente: registros compartidos del equipo en Supabase. ":"Fuente: registros históricos de Astrid en Supabase. ")+"Conteos de filas, no personas únicas. Las celdas vacías no equivalen a NO. Las fechas históricas vacías se conservan; las citas nuevas requieren fecha registrada. Edad solo descriptiva.",summary.sections,weekly);
 saved.records=records.map(r=>({...r}));saved.appointments=weeklyAppointments.map(r=>({...r}));saved.team=teamScope();saved.source=source.value;excel.disabled=false;
 const detail=el("section",undefined,"panel");detail.dataset.wwTab="people";detail.append(el("h3","Registros individuales"),el("p","Solo consulta interna. El PDF detallado opcional incluye nombres y datos de trabajo, sin teléfonos. Los teléfonos repetidos requieren revisión y no se fusionan.","small"));
 const search=el("input",undefined,"field");search.type="search";search.placeholder="Buscar nombre, teléfono, zona u observación";search.setAttribute("aria-label","Buscar registros históricos");
 const filter=el("select",undefined,"field");filter.setAttribute("aria-label","Filtrar registros históricos");
 for(const [v,label] of [["all","Todos"],["hired","Contratados"],["viable","Viables"],["notviable","No viables"],["unknown","Sin valoración"],["possible","Posible cita sin fecha"],["appointment","Cita con fecha"],["incomplete","Información incompleta"],["duplicate","Teléfono repetido"],["unnamed","Sin nombre"],["departure","Bajas"]]){const o=el("option",label);o.value=v;filter.append(o);}
 const tally=el("p",undefined,"small"),wrap=el("div");wrap.style.overflowX="auto";const filters=el("div",undefined,"ww-filters");filters.append(search,filter);detail.append(filters,tally,wrap);output.append(detail);const feature=el("details",undefined,"ww-chart ww-feature");feature.append(el("summary","Expedientes destacados"),el("p","Hasta cinco expedientes de la semana con contratación o indicio de cita.","small"));for(const r of records.filter(r=>summary.state(r.hired)==="Sí"||r.appointment_at||summary.possible(r)).slice(0,5)){const btn=el("button"),person=el("div");person.append(el("b",r.full_name||"Sin nombre"),el("small",summary.state(r.hired)==="Sí"?"Contratado":r.appointment_at?"Cita registrada":"Cita por confirmar"));btn.append(person);btn.type="button";btn.onclick=()=>{openEditor(p,r);editor.scrollIntoView({block:"start"});};feature.append(btn);}output.querySelector(".ww-charts")?.append(feature);const andy=el("section",undefined,"panel");andy.dataset.wwTab="andy";andy.append(el("h3","Andy · Apoyo de trabajo"),el("p","Revisión de datos, sin decisiones automáticas de contratación.","small"),el("p",records.filter(r=>!r.full_name||!r.phone||!r.zone).length+" registros con nombre, teléfono o zona pendientes; "+records.filter(r=>summary.possible(r)&&!r.appointment_at).length+" posibles citas sin fecha confirmada. Revisa los duplicados antes de contactar."));output.append(andy);const agenda=el("section",undefined,"panel ww-appointment-calendar");agenda.dataset.wwTab="agenda";
 const acButton=(label,action,cls="btn ghost")=>{const b=el("button",label,cls);b.type="button";b.onclick=action;return b;};
 const calToolbar=el("header",undefined,"ac-toolbar"),periodTitle=el("h3"),pager=el("div",undefined,"ac-controls");
 const prior=acButton("‹",()=>moveRange(-1)),later=acButton("›",()=>moveRange(1));
 prior.setAttribute("aria-label","Periodo anterior");later.setAttribute("aria-label","Periodo siguiente");
 const datePick=el("input",undefined,"field");datePick.type="date";datePick.setAttribute("aria-label","Fecha de la agenda");datePick.onchange=()=>{const day=appointmentRequestedDay(datePick.value);if(day)goDay(day);};
 const today=acButton("Hoy",()=>goDay(appointmentLocalDay(new Date()))),add=acButton("＋ Agendar entrevista",null,"btn yellow");
 const views=el("div",undefined,"ac-controls ac-views"),viewButtons={};views.setAttribute("role","group");views.setAttribute("aria-label","Vista de agenda");
 for(const [mode,label] of [["day","Día"],["week","Semana"],["month","Mes"]]){
  const b=acButton(label,()=>{if(calendarView!==mode){calendarView=mode;void loadCalendar();}});viewButtons[mode]=b;views.append(b);
 }
 const notices=el("details",undefined,"ac-notices"),noticeTitle=el("summary","Avisos de Andy");notices.append(noticeTitle);
 const heading=el("div",undefined,"ac-heading");heading.append(el("p",personal?"MIS CITAS · HORA CDMX":"AGENDA AUTORIZADA · HORA CDMX","small"),periodTitle);
 pager.append(prior,datePick,later,today);calToolbar.append(heading,views,pager,add,notices);
 const addPanel=el("section",undefined,"ac-row");addPanel.hidden=true;
 const priorities=el("div",undefined,"ac-priorities"),focusPanel=el("section",undefined,"ac-focus-panel"),focusTitle=el("h3"),focusRows=el("div",undefined,"ac-focus-rows"),focusNav=el("div",undefined,"ac-controls ac-focus-pages");
 focusPanel.id="ac-period-list";focusTitle.id="ac-period-list-title";focusTitle.tabIndex=-1;focusPanel.hidden=true;focusPanel.setAttribute("aria-labelledby",focusTitle.id);
 let focusedQueue=null,focusPage=1,jumpToRow=null;
 const closeFocus=acButton("Cerrar lista",()=>dismissFocus(true)),focusHeader=el("header",undefined,"ac-focus-header");focusHeader.append(focusTitle,closeFocus);focusPanel.append(focusHeader,focusRows,focusNav);
 focusPanel.addEventListener("keydown",e=>{if(e.key==="Escape"){e.preventDefault();dismissFocus(true);}});
 const actionQueue=el("details",undefined,"ac-triage"),actionTitle=el("summary","Posibles citas sin fecha"),actionList=el("div",undefined,"ac-controls");
 actionQueue.append(actionTitle,actionList);
 const calendarBody=el("div",undefined,"ac-body"),calGrid=el("div",undefined,"ac-grid"),dayPanel=el("section",undefined,"ac-daypanel"),dayTitle=el("h3"),counts=el("div",undefined,"ac-counts"),list=el("div",undefined,"ac-list"),calMessage=el("p",undefined,"small ac-message");
 calMessage.setAttribute("role","status");dayPanel.append(dayTitle,counts,list);calendarBody.append(calGrid,dayPanel);
 const loader=el("div",undefined,"ac-load-state"),retryCalendar=acButton("Reintentar calendario",()=>void loadCalendar());retryCalendar.hidden=true;loader.append(calMessage,retryCalendar);
 agenda.append(calToolbar,addPanel,priorities,focusPanel,loader,calendarBody,actionQueue);
 const reminderBox=el("section",undefined,"ac-row");reminderBox.append(el("h3","Recordatorios de Andy"),el("p","8:00 a. m. · Citas de hoy | 5:00 p. m. · Citas de mañana (hora de Ciudad de México). Se envían a los dispositivos autorizados, únicamente con la cantidad de citas propias y un acceso al calendario privado.","small"));
 const reminderControls=el("div",undefined,"ac-actions"),reminderStatus=el("p","Activa los avisos en este dispositivo.","small");reminderStatus.setAttribute("role","status");const calendarPush=window.CL360Push?.setup({db,url:URL,key:KEY,scope:routeBase.href,getActor:()=>valid()?actor:null,onStatus:message=>{if(valid())reminderStatus.textContent=message;}});for(const [action,label] of [["enable","Activar avisos de Andy"],["test","Enviar prueba"],["disable","Desactivar avisos"]]){const b=el("button",label,"btn ghost");b.type="button";b.disabled=!calendarPush;b.onclick=()=>calendarPush?.perform(action);reminderControls.append(b);}reminderBox.append(reminderControls,reminderStatus);notices.append(reminderBox);output.append(agenda);
 let monthRows=[],loadedRange=null,calendarRun=0,calendarBusy=false;const calendarValid=()=>valid()&&run===request&&agenda.isConnected;
 const labels={pending:"Sin resultado",attended:"Asistió",no_show:"No asistió",cancelled:"Cancelada"};
 const dateLabel=(day,options)=>new Intl.DateTimeFormat("es-MX",{...options,timeZone:"America/Mexico_City"}).format(new Date(day+"T12:00:00Z"));
 const timeLabel=value=>new Intl.DateTimeFormat("es-MX",{timeZone:"America/Mexico_City",hour:"numeric",minute:"2-digit",hour12:true}).format(new Date(value));
 const groupedDays=()=>{const map=new Map();for(const r of monthRows){const d=appointmentLocalDay(r.appointment_at);if(!map.has(d))map.set(d,[]);map.get(d).push(r);}return map;};
 const dateMove=(mode,delta)=>mode==="month"?appointmentMonth(calendarDay,delta):appointmentShiftDay(calendarDay,delta*(mode==="week"?7:1));
 const moveRange=delta=>goDay(dateMove(calendarView,delta));
 function goDay(day){
  if(!calendarValid())return;
  calendarDay=day;datePick.value=day;addPanel.hidden=true;addPanel.replaceChildren();
  if(!loadedRange||day<loadedRange.first||day>=loadedRange.end)void loadCalendar();
  else{calMessage.textContent="";drawCalendar();}
 }
 function dismissFocus(restore){
  const key=focusedQueue;focusedQueue=null;focusPage=1;focusPanel.hidden=true;focusRows.replaceChildren();focusNav.replaceChildren();
  if(key){const button=priorities.querySelector('[data-queue="'+key+'"]');button?.setAttribute("aria-expanded","false");if(restore)button?.focus();}
 }
 function drawCalendar(){
  if(!calendarValid())return;
  const {first,end}=appointmentViewRange(calendarDay,calendarView),todayKey=appointmentLocalDay(new Date());
  agenda.dataset.mode=calendarView;datePick.value=calendarDay;add.disabled=calendarBusy||!loadedRange;
  for(const [k,b] of Object.entries(viewButtons))b.setAttribute("aria-pressed",String(k===calendarView));
  periodTitle.textContent=calendarView==="month"?dateLabel(first,{month:"long",year:"numeric"}):calendarView==="week"?"Semana del "+dateLabel(first,{day:"numeric",month:"short"})+" al "+dateLabel(appointmentShiftDay(end,-1),{day:"numeric",month:"short",year:"numeric"}):"Agenda del día";
  calGrid.hidden=calendarView==="day";calGrid.replaceChildren();
  dayTitle.textContent=dateLabel(calendarDay,{weekday:"long",day:"numeric",month:"long",year:"numeric"});
  counts.replaceChildren();list.replaceChildren();priorities.replaceChildren();actionList.replaceChildren();actionQueue.hidden=calendarBusy;
  if(calendarBusy)return;
  const groups=groupedDays(),now=Date.now(),pastPending=r=>appointmentStatus(r)==="pending"&&Date.parse(r.appointment_at)<=now;
  const unscheduled=records.filter(r=>!r.appointment_at&&summary.possible(r));
  const ordered=[...monthRows].sort((a,b)=>Date.parse(a.appointment_at)-Date.parse(b.appointment_at));
  const queues={overdue:ordered.filter(pastPending),upcoming:ordered.filter(r=>appointmentStatus(r)==="pending"&&!pastPending(r))};
  const queueLabels={overdue:"Resultados pendientes",upcoming:"Próximas entrevistas"};
  const makeTile=(key,label,note,n,clicked)=>{const b=acButton("",clicked,"ac-priority");b.dataset.queue=key;b.setAttribute("aria-label",label+": "+n);b.append(el("span",label),el("strong",String(n)),el("small",note));return b;};
  const toConfirm=makeTile("unscheduled","Posibles citas sin fecha","Semana de trabajo",unscheduled.length,()=>{dismissFocus(false);actionQueue.open=true;actionTitle.focus();actionTitle.scrollIntoView({block:"nearest"});});
  for(const [key,note] of [["overdue","Citas vencidas en esta vista"],["upcoming","Citas futuras en esta vista"]]){
   const b=makeTile(key,queueLabels[key],note,queues[key].length,()=>{if(focusedQueue===key){dismissFocus(true);return;}focusedQueue=key;focusPage=1;drawFocus(true);});
   b.setAttribute("aria-controls",focusPanel.id);b.setAttribute("aria-expanded",String(focusedQueue===key));priorities.append(b);
  }
  priorities.append(toConfirm);
  function drawFocus(moveFocus=false){
   if(!focusedQueue)return;
   const entries=queues[focusedQueue],pageCount=Math.max(1,Math.ceil(entries.length/6));focusPage=Math.min(focusPage,pageCount);
   focusTitle.textContent=queueLabels[focusedQueue]+" · "+entries.length;
   focusRows.replaceChildren();focusNav.replaceChildren();
   if(!entries.length)focusRows.append(el("p","No hay citas de este tipo en el periodo visible.","small"));
   for(const r of entries.slice((focusPage-1)*6,focusPage*6)){
    const day=appointmentLocalDay(r.appointment_at),row=el("div",undefined,"ac-focus-item"),meta=el("div");
    meta.append(el("strong",r.full_name||"Sin nombre"),el("small",dateLabel(day,{weekday:"short",day:"numeric",month:"short"})+" · "+timeLabel(r.appointment_at)+" · "+(r.recruiter||"Sin responsable")));
    const go=acButton("Ir a la cita",()=>{if(!calendarValid()||!monthRows.includes(r))return;dismissFocus(false);jumpToRow=r;goDay(day);});
    go.setAttribute("aria-label","Ir a la cita de "+(r.full_name||"candidato sin nombre")+" · "+dateLabel(day,{day:"numeric",month:"short"})+" "+timeLabel(r.appointment_at));
    row.append(meta,go);focusRows.append(row);
   }
   if(pageCount>1){
    const prev=acButton("Anterior",()=>{focusPage--;drawFocus(true);}),next=acButton("Siguiente",()=>{focusPage++;drawFocus(true);});
    prev.disabled=focusPage===1;next.disabled=focusPage===pageCount;focusNav.append(prev,el("span","Página "+focusPage+" de "+pageCount,"small"),next);
   }
   focusPanel.hidden=false;
   for(const key of Object.keys(queues))priorities.querySelector('[data-queue="'+key+'"]').setAttribute("aria-expanded",String(focusedQueue===key));
   if(moveFocus)focusTitle.focus();
  }
  drawFocus();
  actionTitle.textContent="Registros para revisar y agendar · "+unscheduled.length;
  for(const r of unscheduled)actionList.append(acButton((r.full_name||"Sin nombre")+" · Agendar",()=>openEditor(p,r,calendarDay)));
  if(!unscheduled.length)actionList.append(el("p","Sin registros pendientes de agendar en la semana de trabajo.","small"));
  if(calendarView!=="day"){
   for(const name of ["Lun","Mar","Mié","Jue","Vie","Sáb","Dom"])calGrid.append(el("span",name));
   if(calendarView==="month")for(let i=0;i<(new Date(first+"T12:00:00Z").getUTCDay()+6)%7;i++)calGrid.append(el("div"));
   for(let day=first;day<end;day=appointmentShiftDay(day,1)){
    const tally=appointmentDayCounts(groups.get(day)||[]),selectedDay=day;
    const b=acButton(String(Number(day.slice(8))),()=>{goDay(selectedDay);calGrid.querySelector('[aria-pressed="true"]')?.focus();},"ac-day");
    b.dataset.today=String(day===todayKey);b.setAttribute("aria-pressed",String(day===calendarDay));
    b.setAttribute("aria-label",day+", "+tally.active+" no canceladas, "+tally.cancelled+" canceladas");
    if(tally.active)b.append(el("small",tally.active+" "+(tally.active===1?"cita":"citas")));
    if(tally.cancelled)b.append(el("small",tally.cancelled+" canc.","ac-cancelled"));
    const pending=(groups.get(day)||[]).filter(pastPending).length;if(pending){b.dataset.overdue="true";b.setAttribute("aria-description",pending+" resultados pendientes");}
    calGrid.append(b);
   }
  }
  const rows=(groups.get(calendarDay)||[]).sort((a,b)=>Date.parse(a.appointment_at)-Date.parse(b.appointment_at)),tally=appointmentDayCounts(rows);
  counts.append(el("strong",tally.active+" "+(tally.active===1?"cita no cancelada":"citas no canceladas")));
  const pendingToday=rows.filter(pastPending).length;counts.append(el("span","Agendadas: "+(tally.pending-pendingToday)),el("span","Sin resultado: "+pendingToday,"ac-pending-count"));
  for(const [key,label] of Object.entries(labels))if(key!=="pending")counts.append(el("span",label+": "+tally[key]));
  if(!rows.length){list.append(el("p","No hay citas registradas en este día.","small"));return;}
  const phonesCount=new Map();for(const r of rows){const key=weeklyPhoneKey(r.phone);if(key)phonesCount.set(key,(phonesCount.get(key)||0)+1);}
  for(const r of rows){
   const status=appointmentStatus(r),item=el("article",undefined,"ac-row"),person=el("div",undefined,"ac-person"),state=el("span",status==="pending"&&!pastPending(r)?"Agendada":labels[status],"ac-status");
   state.dataset.state=status==="pending"?(pastPending(r)?"overdue":"scheduled"):status;
   const open=()=>{if(calendarValid()){openEditor(weeklyWorkPeriod(r.week_start),r);const target=editor.querySelector("h3");target.tabIndex=-1;target.focus();}};
   const name=acButton(r.full_name||"Sin nombre",open,"ac-name");
   person.append(name,el("small",(r.recruiter||"Sin responsable")+(r.vacancy_title?" · "+r.vacancy_title:"")));
   if((phonesCount.get(weeklyPhoneKey(r.phone))||0)>1)person.append(acButton("Revisar posible duplicado",open,"ac-duplicate"));
   const when=el("time",timeLabel(r.appointment_at),"ac-time");when.dateTime=r.appointment_at;
   const controls=el("div",undefined,"ac-actions"),options=el("details",undefined,"ac-options"),detail=el("summary",pastPending(r)?"Registrar asistencia":"Acciones"),menu=el("div",undefined,"ac-menu");
   options.append(detail,menu);controls.append(options);menu.append(acButton("Ver expediente / reprogramar",open));
   const states=status==="cancelled"?["pending"]:status==="pending"&&!pastPending(r)?["cancelled"]:["attended","no_show","cancelled","pending"].filter(k=>k!==status);
   for(const k of states){
    const title=k==="pending"?(status==="cancelled"?"Reabrir cita":"Dejar sin resultado"):k==="cancelled"?"Cancelar cita":labels[k];
    const b=acButton(title,async()=>{
     if(!calendarValid()||!confirm("¿"+title+"?"))return;for(const x of menu.querySelectorAll("button"))x.disabled=true;
     try{
      const res=await db.from("cl360_weekly_work_records").update({appointment_status:k}).eq("workspace_id",WS).eq("week_start",r.week_start).eq("source_sheet",r.source_sheet).eq("source_row",r.source_row).eq("appointment_at",r.appointment_at).eq("updated_at",r.updated_at).select("source_row").single();
      if(!calendarValid())return;if(res.error||!res.data)throw Error("save");void pilot?.onChange?.();await loadCalendar();void loadPerformance();if(calendarValid()&&loadedRange){calMessage.textContent="Estado de la cita guardado.";void query();}
     }catch{if(calendarValid()){calMessage.textContent="No se guardó el estado. Verifica permisos o actualiza la agenda.";for(const x of menu.querySelectorAll("button"))x.disabled=false;}}
    });menu.append(b);
   }
   menu.append(weeklyDeleteButton(r.week_start,r,calendarValid));
   item.append(when,person,state,controls);list.append(item);
   if(jumpToRow===r){jumpToRow=null;const target=pastPending(r)&&r.recruiter_user_id===actor?detail:name;
    if(target===detail)options.open=true;target.focus({preventScroll:true});target.scrollIntoView({block:"center"});}

   if(openResult&&pastPending(r)&&r.week_start===openResult.week_start&&r.source_sheet===openResult.source_sheet&&r.source_row===openResult.source_row&&r.recruiter_user_id===openResult.recruiter_user_id&&r.appointment_at===openResult.appointment_at&&r.updated_at===openResult.updated_at){options.open=true;detail.focus();detail.scrollIntoView({block:"center"});openResult=null;}

  }
 }
 async function loadCalendar(){
  const v=++calendarRun,range=appointmentViewRange(calendarDay,calendarView);
  calendarBusy=true;loadedRange=null;monthRows=[];jumpToRow=null;dismissFocus(false);retryCalendar.hidden=true;calMessage.textContent="Consultando calendario…";drawCalendar();
  try{
   const rows=[];
   for(let offset=0;offset<10000;offset+=200){
    let q=db.from("cl360_weekly_work_records").select("week_start,source_sheet,source_row,recruiter,recruiter_user_id,full_name,phone,zone,age,experience,information,viable,hired,departure,work_date,appointment_at,hired_on,updated_at,appointment_status").eq("workspace_id",WS).gte("appointment_at",range.first+"T00:00:00-06:00").lt("appointment_at",range.end+"T00:00:00-06:00");
    if(personal)q=personalFilter(q);else if(!pilot){if(astridTeam&&source.value==="team")q=q.in("recruiter_user_id",teamRoster);else q=q.eq("recruiter","Astrid Araiza");}
    const res=await q.order("appointment_at").order("week_start").order("source_sheet").order("source_row").range(offset,offset+199);
    if(!calendarValid()||v!==calendarRun)return;
    if(!readableRows(res))throw Error("read");rows.push(...res.data);if(res.data.length<200)break;if(offset===9800)throw Error("limit");
   }
   monthRows=rows;loadedRange=range;calendarBusy=false;calMessage.textContent="";drawCalendar();if(openResult){openResult=null;calMessage.textContent="La cita cambió o ya tiene resultado. Revisa el estado actual en la agenda.";}
  }catch{if(calendarValid()&&v===calendarRun){calendarBusy=false;retryCalendar.hidden=false;calMessage.textContent="No fue posible consultar el calendario. Reintenta sin cambiar de fecha.";}}
 }
 add.onclick=()=>{
  if(!calendarValid()||!loadedRange)return;addPanel.hidden=!addPanel.hidden;addPanel.replaceChildren();
  if(addPanel.hidden)return;
  addPanel.append(el("h3","Agendar entrevista · "+calendarDay),el("p","Elige primero un expediente existente. Crea un registro solo si la persona aún no está en el directorio.","small"));
  const pick=el("select",undefined,"field");pick.setAttribute("aria-label","Candidato de la semana sin cita");const options=records.filter(r=>!r.appointment_at);const opt=el("option","Seleccionar candidato existente");opt.value="";pick.append(opt);
  options.forEach((r,i)=>{const o=el("option",(r.full_name||"Sin nombre")+(teamScope()?" · "+(r.recruiter||"Sin responsable"):""));o.value=String(i);pick.append(o);});
  const use=acButton("Agendar candidato existente",()=>{if(calendarValid()&&pick.value!==""&&options[Number(pick.value)])openEditor(p,options[Number(pick.value)],calendarDay);},"btn yellow"),create=acButton("Crear cita y nuevo registro",()=>{if(calendarValid())openEditor(p,null,calendarDay);}),cancel=acButton("Cerrar",()=>{addPanel.hidden=true;add.focus();});
  use.disabled=true;pick.onchange=()=>{use.disabled=pick.value==="";};const row=el("div",undefined,"ac-controls");row.append(use,create,cancel);addPanel.append(pick,row);pick.focus();
 };void loadCalendar();
 const performancePanel=el("section",undefined,"panel ww-performance");performancePanel.dataset.wwTab="performance";
 const performanceStyle=el("style");performanceStyle.textContent=".ww-performance{background:#f5f7fb!important;border:0!important;padding:0!important;box-shadow:none!important;max-width:100%;min-width:0;color:#14243e}.ww-performance *{box-sizing:border-box}.ww-performance h3,.ww-performance h4{margin:0}.ww-performance .pf-header{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;margin:0 0 12px}.ww-performance .pf-eyebrow{font-size:10px;letter-spacing:.12em;text-transform:uppercase;font-weight:800;color:#716499;margin:0 0 5px}.ww-performance .pf-header h3{font-size:22px;font-weight:800;letter-spacing:-.03em}.ww-performance .pf-sub{font-size:12px;color:#64748b;margin:5px 0 0}.ww-performance .pf-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.ww-performance .pf-row .field{width:auto;min-width:155px;max-width:100%;margin:0;font-size:12px;min-height:38px;padding:7px 10px}.ww-performance .pf-btn{border:1px solid #d8dce9;background:white;color:#34415b;border-radius:8px;padding:8px 12px;font-size:12px;font-weight:700;cursor:pointer;min-height:36px;line-height:1.2}.ww-performance .pf-btn:hover{border-color:#8052c7;color:#5c2c9e}.ww-performance .pf-btn:disabled{opacity:.5;cursor:not-allowed}.ww-performance .pf-btn:focus-visible{outline:2px solid #7041b8;outline-offset:2px}.ww-performance .pf-btn.primary{color:white;background:#7041b8;border-color:#7041b8}.ww-performance .pf-btn.yes{color:#137647;background:#eaf8ef;border-color:#b8e3c6}.ww-performance .pf-btn.no{color:#a63247;background:#fff0f2;border-color:#f1c5cd}.ww-performance .pf-notice{font-size:11px;color:#65728a;margin:5px 0 12px}.ww-performance .pf-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}.ww-performance .pf-card,.ww-performance .pf-box{background:#fff;border:1px solid #e0e5ef;border-radius:13px;padding:14px;min-width:0;box-shadow:0 2px 5px #182a4510}.ww-performance .pf-card{position:relative;overflow:hidden}.ww-performance .pf-card::before{content:\"\";position:absolute;left:0;top:0;bottom:0;width:3px;background:var(--pf-accent,#7041b8)}.ww-performance .pf-card strong{font-size:28px;line-height:1.12;display:block;letter-spacing:-.035em;margin:6px 0;font-weight:800;color:var(--pf-accent,#14243e);font-variant-numeric:tabular-nums}.ww-performance .pf-card small{display:block;color:#5e6e84;font-size:11px;line-height:1.3}.ww-performance .pf-card-top{display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:12px;font-weight:700;color:#40516a}.ww-performance .pf-symbol{border-radius:8px;background:var(--pf-tint,#f2edfb);color:var(--pf-accent,#7041b8);width:28px;height:28px;display:grid;place-items:center;font-size:15px;flex:none}.ww-performance .pf-analytics{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.4fr);gap:10px;margin:12px 0}.ww-performance .pf-box h4{font-size:14px;font-weight:800;color:#1c2d47;margin-bottom:12px}.ww-performance .pf-ringrow{display:flex;align-items:center;gap:18px;flex-wrap:wrap}.ww-performance .pf-ring{width:114px;aspect-ratio:1;border-radius:50%;display:grid;place-items:center;flex:none}.ww-performance .pf-ring-center{width:78%;aspect-ratio:1;background:white;border-radius:50%;display:flex;flex-direction:column;justify-content:center;align-items:center;font-variant-numeric:tabular-nums}.ww-performance .pf-ring-center b{font-size:25px;line-height:1.1;letter-spacing:-.04em}.ww-performance .pf-ring-center small{font-size:10px;color:#65728a}.ww-performance .pf-legend{flex:1;min-width:115px;display:grid;gap:7px}.ww-performance .pf-legend-row{display:flex;gap:7px;align-items:center;font-size:12px;color:#43536c}.ww-performance .pf-dot{height:9px;width:9px;border-radius:50%;flex:none}.ww-performance .pf-legend-row b{margin-left:auto;font-variant-numeric:tabular-nums}.ww-performance .pf-compare-row{display:grid;grid-template-columns:minmax(80px,1fr) minmax(70px,2fr) 60px;align-items:center;gap:9px;margin:10px 0;font-size:11px}.ww-performance .pf-bars{display:grid;gap:4px}.ww-performance .pf-track{height:7px;background:#edf0f5;border-radius:5px;overflow:hidden}.ww-performance .pf-track i{display:block;height:100%;border-radius:5px}.ww-performance .pf-numbers{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;color:#53647a}.ww-performance .pf-meta{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:12px;padding-top:10px;border-top:1px solid #ebedf3}.ww-performance .pf-meta b{display:block;font-size:17px;letter-spacing:-.025em}.ww-performance .pf-meta small{display:block;font-size:10px;color:#64748b}.ww-performance .pf-team{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:8px}.ww-performance .pf-teamcard{border:1px solid #e4e8f0;border-radius:10px;padding:10px}.ww-performance .pf-teamcard .pf-meta{grid-template-columns:repeat(3,minmax(0,1fr));margin-top:8px;padding-top:8px}.ww-performance .pf-teamtitle{display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:12px;font-weight:800}.ww-performance .pf-teamtitle small{font-weight:500;color:#64748b}.ww-performance .pf-badge{display:inline-flex;align-items:center;gap:5px;border-radius:6px;background:#fff3dc;color:#8c590c;font-size:11px;font-weight:700;padding:4px 7px;white-space:nowrap}.ww-performance .pf-badge.no{background:#fff0f2;color:#a63247}.ww-performance .pf-section-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:10px}.ww-performance .pf-section-head h4{margin:0}.ww-performance .pf-queue{margin-top:12px}.ww-performance .pf-follow{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;align-items:center;padding:10px 0;border-top:1px solid #e9edf3}.ww-performance .pf-follow:first-child{border-top:0}.ww-performance .pf-person{display:flex;align-items:center;gap:9px;min-width:0}.ww-performance .pf-avatar{height:32px;width:32px;border-radius:9px;display:grid;place-items:center;flex:none;background:#eee8fb;color:#6940ae;font-weight:800;font-size:11px}.ww-performance .pf-person strong{display:block;font-size:13px;overflow-wrap:anywhere}.ww-performance .pf-person small{display:block;font-size:11px;line-height:1.4;color:#65728a;overflow-wrap:anywhere}.ww-performance .pf-actions{display:flex;flex-wrap:wrap;gap:5px;align-items:center;justify-content:flex-end}.ww-performance .pf-pagination{display:flex;align-items:center;justify-content:space-between;gap:8px;border-top:1px solid #edf0f5;margin-top:8px;padding-top:10px;font-size:11px;color:#64748b}.ww-performance .pf-empty{color:#66758b;font-size:12px;padding:16px;text-align:center}.ww-performance .pf-method{margin:12px 0;color:#64748b;font-size:11px;line-height:1.5}.ww-performance .pf-method summary{cursor:pointer}.ww-performance .pf-method p{margin:6px 0}.ww-performance .pf-alert{display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap;background:#fff8eb;border:1px solid #f2dfb7;color:#835b1b;border-radius:10px;padding:10px 12px;margin:10px 0;font-size:12px}.ww-performance .pf-alert b{font-weight:800}@media(max-width:850px){.ww-performance .pf-analytics{grid-template-columns:1fr}.ww-performance .pf-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:550px){.ww-performance .pf-header{gap:8px}.ww-performance .pf-header h3{font-size:19px}.ww-performance .pf-header .pf-row{width:100%}.ww-performance .pf-header .field{min-width:0;flex:1}.ww-performance .pf-card,.ww-performance .pf-box{padding:10px}.ww-performance .pf-card strong{font-size:23px}.ww-performance .pf-card-top{font-size:11px}.ww-performance .pf-symbol{width:24px;height:24px}.ww-performance .pf-ringrow{gap:10px}.ww-performance .pf-ring{width:96px}.ww-performance .pf-follow{grid-template-columns:minmax(0,1fr)}.ww-performance .pf-actions{justify-content:flex-start;padding-left:41px}.ww-performance .pf-btn{min-height:40px}.ww-performance .pf-team{grid-template-columns:1fr}.ww-performance .pf-meta{gap:5px}.ww-performance .pf-meta b{font-size:15px}}";
 const pfScope=el("select",undefined,"field"),pfReload=el("button","↻ Actualizar","pf-btn"),pfControls=el("div",undefined,"pf-row"),pfResult=el("div"),pfMessage=el("p","Consultando indicadores…","pf-notice"),andyPriorities=el("section",undefined,"panel");
 pfScope.setAttribute("aria-label","Responsable de indicadores");pfReload.type="button";pfMessage.setAttribute("role","status");pfControls.append(pfScope,pfReload);
 const pfHead=el("header",undefined,"pf-header"),pfHeading=el("div"),pfDateFmt=d=>new Date(d+"T12:00:00Z").toLocaleDateString("es-MX",{day:"numeric",month:"short",timeZone:"America/Mexico_City"});pfHeading.append(el("p","CONEXIÓN LABORAL · ANALÍTICA","pf-eyebrow"),el("h3","Rendimiento de reclutamiento"),el("p",pfDateFmt(p.start)+" – "+pfDateFmt(appointmentShiftDay(p.start,6))+" · "+p.start.slice(0,4)+" · CDMX","pf-sub"));pfHead.append(pfHeading,pfControls);
 performancePanel.append(performanceStyle,pfHead,pfMessage,pfResult);output.append(performancePanel);andyPriorities.append(el("h3","Andy · Prioridades de seguimiento"),el("p","Consultando citas autorizadas…","small"));andy.append(andyPriorities);
 const pfShortcut=el("section",undefined,"ww-attendance"),pfHeadSummary=el("header"),pfCaption=el("div");
 const pfShortcutButton=el("button","Ver rendimiento y seguimiento","btn ghost");pfShortcutButton.type="button";pfShortcutButton.onclick=()=>{switchTab("performance");pfHeading.querySelector("h3")?.focus();};
 pfHeading.querySelector("h3")?.setAttribute("tabindex","-1");
 const pfShortcutText=el("p","Consultando indicadores de citas…","small"),pfShortcutStats=el("div",undefined,"ww-attendance-stats");
 pfCaption.append(el("h3","Seguimiento de entrevistas"),el("p","Por fecha de cita · "+pfDateFmt(p.start)+" – "+pfDateFmt(appointmentShiftDay(p.start,6))+" · "+(personal?"mis registros asignados":"registros autorizados"),"small"));pfHeadSummary.append(pfCaption,pfShortcutButton);
 pfShortcut.append(pfHeadSummary,pfShortcutText,pfShortcutStats);output.querySelector(".ww-attendance-slot").append(pfShortcut);

 let pfRows=[],pfRun=0;
 const pfValid=()=>valid()&&run===request&&performancePanel.isConnected;
 const pct=v=>v===null?"Sin datos":v.toFixed(1)+"%";
 function drawPerformance(){
  if(!pfValid())return;const owner=pfScope.value,stats=recruitmentPerformance(pfRows,p.start,Date.now(),owner),cur=stats.current,last=stats.previous;
  pfResult.replaceChildren();const grid=el("div",undefined,"pf-grid");
  const palette={purple:["#7041b8","#f1ebfb"],green:["#147548","#e8f6ee"],red:["#b23b4e","#fdeef1"],amber:["#93600d","#fff4db"],blue:["#245d9c","#eaf1fa"]};
  const makeButton=(label,fn,kind="")=>{const b=el("button",label,"pf-btn "+kind);b.type="button";b.onclick=fn;return b;};
  for(const [title,value,note,symbol,color] of [["Citas registradas",cur.scheduled,cur.cancelled+" canceladas incluidas","◷","purple"],["Asistieron",cur.attended,"Resultado confirmado","✓","green"],["No asistieron",cur.noShow,"Ausencia registrada","×","red"],["Pendientes",cur.pending,cur.overdue+" vencidas sin resultado","!","amber"]]){const item=el("div",undefined,"pf-card"),top=el("div",undefined,"pf-card-top");const [accent,tint]=palette[color];item.style.setProperty("--pf-accent",accent);item.style.setProperty("--pf-tint",tint);top.append(el("span",title),el("span",symbol,"pf-symbol"));item.append(top,el("strong",String(value)),el("small",note));grid.append(item);}pfResult.append(grid);
  const analytics=el("div",undefined,"pf-analytics"),distribution=el("section",undefined,"pf-box"),comparison=el("section",undefined,"pf-box");
  distribution.append(el("h4","Resultado de las citas"));
  const ringrow=el("div",undefined,"pf-ringrow"),ring=el("div",undefined,"pf-ring"),center=el("div",undefined,"pf-ring-center"),legend=el("div",undefined,"pf-legend");
  const series=[["Asistió",cur.attended,"#27a36a"],["No asistió",cur.noShow,"#d35d70"],["Pendiente",cur.pending,"#e0ab44"],["Cancelada",cur.cancelled,"#94a3b8"]];let cursor=0;const stops=[];for(const [label,n,color] of series){if(n&&cur.scheduled){const next=cursor+100*n/cur.scheduled;stops.push(color+" "+cursor+"% "+next+"%");cursor=next;}const row=el("div",undefined,"pf-legend-row"),dot=el("span",undefined,"pf-dot");dot.style.background=color;row.append(dot,el("span",label),el("b",String(n)));legend.append(row);}
  ring.style.background=stops.length?"conic-gradient("+stops.join(",")+")":"#e8edf4";ring.setAttribute("role","img");ring.setAttribute("aria-label",series.map(([label,n])=>label+": "+n).join(", "));center.append(el("b",String(cur.scheduled)),el("small","citas"));ring.append(center);ringrow.append(ring,legend);distribution.append(ringrow);
  const conversion=el("div",undefined,"pf-meta");for(const [value,label] of [[pct(cur.attendance)==="Sin datos"?"—":pct(cur.attendance),"Efectividad"],[String(cur.hired),"Contratados de origen"],[pct(cur.conversion)==="Sin datos"?"—":pct(cur.conversion),"Conversión por registro"]]){const m=el("div");m.append(el("b",value),el("small",label));conversion.append(m);}distribution.append(conversion,el("p",cur.attendance===null?"Sin asistencia confirmada todavía.":"Efectividad calculada sobre "+(cur.attended+cur.noShow)+" citas con resultado.","pf-sub"));
  comparison.append(el("h4","Comparativo semanal"));const chartLegend=el("div",undefined,"pf-row");for(const [name,color] of [["Anterior","#c7ccdc"],["Actual","#7041b8"]]){const l=el("span",undefined,"pf-legend-row"),dot=el("span",undefined,"pf-dot");dot.style.background=color;l.append(dot,el("span",name));chartLegend.append(l);}comparison.append(chartLegend);
  const items=[["Citas",last.scheduled,cur.scheduled],["Asistieron",last.attended,cur.attended],["No asistieron",last.noShow,cur.noShow],["Contratados",last.hired,cur.hired]],max=Math.max(1,...items.flatMap(x=>x.slice(1)));
  for(const [name,before,after] of items){const row=el("div",undefined,"pf-compare-row"),bars=el("div",undefined,"pf-bars");for(const [n,color] of [[before,"#c7ccdc"],[after,"#7041b8"]]){const track=el("div",undefined,"pf-track"),bar=el("i");bar.style.width=100*n/max+"%";bar.style.background=color;track.append(bar);bars.append(track);}row.append(el("span",name),bars,el("b",before+" → "+after,"pf-numbers"));comparison.append(row);}
  const deltas=el("div",undefined,"pf-meta");for(const [val,label] of [[(cur.scheduled-last.scheduled>0?"+":"")+(cur.scheduled-last.scheduled),"Variación de citas"],[cur.attendance===null||last.attendance===null?"—":(cur.attendance-last.attendance).toFixed(1)+" pp","Cambio asistencia"],[cur.conversion===null||last.conversion===null?"—":(cur.conversion-last.conversion).toFixed(1)+" pp","Cambio conversión"]]){const m=el("div");m.append(el("b",val),el("small",label));deltas.append(m);}comparison.append(deltas);analytics.append(distribution,comparison);pfResult.append(analytics);
  const owners=performanceOwners(pfRows);
  const teamBox=el("section",undefined,"pf-box");teamBox.append(el("h4","Rendimiento por responsable"));const teamGrid=el("div",undefined,"pf-team");
  for(const [id,name] of owners){const m=recruitmentPerformance(pfRows,p.start,Date.now(),id).current,card=el("div",undefined,"pf-teamcard"),head=el("div",undefined,"pf-teamtitle");head.append(el("span",name),el("small",m.records+" registros"));const metrics=el("div",undefined,"pf-meta");for(const [n,k] of [[m.scheduled,"Citas"],[m.attended,"Asistieron"],[m.noShow,"No asistieron"],[m.pending,"Pendientes"],[m.attendance===null?"—":pct(m.attendance),"Efectividad"],[m.hired,"Contratados"]]){const metric=el("div");metric.append(el("b",String(n)),el("small",k));metrics.append(metric);}card.append(head,metrics);teamGrid.append(card);}if(!owners.length)teamGrid.append(el("p","Sin registros en este periodo.","pf-empty"));teamBox.append(teamGrid);pfResult.append(teamBox);
  const follow=el("section",undefined,"pf-box pf-queue"),followHead=el("div",undefined,"pf-section-head"),followTitle=el("h4","Bandeja de seguimiento"),followBadge=el("span",String(stats.followups.length)+" por revisar","pf-badge"),queue=el("div"),queueNav=el("div",undefined,"pf-pagination"),filter=el("select",undefined,"field");filter.setAttribute("aria-label","Estado de seguimiento");filter.style.cssText="max-width:185px;margin:0;font-size:12px";for(const [key,label] of [["all","Todas las pendientes"],["overdue","Sin confirmar asistencia"],["no_show","No asistieron"]]){const o=el("option",label);o.value=key;filter.append(o);}followHead.append(followTitle,followBadge,filter);follow.append(followHead);
  if(cur.overdue){const alertBox=el("div",undefined,"pf-alert");alertBox.append(el("b",cur.overdue+" citas vencidas"),el("span","Confirma el resultado directamente aquí."));follow.append(alertBox);}follow.append(queue,queueNav);
  let qPage=1;const pageSize=5;
  function drawQueue(){if(!pfValid())return;const matches=stats.followups.filter(r=>filter.value==="all"||filter.value==="no_show"&&appointmentStatus(r)==="no_show"||filter.value==="overdue"&&appointmentStatus(r)==="pending");const totalPages=Math.max(1,Math.ceil(matches.length/pageSize));qPage=Math.min(qPage,totalPages);queue.replaceChildren();queueNav.replaceChildren();
   for(const r of matches.slice((qPage-1)*pageSize,qPage*pageSize)){const row=el("article",undefined,"pf-follow"),person=el("div",undefined,"pf-person"),avatar=el("div",String(r.full_name||"?").trim().split(/\s+/).slice(0,2).map(x=>x[0]||"").join("").toUpperCase(),"pf-avatar"),info=el("div"),status=appointmentStatus(r),badge=el("span",status==="no_show"?"No asistió":"Sin confirmar","pf-badge"+(status==="no_show"?" no":""));info.append(el("strong",r.full_name||"Sin nombre"),el("small",new Date(r.appointment_at).toLocaleString("es-MX",{timeZone:"America/Mexico_City",day:"numeric",month:"short",hour:"numeric",minute:"2-digit"})+" · "+performanceOwnerName(r)),el("small",r.phone||"Sin teléfono"));person.append(avatar,info);const actions=el("div",undefined,"pf-actions");actions.append(badge);
    async function saveAttendance(next){if(!pfValid()||!confirm(next==="attended"?"¿Confirmar que asistió a su cita?":"¿Confirmar que no asistió a su cita?"))return;for(const b of actions.querySelectorAll("button"))b.disabled=true;try{const res=await db.from("cl360_weekly_work_records").update({appointment_status:next}).eq("workspace_id",WS).eq("week_start",r.week_start).eq("source_sheet",r.source_sheet).eq("source_row",r.source_row).eq("appointment_at",r.appointment_at).eq("updated_at",r.updated_at).select("source_row").single();if(!pfValid())return;if(res.error||!res.data)throw Error("save");void pilot?.onChange?.();await loadPerformance();void loadCalendar();if(valid()&&run===request)void query();}catch{if(pfValid()){pfMessage.textContent="No se guardó el resultado. Actualiza y comprueba los permisos.";for(const b of actions.querySelectorAll("button"))b.disabled=false;}}}
    actions.append(makeButton("✓ Asistió",()=>saveAttendance("attended"),"yes"));if(status!=="no_show")actions.append(makeButton("No asistió",()=>saveAttendance("no_show"),"no"));actions.append(makeButton(status==="no_show"?"Reprogramar":"Expediente",()=>{if(pfValid()){openEditor(weeklyWorkPeriod(r.week_start),r);editor.scrollIntoView({block:"start",behavior:"smooth"});}}));row.append(person,actions);queue.append(row);
   }
   if(!matches.length)queue.append(el("p","No hay citas que revisar en esta vista.","pf-empty"));const prevQ=makeButton("‹ Anterior",()=>{qPage--;drawQueue();}),nextQ=makeButton("Siguiente ›",()=>{qPage++;drawQueue();});prevQ.disabled=qPage<=1;nextQ.disabled=qPage>=totalPages;queueNav.append(prevQ,el("span",matches.length+" registros · "+qPage+"/"+totalPages),nextQ);
  }filter.onchange=()=>{qPage=1;drawQueue();};drawQueue();pfResult.append(follow);
  const method=el("details",undefined,"pf-method");method.append(el("summary","Cómo se calculan los indicadores"),el("p","Asistencia = asistieron / (asistieron + no asistieron). Las citas vencidas sin resultado y las canceladas no se cuentan como inasistencias. Conversión = contratados de la cohorte / registros de origen. Contrataciones con fecha de esta semana: "+cur.hiresDated+". Se cuenta la última cita por expediente; no se reconstruyen reprogramaciones anteriores. Las fechas de citas abarcan lunes a domingo."));pfResult.append(method);
  const teamStats=recruitmentPerformance(pfRows,p.start,Date.now(),""),team=teamStats.current;pfShortcutStats.replaceChildren();
  for(const [label,value,tone] of [["Vencidas sin resultado",team.overdue,team.overdue?"attention":""],["Tasa de asistencia",pct(team.attendance),""]]){
   const stat=el("div",undefined,"ww-attendance-stat");if(tone)stat.dataset.tone=tone;stat.append(el("span",label),el("strong",String(value)));pfShortcutStats.append(stat);
  }
  pfShortcutText.textContent="Tasa: asistencias / resultados de asistencia confirmados. Consulta Rendimiento para dar seguimiento.";
  andyPriorities.replaceChildren(el("h3","Andy · Prioridades de seguimiento"),el("p","Semana seleccionada · registros autorizados.","small"),el("p",team.noShow+" inasistencias registradas. Contacta para confirmar interés antes de reprogramar."),el("p",team.overdue+" citas vencidas sin resultado. Confirma si asistieron; no se marcarán automáticamente como inasistencia."),el("p",teamStats.today+" citas pendientes hoy · "+teamStats.tomorrow+" mañana (fechas reales, hora CDMX)."));
  const action=el("button","Revisar seguimiento de citas","btn ghost");action.type="button";action.onclick=()=>{pfScope.value="";drawPerformance();switchTab("performance");};andyPriorities.append(action);
 }
 async function loadPerformance(){
  const v=++pfRun;pfMessage.textContent="Consultando indicadores…";pfReload.disabled=true;pfScope.disabled=true;pfResult.replaceChildren();andyPriorities.replaceChildren(el("h3","Andy · Prioridades de seguimiento"),el("p","Consultando registros autorizados…","small"));
  try{
   const prior=appointmentShiftDay(p.start,-7),end=appointmentShiftDay(p.start,7),today=appointmentLocalDay(new Date()),tomorrowEnd=appointmentShiftDay(today,2);
   const columns="week_start,source_sheet,source_row,recruiter,recruiter_user_id,full_name,phone,zone,age,experience,information,viable,hired,departure,work_date,appointment_at,appointment_status,hired_on,updated_at";
   const combined=new Map();
   for(const mode of ["cohort","appointments","hires","daily"]){for(let offset=0;offset<10000;offset+=200){
    let q=db.from("cl360_weekly_work_records").select(columns).eq("workspace_id",WS);
    if(personal)q=personalFilter(q);else if(!pilot&&!teamAdmin()){if(astridTeam)q=q.in("recruiter_user_id",teamRoster);else q=q.eq("recruiter_user_id",actor);}
    if(mode==="cohort")q=q.gte("week_start",prior).lte("week_start",p.start);
    else if(mode==="appointments")q=q.gte("appointment_at",prior+"T00:00:00-06:00").lt("appointment_at",end+"T00:00:00-06:00");
    else if(mode==="daily")q=q.gte("appointment_at",today+"T00:00:00-06:00").lt("appointment_at",tomorrowEnd+"T00:00:00-06:00");
    else q=q.gte("hired_on",prior).lt("hired_on",end);
    const res=await q.order("week_start").order("source_sheet").order("source_row").range(offset,offset+199);
    if(!pfValid()||v!==pfRun)return;if(!readableRows(res))throw Error("read");for(const r of res.data)combined.set(JSON.stringify([r.week_start,r.source_sheet,r.source_row]),r);
    if(res.data.length<200)break;if(offset===9800)throw Error("limit");
   }}
   pfRows=[...combined.values()];const selected=pfScope.value;pfScope.replaceChildren();const all=el("option",personal?"Mis resultados":"Todos los responsables");all.value="";pfScope.append(all);for(const [id,name] of performanceOwners(pfRows)){const o=el("option",name);o.value=id;pfScope.append(o);}if(Array.from(pfScope.options).some(o=>o.value===selected))pfScope.value=selected;
   pfMessage.textContent=personal?"Solo registros asignados a tu cuenta.":"Datos del CRM · El filtro afecta los indicadores y la bandeja; el equipo se muestra completo.";drawPerformance();
  }catch{if(pfValid()&&v===pfRun){pfRows=[];pfResult.replaceChildren();pfShortcutStats.replaceChildren();pfShortcutText.textContent="No fue posible verificar los indicadores.";pfMessage.textContent="No se pudieron consultar los indicadores. Actualiza e inténtalo nuevamente.";andyPriorities.replaceChildren(el("h3","Andy · Prioridades de seguimiento"),el("p","No se pudo comprobar la información.","small"));}}
  finally{if(pfValid()&&v===pfRun){pfReload.disabled=false;pfScope.disabled=false;}}
 }
 pfScope.onchange=drawPerformance;pfReload.onclick=loadPerformance;void loadPerformance();
 const actions=el("div",undefined,"ww-actiongrid");for(const [n,title,key] of [[records.filter(r=>!r.full_name||!r.phone||!r.zone).length,"Expedientes incompletos","incomplete"],[records.filter(r=>summary.possible(r)&&!r.appointment_at).length,"Posibles citas por confirmar","possible"],[Array.from(summary.phoneCounts.values()).filter(n=>n>1).length,"Teléfonos repetidos","duplicate"]]){const btn=el("button");btn.type="button";btn.append(el("strong",String(n)),el("span",title));btn.onclick=()=>filterJump?.(key);actions.append(btn);}const pdfAction=el("button","Preparar reporte semanal");pdfAction.type="button";pdfAction.onclick=()=>print.click();actions.append(pdfAction);andy.append(actions);
 const draw=()=>{if(!valid()||run!==request)return;const norm=v=>String(v??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();const q=norm(search.value);
 const filtered=records.filter(r=>{const match=!q||[r.full_name,r.phone,r.zone,r.information,r.recruiter].some(v=>norm(v).includes(q));const f=filter.value,st=summary.state;return match&&(f==="all"||f==="hired"&&st(r.hired)==="Sí"||f==="viable"&&st(r.viable)==="Sí"||f==="notviable"&&st(r.viable)==="No"||f==="unknown"&&st(r.viable)==="Sin información"||f==="possible"&&summary.possible(r)&&!r.appointment_at||f==="appointment"&&!!r.appointment_at||f==="incomplete"&&(!r.full_name||!r.phone||!r.zone)||f==="duplicate"&&(summary.phoneCounts.get(String(r.phone??"").replace(/\D/g,""))||0)>1||f==="unnamed"&&!norm(r.full_name)||f==="departure"&&st(r.departure)==="Sí");});
 tally.textContent=filtered.length+" de "+records.length+" registros";const table=el("table",undefined,"ww-table");const head=el("thead"),hr=el("tr");for(const name of ["Candidato","Zona","Experiencia","Estado","Teléfono","Cita","Observaciones","Acción"]){const th=el("th",name);th.scope="col";hr.append(th);}head.append(hr);table.append(head);const body=el("tbody");for(const r of filtered){const tr=el("tr"),name=el("td"),person=el("div",undefined,"ww-person"),info=el("div");info.append(el("strong",r.full_name||"Sin nombre"));if(teamScope()){const owner=el("small",r.recruiter||"Sin responsable");owner.style.display="block";info.append(owner);}if((summary.phoneCounts.get(String(r.phone??"").replace(/\D/g,""))||0)>1)info.append(el("small"," · Teléfono repetido"));person.append(weeklyAvatar(r),info);name.append(person);tr.append(name,el("td",r.zone||"Sin dato"),el("td",summary.state(r.experience)));const st=summary.state,kind=st(r.departure)==="Sí"?"departure":st(r.hired)==="Sí"?"hired":r.appointment_at?"appointment":summary.possible(r)?"possible":st(r.viable)==="Sí"?"viable":st(r.viable)==="No"?"notviable":"unknown";const status=el("td");status.append(el("span",({departure:"Baja",hired:"Contratado",appointment:"Cita registrada",possible:"Cita por confirmar",viable:"Viable",notviable:"No viable",unknown:"Sin valoración"})[kind],"ww-status "+kind));const phone=el("td",String(r.phone??"").trim()||"Sin teléfono","ww-phone");const appointment=el("td",undefined,"ww-appointment");const appointmentDate=r.appointment_at?new Date(r.appointment_at):null;if(appointmentDate&&Number.isFinite(appointmentDate.getTime())){const day=new Intl.DateTimeFormat("es-MX",{timeZone:"America/Mexico_City",day:"numeric",month:"short",year:"numeric"}).format(appointmentDate);const time=new Intl.DateTimeFormat("es-MX",{timeZone:"America/Mexico_City",hour:"numeric",minute:"2-digit",hour12:true}).format(appointmentDate);appointment.append(el("strong",day),el("small",time));}else{appointment.append(el("span",summary.possible(r)?"Por confirmar":"Sin cita",summary.possible(r)?"ww-status possible":"small"));}tr.append(status,phone,appointment,el("td",r.information||"Sin dato"));const action=el("td"),edit=el("button","Ver expediente","btn ghost");edit.type="button";edit.onclick=()=>openEditor(p,r);action.append(edit,weeklyDeleteButton(p.start,r,()=>valid()&&run===request));tr.append(action);["Candidato","Zona","Experiencia","Estado","Teléfono","Cita","Observaciones","Acción"].forEach((label,i)=>{tr.children[i].dataset.label=label;});body.append(tr);}table.append(body);wrap.replaceChildren(table);};filterJump=key=>{search.value="";filter.value=key;switchTab("people");draw();if(reportMode)tabButtons.people?.focus();};search.oninput=draw;filter.onchange=draw;draw();switchTab(currentTab);if(openNew){openNew=false;openEditor(p,null,null,appointmentLocalDay(new Date()));const first=editor.querySelector("input");first?.focus();editor.scrollIntoView({block:"start"});}if(pilot?.initialRecord&&p.start===pilot.initialRecord.week_start){const selected=records.find(r=>r.source_sheet===pilot.initialRecord.source_sheet&&r.source_row===pilot.initialRecord.source_row);pilot.initialRecord=null;if(selected)openEditor(p,selected);else output.prepend(el("p","No se encontró el expediente seleccionado. Actualiza el directorio.","small"));}
 }catch{if(valid()&&run===request)output.textContent="No fue posible consultar el historial protegido. Verifica tus permisos y conexión.";}return;
 }
 try{
 const count=async(field,stage)=>{let q=db.from("cl360_candidates").select("id",{count:"exact",head:true}).eq("workspace_id",WS).gte(field,p.from).lt(field,p.until);if(stage)q=q.eq("stage",stage);const r=await q;return r.error||!Number.isInteger(r.count)?null:r.count;};
 const [total,contact,interview,hired]=await Promise.all([count("created_at"),count("last_contact_at"),count("created_at","interview"),count("created_at","hired")]);if(!valid()||run!==request)return;
 currentTab="summary";show(p,[["Expedientes registrados",total],["Último contacto en la semana",contact],["Registrados en etapa entrevista",interview],["Registrados en etapa contratado",hired]],"Fuente: CRM, resultados del equipo; no atribución individual confirmada. Las etapas son actuales, no eventos históricos. Los datos del Excel se consultan por separado.");
 }catch{if(valid()&&run===request)output.textContent="No fue posible consultar los resultados.";}
 };
 const moveWeek=delta=>{const p=weeklyWorkPeriod(date.value);if(!p)return;const d=new Date(p.start+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+delta);date.value=d.toISOString().slice(0,10);void query();};prev.onclick=()=>moveWeek(-7);next.onclick=()=>moveWeek(7);refresh.onclick=query;date.onchange=query;source.onchange=()=>{void query();};
 excel.onclick=()=>{
 if(!valid()||!saved?.weekly||!Array.isArray(saved.records)||date.value!==saved.p.start||source.value!==saved.source)return;
 try{
  const reportOwner=personal?(pilot?.actorName||"Mi gestión"):saved.team?"Equipo autorizado": "Astrid Araiza";
  const file=weeklyXlsxWorkbook(saved,reportOwner);
  const href=window.URL.createObjectURL(new Blob([file],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));
  const a=document.createElement("a");a.href=href;a.download="CL360_resumen_"+saved.p.start+"_"+appointmentShiftDay(saved.p.start,6)+".xlsx";a.style.display="none";document.body.append(a);a.click();a.remove();setTimeout(()=>window.URL.revokeObjectURL(href),2000);
 }catch{alert("No se pudo generar el Excel. Consulta nuevamente la semana e inténtalo otra vez.");}
};
print.onclick=()=>{if(!valid()||!saved)return;
 const report=saved,personal=Array.isArray(report.records);
 if(!personal){alert("Selecciona los registros de Astrid para exportar su reporte personal. Los indicadores del equipo no se atribuyen a una sola reclutadora.");return;}
 const detailed=confirm("¿Incluir la tabla individual de candidatos en el PDF?\nAceptar: reporte interno con nombres y datos de trabajo (sin teléfonos).\nCancelar: solo estadísticas, sin datos individuales.");
 const w=window.open("","_blank");if(!w){alert("Permite ventanas emergentes para exportar el PDF.");return;}
 const doc=w.document;const reportOwner=report.team?"Equipo de Astrid":pilot?.actorName||"Astrid Araiza";doc.title="Resumen semanal de trabajo - "+reportOwner;const style=doc.createElement("style");style.textContent="*{box-sizing:border-box}body{font:12px Arial,sans-serif;color:#17283d;background:#fff;max-width:1150px;margin:24px auto;padding:16px}h1{font-size:23px;margin:0 0 6px;color:#173653}h2{font-size:14px;margin:18px 0 7px;color:#173653}p{margin:6px 0;line-height:1.45}table{width:100%;border-collapse:collapse;margin:8px 0 15px;table-layout:fixed}th,td{border:1px solid #b6c2cf;padding:6px 7px;vertical-align:top;overflow-wrap:anywhere}th{background:#254967;color:white;font-weight:700;text-align:left}tbody tr:nth-child(even){background:#f1f5f9}td.num{text-align:right;font-variant-numeric:tabular-nums}td.yes{background:#e2f3e7;color:#175b35}td.no{background:#fbe8e8;color:#8a2330}td.blank{color:#526173}.summary th,.summary td{text-align:center}.summary td{font-size:15px;font-weight:700}.sheet{font-size:10px}.note{font-size:10px;color:#46566a}.stats{display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;align-items:start}.stats section{min-width:0}.stats table{font-size:10px}.detail{break-before:page}thead{display:table-header-group}tr{break-inside:avoid;page-break-inside:avoid}h2{break-after:avoid}button{padding:10px 16px;margin:12px 0}@page{size:A4 landscape;margin:12mm}@media print{body{margin:0;padding:0;max-width:none}button{display:none}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}.stats{display:block;column-count:3;column-gap:12px}.stats section{break-inside:avoid}}";doc.head.append(style);
 const add=(tag,text,parent=doc.body,cls="")=>{const n=doc.createElement(tag);if(text!==null)n.textContent=String(text);if(cls)n.className=cls;parent.append(n);return n;};
 const table=(parent,headers,rows,widths=[],cls="")=>{const t=add("table",null,parent,cls);if(widths.length){const cg=add("colgroup",null,t);for(const width of widths){const col=add("col",null,cg);col.style.width=width+"%";}}const head=add("thead",null,t),hr=add("tr",null,head);for(const h of headers)add("th",h,hr);const body=add("tbody",null,t);for(const values of rows){const tr=add("tr",null,body);for(const value of values){const val=value==null||value===""?"—":String(value);add("td",val,tr,typeof value==="number"?"num":val==="Sí"?"yes":val==="No"?"no":val==="—"?"blank":"");}}return t;};
 const fmt=d=>d?new Date(d+"T12:00:00Z").toLocaleDateString("es-MX",{day:"2-digit",month:"2-digit",year:"numeric",timeZone:"America/Mexico_City"}):"—";
 const yn=v=>{const n=String(v??"").trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");return n==="SI"?"Sí":n==="NO"?"No":v||"—";};
 add("h1","Resultados semanales de reclutamiento");add("p",report.team?"Equipo de Astrid · Reporte compartido":"Responsable: "+reportOwner);add("p","Periodo: "+fmt(report.p.start)+" al "+fmt(report.weekly?appointmentShiftDay(report.p.start,6):report.p.end)+(report.weekly?" · lunes a domingo":" · lunes a sábado"));add("h2","Resumen de resultados");
 for(let i=0;i<report.rows.length;i+=5){const group=report.rows.slice(i,i+5);table(doc.body,group.map(x=>x[0]),[group.map(x=>x[1]??"No disponible")],[],"summary");}
 add("p","Los indicadores cuentan registros; las celdas vacías no equivalen a No. Los datos de edad son descriptivos.",doc.body,"note");
 const stats=add("div",null,doc.body,"stats");for(const [heading,items] of report.sections){if(!detailed&&!/^(?:Distribución de edades|Contrataciones por día|Registro diario)/.test(heading))continue;const part=add("section",null,stats);add("h2",heading,part);if(heading.startsWith("Información")){add("p","Observaciones individuales disponibles solo en el registro interno.",part,"note");continue;}table(part,["Concepto","Total"],items,[77,23]);}
 if(detailed&&report.weekly){add("h2","Contrataciones por fecha efectiva");table(doc.body,["Candidato","Fecha de contratación","Zona","Semana de origen"],report.weekly.hires.map(row=>[row.full_name,fmt(row.hired_on),row.zone,fmt(row.week_start)]),[36,22,22,20]);}
 if(detailed){const detail=add("section",null,doc.body,"detail");add("h2","Registro individual de candidatos · uso interno",detail);add("p","Se incluyen todos los registros de la semana, independientemente de los filtros de pantalla. Se omiten teléfonos y observaciones. — = sin información.",detail,"note");const records=report.records;table(detail,["N.º","Nombre","Zona","Edad","Exp.","Viable","Contratado","Baja","Fecha trabajo","Cita (CDMX)","Fecha contratación"],records.map((r,i)=>[i+1,(r.full_name||"Sin nombre")+(report.team?" · "+(r.recruiter||"Sin responsable"):""),r.zone,r.age,yn(r.experience),yn(r.viable),yn(r.hired),yn(r.departure),fmt(r.work_date),r.appointment_at?new Date(r.appointment_at).toLocaleString("es-MX",{timeZone:"America/Mexico_City"}):"—",fmt(r.hired_on)]),[4,23,13,5,6,7,8,5,9,11,9],"sheet");}
 const button=add("button","Guardar como PDF / Imprimir");button.onclick=()=>w.print();w.opener=null;w.focus();w.print();
};
 style.textContent+="#view-resumen .ww-phone{white-space:nowrap;font-variant-numeric:tabular-nums}#view-resumen .ww-appointment strong,#view-resumen .ww-appointment small{display:block;white-space:nowrap}#view-resumen .ww-appointment small{color:#52647c;margin-top:3px}#view-resumen .ww-table th,#view-resumen .ww-table td{vertical-align:middle}@media(max-width:650px){#view-resumen .ww-phone,#view-resumen .ww-appointment strong,#view-resumen .ww-appointment small{white-space:normal}}";
 style.textContent+="#view-resumen .ww-toolbar .settings-actions{flex-wrap:wrap}#view-resumen .ww-toolbar .settings-actions>button{min-width:100px;flex:1 1 100px}#view-resumen [data-weekly-excel]{color:#17663d;border-color:#9ac9ad}";
 if(pilot)style.textContent=style.textContent.replaceAll("#view-resumen","#pilot-weekly-work");
 void query();
}

/* Marketing: métricas de expedientes cargados, sin simulaciones ni píxel. */
(()=>{
 const sidebar=document.querySelector('.nav-item[data-nav="ajustes"]');
 if(sidebar&&!document.querySelector('[data-nav="marketing"]')){
  const button=document.createElement("button");button.type="button";button.className="nav-item";button.dataset.nav="marketing";
  button.innerHTML='<span class="nav-icon" aria-hidden="true">▥</span> Marketing y campañas';sidebar.before(button);
 }
 const actions=document.querySelector("#view-ajustes .settings-actions");
 if(actions){const b=document.createElement("button");b.type="button";b.className="btn ghost";b.dataset.go="marketing";b.textContent="▥ Marketing y campañas";actions.append(b);}
 const settings=$("view-ajustes");
 if(settings){
  const view=document.createElement("section");view.className="app-view hide";view.dataset.view="marketing";view.id="view-marketing";
  view.innerHTML='<div class="page-intro"><div><span class="tag">FLY MARKETING INTELLIGENCE</span><h2>Marketing y campañas</h2><p>Centro de control de captación, publicidad y reclutamiento.</p></div></div>'+
   '<section class="panel"><h2>Resumen ejecutivo de reclutamiento</h2><p id="marketing-executive" role="status" style="padding:12px;background:#f2f6fb;border-radius:10px"></p><p class="small">Datos de hasta 500 expedientes recientes del CRM. Periodo según fecha de registro original. No son estadísticas de clics ni de Meta Ads.</p><label class="label" for="marketing-period">Periodo</label><select id="marketing-period" class="field"><option value="30">Últimos 30 días</option><option value="7">Últimos 7 días</option><option value="all">Todos los expedientes cargados</option></select><div id="marketing-kpis" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:12px;margin-top:18px" aria-live="polite"></div></section>'+
   '<section class="panel"><h2>Resultados por campaña</h2><p class="small">Última atribución registrada en cada expediente; no representa conversiones verificadas por Meta.</p><div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;text-align:left"><thead><tr><th scope="col">Canal</th><th scope="col">Campaña</th><th scope="col">Anuncio</th><th scope="col">Postulantes</th><th scope="col">Entrevista</th><th scope="col">Contratados</th></tr></thead><tbody id="marketing-rows"></tbody></table></div></section>'+
   '<section class="panel"><h2>Conexión con Meta Ads</h2><p id="marketing-meta-status" role="status">Verificando cuenta publicitaria…</p><p class="small">Conexión administrada por Compás Evolution. No se solicitan credenciales en este CRM.</p><div id="marketing-meta-metrics" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:12px"></div></section><section class="panel"><h2>Validación y próximos pasos</h2><p>La medición de visitas y chat es opcional. Las conversiones certificadas por Meta todavía no están integradas.</p><a class="btn ghost" href="../vacantes/guardias-de-seguridad/" target="_blank" rel="noopener noreferrer">Abrir landing de campaña ↗</a></section>';
  settings.before(view);$("marketing-period").addEventListener("change",renderMarketing);
 }
})();
let marketingMetaVersion=0;
// Explicit pilot mapping: the UTM alias is not a Meta campaign ID.
const marketingPilotAlias={"120248808734660436":"guardias_seguridad"};
async function marketingCandidateCount(r){
 const alias=marketingPilotAlias[r.external_campaign_id];
 if(!alias)return null;
 // Count distinct CRM records created in the corresponding Mexico City dates.
 const from=r.period_start+"T00:00:00-06:00";
 const end=new Date(r.period_end+"T00:00:00Z");end.setUTCDate(end.getUTCDate()+1);
 const until=end.toISOString().slice(0,10)+"T00:00:00-06:00";
 const result=await db.from("cl360_candidates").select("id",{count:"exact",head:true}).eq("workspace_id",WS).gte("created_at",from).lt("created_at",until).eq("campaign_attribution->>utm_source","meta").eq("campaign_attribution->>utm_medium","paid_social").eq("campaign_attribution->>utm_campaign",alias);
 return result.error?null:result.count;
}
function campaignUnitCost(spend,currency,count){
 if(spend==null||spend===""||typeof currency!=="string"||!currency.trim()||!Number.isFinite(Number(spend))||Number(spend)<0||!Number.isInteger(count)||count<=0)return null;
 return Number(spend)/count;
}
async function marketingOutcomeCounts(r){
 const alias=marketingPilotAlias[r.external_campaign_id];if(!alias)return null;
 const end=new Date(r.period_end+"T00:00:00Z");if(!Number.isFinite(end.getTime())||!/^\d{4}-\d{2}-\d{2}$/.test(r.period_start)||r.period_start>r.period_end)return null;
 end.setUTCDate(end.getUTCDate()+1);
 const from=r.period_start+"T00:00:00-06:00",until=end.toISOString().slice(0,10)+"T00:00:00-06:00";
 const count=async(stage)=>{
  try{const result=await db.from("cl360_candidates").select("id",{count:"exact",head:true}).eq("workspace_id",WS).gte("created_at",from).lt("created_at",until).eq("campaign_attribution->>utm_source","meta").eq("campaign_attribution->>utm_medium","paid_social").eq("campaign_attribution->>utm_campaign",alias).eq("stage",stage);
  return result.error||!Number.isInteger(result.count)?null:result.count;}catch{return null;}
 };
 const [interview,hired]=await Promise.all([count("interview"),count("hired")]);return {interview,hired};
}
function appendCampaignEconomics(card,r,registrations,outcomes){
 const section=document.createElement("section");section.className="campaign-economics";
 const h=document.createElement("h3");h.textContent="Eficiencia de inversión publicitaria";section.append(h);
 const intro=document.createElement("p");intro.className="small";intro.textContent="Costos orientativos para el periodo de inversión sincronizado. Las etapas del CRM corresponden al estado actual de expedientes registrados en esas fechas.";section.append(intro);
 const mapped=!!marketingPilotAlias[r.external_campaign_id];
 const rows=[["Clics (todos)",r.clicks==null?null:Number(r.clicks),true],["Conversaciones Messenger atribuidas",null,false],["Postulaciones atribuidas por UTM",mapped?registrations:null,mapped],["Expedientes actualmente en entrevista",mapped?outcomes?.interview??null:null,mapped],["Expedientes actualmente contratados",mapped?outcomes?.hired??null:null,mapped]];
 const table=document.createElement("table");table.className="campaign-cost-table";const head=document.createElement("thead");const hr=document.createElement("tr");for(const label of ["Resultado medido","Cantidad","Costo unitario"]){const th=document.createElement("th");th.scope="col";th.textContent=label;hr.append(th);}head.append(hr);table.append(head);const body=document.createElement("tbody");
 for(const [label,count,known] of rows){const tr=document.createElement("tr");const cost=known?campaignUnitCost(r.spend,r.currency,count):null;const formatted=cost===null?"—":cost.toLocaleString("es-MX",{minimumFractionDigits:2,maximumFractionDigits:2})+" "+r.currency;
  for(const [i,val] of [label,count==null?"No disponible":String(count),formatted].entries()){const cell=document.createElement(i===0?"th":"td");if(i===0)cell.scope="row";cell.textContent=val;tr.append(cell);}body.append(tr);
 }table.append(body);const wrap=document.createElement("div");wrap.className="campaign-cost-scroll";wrap.append(table);section.append(wrap);
 const warnings=[];
 if(r.spend==null)warnings.push("Inversión aún no disponible en la sincronización.");
 if(!mapped)warnings.push("Sin asociación comprobada de campaña a etiquetas UTM del CRM.");
 warnings.push("No hay un contador de conversaciones iniciadas en Meta ni atribución individual confirmada de Messenger en esta integración.");
 warnings.push("— significa que falta información o que no existe un resultado positivo para dividir el gasto. No es costo cero.");
 warnings.push("No equivale a costo histórico por entrevista realizada o contratación en el periodo; tampoco es ROI, porque no hay ingresos atribuidos.");
 const p=document.createElement("p");p.className="small";p.textContent=warnings.join(" ");section.append(p);card.append(section);
}
async function marketingFunnelCounts(r,channel){
 const alias=marketingPilotAlias[r.external_campaign_id];if(!alias)return null;
 const end=new Date(r.period_end+"T00:00:00Z");end.setUTCDate(end.getUTCDate()+1);
 const from=r.period_start+"T00:00:00-06:00",until=end.toISOString().slice(0,10)+"T00:00:00-06:00";
 const types=["landing_view","cta_click","chat_start"];
 const results=await Promise.all(types.map(type=>db.from("cl360_funnel_events").select("visit_id",{count:"exact",head:true}).eq("workspace_id",WS).eq("campaign",channel==="unattributed"?"unattributed":alias).eq("event_type",type).gte("created_at",from).lt("created_at",until)));
 return results.map(x=>x.error?null:x.count);
}
function appendMarketingFunnel(card,r,counts,candidatesCount,other){
 if(!counts)return;
 const section=document.createElement("section");section.style.cssText="margin-top:16px;border:1px solid #dce6f1;border-radius:12px;padding:16px";
 const title=document.createElement("h3");title.textContent="Embudo de reclutamiento · visitas autorizadas";section.append(title);
 const names=["Visitas","Clics en postularse","Interacciones con Andy","Postulaciones atribuidas"];
 const values=[...counts,candidatesCount],max=Math.max(1,...values.filter(x=>x!=null));
 names.forEach((name,i)=>{const row=document.createElement("div");row.style.cssText="margin:12px 0";const label=document.createElement("div");label.style.cssText="display:flex;justify-content:space-between;gap:8px";const a=document.createElement("span"),b=document.createElement("strong");a.textContent=name;b.textContent=values[i]==null?"—":String(values[i]);label.append(a,b);row.append(label);const track=document.createElement("div");track.style.cssText="height:10px;background:#e6edf5;border-radius:5px;overflow:hidden";const bar=document.createElement("div");bar.style.cssText="height:100%;background:#155486;border-radius:5px";bar.style.width=(values[i]==null?0:100*values[i]/max)+"%";track.append(bar);row.append(track);section.append(row);});
 if(other){const h=document.createElement("h4");h.textContent="Tráfico sin atribución a la campaña piloto";section.append(h);const grid=document.createElement("div");grid.style.cssText="display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px";other.forEach((v,i)=>{const cell=document.createElement("div");cell.style.cssText="background:#f2f6fb;border-radius:8px;padding:10px";const label=document.createElement("small");label.textContent=names[i];const n=document.createElement("strong");n.style.display="block";n.textContent=v==null?"—":String(v);cell.append(label,n);grid.append(cell);});section.append(grid);}const cost=document.createElement("p");cost.textContent="Costo por interacción medida: "+(counts[2]>0&&r.spend!=null&&r.currency?(Number(r.spend)/counts[2]).toFixed(2)+" "+r.currency:"—");section.append(cost);
 const note=document.createElement("p");note.className="small";note.textContent="Conteos independientes por fecha y UTM, no una cohorte de personas. Las visitas e interacciones requieren consentimiento; las postulaciones usan su propia atribución. Los datos pueden no coincidir. — indica dato no disponible.";section.append(note);card.append(section);
}
function flyMarketingAdvice(r,counts,other){
 const advice=[];
 const age=Date.now()-new Date(r.synced_at).getTime();
 if(!Number.isFinite(age)||age>3*3600000)advice.push(["Actualización pendiente","Revisa la sincronización con Compás Evolution; el resumen no es reciente."]);
 if(r.spend==null||r.impressions==null||r.clicks==null){
  advice.push(["Sin datos suficientes","Meta todavía no ha devuelto todas las métricas. Verifica la entrega del anuncio antes de evaluar su rendimiento."]);
 }else{
  const spend=Number(r.spend),impressions=Number(r.impressions),clicks=Number(r.clicks);
  if(impressions===0)advice.push(["Sin impresiones registradas","Comprueba aprobación, fechas y entrega en Meta Ads."]);
  if(clicks>0&&Number.isFinite(spend))advice.push(["Costo por clic (todos)",(spend/clicks).toLocaleString("es-MX",{maximumFractionDigits:2,minimumFractionDigits:2})+" "+(r.currency||"")+" por clic registrado. No equivale a costo por visita ni por candidato."]);
  if(impressions>0&&clicks===0)advice.push(["Sin clics registrados","Revisa el anuncio y su llamada a la acción; no cambies el presupuesto basándote únicamente en esta cifra."]);
 }
 if(counts){const [visits,cta,chat]=counts;if(counts.some(v=>v==null))advice.push(["Medición no disponible","Comprueba permisos o conexión de eventos."]);else if(visits<20)advice.push(["Muestra inicial","Todavía hay pocas visitas autorizadas para evaluar rendimiento. Verifica primero la medición."]);else if(cta===0&&chat===0)advice.push(["Revisar entrada al chat","Existen visitas sin interacciones medidas; revisa la llamada a la acción y prueba Andy."]);else if(cta>=10&&chat===0)advice.push(["Revisar registro de Andy","Hay clics sin inicios de chat medidos. Comprueba el funcionamiento en móvil y la captura de eventos."]);}if(other&&other[0]>0&&other[2]===0)advice.push(["Validación de tráfico no atribuido","Hay visitas medidas sin inicio de chat registrado. Prueba una interacción con Andy."]);
 advice.push(["Medición de candidatos","El costo por registro atribuido es orientativo: usa etiquetas UTM y fecha de creación del expediente, no conversiones verificadas por Meta."]);
 return advice;
}
async function marketingDailyReport(r){
 const day=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Mexico_City",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
 const parts=Object.fromEntries(day.map(p=>[p.type,p.value]));
 const date=parts.year+"-"+parts.month+"-"+parts.day;
 const daily={...r,period_start:date,period_end:date};
 const [count,paid,other]=await Promise.all([marketingCandidateCount(daily),marketingFunnelCounts(daily),marketingFunnelCounts(daily,"unattributed")]);
 return {date,count,paid,other};
}
function appendDailyMarketingReport(card,r,daily,funnel,other){
 if(!daily.paid)return;
 const fmt=v=>v==null?"No disponible":String(v);
 const lines=["REPORTE DIARIO · FLY MARKETING","Fecha: "+daily.date+" (Ciudad de México)","Campaña: "+r.campaign_name,"","HOY · actividad registrada", "Visitas autorizadas (campaña): "+fmt(daily.paid[0]),"Clics en postularse: "+fmt(daily.paid[1]),"Interacciones con Andy: "+fmt(daily.paid[2]),"Postulaciones atribuidas: "+fmt(daily.count),"Visitas sin atribución al piloto: "+fmt(daily.other?.[0]),"Interacciones sin atribución al piloto: "+fmt(daily.other?.[2]),"","META ADS · periodo "+r.period_start+" a "+r.period_end,"Inversión del periodo: "+(r.spend==null?"No disponible":String(r.spend)+" "+(r.currency||"")),"Impresiones del periodo: "+fmt(r.impressions),"Clics del periodo: "+fmt(r.clicks),"Última sincronización: "+new Date(r.synced_at).toLocaleString("es-MX",{timeZone:"America/Mexico_City"}),"","ACCIONES RECOMENDADAS (diagnóstico del periodo)",...flyMarketingAdvice(r,funnel,other).map(([t,d])=>t+": "+d),"","Medición opcional; conteos independientes, no conversiones certificadas. Los datos del día pueden cambiar. No modifica campañas ni presupuestos."];
 const section=document.createElement("section");section.style.cssText="margin:16px 0;padding:16px;border:1px solid #dce6f1;border-radius:12px;background:#fff";
 const title=document.createElement("h3");title.textContent="Reporte diario de Astrid";section.append(title);
 const pre=document.createElement("div");pre.style.cssText="white-space:pre-wrap;font-size:.9rem;line-height:1.6;margin:12px 0";pre.textContent=lines.join("\n");section.append(pre);
 const button=document.createElement("button");button.type="button";button.className="btn ghost";button.textContent="Descargar reporte (.txt)";button.onclick=()=>{const url=URL.createObjectURL(new Blob([lines.join("\n")],{type:"text/plain;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="fly-marketing-"+daily.date+".txt";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};section.append(button);card.append(section);
}
function appendFlyMarketingAdvice(card,r,counts,other){
 const section=document.createElement("section");section.style.cssText="margin-top:16px;padding:14px;border-radius:12px;background:#f2f6fb";
 const heading=document.createElement("h3");heading.textContent="Fly Marketing · diagnóstico y acciones";section.append(heading);
 for(const [title,detail] of flyMarketingAdvice(r,counts,other)){
 const item=document.createElement("div");item.style.cssText="margin:10px 0";
 const label=document.createElement("strong");label.textContent=title;
 const text=document.createElement("p");text.className="small";text.textContent=detail;item.append(label,text);section.append(item);
 }
 const note=document.createElement("p");note.className="small";note.textContent="Diagnóstico por reglas, solo lectura. No modifica campañas ni presupuestos.";section.append(note);card.append(section);
}
async function loadMarketingMeta(){
 const status=$("marketing-meta-status"),panel=$("marketing-meta-metrics");if(!status||!panel||!canLoad)return;
 const version=++marketingMetaVersion;
 panel.replaceChildren();status.textContent="Consultando estadísticas asignadas…";
 try{
 const result=await db.from("evolution_meta_assigned_metrics").select("external_campaign_id,campaign_name,period_start,period_end,currency,spend,impressions,clicks,synced_at").eq("workspace_id",WS).order("campaign_name");
 if(version!==marketingMetaVersion)return;
 if(result.error)throw result.error;
 const rows=result.data||[];
 if(!rows.length){status.textContent="No hay estadísticas disponibles para esta sesión. Compás Evolution debe sincronizar las campañas asignadas; si persiste, verifica los permisos.";return;}
 status.textContent="Estadísticas de Meta Ads · resumen de siete días por campaña. El periodo de postulaciones se controla por separado.";
 for(const r of rows){
 const [count,funnel,other,daily,outcomes]=await Promise.all([marketingCandidateCount(r),marketingFunnelCounts(r),marketingFunnelCounts(r,"unattributed"),marketingDailyReport(r),marketingOutcomeCounts(r)]);
 if(version!==marketingMetaVersion)return;
 const card=document.createElement("article");card.style.cssText="grid-column:1/-1;border:1px solid #dce6f1;border-radius:12px;padding:16px";
 const title=document.createElement("h3");title.textContent=r.campaign_name;card.append(title);
 const meta=document.createElement("p");meta.className="small";meta.textContent=r.period_start+" a "+r.period_end+" · Actualizado: "+new Date(r.synced_at).toLocaleString("es-MX");card.append(meta);
 const money=r.spend==null?"—":Number(r.spend).toLocaleString("es-MX",{minimumFractionDigits:2,maximumFractionDigits:2})+" "+(r.currency||"moneda sin confirmar");
 const fmt=v=>v==null?"—":Number(v).toLocaleString("es-MX");
 const values=[["Inversión real",money],["Impresiones",fmt(r.impressions)],["Clics (todos)",fmt(r.clicks)],["CTR (todos)",r.clicks!=null&&Number(r.impressions)>0?(100*Number(r.clicks)/Number(r.impressions)).toFixed(2)+"%":"—"]];
 values.push(["Registros atribuidos por UTM",fmt(count)],["Costo por registro atribuido",count>0&&r.spend!=null&&r.currency?(Number(r.spend)/count).toLocaleString("es-MX",{minimumFractionDigits:2,maximumFractionDigits:2})+" "+r.currency:"—"]);
 const grid=document.createElement("div");grid.style.cssText="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:12px";
 for(const [label,value] of values){const cell=document.createElement("div");const l=document.createElement("div");l.className="small";l.textContent=label;const v=document.createElement("strong");v.textContent=value;v.style.cssText="font-size:1.4rem;display:block";cell.append(l,v);grid.append(cell);}
 card.append(grid);appendCampaignEconomics(card,r,count,outcomes);appendMarketingFunnel(card,r,funnel,count,other);appendFlyMarketingAdvice(card,r,funnel,other);appendDailyMarketingReport(card,r,daily,funnel,other);panel.append(card);
 }
 }catch{if(version===marketingMetaVersion)status.textContent="No fue posible consultar las estadísticas asignadas. Consulta con Compás Evolution.";}
}
function recruitmentConversion(external,people,tasks){
 const chats=[...new Map(external.filter(x=>x&&x.id).map(x=>[x.id,x])).values()];
 const linked=chats.filter(x=>x.candidate_id);
 const ids=new Set(linked.map(x=>x.candidate_id));
 const unique=[...new Map(people.filter(c=>c&&ids.has(c.id)).map(c=>[c.id,c])).values()];
 const interviewIds=new Set(tasks.filter(t=>t.status==="pending"&&/\bentrevistas?\b/i.test(t.title||"")&&ids.has(t.candidate_id)).map(t=>t.candidate_id));
 const responded=chats.filter(x=>Number(x.andy?.sent_count)>0).length;
 const hired=unique.filter(c=>c.stage==="hired").length;
 return {contacts:chats.length,responded,linked:linked.length,linkedIds:ids.size,loaded:unique.length,missing:ids.size-unique.length,
  withEvidence:chats.filter(x=>!x.intake?.declined&&Number(x.intake?.available_count)>0).length,
  awaitingHuman:chats.filter(x=>!["closed","archived"].includes(x.status)&&!x.intake?.declined&&(x.intake?.call_requested||x.andy?.human_requested||x.andy?.handoff_sent||x.assigned_user_id)).length,
  interviewPending:unique.filter(c=>interviewIds.has(c.id)).length,interviewStage:unique.filter(c=>c.stage==="interview").length,hired};
}
function renderRecruitmentConversion(){
 const anchor=$("marketing-kpis");if(!anchor)return;
 let panel=$("recruitment-conversion");
 if(!panel){panel=document.createElement("section");panel.id="recruitment-conversion";panel.className="panel recruitment-conversion";anchor.closest("section").after(panel);}
 panel.replaceChildren();
 const h=document.createElement("h2");h.textContent="Conversión de Messenger a contratación";panel.append(h);
 const desc=document.createElement("p");desc.className="small";desc.textContent="Vista acumulada de las conversaciones y expedientes cargados, independiente del filtro de periodo y de las campañas Meta. Una conversación no equivale necesariamente a una persona única.";panel.append(desc);
 if(!operationsLoaded||messengerUnavailable){const p=document.createElement("p");p.setAttribute("role","status");p.textContent=operationsLoaded?"Messenger no disponible. Actualiza el CRM para consultar la conversión.":"Consultando conversaciones…";panel.append(p);return;}
 const r=recruitmentConversion(messengerContacts,candidates,followups);
 const ratio=(n,d)=>d?new Intl.NumberFormat("es-MX",{style:"percent",maximumFractionDigits:1}).format(n/d):"Sin base";
 const grid=document.createElement("div");grid.className="fly-metric-grid conversion-rates";
 for(const [label,value,detail] of [["Conversaciones con respuesta de Andy",ratio(r.responded,r.contacts),r.responded+" / "+r.contacts+" conversaciones"],["Conversaciones vinculadas a expediente",ratio(r.linked,r.contacts),r.linked+" / "+r.contacts+" conversaciones"],["Expedientes vinculados en etapa Contratado",r.missing?"No disponible":ratio(r.hired,r.loaded),r.missing?"Faltan expedientes vinculados en la consulta":r.hired+" / "+r.loaded+" expedientes únicos"]]){
  const card=document.createElement("div");card.className="fly-mini-metric";const n=document.createElement("strong");n.textContent=value;const l=document.createElement("span");l.textContent=label;const d=document.createElement("span");d.className="small";d.textContent=detail;card.append(n,l,d);grid.append(card);
 }panel.append(grid);
 const section=(label,rows,denominator)=>{
  const box=document.createElement("div");box.className="conversion-section";const title=document.createElement("h3");title.textContent=label;box.append(title);
  for(const [caption,n] of rows){const row=document.createElement("div");row.className="conversion-row";const head=document.createElement("div");head.className="conversion-row-head";const name=document.createElement("span");name.textContent=caption;const count=document.createElement("strong");count.textContent=String(n);head.append(name,count);const bar=document.createElement("progress");bar.max=Math.max(1,denominator);bar.value=n;bar.setAttribute("aria-label",caption+": "+n+" de "+denominator);row.append(head,bar);box.append(row);}panel.append(box);
 };
 section("Captación y atención · conversaciones", [["Contactos recibidos (conversaciones)",r.contacts],["Con respuesta automática enviada",r.responded],["Con datos declarados para revisar",r.withEvidence],["Vinculadas a expediente",r.linked],["Atención humana por revisar",r.awaitingHuman]],r.contacts);
 section("Resultados · expedientes vinculados únicos", [["Expedientes únicos cargados",r.loaded],["Con entrevista pendiente programada",r.interviewPending],["Actualmente en etapa Entrevista",r.interviewStage],["Actualmente en etapa Contratado",r.hired]],r.loaded);
 const note=document.createElement("p");note.className="small";note.textContent="Los indicadores son independientes; no prueban una secuencia histórica ni atribuyen contrataciones a Andy. Entrevistas pendientes se identifican por el título de tareas registradas. Hasta 300 conversaciones, 500 expedientes y 500 tareas cargadas."+(r.missing?" Faltan "+r.missing+" expedientes vinculados en esta consulta.":"");panel.append(note);
 const actions=document.createElement("div");actions.className="conversion-actions";for(const [label,view] of [["Abrir Pipeline","pipeline"],["Revisar agenda","seguimientos"]]){const button=document.createElement("button");button.type="button";button.className="btn ghost";button.textContent=label;button.onclick=()=>navigate(view);actions.append(button);}panel.append(actions);
}
function renderMarketing(){
 renderRecruitmentConversion();
 const panel=$("marketing-kpis"),body=$("marketing-rows");if(!panel||!body)return;
 const period=$("marketing-period").value;
 const cutoff=period==="all"?0:Date.now()-Number(period)*86400000;
 const data=candidates.filter(c=>new Date(c.created_at).getTime()>=cutoff);
 const attributed=c=>{const a=c.campaign_attribution;return a&&typeof a==="object"&&Object.keys(a).length>0;};
 const counts=[["Postulantes",data.length],["Con origen registrado",data.filter(attributed).length],["En entrevista",data.filter(c=>c.stage==="interview").length],["Contratados",data.filter(c=>c.stage==="hired").length]];
 const summary=$("marketing-executive");if(summary)summary.textContent="En el periodo seleccionado: "+data.length+" postulantes, "+data.filter(attributed).length+" con origen registrado y "+data.filter(c=>c.stage==="hired").length+" contratados. Consulta la inversión y la atribución publicitaria en el panel de Meta.";panel.replaceChildren();
 for(const [name,value] of counts){const card=document.createElement("div");card.style.cssText="border:1px solid #dce6f1;border-radius:12px;padding:15px";const label=document.createElement("div");label.className="small";label.textContent=name;const n=document.createElement("strong");n.style.cssText="font-size:1.8rem;display:block;color:#092645";n.textContent=String(value);card.append(label,n);panel.append(card);}
 const groups=new Map();
 for(const c of data){const a=c.campaign_attribution||{};const parts=[a.utm_source||"Sin atribución",a.utm_campaign||a.campana||"—",a.utm_content||"—"];const key=JSON.stringify(parts);if(!groups.has(key))groups.set(key,{parts,total:0,interview:0,hired:0});const group=groups.get(key);group.total++;if(c.stage==="interview")group.interview++;if(c.stage==="hired")group.hired++;}
 body.replaceChildren();
 for(const g of [...groups.values()].sort((a,b)=>b.total-a.total)){const tr=document.createElement("tr");for(const value of [...g.parts,g.total,g.interview,g.hired]){const td=document.createElement("td");td.style.cssText="padding:10px 8px;border-top:1px solid #e0e8f0";td.textContent=String(value);tr.append(td);}body.append(tr);}
 if(!groups.size){const tr=document.createElement("tr"),td=document.createElement("td");td.colSpan=6;td.textContent="No hay postulaciones en este periodo.";tr.append(td);body.append(tr);}
}

let activeView="inicio",threads=[],messages=[],activeConversationId=null,conversationsLoadError=false;
// Dedicated G&C workspace, displayed separately from legacy CL360 records.
function mountGcLegacyInbox({client,getActor,isActive,host}){
 const workspace="055b611b-aefe-4f3b-a80e-74042f7ff166",authorizedActor="757925c7-5dc1-4a29-bdd8-f96e5d2dda0e";
 if(!host||!client?.auth)return {load:async()=>{},reset:()=>{},showLegacy:()=>{}};
 const create=(tag,value="",className="")=>{const e=document.createElement(tag);e.textContent=value;if(className)e.className=className;return e;};
 const panel=create("section","","panel hide");
 panel.id="gc-legacy-messenger";panel.hidden=true;panel.setAttribute("aria-label","Bandeja G&C Seguridad Privada RH");
 const head=create("div","","panel-head"),heading=create("div"),title=create("h2","G&C Seguridad Privada RH · Messenger"),hint=create("p","Bandeja actual de Facebook asignada a tu cuenta.","small");
 heading.append(title,hint);
 const actions=create("div","","chat-actions"),refresh=create("button","Actualizar G&C","btn ghost"),link=create("a","Abrir espacio G&C completo ↗","btn yellow");
 refresh.type="button";link.href="../saas/recruiter/#conversaciones";link.target="_blank";link.rel="noopener noreferrer";link.hidden=true;
 actions.append(refresh,link);head.append(heading,actions);
 const status=create("p","","small"),layout=create("div","","inbox-layout");
 status.id="gc-legacy-status";status.setAttribute("role","status");
 const list=create("section","","inbox-list"),chatColumn=create("section","","chat-pane gc-messenger-chat"),history=create("div","","gc-messenger-history");
 list.id="gc-legacy-list";history.id="gc-legacy-history";chatColumn.id="gc-messenger-chat";
 list.setAttribute("aria-label","Conversaciones de G&C");chatColumn.setAttribute("aria-label","Historial y respuesta G&C");
 chatColumn.append(history);layout.append(list,chatColumn);panel.append(head,status,layout);
 const legacyLayout=host.querySelector(".inbox-layout");
 const legacyParts=[...host.children].filter(x=>x===legacyLayout||x.matches(".page-intro,.inbox-hint"));
 const nav=create("div","","chat-actions"),switchInbox=create("button","Conversaciones anteriores","btn ghost"),message=create("span","","small");
 nav.id="gc-inbox-view-selector";nav.hidden=true;nav.classList.add("hide");nav.setAttribute("role","group");nav.setAttribute("aria-label","Elegir bandeja de Mensajes");
 message.setAttribute("role","status");switchInbox.type="button";
 if(legacyLayout){if(!legacyLayout.id)legacyLayout.id="crm-legacy-messages-layout";switchInbox.setAttribute("aria-controls",legacyLayout.id);}
 nav.append(switchInbox,message);if(legacyLayout){legacyLayout.before(nav,panel);}else host.append(nav,panel);
 const initialMode=new URLSearchParams(location.search).get("inbox")==="anteriores"?"legacy":"gc";
 let generation=0,rows=[],selected=null,reading=false,composer=null,composerLoad=null,mode=initialMode,authorized=false;
 function display(){
  const showGc=authorized&&mode==="gc";
  panel.hidden=!showGc;panel.classList.toggle("hide",!showGc);
  for(const el of legacyParts){el.hidden=showGc;el.classList.toggle("hide",showGc);}
  nav.hidden=!authorized;nav.classList.toggle("hide",!authorized);
  switchInbox.textContent=mode==="legacy"?"Volver a G&C":"Conversaciones anteriores";
  switchInbox.setAttribute("aria-expanded",String(authorized&&mode==="legacy"));
  message.textContent=mode==="legacy"?"Historial anterior": "";
 }
 function cancelCanonical(){
  composer?.reset();generation++;reading=false;selected=null;rows=[];list.replaceChildren();history.replaceChildren();status.textContent="";link.hidden=true;refresh.disabled=false;
 }
 function showLegacy(){
  if(!validActor()||mode==="legacy")return;
  if(authorized)cancelCanonical();mode="legacy";display();
 }
 switchInbox.addEventListener("click",()=>{
  if(!authorized||!validActor())return;
  if(mode==="gc")showLegacy();
  else{mode="gc";display();void load();}
 });
 function loadComposer(){
  if(location.origin!=="https://conexionlaboral360.app")return Promise.resolve(null);
  if(window.cl360MessengerComposer)return Promise.resolve(window.cl360MessengerComposer);
  if(!composerLoad)composerLoad=new Promise(resolve=>{
   const script=document.createElement("script");script.src="/saas/recruiter/messenger-composer.js?v=gc-staff1";
   script.onload=()=>resolve(window.cl360MessengerComposer??null);script.onerror=()=>resolve(null);document.head.append(script);
  });
  return composerLoad;
 }
 async function sendTransport(action,payload){
  if(!validActor()||!["availability","send"].includes(action)||payload.workspaceId!==workspace||payload.conversationId!==selected)throw Error("scope");
  const n=generation,{data,error}=await client.auth.getSession();
  if(error||!current(n)||data?.session?.user?.id!==authorizedActor||typeof data.session.access_token!=="string")throw Error("auth");
  const r=await fetch("https://app.proyectocompas.app/api/cl360/saas/messenger/"+action,{method:"POST",headers:{Authorization:"Bearer "+data.session.access_token,"Content-Type":"application/json"},body:JSON.stringify(payload),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(action==="send"?45000:7000)});
  const result=await r.json();if(!current(n))throw Error("scope changed");return result;
 }
 const validActor=()=>getActor()===authorizedActor&&isActive();
 const current=n=>n===generation&&validActor();
 const verifyActor=async()=>{const {data,error}=await client.auth.getUser();return !error&&data?.user?.id===authorizedActor;};
 const date=(v)=>v&&Number.isFinite(Date.parse(v))?new Date(v).toLocaleString("es-MX",{timeZone:"America/Mexico_City",dateStyle:"medium",timeStyle:"short"}):"—";
 const uuid=x=>typeof x==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
 const validRows=x=>Array.isArray(x)&&x.length<=300&&x.every(r=>r&&uuid(r.id)&&typeof r.display_name==="string"&&(r.last_message_preview==null||typeof r.last_message_preview==="string"))&&new Set(x.map(r=>r.id)).size===x.length;
 const validHistory=x=>Array.isArray(x)&&x.length<=150&&x.every(m=>m&&uuid(m.id)&&["incoming","outgoing","internal"].includes(m.direction)&&(m.body==null||typeof m.body==="string"))&&new Set(x.map(m=>m.id)).size===x.length;
 function reset(){
  cancelCanonical();mode=initialMode;authorized=false;display();
 }
 function fail(n,message){
  if(!current(n))return;composer?.reset();rows=[];selected=null;list.replaceChildren();history.replaceChildren();link.hidden=true;status.textContent=message;
 }
 function render(){
  list.replaceChildren();
  for(const r of rows){
   const item=create("button","","inbox-item"+(selected===r.id?" active":""));item.type="button";item.setAttribute("aria-pressed",String(selected===r.id));
   item.append(create("strong",r.display_name),create("span",r.last_message_preview||"Sin vista previa","small"),create("small",date(r.last_message_at),"small"));
   item.addEventListener("click",()=>{if(!reading&&validActor())void open(r.id);});list.append(item);
  }
  if(!rows.length)list.append(create("p","No hay conversaciones asignadas en este espacio.","empty"));
 }
 async function open(id,n=++generation){
  if(!current(n)||!rows.some(r=>r.id===id))return;
  composer?.reset();
  const row=rows.find(r=>r.id===id);selected=id;render();
  history.replaceChildren(create("p","Consultando historial autorizado…","loading"));
  try{
   const verified=await verifyActor();if(!current(n))return;if(!verified){reset();return;}
   const {data,error}=await client.rpc("cl360_saas_messenger_my_inbox",{p_workspace:workspace,p_conversation:id});
   if(!current(n)||selected!==id)return;
   if(error||!validHistory(data))throw Error("history unavailable");
   const heading=create("div","","chat-header");heading.append(create("h3",row.display_name),create("p","G&C · Messenger","small"));
   const timeline=create("div","","chat-timeline");
   for(const m of data){const box=create("div","","message "+(m.direction==="incoming"?"candidate":"staff"));box.append(create("b",m.direction==="incoming"?"Candidato":m.direction==="outgoing"?"Salida":"Nota interna"),create("div",m.body||"Contenido no textual"),create("small",date(m.created_at)));timeline.append(box);}
   if(!data.length)timeline.append(create("p","No hay mensajes visibles.","empty"));
   history.replaceChildren(heading,timeline,create("p","La opción de responder aparece solo cuando Messenger y tu cuenta autorizan el envío.","small"));
   timeline.scrollTop=timeline.scrollHeight;
   const shared=await loadComposer();if(!current(n)||selected!==id||!shared)return;
   composer??=shared.mount({history,context:()=>validActor()?{user:authorizedActor,workspace}:null,selected:()=>selected?{id:selected}:null,transport:sendTransport,onRecorded:r=>void open(r.id)});
   await composer?.open({user:authorizedActor,workspace},row);
  }catch{if(current(n)&&selected===id){history.replaceChildren(create("p","No se pudo verificar el historial. Actualiza G&C.","empty"));}}
 }
 async function load(){
  if(!validActor()){reset();return;}if(reading||authorized&&mode==="legacy")return;
  composer?.reset();const n=++generation,prior=selected;reading=true;refresh.disabled=true;
  status.textContent="Verificando espacio y conversaciones asignadas…";
  rows=[];selected=null;list.replaceChildren();history.replaceChildren();link.hidden=true;
  try{
   const verified=await verifyActor();if(!current(n))return;if(!verified){reset();return;}
   const membership=await client.rpc("cl360_saas_my_workspaces");
   if(!current(n))return;
   if(membership.error||!Array.isArray(membership.data)||!membership.data.some(x=>x?.id===workspace&&x.role==="recruiter")){reset();return;}
   authorized=true;display();if(mode==="legacy")return;
   const {data,error}=await client.rpc("cl360_saas_messenger_my_inbox",{p_workspace:workspace,p_conversation:null});
   if(!current(n))return;
   if(error||!validRows(data))throw Error("inbox unavailable");
   rows=data.slice().sort((a,b)=>(Date.parse(b.last_message_at)||0)-(Date.parse(a.last_message_at)||0));link.hidden=false;status.textContent=rows.length?rows.length+" conversaciones autorizadas de G&C.":"No hay conversaciones asignadas de G&C.";
   render();
   if(prior&&rows.some(r=>r.id===prior))await open(prior,n);
   else history.append(create("p","Selecciona una conversación de G&C para revisar su historial.","empty"));
  }catch{fail(n,"No se pudo verificar la bandeja G&C. Intenta actualizar.");}
  finally{if(current(n)){reading=false;refresh.disabled=false;}}
 }
 refresh.addEventListener("click",()=>void load());
 client.auth.onAuthStateChange?.((_event,session)=>{if(session?.user?.id!==authorizedActor)reset();});
 return {load,reset,showLegacy};
}
const gcLegacyInbox=mountGcLegacyInbox({client:db,getActor:()=>canLoad?user?.id:null,isActive:()=>activeView==="conversaciones",host:$("view-conversaciones")});

const routeBase=new window.URL("./",document.baseURI);
$("crm-sound-test")?.addEventListener("click",async()=>{
 try{await window.CL360Sound.test();$("crm-sound-status").textContent="Sonido activado. Debes escuchar dos tonos; sonará en nuevos mensajes mientras el CRM esté visible.";}
 catch(e){$("crm-sound-status").textContent="No se pudo reproducir. Revisa volumen y permisos de audio: "+e.message;}
});
const pushClient=window.CL360Push?.setup({db,url:URL,key:KEY,scope:routeBase.href,getActor:()=>canLoad?user?.id:null,onStatus:message=>{$("crm-push-status").textContent=message;}});
for(const [id,action] of [["crm-push-enable","enable"],["crm-push-test","test"],["crm-push-disable","disable"]]){
 $(id)?.addEventListener("click",()=>pushClient?.perform(action));
}

function viewFromLocation(){
 const prefix=routeBase.pathname;
 if(["resumen","equipo","personal","expedientes"].includes(new URLSearchParams(location.search).get("vista")))return new URLSearchParams(location.search).get("vista");
 const remainder=location.pathname.startsWith(prefix)?location.pathname.slice(prefix.length).replace(/^\/+|\/+$/g,""):"";
 return appViews[remainder]?remainder:"inicio";
}
const initialRoute=viewFromLocation();
function urlForView(view,candidateId){
 const href=view==="inicio"||view==="resumen"||view==="equipo"||view==="personal"||view==="expedientes"?"./":view+"/";
 const u=new window.URL(href,routeBase);
 if(new URLSearchParams(location.search).get("legacy")==="1")u.searchParams.set("legacy","1");
 if(["resumen","equipo","personal","expedientes"].includes(view))u.searchParams.set("vista",view);
 if(candidateId)u.searchParams.set("candidato",candidateId);
 return u;
}
function navigate(view,candidateId=null,fromHistory=false){
 document.querySelectorAll("dialog.ds-dialog[open]").forEach(d=>d.close());
 if(!appViews[view])view="inicio";
 if(!canLoad)return;
 if(view==="equipo"&&!teamAdmin())view="inicio";
 if(view==="resumen"&&!weeklyShortcutAllowed())view="inicio";
 if(view==="personal"&&!personalAllowed())view="inicio";
 if(view==="expedientes"&&!dossiersAllowed())view="inicio";
 if(candidateId&&candidates.some(c=>c.id===candidateId))selected=candidateId;
 if(!fromHistory){
  const url=urlForView(view,candidateId);
  if(location.pathname!==url.pathname||location.search!==url.search)history.pushState({crmView:view},"",url.href);
 }
 activeView=view;
 document.querySelectorAll("[data-view]").forEach(el=>el.classList.toggle("hide",el.dataset.view!==view));
 document.querySelectorAll("[data-nav]").forEach(btn=>{
  const active=btn.dataset.nav===view;
  btn.classList.toggle("active",active);
  btn.setAttribute("aria-current",active?"page":"false");
 });
 $("view-title").textContent=appViews[view];
 if(view!=="candidatos")$("detail").classList.add("hide");
 if(view==="candidatos"){setCandidateListMode(candidateId||selected?"formal":dossiersAllowed()?"preliminary":"formal");if(selected){const c=candidates.find(x=>x.id===selected);if(c)renderDetail(c);}}
 if(view==="pipeline")renderPipeline();
 if(view==="seguimientos"){renderOperationsCenter();renderFollowups();}
 if(view==="conversaciones"){renderInbox();void gcLegacyInbox.load();}else gcLegacyInbox.reset();
 if(view==="inicio"){renderHome();renderFlyAgents();}
 if(view==="fly")renderFlyAgents();
 if(view==="executive"){mountAndyExecutive();void refreshExecutiveBrief();void refreshExecutiveGoals();}
 if(view==="marketing"){renderMarketing();void loadMarketingMeta();}
 if(view==="resumen")renderWeeklyWork();
 if(view==="equipo")void renderRecruitmentTeam();
 if(view==="personal")void renderPersonalRecruitment();
 if(view==="expedientes")void renderDossiers();
 if(view==="ajustes")$("settings-user").textContent=(user?.email||"Cuenta autorizada")+" · "+(staffRole||"");
 document.title=appViews[view]+" · Conexión Laboral 360";
 window.scrollTo({top:0,behavior:"auto"});
}
document.querySelectorAll("[data-nav]").forEach(btn=>{
 btn.addEventListener("click",()=>navigate(btn.dataset.nav));
 btn.setAttribute("title","Abrir "+(appViews[btn.dataset.nav]||"módulo"));
});
document.querySelectorAll("[data-go]").forEach(btn=>btn.addEventListener("click",()=>navigate(btn.dataset.go)));
window.addEventListener("popstate",()=>{
 if(!canLoad)return;
 const candidateId=new URLSearchParams(location.search).get("candidato");
 if(candidateId&&candidates.some(c=>c.id===candidateId))selected=candidateId;
 navigate(viewFromLocation(),candidateId,true);
});
$("global-refresh").addEventListener("click",async()=>{await load();await loadConversations();if(activeView==="executive")void refreshExecutiveBrief();});
$("job-add-shortcut").addEventListener("click",()=>{
 if(!["owner","admin","manager"].includes(staffRole))return err({message:"Tu perfil no tiene permiso para administrar vacantes."});
 $("new-job-form").classList.remove("hide");
 $("new-job-form").scrollIntoView({behavior:"smooth",block:"start"});
 $("job-title").focus({preventScroll:true});
});
$("conversation-refresh").addEventListener("click",loadConversations);
$("fly-agents-refresh").addEventListener("click",load);
$("fly-history-period").addEventListener("change",renderHistory);
$("crm-alerts-toggle").addEventListener("click",()=>{
 const panel=$("crm-alerts-panel"),open=panel.classList.toggle("hide")===false;
 $("crm-alerts-toggle").setAttribute("aria-expanded",String(open));if(open)renderCrmAlerts();
});
$("crm-alerts-close").addEventListener("click",()=>{$("crm-alerts-panel").classList.add("hide");$("crm-alerts-toggle").setAttribute("aria-expanded","false");});
$("crm-enable-notifications").addEventListener("click",async()=>{
 if(!("Notification" in window)){ $("crm-notification-status").textContent="Este navegador no admite avisos del sistema.";return;}
 if(!window.isSecureContext){$("crm-notification-status").textContent="Se requiere HTTPS para activar avisos.";return;}
 const permission=await Notification.requestPermission();
 if(permission!=="granted"){$("crm-notification-status").textContent="No se concedió permiso. Las alertas siguen disponibles en el CRM.";return;}
 browserReminderEnabled=true;$("crm-notification-status").textContent="Avisos inteligentes activados mientras la app esté abierta. No son push con la app cerrada.";
 previousReminderSignature="";executiveAlertCounts={};maybeNotifyOverdue();void pollExecutiveNotifications();
});

$("inbox-filter").addEventListener("change",renderInbox);
$("settings-signout").addEventListener("click",()=> $("signout").click());
function renderHome(){
 mountPrivateAndy();
 $("andy-private-pane")?._andyProactive?.();
 renderOperationsCenter();
 // Evita contar dos veces una conversación Messenger vinculada a la bandeja interna.
 const fullInbox=operationsLoaded&&!conversationsLoadError&&!messengerUnavailable;
 const linked=new Set(messengerContacts.map(x=>x.candidate_id).filter(Boolean));
 const visibleInternal=threads.filter(t=>!linked.has(t.candidate_id)||t.live_chat_enabled);
 const waiting=fullInbox?visibleInternal.filter(t=>t.status==="waiting").length+messengerContacts.filter(x=>messengerState(x)==="waiting").length:null;
 const human=fullInbox?visibleInternal.filter(t=>t.status==="human").length+messengerContacts.filter(x=>messengerState(x)==="human").length:null;
 $("kpi-open-jobs").textContent=jobs.filter(j=>j.status==="active").length;
 $("kpi-waiting").textContent=waiting===null?"—":waiting;
 $("kpi-human").textContent=human===null?"—":human;
 $("kpi-hired").textContent=candidates.filter(c=>c.stage==="hired").length;
 $("home-open-jobs").textContent=jobs.filter(j=>j.status==="active").length;
 $("home-waiting").textContent=waiting===null?"—":waiting;
 $("home-human").textContent=human===null?"—":human;
 const pending=followups.filter(f=>f.status==="pending")
  .sort((a,b)=>new Date(a.due_at).getTime()-new Date(b.due_at).getTime()).slice(0,5);
 const box=$("home-followups");box.replaceChildren();
 if(!pending.length){
  const text=document.createElement("p");text.className="home-empty";
  text.textContent="Todavía no hay tareas programadas. Puedes crear una desde las prioridades de atención o desde un expediente.";
  box.append(text);
 }else{
  pending.forEach(f=>{
   const row=document.createElement("div");row.className="followup-row";
   const info=document.createElement("div");
   const title=document.createElement("b");title.textContent=f.title;
   const caption=document.createElement("div");caption.className="small";
   const c=candidates.find(x=>x.id===f.candidate_id);
   caption.textContent=(c?.full_name||"Candidato")+" · "+fmt(f.due_at);
   const overdue=new Date(f.due_at).getTime()<Date.now();
   if(overdue){const warning=document.createElement("span");warning.className="priority-label";warning.textContent="Vencida";info.append(warning);}
   info.append(title,caption);row.append(info);
   const open=document.createElement("button");open.type="button";open.className="mini-btn";open.textContent="Ver";
   open.addEventListener("click",()=>c?openCandidate(c.id):navigate("seguimientos"));
   row.append(open);box.append(row);
  });
 }
 // El tablero solo usa registros cargados desde las consultas autenticadas.
 window.CL360Analytics?.render({
  people:candidates,messenger:messengerContacts,jobs,tasks:followups,
  messengerReady:operationsLoaded&&!messengerUnavailable,
  messengerError:operationsLoaded&&messengerUnavailable,
  title,openCandidate,openMessenger,navigate
 });
}
function openCandidate(id){
 const c=candidates.find(x=>x.id===id);
 if(!c)return;
 selected=id;
 navigate("candidatos");
 renderDetail(c);
 $("detail").scrollIntoView({behavior:"smooth",block:"start"});
}
let messengerContacts=[],messengerUnavailable=false,operationsLoaded=false,operationsFilter="all",operationsScope="team";
function buildOperationsGroups(external,internal,people,tasks,now,scope,actor){
 const owned=id=>scope!=="mine"||!id||id===actor;
 const contactOpen=x=>!["closed","archived"].includes(x.status);
 const linked=new Set(external.map(x=>x.candidate_id).filter(Boolean));
 const restricted=new Set(external.filter(x=>x.intake?.declined).map(x=>x.candidate_id).filter(Boolean));
 const person=id=>people.find(c=>c.id===id);
 const contactRow=(x,reason)=>({kind:"messenger",id:x.id,label:x.display_name||"Contacto de Facebook",description:reason,when:x.last_message_at,assigned:x.assigned_user_id});
 const groups=[
  {key:"calls",label:"Solicitudes de llamada",items:[]},
  {key:"handoff",label:"Atención humana",items:[]},
  {key:"review",label:"Expedientes por revisar",items:[]},
  {key:"incomplete",label:"Datos por completar",items:[]},
  {key:"chats",label:"Conversaciones pendientes",items:[]},
  {key:"interviews",label:"Entrevistas programadas",items:[]},
  {key:"overdue",label:"Seguimientos vencidos",items:[]},
  {key:"privacy",label:"Revisar no contacto",items:[]},
  {key:"unplanned",label:"Postulaciones sin seguimiento",items:[]}
 ];
 const add=(key,row)=>groups.find(g=>g.key===key).items.push(row);
 for(const x of external.filter(contactOpen).filter(x=>owned(x.assigned_user_id))){
  if(x.intake?.declined){add("privacy",contactRow(x,"Revisar la solicitud antes de cualquier contacto"));continue;}
  if(x.intake?.call_requested){add("calls",contactRow(x,"Solicitud de llamada detectada · revisar si ya se atendió"));continue;}
  if(x.andy?.human_requested||x.andy?.handoff_sent){add("handoff",contactRow(x,x.andy?.human_requested?"Solicitó atención humana · verificar si ya fue atendida":"Andy derivó el chat · revisar motivo y respuesta"));continue;}
  const count=Number(x.intake?.available_count)||0,total=Number(x.intake?.field_count)||5;
  if(x.intake?.needs_review||(!x.candidate_id&&count>=3)){
   add("review",contactRow(x,x.intake?.needs_review?"Respuestas distintas · confirmar":count+"/"+total+" datos declarados · revisar postulación"));continue;
  }
  if(!x.candidate_id&&count>0&&count<3){add("incomplete",contactRow(x,count+"/"+total+" datos declarados · continuar entrevista sin inferir respuestas"));continue;}
  if(!x.assigned_user_id)add("chats",contactRow(x,"Messenger · conversación sin asignar"));
 }
 for(const t of internal){
  if(t.status!=="waiting"||!owned(t.handler_id)||restricted.has(t.candidate_id)||(linked.has(t.candidate_id)&&!t.live_chat_enabled))continue;
  const c=person(t.candidate_id);if(!c)continue;
  add("chats",{kind:"internal",id:t.id,label:c.full_name,description:"Chat interno · pendiente de atención",when:t.last_message_at});
 }
 const pending=tasks.filter(f=>f.status==="pending");
 for(const f of pending.filter(f=>owned(f.assigned_user_id))){
  const c=person(f.candidate_id);
  const due=Date.parse(f.due_at);
  const row={kind:"task",id:f.id,candidateId:f.candidate_id,label:f.title||"Seguimiento",description:(c?.full_name||"Candidato")+" · "+(restricted.has(f.candidate_id)?"Revisar solicitud de no contacto":"Actividad registrada"),when:f.due_at};
  if(Number.isFinite(due)&&due<now)add("overdue",row);
  else if(Number.isFinite(due)&&/\bentrevista(s)?\b/i.test(f.title||""))add("interviews",row);
 }
 for(const c of people){
  if(c.stage==="new"&&owned(c.assigned_user_id)&&!restricted.has(c.id)&&!pending.some(f=>f.candidate_id===c.id))add("unplanned",{kind:"candidate",id:c.id,label:c.full_name,description:(c.last_contact_at?"Postulación nueva · revisar contacto anterior y programar seguimiento":"Postulación nueva · sin contacto registrado; programar seguimiento")+(c.screening_data?.availability==="si"?" · indica que puede cubrir el turno":c.screening_data?.availability==="no"?" · revisar otro turno":""),when:c.created_at});
 }
 for(const g of groups)g.items.sort((a,b)=>(Date.parse(a.when)||Infinity)-(Date.parse(b.when)||Infinity));
 return groups;
}
function operationsPriority(groups,limit=6){
 const order=["overdue","calls","handoff","interviews","review","unplanned","incomplete","chats"];
 const map=new Map(groups.map(g=>[g.key,g]));
 return order.flatMap(key=>(map.get(key)?.items||[]).filter(row=>!row.description.includes("Revisar solicitud de no contacto")).map(row=>({row,key,label:map.get(key).label}))).slice(0,limit);
}
function operationsAndyMetrics(external,scope,actor){
 const rows=external.filter(x=>scope!=="mine"||!x.assigned_user_id||x.assigned_user_id===actor);
 return [
 ["Conversaciones cargadas",rows.length],
 ["Conversaciones con respuesta de Andy",rows.filter(x=>Number(x.andy?.sent_count)>0).length],
 ["Respuestas de Andy enviadas",rows.reduce((sum,x)=>sum+Math.max(0,Number(x.andy?.sent_count)||0),0)],
 ["Derivaciones registradas por Andy",rows.filter(x=>x.andy?.handoff_sent===true).length],
 ["Solicitudes de llamada detectadas",rows.filter(x=>x.intake?.call_requested&&!x.intake?.declined).length],
 ["Conversaciones con expediente vinculado",rows.filter(x=>x.candidate_id).length]
 ];
}
function renderOperationsCenter(){
 const panels=[$("home-operations"),$("operations-center")].filter(Boolean);
 if(!panels.length)return;
 const groups=buildOperationsGroups(messengerContacts,threads,candidates,followups,Date.now(),operationsScope,user?.id);
 for(const panel of panels){
  panel.replaceChildren();
  if(!operationsLoaded){const p=document.createElement("p");p.className="small";p.textContent="Consultando conversaciones y seguimientos…";panel.append(p);continue;}
  const compact=panel.id==="home-operations";
  const controls=document.createElement("div");controls.className="operations-toolbar";
  const label=document.createElement("label");label.textContent="Responsable: ";
  const scope=document.createElement("select");scope.setAttribute("aria-label","Filtrar por responsable");
  for(const [v,t] of [["team","Todo el equipo"],["mine","Mis casos y sin asignar"]]){const option=document.createElement("option");option.value=v;option.textContent=t;scope.append(option);}
  scope.value=operationsScope;scope.onchange=()=>{operationsScope=scope.value;renderOperationsCenter();};label.append(scope);controls.append(label);
  if(!compact){const all=document.createElement("button");all.type="button";all.className="btn ghost";all.textContent="Mostrar todo";all.onclick=()=>{operationsFilter="all";renderOperationsCenter();};controls.append(all);}
  panel.append(controls);
  if(messengerUnavailable||conversationsLoadError){const warning=document.createElement("p");warning.className="small";warning.textContent="Consulta parcial: no se pudo leer uno de los canales. Actualiza el CRM; los recuentos pueden estar incompletos.";panel.append(warning);}
  const summary=document.createElement("div");summary.className="operations-metrics";
  for(const g of groups){const b=document.createElement("button");b.type="button";b.className="fly-mini-metric operations-metric";b.dataset.queue=g.key;b.dataset.empty=String(g.items.length===0);b.setAttribute("aria-pressed",String(!compact&&operationsFilter===g.key));const n=document.createElement("strong");n.textContent=String(g.items.length);const l=document.createElement("span");l.textContent=g.label;b.append(n,l);b.onclick=()=>{operationsFilter=g.key;if(compact)navigate("seguimientos");renderOperationsCenter();};summary.append(b);}
  panel.append(summary);
  if(compact||operationsFilter==="all"){
   const priorities=document.createElement("section");priorities.className="operations-priorities";
   const title=document.createElement("h3");title.textContent="Atender primero · hasta 6 pendientes";priorities.append(title);
   const items=operationsPriority(groups);
   if(!items.length){const p=document.createElement("p");p.className="small";p.textContent=messengerUnavailable||conversationsLoadError?"Consulta incompleta; actualiza antes de dar por terminados los pendientes.":"Sin pendientes prioritarios en los registros cargados.";priorities.append(p);}
   for(const item of items){const row=flyActionRow(item.row.label,item.label+" · "+item.row.description+" · "+fmt(item.row.when),()=>{
    operationsFilter=item.key;if(compact)navigate("seguimientos");renderOperationsCenter();
   },"Ver pendientes");row.dataset.queue=item.key;priorities.append(row);}
   panel.append(priorities);
  }
  if(compact)continue;
  const metrics=document.createElement("section");metrics.className="operations-andy";
  const mh=document.createElement("h3");mh.textContent="Actividad registrada de Andy";metrics.append(mh);
  const expl=document.createElement("p");expl.className="small";expl.textContent=messengerUnavailable?"Messenger no disponible; no se pueden calcular indicadores.":"Historial de las conversaciones cargadas; no representa un periodo ni una tasa de contratación. Las respuestas de Andy no acreditan datos del candidato.";metrics.append(expl);
  if(!messengerUnavailable){const grid=document.createElement("div");grid.className="operations-metrics";for(const [label,value] of operationsAndyMetrics(messengerContacts,operationsScope,user?.id)){const cell=document.createElement("div");cell.className="fly-mini-metric";const n=document.createElement("strong");n.textContent=String(value);const l=document.createElement("span");l.textContent=label;cell.append(n,l);grid.append(cell);}metrics.append(grid);}
  panel.append(metrics);
  const note=document.createElement("p");note.className="small";note.textContent="Las solicitudes y los datos detectados requieren revisión humana. Las entrevistas se identifican por las tareas registradas; los vencimientos tienen prioridad. No se generan citas ni llamadas automáticamente.";panel.append(note);
  for(const g of groups){
   if(operationsFilter!=="all"&&operationsFilter!==g.key)continue;
   const h=document.createElement("h3");h.className="operations-group-title";h.textContent=g.label+" · "+g.items.length;panel.append(h);
   if(!g.items.length){const p=document.createElement("p");p.className="small";p.textContent="Sin casos registrados en esta sección.";panel.append(p);continue;}
   for(const row of g.items){
    const action=()=>{
     if(row.kind==="messenger"){const x=messengerContacts.find(c=>c.id===row.id);if(x)openMessenger(x);}
     else if(row.kind==="internal"){navigate("conversaciones");void openConversation(row.id);}
     else if(row.kind==="candidate")openCandidate(row.id);
     else if(row.candidateId&&candidates.some(c=>c.id===row.candidateId))openCandidate(row.candidateId);
     else {agendaFilter="all";renderFollowups();$("followups")?.scrollIntoView({behavior:"smooth",block:"start"});}
    };
    panel.append(flyActionRow(row.label,row.description+" · "+fmt(row.when),action,row.kind==="messenger"||row.kind==="internal"?"Abrir chat":"Abrir expediente"));
   }
  }
 }
}

function messengerState(x){return ["closed","archived"].includes(x.status)?"closed":x.assigned_user_id?"human":"waiting";}
function openMessenger(x){location.href=new window.URL("../mensajes/?conversation="+encodeURIComponent(x.id),routeBase).href;}
function messengerCard(x,compact=false){
 const b=document.createElement("button");b.type="button";b.className=compact?"inbox-item":"pipeline-card";
 const name=document.createElement("b");name.textContent=x.display_name||"Contacto de Facebook";
 const channel=document.createElement("span");channel.className="small";channel.textContent="Facebook Messenger · "+(x.candidate_id?"Expediente vinculado":"Contacto preliminar");
 const date=document.createElement("span");date.className="small";date.textContent=fmt(x.last_message_at);
 const state=document.createElement("span");state.className="pill";state.textContent=conversationLabel(messengerState(x));
 b.append(name,channel,date,state);
 if(x.andy){const progress=document.createElement("span");progress.className="small";progress.textContent=x.andy.human_requested||x.andy.handoff_sent?"Andy derivó a revisión humana":x.andy.sent_count?"Andy · "+x.andy.sent_count+" respuestas enviadas":"Sin respuestas automáticas registradas";b.append(progress);}
 if(x.intake){const intake=document.createElement("span");intake.className="small";intake.textContent=x.intake.declined?"Revisar solicitud de no continuar":x.intake.call_requested?"Solicitó llamada · revisar":x.intake.needs_review?"Datos en conflicto · revisar":(x.intake.available_count||0)+"/"+(x.intake.field_count||5)+" datos declarados por revisar";b.append(intake);}
 if(compact&&x.last_message_preview){const preview=document.createElement("span");preview.className="small";preview.textContent=String(x.last_message_preview).slice(0,150);b.append(preview);}
 b.addEventListener("click",()=>openMessenger(x));return b;
}
const pipelineStages=["new","contacted","screening","interview","qualified","hired","rejected","archived"];
let pipelineQuery="",pipelineJob="",pipelineScope="all";
function preliminaryPipelineStage(x){
 if(x.intake?.declined)return "privacy";
 if(x.intake?.call_requested||x.andy?.human_requested||x.andy?.handoff_sent||x.assigned_user_id)return "human";
 if(x.intake?.needs_review||Number(x.intake?.available_count)>=3)return "review";
 if(Number(x.intake?.available_count)>0||Number(x.andy?.sent_count)>0)return "intake";
 return "fresh";
}
function pipelineMatches(name,job,query,filter){
 const normalize=v=>String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
 return (!filter||(filter==="__unassigned__"?!job:job===filter))&&(!query||normalize(name).includes(normalize(query.trim())));
}
let thayPipelineCache={actor:null,busy:false,rows:null,error:false};
async function readThayPipeline(force=false){
 const actor=user?.id;if(!canLoad||!actor)return;
 if(thayPipelineCache.actor!==actor)thayPipelineCache={actor,busy:false,rows:null,error:false};
 const state=thayPipelineCache;
 if(state.busy||!force&&(state.rows!==null||state.error))return;
 state.busy=true;
 let result;
 try{result=await db.rpc("cl360_thay_my_pipeline");}catch{result=null;}
 if(user?.id!==actor||state!==thayPipelineCache)return;
 state.busy=false;state.error=!!result?.error||!Array.isArray(result?.data);
 if(!state.error)state.rows=result.data;
 if(activeView==="pipeline")renderPipeline();
}
function makeThayPipeline(workflow,filtered){
 const el=(tag,copy,cls)=>{const n=document.createElement(tag);if(copy!=null)n.textContent=copy;if(cls)n.className=cls;return n;};
 const actor=user?.id, stateLabel={online:"Por tomar",taken:"Por contactar",contacted:"Contactado",scheduled:"Entrevista agendada",attended:"Asistió",no_show:"No asistió",hired:"Contratado",closed:"Cerrado sin avanzar"};
 const section=el("section",null,"pipeline-lane");section.setAttribute("aria-label","Flujo de THAY");
 const head=el("div",null,"pipeline-lane-head");
 const refresh=el("button","Actualizar","btn ghost");refresh.type="button";refresh.disabled=workflow.busy;
 refresh.onclick=()=>{void readThayPipeline(true);};
 head.append(el("h3","Mi flujo con THAY"),el("p","Una ficha por postulación. Tomar un caso no registra un contacto.","small"),refresh);section.append(head);
 const status=el("p",workflow.busy?"Consultando postulaciones…":workflow.error?"No pudimos verificar tus postulaciones. Actualiza para reintentar.":"", "small");status.setAttribute("role","status");section.append(status);
 const move=async(c,action,when,button)=>{
  if(!canLoad||user?.id!==actor||!button.isConnected)return;
  if(action==="contact"&&!confirm("¿Confirmas que ya contactaste a esta persona?"))return;
  if((action==="hire"||action==="close")&&!confirm(action==="hire"?"¿Confirmas que esta persona ya fue contratada?":"¿Cerrar este caso sin avanzar?"))return;
  const input=when?.value||"",date=input?new Date(input+"-06:00"):null;
  if(action==="schedule"&&(!date||!Number.isFinite(date.getTime())||date.getTime()<=Date.now())){
   status.textContent="Elige una fecha y hora futuras en horario de Guadalajara.";when?.focus();return;
  }
  button.disabled=true;
  try{
   const r=await db.rpc("cl360_thay_advance",{p_candidate:c.candidate_id,p_revision:c.revision,p_action:action,p_interview_at:date?.toISOString()??null});
   if(!canLoad||user?.id!==actor||!section.isConnected)return;
   if(r.error){status.textContent=r.error.code==="40001"?"La ficha cambió. Actualiza antes de continuar.":"No pudimos guardar el avance. Revisa la fecha, el estado o tus permisos.";return;}
   await readThayPipeline(true);
  }catch{if(section.isConnected)status.textContent="No pudimos confirmar el avance. Actualiza antes de repetirlo.";}
  finally{button.disabled=false;}
 };
 const addGroup=(heading,rows,note)=>{
  const group=el("div",null,"pipeline-column");
  const top=el("div",null,"pipeline-column-header");top.append(el("b",heading),el("span",workflow.error||!workflow.rows?"—":String(rows.length)));
  const list=el("div",null,"pipeline-column-list");group.append(top,list);
  list.append(el("p",note,"small"));
  if(!rows.length&&!workflow.error&&workflow.rows)list.append(el("p","Sin registros en esta vista.","pipeline-empty"));
  for(const c of rows){
   const card=el("article",null,"pipeline-card pipeline-compact-card");
   card.append(el("b",c.full_name),el("span",c.vacancy,"small"),el("span",stateLabel[c.flow_state]||"Por revisar","pill"));
   const open=el("button","Abrir ficha","btn ghost");open.type="button";open.onclick=()=>{if(user?.id===actor&&canLoad)openCandidate(c.candidate_id);};card.append(open);
   if(c.interview_at)card.append(el("span",new Date(c.interview_at).toLocaleString("es-MX",{timeZone:"America/Mexico_City",dateStyle:"medium",timeStyle:"short"})+" · Guadalajara","small"));
   const action=(key,label,dateInput=null)=>{const b=el("button",label,"btn ghost");b.type="button";b.onclick=()=>void move(c,key,dateInput,b);card.append(b);};
   const k=c.flow_state;
   if(k==="online")action("take","Tomar caso");
   if(k==="taken")action("contact","Marcar contactado");
   if(["contacted","scheduled","no_show"].includes(k)){
    const label=el("label",k==="scheduled"?"Nueva fecha · Guadalajara":"Fecha de entrevista · Guadalajara","small");
    const date=el("input",null,"field");date.type="datetime-local";label.append(date);card.append(label);
    action("schedule",k==="contacted"?"Agendar entrevista":"Reprogramar",date);
   }
   if(k==="scheduled"&&Date.parse(c.interview_at)<=Date.now()){action("attended","Asistió");action("no_show","No asistió");}
   else if(k==="scheduled")card.append(el("small","La asistencia se registra a partir de la hora de la entrevista."));
   if(k==="attended")action("hire","Confirmar contratación");
   if(!["online","hired","closed"].includes(k))action("close","Cerrar sin avanzar");
   list.append(card);
  }
  return group;
 };
 const board=el("div",null,"pipeline-board pipeline-lane-board");
 board.append(addGroup("Contacto en línea",filtered.filter(c=>c.flow_state==="online"),"Postulaciones autorizadas entregadas por THAY y pendientes de tomar."),
 addGroup("Seguimiento de reclutador",filtered.filter(c=>c.flow_state!=="online"),"Gestiona contacto, entrevista, asistencia y contratación sin volver a capturar."));
 section.append(board);return section;
}
function renderPipeline(){
 const board=$("pipeline-board");if(!board)return;
 const priorScroll=Object.fromEntries(Array.from(board.querySelectorAll("[data-pipeline-lane]"),el=>[el.dataset.pipelineLane,el.scrollLeft]));
 const priorColumnScroll=Object.fromEntries(Array.from(board.querySelectorAll("[data-pipeline-column]"),el=>[el.dataset.pipelineColumn,el.scrollTop]));
 board.replaceChildren();board.classList.add("pipeline-v2");
 if(activeView==="pipeline")void readThayPipeline();
 const workflow=thayPipelineCache.actor===user?.id?thayPipelineCache:{actor:null,busy:false,rows:null,error:false};
 const trackedIds=new Set((workflow.rows||[]).map(x=>x.candidate_id));
 let toolbar=$("pipeline-toolbar-v2");
 if(!toolbar){
  toolbar=document.createElement("div");toolbar.id="pipeline-toolbar-v2";toolbar.className="pipeline-toolbar-v2";
  const search=document.createElement("input");search.type="search";search.className="field";search.placeholder="Buscar por nombre";search.setAttribute("aria-label","Buscar en el Pipeline");search.id="pipeline-query-v2";
  search.oninput=()=>{pipelineQuery=search.value;renderPipeline();};
  const vacancy=document.createElement("select");vacancy.className="field";vacancy.id="pipeline-job-v2";vacancy.setAttribute("aria-label","Filtrar por vacante");vacancy.onchange=()=>{pipelineJob=vacancy.value;renderPipeline();};
  const scope=document.createElement("select");scope.className="field";scope.id="pipeline-scope-v2";scope.setAttribute("aria-label","Tipo de registro");
  for(const [value,label] of [["all","Todos los registros"],["messenger","Solo contactos Messenger"],["formal","Solo postulaciones"]]){const o=document.createElement("option");o.value=value;o.textContent=label;scope.append(o);}
  scope.onchange=()=>{pipelineScope=scope.value;renderPipeline();};
  const reset=document.createElement("button");reset.type="button";reset.className="btn ghost";reset.textContent="Limpiar filtros";reset.onclick=()=>{pipelineQuery="";pipelineJob="";pipelineScope="all";search.value="";scope.value="all";renderPipeline();};
  toolbar.append(search,vacancy,scope,reset);board.before(toolbar);
 }
 const vacancy=$("pipeline-job-v2");vacancy.replaceChildren();
 const pending=messengerContacts.filter(x=>!x.candidate_id&&messengerState(x)!=="closed");
 const jobIds=new Set([...jobs.map(j=>j.slug),...candidates.map(c=>c.job_slug),...pending.map(x=>x.andy?.job_slug)].filter(Boolean));
 for(const [value,label] of [["","Todas las vacantes"],["__unassigned__","Sin vacante confirmada"],...Array.from(jobIds).map(id=>[id,title(id)])]){const o=document.createElement("option");o.value=value;o.textContent=label;vacancy.append(o);}
 if(pipelineJob&&!Array.from(vacancy.options).some(o=>o.value===pipelineJob))pipelineJob="";
 vacancy.value=pipelineJob;$("pipeline-query-v2").value=pipelineQuery;$("pipeline-scope-v2").value=pipelineScope;
 const preliminary=pending.filter(x=>pipelineMatches(x.display_name||"Contacto de Facebook",x.andy?.job_slug,pipelineQuery,pipelineJob));
 const byId=new Map(candidates.map(c=>[c.id,c]));
 const formal=candidates.filter(c=>!trackedIds.has(c.id)&&pipelineMatches(c.full_name,c.job_slug,pipelineQuery,pipelineJob));
 if(pipelineScope!=="messenger")board.append(makeThayPipeline(workflow,(workflow.rows||[]).filter(c=>pipelineMatches(c.full_name,byId.get(c.candidate_id)?.job_slug,pipelineQuery,pipelineJob))));
 const lane=(key,label,description,count)=>{
  const section=document.createElement("section");section.className="pipeline-lane";
  const head=document.createElement("div");head.className="pipeline-lane-head";
  const h=document.createElement("h3");h.textContent=label+" · "+count;const p=document.createElement("p");p.className="small";p.textContent=description;head.append(h,p);
  const row=document.createElement("div");row.className="pipeline-board pipeline-lane-board";row.dataset.pipelineLane=key;row.setAttribute("aria-label",label);section.append(head,row);board.append(section);return row;
 };
 const column=(row,key,label,items,card,unknown=false)=>{
  const col=document.createElement("section");col.className="pipeline-column";col.dataset.pipelineStage=key;
  const head=document.createElement("div");head.className="pipeline-column-header";
  const h=document.createElement("b");h.textContent=label;const n=document.createElement("span");n.textContent=unknown?"—":String(items.length);head.append(h,n);
  const list=document.createElement("div");list.className="pipeline-column-list";list.dataset.pipelineColumn=key;list.tabIndex=0;list.setAttribute("aria-label",label);
  if(!items.length){const p=document.createElement("p");p.className="pipeline-empty";p.textContent=unknown?"Consulta no disponible":"Sin registros";list.append(p);}
  items.forEach(x=>list.append(card(x)));col.append(head,list);row.append(col);list.scrollTop=priorColumnScroll[key]||0;
 };
 if(pipelineScope!=="formal"){
  const row=lane("messenger","Contactos Messenger","Contactos preliminares; no son postulaciones confirmadas. Los grupos describen atención, no idoneidad laboral.",messengerUnavailable?"—":preliminary.length);
  for(const [key,label] of [["fresh","Nuevos contactos"],["intake","Preentrevista en curso"],["review","Expedientes por revisar"],["human","Atención humana"],["privacy","No contacto · revisión"]]){
   column(row,"m-"+key,label,preliminary.filter(x=>preliminaryPipelineStage(x)===key),x=>{
    const card=messengerCard(x);card.classList.add("pipeline-compact-card");
    if(x.intake&&!x.intake.declined){const total=Math.max(1,Number(x.intake.field_count)||5),n=Math.min(total,Math.max(0,Number(x.intake.available_count)||0));const progress=document.createElement("progress");progress.className="pipeline-evidence";progress.max=total;progress.value=n;progress.setAttribute("aria-label","Datos declarados: "+n+" de "+total);card.append(progress);}
    if(x.andy?.job_slug){const job=document.createElement("span");job.className="small";job.textContent="Vacante: "+title(x.andy.job_slug);card.append(job);}
    return card;
   },messengerUnavailable);
  }
  row.scrollLeft=priorScroll.messenger||0;
 }
 if(pipelineScope!=="messenger"){
  const row=lane("formal","Postulaciones confirmadas","Etapas registradas por el equipo. Abre el expediente para modificar su etapa; no hay descartes automáticos.",formal.length);
  pipelineStages.forEach(stage=>column(row,"c-"+stage,stageNames[stage]||stage,formal.filter(c=>c.stage===stage),c=>{
   const b=document.createElement("button");b.type="button";b.className="pipeline-card pipeline-compact-card";
   const name=document.createElement("b");name.textContent=c.full_name;
   const job=document.createElement("span");job.className="small";job.textContent=title(c.job_slug);
   const when=document.createElement("span");when.className="small";when.textContent="Registrado: "+fmt(c.created_at);
   const tag=document.createElement("span");tag.className="pill";tag.textContent=c.screening_data?.availability==="si"?"Turno declarado compatible":c.screening_data?.availability==="no"?"Revisión de horario":"Disponibilidad por confirmar";
   b.append(name,job,when,tag);b.addEventListener("click",()=>openCandidate(c.id));return b;
  }));row.scrollLeft=priorScroll.formal||0;
 }
}
function waContact(phone){const digits=String(phone||"").replace(/\D/g,"");return digits.length===10?"52"+digits:digits;}
function conversationLabel(s){return({waiting:"Pendiente",bot:"Asistente virtual",human:"Tomada por humano",closed:"Cerrada"})[s]||s;}
function conversationCandidate(t){return candidates.find(c=>c.id===t.candidate_id);}
async function loadConversations(){
 if(!canLoad)return;
 if(activeView==="conversaciones")void gcLegacyInbox.load();
 const actor=user?.id;
 const [internal,external]=await Promise.all([
  db.from("cl360_conversations").select("id,candidate_id,status,handler_id,taken_at,last_message_at,created_at,live_chat_enabled").eq("workspace_id",WS).order("last_message_at",{ascending:false}).limit(300),
  db.rpc("cl360_messenger_pipeline")
 ]);
 if(!canLoad||user?.id!==actor)return;
 conversationsLoadError=!!internal.error||!Array.isArray(internal.data);threads=conversationsLoadError?[]:internal.data;
 messengerUnavailable=!!external.error||!Array.isArray(external.data);messengerContacts=messengerUnavailable?[]:external.data;operationsLoaded=true;
 if(!messengerUnavailable)window.CL360Sound?.observe(messengerContacts,actor);
 const linked=new Set(messengerContacts.map(x=>x.candidate_id).filter(Boolean));
 $("nav-inbox-count").textContent=threads.filter(t=>t.status==="waiting"&&(!linked.has(t.candidate_id)||t.live_chat_enabled)).length+messengerContacts.filter(x=>messengerState(x)==="waiting").length;
 renderHome();renderInbox();renderFlyAgents();renderPipeline();if(activeView==="marketing")renderRecruitmentConversion();renderCrmAlerts();maybeNotifyOverdue();
}
function renderInbox(){
 const list=$("inbox-threads");
 const filter=$("inbox-filter").value;
 const linked=new Set(messengerContacts.map(x=>x.candidate_id).filter(Boolean));
 const matched=threads.filter(t=>(filter==="all"||t.status===filter)&&(!linked.has(t.candidate_id)||t.live_chat_enabled));
 const external=messengerContacts.filter(x=>filter==="all"||messengerState(x)===filter);
 list.replaceChildren();
 if(conversationsLoadError||messengerUnavailable){const warning=document.createElement("p");warning.className="empty";warning.textContent="No pudimos cargar uno de los canales. Intenta actualizar.";list.append(warning);}
 if(!matched.length&&!external.length&&!conversationsLoadError&&!messengerUnavailable){list.innerHTML='<p class="empty">No hay conversaciones en esta sección todavía.</p>';return;}
 external.forEach(x=>list.append(messengerCard(x,true)));
 matched.forEach(t=>{
  const c=conversationCandidate(t);
  const button=document.createElement("button");button.type="button";
  button.className="inbox-item"+(activeConversationId===t.id?" active":"");
  const heading=document.createElement("div");heading.className="inbox-name";
  const name=document.createElement("span");name.textContent=c?.full_name||"Candidato";
  const when=document.createElement("small");when.className="small";when.textContent=fmt(t.last_message_at);
  heading.append(name,when);
  const job=document.createElement("span");job.className="small";job.textContent=c?title(c.job_slug):"Postulación";
  const state=document.createElement("span");state.className="pill";state.textContent=conversationLabel(t.status);
  button.append(heading,job,state);
  button.addEventListener("click",()=>openConversation(t.id));
  list.append(button);
 });
}
async function openConversation(id){
 gcLegacyInbox.showLegacy();
 activeConversationId=id;
 renderInbox();
 const current=threads.find(t=>t.id===id);
 if(!current)return;
 const c=conversationCandidate(current);
 const panel=$("chat-pane");
 panel.innerHTML='<div class="loading">Cargando historial interno…</div>';
 const {data,error}=await db.from("cl360_chat_messages")
  .select("id,source,visibility,body,sender_id,created_at")
  .eq("workspace_id",WS).eq("conversation_id",id).order("created_at",{ascending:true}).limit(150);
 if(activeConversationId!==id)return;
 if(error){panel.innerHTML='<p class="empty">No pudimos consultar el historial. Vuelve a intentar.</p>';return;}
 messages=data||[];
 const header=document.createElement("div");header.className="chat-header";
 const info=document.createElement("div");
 const name=document.createElement("h3");name.textContent=c?.full_name||"Candidato";
 const subtitle=document.createElement("p");subtitle.className="small";
 subtitle.textContent=(c?title(c.job_slug)+" · "+c.phone:"Postulación")+" · "+conversationLabel(current.status);
 info.append(name,subtitle);
 const actions=document.createElement("div");actions.className="chat-actions";
 const take=(txt,action,variant="ghost")=>{
  const btn=document.createElement("button");btn.className="btn "+variant;btn.type="button";btn.textContent=txt;
  btn.addEventListener("click",()=>changeConversationStatus(id,action));actions.append(btn);
 };
 if(current.status==="human"&&current.handler_id===user?.id)take("Dejar pendiente","release","ghost");
 if(current.status!=="human"&&current.status!=="closed")take("Tomar conversación","take","yellow");
 if(current.status==="closed")take("Reabrir","reopen","ghost");
 if(current.status!=="closed")take("Cerrar caso","close","ghost");
 if(c?.phone){
  const wa=document.createElement("a");wa.className="btn yellow";
  wa.target="_blank";wa.rel="noopener noreferrer";
  wa.href="https://wa.me/"+waContact(c.phone)+"?text="+encodeURIComponent("Hola, soy del equipo de Conexión Laboral 360. Revisamos tu postulación para "+title(c.job_slug)+" y nos gustaría continuar tu proceso.");
  wa.textContent="Pasar a WhatsApp ↗";actions.append(wa);
 }
 header.append(info,actions);
 const timeline=document.createElement("div");timeline.className="chat-timeline";timeline.id="internal-timeline";
 if(!messages.length)timeline.innerHTML='<p class="empty">Aún no hay notas ni mensajes de seguimiento registrados.</p>';
 else messages.forEach(m=>{
  const box=document.createElement("div");box.className="message "+m.source;
  const label=document.createElement("b");label.textContent=m.source==="staff"?"Nota del equipo":m.source==="candidate"?"Candidato":m.source==="fly"?"Andy":"Sistema";
  const body=document.createElement("div");body.textContent=m.body;
  const date=document.createElement("small");date.textContent=fmt(m.created_at);
  box.append(label,body,date);timeline.append(box);
 });
 const mini=document.createElement("div");mini.className="candidate-mini";
 const summary=document.createElement("div");const label=document.createElement("strong");label.textContent="Expediente";
 const desc=document.createElement("span");desc.textContent=" "+(c?.screening_data?.preferred_zone||"Zona por confirmar");
 summary.append(label,desc);
 const open=document.createElement("button");open.type="button";open.className="mini-btn";open.textContent="Ver candidato →";
 open.addEventListener("click",()=>{if(c)openCandidate(c.id);});
 mini.append(summary,open);
 const form=document.createElement("form");form.className="message-form";
 const field=document.createElement("textarea");field.className="field";field.maxLength=1500;field.required=true;field.placeholder="Escribe una nota interna de seguimiento. No se envía al candidato.";field.setAttribute("aria-label","Nota interna");
 const footer=document.createElement("div");footer.className="chat-actions";
 const add=document.createElement("button");add.className="btn";add.type="submit";add.textContent="Guardar nota interna";
 const hint=document.createElement("span");hint.className="small";hint.textContent="Visible solo para el equipo del CRM";
 footer.append(add,hint);form.append(field,footer);
 form.addEventListener("submit",async(e)=>{
  e.preventDefault();
  const body=field.value.trim();if(!body)return;
  add.disabled=true;
  const {error}=await db.from("cl360_chat_messages").insert({workspace_id:WS,conversation_id:id,source:"staff",visibility:"internal",sender_id:user.id,body});
  add.disabled=false;if(error)return err(error);
  field.value="";await openConversation(id);
 });
 const handoff=document.createElement("section");handoff.className="wa-handoff";
 const htitle=document.createElement("strong");htitle.textContent="Responder personalmente";
 handoff.append(htitle);
 const note=document.createElement("p");note.className="small";
 const isOwner=current.status==="human"&&current.handler_id===user?.id;
 if(current.status==="human"&&!isOwner)note.textContent="Este caso está tomado por otra persona del equipo.";
 else if(!isOwner)note.textContent="Primero pulsa «Tomar conversación» para detener las respuestas de Andy en esta conversación vinculada.";
 else if(!c?.phone)note.textContent="No hay teléfono registrado para abrir el chat de WhatsApp.";
 else note.textContent="Escribe una respuesta, abre WhatsApp y pulsa Enviar allí. El CRM no envía mensajes automáticamente y no puede confirmar su entrega.";
 handoff.append(note);
 if(isOwner&&c?.phone){
  const area=document.createElement("textarea");area.className="field";area.rows=3;area.maxLength=1000;
  area.placeholder="Hola, soy Astrid de Conexión Laboral 360…";
  area.setAttribute("aria-label","Respuesta para enviar por WhatsApp");
  const waLink=document.createElement("a");waLink.className="btn yellow";waLink.textContent="Abrir respuesta en WhatsApp ↗";waLink.target="_blank";waLink.rel="noopener noreferrer";
  waLink.setAttribute("aria-disabled","true");waLink.classList.add("disabled-link");
  const copy=document.createElement("button");copy.type="button";copy.className="btn ghost";copy.textContent="Copiar respuesta";copy.disabled=true;
  const buttons=document.createElement("div");buttons.className="chat-actions";buttons.append(waLink,copy);
  const status=document.createElement("small");status.className="small";status.setAttribute("role","status");
  const sync=()=>{
   const value=area.value.trim();
   copy.disabled=!value;
   if(value){waLink.href="https://wa.me/"+waContact(c.phone)+"?text="+encodeURIComponent(value);waLink.classList.remove("disabled-link");waLink.setAttribute("aria-disabled","false");}
   else{waLink.removeAttribute("href");waLink.classList.add("disabled-link");waLink.setAttribute("aria-disabled","true");}
  };
  area.addEventListener("input",sync);
  copy.addEventListener("click",async()=>{
   try{await navigator.clipboard.writeText(area.value.trim());status.textContent="Respuesta copiada (todavía no enviada).";}
   catch{status.textContent="No se pudo copiar; selecciona el texto manualmente.";}
  });
  handoff.append(area,buttons,status);
 }
 panel.replaceChildren(header,timeline,mini,handoff,form);
 timeline.scrollTop=timeline.scrollHeight;
}
async function changeConversationStatus(id,action){
 const {error}=await db.rpc("cl360_take_conversation",{p_conversation:id,p_action:action});
 if(error){err(error);return;}
 await loadConversations();
 await openConversation(id);
}

setupCrmInstall();
alertTimer=window.setInterval(async()=>{if(!canLoad||document.hidden)return;await pollDueTasks();await loadConversations();await pollExecutiveNotifications();},60000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&canLoad){void pollDueTasks();void loadConversations();}});
void googleAuth?.check();
async function maybeShowAccountSelector(){
 const url=new window.URL(location.href);
 if(url.pathname!=="/crm/"||url.search!=="?elegir=1"||url.hash)return false;
 authScreen(true);
 $("login-error").textContent="Elige la cuenta de Google con la que tienes acceso a tu espacio.";
 const button=$("use-current-account");
 if(button&&db){
  try{
   const {data,error}=await db.auth.getUser();
   if(!error&&data?.user?.id){
    button.hidden=false;
    button.onclick=()=>location.replace(new window.URL("/crm/",location.origin).href);
   }
  }catch{/* The user can always select an account or use their password. */}
 }
 return true;
}
(async()=>{if(await maybeShowAccountSelector())return;const oauthReturn=await googleAuth?.finish();if(oauthReturn==='trial'||oauthReturn==='recruiter'||oauthReturn==='commercial')return;await checkAuth();})().catch(error=>{$("login-error").textContent="Error de conexión. Actualiza la página.";console.error(error?.message||"Error");});
})();
