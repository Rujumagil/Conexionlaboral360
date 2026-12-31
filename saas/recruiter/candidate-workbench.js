(()=>{'use strict';
const $=id=>document.getElementById(id),label={all:'Todos',attention:'Por atender',process:'En proceso',quality_review:'Por validar entrega',quality_ready:'Listos para revisión de entrega',hired:'Contratados',closed:'Cerrados'};
const terminal=r=>['hired','closed'].includes(r.stage);
const canon=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es-MX').trim();
const day=d=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
const date=v=>v?new Date(v).toLocaleString('es-MX',{timeZone:'America/Mexico_City',dateStyle:'medium',timeStyle:'short'}):'Sin fecha registrada';
const validDate=v=>v===null||typeof v==='string'&&Number.isFinite(Date.parse(v));
// Activity and next action are derived only from the scoped, version-matched server snapshot.
const kind=(r,p,now)=>{
 if(terminal(r))return 'done';
 const today=day(now),due=p?.due_at,interview=p?.interview_at;
 if(due&&Date.parse(due)<now)return 'overdue';
 if(due&&day(new Date(due))===today||interview&&day(new Date(interview))===today)return 'today';
 if(p&&!due&&!interview&&p.activity_at&&now-Date.parse(p.activity_at)>=86400000)return 'stale';
 if(r.stage==='new'&&!interview)return 'new';
 if(p&&!due&&!interview)return 'gap';
 return 'open';
};
const ranks={overdue:0,today:1,stale:2,new:3,gap:4,open:5,done:6};
const attention=(r,p,now)=>ranks[kind(r,p,now)]<=4;
const qualityKeys=['requirements','availability','mobility','documents','consent'];
const qualityLabels={requirements:'Requisitos del puesto contrastados con la ficha y entrevista',availability:'Disponibilidad y turno confirmados',mobility:'Traslado compatible validado (incluye ida y regreso)',documents:'Documentación lista para presentar físicamente',consent:'Consentimiento de contacto y entrega al reclutador verificado'};
const isQualityRow=r=>r&&typeof r.application_id==='string'&&Number.isSafeInteger(r.application_version)&&r.application_version>0&&Number.isSafeInteger(r.review_version)&&r.review_version>=0&&['ready','review'].includes(r.status)&&r.checks&&Object.keys(r.checks).length===5&&qualityKeys.every(k=>typeof r.checks[k]==='boolean')&&(r.status==='ready')===qualityKeys.every(k=>r.checks[k]);
function parseQuality(d,c){if(!d||d.workspace_id!==c.workspace||d.recruiter_id!==c.user||!Array.isArray(d.rows)||d.rows.length>200||!d.rows.every(isQualityRow)||new Set(d.rows.map(r=>r.application_id)).size!==d.rows.length)return null;return new Map(d.rows.map(r=>[r.application_id,r]));}
function mount(context,rpc,rerender,openHome){
 let generation=0,view='all',info=new Map(),asOf=null,available=false,page=1,signature='',quality=new Map(),qualityAvailable=false;
 const home=$('candidate-next-action-home');
 const root=$('candidate-states'),overview=$('candidate-overview-summary'),filters=$('candidate-filter-details'),status=$('candidate-priority-status'),register=$('candidate-register-open'),body=$('candidate-register-body');
 function registration(show){body.hidden=!show;register.setAttribute('aria-expanded',String(show));register.textContent=show?'Cerrar registro':'Registrar candidato';}
 register.onclick=()=>{registration(body.hidden);if(!body.hidden)$('person').focus()};
 const buttons=Object.entries(label).map(([k,v])=>{const b=document.createElement('button');b.type='button';b.dataset.candidateView=k;b.textContent=v;b.onclick=()=>{view=k;page=1;rerender()};root.append(b);return b;});
 function clear(){generation++;if(home){home.hidden=true;home.replaceChildren();}info.clear();quality.clear();qualityAvailable=false;asOf=null;available=false;view='all';page=1;signature='';registration(false);status.textContent='';if(overview)overview.textContent='';if(filters)filters.open=!!window.matchMedia?.('(min-width: 941px)').matches;}
 function wantAll(){view='all';page=1}
 function qualityRow(r){const q=quality.get(r.id);return qualityAvailable&&q?.application_version===r.version?q:null}
 function filterQuality(r,k){const q=qualityRow(r);return !!q&&(k==='quality_ready'?q.status==='ready':q.status==='review')}
 function qualityLabel(r){const q=qualityRow(r);return q?(q.status==='ready'?'Listo para revisión de entrega':'Entrega por validar'):'Calidad sin verificar';}
 function mountQuality(host,r,visible){const c=context(),q=qualityRow(r),token=generation;
  const alive=()=>token===generation&&context().user===c.user&&context().workspace===c.workspace&&context().rows.some(x=>x.id===r.id&&x.version===r.version)&&visible()&&host.isConnected;
  const title=document.createElement('strong');title.textContent='Control de entrega · revisión humana';host.append(title);const state=document.createElement('p');state.setAttribute('role','status');state.textContent=qualityLabel(r);host.append(state);
  if(!q){const p=document.createElement('p');p.textContent='No hay una revisión de calidad verificable para esta postulación activa. Actualiza el panel; no implica rechazo.';host.append(p);return;}
  const inputs={};for(const k of qualityKeys){const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.checked=q.checks[k];input.setAttribute('aria-label',qualityLabels[k]);label.append(input,document.createTextNode(' '+qualityLabels[k]));host.append(label);inputs[k]=input;}
  const note=document.createElement('p');note.textContent='Marca solo información verificada. No adjuntes documentos ni datos sensibles. Guardar no envía datos a terceros ni cambia la etapa.';host.append(note);
  const save=document.createElement('button');save.type='button';save.textContent='Guardar revisión de calidad';host.append(save);
  save.onclick=async()=>{if(!alive()||save.disabled)return;save.disabled=true;state.textContent='Guardando revisión…';const flags=Object.fromEntries(qualityKeys.map(k=>[k,inputs[k].checked]));
  try{const out=await rpc('cl360_candidate_delivery_quality_save',{p_workspace:c.workspace,p_application:r.id,p_application_version:r.version,p_review_version:q.review_version,p_requirements:flags.requirements,p_availability:flags.availability,p_mobility:flags.mobility,p_documents:flags.documents,p_consent:flags.consent});if(!alive())return;const d=out?.data;if(out?.error||d?.application_id!==r.id||d.application_version!==r.version||d.review_version!==q.review_version+1||d.status!==(qualityKeys.every(k=>flags[k])?'ready':'review'))throw Error();state.textContent='Revisión guardada. No se realizó ningún envío.';void load();}
  catch{if(alive()){state.textContent='No se confirmó la revisión. Actualiza antes de volver a guardar.';save.disabled=false;}}};
 }
 function list(rows,matching,query){const now=asOf??new Date();if(signature!==query){signature=query;page=1}const selected=matching.filter(r=>view==='all'||view==='attention'&&attention(r,info.get(r.id),now)||view==='process'&&!terminal(r)&&(r.stage!=='new'||!!info.get(r.id)?.interview_at)||view.startsWith('quality_')&&filterQuality(r,view)||view===r.stage);
  for(const b of buttons){const k=b.dataset.candidateView,n=rows.filter(r=>k==='all'||k==='attention'&&attention(r,info.get(r.id),now)||k==='process'&&!terminal(r)&&(r.stage!=='new'||!!info.get(r.id)?.interview_at)||k.startsWith('quality_')&&filterQuality(r,k)||k===r.stage).length;const title=document.createElement('span'),count=document.createElement('strong');title.className='candidate-view-name';title.textContent=label[k];count.className='candidate-view-count';count.textContent=n;const sep=document.createElement('span');sep.className='candidate-view-separator';sep.textContent=' · ';b.replaceChildren(title,sep,count);b.setAttribute('aria-label',label[k]+' · '+n);b.setAttribute('aria-pressed',String(view===k));if(k.startsWith('quality_'))b.disabled=!qualityAvailable;}
  if(overview){
   const keys=rows.map(r=>kind(r,info.get(r.id),now)),overdue=keys.filter(k=>k==='overdue').length,today=keys.filter(k=>k==='today').length,fresh=keys.filter(k=>k==='new').length,stale=keys.filter(k=>k==='stale').length,gaps=keys.filter(k=>k==='gap').length,unverified=rows.filter(r=>!terminal(r)&&!info.has(r.id)).length;
   const phrase=(n,s,p)=>n+' '+(n===1?s:p);
   if(home){
    home.replaceChildren();home.hidden=!(available&&(stale+gaps)>0);
    if(!home.hidden){const title=document.createElement('strong'),detail=document.createElement('p'),link=document.createElement('button');title.textContent=phrase(stale+gaps,'postulación sin próxima acción','postulaciones sin próxima acción');detail.textContent=stale+' con última actividad hace 24 h o más · Cartera cargada'+(unverified?' · '+unverified+' sin fechas verificadas':'')+'.';link.type='button';link.className='web-attention-refresh';link.textContent='Ver por atender';link.onclick=()=>{view='attention';page=1;openHome?.();rerender();};home.append(title,detail,link);}
   }

   const parts=[overdue&&phrase(overdue,'seguimiento vencido','seguimientos vencidos'),today&&phrase(today,'acción de hoy','acciones de hoy'),stale&&phrase(stale,'sin acción pendiente (24 h o más)','sin acción pendiente (24 h o más)'),fresh&&phrase(fresh,'por contactar','por contactar'),gaps&&phrase(gaps,'sin próxima acción','sin próxima acción'),unverified&&phrase(unverified,'sin fechas verificadas','sin fechas verificadas')].filter(Boolean);
   overview.textContent=parts.length?parts.join(' · '):rows.length?(available&&rows.every(r=>info.has(r.id))?'Sin prioridad inmediata registrada en la cartera cargada.':'Próximas acciones sin verificar.'):'Aún no hay postulaciones en la cartera.';
  }
  const sorted=selected.sort((a,b)=>{const ka=ranks[kind(a,info.get(a.id),now)],kb=ranks[kind(b,info.get(b.id),now)];const aa=info.get(a.id),bb=info.get(b.id);const nearest=p=>Math.min(p?.due_at?Date.parse(p.due_at):Infinity,p?.interview_at?Date.parse(p.interview_at):Infinity);const chronological=p=>p?.activity_at?Date.parse(p.activity_at):Infinity;return ka-kb||(ka<=1?nearest(aa)-nearest(bb):0)||(ka>=2&&ka<=4?chronological(aa)-chronological(bb):0)||(Date.parse(b.updated_at)||0)-(Date.parse(a.updated_at)||0)||String(a.id).localeCompare(String(b.id))});const pages=Math.max(1,Math.ceil(sorted.length/5));page=Math.min(page,pages);$('candidate-page-info').textContent='Página '+page+' de '+pages+' · '+sorted.length+' resultados';$('candidate-prev').disabled=page===1;$('candidate-next').disabled=page===pages;return {rows:sorted.slice((page-1)*5,page*5),total:sorted.length};}
 $('candidate-prev').onclick=()=>{if(page>1){page--;rerender()}};$('candidate-next').onclick=()=>{page++;rerender()};
 function describe(r){const p=info.get(r.id),k=kind(r,p,asOf??new Date()),items=[];if(p?.due_at)items.push(['Seguimiento',date(p.due_at)]);if(p?.interview_at)items.push(['Cita próxima',date(p.interview_at)]);const heading=k==='overdue'?'Seguimiento vencido':k==='today'?(p?.interview_at&&day(new Date(p.interview_at))===day(asOf??new Date())?'Entrevista de hoy':'Acción de hoy'):k==='done'?'Etapa final':p?.interview_at?'Entrevista agendada':k==='stale'?(r.stage==='new'?'Por contactar · 24 h o más':'Sin próxima acción · 24 h o más'):k==='new'?'Por contactar':k==='gap'?'Sin próxima acción':p?.due_at||p?.interview_at?'Acción programada':available&&p?'Sin tarea o cita pendiente':'Próxima acción sin verificar';
 if((k==='stale'||k==='gap')&&p){items.push(['Última actividad',date(p.activity_at)]);items.push(['Siguiente paso',r.stage==='new'?'Contactar por un canal autorizado y registrar el resultado.':'Revisar expediente y programar una tarea o entrevista si corresponde.']);}
 return {k,heading,items,activity:date(p?.activity_at??r.updated_at),verified:available&&!!p};}
 async function load(){const c=context(),n=++generation;if(!c.user||!c.workspace)return;info.clear();quality.clear();qualityAvailable=false;if(view.startsWith('quality_'))view='all';asOf=null;available=false;status.textContent='Consultando próximas acciones…';rerender();try{const [{data,error},qualityResponse]=await Promise.all([rpc('cl360_saas_candidate_workbench',{p_workspace:c.workspace}),Promise.resolve().then(()=>rpc('cl360_candidate_delivery_quality_queue',{p_workspace:c.workspace})).catch(()=>null)]);const same=()=>n===generation&&context().user===c.user&&context().workspace===c.workspace;if(!same())return;
 if(error||!data||data.workspace_id!==c.workspace||data.recruiter_id!==c.user||!validDate(data.as_of)||!data.as_of||!Array.isArray(data.rows)||data.rows.length>200)throw Error();
 const current=new Map(context().rows.map(r=>[r.id,r]));for(const p of data.rows){if(!p||typeof p.id!=='string'||!validDate(p.due_at)||!validDate(p.interview_at)||!validDate(p.activity_at)||info.has(p.id))throw Error();const r=current.get(p.id);if(r&&r.version===p.version&&r.stage===p.stage)info.set(p.id,p);}
 const parsed=qualityResponse&&!qualityResponse.error?parseQuality(qualityResponse.data,c):null;if(parsed){quality=parsed;qualityAvailable=true;}asOf=new Date(data.as_of);available=true;status.textContent='Orden: vencidos, hoy, sin acción 24 h, nuevos y sin próxima acción · Hora CDMX.';rerender();
 }catch{if(n===generation&&context().user===c.user&&context().workspace===c.workspace){info.clear();asOf=null;available=false;status.textContent='Fechas aún sin verificar · Se muestran las etapas registradas.';rerender();}}}
 return {clear,registration,load,list,describe,wantAll,canon,mountQuality,qualityLabel,isAll:()=>view==='all'};
}
window.cl360CandidateWorkbench={mount,canon,parseQuality};
})();
