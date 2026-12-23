(()=>{'use strict';
const el=(tag,t)=>{const e=document.createElement(tag);if(t!==undefined)e.textContent=t;return e};
const int=v=>Number.isSafeInteger(v)&&v>=0,uuid=v=>typeof v==='string'&&/^[0-9a-f-]{36}$/i.test(v);
const norm=v=>String(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es-MX');
const stageNames={new_count:'Nuevo',contacted_count:'Contactado',interview_count:'Entrevista',evaluation_count:'Evaluación',hired_stage_count:'Contratado · etapa',closed_count:'Cerrado'};
const icon=k=>window.cl360Dashboard?.icon(k)||el('span');
function mount(context,rpc,actions){
 const root=document.getElementById('workbench-vacancies-list'),summary=document.getElementById('vacancy-center-summary'),filters=document.getElementById('vacancy-center-filters'),query=document.getElementById('vacancy-center-search'),status=document.getElementById('vacancy-center-status'),notice=document.getElementById('vacancy-center-notice');
 if(!root||!summary||!filters)return null;let gen=0,result=null;
 function reset(){gen++;result=null;summary.replaceChildren();filters.hidden=true;query.value='';status.value='all';notice.textContent='';}
 const same=(n,c)=>n===gen&&context()?.active&&context()?.workspace===c.workspace&&context()?.user===c.user;
 function action(label,path,call){const a=el('a',label);a.href=path;a.className='vacancy-action';a.onclick=e=>{if(e.defaultPrevented||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();call()};return a}
 function metric(label,v,key){const n=el('article');n.append(icon(key),el('span',label),el('strong',int(v)?String(v):'Sin datos'));return n;}
 function fallback(c){root.replaceChildren();summary.replaceChildren(metric('Activas asignadas',c.catalog.length,'vacantes'),metric('Plazas objetivo',null,'positions'),metric('Postulaciones vinculadas',null,'candidatos'),metric('Contrataciones confirmadas',null,'positions'));filters.hidden=true;
  for(const v of c.catalog){const card=el('li');card.className='vacancy-card';const h=el('h3',v.title);card.append(el('span','Activa · '+v.code),h,el('p',v.location),el('p','Detalle de plazas y resultados pendiente de verificar.'),action('Registrar candidato','#candidatos',()=>actions.register(v.id)));root.append(card);}
  if(!root.children.length)root.append(el('li','No hay vacantes activas asignadas.'));
 }
 function verify(d,c){
  if(!d||d.workspace_id!==c.workspace||d.recruiter_id!==c.user||d.source!=='assigned_vacancies_linked_apps_v1'||typeof d.can_edit!=='boolean'||!Array.isArray(d.vacancies)||d.vacancies.length>1000||!Array.isArray(d.recent_links)||d.recent_links.length>200)return false;
  const ids=new Set(d.vacancies.map(v=>v.id)),active=d.vacancies.filter(v=>v.status==='active');if(ids.size!==d.vacancies.length||active.length!==c.catalog.length||!c.catalog.every(x=>active.some(v=>v.id===x.id)))return false;
  if(!d.vacancies.every(v=>window.cl360VacancyEditor.valid(v)&&['total','confirmed_hires','upcoming_interviews',...Object.keys(stageNames)].every(k=>int(v[k]))&&v.confirmed_hires<=v.hired_stage_count&&Object.keys(stageNames).reduce((s,k)=>s+v[k],0)===v.total))return false;
  return new Set(d.recent_links.map(r=>r.application_id)).size===d.recent_links.length&&d.recent_links.every(r=>uuid(r.application_id)&&ids.has(r.vacancy_id));
 }
 function render(){if(!result)return;root.replaceChildren();const q=norm(query.value.trim()),selected=status.value;const active=result.vacancies.filter(v=>v.status==='active'),closed=result.vacancies.length-active.length;
  const sum=k=>active.reduce((s,v)=>s+v[k],0);
  summary.replaceChildren(metric('Activas asignadas',active.length,'vacantes'),metric('Cerradas asignadas',closed,'vacantes'),metric('Plazas objetivo activas',sum('target'),'positions'),metric('Postulaciones vinculadas activas',sum('total'),'candidatos'),metric('Contratos confirmados por mí · activas',sum('confirmed_hires'),'positions'),metric('Próximas entrevistas · activas',sum('upcoming_interviews'),'agenda'));
  const visible=result.vacancies.filter(v=>(selected==='all'||v.status===selected)&&(!q||norm(v.code+' '+v.title+' '+v.location).includes(q)));
  notice.textContent='Mostrando '+visible.length+' de '+result.vacancies.length+' vacantes con asignación vigente. Las plazas objetivo son del catálogo; los contratos y candidatos son de tu cartera vinculada.';
  for(const v of visible){const li=el('li');li.className='vacancy-card';const top=el('div');top.className='vacancy-card-heading';const intro=el('div'),code=el('p',v.code),h=el('h3',v.title),loc=el('p',v.location),badge=el('span',v.status==='active'?'Activa':'Cerrada');code.className='vacancy-code';badge.className='vacancy-state '+v.status;intro.append(code,h,loc);top.append(intro,badge);const disclosure=el('details');disclosure.className='vacancy-disclosure';const toggle=el('summary');toggle.setAttribute('aria-expanded','false');const quick=el('div');quick.className='vacancy-quick-facts';quick.append(el('span',v.target+' plazas objetivo'),el('span',v.total+' postulaciones'),el('span',v.confirmed_hires+' contratos propios'));toggle.append(top,quick);disclosure.append(toggle);disclosure.addEventListener('toggle',()=>toggle.setAttribute('aria-expanded',String(disclosure.open)));const detail=el('div');detail.className='vacancy-detail';
   const stats=el('div');stats.className='vacancy-card-stats';for(const [label,val] of [['Plazas objetivo',v.target],['Postulaciones vinculadas',v.total],['Contratos confirmados por mí',v.confirmed_hires],['Entrevistas próximas',v.upcoming_interviews]]){const n=el('div');n.append(el('span',label),el('strong',String(val)));stats.append(n);}detail.append(stats);
   const progress=el('div');progress.className='vacancy-card-progress';const meter=el('progress');meter.max=v.target;meter.value=Math.min(v.target,v.confirmed_hires);meter.setAttribute('aria-label',v.confirmed_hires+' contratos propios confirmados frente a '+v.target+' plazas objetivo');progress.append(el('strong','Avance de contratos propios / plazas objetivo'),meter,el('span',v.confirmed_hires+' / '+v.target+' · '+new Intl.NumberFormat('es-MX',{maximumFractionDigits:1}).format(v.confirmed_hires*100/v.target)+'%'),el('p','No es cobertura total: excluye contrataciones de otros reclutadores o historial sin vínculo a vacante.'));detail.append(progress);
   const pipe=el('div');pipe.className='vacancy-stage-mini';for(const [k,label] of Object.entries(stageNames)){const n=el('div');n.append(el('span',label),el('b',String(v[k])));pipe.append(n);}detail.append(pipe);
   const links=el('div');links.className='vacancy-card-actions';const linked=result.recent_links.filter(r=>r.vacancy_id===v.id).map(r=>r.application_id);
   if(v.status==='active')links.append(action('Registrar candidato','#candidatos',()=>actions.register(v.id)));links.append(action('Ver candidatos','#candidatos',()=>actions.focus(v,linked)),action('Abrir agenda general','#agenda',()=>actions.agenda()));
   if(result.can_edit){const b=el('button','Editar vacante');b.type='button';b.className='vacancy-edit-button';b.onclick=()=>actions.edit(v);links.append(b);}detail.append(links);disclosure.append(detail);li.append(disclosure);root.append(li);
  }
  if(!visible.length)root.append(el('li','No hay vacantes que coincidan con estos filtros.'));
 }
 async function enter(){reset();const c=context(),n=gen;if(!c?.active||!c.workspace||!c.user||!Array.isArray(c.catalog))return;fallback(c);notice.textContent='Verificando plazas y resultados de tus vacantes…';
  try{const r=await rpc('cl360_saas_my_vacancy_center',{p_workspace:c.workspace}),d=r.data;if(!same(n,c))return;if(r.error||!verify(d,c))throw Error();result=d;filters.hidden=false;render();}catch{if(same(n,c)){notice.textContent='No se pudo verificar el detalle de resultados. Las vacantes activas cargadas siguen disponibles.';}}
 }
 query.addEventListener('input',render);status.addEventListener('change',render);
 return {enter,reset};
}
window.cl360VacancyCenter={mount};
})();
