(()=>{'use strict';
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const date=v=>typeof v==='string'&&Number.isFinite(Date.parse(v));
const kinds={access:'Acceso',rectification:'Rectificación',cancellation:'Cancelación',opposition:'Oposición',withdrawal:'Retiro de autorización',retention_review:'Revisión de conservación'};
const states={received:'Recibida',restricted_review:'Verificada · restringida',response_recorded:'Respuesta registrada',closed:'Cerrada · bloqueo conservado'};
const outcomes={granted:'Procedente',partial:'Parcialmente procedente',denied:'No procedente',withdrawn:'Desistimiento'};
const has=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
function validScopes(v){return Array.isArray(v)&&v.length<=100&&new Set(v.map(x=>x?.workspace_id)).size===v.length&&v.every(x=>x&&uuid(x.workspace_id)&&typeof x.slug==='string'&&/^[a-z0-9-]{1,100}$/.test(x.slug));}
function validCases(v){return Array.isArray(v)&&v.length<=200&&new Set(v.map(x=>x?.request_id)).size===v.length&&v.every(x=>x&&uuid(x.request_id)&&uuid(x.conversation_id)&&has(kinds,x.kind)&&has(states,x.state)&&date(x.received_at)&&(x.hold_request_id===null||uuid(x.hold_request_id))&&typeof x.internal_attention==='boolean'&&(x.outcome===null||has(outcomes,x.outcome))&&(x.verified_at===null||date(x.verified_at))&&(x.response_at===null||date(x.response_at))&&(x.closed_at===null||date(x.closed_at)));}
function validRetention(v){return Array.isArray(v)&&v.length<=200&&new Set(v.map(x=>x?.conversation_id)).size===v.length&&v.every(x=>x&&uuid(x.conversation_id)&&date(x.last_activity)&&x.review_required===true&&x.legacy_and_backup_review_required===true&&x.eligible_for_deletion===false);}
function validAlerts(v){return Array.isArray(v)&&v.length<=100&&new Set(v.map(x=>x?.alert_id)).size===v.length&&v.every(x=>x&&Object.keys(x).sort().join('|')==='acknowledged_at|alert_id|received_at|state'&&uuid(x.alert_id)&&date(x.received_at)&&(x.state==='pending'&&x.acknowledged_at===null||x.state==='acknowledged'&&date(x.acknowledged_at)&&Date.parse(x.acknowledged_at)>=Date.parse(x.received_at)));}
function text(tag,value=''){const n=document.createElement(tag);n.textContent=value;return n;}
function button(label,fn){const b=text('button',label);b.type='button';b.onclick=fn;return b;}
function options(node,labels){for(const [value,label] of Object.entries(labels)){const o=text('option',label);o.value=value;node.append(o);}}
const fmt=v=>date(v)?new Intl.DateTimeFormat('es-MX',{dateStyle:'medium',timeStyle:'short'}).format(new Date(v)):'—';
const localTime=()=>{const d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);};
function mount({trigger,dialog,host,context,rpc,selectedChat,openChat}){
 if(!trigger||!dialog||!host||typeof rpc!=='function')return null;
 let generation=0,scope=null,scopes=[],view=0,authorized=false,busy=false,uncertain=null,cases=[],retention=[],alerts=null,page=0,retPage=0,alertPage=0;
 const current=()=>{const c=context();return c?.active===true&&uuid(c.user)&&uuid(c.workspace)?{user:c.user,workspace:c.workspace}:null};
 const same=(g,c)=>{const n=current();return !!n&&g===generation&&n.user===c?.user&&n.workspace===c?.baseWorkspace&&scope?.user===c.user&&scope?.workspace===c.workspace;};
 const visible=(g,c,v)=>same(g,c)&&authorized&&dialog.open&&v===view;
 function clearView(){view++;busy=false;cases=[];retention=[];alerts=null;page=retPage=alertPage=0;host.replaceChildren();}
 function reset(){generation++;authorized=false;scope=null;scopes=[];uncertain=null;trigger.hidden=true;clearView();if(dialog.open)dialog.close();}
 dialog.addEventListener('close',clearView);
 async function probe(){
  const c=current();if(!c){reset();return;}
  if(scope?.user===c.user&&scope?.baseWorkspace===c.workspace&&authorized)return;
  reset();scope={...c,baseWorkspace:c.workspace};const g=generation,base=scope;
  try{
   const r=await rpc('cl360_thay_privacy_scopes',{});if(!same(g,base))return;
   if(!r?.error&&validScopes(r?.data)){
    scopes=r.data;if(!scopes.length)return;
    const target=scopes.find(x=>x.workspace_id===c.workspace)??scopes[0];
    scope={...base,workspace:target.workspace_id};
   }else if(r?.error){
    // Compatibility while the new RPC has not yet been installed: verify only the current workspace.
    const q=await rpc('cl360_thay_privacy_case_queue',{p_workspace:c.workspace,p_limit:1});if(!same(g,base)||q?.error||!validCases(q?.data))return;
    scopes=[{workspace_id:c.workspace,slug:'empresa-actual'}];
   }else return;
   authorized=true;trigger.hidden=false;
  }catch{if(same(g,base))reset();}
 }
 function label(value,input){const l=text('label');l.append(text('span',value),input);return l;}
 const fail=(status,message)=>{if(status)status.textContent=message;};
 async function chat(id,g,c,v,status){if(!visible(g,c,v)||busy||!uuid(id)||c.workspace!==c.baseWorkspace)return;busy=true;try{const opened=await openChat(id,c);if(!visible(g,c,v))return;if(opened){dialog.close();return;}fail(status,'No se encontró esta conversación en tu bandeja autorizada. No cambies asignaciones para acceder.');}catch{if(visible(g,c,v))fail(status,'No se pudo verificar el chat.');}finally{if(visible(g,c,v))busy=false;}}
 function render(g,c,v){
  if(!visible(g,c,v))return;host.replaceChildren();
  const intro=text('p','Área restringida. Registra y revisa solicitudes de datos; no envía mensajes, no borra expedientes y no libera bloqueos.');
  const status=text('p','');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  const refresh=button('Actualizar registros',()=>{if(!busy)void refreshQueues(g,c,v);});
  const chooser=text('select');chooser.disabled=busy||!!uncertain;options(chooser,Object.fromEntries(scopes.map(x=>[x.workspace_id,x.slug==='gc-seguridad-privada-rh'?'G&C Seguridad Privada':x.slug==='conexion-laboral-360'?'CL360 Martínez':x.slug.replaceAll('-',' ')])));chooser.value=c.workspace;
  chooser.addEventListener('change',()=>{if(!visible(g,c,v)||busy||uncertain||!scopes.some(x=>x.workspace_id===chooser.value))return;const target=chooser.value;clearView();scope={...c,workspace:target};void refreshQueues(g,scope,view);});
  host.append(label('Ámbito exclusivo de privacidad',chooser),intro,refresh,status);
  if(c.workspace!==c.baseWorkspace)host.append(text('p','Acceso delegado solo para privacidad. No permite abrir la bandeja ni cambiar asignaciones de reclutamiento.'));
  const alertWrap=text('section');alertWrap.className='privacy-case-list';
  alertWrap.append(text('h3','Alertas de privacidad · Dirección'),text('p','Revisa solicitudes sensibles derivadas por THAY. El acuse interno no verifica la identidad, autoriza entregar datos ni cierra un caso jurídico.'));
  if(alerts===null)alertWrap.append(text('p','Alertas no disponibles: se requiere autorización de privacidad y una sesión con doble factor. Los demás trámites conservan sus permisos.'));
  else{
   const pending=alerts.filter(x=>x.state==='pending').length;
   alertWrap.append(text('strong',pending+' pendientes en los '+alerts.length+' folios consultados'));
   if(!alerts.length)alertWrap.append(text('p','No se encontraron alertas en este ámbito.'));
   for(const row of alerts.slice(alertPage*5,alertPage*5+5)){
    const card=text('article');card.className='privacy-case-card';card.append(text('strong',row.state==='pending'?'Revisión de Dirección pendiente':'Acuse interno registrado'),text('small','Folio '+row.alert_id+' · '+fmt(row.received_at)));
    if(row.state==='acknowledged')card.append(text('small','Acuse: '+fmt(row.acknowledged_at)));
    else card.append(button('Registrar acuse interno',async()=>{
     if(!visible(g,c,v)||busy||!window.confirm('¿Confirmas que recibiste esta alerta? No implica autorización de divulgación ni cierre jurídico.'))return;
     if(!visible(g,c,v)||busy)return;busy=true;
     try{const r=await rpc('cl360_thay_privacy_alert_ack',{p_workspace:c.workspace,p_alert:row.alert_id});if(!visible(g,c,v))return;
      const d=r?.data;if(r?.error||d?.alert_id!==row.alert_id||d.state!=='acknowledged'||!date(d.acknowledged_at)||d.external_send!==false||d.automatic_deletion!==false||d.legal_review_complete!==false)throw Error();
      busy=false;await refreshQueues(g,c,v);
     }catch{if(visible(g,c,v)){busy=false;fail(status,'Acuse no confirmado. Actualiza el folio antes de repetir.');}}
    }));
    alertWrap.append(card);
   }
   if(alerts.length>5){const nav=text('nav');nav.className='privacy-case-pager';const prev=button('Anterior alerta',()=>{if(!busy&&alertPage>0){alertPage--;render(g,c,v);}}),next=button('Siguiente alerta',()=>{if(!busy&&(alertPage+1)*5<alerts.length){alertPage++;render(g,c,v);}});prev.disabled=alertPage===0;next.disabled=(alertPage+1)*5>=alerts.length;nav.append(prev,text('span',(alertPage+1)+' / '+Math.ceil(alerts.length/5)),next);alertWrap.append(nav);}
  }
  host.append(alertWrap);
  const form=text('form');form.className='privacy-case-form';const convo=text('input');convo.required=true;convo.maxLength=36;convo.placeholder='Referencia interna de la conversación';convo.autocomplete='off';convo.spellcheck=false;
  const selected=selectedChat?.();if(selected?.workspace===c.workspace&&uuid(selected.id))convo.value=selected.id;
  const kind=text('select');options(kind,kinds);const received=text('input');received.type='datetime-local';received.required=true;received.value=localTime();
  const submit=text('button',uncertain?'Verificar folio pendiente':'Registrar solicitud');submit.type='submit';submit.className='primary';submit.disabled=!!uncertain||!globalThis.crypto?.randomUUID;
  form.append(text('h3','Registrar solicitud'),label('Conversación exacta',convo),label('Tipo de solicitud',kind),label('Fecha de recepción (hora local)',received),submit);
  if(uncertain)form.append(text('p','Registro sin confirmación. Consulta el folio '+uncertain.request+' antes de generar otro.'));
  form.addEventListener('submit',async e=>{
   e.preventDefault();if(!visible(g,c,v)||busy||uncertain||!uuid(convo.value)||!has(kinds,kind.value)||!date(new Date(received.value).toJSON())){fail(status,'Comprueba la conversación y la fecha.');return;}
   const when=new Date(received.value).toISOString();if(Date.parse(when)>Date.now()+30000){fail(status,'La fecha no puede estar en el futuro.');return;}
   if(!window.confirm('¿Confirmas que esta es la conversación correcta de la empresa seleccionada? No se verificará identidad ni se enviará nada todavía.'))return;
   if(!visible(g,c,v)||busy)return;
   const request=globalThis.crypto.randomUUID();busy=true;submit.disabled=true;uncertain={request,convo:convo.value,kind:kind.value,when};
   try{const r=await rpc('cl360_thay_privacy_case_open',{p_workspace:c.workspace,p_conversation:convo.value,p_request:request,p_kind:kind.value,p_received_at:when});if(!visible(g,c,v))return;if(r?.error||r?.data?.request_id!==request||r.data.state!=='received')throw Error();uncertain=null;busy=false;await refreshQueues(g,c,v);}
   catch{if(visible(g,c,v)){busy=false;fail(status,'Resultado no confirmado. Actualiza y verifica el folio '+request+'. No generes otro.');}}
  });
  host.append(form);
  const caseWrap=text('section');caseWrap.className='privacy-case-list';caseWrap.append(text('h3','Solicitudes de privacidad · '+cases.length));
  const cap=[...cases];const pager=(n,total,onPrev,onNext)=>{const nav=text('nav');nav.className='privacy-case-pager';const p=button('Anterior',onPrev),q=button('Siguiente',onNext);p.disabled=n===0;q.disabled=(n+1)*5>=total;nav.append(p,text('span',(n+1)+' / '+Math.max(1,Math.ceil(total/5))),q);return nav;};
  const mutate=async(row,op,outcome,expected,confirmation)=>{
   if(!visible(g,c,v)||busy||!window.confirm(confirmation))return;if(!visible(g,c,v)||busy)return;busy=true;status.textContent='Registrando acción interna…';
   try{const r=await rpc('cl360_thay_privacy_case_advance',{p_workspace:c.workspace,p_request:row.request_id,p_operation:op,p_attested:true,p_outcome:outcome});if(!visible(g,c,v))return;if(r?.error||r?.data?.request_id!==row.request_id||r.data.state!==expected||r.data.external_send!==false||r.data.automatic_deletion!==false)throw Error();busy=false;await refreshQueues(g,c,v);}
   catch{if(visible(g,c,v)){busy=false;fail(status,'Acción no confirmada. Actualiza el folio; no repitas sin verificar.');}}
  };
  if(!cap.length)caseWrap.append(text('p','No hay solicitudes registradas.'));
  for(const row of cap.slice(page*5,page*5+5)){
   const card=text('article');card.className='privacy-case-card';card.append(text('strong',kinds[row.kind]+' · '+states[row.state]),text('small','Folio '+row.request_id+' · '+fmt(row.received_at)),text('p',row.internal_attention?'Requiere atención interna.':row.outcome?'Respuesta: '+outcomes[row.outcome]:'Pendiente de trámite.'));
   if(c.workspace===c.baseWorkspace)card.append(button('Abrir conversación',()=>void chat(row.conversation_id,g,c,v,status)));
   if(row.state==='received')card.append(button('Verificar y restringir',()=>void mutate(row,'verify',null,'restricted_review','Confirma que verificaste la identidad de la persona por canal seguro (o la revisión de conservación por el responsable). Se bloquearán nuevas respuestas; no se elimina información.')));
   if(row.state==='restricted_review'){const sel=text('select');options(sel,outcomes);card.append(label('Determinación registrada',sel),button('Registrar respuesta manual',()=>void mutate(row,'record_manual_response',sel.value,'response_recorded','¿Confirmas que la respuesta ya fue comunicada por el responsable a través del canal seguro? Este botón no envía nada.')));}
   if(row.state==='response_recorded')card.append(button('Cerrar trámite manual',()=>void mutate(row,'close_manual_case',null,'closed','¿Confirmas que revisaste y completaste las actuaciones aplicables fuera de esta pantalla? El bloqueo se conserva y no se borra nada.')));
   caseWrap.append(card);
  }
  if(cap.length>5)caseWrap.append(pager(page,cap.length,()=>{if(!busy&&page>0){page--;render(g,c,v)}},()=>{if(!busy&&(page+1)*5<cap.length){page++;render(g,c,v)}}));
  host.append(caseWrap);
  const ret=text('section');ret.className='privacy-case-list';ret.append(text('h3','Revisión de conservación · '+retention.length),text('p','Actividad de 30 días o más. Debes comprobar también expedientes anteriores, respaldos y obligaciones. Ninguna fila significa autorización para eliminar.'));
  if(!retention.length)ret.append(text('p','No se encontraron revisiones pendientes en este ámbito.'));
  for(const row of retention.slice(retPage*5,retPage*5+5)){const card=text('article');card.className='privacy-case-card';card.append(text('strong','Pendiente de revisión'),text('small','Última actividad: '+fmt(row.last_activity)));if(c.workspace===c.baseWorkspace)card.append(button('Abrir conversación',()=>void chat(row.conversation_id,g,c,v,status)));card.append(button('Preparar folio de revisión',()=>{if(visible(g,c,v)&&!busy){convo.value=row.conversation_id;kind.value='retention_review';form.scrollIntoView?.({block:'start'});convo.focus?.();}}));ret.append(card);}
  if(retention.length>5)ret.append(pager(retPage,retention.length,()=>{if(!busy&&retPage>0){retPage--;render(g,c,v)}},()=>{if(!busy&&(retPage+1)*5<retention.length){retPage++;render(g,c,v)}}));
  host.append(ret);
 }
 async function refreshQueues(g,c,v){
  if(!visible(g,c,v)||busy)return;busy=true;host.replaceChildren(text('p','Verificando permisos y solicitudes…'));
  try{const [a,b,alertResult]=await Promise.all([rpc('cl360_thay_privacy_case_queue',{p_workspace:c.workspace,p_limit:200}),rpc('cl360_thay_retention_review_queue',{p_workspace:c.workspace,p_limit:200}),Promise.resolve().then(()=>rpc('cl360_thay_privacy_alert_queue',{p_workspace:c.workspace,p_limit:100})).catch(()=>null)]);if(!visible(g,c,v))return;
   if(a?.error||b?.error||!validCases(a?.data)||!validRetention(b?.data))throw Error();
   cases=a.data;retention=b.data;alerts=!alertResult?.error&&validAlerts(alertResult?.data)?alertResult.data:null;alertPage=Math.min(alertPage,Math.max(0,Math.ceil((alerts?.length||0)/5)-1));if(uncertain&&cases.some(x=>x.request_id===uncertain.request))uncertain=null;page=Math.min(page,Math.max(0,Math.ceil(cases.length/5)-1));retPage=Math.min(retPage,Math.max(0,Math.ceil(retention.length/5)-1));busy=false;render(g,c,v);
  }catch{if(visible(g,c,v)){busy=false;host.replaceChildren(text('p','No se verificó el acceso. Cierra y vuelve a entrar en tu empresa.'));authorized=false;trigger.hidden=true;}}
 }
 trigger.onclick=()=>{if(!authorized||!same(generation,scope)||typeof dialog.showModal!=='function')return;clearView();dialog.showModal();void refreshQueues(generation,scope,view);};
 return {probe,reset};
}
window.cl360PrivacyAdmin={mount,validCases,validRetention,validScopes,validAlerts};
})();
