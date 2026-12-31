(()=>{'use strict';
const W='c7ab2a78-08e0-4a29-8a3b-fadaf244002f';
const e=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n};
const validString=(v,n=4000)=>typeof v==='string'&&v.length<=n;
const validCount=v=>v===null||(Number.isSafeInteger(v)&&v>=1&&v<=10000);
const validAmount=v=>v===null||(Number.isSafeInteger(v)&&v>=0);
const key=(x)=>x.batch_code+'|'+x.source_row;
const norm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es-MX');
const labels={confirm_capacity:'Cupo vigente',confirm_schedule:'Horario',confirm_interview:'Fecha y lugar de entrevista',confirm_requirements:'Requisitos objetivos',confirm_pay_terms:'Sueldo y prestaciones',confirm_brand_permission:'Permiso de marca',confirm_commute:'Traslado',confirm_recruiter_assignment:'Asignación',confirm_privacy_notice:'Aviso de privacidad',no_reported_capacity:'Sin cupo informado',source_specific_alert:'Alerta de la fuente',same_title_location_check_shifts:'Posible cupo duplicado',brand_prohibited:'Marca no publicable',commission_replaces_base:'Comisiones sustituyen sueldo base',missing_job_profile:'Perfil incompleto',combined_count_unallocated:'Cupo conjunto sin separar'};
function valid(d,c){
 if(!d||d.workspace_id!==c.workspace||!Array.isArray(d.batches)||!Array.isArray(d.accounts)||!Array.isArray(d.drafts)||d.batches.length>32||d.accounts.length>1000||d.drafts.length>5000)return false;
 const bs=new Map(d.batches.map(x=>[x.batch_code,x]));
 if(bs.size!==d.batches.length||!d.batches.every(x=>validString(x.batch_code,40)&&Number.isSafeInteger(x.expected_accounts)&&x.expected_accounts>0&&Number.isSafeInteger(x.expected_drafts)&&x.expected_drafts>0))return false;
 const as=new Map(d.accounts.map(x=>[key(x),x]));if(as.size!==d.accounts.length||!d.accounts.every(x=>bs.has(x.batch_code)&&Number.isSafeInteger(x.source_row)&&x.source_row>0&&validString(x.account_name,128)&&['ACTIVA','ACTIVA, ACTIVA CTII'].includes(x.source_status)&&typeof x.brand_prohibited==='boolean'&&['region','municipalities','guarantee','source_sheet','source_update','review_note'].every(k=>validString(x[k]))&&['commission_1_2_mxn','commission_3plus_mxn','commission_special_mxn'].every(k=>validAmount(x[k]))))return false;
 const ds=new Set(d.drafts.map(x=>x.batch_code+'|'+x.draft_code));if(ds.size!==d.drafts.length||!d.drafts.every(x=>as.has(key(x))&&validString(x.draft_code,32)&&validString(x.title,200)&&validString(x.location,250)&&validCount(x.reported_slots)&&x.confirmed_slots===null&&[1,2].includes(x.review_priority)&&x.review_state==='pending_confirmation'&&x.publish_allowed===false&&x.thay_ready===false&&validString(x.source_ref,250)&&validString(x.source_note)&&Array.isArray(x.review_flags)&&x.review_flags.length>0&&x.review_flags.every(k=>Object.hasOwn(labels,k))&&x.job_facts&&Object.keys(x.job_facts).length===5&&['salary','shift','requirements','benefits','process_date'].every(k=>validString(x.job_facts[k]))))return false;
 return d.batches.every(x=>d.accounts.filter(a=>a.batch_code===x.batch_code).length===x.expected_accounts&&d.drafts.filter(a=>a.batch_code===x.batch_code).length===x.expected_drafts);
}
function mobilityRows(rows,d){
 const out=new Map();if(!Array.isArray(rows)||rows.length>500)return out;
 for(const r of rows){if(!r||!d.drafts.some(v=>v.batch_code===r.batch_code&&v.draft_code===r.draft_code)||!['yes','no','unknown'].includes(r.transport)||!validString(r.verified_on,10)||!validString(r.review_by,10)||!['allowed','not_allowed','interview_review','unknown'].includes(r.own_transport_policy)||!['verified','interview_review','unknown'].includes(r.thursday_policy)||!Array.isArray(r.routes)||r.routes.length>500||!r.routes.every(x=>validString(x.name,120)&&Number.isSafeInteger(x.page)&&['weekday','weekend','other'].includes(x.group)&&typeof x.catalog_confirmed==='boolean'&&typeof x.schedule_verified==='boolean'))continue;
 const k=r.batch_code+'|'+r.draft_code;if(out.has(k))return new Map();out.set(k,r);}
 return out;
}
function mount(host,context,rpc){let epoch=0;
 function reset(){epoch++;host.hidden=true;host.replaceChildren();}
 function enter(){reset();const c=context();if(!c?.active||c.workspace!==W||!c.user)return;const n=epoch;
  const alive=()=>n===epoch&&context()?.active&&context()?.workspace===c.workspace&&context()?.user===c.user;
  host.hidden=false;host.className='conectalen-review';host.setAttribute('aria-label','Cartera privada Conectalen');
  const title=e('h3','Cartera privada · Conectalen'),intro=e('p','Borradores de reclutamiento separados de las vacantes activas. Solo consulta, sin publicar ni enviar a THAY.','hint'),btn=e('button','Consultar cartera privada','vacancy-edit-button'),notice=e('p','','hint'),body=e('div');btn.type='button';notice.setAttribute('role','status');host.append(title,intro,btn,notice,body);
  btn.onclick=async()=>{if(!alive())return;btn.disabled=true;body.replaceChildren();notice.textContent='Verificando acceso y doble factor…';
   try{const r=await rpc('cl360_conectalen_private_snapshot',{p_workspace:c.workspace});if(!alive())return;if(r.error||!valid(r.data,c))throw Error('denied');let mobility=new Map();try{const m=await rpc('cl360_conectalen_mobility_review',{p_workspace:c.workspace});if(!alive())return;if(!m.error)mobility=mobilityRows(m.data,r.data);}catch{}if(!alive())return;draw(r.data,body,alive,mobility);notice.textContent='Consulta autorizada. Las cifras de fuente no son vacantes vigentes confirmadas.';btn.textContent='Actualizar consulta';}
   catch{if(alive()){body.replaceChildren();notice.textContent='No se pudo verificar el acceso privado. Inicia sesión con tu cuenta autorizada y doble factor.';}}
   finally{if(alive())btn.disabled=false;}
  };
 }
 function draw(d,body,alive,mobility){
  const stats=e('div',undefined,'conectalen-stats');const metric=(name,value)=>{const div=e('article');div.append(e('span',name),e('strong',value));return div};
  stats.append(metric('Cuentas',d.accounts.length),metric('Fichas en revisión',d.drafts.length),metric('Con cupo informado',d.drafts.filter(x=>x.reported_slots!==null).length),metric('Sin cupo informado',d.drafts.filter(x=>x.reported_slots===null).length));
  const controls=e('div',undefined,'conectalen-controls'),q=e('input'),priority=e('select'),accounts=e('select');q.type='search';q.placeholder='Puesto, empresa o zona';q.setAttribute('aria-label','Buscar ficha privada');priority.setAttribute('aria-label','Prioridad de revisión');accounts.setAttribute('aria-label','Cuenta de Conectalen');
  for(const [label,value] of [['Prioridad · plazas informadas','1'],['Todas las fichas','all'],['Restantes por confirmar','2']]){const o=e('option',label);o.value=value;priority.append(o)}
  const all=e('option','Todas las cuentas');all.value='all';accounts.append(all);for(const a of d.accounts){const opt=e('option',a.account_name);opt.value=key(a);accounts.append(opt)}
  controls.append(q,priority,accounts);
  const counter=e('p','','hint'),list=e('div',undefined,'conectalen-cards');counter.setAttribute('role','status');body.append(stats,controls,counter,list);
  const am=new Map(d.accounts.map(a=>[key(a),a]));const field=(name,value)=>{const row=e('div',undefined,'conectalen-field');row.append(e('span',name),e('strong',value||'Por confirmar'));return row};
  const money=v=>v===null?'No informado':new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN',maximumFractionDigits:0}).format(v);
  function render(){if(!alive())return;list.replaceChildren();const search=norm(q.value.trim());const rows=d.drafts.filter(v=>(priority.value==='all'||String(v.review_priority)===priority.value)&&(accounts.value==='all'||key(v)===accounts.value)&&(!search||norm(v.title+' '+v.location+' '+am.get(key(v)).account_name).includes(search)));
   counter.textContent=rows.length+' fichas · pendiente de confirmación del reclutador';
   for(const v of rows){const a=am.get(key(v));const card=e('details',undefined,'conectalen-card'),head=e('summary'),id=e('div'),badge=e('span',v.reported_slots===null?'Cupo no informado':v.reported_slots+' reportadas','conectalen-badge');id.append(e('strong',v.title),e('span',a.account_name+' · '+v.location));head.append(id,badge);const details=e('div',undefined,'conectalen-details');
    details.append(field('Estado','Borrador privado · sin activar'),field('Sueldo de fuente',v.job_facts.salary),field('Horario',v.job_facts.shift),field('Requisitos',v.job_facts.requirements),field('Prestaciones',v.job_facts.benefits),field('Proceso',v.job_facts.process_date),field('Nota de revisión',v.source_note),field('Referencia de origen',v.source_ref),field('Marca',a.brand_prohibited?'NO PUBLICAR nombre ni logo':'Permiso pendiente; usar giro genérico'));
    const m=mobility.get(v.batch_code+'|'+v.draft_code);
    if(m){const section=e('details',undefined,'conectalen-commercial');const active=m.routes.filter(x=>x.catalog_confirmed).length, verified=m.routes.filter(x=>x.schedule_verified).length;section.append(e('summary','Transporte · '+active+' croquis confirmados'),field('Transporte de empresa',m.transport==='yes'?'Sí':m.transport==='no'?'No':'Por confirmar'),field('Vigencia de catálogo confirmada',m.verified_on),field('Próxima revisión interna',m.review_by),field('Jueves',m.thursday_policy==='interview_review'?'Validar en entrevista presencial':'Consultar horario confirmado'),field('Transporte propio',m.own_transport_policy==='interview_review'?'Sujeto a validación presencial':m.own_transport_policy==='allowed'?'Permitido':m.own_transport_policy==='not_allowed'?'No permitido':'Por confirmar'),field('Horarios de parada comprobados',verified+' de '+m.routes.length),e('p','Los nombres de ruta orientan la publicidad. No son colonias verificadas ni garantizan cercanía o servicio del turno.','hint'));const routes=e('ul');for(const x of m.routes)routes.append(e('li',x.name+' · '+(x.group==='weekday'?'entre semana':x.group==='weekend'?'fin de semana':'otro')+' · croquis '+x.page+(x.schedule_verified?' · horario comprobado':' · revisar horario')));section.append(routes);details.append(section);}
    const checks=e('ul',undefined,'conectalen-flags');for(const f of v.review_flags)checks.append(e('li',labels[f]));const comm=e('details',undefined,'conectalen-commercial');comm.append(e('summary','Condiciones comerciales privadas'),field('Garantía',a.guarantee),field('Comisión 1–2 altas',money(a.commission_1_2_mxn)),field('Comisión 3 o más',money(a.commission_3plus_mxn)),field('Comisión especial',money(a.commission_special_mxn)),field('Reporte de cuenta',a.review_note));
    details.append(e('strong','Verificar antes de habilitar'),checks,comm,e('p','Confirmar documentos listos para entrevista; no recibir archivos, identificadores ni resultados médicos.','hint'));card.append(head,details);list.append(card);
   }if(!rows.length)list.append(e('p','Sin fichas para estos filtros.','hint'));
  }
  for(const input of [q,priority,accounts])input.addEventListener(input===q?'input':'change',render);render();
 }
 return {enter,reset};
}
window.cl360ConectalenReview={mount};
})();
