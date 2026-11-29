/* Conexión Laboral 360 · estadísticas reales de reclutamiento.
   No mezcla conversaciones preliminares con postulaciones confirmadas. */
(function(){
"use strict";
const stageLabels={new:"Sin contactar",contacted:"Contactado",screening:"En filtrado",interview:"En entrevista",qualified:"Calificado",hired:"Contratado",rejected:"No seleccionado",archived:"Archivado"};
let period="30";
let current=null;
let lastDetail=null;
const byId=id=>document.getElementById(id);
const parseDate=value=>{const t=Date.parse(value||"");return Number.isFinite(t)?t:null;};
const unique=rows=>[...new Map((rows||[]).filter(x=>x&&x.id).map(x=>[x.id,x])).values()];
const within=(value,start,now)=>{const t=parseDate(value);return t!==null&&t<=now&&(start===null||t>=start);};
const labelSource=c=>{
 const ch=String(c.screening_data?.source_channel||"").toLowerCase();
 if(ch==="facebook_messenger")return "Messenger · expediente confirmado";
 const source=String(c.source||"").trim().toLowerCase();
 if(!source)return "Sin origen registrado";
 if(source==="facebook"||source==="meta")return "Facebook · origen registrado";
 if(source==="whatsapp")return "WhatsApp · origen registrado";
 if(source==="web"||source==="website"||source==="landing")return "Sitio web";
 if(source==="manual"||source==="human")return "Captura manual";
 return "Otro origen registrado";
};
function snapshot(people,external,allJobs,tasks,range,now){
 const days=range==="all"?null:Number(range);
 const today=new Date(now);today.setHours(0,0,0,0);
 const start=days===null?null:today.getTime()-(days-1)*86400000;
 const registered=unique(people);
 const chats=unique(external);
 const cohort=registered.filter(c=>start===null||within(c.created_at,start,now));
 const activeChats=chats.filter(x=>within(x.last_message_at,start,now));
 const contacts=registered.filter(c=>within(c.last_contact_at,start,now));
 const stageCounts=Object.fromEntries(Object.keys(stageLabels).map(stage=>[stage,cohort.filter(c=>c.stage===stage).length]));
 const sources=new Map();
 for(const c of cohort){const k=labelSource(c);sources.set(k,(sources.get(k)||0)+1);}
 const vacancies=new Map();
 for(const j of allJobs||[]){if(j&&j.slug)vacancies.set(j.slug,{slug:j.slug,name:j.title||j.slug,active:j.status==="active",count:0});}
 for(const c of cohort){const k=c.job_slug||"";if(!vacancies.has(k))vacancies.set(k,{slug:k,name:k?"Vacante sin catálogo · "+k:"Sin vacante asignada",active:false,count:0});vacancies.get(k).count++;}
 const dated=cohort.filter(c=>parseDate(c.created_at)!==null);
 const startOfDay=t=>{const d=new Date(t);d.setHours(0,0,0,0);return d.getTime();};
 const formatDay=t=>new Date(t).toLocaleDateString("es-MX",{day:"numeric",month:"short"});
 let trend=[];
 if(days!==null){
  const step=days===7?1:days===30?5:7;
  const first=startOfDay(now)-(days-1)*86400000;
  for(let n=0;n<days;n+=step){
   const a=first+n*86400000,b=Math.min(first+(n+step)*86400000,now+1);
   trend.push({label:step===1?formatDay(a):formatDay(a)+"–"+formatDay(b-1),count:dated.filter(c=>{const t=parseDate(c.created_at);return t>=a&&t<b;}).length});
  }
 }else{
  const months=new Map();
  for(const c of dated){const d=new Date(c.created_at);const k=d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0");months.set(k,(months.get(k)||0)+1);}
  trend=[...months].sort(([a],[b])=>a.localeCompare(b)).map(([key,count])=>({label:new Date(key+"-01T12:00:00").toLocaleDateString("es-MX",{month:"short",year:"2-digit"}),count}));
 }
 const overdue=(tasks||[]).filter(t=>t.status==="pending"&&parseDate(t.due_at)!==null&&parseDate(t.due_at)<now);
 return {
  cohort,activeChats,contacts,chats,registered,stageCounts,trend,overdue,
  vacancies:[...vacancies.values()].sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,"es")),
  sources:[...sources].sort((a,b)=>b[1]-a[1]),
  hired:stageCounts.hired||0,
  jobsActive:(allJobs||[]).filter(j=>j.status==="active").length,
  withoutDate:cohort.length-dated.length,
  validPeriod:days===null||[7,30,90].includes(days),
  linked:chats.filter(c=>c.candidate_id).length,
  withAttribution:cohort.filter(c=>c.campaign_attribution&&typeof c.campaign_attribution==="object"&&Object.keys(c.campaign_attribution).length).length
 };
}
function node(tag,cls,text){
 const el=document.createElement(tag);
 if(cls)el.className=cls;
 if(text!==undefined&&text!==null)el.textContent=String(text);
 return el;
}
function empty(container,message){container.replaceChildren(node("p","analytics-empty",message));}
function evidence(title,items,type,sourceNote){
 lastDetail={title,items,type,sourceNote};
 const box=byId("analytics-evidence");if(!box)return; const pane=box.closest(".analytics-evidence");if(pane){pane.classList.add("v3-evidence-open");pane.scrollIntoView({block:"nearest",behavior:"smooth"});}
 box.replaceChildren();
 const top=node("div","analytics-evidence-title");
 top.append(node("h3","",title),node("small","",items.length+" registros en los datos cargados"));
 const close=node("button","btn ghost","Cerrar detalle");close.type="button";close.onclick=()=>{pane?.classList.remove("v3-evidence-open");lastDetail=null;};top.append(close);box.append(top,node("p","analytics-caption",sourceNote));
 if(!items.length){box.append(node("p","analytics-empty","No hay registros que coincidan."));return;}
 const grid=node("div","analytics-evidence-grid");
 for(const item of items.slice(0,16)){
  const b=node("button","analytics-person");
  b.type="button";
  if(type==="messenger"){
   b.append(node("strong","",item.display_name||"Contacto de Facebook"),node("span","", "Última actividad: "+dateLabel(item.last_message_at)));
   b.onclick=()=>current.openMessenger(item);
  }else if(type==="tasks"){
   b.append(node("strong","",item.title||"Seguimiento"),node("span","", "Vence: "+dateLabel(item.due_at)));
   b.onclick=()=>current.navigate("seguimientos");
  }else{
   b.append(node("strong","",item.full_name||"Sin nombre"),node("span","",(current.title(item.job_slug)||"Sin vacante")+" · "+(stageLabels[item.stage]||item.stage||"Sin etapa")));
   b.onclick=()=>current.openCandidate(item.id);
  }
  grid.append(b);
 }
 box.append(grid);
 if(items.length>16)box.append(node("p","analytics-caption","Se muestran 16 de "+items.length+". Para consultar la lista completa, abre la sección correspondiente."));
}
function dateLabel(value){
 const d=parseDate(value);return d===null?"Fecha no disponible":new Date(d).toLocaleString("es-MX",{dateStyle:"medium",timeStyle:"short"});
}
function metric(box,label,value,detail,items,type,note){
 const b=node("button","analytics-kpi");
 b.type="button";b.setAttribute("aria-label",label+": "+value+". Consultar registros");
 b.append(node("span","analytics-kpi-title",label),node("strong","analytics-kpi-value",value),node("span","analytics-kpi-detail",detail));
 b.onclick=()=>evidence(label,items,type,note);
 box.append(b);
}
function horizontal(target,rows,maxValue,type,note){
 target.replaceChildren();
 if(!rows.length){empty(target,"Aún no hay datos para este periodo.");return;}
 const max=Math.max(1,maxValue||0);
 for(const item of rows){
  const bar=node("button","analytics-hbar");
  bar.type="button";
  const top=node("span","analytics-hbar-head");
  top.append(node("span","",item.label),node("strong","",item.count));
  const track=node("span","analytics-track");
  const fill=node("span","analytics-fill");
  fill.style.width=(item.count/max*100)+"%";track.append(fill);bar.append(top,track);
  bar.onclick=()=>evidence(item.label,item.items,type,note);
  target.append(bar);
 }
}

function messengerSummary(rows,people,tasks){
 const chats=unique(rows), linked=chats.filter(x=>x.candidate_id), ids=new Set(linked.map(x=>x.candidate_id));
 const candidates=unique(people).filter(c=>ids.has(c.id));
 const waiting=chats.filter(x=>!["closed","archived"].includes(x.status)&&!x.assigned_user_id);
 const assigned=chats.filter(x=>!["closed","archived"].includes(x.status)&&x.assigned_user_id);
 const closed=chats.filter(x=>["closed","archived"].includes(x.status));
 const answered=chats.filter(x=>Number(x.andy?.sent_count)>0);
 const handoffs=chats.filter(x=>!["closed","archived"].includes(x.status)&&!x.intake?.declined&&(x.andy?.human_requested||x.andy?.handoff_sent));
 const calls=chats.filter(x=>!["closed","archived"].includes(x.status)&&!x.intake?.declined&&x.intake?.call_requested);
 const interviewIds=new Set((tasks||[]).filter(t=>t.status==="pending"&&/\bentrevistas?\b/i.test(t.title||"")).map(t=>t.candidate_id));
 return {chats,linked,candidates,waiting,assigned,closed,answered,handoffs,calls,interviews:candidates.filter(c=>interviewIds.has(c.id)),hired:candidates.filter(c=>c.stage==="hired"),missing:ids.size-candidates.length,replies:chats.reduce((n,x)=>n+Math.max(0,Number(x.andy?.sent_count)||0),0)};
}
function panelV3(layout,id,title,caption){
 let p=byId(id);if(p)return p;
 p=node("section","analytics-panel v3-panel");p.id=id;
 p.append(node("h3","",title),node("p","analytics-caption",caption));
 const body=node("div","v3-body");body.id=id+"-body";p.append(body);layout.append(p);return p;
}
function v3Render(data,props,ready,label){
 const layout=document.querySelector("#analytics-console .analytics-layout");if(!layout)return;
 const m=messengerSummary(data.activeChats,data.registered,props.tasks);
 const conversion=panelV3(layout,"v3-conversion","Vinculación de Messenger","Conversaciones con actividad en el periodo; resultados actuales de expedientes vinculados.").querySelector(".v3-body");
 const andy=panelV3(layout,"v3-andy","Andy · inteligencia de reclutamiento","Actividad acumulada registrada en las conversaciones del periodo, no respuestas enviadas durante el periodo.").querySelector(".v3-body");
 const activity=panelV3(layout,"v3-messenger","Estado de conversaciones Messenger","Último mensaje en el periodo seleccionado; estado actual de cada conversación.").querySelector(".v3-body");
 for(const box of [conversion,andy,activity])box.replaceChildren();
 if(!ready){for(const box of [conversion,andy,activity])empty(box,"Messenger no disponible o consultando.");return;}
 const rate=node("div","v3-rate");rate.append(node("strong","",m.chats.length?new Intl.NumberFormat("es-MX",{style:"percent",maximumFractionDigits:1}).format(m.linked.length/m.chats.length):"—"),node("span","","Conversaciones vinculadas a expediente"));conversion.append(rate);
 const rows=node("div","v3-conversion-rows");conversion.append(rows);
 horizontal(rows,[{label:"Conversaciones",count:m.chats.length,items:m.chats},{label:"Con expediente vinculado",count:m.linked.length,items:m.linked}],m.chats.length,"messenger","Fuente: conversaciones Messenger con actividad en el periodo. No son personas únicas.");
 const outcomes=node("div","v3-outcomes");conversion.append(outcomes);
 for(const [label,items] of [["Expedientes únicos cargados",m.candidates],["Entrevistas pendientes",m.interviews],["En etapa Contratado",m.hired]]){
 const b=node("button","v3-outcome");b.type="button";b.append(node("span","",label),node("strong","",m.missing?"—":items.length));b.disabled=!!m.missing;b.onclick=()=>evidence(label,items,"candidate","Estado actual de expedientes vinculados únicos; no prueba una secuencia histórica.");outcomes.append(b);}
 if(m.missing)conversion.append(node("p","analytics-caption","Faltan "+m.missing+" expedientes vinculados en la consulta."));
 const ag=node("div","v3-andy-grid");andy.append(ag);
 for(const [name,value,items] of [["Con respuesta de Andy",m.answered.length,m.answered],["Respuestas registradas",m.replies,m.answered],["Derivaciones sin solicitud de llamada",m.handoffs.filter(x=>!x.intake?.call_requested).length,m.handoffs.filter(x=>!x.intake?.call_requested)],["Solicitudes de llamada",m.calls.length,m.calls]]){
 const b=node("button","v3-andy-stat");b.type="button";b.append(node("strong","",value),node("span","",name));b.onclick=()=>evidence(name,items,"messenger","Evidencia acumulada de conversaciones con actividad en el periodo; las respuestas son mensajes, no personas.");ag.append(b);}
 andy.append(node("p","analytics-caption","Tiempo promedio de respuesta: no disponible sin eventos fechados suficientes."));
 const donut=node("div","v3-donut");const total=m.chats.length;
 const a=total?100*m.assigned.length/total:0,w=total?100*m.waiting.length/total:0;
 donut.style.background=total?"conic-gradient(#a66c16 0 "+a+"%,#087e84 "+a+"% "+(a+w)+"%,#64748b "+(a+w)+"% 100%)":"#e3ebf2";
 const center=node("div","v3-donut-center");center.append(node("strong","",total),node("span","","Conversaciones"));donut.append(center);
 const legend=node("div","v3-legend");for(const [name,items,color] of [["Asignadas",m.assigned,"#a66c16"],["Sin asignar",m.waiting,"#087e84"],["Cerradas",m.closed,"#64748b"]]){const b=node("button","v3-legend-row");b.type="button";const dot=node("i","");dot.style.background=color;b.append(dot,node("span","",name),node("strong","",items.length));b.onclick=()=>evidence(name,items,"messenger","Estado actual de las conversaciones del periodo.");legend.append(b);}
 const wrap=node("div","v3-donut-wrap");wrap.append(donut,legend);activity.append(wrap);
 const v=byId("analytics-vacancies");if(v){
  v.replaceChildren();const table=node("table","v3-vacancy-table"),head=node("thead",""),tr=node("tr","");
  for(const h of ["Vacante","Altas","Contratados"])tr.append(node("th","",h));head.append(tr);table.append(head);const body=node("tbody","");
  for(const j of data.vacancies){const items=data.cohort.filter(c=>(c.job_slug||"")===j.slug),row=node("tr",""),td=node("td",""),b=node("button","v3-vacancy-name",j.name);b.type="button";b.onclick=()=>evidence(j.name,items,"candidate","Postulaciones de la vacante en el periodo.");td.append(b,node("small","",j.active?"Activa":"No activa / sin catálogo"));row.append(td,node("td","",items.length),node("td","",items.filter(c=>c.stage==="hired").length));body.append(row);}
  table.append(body);v.append(table);
 }
}


function renderV4(data,props,ready){
 const section=byId("analytics-console"),layout=section?.querySelector(".analytics-layout");if(!layout)return;
 const m=messengerSummary(data.activeChats,data.registered,props.tasks);
 const diagnostic=panelV3(layout,"v4-diagnostic","Andy Executive · diagnóstico operativo","Lectura automática de los registros cargados; no decide sobre candidatos.");
 const body=diagnostic.querySelector(".v3-body");body.replaceChildren();
 const signal=(tone,title,description,items,type)=>{const b=node("button","v4-signal");b.type="button";b.dataset.tone=tone;b.append(node("strong","",title),node("span","",description));b.onclick=()=>evidence(title,items,type,description);body.append(b);};
 if(!ready)empty(body,"Messenger no disponible; no se emite diagnóstico de ese canal.");
 else{
  const unlinked=m.chats.filter(x=>!x.candidate_id);
  signal("green",m.answered.length+" de "+m.chats.length+" conversaciones con respuesta de Andy","Respuesta registrada, no garantía de atención completa.",m.answered,"messenger");
  signal(unlinked.length?"amber":"green",unlinked.length+" conversaciones sin expediente vinculado","Revisar interés, consentimiento y datos antes de registrar.",unlinked,"messenger");
  signal(m.waiting.length?"amber":"green",m.waiting.length+" conversaciones sin asignar","Estado actual; no equivale a la cola operativa de atención.",m.waiting,"messenger");
  const handoffs=m.handoffs.filter(x=>!x.intake?.call_requested);
  signal(handoffs.length?"purple":"green",handoffs.length+" derivaciones sin solicitud de llamada","La cola operativa prioriza llamadas y evita contarlas dos veces.",handoffs,"messenger");
  signal(m.calls.length?"amber":"green",m.calls.length+" solicitudes de llamada por revisar","Solicitudes detectadas; verificar si ya fueron atendidas.",m.calls,"messenger");
 }
 const k=byId("analytics-period-kpis");if(k){
  k.replaceChildren();
  metric(k,"Conversaciones Messenger",ready?m.chats.length:"—","Última actividad en el periodo",m.chats,"messenger","Conversaciones con último mensaje en el periodo, no personas únicas.");
  metric(k,"Respuestas de Andy",ready?m.replies:"—","Acumuladas en esas conversaciones",m.answered,"messenger","Total de respuestas registradas en las conversaciones seleccionadas, no necesariamente enviadas durante el periodo.");
  metric(k,"Derivaciones por revisar",ready?m.handoffs.filter(x=>!x.intake?.call_requested).length:"—","Sin solicitudes de llamada",m.handoffs.filter(x=>!x.intake?.call_requested),"messenger","Conversaciones abiertas con derivación registrada, excluyendo solicitudes de llamada y de no contacto.");
  metric(k,"Postulaciones",data.cohort.length,"Altas durante el periodo",data.cohort,"candidate","Expedientes registrados en el periodo.");
  metric(k,"Vacantes activas",data.jobsActive,"Catálogo actual",[],"candidate","Vacantes activas del catálogo actual. Consulta la sección Vacantes.");
  const jobButton=k.lastElementChild;jobButton.onclick=()=>props.navigate("vacantes");
  metric(k,"Contratados",data.hired,"Estado actual de las altas del periodo",data.cohort.filter(c=>c.stage==="hired"),"candidate","No representa eventos de contratación fechados.");
 }
 const trendPanel=byId("analytics-trend")?.closest("section"),stagePanel=byId("analytics-stages")?.closest("section"),sourcePanel=byId("analytics-sources")?.closest("section"),vacancyPanel=byId("analytics-vacancies")?.closest("section");
 const more=panelV3(layout,"v4-more","Detalle de postulaciones","Histórico, etapas y canales de origen.");
 const moreBody=more.querySelector(".v3-body");
 let details=moreBody.querySelector("details");
 if(!details){details=node("details","v4-details");details.append(node("summary","","Consultar histórico, etapas y origen"));moreBody.append(details);}
 for(const p of [trendPanel,stagePanel,sourcePanel])if(p&&p.parentElement!==details)details.append(p);
 const marketing=panelV3(layout,"v4-marketing","Marketing y campañas","Inversión y resultados de Meta en su periodo propio de sincronización.");
 const mb=marketing.querySelector(".v3-body");mb.replaceChildren();
 const link=node("button","btn ghost","Abrir métricas de Meta Ads");link.type="button";link.onclick=()=>props.navigate("marketing");mb.append(link);
 mb.append(node("p","analytics-caption","Consulta inversión, impresiones, clics y atribución en Marketing. No se mezclan periodos ni se inventan costos."));
 for(const p of [byId("v3-messenger"),byId("v3-conversion"),byId("v3-andy"),diagnostic,vacancyPanel,marketing,more])if(p)layout.append(p);
 const view=byId("view-inicio");
 if(view)view.classList.add("dashboard-v4");
 const priorities=view?.querySelector(".fly-home-alerts");if(priorities)priorities.dataset.compactEmpty=String(!data.overdue.length&&!data.registered.some(c=>c.stage==="new")&&!(props.tasks||[]).some(t=>t.status==="pending"&&parseDate(t.due_at)!==null&&parseDate(t.due_at)<=Date.now()+86400000));
}

function render(props){
 current=props;
 const section=byId("analytics-console");if(!section)return;
 const periodSelect=byId("analytics-period");
 if(periodSelect&&periodSelect.value!==period)periodSelect.value=period;
 if(periodSelect&&!periodSelect.dataset.bound){
  periodSelect.dataset.bound="1";
  periodSelect.onchange=()=>{period=periodSelect.value;render(current);};
 }
 const now=Date.now();
 const data=snapshot(props.people,props.messenger,props.jobs,props.tasks,period,now);
 const label=period==="all"?"histórico disponible":"últimos "+period+" días";
 const ready=props.messengerReady===true;
 const status=byId("analytics-status");
 const flags=[];
 if(!ready)flags.push(props.messengerError?"Messenger no disponible":"Consultando Messenger");
 if(data.registered.length>=500)flags.push("límite de 500 expedientes");
 if((props.tasks||[]).length>=500)flags.push("límite de 500 tareas");
 if(ready&&data.chats.length>=300)flags.push("límite de 300 conversaciones");
 if(data.withoutDate)flags.push(data.withoutDate+" expedientes sin fecha");
 if(status)status.textContent="Periodo: "+label+" · Datos de Supabase"+(flags.length?" · Atención: "+flags.join("; "):" · Consulta cargada")+".";
 const kpis=byId("analytics-period-kpis");
 if(kpis){
  kpis.replaceChildren();
  metric(kpis,"Postulaciones registradas",data.cohort.length,"Altas del CRM · "+label,data.cohort,"candidate","Origen: cl360_candidates.created_at. Registros únicos por expediente.");
  metric(kpis,"Candidatos contactados",data.contacts.length,"Fecha de último contacto · "+label,data.contacts,"candidate","Origen: cl360_candidates.last_contact_at. No significa primer contacto ni conversión de la cohorte.");
  metric(kpis,"Actividad Messenger",ready?data.activeChats.length:"—",ready?"Conversaciones con último mensaje · "+label:"Consulta de Messenger no disponible",ready?data.activeChats:[],"messenger","Origen: cl360_messenger_pipeline.last_message_at. Mide última actividad, NO conversaciones nuevas ni personas únicas.");
  metric(kpis,"Contratados en la cohorte",data.hired,"Estado actual de postulaciones del periodo",data.cohort.filter(c=>c.stage==="hired"),"candidate","Origen: cl360_candidates.stage. No es la cantidad de contrataciones realizadas durante el periodo; falta una fecha de contratación para medir ese evento.");
 }
 const trend=byId("analytics-trend");
 if(trend){
  trend.replaceChildren();
  if(!data.trend.length||!data.trend.some(x=>x.count)){empty(trend,"Sin postulaciones registradas en este periodo.");}
  else{
   const mx=Math.max(1,...data.trend.map(x=>x.count));
   for(const x of data.trend){
    const col=node("div","analytics-trend-column");
    const bar=node("div","analytics-trend-bar");
    bar.style.height=Math.max(4,x.count/mx*100)+"%";bar.title=x.label+": "+x.count+" postulaciones";
    col.append(node("strong","",x.count),bar,node("span","",x.label));trend.append(col);
   }
  }
 }
 const stages=byId("analytics-stages");
 if(stages)horizontal(stages,Object.entries(stageLabels).map(([key,label])=>({label,count:data.stageCounts[key]||0,items:data.cohort.filter(c=>c.stage===key)})),data.cohort.length,"candidate","Estado actual en cl360_candidates.stage de los expedientes registrados en el periodo. Es una distribución, no un embudo histórico.");
 const sources=byId("analytics-sources");
 if(sources)horizontal(sources,data.sources.map(([label,count])=>({label,count,items:data.cohort.filter(c=>labelSource(c)===label)})),data.cohort.length,"candidate","Fuente: screening_data.source_channel y cl360_candidates.source. No atribuye resultados ni inversión a una campaña publicitaria.");
 const vacancies=byId("analytics-vacancies");
 if(vacancies)horizontal(vacancies,data.vacancies.map(j=>({label:j.name+(j.active?" · activa":""),count:j.count,items:data.cohort.filter(c=>(c.job_slug||"")===j.slug)})),Math.max(1,...data.vacancies.map(x=>x.count)),"candidate","Postulaciones agrupadas por cl360_candidates.job_slug. Las vacantes sin coincidencia en el catálogo se muestran por separado.");
 v3Render(data,props,ready,label);
 renderV4(data,props,ready);
 const meta=byId("analytics-quality");
 if(meta)meta.textContent="Vista global actual: "+data.jobsActive+" vacantes activas · "+data.overdue.length+" seguimientos vencidos · "+(ready?data.chats.length+" conversaciones Messenger cargadas y "+data.linked+" con expediente vinculado":"Messenger pendiente o no disponible")+" · "+data.withAttribution+" postulaciones de la cohorte con atribución registrada. No se suman conversaciones y postulaciones para evitar duplicados.";
 // Al actualizar o cambiar el periodo se borra la selección anterior:
 // nunca mostrar evidencia de una cohorte distinta a la que expresa el indicador.
 lastDetail=null;
 const evidenceBox=byId("analytics-evidence");
 if(evidenceBox){evidenceBox.closest(".analytics-evidence")?.classList.remove("v3-evidence-open");empty(evidenceBox,"Selecciona un indicador, etapa, origen o vacante para revisar los registros que lo respaldan.");}
}
window.CL360Analytics={render,snapshot,messengerSummary};
})();