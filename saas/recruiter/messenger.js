(()=>{'use strict';
function mount(scope,rpc,applications,openCandidate,sendTransport=null,onUpdated=()=>{}){
 const $=id=>document.getElementById(id);
 let generation=0,key=null,threads=[],selected=null,activeLink=null,busy=false,detailReady=false,channel='all',labelsReady=false,labelBusy=false,labelRows=new Map();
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
 const composer=window.cl360MessengerComposer?.mount({history,context,selected:()=>selected,transport:sendTransport,onRecorded:r=>void refreshAfterSend(r)});
 function resetDetail(){composer?.reset();labelBusy=false;labelEditor.value='';labelStatus.textContent='';linkPanel.open=false;layout.dataset.hasThread='false';$('inbox-empty').hidden=false;$('inbox-avatar').textContent='';selected=null;activeLink=null;busy=false;detailReady=false;detail.hidden=true;history.replaceChildren();choice.replaceChildren();confirmBox.checked=false;$('messenger-contact').textContent='';$('messenger-link-state').textContent='';detailStatus('');controls();}
 function reset(){generation++;key=null;threads=[];channel='all';labelRows.clear();labelsReady=false;labelFilter.value='all';list.replaceChildren();$('messenger-search').value='';resetDetail();status('');renderChannel();}
 const labelValue=r=>labelRows.get(r?.id)?.label??null;
 const validTag=v=>v===null||typeof v==='string'&&Object.hasOwn(tags,v);
 const canon=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es-MX').trim();
 const initial=name=>Array.from(String(name||'Contacto').trim()).slice(0,1).join('').toLocaleUpperCase('es-MX')||'?';
 function renderChannel(){const available=channel==='all'||channel==='messenger';for(const b of document.querySelectorAll('[data-inbox-channel]')){b.setAttribute('aria-pressed',String(b.dataset.inboxChannel===channel));if(b.dataset.inboxChannel==='messenger')b.textContent='Messenger · '+threads.length;}
  $('inbox-channel-state').textContent=available?'Messenger: conversaciones asignadas y autorizadas.':channel==='whatsapp'?'WhatsApp todavía no está habilitado en esta bandeja.':'Las conversaciones web no están habilitadas en esta bandeja; las postulaciones web se consultan en Candidatos.';
  labelFilter.disabled=!labelsReady||!available;
 }
 function controls(){
  $('inbox-back').disabled=busy||labelBusy;
  labelEditor.disabled=!labelsReady||!detailReady||busy||labelBusy;
  labelSave.disabled=labelEditor.disabled||!selected||(labelEditor.value||null)===labelValue(selected);
  $('messenger-refresh').disabled=busy||labelBusy||!context();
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
  renderChannel();list.replaceChildren();const q=canon($('messenger-search').value),tag=labelFilter.value,available=channel==='all'||channel==='messenger';
  const visible=available?threads.filter(r=>(!q||canon(r.display_name).includes(q))&&(!labelsReady||tag==='all'||(tag==='none'?labelValue(r)===null:labelValue(r)===tag))):[];
  for(const r of visible){
   const b=text('button',''),row=text('span','');b.type='button';b.className='messenger-thread';b.setAttribute('aria-pressed',String(r.id===selected?.id));b.dataset.channel='messenger';b.dataset.threadId=r.id;row.className='inbox-thread-row';
   const avatar=text('span',initial(r.display_name));avatar.className='inbox-avatar';avatar.setAttribute('aria-hidden','true');const body=text('span','');body.className='inbox-thread-content';
   const title=text('span','');title.className='inbox-thread-title';const timestamp=text('small',compactDate(r.last_message_at));timestamp.title=date(r.last_message_at);title.append(text('strong',r.display_name),timestamp);const preview=text('span',r.last_message_preview||'Sin vista previa');preview.className='inbox-preview';
   const badges=text('span','');badges.className='inbox-thread-badges';const badge=text('small','Messenger');badge.className='inbox-channel-badge';badges.append(badge);
   if(labelsReady&&labelValue(r)){const t=text('small',tags[labelValue(r)]);t.className='inbox-tag';t.dataset.tag=labelValue(r);badges.append(t);}
   body.append(title,preview,badges);row.append(avatar,body);b.append(row);b.addEventListener('click',()=>{if(!busy&&!labelBusy&&context())void open(r);});const item=text('div','');item.setAttribute('role','listitem');item.append(b);list.append(item);
  }
  if(!list.children.length)list.append(text('p',!available?'Canal no habilitado.':q||tag!=='all'?'Sin coincidencias.':'Sin conversaciones habilitadas.'));
  controls();
 }
 function validList(data){return Array.isArray(data)&&data.length<=300&&data.every(r=>r&&typeof r.id==='string'&&typeof r.display_name==='string'&&(r.last_message_preview==null||typeof r.last_message_preview==='string'))&&new Set(data.map(r=>r.id)).size===data.length;}
 function validHistory(data){return Array.isArray(data)&&data.length<=150&&data.every(r=>r&&typeof r.id==='string'&&(r.body==null||typeof r.body==='string')&&typeof r.direction==='string');}
 async function load(){
  const s=context();if(!s||busy)return;const n=++generation;threads=[];labelRows.clear();labelsReady=false;list.replaceChildren();resetDetail();status('Consultando conversaciones autorizadas…');
  try{const [{data,error},labels]=await Promise.all([rpc('cl360_saas_messenger_my_inbox',{p_workspace:s.workspace,p_conversation:null}),Promise.resolve().then(()=>rpc('cl360_saas_my_conversation_labels',{p_workspace:s.workspace})).catch(()=>({error:true}))]);if(!matches(n,s))return;if(error||!validList(data))throw Error();
   threads=data;const l=labels?.data;if(!labels?.error&&l?.workspace_id===s.workspace&&l.recruiter_id===s.user&&l.channel==='messenger'&&Array.isArray(l.labels)&&l.labels.length<=300&&l.labels.every(r=>r&&typeof r.conversation_id==='string'&&validTag(r.label)&&Number.isInteger(r.version)&&r.version>0)&&new Set(l.labels.map(r=>r.conversation_id)).size===l.labels.length){labelsReady=true;for(const row of l.labels)if(threads.some(t=>t.id===row.conversation_id))labelRows.set(row.conversation_id,row);}
   if(!labelsReady)labelFilter.value='all';renderList();status(data.length?data.length+' conversaciones visibles.'+(!labelsReady?' Etiquetas aún sin verificar.':''):'No hay conversaciones habilitadas en este espacio.');onUpdated();
  }catch{if(matches(n,s)){threads=[];list.replaceChildren();resetDetail();status('No se pudo verificar la bandeja. No se muestran datos anteriores.');}}
 }
 function enter(){const s=context();if(!s){reset();status('Disponible únicamente para reclutadores autorizados.');return;}const k=s.user+'|'+s.workspace;if(key===k)return;reset();key=k;void load();}
 async function open(r,after=''){
  const s=context();if(!s||!threads.some(x=>x.id===r.id))return;const preserveLink=selected?.id===r.id&&linkPanel.open;const n=++generation;resetDetail();selected=r;detail.hidden=false;$('inbox-empty').hidden=true;layout.dataset.hasThread='true';$('inbox-avatar').textContent=initial(r.display_name);$('messenger-contact').textContent=r.display_name;linkPanel.open=preserveLink;labelEditor.value=labelValue(r)||'';labelStatus.textContent=labelsReady?'No modifica la etapa ATS.':'Etiquetas no verificadas.';detailStatus('Consultando historial y expediente…');renderList();if(window.matchMedia('(max-width:660px)').matches)detail.scrollIntoView({block:'start'});
  try{
   const args={p_workspace:s.workspace,p_conversation:r.id};
   const [messages,link]=await Promise.all([rpc('cl360_saas_messenger_my_inbox',args),rpc('cl360_saas_messenger_application_link',args)]);
   if(!matches(n,s))return;
   if(messages.error||link.error||!validHistory(messages.data)||!link.data||!Object.hasOwn(link.data,'application_id')||(link.data.application_id!==null&&typeof link.data.application_id!=='string'))throw Error();
   activeLink=link.data.application_id;
   for(const m of messages.data){const li=text('li','');li.className=m.direction==='incoming'?'messenger-in':m.direction==='outgoing'?'messenger-out':'messenger-system';li.append(text('small',(m.direction==='incoming'?'Candidato':m.direction==='outgoing'?'Salida':'Registro')+' · '+date(m.created_at)),text('p',m.body||'Contenido no textual'));history.append(li);}
   if(!messages.data.length)history.append(text('li','No hay mensajes visibles.'));
   choice.append(new Option('Seleccionar expediente existente',''));
   for(const a of applications())if(typeof a.id==='string'&&typeof a.full_name==='string'&&typeof a.vacancy_label==='string')choice.append(new Option(a.full_name+' · '+a.vacancy_label,a.id));
   const found=applications().find(a=>a.id===activeLink);
   $('messenger-link-state').textContent=activeLink===null?'Sin vínculo visible.':found?'Expediente vinculado: '+found.full_name+' · '+found.vacancy_label:'Expediente vinculado fuera de la lista cargada. Solicita revisión.';
   detailReady=true;detailStatus(after||'Historial autorizado actualizado.');controls();history.scrollTop=history.scrollHeight;void composer?.open(s,r);
  }catch{if(matches(n,s)){resetDetail();renderList();status('No se pudo verificar el historial o expediente. Actualiza la bandeja.');}}
 }
 async function refreshAfterSend(r){const s=context(),n=generation;if(!s||selected?.id!==r.id)return;await load();if(!matches(n+1,s))return;const updated=threads.find(t=>t.id===r.id);if(updated)await open(updated,'Respuesta registrada en historial.');}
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
 for(const b of document.querySelectorAll('[data-inbox-channel]'))b.addEventListener('click',()=>{if(busy||labelBusy)return;channel=b.dataset.inboxChannel;if(selected)generation++;resetDetail();renderList();});
 labelFilter.addEventListener('change',renderList);labelEditor.addEventListener('change',controls);labelSave.addEventListener('click',()=>void saveLabel());
 $('inbox-back').addEventListener('click',()=>{if(busy||labelBusy)return;const id=selected?.id;generation++;resetDetail();renderList();if(id){const button=Array.from(list.querySelectorAll('button')).find(b=>b.dataset.threadId===id);button?.focus();}});
 async function refreshSelection(){const s=context(),r=selected,n=generation;if(!s||busy||labelBusy)return;await load();if(r&&matches(n+1,s)){const current=threads.find(x=>x.id===r.id);if(current)void open(current);}}
 $('messenger-refresh').addEventListener('click',()=>void refreshSelection());$('messenger-search').addEventListener('input',renderList);
 choice.addEventListener('change',()=>{confirmBox.checked=false;controls();});confirmBox.addEventListener('change',controls);
 $('messenger-link').addEventListener('click',()=>void command('link'));$('messenger-unlink').addEventListener('click',()=>void command('unlink'));
 $('messenger-open-candidate').addEventListener('click',()=>{const a=applications().find(x=>x.id===activeLink);if(context()&&detailReady&&!busy&&a)openCandidate(a);});
 return {enter,reset};
}
window.cl360SaasMessenger={mount};
})();
