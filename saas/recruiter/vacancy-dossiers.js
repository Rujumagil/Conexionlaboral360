/* Pre-candidate checklist configuration; no candidate access or automatic approval. */
(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.cl360VacancyDossiers=api;})(typeof window==='object'?window:globalThis,function(){
 'use strict';
 const names=Object.freeze({education_certificate:'Certificado escolar exigido',relevant_experience:'Experiencia comprobable exigida',shift_availability:'Disponibilidad de horario o turno',commute_feasibility:'Traslado viable',start_availability:'Disponibilidad de incorporación',license_valid:'Licencia pertinente y vigente',documents_ready:'Documentación laboral disponible',cv_ready:'CV disponible para revisión privada'});
 const keys=Object.keys(names),uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 const validKeys=a=>Array.isArray(a)&&a.length<=keys.length&&new Set(a).size===a.length&&a.every(k=>Object.hasOwn(names,k));
 const integer=x=>Number.isSafeInteger(x)&&x>=0;
 const sameKeys=(a,b)=>a.length===b.length&&a.every(x=>b.includes(x));
 function valid(data,c){
  if(!data||data.source!=='dossier_vacancy_profiles_v1'||data.workspace_id!==c.workspace||data.recruiter_id!==c.user||!Array.isArray(data.profiles)||data.profiles.length>1000||!Array.isArray(c.catalog))return false;
  const ids=new Set(c.catalog.map(v=>v.id));return new Set(data.profiles.map(v=>v.vacancy_id)).size===data.profiles.length&&data.profiles.every(v=>v&&uuid.test(v.vacancy_id)&&ids.has(v.vacancy_id)&&typeof v.code==='string'&&typeof v.title==='string'&&typeof v.location==='string'&&integer(v.revision)&&(v.policy_revision===null||integer(v.policy_revision)&&v.policy_revision>0)&&validKeys(v.required_keys)&&validKeys(v.suggested_keys)&&validKeys(v.optional_keys)&&(v.revision===0?v.required_keys.length===0:v.required_keys.length>0)&&(v.policy_revision!==null||v.suggested_keys.length===0&&v.optional_keys.length===0)&&!v.suggested_keys.some(k=>v.optional_keys.includes(k)));
 }
 function payload(rows,approve,ackReset){
  if(!approve||!Array.isArray(rows)||rows.length<1||rows.length>50||new Set(rows.map(r=>r.profile.vacancy_id)).size!==rows.length)return null;
  if(rows.some(r=>!r.selected||!validKeys(r.keys)||!r.keys.length||r.profile.revision>0&&(rows.length!==1||!ackReset||sameKeys(r.keys,r.profile.required_keys))))return null;
  return rows.map(({profile:p,keys})=>({vacancy_id:p.vacancy_id,expected_revision:p.revision,policy_revision:p.policy_revision,keys:[...keys]}));
 }
 function mount(host,context,rpc){
  const doc=host.ownerDocument;let generation=0,attempted=false,loaded=false;
  const el=(tag,t,cls)=>{const n=doc.createElement(tag);if(t!==undefined)n.textContent=t;if(cls)n.className=cls;return n;};
  const details=el('details',undefined,'vacancy-dossier-panel');const title=el('summary','Expedientes por vacante');const body=el('div',undefined,'vacancy-dossier-panel-body');details.append(title,body);host.append(details);
  const scope=(n,c)=>{const x=context();return generation===n&&x?.active&&x.role==='recruiter'&&x.workspace===c.workspace&&x.user===c.user&&details.open;};
  function reset(){generation++;attempted=false;loaded=false;details.open=false;body.replaceChildren();host.hidden=true;}
  function enter(){reset();const c=context();host.hidden=!(c?.active&&c.role==='recruiter'&&uuid.test(c.workspace||'')&&uuid.test(c.user||''));}
  function checkbox(parent,text,checked=false){const label=el('label',undefined,'vacancy-dossier-check');const box=el('input');box.type='checkbox';box.checked=checked;label.append(box,el('span',text));parent.append(label);return box;}
  function button(parent,text){const b=el('button',text);b.type='button';parent.append(b);return b;}
  function note(parent,text,cls='vacancy-dossier-note'){const p=el('p',text,cls);parent.append(p);return p;}
  async function load(){
   const c=context(),n=++generation;if(!scope(n,c)||loaded||attempted)return;
   body.replaceChildren();const loading=note(body,'Consultando los expedientes de tus vacantes…');loading.setAttribute('role','status');
   try{
    const r=await rpc('cl360_dossier_vacancy_profiles',{p_workspace:c.workspace});
    if(!scope(n,c))return;
    if(r.error||!valid(r.data,c))throw Error('scope');
    loaded=true;body.replaceChildren();
    render(r.data.profiles,c,n);
   }catch{if(scope(n,c)){loading.textContent='No se pudo verificar la configuración. Actualiza Vacantes antes de intentar publicar.';}}
  }
  function render(profiles,c,n){
   note(body,'Configura antes de recibir candidatos. Las propuestas proceden de preguntas verificadas de cada vacante, no son requisitos publicados ni criterios de rechazo. Selecciona únicamente los requisitos exigidos por la ficha y confirmados por RH.');
   note(body,'Los documentos se revisan fuera del chat y no se cargan en este panel. No se publican anuncios, no se envían mensajes ni se modifican etapas.');
   const configured=profiles.filter(p=>p.revision>0).length;
   note(body,configured+' de '+profiles.length+' vacantes configuradas. Las vacantes sin asignación exclusiva no se muestran.','vacancy-dossier-count');
   if(!profiles.length)return;
   const controls=el('div',undefined,'vacancy-dossier-controls');body.append(controls);
   const pick=button(controls,'Seleccionar nuevas con propuesta');const clear=button(controls,'Quitar selección');
   const list=el('div',undefined,'vacancy-dossier-list');body.append(list);
   const rows=profiles.map(p=>{
    const item=el('article',undefined,'vacancy-dossier-row'),header=el('div',undefined,'vacancy-dossier-heading');
    const select=checkbox(header,'Seleccionar '+p.code);const text=el('div');text.append(el('strong',p.title),el('small',p.location),el('small',p.revision?'Publicada · revisión '+p.revision:p.policy_revision?'Propuesta sin publicar':'Sin propuesta verificada'));header.append(text);item.append(header);
    const summary=note(item,'','vacancy-dossier-summary');
    const edit=el('details');edit.append(el('summary','Revisar y editar requisitos'));item.append(edit);
    const current=p.revision?p.required_keys:p.suggested_keys;
    const boxes=keys.map(k=>[k,checkbox(edit,names[k]+(p.optional_keys.includes(k)?' · confirmar si es indispensable':''),current.includes(k))]);
    if(p.code==='QUALTIA-PROD')note(edit,'Traslado: ruta y parada accesibles para los turnos requeridos, o llegada por medios propios; horarios dudosos quedan pendientes.');
    if(p.code==='SPCE-VAC-038')note(edit,'Confirmar mínimo un año de supervisión, licencia vigente y conducción estándar.');
    if(p.code==='SPCE-VAC-067')note(edit,'Verificar más de tres años de quinta rueda, licencia federal B/E, apto vigente y certificado de secundaria.');
    if(p.code==='SPCE-VAC-062')note(edit,'Confirma licencia y experiencia exigidas antes de añadirlas.');
    if(!p.policy_revision)note(edit,'No hay política de entrevista verificada. Configura solo con ficha actual autorizada.');
    const row={profile:p,select,boxes,summary,edit};list.append(item);return row;
   });
   const footer=el('div',undefined,'vacancy-dossier-footer');body.append(footer);
   const count=note(footer,'','vacancy-dossier-count');const ack=checkbox(footer,'Confirmo que revisé las vacantes seleccionadas y sus requisitos obligatorios.');const resetAck=checkbox(footer,'Para una revisión ya publicada, acepto que sus confirmaciones de expediente deberán revisarse nuevamente.');const resetLabel=resetAck.parentElement;const publish=button(footer,'Publicar expedientes seleccionados');
   const message=note(footer,'','vacancy-dossier-note');message.setAttribute('role','status');
   const chosen=()=>rows.filter(r=>r.select.checked).map(r=>({profile:r.profile,selected:true,keys:r.boxes.filter(([,b])=>b.checked).map(([k])=>k)}));
   function refresh(resetApproval=true){
    if(resetApproval){ack.checked=false;resetAck.checked=false;}
    for(const r of rows){const selected=r.boxes.filter(([,b])=>b.checked).map(([k])=>k);r.summary.textContent=selected.length?selected.map(k=>names[k]).join(' · '):'Ningún requisito elegido.';}
    const selected=chosen();count.textContent=selected.length+' seleccionada(s) · máximo 50 por lote.';resetLabel.hidden=!selected.some(r=>r.profile.revision>0);
    publish.disabled=attempted||!payload(selected,ack.checked,resetAck.checked);message.textContent=selected.some(r=>r.profile.revision>0)&&selected.length>1?'Una revisión existente debe publicarse individualmente.':'';
   }
   for(const r of rows){r.select.addEventListener('change',()=>refresh());for(const [,b] of r.boxes)b.addEventListener('change',()=>refresh());}
   ack.addEventListener('change',()=>refresh(false));resetAck.addEventListener('change',()=>refresh(false));
   pick.addEventListener('click',()=>{if(attempted)return;let count=0;for(const r of rows){r.select.checked=r.profile.revision===0&&r.profile.suggested_keys.length>0&&count<50;if(r.select.checked)count++;}refresh();});
   clear.addEventListener('click',()=>{if(!attempted){for(const r of rows)r.select.checked=false;refresh();}});
   publish.addEventListener('click',async()=>{
    const items=payload(chosen(),ack.checked,resetAck.checked);if(attempted||!items||!scope(n,c))return;
    attempted=true;for(const r of rows){r.select.disabled=true;for(const [,b] of r.boxes)b.disabled=true;}for(const b of [pick,clear,ack,resetAck,publish])b.disabled=true;
    message.textContent='Guardando una revisión autorizada…';
    let ok=false;
    try{const r=await rpc('cl360_dossier_publish_vacancy_profiles',{p_workspace:c.workspace,p_items:items,p_approve:true,p_ack_revision_reset:resetAck.checked});
     if(!scope(n,c))return;const d=r.data;ok=!r.error&&d?.workspace_id===c.workspace&&d?.recruiter_id===c.user&&Array.isArray(d.profiles)&&d.profiles.length===items.length&&new Set(d.profiles.map(v=>v.vacancy_id)).size===items.length&&items.every(i=>d.profiles.some(v=>v.vacancy_id===i.vacancy_id&&v.revision===i.expected_revision+1));
    }catch{}
    if(!scope(n,c))return;
    message.textContent=ok?'Publicación registrada. Consulta las revisiones vigentes.':'No se pudo confirmar el resultado. Consulta las revisiones antes de volver a publicar.';
    const again=button(footer,'Consultar revisiones vigentes');again.addEventListener('click',()=>{if(!scope(n,c))return;attempted=false;loaded=false;void load();});
   });
   refresh();
  }
  details.addEventListener('toggle',()=>{if(details.open&&!loaded&&!attempted)void load();else if(!details.open&&!loaded)generation++;});
  reset();return {enter,reset};
 }
 return {mount,valid,payload,names};
});
