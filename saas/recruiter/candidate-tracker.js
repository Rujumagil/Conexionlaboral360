/* CL360 candidate progress and explicit human dossier review. No automatic decisions. */
(function (root, factory) {
 'use strict';
 const api = factory();
 if (typeof module === 'object' && module.exports) module.exports = api;
 else root.cl360CandidateTracker = api;
})(typeof window === 'object' ? window : globalThis, function () {
 'use strict';
 const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 const timestamp = value => typeof value === 'string' && Number.isFinite(Date.parse(value));
 const stages = new Set(['new','contacted','interview','evaluation','hired','closed']);
 const web = new Set(['web_qualtia','web_liverpool','web_freelance','web_gc']);
 const portalSource='thay_private_portal'; const consentedSource=s=>web.has(s)||s===portalSource;
 const statuses = new Set(['scheduled','confirmed','attended','no_show','cancelled']);
 const row = (id,label,state,detail) => ({id,label,state,detail});
 const pending = (id,label,detail='Aún sin registro verificado.')=>row(id,label,'pending',detail);
 const review = (id,label,detail)=>row(id,label,'review',detail);
 const verified = (id,label,detail)=>row(id,label,'verified',detail);
 const date = value => new Date(value).toLocaleString('es-MX',{dateStyle:'medium',timeStyle:'short'});
 function validApplication(a){return !!a&&uuid.test(a.id||'')&&stages.has(a.stage)&&Number.isSafeInteger(a.version)&&a.version>0;}
 function historyState(raw,a) {
  if(!Array.isArray(raw)||raw.some(x=>!x||!stages.has(x.after_stage)||!(x.before_stage===null||x.before_stage===undefined||stages.has(x.before_stage))||!Number.isSafeInteger(x.version)||x.version<1||!timestamp(x.occurred_at)))return null;
  const events=raw.slice().sort((x,y)=>y.version-x.version);
  if(events.some((e,i)=>i>0&&events[i-1].version===e.version)||events.some(e=>e.version>a.version))return null;
  // Version increments also occur on reassignment; history's latest stage still must match snapshot.
  if(events.length&&events[0].after_stage!==a.stage)return null;
  return events;
 }
 function intakeState(raw,a){
  if(!raw||raw.application_id!==a.id||!Array.isArray(raw.sources))return null;
  if(raw.sources.some(s=>!s||!(consentedSource(s.source)||s.source==='messenger_link')||!timestamp(s.received_at)||!timestamp(s.recorded_at)||!(s.revoked_at==null||timestamp(s.revoked_at))||(consentedSource(s.source)&&!(typeof s.notice_version==='string'&&s.notice_version.trim()))||(s.source===portalSource&&(!timestamp(s.preinterview_completed_at)||Date.parse(s.preinterview_completed_at)>Date.parse(s.received_at)))))return null;
  return raw.sources;
 }
 function interviewState(raw,a,workspace){
  if(!raw||raw.workspace_id!==workspace||raw.application_id!==a.id||!Array.isArray(raw.interviews)||!Number.isSafeInteger(raw.total)||raw.total<raw.interviews.length||raw.interviews.some(i=>!i||!uuid.test(i.id||'')||!statuses.has(i.status)||!timestamp(i.starts_at)))return null;
  if(new Set(raw.interviews.map(i=>i.id)).size!==raw.interviews.length)return null;
  return {full: raw.total===raw.interviews.length,rows:raw.interviews.slice().sort((x,y)=>Date.parse(y.starts_at)-Date.parse(x.starts_at)||x.id.localeCompare(y.id))};
 }
 const requirementLabels=Object.freeze({education_certificate:'Certificado escolar exigido por la vacante',relevant_experience:'Experiencia pertinente',shift_availability:'Disponibilidad de turno',commute_feasibility:'Posibilidad de traslado declarada',start_availability:'Disponibilidad de incorporación',license_valid:'Licencia pertinente y vigente',documents_ready:'Documentación laboral lista para entrevista presencial',cv_ready:'CV preparado para mostrar en entrevista presencial'});
 const dossierLabels=Object.freeze({unrecorded:'Pendiente',declared_yes:'Declarado: sí',declared_no:'Declarado: no',declared_unclear:'Declaración sin aclarar',review_required:'Requiere revisión de RH',human_confirmed:'Confirmado por RH'});
 const offlineOnly=new Set(['education_certificate','license_valid','documents_ready','cv_ready']);
 function dossierState(raw,a,workspace){
  if(!raw||raw.workspace_id!==workspace||raw.application_id!==a.id||!Array.isArray(raw.items)||
   !Number.isSafeInteger(raw.requiredCount)||!Number.isSafeInteger(raw.humanConfirmedCount)||!Number.isSafeInteger(raw.outstandingCount)||
   raw.requiredCount<0||raw.requiredCount>8||raw.humanConfirmedCount<0||raw.humanConfirmedCount>raw.requiredCount||
   raw.outstandingCount!==raw.requiredCount-raw.humanConfirmedCount||raw.items.length!==raw.requiredCount||
   raw.documentationComplete!==(raw.requiredCount>0&&raw.humanConfirmedCount===raw.requiredCount)||
   !(raw.profileRevision===null&&raw.requiredCount===0||Number.isSafeInteger(raw.profileRevision)&&raw.profileRevision>0)||
   raw.items.some(i=>!i||!Object.hasOwn(requirementLabels,i.key)||!Object.hasOwn(dossierLabels,i.state)||!Number.isSafeInteger(i.sequence)||i.sequence<0||(i.state==='human_confirmed'&&(!i.noticeVersion||i.sequence<1||!['human_interview','offline_document_seen'].includes(i.reviewMethod)||offlineOnly.has(i.key)&&i.reviewMethod!=='offline_document_seen')))||
   new Set(raw.items.map(i=>i.key)).size!==raw.items.length||
   raw.items.filter(i=>i.state==='human_confirmed').length!==raw.humanConfirmedCount)return null;
  return raw;
 }
 // A single next human action, based only on the already-authorized evidence.
 // This is a workflow hint, never an eligibility assessment or a stage mutation.
 function nextAction(a,steps,agenda,dossier,now=Date.now()){
  const by=Object.fromEntries(steps.map(s=>[s.id,s.state]));
  const make=(code,label,detail,state='pending')=>({code,label,detail,state});
  if(a.stage==='closed')return make('closed','Expediente cerrado','Consulta el historial; no se genera seguimiento automático.','done');
  if(a.stage==='hired')return by.hired==='verified'?
   make('hired','Contratación registrada','Consulta el historial de incorporación. No se infiere la contratación de otros candidatos.','done'):
   make('verify_hiring','Verificar contratación','Confirma el evento de contratación en el historial antes de reportarla.','review');
  if(by.intake==='review')return make('verify_origin','Revisar origen y autorización','No uses los datos de una recepción revocada o no verificable. Revisa el aviso y el origen antes de continuar.','review');
  if(!agenda||!agenda.full)return make('verify_agenda','Verificar agenda','Actualiza los registros de la cita antes de proponer otra; la información disponible es parcial.','review');
  const current=agenda.rows.find(i=>i.status==='scheduled'||i.status==='confirmed');
  if(current){
   if(Date.parse(current.starts_at)<=now)return make('verify_outcome','Revisar resultado de la cita','Verifica si se realizó y registra asistencia, inasistencia o reprogramación cuando corresponda.','review');
   if(current.status==='scheduled')return make('confirm_appointment','Confirmar cita programada','Consulta la agenda y confirma con la persona por un canal autorizado.');
   return make('await_appointment','Cita confirmada','Da seguimiento a la cita ya confirmada; evita duplicar el agendamiento.');
  }
  const latest=agenda.rows[0];
  if(latest&&(latest.status==='no_show'||latest.status==='cancelled'))return make('reschedule_review','Revisar cita anterior','La última cita figura como inasistencia o cancelada. Contacta a la persona si procede y acuerda una nueva fecha.','review');
  if(latest?.status==='attended'&&!timestamp(latest.outcome_at))return make('verify_outcome','Verificar asistencia','La fecha del resultado no está comprobada. Revisa la agenda.','review');
  if(by.contacted==='review')return make('verify_history','Verificar historial de contacto','Actualiza los registros antes de dar por hecho el contacto.','review');
  if(by.contacted!=='verified'&&a.stage==='new')return make('contact','Registrar contacto','Si no está registrado, realiza el contacto por un canal autorizado y registra el resultado.');
  if(by.preinterview!=='verified'&&by.intake==='verified')return make('review_preinterview','Revisar preentrevista','Comprueba las respuestas registradas o completa la entrevista con la persona; no es un rechazo.');
  if(!dossier)return make('verify_dossier','Verificar expediente','No se pudo consultar el checklist autorizado. Actualiza el expediente antes de continuar.','review');
  if(dossier.requiredCount===0)return make('configure_dossier','Configurar requisitos de la vacante','Revisa y publica el checklist de requisitos desde el expediente o Vacantes.');
  if(!dossier.documentationComplete){
   if(dossier.canReview===false)return make('review_authorization','Revisar autorización del expediente','El checklist está visible pero no se acredita autorización para registrar evidencia.','review');
   return make('complete_dossier','Revisar requisitos pendientes',dossier.outstandingCount+' requisito(s) por confirmar por RH. No se considera una decisión de contratación.',by.dossier==='review'?'review':'pending');
  }
  if(by.attendance==='verified')return make('human_evaluation','Registrar evaluación humana','Revisa la entrevista y el expediente. Solo RH decide y registra la contratación o el seguimiento.');
  if(by.attendance==='review')return make('verify_outcome','Verificar asistencia','La evidencia de la cita no es completa; revisa el historial.','review');
  return make('schedule','Coordinar siguiente cita','El checklist consta revisado, no existe una cita activa y la agenda completa está disponible. Verifica disponibilidad y acuerda una cita con la persona.');
 }
 function derive(a,workspace,feeds={}){
  if(!validApplication(a)||!uuid.test(workspace||''))return {valid:false,steps:[],notice:'No se pudo verificar esta postulación.'};
  const hist=historyState(feeds.history,a),sources=intakeState(feeds.intake,a),agenda=interviewState(feeds.interviews,a,workspace),dossier=dossierState(feeds.dossier,a,workspace);
  const entered=hist?.find(e=>e.version===1&&e.before_stage==null&&e.after_stage==='new');
  const contact=hist?.find(e=>e.after_stage==='contacted');
  const hired=hist?.find(e=>e.after_stage==='hired');
  const portal=sources?.find(s=>s.source===portalSource&&s.revoked_at==null);
  const intake=sources?.filter(s=>consentedSource(s.source)&&s.revoked_at==null).sort((x,y)=>Date.parse(y.recorded_at)-Date.parse(x.recorded_at))[0];
  const activeMessenger=sources?.find(s=>s.source==='messenger_link'&&s.revoked_at==null);
  const active=agenda?.rows.filter(i=>i.status==='scheduled'||i.status==='confirmed')||[];
  const attended=agenda?.rows.find(i=>i.status==='attended'&&timestamp(i.outcome_at));
  const unknownOutcome=agenda?.rows.some(i=>i.status==='attended'&&!timestamp(i.outcome_at));
  const latestException=agenda?.rows.find(i=>i.status==='no_show'||i.status==='cancelled');
  const schedule=active[0]||attended;
  const steps=[
   entered?verified('registered','Postulación registrada','Alta verificada · '+date(entered.occurred_at)):verified('registered','Postulación registrada','Expediente canónico visible en tu cartera.'),
   contact?verified('contacted','Contacto registrado','Etapa registrada · '+date(contact.occurred_at)):
    a.stage==='contacted'?verified('contacted','Contacto registrado','Etapa actual confirmada por la cartera.'):
    hist?pending('contacted','Contacto registrado','La etapa no aparece en los eventos disponibles.'):review('contacted','Contacto registrado','Historial no verificable. Actualiza antes de continuar.'),
   feeds.coreOnly===true?pending('intake','Recepción digital registrada','Origen digital aún no conectado a este expediente.'):intake?verified('intake','Recepción digital registrada',(intake.source===portalSource?'Registro privado THAY con consentimiento · ':'Recepción web acreditada (no equivale a entrevista concluida) · ')+date(intake.received_at)):
    sources===null?review('intake','Recepción digital registrada','No se pudo verificar el origen.'):
    activeMessenger?pending('intake','Recepción digital registrada','Vínculo de Messenger confirmado; no prueba entrevista ni consentimiento.'):
    sources.some(s=>consentedSource(s.source)&&s.revoked_at!=null)?review('intake','Recepción digital registrada','Recepción anterior revocada; no se acredita autorización vigente.'):
    pending('intake','Recepción digital registrada','Sin recepción web acreditada.'),
   portal?verified('preinterview','Preentrevista concluida','Entrevista THAY acreditada · '+date(portal.preinterview_completed_at)+'; pendiente de revisión RH.'):
   feeds.preinterview?.application_id===a.id&&feeds.preinterview.preinterview?.notice_version==='eterni-freelance-interview-v2'&&timestamp(feeds.preinterview.preinterview.completed_at)?verified('preinterview','Preentrevista concluida','Entrevista guiada registrada · '+date(feeds.preinterview.preinterview.completed_at)+'; pendiente de revisión RH.'):
   pending('preinterview','Preentrevista concluida','Sin registro durable de conclusión; la recepción web sola no la demuestra.'),
   (feeds.coreOnly===true||feeds.dossierDeferred===true)?pending('dossier','Expediente validado por RH','Checklist verificado disponible en una próxima integración.'):dossier===null?review('dossier','Expediente validado por RH','No se pudo comprobar el expediente de requisitos.'):
    dossier.documentationComplete?verified('dossier','Expediente validado por RH',dossier.humanConfirmedCount+' de '+dossier.requiredCount+' requisitos revisados por RH; no equivale a contratación.'):
    dossier.requiredCount===0?pending('dossier','Expediente validado por RH','No hay checklist vigente configurado.'):
    dossier.items.some(i=>i.state==='review_required'||i.state==='declared_no'||i.state==='declared_unclear')?review('dossier','Expediente validado por RH',dossier.outstandingCount+' requisitos pendientes de revisión humana.'):
    pending('dossier','Expediente validado por RH',dossier.humanConfirmedCount+' de '+dossier.requiredCount+' requisitos confirmados por RH.'),
   schedule?verified('appointment','Cita registrada',(schedule.status==='confirmed'?'Confirmación registrada':schedule.status==='attended'?'Cita con asistencia registrada':'Cita programada')+' · '+date(schedule.starts_at)):
    agenda===null?review('appointment','Cita registrada','No se pudo verificar la agenda.'):
    latestException?review('appointment','Cita registrada',latestException.status==='no_show'?'Última cita con inasistencia; revisar nueva fecha.':'Cita cancelada; revisar nueva fecha.'):
    agenda.full?pending('appointment','Cita registrada'):review('appointment','Cita registrada','Agenda parcial; no es posible confirmar ausencia.'),
   attended?verified('attendance','Asistencia registrada','Asistencia confirmada por RH · '+date(attended.outcome_at)):
    agenda===null||unknownOutcome?review('attendance','Asistencia registrada','Resultado de cita no verificable.'):
    latestException&&latestException.status==='no_show'?review('attendance','Asistencia registrada','Inasistencia registrada; requiere seguimiento humano.'):
    agenda.full?pending('attendance','Asistencia registrada'):review('attendance','Asistencia registrada','Agenda parcial; revisar historial.'),
   a.stage==='hired'&&hired?verified('hired','Contratación registrada','Etapa de contratación registrada · '+date(hired.occurred_at)):
    a.stage==='hired'?review('hired','Contratación registrada','La cartera indica contratado; falta verificar el evento de contratación.'):
    a.stage==='closed'?review('hired','Contratación registrada','Expediente cerrado; no se acredita contratación.'):
    pending('hired','Contratación registrada','Decisión final y registro a cargo de RH.')
  ];
  return {valid:true,steps,nextAction:nextAction(a,steps,agenda,(feeds.coreOnly===true||feeds.dossierDeferred===true)?null:dossier,Number.isFinite(feeds.nowMs)?feeds.nowMs:Date.now()),notice:'Cada punto refleja solo registros disponibles; no es una calificación ni una decisión automática. Si una fase no aplica o está sin evidencia, permanece sin confirmar.'};
 }
 const labels={verified:'Verificado',pending:'Pendiente',review:'Requiere revisión'};
 function el(doc,tag,className,text){const n=doc.createElement(tag);if(className)n.className=className;if(text!=null)n.textContent=text;return n;}
 // Compact evidence strip: never infer a completed step from a later stage.
 const stageNames={new:'Por contactar',contacted:'Contactado',interview:'Entrevista',evaluation:'Evaluación',hired:'Contratado',closed:'Cerrado'};
 const compactLabels={verified:'Registrado',pending:'Sin confirmar',review:'Revisar',current:'Etapa actual',closed:'Cerrado'};
 function compact(a,feeds={}){
  if(!validApplication(a))return [];
  const sources=intakeState(feeds.intake,a);
  const portal=sources?.find(s=>s.source===portalSource&&s.revoked_at==null);
  const intake=sources?.some(s=>consentedSource(s.source)&&s.revoked_at==null);
  const revoked=sources?.some(s=>consentedSource(s.source)&&s.revoked_at!=null);
  const pre=!!portal||feeds.preinterview?.application_id===a.id&&feeds.preinterview.preinterview?.notice_version==='eterni-freelance-interview-v2'&&timestamp(feeds.preinterview.preinterview.completed_at);
  return [
   row('intake',portal?'Registro THAY':'Recepción web',intake?'verified':revoked?'review':feeds.loaded&&sources===null?'review':'pending',portal?'Registro privado y consentimiento acreditados.':intake?'Recepción acreditada; no demuestra una entrevista concluida.':'Sin recepción comprobada.'),
   row('preinterview','Preentrevista THAY',pre?'verified':'pending',pre?'Conclusión acreditada; pendiente de revisión RH.':'Sin conclusión durable comprobada.'),
   row('registered','En cartera','verified','Postulación registrada.'),
   row('stage',stageNames[a.stage],a.stage==='closed'?'closed':'current','Etapa actual de la cartera; no implica actuación de THAY.')
  ];
 }
 function webProgress(r){
  if(!r||typeof r.taken!=='boolean')return [];
  const answers=r.screening&&typeof r.screening==='object'&&!Array.isArray(r.screening)&&['traslado','experiencia','disponibilidad'].every(k=>typeof r.screening[k]==='string'&&r.screening[k].trim());
  return [row('receipt','Recepción web','verified','Recibo visible en bandeja autorizada.'),row('answers','Respuestas THAY',answers?'verified':'pending','Respuestas declaradas, no validación de RH.'),row('registered',r.taken?'En cartera':'Por registrar',r.taken?'verified':'current',r.taken?'Postulación tomada.':'Pendiente de registro en cartera.')];
 }
 function gcProgress(r){
  if(!r||r.state!=='thay_contacted_pending')return [];
  return [row('thay','Contacto THAY','verified','Contacto inicial verificado.'),row('data','Datos pendientes','current','Falta confirmar datos del candidato.'),row('human',r.human_message_verified?'Contacto RH':'Contacto RH pendiente',r.human_message_verified?'verified':r.link_review?'review':'pending','El contacto humano no equivale a registro o contratación.')];
 }
 function renderCompact(host,steps,doc=host.ownerDocument){
  host.replaceChildren();
  if(!steps.length)return;
  const list=el(doc,'ul','cl360-progress-dots');list.setAttribute('aria-label','Progreso registrado');
  for(const step of steps){
   const item=el(doc,'li','cl360-progress-dot-item progress-'+step.state);
   const dot=el(doc,'span','cl360-progress-dot',step.state==='verified'?'✓':step.state==='review'?'!':step.state==='closed'?'×':step.state==='current'?'●':'○');
   dot.setAttribute('aria-hidden','true');item.append(dot,el(doc,'span','cl360-progress-label',step.label));
   item.setAttribute('aria-label',step.label+': '+compactLabels[step.state]);item.setAttribute('title',compactLabels[step.state]+' · '+step.detail);
   list.append(item);
  }
  host.append(list);
 }
 const compactActive=new WeakMap();
 async function loadCompact(host,{application,context,rpc,visible=()=>true}){
  const c=context(),ws=c?.workspace,uid=c?.user,token={};compactActive.set(host,token);
  const current=()=>{const x=context();return compactActive.get(host)===token&&host.isConnected&&visible()&&x?.workspace===ws&&x?.user===uid&&x?.area==='candidatos';};
  if(!uid||!uuid.test(ws||'')||!validApplication(application)||!current())return false;
  const args={p_workspace:ws,p_application:application.id};
  const call=async name=>{try{const {data,error}=await rpc(name,args);return error?null:data;}catch{return null;}};
  const [intake,preinterview]=await Promise.all([call('cl360_saas_current_intake_evidence'),call('cl360_saas_freelance_interview_evidence')]);
  if(!current())return false;
  renderCompact(host,compact(application,{intake,preinterview,loaded:true}));return true;
 }
 function render(host,result,doc=host.ownerDocument){
  host.replaceChildren();
  const title=el(doc,'h3','tracker-title','Seguimiento de la postulación');
  host.append(title,el(doc,'p','tracker-note',result.notice));
  if(!result.valid)return;
  const list=el(doc,'ol','tracker-steps');list.setAttribute('aria-label','Etapas y evidencia registrada');
  for(const item of result.steps){
   const li=el(doc,'li','tracker-step tracker-'+item.state);
   li.dataset.state=item.state;
   const dot=el(doc,'span','tracker-dot',item.state==='verified'?'✓':item.state==='review'?'!':'○');dot.setAttribute('aria-hidden','true');
   const name=el(doc,'strong','tracker-name',item.label);
   const state=el(doc,'span','tracker-state',labels[item.state]);
   const detail=el(doc,'small','tracker-detail',item.detail);
   li.append(dot,name,state,detail);list.append(li);
  }
  host.append(list);
  if(result.nextAction){
   const action=result.nextAction,section=el(doc,'section','tracker-next-action tracker-next-'+action.state);
   section.setAttribute('aria-label','Siguiente acción sugerida');
   section.append(el(doc,'span','tracker-next-kicker','Siguiente acción sugerida'),el(doc,'strong','tracker-next-title',action.label),el(doc,'p','tracker-next-detail',action.detail));
   host.append(section);
  }
 }
 function renderDossierEditor(host,raw,{app,ws,rpc,current,reload}){
  const d=dossierState(raw,app,ws);
  if(!d||!uuid.test(d.vacancyId||'')||typeof d.canConfigure!=='boolean'||typeof d.canReview!=='boolean')return;
  const doc=host.ownerDocument, section=el(doc,'section','cl360-dossier-editor');
  const title=el(doc,'h4','tracker-name','Expediente de requisitos');
  section.append(title,el(doc,'p','tracker-note','Pregunta únicamente si los requisitos y la documentación están listos. Marca sí, no o pendiente; el reclutador revisa los originales en la entrevista presencial. CL360 no recibe ni almacena CV, identificaciones, fotos, copias ni números de documentos. Confirmar requisitos no implica contratar.'));
  const msg=el(doc,'p','tracker-note');msg.setAttribute('role','status');section.append(msg);host.append(section);
  const editorControls=[];let pending=false;
  function button(parent,name,fn){const b=el(doc,'button','',name);b.type='button';b.addEventListener('click',fn);editorControls.push(b);parent.append(b);return b;}
  function field(parent,name,control){const label=el(doc,'label','',name+' ');label.append(control);parent.append(label);editorControls.push(control);}
  function select(parent,label,options){const input=el(doc,'select');for(const [value,name] of options){const o=el(doc,'option','',name);o.value=value;input.append(o);}field(parent,label,input);return input;}
  async function mutate(name,payload,success){
   if(!current()||pending)return;
   pending=true;for(const c of editorControls)c.disabled=true;msg.textContent='Registrando decisión de RH…';
   let ok=false;try{const {data,error}=await rpc(name,payload);ok=!error&&success(data);}catch{}
   if(!current())return;
   // Do not retry automatically; read the canonical result instead.
   msg.textContent=ok?'Registro confirmado.':'Resultado no confirmado; consultar antes de repetir.';
   await reload();
  }
  if(d.canConfigure){
   const details=el(doc,'details','');details.append(el(doc,'summary','','Configurar requisitos de esta vacante'));
   details.append(el(doc,'p','tracker-note','Selecciona solo lo exigido por la ficha vigente. Publicar una nueva versión invalida todas las confirmaciones anteriores de esta vacante.'));
   const choices=[];
   for(const [key,name] of Object.entries(requirementLabels)){const box=el(doc,'input');box.type='checkbox';box.checked=d.items.some(i=>i.key===key);field(details,name,box);choices.push([key,box]);}
   const ack=el(doc,'input');ack.type='checkbox';field(details,'Confirmo los requisitos de esta vacante y la nueva revisión de expedientes',ack);
   button(details,'Publicar checklist',()=>{const keys=choices.filter(([,box])=>box.checked).map(([key])=>key);if(!ack.checked||!keys.length){msg.textContent='Selecciona requisitos y confirma explícitamente.';return;}void mutate('cl360_dossier_publish_profile',{p_workspace:ws,p_vacancy:d.vacancyId,p_expected_revision:d.profileRevision??0,p_keys:keys,p_approve:true},x=>Number.isSafeInteger(x)&&x===(d.profileRevision??0)+1);});
   section.append(details);
  }
  if(!d.items.length)return;
  if(!d.canReview)section.append(el(doc,'p','tracker-note','Solo lectura: no existe origen web consentido y vigente o no tienes autorización de revisión.'));
  const list=el(doc,'ul','');section.append(list);
  for(const item of d.items){
   const li=el(doc,'li','');list.append(li);li.append(el(doc,'strong','',requirementLabels[item.key]+' · '+dossierLabels[item.state]));
   if(!d.canReview)continue;
   const detail=el(doc,'details','');detail.append(el(doc,'summary','','Registrar revisión'));li.append(detail);
   const status=select(detail,'Estado',[['declared_yes','La persona declara que sí'],['declared_no','La persona declara que no'],['declared_unclear','Declaración sin aclarar'],['review_required','Requiere revisión'],['human_confirmed','Confirmado personalmente por RH']]);
   const method=select(detail,'Método de revisión',[['self_report','Declaración de la persona'],['human_interview','Entrevista humana'],['offline_document_seen','Documento revisado presencialmente']]);
   const ack=el(doc,'input');ack.type='checkbox';field(detail,'Confirmo que registré esta declaración o revisión; no es decisión de contratación',ack);
   button(detail,'Guardar revisión',()=>{
    if(!ack.checked||!Object.hasOwn(dossierLabels,status.value)||status.value==='unrecorded'||(status.value.startsWith('declared_'))!==(method.value==='self_report')||(status.value==='human_confirmed'&&offlineOnly.has(item.key)&&method.value!=='offline_document_seen')){msg.textContent='Confirma la revisión y selecciona un método compatible.';return;}
    void mutate('cl360_dossier_record',{p_workspace:ws,p_application:app.id,p_expected_revision:d.profileRevision,p_key:item.key,p_expected_sequence:item.sequence,p_request:globalThis.crypto.randomUUID(),p_state:status.value,p_method:method.value,p_confirm:true},x=>Number.isSafeInteger(x)&&x>0);
   });
  }
 }
 const active=new WeakMap();
 function clear(host){active.delete(host);host.replaceChildren();}
 async function load(host,{application,context,rpc,visible=()=>true}){
  const initial=context();const token={};active.set(host,token);
  const ws=initial?.workspace,uid=initial?.user,app=application&&{id:application.id,stage:application.stage,version:application.version};
  const current=()=>{const c=context();return active.get(host)===token&&host.isConnected&&visible()&&c?.user===uid&&c?.workspace===ws&&c?.area==='candidatos';};
  if(!uid||!validApplication(app)||!uuid.test(ws||'')||!current()){clear(host);return false;}
  host.replaceChildren(el(host.ownerDocument,'p','tracker-note','Consultando registros autorizados…'));
  const args={p_workspace:ws,p_application:app.id};
  const call=async name=>{try{const {data,error}=await rpc(name,args);return !error?data:null}catch{return null}};
  const [history,interviews,intake,preinterview,dossier]=await Promise.all([
   call('cl360_saas_application_history'),call('cl360_saas_interview_history'),call('cl360_saas_current_intake_evidence'),call('cl360_saas_freelance_interview_evidence'),call('cl360_dossier_snapshot')
  ]);
  if(!current())return false;
  render(host,derive(app,ws,{history,interviews,intake,preinterview,dossier}));
  renderDossierEditor(host,dossier,{app,ws,rpc,current,reload:()=>load(host,{application,context,rpc,visible})});return true;
 }
 return {derive,render,load,clear,renderDossierEditor,compact,webProgress,gcProgress,renderCompact,loadCompact};
});

