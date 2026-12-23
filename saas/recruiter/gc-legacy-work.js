(()=>{'use strict';
const GC='055b611b-aefe-4f3b-a80e-74042f7ff166';
const A='757925c7-5dc1-4a29-bdd8-f96e5d2dda0e';
const sectionMap={inicio:['summary'],reportes:['summary'],candidatos:['weekly','candidates'],agenda:['agenda'],seguimientos:['followups']};
const fields={
 weekly:[['record_owner','Cuenta de origen'],['full_name','Nombre'],['phone','Teléfono'],['zone','Zona'],['week_start','Semana de origen'],['work_date','Fecha de trabajo'],['appointment_at','Cita'],['appointment_status','Resultado de cita'],['viable','Viabilidad declarada'],['hired','Contratación marcada'],['hired_on','Fecha de contratación'],['departure','Baja registrada']],
 agenda:[['record_owner','Cuenta de origen'],['full_name','Nombre'],['zone','Zona'],['appointment_at','Cita'],['appointment_status','Resultado']],
 candidates:[['full_name','Nombre'],['phone','Teléfono'],['job_slug','Vacante de origen'],['area','Zona'],['stage','Etapa original'],['source','Origen'],['created_at','Registro'],['last_contact_at','Último contacto'],['next_followup_at','Siguiente seguimiento']],
 followups:[['full_name','Nombre'],['title','Seguimiento'],['due_at','Fecha'],['status','Estado original']],
 activity:[['full_name','Nombre'],['kind','Actividad'],['origin','Origen'],['created_at','Fecha']]
};
const labels={weekly:'Registros de trabajo anteriores',candidates:'Expedientes web anteriores',agenda:'Agenda anterior',followups:'Seguimientos anteriores',activity:'Actividad anterior',summary:'Trabajo registrado en operación anterior'};
const routes={weekly:'/crm/?legacy=1&vista=personal',candidates:'/crm/?legacy=1&vista=expedientes',agenda:'/crm/?legacy=1&tab=agenda',followups:'/crm/?legacy=1&vista=personal',activity:'/crm/?legacy=1&vista=expedientes',summary:'/crm/?legacy=1&vista=resumen'};
const metrics={records:'Registros anteriores (no personas únicas)',own_records:'Cuenta actual (origen)',prior_account_records:'Reclutador 1 (origen anterior)',confirmed_links:'Vínculos de identidad confirmados (no equivalen a duplicados de postulaciones)',source_week_records:'Registros de la semana de origen',all_dated_hires:'Contrataciones confirmadas con fecha · acumulado',week_dated_hires:'Contrataciones confirmadas por fecha · semana',appointments:'Citas anteriores con fecha',week_appointments:'Citas por fecha · semana',attended:'Asistieron · acumulado',no_show:'No asistieron · acumulado',pending:'Citas pendientes · acumulado',cancelled:'Citas canceladas · acumulado',candidates:'Expedientes web asignados',followups:'Seguimientos asignados'};
const el=(tag,txt)=>{let n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;return n};
const appointmentLabel=v=>({attended:'Asistió',no_show:'No asistió',pending:'Pendiente',cancelled:'Cancelada',canceled:'Cancelada'})[v]||v;
function dateValue(k,v){if(k==='appointment_status'&&v)return appointmentLabel(String(v));if(v===null||v===undefined||v==='')return 'Sin dato';if(k.endsWith('_at')&&typeof v==='string'){const d=new Date(v);if(Number.isFinite(+d))return d.toLocaleString('es-MX',{timeZone:'America/Mexico_City'});}return String(v)}
function monday(v){const d=new Date(v+'T00:00:00Z');if(!Number.isFinite(+d))return null;d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);return d.toISOString().slice(0,10)}
function mount(context,rpc){
 const nodes=Array.from(document.querySelectorAll('[data-legacy-work]'));
 for(const node of nodes)node.parentElement.append(node);
 let gen=0,area=null;
 function reset(){gen++;area=null;for(const n of nodes){n.hidden=true;n.replaceChildren();}}
 const same=(n,c,id)=>id===gen&&context()?.workspace===c.workspace&&context()?.user===c.user&&context()?.area===n.dataset.legacyWork;
 async function read(n,c,id,section,page,week=null){
   const holder=el('section');holder.className='legacy-work-card';holder.append(el('h3',labels[section]));
   const status=el('p','Consultando información anterior…');status.setAttribute('role','status');holder.append(status);
   const prior=n.querySelector('[data-section="'+section+'"]');holder.dataset.section=section;if(prior)prior.replaceWith(holder);else n.append(holder);
   try{
    const {data,error}=await rpc('cl360_gc_my_legacy_work',{p_workspace:c.workspace,p_section:section,p_page:page,p_week:week});
    if(!same(n,c,id)||!holder.isConnected)return;
    if(error||!data||data.workspace_id!==c.workspace||data.section!==section)throw Error('unverified');
    status.textContent='Información original, solo lectura. No se suma automáticamente con la operación nueva.';
    if(section==='summary'){
      const d=data.summary;if(!d||!Object.keys(metrics).every(k=>Number.isSafeInteger(d[k])&&d[k]>=0)||typeof d.week!=='string'||monday(d.week)!==d.week)throw Error('summary');
      const l=el('label','Consultar semana (lunes) '),input=el('input');input.type='date';input.value=d.week;l.append(input);holder.append(l);
      input.onchange=()=>{const date=monday(input.value);if(date&&same(n,c,id))void read(n,c,id,section,1,date);};
      const list=el('dl');list.className='legacy-summary';for(const [k,label] of Object.entries(metrics)){if(n.dataset.legacyWork==='inicio'&&!['records','appointments','all_dated_hires','week_dated_hires'].includes(k))continue;let item=el('div');item.append(el('dt',label),el('dd',String(d[k])));list.append(item);}holder.append(list);
    }else{
      if(!Array.isArray(data.records)||data.page!==page||!Number.isSafeInteger(data.total)||data.total<0||data.records.length>50||data.records.length>data.total)throw Error('records');
      holder.append(el('p','Registros de origen: '+data.total+'. Cada fila conserva su fuente; no equivale necesariamente a un candidato único.'));
      const list=el('div');list.className='legacy-records';for(const row of data.records){if(!row||typeof row!=='object')throw Error('row');const article=el('article'),dl=el('dl');for(const [k,label] of fields[section]){const item=el('div');item.append(el('dt',label),el('dd',dateValue(k,row[k])));dl.append(item);}article.append(dl);list.append(article);}holder.append(list);
      if(!data.records.length)holder.append(el('p','No hay registros autorizados de este tipo.'));
      const nav=el('div'),prev=el('button','Anterior'),next=el('button','Siguiente');prev.type=next.type='button';prev.disabled=page<=1;next.disabled=page*50>=data.total;prev.onclick=()=>{if(same(n,c,id))void read(n,c,id,section,page-1)};next.onclick=()=>{if(same(n,c,id))void read(n,c,id,section,page+1)};nav.append(prev,el('span',' Página '+page+' '),next);holder.append(nav);
    }
    const link=el('a','Gestionar registros en la operación anterior');link.href=n.dataset.legacyWork==='inicio'?'#reportes':routes[section];if(n.dataset.legacyWork==='inicio')link.textContent='Ver historial completo en Reportes';holder.append(link);
   }catch{if(same(n,c,id)&&holder.isConnected){holder.replaceChildren(el('h3',labels[section]),el('p','No se pudo verificar el historial. No se muestran cifras supuestas.'));}}
 }
 async function compactCandidates(n,c,id,section,start=1){
 const holder=el('section');holder.className='legacy-work-card legacy-compact';holder.dataset.section=section;
 const prior=n.querySelector('[data-section="'+section+'"]');if(prior)prior.replaceWith(holder);else n.append(holder);
 const head=el('div');head.className='candidate-banner legacy-banner';const title=el('div');title.append(el('small','ORIGEN ANTERIOR · SOLO LECTURA'),el('h3',labels[section]));head.append(title);holder.append(head);
 const status=el('p','Consultando registros autorizados…');status.setAttribute('role','status');holder.append(status);
 try{
  const rows=[];let total=null;
  for(let p=start;p<start+4;p++){
   const {data,error}=await rpc('cl360_gc_my_legacy_work',{p_workspace:c.workspace,p_section:section,p_page:p,p_week:null});
   if(!same(n,c,id)||!holder.isConnected)return;
   if(error||!data||data.workspace_id!==c.workspace||data.section!==section||data.page!==p||!Number.isSafeInteger(data.total)||data.total<0||!Array.isArray(data.records)||data.records.length>50||data.records.length>data.total)throw Error();
   if(total===null)total=data.total;else if(total!==data.total)throw Error();
   rows.push(...data.records);if(p*50>=total)break;
  }
  status.textContent=total+' registros de origen autorizados. No equivalen a personas únicas y no se suman a la cartera actual.';
  const details=el('details'),summary=el('summary','Consultar '+rows.length+' registros cargados');details.open=section==='weekly'&&c.candidateCount===0&&rows.length>0;summary.setAttribute('aria-expanded',String(details.open));details.ontoggle=()=>summary.setAttribute('aria-expanded',String(details.open));details.append(summary);
  const filters=el('div');filters.className='candidate-legacy-filters';const l=el('label','Buscar en registros de origen'),input=el('input');input.type='search';input.placeholder='Nombre, zona o vacante';l.append(input);const fl=el('label',['weekly','agenda'].includes(section)?'Resultado registrado':'Etapa registrada'),select=el('select');const value=r=>section==='weekly'?(r.hired_on&&['si','sí'].includes(String(r.hired).toLocaleLowerCase('es-MX').trim())?'Contratación con fecha':r.appointment_status||'Sin resultado de cita'):section==='agenda'?r.appointment_status||'Sin resultado de cita':r.stage||'Sin etapa';const display=v=>({attended:'Asistió',no_show:'No asistió',pending:'Pendiente',cancelled:'Cancelada',canceled:'Cancelada',new:'Nuevo',contacted:'Contactado',interview:'Entrevista',evaluation:'Evaluación',hired:'Contratado',closed:'Cerrado'})[v]||v;const options=[...new Set(rows.map(value))].sort((a,b)=>String(a).localeCompare(String(b),'es-MX'));for(const v of ['',...options]){const option=el('option',v?display(v):'Todos');option.value=v;select.append(option);}fl.append(select);filters.append(l,fl);const dateFilter=el('input');dateFilter.type='date';if(section==='agenda'){const dl=el('label','Fecha de cita (Ciudad de México)');dl.append(dateFilter);filters.append(dl);}details.append(filters);
  const list=el('div');list.className='legacy-compact-list';details.append(list);const nav=el('div');nav.className='candidate-pager';const prev=el('button','Anterior'),next=el('button','Siguiente'),pageInfo=el('span');prev.type=next.type='button';pageInfo.setAttribute('aria-live','polite');nav.append(prev,pageInfo,next);details.append(nav);let page=1;
  const norm=window.cl360CandidateWorkbench?.canon??(s=>String(s??'').toLocaleLowerCase('es-MX'));
  const dayKey=v=>{const d=new Date(v);if(!Number.isFinite(+d))return '';const p=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(d),get=k=>p.find(x=>x.type===k)?.value;return get('year')+'-'+get('month')+'-'+get('day');};
  function paint(){if(!same(n,c,id)||!holder.isConnected)return;const q=norm(input.value),match=rows.filter(r=>(!select.value||value(r)===select.value)&&(!dateFilter.value||section!=='agenda'||dayKey(r.appointment_at)===dateFilter.value)&&norm([r.full_name,r.zone,r.area,r.job_slug].filter(Boolean).join(' ')).includes(q));const count=Math.max(1,Math.ceil(match.length/5));page=Math.min(page,count);list.replaceChildren();
   for(const row of match.slice((page-1)*5,page*5)){const d=el('details'),s=el('summary'),name=el('strong',row.full_name||'Nombre no registrado'),subtitle=el('span',[['weekly','agenda'].includes(section)?row.zone:row.area||row.job_slug,display(value(row)),section==='agenda'?dateValue('appointment_at',row.appointment_at):null].filter(Boolean).join(' · '));s.append(name,subtitle);s.setAttribute('aria-expanded','false');d.ontoggle=()=>s.setAttribute('aria-expanded',String(d.open));d.append(s);const dl=el('dl');
    for(const [k,label] of fields[section]){const item=el('div');item.append(el('dt',label),el('dd',dateValue(k,row[k])));dl.append(item);}d.append(dl);
    if(['weekly','agenda'].includes(section)&&row.record_owner==='Reclutador 1 (anterior)')d.append(el('p','Registro del origen anterior; no se cambia su responsable.'));
    else{const link=el('a','Abrir gestión anterior');link.href=routes[section];d.append(link);}list.append(d);}
   if(!match.length)list.append(el('p','No hay registros coincidentes.'));
   pageInfo.textContent='Página '+page+' de '+count+' · '+match.length+' coincidencias de '+rows.length+' cargadas';prev.disabled=page<=1;next.disabled=page>=count;
  }
  input.oninput=select.onchange=dateFilter.onchange=()=>{page=1;paint()};prev.onclick=()=>{if(page>1){page--;paint()}};next.onclick=()=>{page++;paint()};paint();
  if(start>1||start*50+150<total){const blocks=el('div');blocks.className='candidate-pager';const back=el('button','Bloque anterior'),forward=el('button','Bloque siguiente');back.type=forward.type='button';back.disabled=start<=1;forward.disabled=(start+3)*50>=total;back.onclick=()=>void compactCandidates(n,c,id,section,start-4);forward.onclick=()=>void compactCandidates(n,c,id,section,start+4);blocks.append(back,el('span','Registros cargados: '+((start-1)*50+1)+'–'+((start-1)*50+rows.length)+' de '+total),forward);details.append(blocks);}
  holder.append(details);
 }catch{if(same(n,c,id)&&holder.isConnected){status.textContent='No se pudo verificar el historial. No se muestran cifras supuestas.';}}
 }
 function enter(){reset();const c=context();if(c?.workspace!==GC||c?.user!==A||c.role!=='recruiter'||!sectionMap[c.area])return;area=c.area;const n=nodes.find(x=>x.dataset.legacyWork===area);if(!n)return;n.hidden=false;const id=gen;for(const s of sectionMap[area]){if(area==='candidatos'||area==='agenda')void compactCandidates(n,c,id,s);else void read(n,c,id,s,1);}}
 return {enter,reset};
}
window.cl360LegacyWork={mount};
})();

