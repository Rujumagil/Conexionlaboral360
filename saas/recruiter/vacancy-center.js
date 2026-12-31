(()=>{'use strict';
const el=(tag,t)=>{const e=document.createElement(tag);if(t!==undefined)e.textContent=t;return e};
const int=v=>Number.isSafeInteger(v)&&v>=0,uuid=v=>typeof v==='string'&&/^[0-9a-f-]{36}$/i.test(v);
const norm=v=>String(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es-MX');
const stageNames={new_count:'Nuevo',contacted_count:'Contactado',interview_count:'Entrevista',evaluation_count:'Evaluación',hired_stage_count:'Contratado · etapa',closed_count:'Cerrado'};
const icon=k=>window.cl360Dashboard?.icon(k)||el('span');
function mount(context,rpc,actions){
 const root=document.getElementById('workbench-vacancies-list'),summary=document.getElementById('vacancy-center-summary'),filters=document.getElementById('vacancy-center-filters'),query=document.getElementById('vacancy-center-search'),status=document.getElementById('vacancy-center-status'),notice=document.getElementById('vacancy-center-notice');
 if(!root||!summary||!filters)return null;let gen=0,result=null,page=0,visibleRows=[];
 const compact=window.matchMedia?.('(max-width: 940px)');
 const pager=document.getElementById('vacancy-center-paging'),prev=document.getElementById('vacancy-page-prev'),next=document.getElementById('vacancy-page-next'),pageInfo=document.getElementById('vacancy-page-info'),chips=document.getElementById('vacancy-state-chips');
 const pageSize=()=>compact?.matches?5:Math.max(1,visibleRows.length);
 function paintPage(scroll=false){
  const total=visibleRows.length,size=pageSize(),pages=Math.max(1,Math.ceil(total/size));page=Math.min(Math.max(0,page),pages-1);
  for(const [i,row] of visibleRows.entries())row.hidden=i<page*size||i>=(page+1)*size;
  if(pager&&prev&&next&&pageInfo){pager.hidden=!compact?.matches||total<=size;prev.disabled=page===0;next.disabled=page>=pages-1;pageInfo.textContent=total?(page*size+1)+'–'+Math.min(total,(page+1)*size)+' de '+total:'0 vacantes';}
  if(result&&compact?.matches){const range=total?(page*size+1)+'–'+Math.min(total,(page+1)*size):'0';notice.textContent=range+' de '+total+' '+(total===result.vacancies.length?'vacantes':('resultados · '+result.vacancies.length+' asignadas'))+'.';}
  if(scroll)root.scrollIntoView?.({block:'start'});
 }
 function resetPage(){page=0;render();}
 prev?.addEventListener('click',()=>{if(page>0){page--;paintPage(true);}});
 next?.addEventListener('click',()=>{if((page+1)*pageSize()<visibleRows.length){page++;paintPage(true);}});
 compact?.addEventListener?.('change',()=>{page=0;paintPage();const more=summary.querySelector('.vacancy-summary-more');if(more)more.open=!compact.matches;});
 root.addEventListener('cl360:vacancy-reveal',e=>{const i=visibleRows.indexOf(e.target);if(i>=0){page=Math.floor(i/pageSize());paintPage();}});
 for(const button of chips?.querySelectorAll('button[data-vacancy-state]')||[])button.addEventListener('click',()=>{status.value=button.dataset.vacancyState;resetPage();});
 function paintChips(active,closed){for(const b of chips?.querySelectorAll('button[data-vacancy-state]')||[]){const key=b.dataset.vacancyState;b.setAttribute('aria-pressed',String(key===status.value));const count=b.querySelector('[data-vacancy-count]');if(count)count.textContent=String(key==='active'?active:key==='closed'?closed:active+closed);}}
 const dossierHost=el('section');dossierHost.hidden=true;summary.after(dossierHost);
 const dossierStudio=window.cl360VacancyDossiers?.mount(dossierHost,context,rpc);
 const conectalenHost=el('section');conectalenHost.hidden=true;summary.after(conectalenHost);const conectalenReview=window.cl360ConectalenReview?.mount(conectalenHost,context,rpc);
 const staffingHost=el('section');staffingHost.hidden=true;staffingHost.className='staffing-coverage';summary.before(staffingHost);
 async function readStaffing(n,c){
  if(c.workspace!==window.cl360Staffing?.gcWorkspace)return;
  try{
   const r=await rpc('cl360_saas_my_gc_staffing_snapshot',{p_workspace:c.workspace});if(!same(n,c))return;
   if(!r.error&&window.cl360Staffing.valid(r.data,c)){window.cl360Staffing.render(staffingHost,r.data,'vacancies');return;}
   const p=await rpc('cl360_saas_my_gc_staffing_pending',{p_workspace:c.workspace}),d=p.data;
   if(!same(n,c)||p.error||!d||d.source!=='gc_staffing_pending_v1'||d.workspace_id!==c.workspace||d.actor_id!==c.user||!uuid(d.snapshot_id))return;
   const x=d.summary;if(!x||!['services','authorized','covered','day','night','open_services','existing','new_services'].every(k=>int(x[k]))||x.services<1||x.services>1000||x.open_services!==x.existing+x.new_services||x.open_services>x.services||x.authorized!==x.covered+x.day+x.night)return;
   staffingHost.replaceChildren();staffingHost.hidden=false;
   const h=el('h3','Actualización de cobertura pendiente'),note=el('p','Archivo revisado: '+x.services+' servicios, '+x.authorized+' autorizados, '+x.covered+' cubiertos, '+x.day+' plazas de día y '+x.night+' de noche. Aplicar actualiza '+x.existing+' fichas existentes y agrega '+x.new_services+' servicios abiertos con asignación a tu cuenta. Los servicios cubiertos permanecen en cobertura. No publica anuncios ni modifica postulaciones anteriores.'),msg=el('p');msg.setAttribute('role','status');
   const button=el('button','Aplicar actualización de '+x.open_services+' vacantes');button.type='button';button.className='primary';staffingHost.append(h,note,button,msg);
   let attempted=false;button.onclick=async()=>{if(attempted||!same(n,c))return;if(!window.confirm('¿Aplicar la actualización de cartera ('+x.open_services+' vacantes, '+(x.day+x.night)+' plazas abiertas) sin publicar anuncios?'))return;
    attempted=true;button.disabled=true;msg.textContent='Aplicando actualización…';
    try{const a=await rpc('cl360_saas_apply_gc_staffing_snapshot',{p_workspace:c.workspace,p_snapshot:d.snapshot_id,p_add_new:true});if(!same(n,c))return;
      if(a.error||a.data?.created!==x.new_services||a.data?.updated!==x.existing||typeof a.data.already_applied!=='boolean')throw Error('update');
      msg.textContent='Actualización registrada.';actions.refresh?.();
    }catch{if(same(n,c))msg.textContent='Resultado no confirmado. Actualiza la página antes de continuar; no repitas el envío.';}
   };
  }catch{}
 }
 function reset(){conectalenReview?.reset();dossierStudio?.reset();gen++;result=null;page=0;visibleRows=[];root.replaceChildren();paintPage();staffingHost.hidden=true;staffingHost.replaceChildren();summary.replaceChildren();filters.hidden=true;query.value='';status.value='all';notice.textContent='';}
 const same=(n,c)=>n===gen&&context()?.active&&context()?.workspace===c.workspace&&context()?.user===c.user;
 function action(label,path,call){const a=el('a',label);a.href=path;a.className='vacancy-action';a.onclick=e=>{if(e.defaultPrevented||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();call()};return a}
 function metric(label,v,key){const n=el('article');n.append(icon(key),el('span',label),el('strong',int(v)?String(v):'Sin datos'));return n;}
 function drawSummary(primary,secondary=[]){summary.replaceChildren(...primary);if(!secondary.length)return;const more=el('details');more.className='vacancy-summary-more';more.open=!compact?.matches;const title=el('summary','Ver otros indicadores');const grid=el('div');grid.className='vacancy-summary-secondary';grid.append(...secondary);more.append(title,grid);summary.append(more);}
 
 function fallback(c){root.replaceChildren();visibleRows=[];summary.replaceChildren(metric('Activas asignadas',c.catalog.length,'vacantes'),metric('Plazas objetivo',null,'positions'),metric('Postulaciones vinculadas',null,'candidatos'),metric('Contrataciones confirmadas',null,'positions'));filters.hidden=true;
  for(const v of c.catalog){const card=el('li');card.className='vacancy-card';const h=el('h3',v.title);card.append(el('span','Activa · '+v.code),h,el('p',v.location),el('p','Detalle de plazas y resultados pendiente de verificar.'),action('Registrar candidato','#candidatos',()=>actions.register(v.id)));root.append(card);visibleRows.push(card);}
  if(!root.children.length)root.append(el('li','No hay vacantes activas asignadas.'));paintPage();
 }
 function verify(d,c){
  if(!d||d.workspace_id!==c.workspace||d.recruiter_id!==c.user||d.source!=='assigned_vacancies_linked_apps_v1'||typeof d.can_edit!=='boolean'||!Array.isArray(d.vacancies)||d.vacancies.length>1000||!Array.isArray(d.recent_links)||d.recent_links.length>200)return false;
  const ids=new Set(d.vacancies.map(v=>v.id)),active=d.vacancies.filter(v=>v.status==='active');if(ids.size!==d.vacancies.length||active.length!==c.catalog.length||!c.catalog.every(x=>active.some(v=>v.id===x.id)))return false;
  if(!d.vacancies.every(v=>window.cl360VacancyEditor.valid(v)&&['total','confirmed_hires','upcoming_interviews',...Object.keys(stageNames)].every(k=>int(v[k]))&&v.confirmed_hires<=v.hired_stage_count&&Object.keys(stageNames).reduce((s,k)=>s+v[k],0)===v.total))return false;
  return new Set(d.recent_links.map(r=>r.application_id)).size===d.recent_links.length&&d.recent_links.every(r=>uuid(r.application_id)&&ids.has(r.vacancy_id));
 }
 function render(){if(!result)return;root.replaceChildren();visibleRows=[];const q=norm(query.value.trim()),selected=status.value;const active=result.vacancies.filter(v=>v.status==='active'),closed=result.vacancies.length-active.length;
  const sum=k=>active.reduce((s,v)=>s+v[k],0);paintChips(active.length,closed);
  const expanded=summary.querySelector('.vacancy-summary-more')?.open===true;drawSummary([metric('Activas asignadas',active.length,'vacantes'),metric('Meta catálogo · no cobertura',sum('target'),'positions'),metric('Postulaciones vinculadas activas',sum('total'),'candidatos')],[metric('Cerradas asignadas',closed,'vacantes'),metric('Contratos confirmados por mí · activas',sum('confirmed_hires'),'positions'),metric('Próximas entrevistas · activas',sum('upcoming_interviews'),'agenda')]);if(expanded&&compact?.matches)summary.querySelector('.vacancy-summary-more').open=true;
  const visible=result.vacancies.filter(v=>(selected==='all'||v.status===selected)&&(!q||norm(v.code+' '+v.title+' '+v.location).includes(q)));
  notice.textContent=visible.length+' de '+result.vacancies.length+' vacantes asignadas · '+(visible.length===1?'resultado':'resultados')+' de búsqueda. Las cifras son de tu cartera vinculada.';
  for(const v of visible){const li=el('li');li.className='vacancy-card';li.id='vacancy-id-'+v.id;const top=el('div');top.className='vacancy-card-heading';const intro=el('div'),code=el('p',v.code),h=el('h3',v.title),loc=el('p',v.location),badge=el('span',v.status==='active'?'Activa':'Cerrada');code.className='vacancy-code';badge.className='vacancy-state '+v.status;intro.append(code,h,loc);const pending=/vigencia por confirmar/i.test(v.title);if(pending&&v.status==='active'){badge.textContent='Activa · revisar';badge.classList.add('review');badge.title='La ficha indica vigencia por confirmar; su estado en cartera permanece activo.';}top.append(intro,badge);const disclosure=el('details');disclosure.className='vacancy-disclosure';const toggle=el('summary');toggle.setAttribute('aria-expanded','false');const quick=el('div');quick.className='vacancy-quick-facts';const facts=[['plazas',v.target,v.target===1?'plaza objetivo':'plazas objetivo'],['postulaciones',v.total,v.total===1?'postulación':'postulaciones'],['contratos',v.confirmed_hires,v.confirmed_hires===1?'contrato propio':'contratos propios']];for(const [key,n,label] of facts){const fact=el('span');fact.dataset.fact=key;fact.append(el('strong',String(n)),document.createTextNode(' '+label));quick.append(fact);}toggle.append(top,quick);disclosure.append(toggle);disclosure.addEventListener('toggle',()=>toggle.setAttribute('aria-expanded',String(disclosure.open)));const detail=el('div');detail.className='vacancy-detail';
   const stats=el('div');stats.className='vacancy-card-stats';for(const [label,val,key] of [['Plazas objetivo',v.target,'target'],['Postulaciones vinculadas',v.total,'total'],['Contratos confirmados por mí',v.confirmed_hires,'confirmed'],['Entrevistas próximas',v.upcoming_interviews,'upcoming']]){const n=el('div');n.dataset.vacancyDetail=key;n.append(el('span',label),el('strong',String(val)));stats.append(n);}detail.append(stats);
   const progress=el('div');progress.className='vacancy-card-progress';const meter=el('progress');meter.max=v.target;meter.value=Math.min(v.target,v.confirmed_hires);meter.setAttribute('aria-label',v.confirmed_hires+' contratos propios confirmados frente a '+v.target+' plazas objetivo');progress.append(el('strong','Avance de contratos propios / plazas objetivo'),meter,el('span',v.confirmed_hires+' / '+v.target+' · '+new Intl.NumberFormat('es-MX',{maximumFractionDigits:1}).format(v.confirmed_hires*100/v.target)+'%'),el('p','No es cobertura total: excluye contrataciones de otros reclutadores o historial sin vínculo a vacante.'));detail.append(progress);
   const pipe=el('div');pipe.className='vacancy-stage-mini';for(const [k,label] of Object.entries(stageNames)){const n=el('div');n.append(el('span',label),el('b',String(v[k])));pipe.append(n);}detail.append(pipe);
   const links=el('div');links.className='vacancy-card-actions';const linked=result.recent_links.filter(r=>r.vacancy_id===v.id).map(r=>r.application_id);
   if(v.status==='active')links.append(action('Registrar candidato','#candidatos',()=>actions.register(v.id)));links.append(action('Ver candidatos','#candidatos',()=>actions.focus(v,linked)),action('Abrir agenda general','#agenda',()=>actions.agenda()));
   if(result.can_edit){const b=el('button','Editar vacante');b.type='button';b.className='vacancy-edit-button';b.onclick=()=>actions.edit(v);links.append(b);}detail.append(links);disclosure.append(detail);li.append(disclosure);root.append(li);visibleRows.push(li);
  }
  if(!visible.length)root.append(el('li','No hay vacantes que coincidan con estos filtros.'));paintPage();
 }
 async function enter(){reset();const c=context(),n=gen;if(!c?.active||!c.workspace||!c.user||!Array.isArray(c.catalog))return;fallback(c);conectalenReview?.enter();dossierStudio?.enter();void readStaffing(n,c);notice.textContent='Verificando plazas y resultados de tus vacantes…';
  try{const r=await rpc('cl360_saas_my_vacancy_center',{p_workspace:c.workspace}),d=r.data;if(!same(n,c))return;if(r.error||!verify(d,c))throw Error();result=d;filters.hidden=false;render();}catch{if(same(n,c)){notice.textContent='No se pudo verificar el detalle de resultados. Las vacantes activas cargadas siguen disponibles.';}}
 }
 query.addEventListener('input',resetPage);status.addEventListener('change',resetPage);
 return {enter,reset};
}
window.cl360VacancyCenter={mount};
})();

