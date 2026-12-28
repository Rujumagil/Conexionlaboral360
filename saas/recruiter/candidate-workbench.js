(()=>{'use strict';
const $=id=>document.getElementById(id),label={all:'Todos',attention:'Por atender',process:'En proceso',hired:'Contratados',closed:'Cerrados'};
const terminal=r=>['hired','closed'].includes(r.stage);
const canon=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es-MX').trim();
const day=d=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
const date=v=>v?new Date(v).toLocaleString('es-MX',{timeZone:'America/Mexico_City',dateStyle:'medium',timeStyle:'short'}):'Sin fecha registrada';
const validDate=v=>v===null||typeof v==='string'&&Number.isFinite(Date.parse(v));
const kind=(r,p,now)=>{const today=day(now),due=p?.due_at,interview=p?.interview_at;if(due&&Date.parse(due)<now)return 'overdue';if(due&&day(new Date(due))===today||interview&&day(new Date(interview))===today)return 'today';if(r.stage==='new'&&!interview)return 'new';return terminal(r)?'done':'open'};
const ranks={overdue:0,today:1,new:2,open:3,done:4};
function mount(context,rpc,rerender){
 let generation=0,view='all',info=new Map(),asOf=null,available=false,page=1,signature='';
 const root=$('candidate-states'),overview=$('candidate-overview-summary'),filters=$('candidate-filter-details'),status=$('candidate-priority-status'),register=$('candidate-register-open'),body=$('candidate-register-body');
 function registration(show){body.hidden=!show;register.setAttribute('aria-expanded',String(show));register.textContent=show?'Cerrar registro':'Registrar candidato';}
 register.onclick=()=>{registration(body.hidden);if(!body.hidden)$('person').focus()};
 const buttons=Object.entries(label).map(([k,v])=>{const b=document.createElement('button');b.type='button';b.dataset.candidateView=k;b.textContent=v;b.onclick=()=>{view=k;page=1;rerender()};root.append(b);return b;});
 function clear(){generation++;info.clear();asOf=null;available=false;view='all';page=1;signature='';registration(false);status.textContent='';if(overview)overview.textContent='';if(filters)filters.open=!!window.matchMedia?.('(min-width: 941px)').matches;}
 function wantAll(){view='all';page=1}
 function list(rows,matching,query){const now=asOf??new Date();if(signature!==query){signature=query;page=1}const selected=matching.filter(r=>view==='all'||view==='attention'&&ranks[kind(r,info.get(r.id),now)]<=2||view==='process'&&!terminal(r)&&(r.stage!=='new'||!!info.get(r.id)?.interview_at)||view===r.stage);
  for(const b of buttons){const k=b.dataset.candidateView,n=rows.filter(r=>k==='all'||k==='attention'&&ranks[kind(r,info.get(r.id),now)]<=2||k==='process'&&!terminal(r)&&(r.stage!=='new'||!!info.get(r.id)?.interview_at)||k===r.stage).length;const title=document.createElement('span'),count=document.createElement('strong');title.className='candidate-view-name';title.textContent=label[k];count.className='candidate-view-count';count.textContent=n;const sep=document.createElement('span');sep.className='candidate-view-separator';sep.textContent=' · ';b.replaceChildren(title,sep,count);b.setAttribute('aria-label',label[k]+' · '+n);b.setAttribute('aria-pressed',String(view===k));}
  if(overview){
   const keys=rows.map(r=>kind(r,info.get(r.id),now)),overdue=keys.filter(k=>k==='overdue').length,today=keys.filter(k=>k==='today').length,fresh=keys.filter(k=>k==='new').length;
   const phrase=(n,s,p)=>n+' '+(n===1?s:p);
   const parts=[overdue&&phrase(overdue,'seguimiento vencido','seguimientos vencidos'),today&&phrase(today,'acción de hoy','acciones de hoy'),fresh&&phrase(fresh,'por contactar','por contactar')].filter(Boolean);
   overview.textContent=parts.length?parts.join(' · '):rows.length?(available&&rows.every(r=>info.has(r.id))?'Sin prioridad inmediata registrada en la cartera cargada.':'Próximas acciones sin verificar.'):'Aún no hay postulaciones en la cartera.';
  }
  const sorted=selected.sort((a,b)=>{const ka=ranks[kind(a,info.get(a.id),now)],kb=ranks[kind(b,info.get(b.id),now)];const aa=info.get(a.id),bb=info.get(b.id);const nearest=p=>Math.min(p?.due_at?Date.parse(p.due_at):Infinity,p?.interview_at?Date.parse(p.interview_at):Infinity);return ka-kb||(ka<=1?nearest(aa)-nearest(bb):0)||(Date.parse(b.updated_at)||0)-(Date.parse(a.updated_at)||0)||String(a.id).localeCompare(String(b.id))});const pages=Math.max(1,Math.ceil(sorted.length/5));page=Math.min(page,pages);$('candidate-page-info').textContent='Página '+page+' de '+pages+' · '+sorted.length+' resultados';$('candidate-prev').disabled=page===1;$('candidate-next').disabled=page===pages;return {rows:sorted.slice((page-1)*5,page*5),total:sorted.length};}
 $('candidate-prev').onclick=()=>{if(page>1){page--;rerender()}};$('candidate-next').onclick=()=>{page++;rerender()};
 function describe(r){const p=info.get(r.id),k=kind(r,p,asOf??new Date()),items=[];if(p?.due_at)items.push(['Seguimiento',date(p.due_at)]);if(p?.interview_at)items.push(['Cita próxima',date(p.interview_at)]);const heading=k==='overdue'?'Seguimiento vencido':k==='today'?(p?.interview_at&&day(new Date(p.interview_at))===day(asOf??new Date())?'Entrevista de hoy':'Acción de hoy'):p?.interview_at?'Entrevista agendada':k==='new'?'Por contactar':k==='done'?'Etapa final':p?.due_at||p?.interview_at?'Acción programada':available&&p?'Sin tarea o cita pendiente':'Próxima acción sin verificar';
 return {k,heading,items,activity:date(p?.activity_at??r.updated_at),verified:available&&!!p};}
 async function load(){const c=context(),n=++generation;if(!c.user||!c.workspace)return;info.clear();asOf=null;available=false;status.textContent='Consultando próximas acciones…';rerender();try{const {data,error}=await rpc('cl360_saas_candidate_workbench',{p_workspace:c.workspace});const same=()=>n===generation&&context().user===c.user&&context().workspace===c.workspace;if(!same())return;
 if(error||!data||data.workspace_id!==c.workspace||data.recruiter_id!==c.user||!validDate(data.as_of)||!data.as_of||!Array.isArray(data.rows)||data.rows.length>200)throw Error();
 const current=new Map(context().rows.map(r=>[r.id,r]));for(const p of data.rows){if(!p||typeof p.id!=='string'||!validDate(p.due_at)||!validDate(p.interview_at)||!validDate(p.activity_at)||info.has(p.id))throw Error();const r=current.get(p.id);if(r&&r.version===p.version&&r.stage===p.stage)info.set(p.id,p);}
 asOf=new Date(data.as_of);available=true;status.textContent='Orden: vencidos, hoy, nuevos y abiertos · Hora CDMX.';rerender();
 }catch{if(n===generation&&context().user===c.user&&context().workspace===c.workspace){info.clear();asOf=null;available=false;status.textContent='Fechas aún sin verificar · Se muestran las etapas registradas.';rerender();}}}
 return {clear,registration,load,list,describe,wantAll,canon,isAll:()=>view==='all'};
}
window.cl360CandidateWorkbench={mount,canon};
})();
