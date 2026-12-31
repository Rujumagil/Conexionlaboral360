(()=>{'use strict';
function mount(scope,rpc,applications,openCandidate,sendTransport=null,onUpdated=()=>{}){
 const $=id=>document.getElementById(id);
 let loading=null,generation=0,key=null,threads=[],selected=null,activeLink=null,busy=false,detailReady=false,channel='all',labelsReady=false,labelBusy=false,labelRows=new Map(),canonicalRows=[],activeTicket=null,tickets=new Map();
 let waRows=[],waSelected=null,waReady=false;
 const thayStates=new Map();let thaySupported=false,thayTimer=null,thayFetching=false;
 const mobile=window.matchMedia?.('(max-width:940px)')??{matches:false};let inboxReady=false,pollToken=0,polling=false,sidebarSignature='',pollFailed=false;
 const chatOptions=$('inbox-chat-options'),listOptions=document.querySelector?.('.inbox-list-options'),footerOptions=document.querySelector?.('.inbox-footer-details');
 function mobileLayout(){if(chatOptions)chatOptions.open=!mobile.matches;if(footerOptions)footerOptions.open=!mobile.matches;if(listOptions)listOptions.open=false;const searches=document.querySelector?.('.inbox-search-controls'),channels=document.querySelector?.('.inbox-channels'),state=$('inbox-channel-state');if(!searches||!channels||!state)return;
 if(mobile.matches){history.before(linkPanel);channels.before(searches);}else{detail.append(linkPanel);state.after(searches);}}
 
 const thayLabels=Object.freeze({urgent:['URGENTE · Tomar conversación','THAY se detuvo: requiere intervención humana. No hay una respuesta automática activa.'],active:['THAY ON','THAY está atendiendo este primer mensaje.'],responded:['THAY · respondió','Primera respuesta registrada; no indica seguimiento automático.'],human_pending:['THAY OFF · seguimiento','El candidato respondió; requiere seguimiento humano.'],human:['THAY OFF · humano','El reclutador tomó la conversación.'],review:['THAY OFF · revisar','La respuesta requiere verificación; no reenviar automáticamente.'],off:['THAY OFF','No hay una respuesta automática activa.']});
 const tags=Object.freeze({new:'Nuevo',contact:'Por contactar',followup:'En seguimiento',interview:'Entrevista',hired:'Contratado'});const layout=$('inbox-layout'),labelFilter=$('inbox-label-filter'),labelEditor=$('inbox-label-editor'),labelSave=$('inbox-label-save'),labelStatus=$('inbox-label-status'),linkPanel=$('inbox-link');
 for(const [id,name] of Object.entries(tags)){labelFilter.append(new Option(name,id));labelEditor.append(new Option(name,id));}labelFilter.append(new Option('Sin etiqueta','none'));linkPanel.ontoggle=()=>linkPanel.querySelector('summary').setAttribute('aria-expanded',String(linkPanel.open));
 const list=$('messenger-threads'),history=$('messenger-history'),detail=$('messenger-detail'),choice=$('messenger-application'),confirmBox=$('messenger-confirm');
 const status=t=>{$('messenger-status').textContent=t;};
 const detailStatus=t=>{$('messenger-detail-status').textContent=t;};
 const date=value=>{const d=new Date(value);return value&&Number.isFinite(d.getTime())?d.toLocaleString('es-MX',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Mexico_City'}):'Fecha no disponible';};
 const compactDate=v=>{const d=new Date(v);return v&&Number.isFinite(+d)?d.toLocaleString('es-MX',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hour12:false,timeZone:'America/Mexico_City'}):'Sin fecha';};
 const text=(tag,value)=>{const el=document.createElement(tag);el.textContent=value;return el;};
 function context(){const s=scope();return s.user&&s.workspace&&s.role==='recruiter'&&s.active?s:null;}
 function matches(n,s){const now=context();return n===generation&&now?.user===s.user&&now?.workspace===s.workspace;}
 mobileLayout();mobile.addEventListener?.('change',mobileLayout);
 function viewportHeight(){const v=window.visualViewport;if(v&&Math.abs(v.scale-1)<.01)layout.style.setProperty('--inbox-visual-height',Math.floor(v.height)+'px');else layout.style?.removeProperty('--inbox-visual-height');}
 window.visualViewport?.addEventListener('resize',viewportHeight);viewportHeight();
 const composer=window.cl360MessengerComposer?.mount({history,context,selected:()=>selected,transport:sendTransport,windowBadge:$('inbox-response-window'),onPending:beginPending,onOutcome:finishOutcome,onRecorded:(r,ticket)=>refreshAfterSend(r,ticket)});
 function statusBadge(id){const v=thayStates.get(id);if(!thaySupported||!v)return null;const b=text('small',thayLabels[v][0]);b.className='inbox-thay-badge';b.dataset.thayState=v;b.title=thayLabels[v][1];return b;}
 const followup=window.cl360MessengerFollowupReview?.create({scope:context,rpc,threads:()=>threads,selected:()=>selected,onUpdate:()=>{const top=list.scrollTop;renderList();list.scrollTop=top;}});
 const andyDraft='Gracias por tu pregunta. Voy a confirmar esa información de la vacante para darte una respuesta correcta por este medio.';
 const resumeWorkspace='c7ab2a78-08e0-4a29-8a3b-fadaf244002f';
 function renderResumeControl(){
  const b=$('inbox-thay-resume'),s=context();
  if(!b)return;
  const show=!!(s?.workspace===resumeWorkspace&&selected&&!waSelected&&thaySupported&&thayStates.get(selected.id)==='human');
  b.hidden=!show;b.disabled=!show||!detailReady||busy||labelBusy||!!activeTicket||!!composer?.isPending?.();
 }
 $('inbox-thay-resume')?.addEventListener('click',async()=>{
  const b=$('inbox-thay-resume'),notice=$('inbox-thay-resume-status'),s=context(),r=selected,n=generation;
  if(!s||!r||s.workspace!==resumeWorkspace||b.hidden||b.disabled||thayStates.get(r.id)!=='human'||!detailReady||busy||labelBusy||activeTicket||composer?.isPending?.())return;
  if($('cl360-compose-body')?.value.trim()){notice.textContent='Termina tu borrador o bórralo antes de devolver el chat a THAY.';return;}
  busy=true;controls();composer?.suspend('Devolviendo esta conversación a THAY…');notice.textContent='Verificando autorización…';
  try{
   const result=await rpc('cl360_thay_resume_conversation',{p_workspace:s.workspace,p_conversation:r.id});
   if(!matches(n,s)||selected?.id!==r.id)return;
   if(result?.error||result?.data!==true){notice.textContent='No se pudo reactivar THAY. El chat sigue en control humano; revisa permisos o mensajes pendientes.';return;}
   const verified=await rpc('cl360_saas_messenger_thay_states',{p_workspace:s.workspace});
   if(!matches(n,s)||selected?.id!==r.id)return;
   const top=list.scrollTop;applyThay(verified,s);renderList();list.scrollTop=top;
   const state=thaySupported?thayStates.get(r.id):null;
   notice.textContent=state==='active'?'THAY reactivado. Continuará con el siguiente mensaje del candidato.':state&&state!=='human'?'Control devuelto; THAY continuará al recibir otro mensaje si el canal está disponible.':'Solicitud registrada; no se pudo confirmar el estado. Actualiza antes de intentar de nuevo.';
  }catch{if(matches(n,s)&&selected?.id===r.id)notice.textContent='No se confirmó la reactivación. Actualiza el chat antes de intentarlo otra vez.';}
  finally{if(matches(n,s)&&selected?.id===r.id){busy=false;controls();void composer?.recheck();}}
 });
 function renderThayDetail(){followup?.render();renderResumeControl();const el=$('inbox-thay-detail');const v=selected&&thaySupported?thayStates.get(selected.id):null;
  if(el){el.hidden=!v;el.textContent=v?thayLabels[v][0]:'';el.dataset.thayState=v||'';el.title=v?thayLabels[v][1]:'';}
  const assist=$('inbox-andy-assist'),suggestion=$('inbox-andy-proposal'),notice=$('inbox-andy-notice');
  if(assist){assist.hidden=v!=='urgent';if(suggestion)suggestion.textContent=v==='urgent'?andyDraft:'';if(notice&&v!=='urgent')notice.textContent='';}
 }
 $('inbox-andy-use')?.addEventListener('click',()=>{
  const notice=$('inbox-andy-notice'),ctx=context();
  if(!ctx||!selected||!thaySupported||thayStates.get(selected.id)!=='urgent'||!detailReady||busy||labelBusy){if(notice)notice.textContent='La conversación no está lista para tomar el control.';return;}
  const box=$('cl360-compose-body');
  if(!box||box.disabled){if(notice)notice.textContent='El canal no permite enviar ahora. Puedes revisar la sugerencia sin enviarla.';return;}
  if(box.value.trim()){if(notice)notice.textContent='Ya tienes un borrador; no lo reemplazamos.';return;}
  box.value=andyDraft;box.dispatchEvent(new Event('input',{bubbles:true}));box.focus();
  if(notice)notice.textContent='Borrador listo para editar. Solo se enviará si tú eliges Enviar respuesta.';
 });

 function applyThay(result,s){const d=result?.data;let next=new Map(),supported=false;
  if(!result?.error&&d?.workspace_id===s.workspace&&d.recruiter_id===s.user&&d.supported===true&&Array.isArray(d.states)&&d.states.length<=300&&d.states.every(row=>row&&typeof row.conversation_id==='string'&&Object.hasOwn(thayLabels,row.state))&&new Set(d.states.map(row=>row.conversation_id)).size===d.states.length){supported=true;for(const row of d.states)if(threads.some(t=>t.id===row.conversation_id))next.set(row.conversation_id,row.state);}
  const changed=supported!==thaySupported||next.size!==thayStates.size||[...next].some(([id,v])=>thayStates.get(id)!==v);
  thaySupported=supported;thayStates.clear();for(const [id,v] of next)thayStates.set(id,v);renderThayDetail();return changed;
 }
 async function refreshThay(){const s=context(),n=generation;if(!s||busy||labelBusy||thayFetching||!thaySupported)return;thayFetching=true;try{const result=await rpc('cl360_saas_messenger_thay_states',{p_workspace:s.workspace});if(!matches(n,s))return;if(applyThay(result,s)){const top=list.scrollTop;renderList();list.scrollTop=top;}}catch{if(matches(n,s)&&applyThay(null,s)){const top=list.scrollTop;renderList();list.scrollTop=top;}}finally{thayFetching=false;}}
 function setChannelChrome(isWhatsApp){const badge=$('inbox-contact-channel'),hint=$('inbox-send-hint');if(badge)badge.textContent=isWhatsApp?'WhatsApp · Solo lectura':'Messenger';if(hint)hint.textContent=isWhatsApp?'Envíos y respuestas de THAY desactivados.':'El envío de respuestas depende de la autorización del servidor y la ventana de Messenger.';}
 function resetDetail(){if($('inbox-thay-resume-status'))$('inbox-thay-resume-status').textContent='';waSelected=null;setChannelChrome(false);if(chatOptions)chatOptions.hidden=false;linkPanel.hidden=!!context()?.mirrored;if(mobile.matches&&chatOptions)chatOptions.open=false;composer?.reset();if($('inbox-andy-notice'))$('inbox-andy-notice').textContent='';canonicalRows=[];activeTicket=null;labelBusy=false;labelEditor.value='';labelStatus.textContent='';linkPanel.open=false;layout.dataset.hasThread='false';$('inbox-empty').hidden=false;$('inbox-avatar').textContent='';selected=null;activeLink=null;busy=false;detailReady=false;detail.hidden=true;history.replaceChildren();choice.replaceChildren();confirmBox.checked=false;$('messenger-contact').textContent='';$('messenger-link-state').textContent='';detailStatus('');renderThayDetail();controls();}
 function reset(){followup?.reset();generation++;loading=null;inboxReady=false;pollFailed=false;sidebarSignature='';pollToken++;polling=false;if(listOptions)listOptions.open=false;if(thayTimer!==null)clearInterval(thayTimer);thayTimer=null;thayStates.clear();thaySupported=false;thayFetching=false;composer?.reset(true);tickets.clear();key=null;threads=[];waRows=[];waReady=false;channel='all';labelRows.clear();labelsReady=false;labelFilter.value='all';list.replaceChildren();$('messenger-search').value='';resetDetail();status('');renderChannel();}
 const labelValue=r=>labelRows.get(r?.id)?.label??null;
 const validTag=v=>v===null||typeof v==='string'&&Object.hasOwn(tags,v);
 const canon=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es-MX').trim();
 const initial=name=>Array.from(String(name||'Contacto').trim()).slice(0,1).join('').toLocaleUpperCase('es-MX')||'?';
 function renderChannel(){const available=channel==='all'||channel==='messenger';for(const b of document.querySelectorAll('[data-inbox-channel]')){b.setAttribute('aria-pressed',String(b.dataset.inboxChannel===channel));if(b.dataset.inboxChannel==='messenger')b.textContent='Messenger · '+threads.length;if(b.dataset.inboxChannel==='whatsapp')b.textContent=waReady?'WhatsApp · '+waRows.length:'WhatsApp';}
  $('inbox-channel-state').textContent=available?'Messenger: conversaciones asignadas y autorizadas. Consulta WhatsApp en su pestaña.':channel==='whatsapp'?'WhatsApp · Solo lectura. Únicamente conversaciones autorizadas y asignadas.':'Web: THAY realiza entrevistas guiadas en la bolsa; sus resúmenes privados aparecen por vacante en Candidatos.';
  labelFilter.disabled=!labelsReady||!available;
 }
 function controls(){
  renderResumeControl();
  $('inbox-back').disabled=busy||labelBusy;
  labelEditor.disabled=!labelsReady||!detailReady||busy||labelBusy;
  labelSave.disabled=labelEditor.disabled||!selected||(labelEditor.value||null)===labelValue(selected);
  for(const id of ['messenger-refresh','inbox-refresh-mobile','inbox-refresh-chat'])if($(id))$(id).disabled=busy||labelBusy||!context();
  for(const el of list.querySelectorAll('button'))el.disabled=busy||labelBusy;
  choice.disabled=busy||labelBusy||!detailReady||activeLink!==null;
  confirmBox.disabled=busy||labelBusy||!detailReady;
  $('messenger-link').hidden=activeLink!==null;
  $('messenger-link').disabled=busy||labelBusy||!detailReady||!confirmBox.checked||!choice.value;
  $('messenger-unlink').hidden=activeLink===null;
  $('messenger-unlink').disabled=busy||labelBusy||!detailReady||!confirmBox.checked||!applications().some(a=>a.id===activeLink);
  $('messenger-open-candidate').hidden=activeLink===null||!applications().some(a=>a.id===activeLink);
  $('messenger-open-candidate').disabled=busy||labelBusy||!detailReady;
 }
 function renderList(){
  if(channel==='whatsapp'){renderWhatsAppList();return;}
  renderChannel();list.replaceChildren();const q=canon($('messenger-search').value),tag=labelFilter.value,available=channel==='all'||channel==='messenger';
  const visible=available?threads.filter(r=>(!q||canon(r.display_name).includes(q))&&(!labelsReady||tag==='all'||(tag==='none'?labelValue(r)===null:labelValue(r)===tag))):[];
  for(const r of visible){
   const b=text('button',''),row=text('span','');b.type='button';b.className='messenger-thread';b.setAttribute('aria-pressed',String(r.id===selected?.id));b.dataset.channel='messenger';b.dataset.threadId=r.id;row.className='inbox-thread-row';
   const avatar=text('span',initial(r.display_name));avatar.className='inbox-avatar';avatar.setAttribute('aria-hidden','true');const body=text('span','');body.className='inbox-thread-content';
   const title=text('span','');title.className='inbox-thread-title';const timestamp=text('small',compactDate(r.last_message_at));timestamp.title=date(r.last_message_at);title.append(text('strong',r.display_name),timestamp);const preview=text('span',r.last_message_preview||'Sin vista previa');preview.className='inbox-preview';
   const badges=text('span','');badges.className='inbox-thread-badges';const badge=text('small','Messenger');badge.className='inbox-channel-badge';badges.append(badge);const thay=statusBadge(r.id);if(thay)badges.append(thay);const review=followup?.badge(r.id);if(review)badges.append(review);
   if(labelsReady&&labelValue(r)){const t=text('small',tags[labelValue(r)]);t.className='inbox-tag';t.dataset.tag=labelValue(r);badges.append(t);}
   body.append(title,preview,badges);row.append(avatar,body);b.append(row);b.addEventListener('click',()=>{if(!busy&&!labelBusy&&context())void open(r);});const item=text('div','');item.setAttribute('role','listitem');item.append(b);list.append(item);
  }
  if(channel==='web'){const note=text('p','Las entrevistas web completadas con THAY aparecen en la recepción por vacante. No se almacenan mensajes libres ni chats completos.'),go=text('a','Ver postulaciones web');go.href='#thay';go.className='inbox-thread';list.append(note,go);}else if(!list.children.length)list.append(text('p',!available?'Canal no habilitado.':q||tag!=='all'?'Sin coincidencias.':'Sin conversaciones habilitadas.'));
  controls();
 }
 function renderWhatsAppList(){
  renderChannel();list.replaceChildren();const q=canon($('messenger-search').value);
  for(const r of waRows.filter(r=>!q||canon(r.display_name).includes(q))){
   const b=text('button','');b.type='button';b.className='messenger-thread';b.dataset.channel='whatsapp';b.dataset.threadId=r.id;b.setAttribute('aria-pressed',String(waSelected?.id===r.id));
   const row=text('span','');row.className='inbox-thread-row';const avatar=text('span',initial(r.display_name));avatar.className='inbox-avatar';avatar.setAttribute('aria-hidden','true');
   const body=text('span','');body.className='inbox-thread-content';const title=text('span','');title.className='inbox-thread-title';title.append(text('strong',r.display_name),text('small',compactDate(r.last_message_at)));
   const preview=text('span',r.last_message_preview||'Sin vista previa');preview.className='inbox-preview';const badge=text('small','WhatsApp');badge.className='inbox-channel-badge';
   const badges=text('span','');badges.className='inbox-thread-badges';badges.append(badge);body.append(title,preview,badges);row.append(avatar,body);b.append(row);
   b.addEventListener('click',()=>{if(!busy&&context())void openWhatsApp(r);});const item=text('div','');item.setAttribute('role','listitem');item.append(b);list.append(item);
  }
  if(!list.children.length)list.append(text('p',busy?'Consultando…':waReady?(q?'Sin coincidencias.':'Sin conversaciones de WhatsApp asignadas.'):'WhatsApp no está disponible en esta cuenta o espacio.'));
  controls();
 }
 async function loadWhatsApp(){
  const s=context();if(!s||busy||channel!=='whatsapp')return;
  const previous=waSelected?.id,n=++generation;resetDetail();busy=true;waRows=[];waReady=false;renderList();status('Consultando WhatsApp autorizado…');
  try{
   const response=await rpc('cl360_saas_eterni_whatsapp_my_inbox',{p_workspace:s.workspace,p_conversation:null});
   if(!matches(n,s)||channel!=='whatsapp')return;
   if(response?.error||!validList(response?.data))throw Error('whatsapp');
   waRows=response.data;waReady=true;busy=false;renderList();status(waRows.length+' conversaciones de WhatsApp visibles.');
   const row=waRows.find(r=>r.id===previous);if(row)await openWhatsApp(row);
  }catch{if(matches(n,s)&&channel==='whatsapp'){waRows=[];waReady=false;resetDetail();renderList();status('No se pudo verificar el acceso a WhatsApp. No se muestran datos anteriores.');}}
 }
 async function openWhatsApp(r){
  const s=context();if(!s||channel!=='whatsapp'||!waRows.some(x=>x.id===r.id))return;
  const n=++generation;resetDetail();waSelected=r;busy=true;detail.hidden=false;$('inbox-empty').hidden=true;layout.dataset.hasThread='true';$('inbox-avatar').textContent=initial(r.display_name);$('messenger-contact').textContent=r.display_name;
  setChannelChrome(true);linkPanel.hidden=true;if(chatOptions)chatOptions.hidden=true;detailStatus('Consultando historial autorizado…');renderList();
  try{
   const response=await rpc('cl360_saas_eterni_whatsapp_my_inbox',{p_workspace:s.workspace,p_conversation:r.id});
   if(!matches(n,s)||channel!=='whatsapp'||waSelected?.id!==r.id)return;
   if(response?.error||!validHistory(response?.data))throw Error('whatsapp');
   renderHistory(response.data);busy=false;detailStatus('Historial autorizado actualizado.');controls();history.scrollTop=history.scrollHeight;
   if(mobile.matches)$('inbox-back').focus({preventScroll:true});
  }catch{if(matches(n,s)&&channel==='whatsapp'){waRows=[];waReady=false;resetDetail();renderList();status('No se pudo verificar el historial de WhatsApp. Actualiza la bandeja.');}}
 }
 function validList(data){return Array.isArray(data)&&data.length<=300&&data.every(r=>r&&typeof r.id==='string'&&typeof r.display_name==='string'&&(r.last_message_preview==null||typeof r.last_message_preview==='string'))&&new Set(data.map(r=>r.id)).size===data.length;}
 function validHistory(data){return Array.isArray(data)&&data.length<=150&&data.every(r=>r&&typeof r.id==='string'&&(r.body==null||typeof r.body==='string')&&['incoming','outgoing','internal','system'].includes(r.direction))&&new Set(data.map(r=>r.id)).size===data.length;}
 async function fetchSidebar(s,n){
  const [inbox,labels,thay]=await Promise.all([rpc('cl360_saas_messenger_my_inbox',{p_workspace:s.workspace,p_conversation:null}),Promise.resolve().then(()=>rpc('cl360_saas_my_conversation_labels',{p_workspace:s.workspace})).catch(()=>({error:true})),Promise.resolve().then(()=>rpc('cl360_saas_messenger_thay_states',{p_workspace:s.workspace})).catch(()=>({error:true}))]);if(!matches(n,s))return null;
  if(!inbox||inbox.error||!validList(inbox.data))throw Object.assign(Error('sidebar'),{code:inbox?.error?.code});
  return {data:inbox.data,labels,thay};
 }
 function sidebarKey({data,labels,thay}){const l=labels?.data,t=thay?.data;return JSON.stringify([data,!!labels?.error,l?.workspace_id,l?.recruiter_id,l?.channel,l?.labels,!!thay?.error,t?.workspace_id,t?.recruiter_id,t?.supported,t?.states]);}
 function applySidebar(result,s){sidebarSignature=sidebarKey(result);const {data,labels,thay}=result,top=list.scrollTop;threads=data;applyThay(thay,s);labelRows.clear();labelsReady=false;
  const l=labels?.data;if(!labels?.error&&l?.workspace_id===s.workspace&&l.recruiter_id===s.user&&l.channel==='messenger'&&Array.isArray(l.labels)&&l.labels.length<=300&&l.labels.every(r=>r&&typeof r.conversation_id==='string'&&validTag(r.label)&&Number.isInteger(r.version)&&r.version>0)&&new Set(l.labels.map(r=>r.conversation_id)).size===l.labels.length){labelsReady=true;for(const row of l.labels)if(threads.some(t=>t.id===row.conversation_id))labelRows.set(row.conversation_id,row);}
  if(!labelsReady)labelFilter.value='all';if(selected&&!threads.some(t=>t.id===selected.id)){tickets.delete(selected.id);resetDetail();}if(selected){selected=threads.find(t=>t.id===selected.id);labelEditor.value=labelValue(selected)||'';labelStatus.textContent=labelsReady?'No modifica la etapa ATS.':'Etiquetas no verificadas.';}
  renderList();list.scrollTop=top;status(data.length?data.length+' conversaciones visibles.'+(!labelsReady?' Etiquetas aún sin verificar.':''):'No hay conversaciones habilitadas en este espacio.');
 }
 async function load(){
  const s=context();if(!s||busy)return;const n=++generation;threads=[];labelRows.clear();labelsReady=false;list.replaceChildren();resetDetail();status('Consultando conversaciones autorizadas…');
  try{const result=await fetchSidebar(s,n);if(!result||!matches(n,s))return;applySidebar(result,s);inboxReady=true;onUpdated();void followup?.refresh();}
  catch{if(matches(n,s)){inboxReady=true;threads=[];list.replaceChildren();resetDetail();status('No se pudo verificar la bandeja. No se muestran datos anteriores.');}}
 }
 function enter(){const s=context();if(!s){reset();status('Disponible únicamente para reclutadores autorizados.');return;}const k=s.user+'|'+s.workspace;if(key===k)return;reset();key=k;loading=load();thayTimer=setInterval(()=>{if(document.hidden||channel==='whatsapp')return;if(mobile.matches)void pollInbox();else void refreshThay();void followup?.refresh();},20000);}
 async function open(r,after=''){
  const s=context();if(!s||!threads.some(x=>x.id===r.id))return;const preserveLink=selected?.id===r.id&&linkPanel.open;const n=++generation;resetDetail();selected=r;const saved=tickets.get(r.id);if(saved&&saved.s.workspace===s.workspace&&saved.s.user===s.user&&saved.state!=='pending'){activeTicket=saved;saved.n=n;saved.s=s;saved.r=r;}detail.hidden=false;$('inbox-empty').hidden=true;layout.dataset.hasThread='true';$('inbox-avatar').textContent=initial(r.display_name);$('messenger-contact').textContent=r.display_name;renderThayDetail();linkPanel.open=preserveLink;labelEditor.value=labelValue(r)||'';labelStatus.textContent=labelsReady?'No modifica la etapa ATS.':'Etiquetas no verificadas.';detailStatus('Consultando historial y expediente…');renderList();if(mobile.matches)$('inbox-back').focus({preventScroll:true});
  try{
   const args={p_workspace:s.workspace,p_conversation:r.id};
   const [messages,link]=await Promise.all([rpc('cl360_saas_messenger_my_inbox',args),rpc('cl360_saas_messenger_application_link',args)]);
   if(!matches(n,s))return;
   if(messages.error||link.error||!validHistory(messages.data)||!link.data||!Object.hasOwn(link.data,'application_id')||(link.data.application_id!==null&&typeof link.data.application_id!=='string'))throw Error();
   activeLink=link.data.application_id;
   renderHistory(messages.data);
   choice.append(new Option('Seleccionar expediente existente',''));
   for(const a of applications())if(typeof a.id==='string'&&typeof a.full_name==='string'&&typeof a.vacancy_label==='string')choice.append(new Option(a.full_name+' · '+a.vacancy_label,a.id));
   const found=applications().find(a=>a.id===activeLink);
   $('messenger-link-state').textContent=activeLink===null?'Sin vínculo visible.':found?'Expediente vinculado: '+found.full_name+' · '+found.vacancy_label:'Expediente vinculado fuera de la lista cargada. Solicita revisión.';
   detailReady=true;detailStatus(after||'Historial autorizado actualizado.');controls();history.scrollTop=history.scrollHeight;void composer?.open(s,r);
  }catch{if(matches(n,s)){resetDetail();renderList();status('No se pudo verificar el historial o expediente. Actualiza la bandeja.');}}
 }
 // Mobile read-only updates. Never replace a draft, open another chat, or retry a send.
 async function pollInbox(){
  const s=context(),n=generation,r=selected;
  if(channel==='whatsapp'||!s||!inboxReady||document.hidden||busy||labelBusy||polling||composer?.isPending()||activeTicket||(r&&!detailReady)||r&&labelsReady&&(labelEditor.value||null)!==labelValue(r))return;
  polling=true;const token=++pollToken;
  const current=()=>token===pollToken&&matches(n,s)&&!document.hidden&&!busy&&!labelBusy&&!composer?.isPending()&&!activeTicket&&selected?.id===r?.id&&(!r||detailReady&&(!labelsReady||(labelEditor.value||null)===labelValue(r)));
  try{
   const result=await fetchSidebar(s,n);if(!result||!current())return;
   if(sidebarKey(result)!==sidebarSignature||pollFailed){applySidebar(result,s);onUpdated();}
   if(!r||!selected){pollFailed=false;return;}
   const response=await rpc('cl360_saas_messenger_my_inbox',{p_workspace:s.workspace,p_conversation:r.id});
   if(!current())return;
   if(response.error||!validHistory(response.data))throw Object.assign(Error('history'),{code:response.error?.code});
   const rows=response.data;
   const changed=JSON.stringify(rows)!==JSON.stringify(canonicalRows);
   if(changed){renderHistory(rows);updatePreview(rows);}if(changed||pollFailed)detailStatus('Historial autorizado actualizado.');
   if(changed||pollFailed){pollFailed=false;busy=true;controls();try{await composer?.recheck();}finally{if(matches(n,s)&&selected?.id===r.id){busy=false;controls();}}}
  }catch(e){if(current()){pollFailed=true;composer?.suspend('Bandeja sin verificar. Actualiza antes de enviar.');if(e?.code==='42501'){threads=[];labelRows.clear();labelsReady=false;resetDetail();renderList();status('El acceso a esta bandeja ya no está disponible.');}else {status('No se confirmó la actualización. Reintentaremos la consulta.');if(r)detailStatus('Historial sin verificar. Reintentaremos la consulta.');}}}
  finally{if(token===pollToken)polling=false;}
 }
 function atEnd(){return history.scrollHeight-history.scrollTop-history.clientHeight<40;}
 function renderHistory(rows){const pinned=atEnd(),top=history.scrollTop,old=new Map(Array.from(history.children).filter(n=>n.dataset.messageId).map(n=>[n.dataset.messageId,n]));canonicalRows=rows.slice();
  const nodes=rows.map(m=>{const li=old.get(m.id)||text('li','');li.dataset.messageId=m.id;li.className=m.direction==='incoming'?'messenger-in':m.direction==='outgoing'?'messenger-out':'messenger-system';li.replaceChildren(text('small',(m.direction==='incoming'?'Candidato':m.direction==='outgoing'?'Salida':'Registro')+' · '+date(m.created_at)),text('p',m.body||'Contenido no textual'));return li;});
  if(activeTicket?.node){if(activeTicket.state==='uncertain'&&rows.some(x=>!activeTicket.baseline.has(x.id)&&x.direction==='outgoing'&&x.body===activeTicket.body))activeTicket.node.replaceChildren(text('small','Resultado sin confirmar · no reenviar'));nodes.push(activeTicket.node);}if(!nodes.length)nodes.push(text('li','No hay mensajes visibles.'));
  history.replaceChildren(...nodes);history.scrollTop=pinned?history.scrollHeight:top;
 }
 function beginPending({s,r,body,requestId}){if(!context()||selected?.id!==r.id||context().workspace!==s.workspace||context().user!==s.user||!detailReady||activeTicket)return null;
  followup?.clear(r.id);const ticket={n:generation,s,r,body,requestId,baseline:new Set(canonicalRows.map(m=>m.id)),baselineTime:canonicalRows.reduce((time,m)=>Math.max(time,Date.parse(m.created_at)||0),0),node:text('li',''),state:'pending'};ticket.node.className='messenger-out messenger-local-pending';ticket.node.dataset.pendingRequest=requestId;ticket.node.setAttribute('aria-live','polite');ticket.node.append(text('small','Enviando · aún sin confirmar'),text('p',body));activeTicket=ticket;tickets.set(r.id,ticket);busy=true;controls();renderHistory(canonicalRows);return ticket;
 }
 const sameTicket=t=>!!t&&t===activeTicket&&matches(t.n,t.s)&&selected?.id===t.r.id;
 function finishOutcome(ticket,outcome){if(!sameTicket(ticket))return;busy=false;ticket.state='uncertain';
  if(outcome==='BLOCKED'||outcome==='NOT_DISPATCHED_RESERVED'){tickets.delete(ticket.r.id);activeTicket=null;renderHistory(canonicalRows);detailStatus('No se realizó un envío nuevo. Revisa la autorización antes de continuar.');}
  else {ticket.node.replaceChildren(text('small','Resultado sin confirmar · no reenviar'),text('p',ticket.body));detailStatus('La respuesta no está confirmada. No reintentes; consulta el historial.');}
  controls();
 }
 function updatePreview(rows){const last=rows[rows.length-1];if(!last||!selected)return;const current=threads.find(t=>t.id===selected.id);if(current){current.last_message_at=last.created_at;current.last_message_preview=(last.body||'Contenido no textual').slice(0,160);const listTop=list.scrollTop;renderList();list.scrollTop=listTop;}onUpdated();}
 async function readSelected(r,s,n){const response=await rpc('cl360_saas_messenger_my_inbox',{p_workspace:s.workspace,p_conversation:r.id});if(!matches(n,s)||selected?.id!==r.id)return null;
  if(response.error||!validHistory(response.data)){if(response.error?.code==='42501'){threads=threads.filter(x=>x.id!==r.id);tickets.delete(r.id);resetDetail();renderList();status('El acceso a esta conversación ya no está disponible.');}throw Error('history');}
  return response.data;
 }
 async function refreshAfterSend(r,ticket){if(!sameTicket(ticket))return;ticket.state='accepted';ticket.node.replaceChildren(text('small','Respuesta registrada · verificando historial'),text('p',ticket.body));const s=ticket.s,n=ticket.n;busy=true;controls();
  try{const rows=await readSelected(r,s,n);if(!rows||!sameTicket(ticket))return;const matchesNew=rows.filter(x=>!ticket.baseline.has(x.id)&&x.direction==='outgoing'&&x.body===ticket.body&&['sent','delivered','read'].includes(x.status)&&Number.isFinite(Date.parse(x.created_at))&&Date.parse(x.created_at)>=ticket.baselineTime);
   if(matchesNew.length!==1){ticket.node.replaceChildren(text('small','Respuesta registrada; falta identificarla en historial. No reenviar.'));renderHistory(rows);updatePreview(rows);detailStatus('El servidor registró la respuesta, pero no se identificó de forma inequívoca en el historial. No reenvíes; actualiza esta conversación.');busy=false;controls();return;}
   tickets.delete(ticket.r.id);activeTicket=null;renderHistory(rows);updatePreview(rows);busy=false;detailStatus('Respuesta registrada en historial.');controls();await composer?.confirmRecorded(ticket.requestId);void refreshThay();void followup?.refresh();
  }catch{if(sameTicket(ticket)){busy=false;controls();ticket.node.replaceChildren(text('small','Respuesta registrada; historial pendiente. No reenviar.'));detailStatus('No se pudo actualizar el historial. El servidor registró la respuesta. No reenvíes; actualiza esta conversación.');}}
 }
 async function command(action){
  const s=context(),r=selected,application=action==='unlink'?activeLink:choice.value;
  if(!s||!r||!detailReady||busy||labelBusy||!confirmBox.checked||!application||!applications().some(a=>a.id===application))return;
  if(action==='link'&&activeLink!==null||action==='unlink'&&activeLink!==application)return;
  const n=++generation;busy=true;controls();detailStatus('Registrando vínculo…');
  let ok=false;
  try{const {data,error}=await rpc('cl360_saas_messenger_application_link_command',{p_workspace:s.workspace,p_conversation:r.id,p_application:application,p_action:action,p_confirm:true});
   ok=!error&&typeof data?.changed==='boolean'&&data.application_id===(action==='link'?application:null);
  }catch{}
  if(!matches(n,s))return;
  busy=false;
  await open(r,ok?(action==='link'?'Vínculo confirmado.':'Vínculo retirado; el historial se conserva.'):'El cambio no se confirmó. Verifica el vínculo antes de reintentar.');
 }
 async function saveLabel(){
  const s=context(),r=selected,label=labelEditor.value||null;if(!s||!r||!labelsReady||!detailReady||busy||labelBusy||!validTag(label)||label===labelValue(r))return;
  const n=generation,expected=labelRows.get(r.id)?.version??0;labelBusy=true;controls();labelStatus.textContent='Guardando etiqueta…';
  try{const {data,error}=await rpc('cl360_saas_set_conversation_label',{p_workspace:s.workspace,p_conversation:r.id,p_expected_version:expected,p_label:label});if(!matches(n,s)||selected?.id!==r.id)return;
   if(error||!data||data.conversation_id!==r.id||data.label!==label||data.changed!==true||data.version!==expected+1)throw Error();
   labelRows.set(r.id,{conversation_id:r.id,label,version:data.version});labelBusy=false;labelStatus.textContent=label?'Etiqueta guardada.':'Etiqueta retirada.';renderList();
  }catch{if(matches(n,s)&&selected?.id===r.id){labelBusy=false;labelsReady=false;labelFilter.value='all';labelStatus.textContent='Cambio no confirmado. Actualiza la bandeja antes de reintentar.';renderList();}}
 }
 for(const b of document.querySelectorAll('[data-inbox-channel]'))b.addEventListener('click',()=>{if(busy||labelBusy)return;const next=b.dataset.inboxChannel;if(next===channel)return;const wasWhatsApp=channel==='whatsapp';if(next==='whatsapp'||wasWhatsApp||selected)generation++;channel=next;resetDetail();renderList();if(next==='whatsapp'){void loadWhatsApp();}else if(wasWhatsApp&&!inboxReady){loading=load();}});
 labelFilter.addEventListener('change',renderList);labelEditor.addEventListener('change',controls);labelSave.addEventListener('click',()=>void saveLabel());
 $('inbox-back').addEventListener('click',()=>{if(busy||labelBusy)return;const id=waSelected?.id||selected?.id;generation++;resetDetail();renderList();if(id){const button=Array.from(list.querySelectorAll('button')).find(b=>b.dataset.threadId===id);button?.focus();}});
 async function refreshSelection(){if(channel==='whatsapp'){await loadWhatsApp();return;}pollToken++;polling=false;const s=context(),r=selected,n=generation;if(!s||busy||labelBusy||composer?.isPending())return;if(!r){await load();return;}
  busy=true;controls();composer?.suspend('Verificando bandeja, historial y autorización…');status('Actualizando conversaciones autorizadas…');
  try{const result=await fetchSidebar(s,n);if(!result||!matches(n,s)||selected?.id!==r.id)return;applySidebar(result,s);
   if(activeTicket?.state==='accepted'){await refreshAfterSend(r,activeTicket);return;}
   const rows=await readSelected(r,s,n);if(!rows||!matches(n,s)||selected?.id!==r.id)return;renderHistory(rows);updatePreview(rows);detailStatus(activeTicket?.state==='uncertain'?'Historial actualizado; resultado anterior sin confirmar. No reenviar.':'Historial autorizado actualizado.');busy=false;controls();await composer?.recheck();}
  catch(e){if(matches(n,s)&&selected?.id===r.id){if(e?.code==='42501'){reset();status('El acceso a esta bandeja ya no está disponible.');return;}busy=false;controls();composer?.suspend('Historial no verificado. No se puede enviar.');status('No se confirmó la actualización completa de la bandeja.');detailStatus('No se pudo comprobar la actualización. Intenta actualizar antes de enviar.');}}
 }
 $('messenger-refresh').addEventListener('click',()=>void refreshSelection());
 for(const id of ['inbox-refresh-mobile','inbox-refresh-chat'])$(id)?.addEventListener('click',()=>{if(listOptions)listOptions.open=false;if(chatOptions&&mobile.matches)chatOptions.open=false;void refreshSelection();});$('messenger-search').addEventListener('input',renderList);
 choice.addEventListener('change',()=>{confirmBox.checked=false;controls();});confirmBox.addEventListener('change',controls);
 $('messenger-link').addEventListener('click',()=>void command('link'));$('messenger-unlink').addEventListener('click',()=>void command('unlink'));
 $('messenger-open-candidate').addEventListener('click',()=>{const a=applications().find(x=>x.id===activeLink);if(context()&&detailReady&&!busy&&a)openCandidate(a);});
 async function openById(id){const s=context();if(!s||typeof id!=='string')return false;enter();const expected=s.user+'|'+s.workspace;await loading;const now=context();if(!now||now.user!==s.user||now.workspace!==s.workspace||key!==expected||busy||labelBusy)return false;const r=threads.find(t=>t.id===id);if(!r)return false;if(channel==='whatsapp'){channel='messenger';resetDetail();renderList();}await open(r);return context()?.workspace===s.workspace&&context()?.user===s.user&&selected?.id===id&&detailReady;}
 return {enter,reset,openById,selectedReference:()=>{const s=context();return s?.active&&detailReady&&selected?.id&&key===s.user+'|'+s.workspace?{id:selected.id,workspace:s.workspace}:null;},canSwitch:()=>!busy&&!labelBusy&&!composer?.isPending()};
}
window.cl360SaasMessenger={mount};
})();




