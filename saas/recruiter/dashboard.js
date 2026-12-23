(()=>{'use strict';
const NS='http://www.w3.org/2000/svg';
const paths={vacantes:'M4 7h16v13H4z M9 7V4h6v3 M4 12h16',candidatos:'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M5 20c0-4 3-6 7-6s7 2 7 6',agenda:'M4 6h16v14H4z M8 3v6 M16 3v6 M4 10h16 M8 14h3 M13 14h3',seguimientos:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18 M12 7v5l3 2',positions:'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z',messages:'M4 4h16v12H10l-6 4z M8 8h8 M8 12h5'};
function icon(metric){const svg=document.createElementNS(NS,'svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('class','dashboard-icon');const p=document.createElementNS(NS,'path');p.setAttribute('d',paths[metric]||paths.vacantes);p.setAttribute('fill','none');p.setAttribute('stroke','currentColor');p.setAttribute('stroke-width','1.8');p.setAttribute('stroke-linecap','round');p.setAttribute('stroke-linejoin','round');svg.append(p);return svg}
const by=id=>document.getElementById(id),el=(tag,txt)=>{let n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;return n};
const int=x=>Number.isSafeInteger(x)&&x>=0;
const zone='America/Mexico_City';
function today(){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const get=k=>parts.find(x=>x.type===k)?.value;return get('year')+'-'+get('month')+'-'+get('day')}
function civil(v,delta=0,monday=false){const d=new Date(v+'T00:00:00Z');if(!Number.isFinite(+d))throw Error('date');if(monday)d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);d.setUTCDate(d.getUTCDate()+delta);return d.toISOString().slice(0,10)}
const dayLabel=v=>new Intl.DateTimeFormat('es-MX',{day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(v+'T12:00:00Z'));
function mount(context,rpc,catalog){
 if(!by('dashboard-period'))return null;
 let gen=0,period='week',inventory=null,daily=null,capacity=null,current=null;
 let periodVersion=0;
 const names={day:'Hoy',week:'Semana',month:'Mes'};
 const same=(n,c)=>n===gen&&context()?.active&&context()?.workspace===c.workspace&&context()?.user===c.user;
 function clearMetrics(){by('dashboard-period-label').textContent='Consultando periodo…';by('dashboard-period-metrics').replaceChildren();by('dashboard-attendance').replaceChildren();by('dashboard-trend').replaceChildren(el('p','Consultando tendencia…'));}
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
   ['conversaciones',capacity?.last_inbound_threads,'Conversaciones cuya última entrada sigue sin respuesta registrada']
  ];
  for(const [area,n,label] of values){if(!int(n)||n===0)continue;const a=el('a');a.href='#'+area;a.className='dashboard-priority';a.append(icon(area==='conversaciones'?'messages':area),el('span',label),el('strong',String(n)));root.append(a);}
  const verified=int(values[0][1])&&int(values[1][1])&&int(values[2][1]);if(!root.children.length)root.append(el('p',verified?'Sin pendientes verificados de agenda, contacto o seguimiento.':'Algunos datos de prioridades todavía no se han verificado.'));
  if(!int(capacity?.last_inbound_threads)&&context()?.role==='recruiter')root.append(el('p','Consulta la bandeja: indicador de respuestas pendientes sin verificar.'));
 }
 function metric(label,val){let n=el('article');n.className='dashboard-period-metric';n.append(el('span',label),el('strong',int(val)?String(val):'Sin datos'));return n;}
 function verified(d,c,anchor,p){const k=d?.data;return !d?.error&&k&&k.workspace_id===c.workspace&&k.recruiter_id===c.user&&k.source==='saas_recorded_events_v1'&&k.zone===zone&&k.anchor===anchor&&k.period===p&&typeof k.start_date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(k.start_date)&&Number.isFinite(Date.parse(k.start_date))&&typeof k.end_date_exclusive==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(k.end_date_exclusive)&&Number.isFinite(Date.parse(k.end_date_exclusive))&&[k.applications?.applications_created,k.applications?.hires,k.interviews?.scheduled,k.interviews?.attended,k.interviews?.no_show,k.followups?.completed].every(int)?k:null;}
 async function get(c,anchor,p){try{return verified(await rpc('cl360_saas_recruiter_kpis',{p_workspace:c.workspace,p_anchor:anchor,p_period:p,p_zone:zone}),c,anchor,p)}catch{return null}}
 function drawPeriod(k,p){const root=by('dashboard-period-metrics'),st=by('dashboard-period-label'),att=by('dashboard-attendance');root.replaceChildren();att.replaceChildren();
  st.textContent=k?names[p]+' · '+dayLabel(k.start_date)+'–'+dayLabel(civil(k.end_date_exclusive,-1))+' · Ciudad de México':'No fue posible verificar el periodo.';
  for(const [l,v] of [['Postulaciones registradas',k?.applications?.applications_created],['Contrataciones confirmadas',k?.applications?.hires],['Entrevistas agendadas',k?.interviews?.scheduled],['Seguimientos completados',k?.followups?.completed]])root.append(metric(l,v));
  const a=k?.interviews?.attended,b=k?.interviews?.no_show;const title=el('h3','Asistencia a entrevistas');att.append(title);
  if(!int(a)||!int(b)){att.append(el('p','Sin datos verificados.'));return;}
  if(a+b===0){att.append(el('p','Sin entrevistas con resultado de asistencia en el periodo.'));return;}
  const rate=Math.round(100*a/(a+b));const track=el('progress');track.max=a+b;track.value=a;track.setAttribute('aria-label','Asistencia '+a+' de '+(a+b));att.append(el('strong',rate+'%'),track,el('p',a+' asistieron · '+b+' no asistieron · '+(a+b)+' citas con resultado.'));
 }
 async function readPeriod(n,c,p){const v=++periodVersion,anchor=today();by('dashboard-period-label').textContent='Consultando '+names[p].toLowerCase()+'…';by('dashboard-period-metrics').replaceChildren();by('dashboard-attendance').replaceChildren();const d=await get(c,anchor,p);if(same(n,c)&&v===periodVersion)drawPeriod(d,p);}
 async function readTrend(n,c){const mon=civil(today(),0,true);const weekStarts=[-21,-14,-7,0].map(v=>civil(mon,v));const data=await Promise.all(weekStarts.map(d=>get(c,d,'week')));if(!same(n,c))return;const holder=by('dashboard-trend');holder.replaceChildren();const max=Math.max(1,...data.filter(Boolean).map(x=>x.applications.hires));const list=el('div');list.className='dashboard-bars';data.forEach((k,i)=>{const item=el('div');item.className='dashboard-bar-item';const count=k?.applications?.hires;const val=el('strong',int(count)?String(count):'—');const chart=el('div');chart.className='dashboard-bar-track';const bar=el('div');bar.className=int(count)?'dashboard-bar':'dashboard-bar unavailable';bar.style.height=int(count)?Math.max(count/max*100,count===0?3:0)+'%':'100%';bar.setAttribute('aria-hidden','true');chart.append(bar);item.append(val,chart,el('span',dayLabel(weekStarts[i])+(i===3?' · actual':'')));list.append(item)});holder.append(list);if(data.some(x=>!x))holder.append(el('p','—: semana sin datos verificados.'));if(data.every(x=>x&&x.applications.hires===0))holder.append(el('p','No hay contrataciones confirmadas en estas semanas del centro nuevo.'))}
 async function readCapacity(n,c){try{const r=await rpc('cl360_saas_recruiter_dashboard_capacity',{p_workspace:c.workspace}),d=r.data;if(!same(n,c))return;if(r.error||!d||d.workspace_id!==c.workspace||d.recruiter_id!==c.user||d.source!=='assigned_capacity_and_verified_last_message_v1'||!int(d.assigned_vacancies)||d.assigned_vacancies!==catalog()?.vacancies||!int(d.assigned_positions)||(d.last_inbound_threads!==null&&!int(d.last_inbound_threads))||(d.excluded_test_threads!==null&&!int(d.excluded_test_threads)))throw Error('capacity');capacity=d;card('positions',d.assigned_positions);card('messages',d.last_inbound_threads);testNote(d.excluded_test_threads);priority()}catch{if(same(n,c)){capacity=null;card('positions',null);card('messages',null);testNote(null);priority()}}}
 function open(){const c=context();if(!c?.user||!c.workspace||!c.active)return;const n=++gen;current={n,c};priority();void readCapacity(n,c);void readPeriod(n,c,period);void readTrend(n,c);}
 for(const b of by('dashboard-period').querySelectorAll('button'))b.addEventListener('click',()=>{if(!current||!same(current.n,current.c)||!Object.hasOwn(names,b.dataset.period))return;period=b.dataset.period;for(const x of by('dashboard-period').querySelectorAll('button'))x.setAttribute('aria-pressed',String(x===b));void readPeriod(current.n,current.c,period)});
 return {reset,leave,open,setInventory,setToday};
}
window.cl360Dashboard={mount,icon};
})();
