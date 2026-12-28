(()=>{'use strict';
const NS='http://www.w3.org/2000/svg';
const paths={vacantes:'M4 7h16v13H4z M9 7V4h6v3 M4 12h16',candidatos:'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M5 20c0-4 3-6 7-6s7 2 7 6',agenda:'M4 6h16v14H4z M8 3v6 M16 3v6 M4 10h16 M8 14h3 M13 14h3',seguimientos:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18 M12 7v5l3 2',positions:'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z',messages:'M4 4h16v12H10l-6 4z M8 8h8 M8 12h5'};
function icon(metric){const svg=document.createElementNS(NS,'svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('class','dashboard-icon');const p=document.createElementNS(NS,'path');p.setAttribute('d',paths[metric]||paths.vacantes);p.setAttribute('fill','none');p.setAttribute('stroke','currentColor');p.setAttribute('stroke-width','1.8');p.setAttribute('stroke-linecap','round');p.setAttribute('stroke-linejoin','round');svg.append(p);return svg}
const by=id=>document.getElementById(id),el=(tag,txt)=>{let n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;return n};
const int=x=>Number.isSafeInteger(x)&&x>=0;
const zone='America/Mexico_City',GC='055b611b-aefe-4f3b-a80e-74042f7ff166',ASTRID='757925c7-5dc1-4a29-bdd8-f96e5d2dda0e';
const legacyExpected=c=>c?.workspace===GC&&c?.user===ASTRID&&c?.role==='recruiter';
function today(){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const get=k=>parts.find(x=>x.type===k)?.value;return get('year')+'-'+get('month')+'-'+get('day')}
function civil(v,delta=0,monday=false){const d=new Date(v+'T00:00:00Z');if(!Number.isFinite(+d))throw Error('date');if(monday)d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);d.setUTCDate(d.getUTCDate()+delta);return d.toISOString().slice(0,10)}
const dayLabel=v=>new Intl.DateTimeFormat('es-MX',{day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(v+'T12:00:00Z'));

// Natural operational summary: only verified counts; no inferred outcome or scoring.
function dailySummary(inventory,daily,capacity){
 const parts=[],n=inventory,i=daily?.open_interviews_in_period,f=daily?.overdue_followups,m=capacity?.last_inbound_threads;
 const count=(v,one,many)=>v===1?'1 '+one:v+' '+many;
 if(int(f)&&f>0)parts.push(count(f,'seguimiento vencido','seguimientos vencidos'));
 if(int(i)&&i>0)parts.push(count(i,'cita abierta hoy','citas abiertas hoy'));
 if(int(n)&&n>0)parts.push(count(n,'postulación por contactar','postulaciones por contactar'));
 if(int(m)&&m>0)parts.push(count(m,'chat sin respuesta registrada','chats sin respuesta registrada'));
 const missing=[n,i,f,m].some(v=>!int(v));
 if(parts.length)return {headline:parts[0].charAt(0).toUpperCase()+parts[0].slice(1)+'.',detail:parts.length>1?parts.slice(1).join(' · ')+(missing?' · Hay datos pendientes de verificar.':'.'):missing?'Algunos indicadores siguen en consulta.':'No hay otros pendientes en los indicadores consultados.',tone:'attention'};
 if(missing)return {headline:'Indicadores por verificar',detail:'Los datos no disponibles se mantienen sin confirmar.',tone:'waiting'};
 return {headline:'Sin pendientes en estos indicadores',detail:'No hay postulaciones nuevas, citas abiertas hoy, seguimientos vencidos ni chats pendientes en la consulta.',tone:'clear'};
}
function mount(context,rpc,catalog,attentionActions=null){
 if(!by('dashboard-period'))return null;
 let gen=0,period='week',inventory=null,daily=null,capacity=null,current=null;const staffingHost=el('section');staffingHost.hidden=true;staffingHost.className='staffing-coverage';by('counts').before(staffingHost);
 let periodVersion=0,legacy=null,canonicalTrend=null;
 const verifiedHost=el('section');verifiedHost.className='dashboard-period-metric dashboard-cohort-detail';verifiedHost.hidden=true;verifiedHost.setAttribute('aria-live','polite');const detail=by('dashboard-report-detail-content');if(detail)detail.append(verifiedHost);else by('dashboard-period-metrics').after(verifiedHost);
 const qualityHost=el('section');qualityHost.className='dashboard-period-metric';qualityHost.hidden=true;qualityHost.setAttribute('aria-live','polite');verifiedHost.after(qualityHost);
 const portfolioHost=el('section');portfolioHost.className='dashboard-period-metric dashboard-portfolio-detail';portfolioHost.hidden=true;portfolioHost.setAttribute('aria-live','polite');qualityHost.after(portfolioHost);
 const attentionHost=el('section');attentionHost.className='dashboard-period-metric dashboard-andy-detail';attentionHost.hidden=true;const andyDetail=by('dashboard-andy-detail-content');if(andyDetail)andyDetail.append(attentionHost);else by('dashboard-priority-list').after(attentionHost);

 const recruitmentHost=el('section');recruitmentHost.className='dashboard-period-metric dashboard-andy-detail';recruitmentHost.hidden=true;attentionHost.after(recruitmentHost);
 const names={day:'Hoy',week:'Semana',month:'Mes'};
 const same=(n,c)=>n===gen&&context()?.active&&context()?.workspace===c.workspace&&context()?.user===c.user&&context()?.role===c.role;
 function clearLegacy(){legacy=null;canonicalTrend=null;for(const id of ['dashboard-legacy-hero','dashboard-legacy-goal','dashboard-legacy-distribution','dashboard-trend-legend']){const n=by(id);if(n){n.replaceChildren();n.hidden=true;}}document.querySelector('.dashboard-grid')?.classList.remove('legacy-integrated-ready');for(const n of by('counts')?.querySelectorAll('[data-legacy-note]')||[])n.remove();}
 function clearMetrics(){const summary=by('dashboard-summary-headline'),desc=by('dashboard-summary-detail');if(summary)summary.textContent='Consultando tu operación';if(desc)desc.textContent='Esperamos los datos de tu espacio.';for(const host of [verifiedHost,qualityHost,portfolioHost,attentionHost,recruitmentHost]){host.replaceChildren();host.hidden=true;}staffingHost.hidden=true;staffingHost.replaceChildren();clearLegacy();by('dashboard-period-label').textContent='Consultando periodo…';by('dashboard-period-metrics').replaceChildren();by('dashboard-attendance').replaceChildren();by('dashboard-trend').replaceChildren(el('p','Consultando tendencia…'));}
 function reset(){gen++;periodVersion++;period='week';inventory=daily=capacity=current=null;clearMetrics();by('dashboard-priority-list').replaceChildren(el('p','Consultando asignaciones y agenda…'));for(const b of by('dashboard-period').querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.period===period));}
 function leave(){gen++;periodVersion++;current=null;clearMetrics();}
 function setInventory(data){const v=data?.counts?.new;inventory=data?.counts&&int(data.total)?(v===undefined?0:int(v)?v:null):null;priority();}
 function setToday(data,k){daily=k;setInventory(data);}
 function card(metric,v){const n=by('counts').querySelector('[data-metric="'+metric+'"] strong');if(n)n.textContent=int(v)?String(v):'Sin datos';}
 function testNote(n){const c=by('counts').querySelector('[data-metric="messages"]');if(!c)return;c.querySelector('[data-excluded-tests]')?.remove();if(int(n)&&n>0){const small=el('small','Excluye '+n+(n===1?' prueba verificada':' pruebas verificadas'));small.dataset.excludedTests='';c.append(small);}}
 function priority(){const root=by('dashboard-priority-list');root.replaceChildren();const summary=dailySummary(inventory,daily,capacity),heading=by('dashboard-summary-headline'),detail=by('dashboard-summary-detail'),pill=by('dashboard-summary-pill');if(heading){heading.textContent=summary.headline;heading.dataset.tone=summary.tone;}if(detail)detail.textContent=summary.detail;if(pill){pill.textContent=summary.tone==='attention'?'Por atender':summary.tone==='clear'?'Sin alertas':'En consulta';pill.dataset.tone=summary.tone;}const values=[
   ['seguimientos',daily?.overdue_followups,'Seguimientos vencidos'],
   ['agenda',daily?.open_interviews_in_period,'Entrevistas abiertas hoy'],
   ['candidatos',inventory,'Postulaciones nuevas por contactar'],
   ['conversaciones',capacity?.last_inbound_threads,'Chats con última entrada sin respuesta registrada'],
   ['agenda',legacy?.all_time?.overdue_appointments_no_result,'Citas previas sin resultado registrado'],
   ['agenda',legacy?.all_time?.today_pending_appointments,'Citas hoy · operación anterior']
  ];
  const mobileLabels=['Seguimientos vencidos','Citas abiertas hoy','Contactar candidatos','Chats sin respuesta','Citas sin resultado','Citas anteriores hoy'];for(const [index,[area,n,label]] of values.entries()){if(!int(n)||n===0)continue;const a=el('a');a.href='#'+area;a.className='dashboard-priority';a.setAttribute('aria-label',label+': '+n);const full=el('span',label);full.className='priority-full-label';const short=el('span',mobileLabels[index]);short.className='priority-short-label';short.setAttribute('aria-hidden','true');a.append(icon(area==='conversaciones'?'messages':area),full,short,el('strong',String(n)));root.append(a);}
  const verified=int(values[0][1])&&int(values[1][1])&&int(values[2][1])&&(!legacyExpected(context())||!!legacy);if(!root.children.length&&summary.tone==='waiting'&&!verified)root.append(el('p','Algunos datos de prioridades todavía no se han verificado.'));
  if(!int(capacity?.last_inbound_threads)&&context()?.role==='recruiter')root.append(el('p','Chats: indicador sin verificar.'));
 }
 function sourceLine(label,v){const row=el('span');row.className='dashboard-source-line';row.append(el('span',label),el('b',int(v)?String(v):'Sin datos'));return row;}
 function metric(label,val,legacyLabel,legacyValue,compare){let n=el('article');n.className='dashboard-period-metric';n.append(el('span',label),el('strong',int(val)?String(val):'Sin datos'));if(compare){n.append(el('small','Nuevo centro'));n.append(sourceLine(legacyLabel,legacyValue));}return n;}
 function verified(d,c,anchor,p){const k=d?.data;return !d?.error&&k&&k.workspace_id===c.workspace&&k.recruiter_id===c.user&&k.source==='saas_recorded_events_v1'&&k.zone===zone&&k.anchor===anchor&&k.period===p&&typeof k.start_date==='string'&&Number.isFinite(Date.parse(k.start_date))&&typeof k.end_date_exclusive==='string'&&Number.isFinite(Date.parse(k.end_date_exclusive))&&[k.applications?.applications_created,k.applications?.hires,k.interviews?.scheduled,k.interviews?.attended,k.interviews?.no_show,k.followups?.completed].every(int)?k:null;}
 async function get(c,anchor,p){try{return verified(await rpc('cl360_saas_recruiter_kpis',{p_workspace:c.workspace,p_anchor:anchor,p_period:p,p_zone:zone}),c,anchor,p)}catch{return null}}
 async function getLegacy(c,anchor,p){
  if(!legacyExpected(c))return null;
  try{const r=await rpc('cl360_gc_legacy_dashboard_period',{p_workspace:c.workspace,p_anchor:anchor,p_period:p}),d=r.data;
   const total=d?.all_time,values=d?.period_values,expectedWeeks=[-21,-14,-7,0].map(v=>civil(civil(anchor,0,true),v));
   if(r.error||!d||d.workspace_id!==c.workspace||d.recruiter_id!==c.user||d.source!=='legacy_owned_and_approved_rows_v1'||d.zone!==zone||d.anchor!==anchor||d.period!==p||!Number.isFinite(Date.parse(d.start_date))||!Number.isFinite(Date.parse(d.end_date_exclusive))||!total||!values||!int(d.confirmed_identity_links)||!['records','dated_work_records','undated_work_records','confirmed_hires','appointments','attended','no_show','viable_yes','viable_no','viable_unknown','confirmed_week_hires','prior_week_hires','prior_week_appointments','prior_week_attended','prior_week_no_show','today_pending_appointments','overdue_appointments_no_result'].every(k=>int(total[k]))||!['dated_work_records','confirmed_hires','appointments','attended','no_show','cancelled','pending'].every(k=>int(values[k]))||total.viable_yes+total.viable_no+total.viable_unknown!==total.records||total.dated_work_records+total.undated_work_records!==total.records||!Array.isArray(d.trend)||d.trend.length!==4||!d.trend.every((v,i)=>v.week_start===expectedWeeks[i]&&int(v.confirmed_hires)))throw Error('legacy');
   return d;
  }catch{return null}
 }
 function legacyNote(metric,text){const c=by('counts').querySelector('[data-metric="'+metric+'"]');if(!c)return;c.querySelector('[data-legacy-note]')?.remove();if(text){const n=el('small',text);n.dataset.legacyNote='';c.append(n);}}
 function drawLegacy(c,d){
  const hero=by('dashboard-legacy-hero'),goal=by('dashboard-legacy-goal'),distribution=by('dashboard-legacy-distribution');hero.replaceChildren();goal.replaceChildren();distribution.replaceChildren();hero.hidden=goal.hidden=distribution.hidden=!legacyExpected(c);document.querySelector('.dashboard-grid')?.classList.toggle('legacy-integrated-ready',!!d);
  if(!legacyExpected(c))return;
  if(!d){hero.append(el('p','Trabajo previo autorizado: pendiente de verificar.'));goal.append(el('p','Trabajo previo vinculado: no fue posible verificar el agregado. Consulta el historial en Reportes.'));distribution.append(el('p','Viabilidad anterior sin verificar.'));legacyNote('candidatos','Registros previos sin verificar');return;}
  const a=d.all_time;hero.append(el('h3','Trabajo previo verificado · acumulado'));const previous=el('div');previous.className='dashboard-legacy-hero-grid';for(const [label,n,area] of [['Registros de trabajo',a.records,'candidatos'],['Citas con fecha',a.appointments,'agenda'],['Contrataciones confirmadas',a.confirmed_hires,'reportes'],['Viabilidad marcada sí',a.viable_yes,'candidatos']]){const link=el('a');link.href='#'+area;link.append(el('strong',String(n)),el('span',label));previous.append(link)}const previousWeek=el('p','Semana anterior · '+a.prior_week_hires+' contrataciones confirmadas y '+a.prior_week_appointments+' citas por fecha.'+(a.prior_week_attended+a.prior_week_no_show?(' Asistencia: '+new Intl.NumberFormat('es-MX',{maximumFractionDigits:1}).format(100*a.prior_week_attended/(a.prior_week_attended+a.prior_week_no_show))+'% ('+a.prior_week_attended+'/'+(a.prior_week_attended+a.prior_week_no_show)+' con resultado).'):''));previousWeek.className='dashboard-legacy-lastweek';hero.append(previous,previousWeek,el('p','Registros de origen anterior: no personas únicas ni sumados al centro nuevo.'));goal.append(el('strong',a.confirmed_hires+' contrataciones previas confirmadas'),el('p',a.records+' registros de trabajo · '+a.appointments+' citas con fecha · '+a.confirmed_week_hires+' contrataciones de origen anterior esta semana.'),el('p','La meta de arriba mide el centro nuevo; no se suman las fuentes si no hay vínculo concluyente.'));
  const link=el('a','Consultar registros y fechas');link.href='#reportes';goal.append(link);
  legacyNote('candidatos',a.records+' registros previos vinculados; no equivalen a pendientes de contacto.');
  legacyNote('agenda',a.today_pending_appointments+' citas hoy · anterior; '+a.appointments+' citas acumuladas.');
  legacyNote('seguimientos',a.overdue_appointments_no_result+' citas previas sin resultado (no son tareas vencidas).');
  distribution.append(el('h3','Viabilidad registrada · trabajo previo'),el('p',a.records+' filas de trabajo, '+d.confirmed_identity_links+' vínculos verificados. No se cuentan como personas únicas ni se mezclan con etapas.'));
  for(const [label,count] of [['Viable',a.viable_yes],['No viable',a.viable_no],['Sin marca de viabilidad',a.viable_unknown]]){const row=el('div');row.className='dashboard-legacy-viability-row';const rail=el('progress');rail.max=Math.max(1,a.records);rail.value=count;rail.setAttribute('aria-label',label+' '+count+' de '+a.records+' filas');row.append(el('span',label),rail,el('b',String(count)));distribution.append(row);}
  const link2=el('a','Ver registros de trabajo en Candidatos');link2.href='#candidatos';distribution.append(link2);
 }
 function attendance(root,label,a,b){const panel=el('section');panel.className='dashboard-attendance-source';panel.append(el('h4',label));root.append(panel);if(!int(a)||!int(b)){panel.append(el('p','Sin datos verificados.'));return;}if(a+b===0){panel.append(el('p','Sin citas con resultado de asistencia en este periodo.'));return;}const rate=new Intl.NumberFormat('es-MX',{maximumFractionDigits:1}).format(100*a/(a+b)),track=el('progress');track.max=a+b;track.value=a;track.setAttribute('aria-label',label+': asistencia '+a+' de '+(a+b));panel.append(el('strong',rate+'%'),track,el('p',a+' asistieron · '+b+' no asistieron · '+(a+b)+' citas con resultado.'));}
 function drawPeriod(k,p,d,c){const root=by('dashboard-period-metrics'),st=by('dashboard-period-label'),att=by('dashboard-attendance');root.replaceChildren();att.replaceChildren();const compare=legacyExpected(c),data=d?.period_values,range=k||d;
  st.textContent=range?names[p]+' · '+dayLabel(range.start_date)+'–'+dayLabel(civil(range.end_date_exclusive,-1))+' · Ciudad de México':'No fue posible verificar el periodo.';
  for(const [l,v,oldLabel,oldValue] of [['Postulaciones registradas',k?.applications?.applications_created,'Registros anteriores por fecha de trabajo',data?.dated_work_records],['Etapas de contratación registradas',k?.applications?.hires,'Contrataciones anteriores por fecha efectiva',data?.confirmed_hires],['Entrevistas agendadas',k?.interviews?.scheduled,'Citas anteriores por fecha de cita',data?.appointments],['Seguimientos completados',k?.followups?.completed,'Historial sin métrica equivalente',null]])root.append(metric(l,v,oldLabel,oldValue,compare));
  if(compare){const note=el('p','El registro de trabajo anterior se cuenta sólo si tiene fecha individual ('+(d?d.all_time.undated_work_records:'sin verificar')+' sin fecha); no equivale a postulaciones nuevas. Las dos fuentes no se suman.');note.className='dashboard-source-caption';root.append(note);}
  att.append(el('h3','Asistencia a entrevistas'));attendance(att,compare?'Nuevo centro · resultado registrado':'Resultados registrados',k?.interviews?.attended,k?.interviews?.no_show);if(compare)attendance(att,'Operación anterior · fecha de cita',data?.attended,data?.no_show);
 }
 // Additional verified report, preserving the current actor KPI and historical source separation.
 function verifiedEnvelope(d,c,source){return !!d&&d.schema_version===1&&d.source===source&&d.workspace_id===c.workspace&&d.recruiter_id===c.user&&Number.isFinite(Date.parse(d.as_of));}
 const periodBounds=(p,anchor)=>p==='day'?[anchor,civil(anchor,1)]:p==='week'?[civil(anchor,0,true),civil(civil(anchor,0,true),7)]:[anchor.slice(0,7)+'-01',new Date(Date.UTC(Number(anchor.slice(0,4)),Number(anchor.slice(5,7)),1)).toISOString().slice(0,10)];
 function metricValue(root,label,value){root.append(sourceLine(label,value))}
 function cohortValid(d,c,from,until){const q=d?.counts,a=d?.attendance,i=d?.current_inventory;
  return verifiedEnvelope(d,c,'canonical_saas_current_assignment_cohort')&&d.scope===(c.role==='supervisor'?'workspace_aggregate':'own_current_assignment')&&d.timezone===zone&&d.cohort_from===from&&d.cohort_until_exclusive===until&&
   ['applications','people','contacted_applications','contacted_people','scheduled_applications','scheduled_people','attended_applications','attended_people','hired_stage_applications','hired_stage_people'].every(x=>int(q?.[x]))&&q.people<=q.applications&&['contacted','scheduled','attended','hired_stage'].every(x=>q[x+'_people']<=q.people&&q[x+'_applications']<=q.applications&&q[x+'_people']<=q[x+'_applications'])&&
   ['attended_interviews','no_show_interviews','cancelled_interviews'].every(x=>int(a?.[x]))&&['pending_tasks','overdue_tasks','open_interviews'].every(x=>int(i?.[x]))&&i.overdue_tasks<=i.pending_tasks&&int(d.excluded_missing_creation_evidence)&&d.effective_contracts===null&&d.verified_ad_cost===null;
 }
 function drawCohort(d,c){
  const root=verifiedHost;root.hidden=false;root.replaceChildren(el('h3','Cohorte canónica y resultados'));
  if(!d){root.append(el('p','Sin datos verificados de esta cohorte. No equivale a cero.'));return;}
  const q=d.counts,a=d.attendance,i=d.current_inventory;root.append(el('small',(d.scope==='workspace_aggregate'?'Agregado de la empresa':'Mis asignaciones actuales')+' · postulaciones registradas en el periodo; resultados hasta '+new Date(d.as_of).toLocaleString('es-MX',{timeZone:zone})));
  metricValue(root,'Postulaciones',q.applications);metricValue(root,'Personas únicas registradas',q.people);
  for(const [key,label] of [['contacted','Etapa contactado'],['scheduled','Entrevista programada'],['attended','Asistencia registrada'],['hired_stage','Etapa de contratación registrada']])root.append(el('p',label+': '+q[key+'_people']+' de '+q.people+' personas · '+q[key+'_applications']+' postulaciones.'));
  root.append(el('p',q.people?'Conversión a etapa contratación: '+new Intl.NumberFormat('es-MX',{maximumFractionDigits:2}).format(100*q.hired_stage_people/q.people)+'% ('+q.hired_stage_people+'/'+q.people+').':'Conversión: sin denominador.'));
  attendance(root,'Resultados de entrevistas de cohorte',a.attended_interviews,a.no_show_interviews);
  metricValue(root,'Tareas pendientes',i.pending_tasks);metricValue(root,'Tareas vencidas',i.overdue_tasks);
  if(d.excluded_missing_creation_evidence)metricValue(root,'Filas excluidas por falta de evento inicial',d.excluded_missing_creation_evidence);
  root.append(el('small','Contratos efectivos y coste publicitario atribuido: sin evidencia en esta fuente. No se suman a los registros previos. Esta cohorte operativa puede incluir pruebas; consulta el indicador de calidad separado.'));
 }
 function qualityValid(d,c,from,until){
  const q=d?.counts,r=d?.rates,ratio=(n,den,v)=>den===0?v===null:typeof v==='number'&&Number.isFinite(v)&&Math.abs(v-100*n/den)<=0.005001;
  return verifiedEnvelope(d,c,'canonical_recruitment_quality_current_assignment')&&d.scope==='own_current_assignment'&&d.timezone===zone&&d.cohort_from===from&&d.cohort_until_exclusive===until&&d.qa_exclusion_status==='explicit_markers_only_unmarked_not_verified_real'&&int(d.qa_excluded_applications)&&int(d.excluded_missing_creation_evidence)&&
   ['applications','people','consented_application_count','checklist_configured_application_count','checklist_complete_application_count','checklist_complete_people','contacted_people','scheduled_people','attended_people','hired_stage_people'].every(k=>int(q?.[k]))&&q.people<=q.applications&&q.consented_application_count<=q.applications&&q.checklist_configured_application_count<=q.consented_application_count&&q.checklist_complete_application_count<=q.checklist_configured_application_count&&q.checklist_complete_people<=q.checklist_complete_application_count&&q.checklist_complete_people<=q.people&&['contacted','scheduled','attended','hired_stage'].every(k=>q[k+'_people']<=q.people)&&
   r&&ratio(q.contacted_people,q.people,r.contact_rate_people)&&ratio(q.scheduled_people,q.people,r.schedule_rate_people)&&ratio(q.attended_people,q.people,r.attendance_rate_people)&&ratio(q.hired_stage_people,q.people,r.hire_stage_rate_people)&&ratio(q.checklist_complete_application_count,q.checklist_configured_application_count,r.checklist_confirmation_rate_applications)&&d.human_viability_decisions===null&&d.viability_rate===null&&d.effective_contracts===null;
 }
 function drawQuality(d){
  const root=qualityHost;root.hidden=false;root.replaceChildren(el('h3','Calidad del proceso · evidencia humana'));
  if(!d){root.append(el('p','No fue posible verificar las métricas de calidad. Sin datos no significa cero.'));return;}
  const q=d.counts,r=d.rates,rate=x=>x===null?'sin denominador':new Intl.NumberFormat('es-MX',{maximumFractionDigits:2}).format(x)+'%';
  root.append(el('p','Mis asignaciones actuales · altas del periodo y eventos válidos hasta la consulta. Excluye '+d.qa_excluded_applications+' postulaciones marcadas como prueba y '+d.excluded_missing_creation_evidence+' sin evento inicial verificable. Sin marca de prueba no significa persona real verificada.'));
  metricValue(root,'Postulaciones sin marca de prueba',q.applications);metricValue(root,'Personas registradas distintas sin marca de prueba',q.people);
  for(const [label,n,x] of [['Contactado',q.contacted_people,r.contact_rate_people],['Entrevista programada',q.scheduled_people,r.schedule_rate_people],['Asistencia registrada',q.attended_people,r.attendance_rate_people],['Etapa de contratación registrada',q.hired_stage_people,r.hire_stage_rate_people]])root.append(el('p',label+': '+n+'/'+q.people+' · '+rate(x)));
  metricValue(root,'Origen web con consentimiento vigente',q.consented_application_count);
  root.append(el('p','Expedientes con todos los criterios confirmados por una persona: '+q.checklist_complete_application_count+'/'+q.checklist_configured_application_count+' postulaciones con perfil y origen vigente · '+rate(r.checklist_confirmation_rate_applications)+'. '+q.checklist_complete_people+' personas distintas con al menos un expediente completo.'));
  root.append(el('small','Viabilidad confirmada por reclutador: sin indicador de decisión humana. Contrataciones efectivas: sin fuente verificada. Completar el expediente no determina viabilidad, aprobación ni contratación.'));
 }
 function portfolioValid(d,c,from,until){
  return verifiedEnvelope(d,c,'private_freelance_pipeline_recorded_v1')&&d.timezone===zone&&d.from_date===from&&d.until_exclusive===until&&d.verified_bank_receipts_mxn===null&&d.effective_contracts===null&&int(d.scope_count)&&int(d.distinct_people)&&Array.isArray(d.pipelines)&&d.pipelines.length===d.scope_count&&new Set(d.pipelines.map(x=>x.vacancy_id)).size===d.scope_count&&d.pipelines.every(x=>typeof x.code==='string'&&/^[A-Z0-9_-]{2,32}$/.test(x.code)&&typeof x.vacancy_id==='string'&&
  ['applications','people','hired_stage','due3','verified3','due7','verified7','due15','verified15','recorded_markers','markers_without_amount','ambiguous_markers','unverified_markers'].every(k=>int(x[k]))&&x.people<=x.applications&&x.hired_stage<=x.applications&&[3,7,15].every(n=>x['verified'+n]<=x['due'+n]&&x['due'+n]<=x.hired_stage)&&x.markers_without_amount<=x.recorded_markers&&['recorded_amount_mxn','recorded_entry_mxn','recorded_retention_mxn'].every(k=>x[k]===null||int(x[k])));
 }
 const money=x=>x===null?'Sin importe registrado':new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'}).format(x);
 function drawPortfolio(d,c){
  const root=portfolioHost;root.hidden=false;root.replaceChildren(el('h3','Mis procesos freelance · permanencia y comisiones'));
  if(!d){root.append(el('p','No se pudo verificar el portafolio privado. No equivale a cero.'));return}
  root.append(el('p',d.scope_count+' procesos activos autorizados · '+d.distinct_people+' personas únicas registradas. Permanencia acumulada; marcadores de pago del periodo seleccionado.'));
  if(!d.scope_count){root.append(el('p','Sin procesos freelance habilitados en esta cuenta.'));return}
  const pageRows=[];const available=Array.isArray(catalog()?.items)?catalog().items:[];for(const x of d.pipelines){const row=el('details');row.className='dashboard-attendance-source dashboard-portfolio-row';const match=available.find(v=>v?.id===x.vacancy_id&&v?.code===x.code);const name=match?[match.title,match.location].filter(v=>typeof v==='string'&&v.trim()).join(' · '):'';const summary=el('summary',x.code+' · '+x.applications+' postulaciones · '+x.hired_stage+' etapas de contratación con hito');if(name)summary.append(el('span',name));row.append(summary);pageRows.push(row);row.append(el('p','Día 3: '+x.verified3+'/'+x.due3+' · Día 7: '+x.verified7+'/'+x.due7+' · Día 15: '+x.verified15+'/'+x.due15+' hitos registrados entre los vencidos. 0/0 = aún sin denominador.'));row.append(el('p','Marcadores de pago: '+x.recorded_markers+' · sin importe: '+x.markers_without_amount+' · ambiguos excluidos: '+x.ambiguous_markers+' · marcadores sin evidencia suficiente: '+x.unverified_markers+'.'));row.append(el('p','Ingreso: '+money(x.recorded_entry_mxn)+' · Permanencia: '+money(x.recorded_retention_mxn)+'.'));root.append(row);}
  if(pageRows.length>5){const paging=el('div');paging.className='dashboard-portfolio-paging';const prev=el('button','Anterior'),next=el('button','Siguiente'),status=el('span');prev.type=next.type='button';status.setAttribute('aria-live','polite');let page=0;const max=Math.ceil(pageRows.length/5),paint=()=>{pageRows.forEach((row,i)=>row.dataset.mobilePageHidden=String(i<page*5||i>=(page+1)*5));prev.disabled=page===0;next.disabled=page===max-1;status.textContent=(page*5+1)+'–'+Math.min((page+1)*5,pageRows.length)+' de '+pageRows.length;};prev.addEventListener('click',()=>{if(page>0){page--;paint();}});next.addEventListener('click',()=>{if(page<max-1){page++;paint();}});paging.append(prev,status,next);root.append(paging);paint();}root.append(el('small','Marcadores manuales del proceso: no acreditan cobro, saldo ni depósito bancario. No se calcula comisión por transcurrir el tiempo.'));
 }
 async function readQuality(n,c,v,from,until){
  let response;try{response=await rpc('cl360_saas_recruitment_quality_report',{p_workspace:c.workspace,p_from:from,p_until:until});}catch{return;}
  if(!same(n,c)||v!==periodVersion)return;
  // Candidate SQL is intentionally deployed separately: missing/unavailable RPC must never block existing F7 or appear as zero.
  if(response?.error){if(!['PGRST202','42883'].includes(response.error.code)&&response.error.code&&response.error.code!=='42501')drawQuality(null);return;}
  drawQuality(qualityValid(response?.data,c,from,until)?response.data:null);
 }
 async function readVerified(n,c,p,v,anchor){const [from,until]=periodBounds(p,anchor),args={p_workspace:c.workspace,p_from:from,p_until:until};verifiedHost.hidden=false;verifiedHost.replaceChildren(el('p','Consultando cohorte canónica…'));portfolioHost.hidden=c.role!=='recruiter';portfolioHost.replaceChildren();qualityHost.hidden=true;qualityHost.replaceChildren();if(c.role==='recruiter')void readQuality(n,c,v,from,until);
  if(!portfolioHost.hidden)portfolioHost.append(el('p','Consultando portafolio privado…'));
  const safe=async name=>{try{const r=await rpc(name,args);return r?.error?null:r?.data}catch{return null}};
  const [cohort,portfolio]=await Promise.all([safe('cl360_saas_cohort_report'),c.role==='recruiter'?safe('cl360_saas_freelance_portfolio_report'):Promise.resolve(null)]);
  if(!same(n,c)||v!==periodVersion)return;drawCohort(cohortValid(cohort,c,from,until)?cohort:null,c);if(c.role==='recruiter')drawPortfolio(portfolioValid(portfolio,c,from,until)?portfolio:null,c);
 }
 async function readAttention(n,c){attentionHost.hidden=false;attentionHost.replaceChildren(el('p','ANDY · consultando pendientes…'));let d=null;try{const r=await rpc('cl360_saas_andy_operational_attention',{p_workspace:c.workspace});if(!r.error)d=r.data}catch{}
  if(!same(n,c))return;const root=attentionHost;root.replaceChildren(el('h3','ANDY · prioridades operativas'));
  const reasons={OVERDUE_FOLLOWUP:'Seguimiento vencido',UPCOMING_FOLLOWUP:'Seguimiento próximas 24 horas',INTERVIEW_OUTCOME_NEEDED:'Entrevista sin resultado',UPCOMING_INTERVIEW:'Entrevista próximas 24 horas'};
  if(!verifiedEnvelope(d,c,'canonical_saas_operational_attention')||d.read_only!==true||d.scope!=='own_current_assignment'||!int(d.total)||!int(d.returned)||d.returned>d.total||d.returned>100||!Array.isArray(d.items)||d.items.length!==d.returned||!d.items.every(x=>Object.hasOwn(reasons,x?.reason)&&Number.isFinite(Date.parse(x.deadline)))){root.append(el('p','Prioridades sin verificar. Consulta Agenda y Seguimientos.'));return;}
  root.append(el('p',d.total+' pendientes verificados en mis asignaciones. '+(d.returned<d.total?'Se muestran los primeros '+d.returned+'.':'')));
  const exactId=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
  for(const x of d.items){
   const area=x.reason.includes('FOLLOWUP')?'seguimientos':'agenda',label=reasons[x.reason]+' · '+new Date(x.deadline).toLocaleString('es-MX',{timeZone:zone});
   // Only identify a candidate if present in the already-authorized, current personal snapshot.
   const match=exactId(x.application_id)&&exactId(x.evidence_id)&&Number.isSafeInteger(x.evidence_version)&&x.evidence_version>0?attentionActions?.lookup(x.application_id,c):null;
   if(!match||typeof match.full_name!=='string'||typeof match.vacancy_label!=='string'){
    const a=el('a',label);a.href='#'+area;a.className='dashboard-priority';root.append(a);continue;
   }
   const action=el('button');action.type='button';action.className='dashboard-priority dashboard-andy-action';
   const detail=el('span');detail.className='dashboard-andy-action-detail';detail.append(el('strong',match.full_name),el('span',match.vacancy_label),el('small',label));
   action.append(detail,el('span',area==='agenda'?'Ver cita ›':'Ver tarea ›'));
   action.addEventListener('click',()=>{if(!same(n,c))return;
    if(!attentionActions.open(x.application_id,area,c)&&same(n,c)){
     action.disabled=true;root.append(el('p','La asignación cambió. Actualiza tu espacio antes de continuar.'));
    }
   });root.append(action);
  }
  root.append(el('small','ANDY sólo orienta. Una persona registra los resultados y decide.'));
 }
 async function readRecruitmentAttention(n,c){
  const root=recruitmentHost;root.replaceChildren();root.hidden=c.role!=='recruiter';if(root.hidden)return;
  root.append(el('p','ANDY · consultando THAY y expedientes…'));
  const safe=async(name,args={p_workspace:c.workspace})=>{try{const r=await rpc(name,args);return r?.error?null:r?.data??null}catch{return null}};
  const [review,registered,profiles]=await Promise.all([safe('cl360_thay_review_queue'),safe('cl360_thay_registered_queue'),safe('cl360_dossier_vacancy_profiles')]);
  if(!same(n,c))return;
  const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
  const unique=(items,key)=>new Set(items.map(x=>x?.[key])).size===items.length;
  const baseQueue=v=>Array.isArray(v)&&v.length<=200&&unique(v,'receipt_id')&&v.every(x=>uuid(x?.receipt_id)&&uuid(x.conversation_id)&&uuid(x.vacancy_id));
  const reviewOK=baseQueue(review)&&review.every(x=>x.state==='complete_review'&&x.application_created===false);
  const registeredOK=baseQueue(registered)&&registered.every(x=>uuid(x.application_id)&&['pending','conflict','confirmed'].includes(x.link_state));
  const available=Array.isArray(catalog()?.items)?catalog().items:[],ids=new Set(available.map(x=>x.id));
  const profileOK=profiles?.source==='dossier_vacancy_profiles_v1'&&profiles.workspace_id===c.workspace&&profiles.recruiter_id===c.user&&Array.isArray(profiles.profiles)&&unique(profiles.profiles,'vacancy_id')&&profiles.profiles.length<=1000&&profiles.profiles.every(x=>uuid(x?.vacancy_id)&&int(x.revision)&&ids.has(x.vacancy_id)&&Array.isArray(x.required_keys)&&(x.revision===0?x.required_keys.length===0:x.required_keys.length>0));
  root.replaceChildren(el('h3','THAY · revisión y expedientes'));
  const add=(label,count,area,kind,limited=false)=>{
   if(count===null){root.append(el('p',label+': sin verificar.'));return;}
   if(!count)return;
   const b=el('button');b.type='button';b.className='dashboard-priority dashboard-andy-action';b.append(el('span',label),el('strong',String(count)+(limited?'+':'')));
   b.addEventListener('click',()=>{if(!same(n,c))return;if(!attentionActions?.openQueue?.(area,kind,c)&&same(n,c)){b.disabled=true;root.append(el('p','Actualiza tu espacio antes de continuar.'));}});root.append(b);
  };
  const regReceipt=registeredOK?new Set(registered.map(x=>x.receipt_id)):new Set();
  const reviewCount=reviewOK&&registeredOK?review.filter(x=>ids.has(x.vacancy_id)&&!regReceipt.has(x.receipt_id)).length:null;
  const linkCount=registeredOK?registered.filter(x=>ids.has(x.vacancy_id)&&x.link_state!=='confirmed').length:null;
  const profileCount=profileOK?profiles.profiles.filter(x=>x.revision===0).length:null;
  add('Entrevistas THAY por revisar',reviewCount,'candidatos','thay',reviewOK&&review.length===200);
  add('Registros por vincular o revisar',linkCount,'candidatos','thay',registeredOK&&registered.length===200);
  add('Vacantes sin expediente configurado',profileCount,'vacantes','profiles');
  if(reviewCount===0&&linkCount===0&&profileCount===0)root.append(el('p','Sin pendientes verificados en estas tres categorías.'));
  // Limit reads to eight currently authorized open applications, independently of the queue or legacy inbox.
  const listed=attentionActions?.list?.(c),apps=Array.isArray(listed)?listed.filter(x=>uuid(x?.id)&&!['hired','closed'].includes(x.stage)):[],batch=[...new Map(apps.map(x=>[x.id,x])).values()].slice(0,8);
  if(!batch.length)return;
  const status=el('p','Consultando expedientes recientes…');root.append(status);
  let verified=0,unavailable=0,pending=0;
  for(let start=0;start<batch.length;start+=4){
   const group=batch.slice(start,start+4);
   const data=await Promise.all(group.map(x=>safe('cl360_dossier_snapshot',{p_workspace:c.workspace,p_application:x.id})));
   if(!same(n,c))return;
   for(let i=0;i<group.length;i++){
    const x=group[i],z=data[i],match=attentionActions.lookup(x.id,c);
    if(!match||typeof match.full_name!=='string'||typeof match.vacancy_label!=='string'||z?.workspace_id!==c.workspace||z.application_id!==x.id||!uuid(z.vacancyId)||!ids.has(z.vacancyId)||typeof z.canReview!=='boolean'||!int(z.requiredCount)||!int(z.humanConfirmedCount)||!int(z.outstandingCount)||z.humanConfirmedCount+z.outstandingCount!==z.requiredCount||z.documentationComplete!==(z.requiredCount>0&&z.outstandingCount===0)||(z.profileRevision!==null&&(!int(z.profileRevision)||z.profileRevision===0))){unavailable++;continue;}
    verified++;
    if(!z.canReview||!z.profileRevision||!z.outstandingCount)continue;
    pending++;
    const action=el('button');action.type='button';action.className='dashboard-priority dashboard-andy-action dashboard-dossier-action';
    const detail=el('span');detail.className='dashboard-andy-action-detail';detail.append(el('strong',match.full_name),el('span',match.vacancy_label),el('small',z.outstandingCount+' de '+z.requiredCount+' requisitos por verificar'));
    action.append(detail,el('span','Ver expediente ›'));action.addEventListener('click',()=>{if(!same(n,c))return;if(!attentionActions.open(x.id,'candidatos',c,z.vacancyId)&&same(n,c)){action.disabled=true;root.append(el('p','La asignación cambió. Actualiza tu espacio antes de continuar.'));}});root.append(action);
   }
  }
  if(!same(n,c))return;
  status.textContent=pending+' expedientes con requisitos pendientes de '+verified+' consultados'+(unavailable?' · '+unavailable+' sin verificar':'')+'. Revisión de hasta 8 postulaciones abiertas recientes; no equivale al total de la cartera.';
  root.append(el('small','La revisión documental no decide la viabilidad ni la contratación.'));
 }
 async function readPeriod(n,c,p){const v=++periodVersion,anchor=today();void readVerified(n,c,p,v,anchor);by('dashboard-period-label').textContent='Consultando '+names[p].toLowerCase()+'…';by('dashboard-period-metrics').replaceChildren();by('dashboard-attendance').replaceChildren();const [d,prev]=await Promise.all([get(c,anchor,p),getLegacy(c,anchor,p)]);if(same(n,c)&&v===periodVersion){legacy=prev;drawLegacy(c,legacy);drawPeriod(d,p,legacy,c);priority();drawTrend(c);}}
 function drawTrend(c){if(!canonicalTrend)return;const {weekStarts,data}=canonicalTrend,compare=legacyExpected(c),holder=by('dashboard-trend'),legend=by('dashboard-trend-legend');holder.replaceChildren();legend.replaceChildren();legend.hidden=!compare;
  if(compare){legend.append(el('span','■ Operación anterior'),el('span','■ Nuevo centro'));}
  const earlier=compare?weekStarts.map((d,i)=>legacy?.trend?.[i]?.week_start===d?legacy.trend[i].confirmed_hires:null):[];const recent=data.map(k=>k?.applications?.hires??null);const all=[...recent,...earlier];if(all.every(v=>v===0)||all.every(v=>v===null)){const card=el('div');card.className='dashboard-trend-empty';const tag=el('span',all.every(v=>v===0)?'0':'—');tag.className='dashboard-trend-empty-number';const copy=el('div');copy.append(el('strong',all.every(v=>v===0)?'Sin contrataciones registradas':'Tendencia sin verificar'),el('p',dayLabel(weekStarts[0])+'–'+dayLabel(today())+' · cuatro semanas'+(compare?' · fuentes separadas':'')));card.append(tag,copy);holder.append(card);return;}const max=Math.max(1,...recent.filter(int),...earlier.filter(int));
  const list=el('div');list.className='dashboard-bars';data.forEach((k,i)=>{const item=el('div');item.className='dashboard-bar-item';const chart=el('div');chart.className='dashboard-bar-track';const nums=el('div');nums.className='dashboard-bar-values';
   for(const [count,source] of (compare?[[earlier[i],'prior'],[recent[i],'new']]:[[recent[i],'new']])){const v=el('strong',int(count)?String(count):'—');v.className='dashboard-bar-'+source+'-value';nums.append(v);const bar=el('div');bar.className='dashboard-bar dashboard-bar-'+source+(int(count)?'':' unavailable');bar.style.height=int(count)?Math.max(count/max*100,count===0?3:0)+'%':'100%';bar.setAttribute('aria-hidden','true');chart.append(bar);}
   item.append(nums,chart,el('span',dayLabel(weekStarts[i])+(i===3?' · actual':'')));list.append(item);
  });holder.append(list);if(recent.some(v=>!int(v))||earlier.some(v=>!int(v)))holder.append(el('p','—: semana o fuente sin datos verificados.'));if(recent.every(v=>v===0)&&earlier.every(v=>v===0))holder.append(el('p','No hay etapas de contratación o contrataciones previas registradas en estas semanas.'));if(compare)holder.append(el('p','Comparación por separado: la barra anterior usa fecha de contratación; la nueva, etapa de contratación registrada.'));
 }
 async function readTrend(n,c){const mon=civil(today(),0,true),weekStarts=[-21,-14,-7,0].map(v=>civil(mon,v));const data=await Promise.all(weekStarts.map(d=>get(c,d,'week')));if(!same(n,c))return;canonicalTrend={weekStarts,data};drawTrend(c);}
 async function readCapacity(n,c){try{const r=await rpc('cl360_saas_recruiter_dashboard_capacity',{p_workspace:c.workspace}),d=r.data;if(!same(n,c))return;if(r.error||!d||d.workspace_id!==c.workspace||d.recruiter_id!==c.user||d.source!=='assigned_capacity_and_verified_last_message_v1'||!int(d.assigned_vacancies)||d.assigned_vacancies!==catalog()?.vacancies||!int(d.assigned_positions)||(d.last_inbound_threads!==null&&!int(d.last_inbound_threads))||(d.excluded_test_threads!==null&&!int(d.excluded_test_threads)))throw Error('capacity');capacity=d;card('positions',d.assigned_positions);card('messages',d.last_inbound_threads);testNote(d.excluded_test_threads);priority()}catch{if(same(n,c)){capacity=null;card('positions',null);card('messages',null);testNote(null);priority()}}}
 async function readStaffing(n,c){staffingHost.hidden=true;staffingHost.replaceChildren();if(c.workspace!==window.cl360Staffing?.gcWorkspace)return;try{const r=await rpc('cl360_saas_my_gc_staffing_snapshot',{p_workspace:c.workspace});if(same(n,c)&&!r.error&&window.cl360Staffing.valid(r.data,c))window.cl360Staffing.render(staffingHost,r.data,'dashboard');}catch{}}
 function open(){const c=context();if(!c?.user||!c.workspace||!c.active)return;const n=++gen;current={n,c};priority();void readAttention(n,c);void readRecruitmentAttention(n,c);void readStaffing(n,c);void readCapacity(n,c);void readPeriod(n,c,period);void readTrend(n,c);}
 for(const b of by('dashboard-period').querySelectorAll('button'))b.addEventListener('click',()=>{if(!current||!same(current.n,current.c)||!Object.hasOwn(names,b.dataset.period))return;period=b.dataset.period;for(const x of by('dashboard-period').querySelectorAll('button'))x.setAttribute('aria-pressed',String(x===b));void readPeriod(current.n,current.c,period)});
 return {reset,leave,open,setInventory,setToday};
}
window.cl360Dashboard={mount,icon,dailySummary};
})();


