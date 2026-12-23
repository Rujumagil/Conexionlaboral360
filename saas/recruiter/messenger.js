(()=>{'use strict';
function mount(scope,rpc,applications,openCandidate,sendTransport=null){
 const $=id=>document.getElementById(id);
 let generation=0,key=null,threads=[],selected=null,activeLink=null,busy=false,detailReady=false;
 const list=$('messenger-threads'),history=$('messenger-history'),detail=$('messenger-detail'),choice=$('messenger-application'),confirmBox=$('messenger-confirm');
 const status=t=>{$('messenger-status').textContent=t;};
 const detailStatus=t=>{$('messenger-detail-status').textContent=t;};
 const date=value=>{const d=new Date(value);return value&&Number.isFinite(d.getTime())?d.toLocaleString('es-MX',{dateStyle:'medium',timeStyle:'short'}):'Fecha no disponible';};
 const text=(tag,value)=>{const el=document.createElement(tag);el.textContent=value;return el;};
 function context(){const s=scope();return s.user&&s.workspace&&s.role==='recruiter'&&s.active?s:null;}
 function matches(n,s){const now=context();return n===generation&&now?.user===s.user&&now?.workspace===s.workspace;}
 const composer=window.cl360MessengerComposer?.mount({history,context,selected:()=>selected,transport:sendTransport,onRecorded:r=>void refreshAfterSend(r)});
 function resetDetail(){composer?.reset();selected=null;activeLink=null;busy=false;detailReady=false;detail.hidden=true;history.replaceChildren();choice.replaceChildren();confirmBox.checked=false;$('messenger-contact').textContent='';$('messenger-link-state').textContent='';detailStatus('');controls();}
 function reset(){generation++;key=null;threads=[];list.replaceChildren();$('messenger-search').value='';resetDetail();status('');}
 function controls(){
  $('messenger-refresh').disabled=busy||!context();
  for(const el of list.querySelectorAll('button'))el.disabled=busy;
  choice.disabled=busy||!detailReady||activeLink!==null;
  confirmBox.disabled=busy||!detailReady;
  $('messenger-link').hidden=activeLink!==null;
  $('messenger-link').disabled=busy||!detailReady||!confirmBox.checked||!choice.value;
  $('messenger-unlink').hidden=activeLink===null;
  $('messenger-unlink').disabled=busy||!detailReady||!confirmBox.checked||!applications().some(a=>a.id===activeLink);
  $('messenger-open-candidate').hidden=activeLink===null||!applications().some(a=>a.id===activeLink);
  $('messenger-open-candidate').disabled=busy||!detailReady;
 }
 function renderList(){
  list.replaceChildren();const q=$('messenger-search').value.trim().toLocaleLowerCase('es-MX');
  for(const r of threads.filter(x=>!q||x.display_name.toLocaleLowerCase('es-MX').includes(q))){
   const b=text('button','');b.type='button';b.className='messenger-thread';b.setAttribute('aria-pressed',String(r.id===selected?.id));
   b.append(text('strong',r.display_name),text('span',r.last_message_preview||'Sin vista previa'),text('small',date(r.last_message_at)));
   b.addEventListener('click',()=>{if(!busy&&context())void open(r);});list.append(b);
  }
  if(!list.children.length)list.append(text('p',q?'Sin coincidencias.':'Sin conversaciones habilitadas.'));
  controls();
 }
 function validList(data){return Array.isArray(data)&&data.length<=300&&data.every(r=>r&&typeof r.id==='string'&&typeof r.display_name==='string'&&(r.last_message_preview==null||typeof r.last_message_preview==='string'))&&new Set(data.map(r=>r.id)).size===data.length;}
 function validHistory(data){return Array.isArray(data)&&data.length<=150&&data.every(r=>r&&typeof r.id==='string'&&(r.body==null||typeof r.body==='string')&&typeof r.direction==='string');}
 async function load(){
  const s=context();if(!s||busy)return;const n=++generation;threads=[];list.replaceChildren();resetDetail();status('Consultando conversaciones autorizadas…');
  try{const {data,error}=await rpc('cl360_saas_messenger_my_inbox',{p_workspace:s.workspace,p_conversation:null});if(!matches(n,s))return;if(error||!validList(data))throw Error();
   threads=data;renderList();status(data.length?data.length+' conversaciones visibles.':'No hay conversaciones habilitadas en este espacio.');
  }catch{if(matches(n,s)){threads=[];list.replaceChildren();resetDetail();status('No se pudo verificar la bandeja. No se muestran datos anteriores.');}}
 }
 function enter(){const s=context();if(!s){reset();status('Disponible únicamente para reclutadores autorizados.');return;}const k=s.user+'|'+s.workspace;if(key===k)return;reset();key=k;void load();}
 async function open(r,after=''){
  const s=context();if(!s||!threads.some(x=>x.id===r.id))return;const n=++generation;resetDetail();selected=r;detail.hidden=false;$('messenger-contact').textContent=r.display_name;detailStatus('Consultando historial y expediente…');renderList();
  try{
   const args={p_workspace:s.workspace,p_conversation:r.id};
   const [messages,link]=await Promise.all([rpc('cl360_saas_messenger_my_inbox',args),rpc('cl360_saas_messenger_application_link',args)]);
   if(!matches(n,s))return;
   if(messages.error||link.error||!validHistory(messages.data)||!link.data||!Object.hasOwn(link.data,'application_id')||(link.data.application_id!==null&&typeof link.data.application_id!=='string'))throw Error();
   activeLink=link.data.application_id;
   for(const m of messages.data){const li=text('li','');li.className=m.direction==='incoming'?'messenger-in':'messenger-out';li.append(text('small',(m.direction==='incoming'?'Candidato':m.direction==='outgoing'?'Salida':'Mensaje')+' · '+date(m.created_at)),text('p',m.body||'Contenido no textual'));history.append(li);}
   if(!messages.data.length)history.append(text('li','No hay mensajes visibles.'));
   choice.append(new Option('Seleccionar expediente existente',''));
   for(const a of applications())if(typeof a.id==='string'&&typeof a.full_name==='string'&&typeof a.vacancy_label==='string')choice.append(new Option(a.full_name+' · '+a.vacancy_label,a.id));
   const found=applications().find(a=>a.id===activeLink);
   $('messenger-link-state').textContent=activeLink===null?'Sin vínculo visible.':found?'Expediente vinculado: '+found.full_name+' · '+found.vacancy_label:'Expediente vinculado fuera de la lista cargada. Solicita revisión.';
   detailReady=true;detailStatus(after||'Historial autorizado actualizado.');controls();void composer?.open(s,r);
  }catch{if(matches(n,s)){resetDetail();renderList();status('No se pudo verificar el historial o expediente. Actualiza la bandeja.');}}
 }
 async function refreshAfterSend(r){const s=context(),n=generation;if(!s||selected?.id!==r.id)return;await load();if(!matches(n+1,s))return;const updated=threads.find(t=>t.id===r.id);if(updated)await open(updated,'Respuesta registrada en historial.');}
 async function command(action){
  const s=context(),r=selected,application=action==='unlink'?activeLink:choice.value;
  if(!s||!r||!detailReady||busy||!confirmBox.checked||!application||!applications().some(a=>a.id===application))return;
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
 $('messenger-refresh').addEventListener('click',()=>void load());$('messenger-search').addEventListener('input',renderList);
 choice.addEventListener('change',()=>{confirmBox.checked=false;controls();});confirmBox.addEventListener('change',controls);
 $('messenger-link').addEventListener('click',()=>void command('link'));$('messenger-unlink').addEventListener('click',()=>void command('unlink'));
 $('messenger-open-candidate').addEventListener('click',()=>{const a=applications().find(x=>x.id===activeLink);if(context()&&detailReady&&!busy&&a)openCandidate(a);});
 return {enter,reset};
}
window.cl360SaasMessenger={mount};
})();
