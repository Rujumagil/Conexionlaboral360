(()=>{'use strict';
const gcWorkspace='055b611b-aefe-4f3b-a80e-74042f7ff166';
const el=(tag,t)=>{const e=document.createElement(tag);if(t!==undefined)e.textContent=t;return e};
const int=v=>Number.isSafeInteger(v)&&v>=0,uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const norm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es-MX');
function valid(d,c){
 if(!d||c?.workspace!==gcWorkspace||d.workspace_id!==c.workspace||d.actor_id!==c.user||d.source!=='gc_staffing_snapshot_v1'||!uuid(d.snapshot_id)||!int(d.revision)||d.revision<1||!Number.isFinite(Date.parse(d.received_at))||!(d.effective_date===null||/^\d{4}-\d{2}-\d{2}$/.test(d.effective_date))||!Array.isArray(d.services)||d.services.length<1||d.services.length>1000)return false;
 const keys=new Set(),ids=new Set();
 for(const r of d.services){if(!r||typeof r.service_key!=='string'||!r.service_key||keys.has(r.service_key)||typeof r.name!=='string'||!r.name.trim()||!(r.zone===null||typeof r.zone==='string'&&r.zone.trim())||!['authorized_count','covered_count','open_day','open_night'].every(k=>int(r[k]))||r.authorized_count!==r.covered_count+r.open_day+r.open_night)return false;keys.add(r.service_key);
 if(r.canonical_vacancy_id!==null){if(!uuid(r.canonical_vacancy_id)||ids.has(r.canonical_vacancy_id))return false;ids.add(r.canonical_vacancy_id);}}
 return true;
}
function totals(d){const sum=k=>d.services.reduce((a,r)=>a+r[k],0);return {authorized:sum('authorized_count'),covered:sum('covered_count'),day:sum('open_day'),night:sum('open_night'),open:sum('open_day')+sum('open_night'),hiring:d.services.filter(r=>r.open_day+r.open_night>0).length,total:d.services.length}}
function render(host,d,mode){
 host.replaceChildren();host.hidden=false;
 const t=totals(d),title=el('h3','Cobertura de servicios · G&C'),note=el('p','Archivo recibido el '+new Intl.DateTimeFormat('es-MX',{dateStyle:'medium',timeZone:'America/Mexico_City'}).format(new Date(d.received_at))+' · '+(d.effective_date?'Corte efectivo '+d.effective_date:'Fecha efectiva no indicada')+'. Cobertura reportada; no equivale a contrataciones del ATS.');host.append(title,note);
 const m=el('div');m.className='staffing-metrics';
 for(const [label,v] of [['Faltantes',t.open],['Turno día',t.day],['Turno noche',t.night],['Autorizados',t.authorized],['Cubiertos',t.covered],['Servicios con vacantes',t.hiring+' de '+t.total]]){const p=el('article');p.append(el('span',label),el('strong',String(v)));m.append(p);}host.append(m);
 const clarify=el('p','Esta cobertura es distinta de la meta de plazas del catálogo y de la meta semanal de contrataciones.');clarify.className='staffing-note';host.append(clarify);
 if(mode!=='vacancies'){const a=el('a','Ver cobertura por servicio');a.href='#vacantes';host.append(a);return;}
 const controls=el('div');controls.className='staffing-controls';const q=el('input');q.type='search';q.placeholder='Buscar servicio o zona';q.setAttribute('aria-label','Buscar servicio o zona');const filter=el('select');filter.setAttribute('aria-label','Filtrar cobertura por turno');for(const [v,label] of [['all','Todos'],['open','Con vacantes'],['day','Vacantes de día'],['night','Vacantes de noche'],['filled','Cobertura completa'],['unknown','Ubicación pendiente']]){const o=el('option',label);o.value=v;filter.append(o);}const count=el('p');count.setAttribute('role','status');const list=el('ul');list.className='staffing-list';controls.append(q,filter);host.append(controls,count,list);
 const draw=()=>{list.replaceChildren();const term=norm(q.value.trim()),f=filter.value;const rows=d.services.filter(r=>(!term||norm(r.name+' '+(r.zone||'')).includes(term))&&(f==='all'||f==='open'&&r.open_day+r.open_night>0||f==='day'&&r.open_day>0||f==='night'&&r.open_night>0||f==='filled'&&r.open_day+r.open_night===0||f==='unknown'&&r.zone===null)).sort((a,b)=>(b.open_day+b.open_night)-(a.open_day+a.open_night)||a.name.localeCompare(b.name,'es-MX'));count.textContent='Mostrando '+rows.length+' de '+d.services.length+' servicios.';
 for(const r of rows){const item=el('li');item.className='vacancy-card';const details=el('details');details.className='vacancy-disclosure';const summary=el('summary');summary.className='staffing-card-heading';const name=el('strong',r.name),status=el('span','Día '+r.open_day+' / Noche '+r.open_night+(r.open_day+r.open_night===0?' · Cobertura completa':''));summary.append(name,status);summary.setAttribute('aria-expanded','false');details.addEventListener('toggle',()=>summary.setAttribute('aria-expanded',String(details.open)));const detail=el('div');detail.className='vacancy-detail';detail.append(el('p',r.zone||'Zona pendiente de confirmar'),el('p',r.authorized_count+' autorizados · '+r.covered_count+' cubiertos'));
 if(r.canonical_vacancy_id){const link=el('button','Ver vacante vinculada');link.type='button';link.onclick=()=>{const target=document.getElementById('vacancy-id-'+r.canonical_vacancy_id);if(target){target.dispatchEvent(new Event('cl360:vacancy-reveal',{bubbles:true}));const detail=target.querySelector('details');if(detail)detail.open=true;target.scrollIntoView({block:'nearest'});detail?.querySelector('summary')?.focus();}else{link.textContent='Ficha no visible con los filtros actuales';}};detail.append(link);}else detail.append(el('p','Servicio sin ficha de reclutamiento vinculada. No publicado.'));
 details.append(summary,detail);item.append(details);list.append(item);}if(!rows.length)list.append(el('li','No hay servicios que coincidan.'));};
 q.addEventListener('input',draw);filter.addEventListener('change',draw);draw();
}
window.cl360Staffing={gcWorkspace,valid,totals,render};
})();
