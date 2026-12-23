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
function mount(context,rpc,catalog){
 if(!by('dashboard-period'))return null;
 let gen=0,period='week',inventory=null,daily=null,capacity=null,current=null;
 let periodVersion=0,legacy=null,canonicalTrend=null;
 const names={day:'Hoy',week:'Semana',month:'Mes'};
 const same=(n,c)=>n===gen&&context()?.active&&context()?.workspace===c.workspace&&context()?.user===c.user;
 function clearLegacy(){legacy=null;canonicalTrend=null;for(const id of ['dashboard-legacy-hero','dashboard-legacy-goal','dashboard-legacy-distribution','dashboard-trend-legend']){const n=by(id);if(n){n.replaceChildren();n.hidden=true;}}document.querySelector('.dashboard-grid')?.classList.remove('legacy-integrated-ready');for(const n of by('counts')?.querySelectorAll('[data-legacy-note]')||[])n.remove();}
 function clearMetrics(){clearLegacy();by('dashboard-period-label').textContent='Consultando periodo…';by('dashboard-period-metrics').replaceChildren();by('dashboard-attendance').replaceChildren();by('dashboard-trend').replaceChildren(el('p','Consultando tendencia…'));}
 function reset(){gen++;periodVersion++;period='week';inventory=daily=capacity=current=null;clearMetrics();by('dashboard-priority-list').replaceChildren(el('p','Consultando asignaciones y agenda…'));for(const b of by('dashboard-period').querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.period===period));}
 function leave(){gen++;periodVersion++;current=null;clearMetrics();}
 function setInventory(data){inventory=int(data?.counts?.new)?data.counts.new:null;priority();}
 function setToday(data,k){inventory=int(data?.counts?.new)?data.counts.new:null;daily=k;priority();}
 function card(metric,v){const n=by('counts').querySelector('[data-metric="'+metric+'"] strong');if(n)n.textContent=int(v)?String(v):'Sin datos';}
 function testNote(n){const c=by('counts').querySelector('[data-metric="messages"]');if(!c)return;c.querySelector('[data-excluded-tests]')?.remove();if(int(n)&&n>0){const small=el('small','Excluye '+n+(n===1?' prueba verificada':' pruebas verificadas'));small.dataset.excludedTests='';c.append(small);}}
 function priority(){const root=by('dashboard-priority-list');root.replaceChildren();const values=[
   ['seguimientos',daily?.overdue_followups,'Seguimientos vencidos'],
   ['agenda',daily?.open_interviews_in_period,'Entrevistas abiertas hoy'],
   ['candidatos',inventory,'Postulaciones nuevas por contactar'],
   ['conversaciones',capacity?.last_inbound_threads,'Conversaciones cuya última entrada sigue sin respuesta registrada'],
   ['agenda',legacy?.all_time?.overdue_appointments_no_result,'Citas previas sin resultado registrado'],
   ['agenda',legacy?.all_time?.today_pending_appointments,'Citas hoy · operación anterior']
  ];
  for(const [area,n,label] of values){if(!int(n)||n===0)continue;const a=el('a');a.href='#'+area;a.className='dashboard-priority';a.append(icon(area==='conversaciones'?'messages':area),el('span',label),el('strong',String(n)));root.append(a);}
  const verified=int(values[0][1])&&int(values[1][1])&&int(values[2][1])&&(!legacyExpected(context())||!!legacy);if(!root.children.length)root.append(el('p',verified?'Sin pendientes verificados de agenda, contacto o seguimiento.':'Algunos datos de prioridades todavía no se han verificado.'));
  if(!int(capacity?.last_inbound_threads)&&context()?.role==='recruiter')root.append(el('p','Consulta la bandeja: indicador de respuestas pendientes sin verificar.'));
 }
 function sourceLine(label,v){const row=el('span');row.className='dashboard-source-line';row.append(el('span',label),el('b',int(v)?String(v):'Sin datos'));return row;}
 function metric(label,val,legacyLabel,legacyValue,compare){let n=el('article');n.className='dashboard-period-metric';n.append(el('span',label),el('strong',int(val)?String(val):'Sin datos'));if(compare){n.append(el('small','Nuevo centro'));n.append(sourceLine(legacyLabel,legacyValue));}return n;}
 function verified(d,c,anchor,p){const k=d?.data;return !d?.error&&k&&k.workspace_id===c.workspace&&k.recruiter_id===c.user&&k.source==='saas_recorded_events_v1'&&k.zone===zone&&k.anchor===anchor&&k.period===p&&typeof k.start_date==='string'&&Number.isFinite(Date.parse(k.start_date))&&typeof k.end_date_exclusive==='string'&&Number.isFinite(Date.parse(k.end_date_exclusive))&&[k.applications?.applications_created,k.applications?.hires,k.interviews?.scheduled,k.interviews?.attended,k.interviews?.no_show,k.followups?.completed].every(int)?k:null;}
 async function get(c,anchor,p){try{return verified(await rpc('cl360_saas_recruiter_kpis',{p_workspace:c.workspace,p_anchor:anchor,p_period:p,p_zone:zone}),c,anchor,p)}catch{return null}}
 async function getLegacy(c,anchor,p){
  if(!legacyExpected(c))return null;
  try{const r=await rpc('cl360_gc_legacy_dashboard_period',{p_workspace:c.workspace,p_anchor:anchor,p_period:p}),d=r.data;
   const total=d?.all_time,values=d?.period_values,expectedWeeks=[-21,-14,-7,0].map(v=>civil(civil(anchor,0,true),v));
   if(r.error||!d||d.workspace_id!==c.workspace||d.recruiter_id!==c.user||d.source!=='legacy_owned_and_approved_rows_v1'||d.zone!==zone||d.anchor!==anchor||d.period!==p||!Number.isFinite(Date.parse(d.start_date))||!Number.isFinite(Date.parse(d.end_date_exclusive))||!total||!values||!int(d.confirmed_identity_links)||!['records','dated_work_records','undated_work_records','confirmed_hires','appointments','attended','no_show','viable_yes','viable_no','viable_unknown','confirmed_week_hires','today_pending_appointments','overdue_appointments_no_result'].every(k=>int(total[k]))||!['dated_work_records','confirmed_hires','appointments','attended','no_show','cancelled','pending'].every(k=>int(values[k]))||total.viable_yes+total.viable_no+total.viable_unknown!==total.records||total.dated_work_records+total.undated_work_records!==total.records||!Array.isArray(d.trend)||d.trend.length!==4||!d.trend.every((v,i)=>v.week_start===expectedWeeks[i]&&int(v.confirmed_hires)))throw Error('legacy');
   return d;
  }catch{return null}
 }
 function legacyNote(metric,text){const c=by('counts').querySelector('[data-metric="'+metric+'"]');if(!c)return;c.querySelector('[data-legacy-note]')?.remove();if(text){const n=el('small',text);n.dataset.legacyNote='';c.append(n);}}
 function drawLegacy(c,d){
  const hero=by('dashboard-legacy-hero'),goal=by('dashboard-legacy-goal'),distribution=by('dashboard-legacy-distribution');hero.replaceChildren();goal.replaceChildren();distribution.replaceChildren();hero.hidden=goal.hidden=distribution.hidden=!legacyExpected(c);document.querySelector('.dashboard-grid')?.classList.toggle('legacy-integrated-ready',!!d);
  if(!legacyExpected(c))return;
  if(!d){hero.append(el('p','Trabajo previo autorizado: pendiente de verificar.'));goal.append(el('p','Trabajo previo vinculado: no fue posible verificar el agregado. Consulta el historial en Reportes.'));distribution.append(el('p','Viabilidad anterior sin verificar.'));legacyNote('candidatos','Registros previos sin verificar');return;}
  const a=d.all_time;hero.append(el('h3','Trabajo previo verificado · acumulado'));const previous=el('div');previous.className='dashboard-legacy-hero-grid';for(const [label,n,area] of [['Registros de trabajo',a.records,'candidatos'],['Citas con fecha',a.appointments,'agenda'],['Contrataciones confirmadas',a.confirmed_hires,'reportes'],['Viabilidad marcada sí',a.viable_yes,'candidatos']]){const link=el('a');link.href='#'+area;link.append(el('strong',String(n)),el('span',label));previous.append(link)}hero.append(previous,el('p','Registros de origen anterior: no personas únicas ni sumados al centro nuevo.'));goal.append(el('strong',a.confirmed_hires+' contrataciones previas confirmadas'),el('p',a.records+' registros de trabajo · '+a.appointments+' citas con fecha · '+a.confirmed_week_hires+' contrataciones de origen anterior esta semana.'),el('p','La meta de arriba mide el centro nuevo; no se suman las fuentes si no hay vínculo concluyente.'));
  const link=el('a','Consultar registros y fechas');link.href='#reportes';goal.append(link);
  legacyNote('candidatos',a.records+' registros previos vinculados; no equivalen a pendientes de contacto.');
  legacyNote('agenda',a.today_pending_appointments+' citas hoy · anterior; '+a.appointments+' citas acumuladas.');
  legacyNote('seguimientos',a.overdue_appointments_no_result+' citas previas sin resultado (no son tareas vencidas).');
  distribution.append(el('h3','Viabilidad registrada · trabajo previo'),el('p',a.records+' filas de trabajo, '+d.confirmed_identity_links+' vínculos verificados. No se cuentan como personas únicas ni se mezclan con etapas.'));
  for(const [label,count] of [['Viable',a.viable_yes],['No viable',a.viable_no],['Sin marca de viabilidad',a.viable_unknown]]){const row=el('div');row.className='dashboard-legacy-viability-row';const rail=el('progress');rail.max=Math.max(1,a.records);rail.value=count;rail.setAttribute('aria-label',label+' '+count+' de '+a.records+' filas');row.append(el('span',label),rail,el('b',String(count)));distribution.append(row);}
  const link2=el('a','Ver registros de trabajo en Candidatos');link2.href='#candidatos';distribution.append(link2);
 }
 function attendance(root,label,a,b){const panel=el('section');panel.className='dashboard-attendance-source';panel.append(el('h4',label));root.append(panel);if(!int(a)||!int(b)){panel.append(el('p','Sin datos verificados.'));return;}if(a+b===0){panel.append(el('p','Sin citas con resultado de asistencia en este periodo.'));return;}const rate=Math.round(100*a/(a+b)),track=el('progress');track.max=a+b;track.value=a;track.setAttribute('aria-label',label+': asistencia '+a+' de '+(a+b));panel.append(el('strong',rate+'%'),track,el('p',a+' asistieron · '+b+' no asistieron · '+(a+b)+' citas con resultado.'));}
 function drawPeriod(k,p,d,c){const root=by('dashboard-period-metrics'),st=by('dashboard-period-label'),att=by('dashboard-attendance');root.replaceChildren();att.replaceChildren();const compare=legacyExpected(c),data=d?.period_values,range=k||d;
  st.textContent=range?names[p]+' · '+dayLabel(range.start_date)+'–'+dayLabel(civil(range.end_date_exclusive,-1))+' · Ciudad de México':'No fue posible verificar el periodo.';
  for(const [l,v,oldLabel,oldValue] of [['Postulaciones registradas',k?.applications?.applications_created,'Registros anteriores por fecha de trabajo',data?.dated_work_records],['Contrataciones confirmadas',k?.applications?.hires,'Contrataciones anteriores por fecha efectiva',data?.confirmed_hires],['Entrevistas agendadas',k?.interviews?.scheduled,'Citas anteriores por fecha de cita',data?.appointments],['Seguimientos completados',k?.followups?.completed,'Historial sin métrica equivalente',null]])root.append(metric(l,v,oldLabel,oldValue,compare));
  if(compare){const note=el('p','El registro de trabajo anterior se cuenta sólo si tiene fecha individual ('+(d?d.all_time.undated_work_records:'sin verificar')+' sin fecha); no equivale a postulaciones nuevas. Las dos fuentes no se suman.');note.className='dashboard-source-caption';root.append(note);}
  att.append(el('h3','Asistencia a entrevistas'));attendance(att,compare?'Nuevo centro · resultado registrado':'Resultados registrados',k?.interviews?.attended,k?.interviews?.no_show);if(compare)attendance(att,'Operación anterior · fecha de cita',data?.attended,data?.no_show);
 }
 async function readPeriod(n,c,p){const v=++periodVersion,anchor=today();by('dashboard-period-label').textContent='Consultando '+names[p].toLowerCase()+'…';by('dashboard-period-metrics').replaceChildren();by('dashboard-attendance').replaceChildren();const [d,prev]=await Promise.all([get(c,anchor,p),getLegacy(c,anchor,p)]);if(same(n,c)&&v===periodVersion){legacy=prev;drawLegacy(c,legacy);drawPeriod(d,p,legacy,c);priority();drawTrend(c);}}
 function drawTrend(c){if(!canonicalTrend)return;const {weekStarts,data}=canonicalTrend,compare=legacyExpected(c),holder=by('dashboard-trend'),legend=by('dashboard-trend-legend');holder.replaceChildren();legend.replaceChildren();legend.hidden=!compare;
  if(compare){legend.append(el('span','■ Operación anterior'),el('span','■ Nuevo centro'));}
  const earlier=compare?weekStarts.map((d,i)=>legacy?.trend?.[i]?.week_start===d?legacy.trend[i].confirmed_hires:null):[];const recent=data.map(k=>k?.applications?.hires??null);const max=Math.max(1,...recent.filter(int),...earlier.filter(int));
  const list=el('div');list.className='dashboard-bars';data.forEach((k,i)=>{const item=el('div');item.className='dashboard-bar-item';const chart=el('div');chart.className='dashboard-bar-track';const nums=el('div');nums.className='dashboard-bar-values';
   for(const [count,source] of (compare?[[earlier[i],'prior'],[recent[i],'new']]:[[recent[i],'new']])){const v=el('strong',int(count)?String(count):'—');v.className='dashboard-bar-'+source+'-value';nums.append(v);const bar=el('div');bar.className='dashboard-bar dashboard-bar-'+source+(int(count)?'':' unavailable');bar.style.height=int(count)?Math.max(count/max*100,count===0?3:0)+'%':'100%';bar.setAttribute('aria-hidden','true');chart.append(bar);}
   item.append(nums,chart,el('span',dayLabel(weekStarts[i])+(i===3?' · actual':'')));list.append(item);
  });holder.append(list);if(recent.some(v=>!int(v))||earlier.some(v=>!int(v)))holder.append(el('p','—: semana o fuente sin datos verificados.'));if(recent.every(v=>v===0)&&earlier.every(v=>v===0))holder.append(el('p','No hay contrataciones confirmadas de las fuentes verificadas en estas semanas.'));if(compare)holder.append(el('p','Comparación por separado: la barra anterior usa fecha de contratación; la nueva, evento confirmado.'));
 }
 async function readTrend(n,c){const mon=civil(today(),0,true),weekStarts=[-21,-14,-7,0].map(v=>civil(mon,v));const data=await Promise.all(weekStarts.map(d=>get(c,d,'week')));if(!same(n,c))return;canonicalTrend={weekStarts,data};drawTrend(c);}
 async function readCapacity(n,c){try{const r=await rpc('cl360_saas_recruiter_dashboard_capacity',{p_workspace:c.workspace}),d=r.data;if(!same(n,c))return;if(r.error||!d||d.workspace_id!==c.workspace||d.recruiter_id!==c.user||d.source!=='assigned_capacity_and_verified_last_message_v1'||!int(d.assigned_vacancies)||d.assigned_vacancies!==catalog()?.vacancies||!int(d.assigned_positions)||(d.last_inbound_threads!==null&&!int(d.last_inbound_threads))||(d.excluded_test_threads!==null&&!int(d.excluded_test_threads)))throw Error('capacity');capacity=d;card('positions',d.assigned_positions);card('messages',d.last_inbound_threads);testNote(d.excluded_test_threads);priority()}catch{if(same(n,c)){capacity=null;card('positions',null);card('messages',null);testNote(null);priority()}}}
 function open(){const c=context();if(!c?.user||!c.workspace||!c.active)return;const n=++gen;current={n,c};priority();void readCapacity(n,c);void readPeriod(n,c,period);void readTrend(n,c);}
 for(const b of by('dashboard-period').querySelectorAll('button'))b.addEventListener('click',()=>{if(!current||!same(current.n,current.c)||!Object.hasOwn(names,b.dataset.period))return;period=b.dataset.period;for(const x of by('dashboard-period').querySelectorAll('button'))x.setAttribute('aria-pressed',String(x===b));void readPeriod(current.n,current.c,period)});
 return {reset,leave,open,setInventory,setToday};
}
window.cl360Dashboard={mount,icon};
})();
