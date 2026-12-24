(()=>{'use strict';
function mount({history,context,selected,transport,onRecorded,onPending=null,onOutcome=()=>{},windowBadge=null}){
 if(typeof transport!=='function')return null;
 const panel=document.createElement('section');panel.className='messenger-link-panel messenger-composer';panel.hidden=true;
 const title=document.createElement('h3');title.textContent='Responder por Messenger';
 const notice=document.createElement('p');notice.setAttribute('role','status');notice.setAttribute('aria-live','polite');
 const timer=document.createElement('p');timer.className='hint';
 const form=document.createElement('form'),label=document.createElement('label'),box=document.createElement('textarea'),btn=document.createElement('button');
 label.textContent='Mensaje';label.htmlFor='cl360-compose-body';box.id='cl360-compose-body';box.rows=3;box.maxLength=2000;box.placeholder='Escribe una respuesta…';btn.type='submit';btn.className='primary';btn.setAttribute('aria-label','Enviar respuesta');if(typeof document.createElementNS==='function'){const sendLabel=document.createElement('span');sendLabel.className='inbox-send-label';sendLabel.textContent='Enviar respuesta';const sendIcon=document.createElementNS('http://www.w3.org/2000/svg','svg');sendIcon.setAttribute('viewBox','0 0 24 24');sendIcon.setAttribute('aria-hidden','true');sendIcon.setAttribute('class','inbox-send-icon');const iconPath=document.createElementNS('http://www.w3.org/2000/svg','path');iconPath.setAttribute('d','M3 4l18 8-18 8 4-8-4-8zm4 8h14');iconPath.setAttribute('fill','none');iconPath.setAttribute('stroke','currentColor');iconPath.setAttribute('stroke-width','1.9');iconPath.setAttribute('stroke-linejoin','round');iconPath.setAttribute('stroke-linecap','round');sendIcon.append(iconPath);btn.append(sendLabel,sendIcon);}else btn.textContent='Enviar respuesta';btn.disabled=true;
 form.append(label,box,btn);panel.append(title,notice,timer,form);history.after(panel);
 let generation=0,current=null,tickId=null,pending=false;const attempted=new Set(),acceptedWaiting=new Map(),drafts=new Map();
 const key=(s,r)=>s.user+'|'+s.workspace+'|'+r.id;
 const same=n=>current&&generation===n&&context()?.user===current.s.user&&context()?.workspace===current.s.workspace&&selected()?.id===current.r.id;
 function controls(){const allowed=!!current?.canSend&&!pending&&Date.now()<current.window&&Date.now()<current.scope;btn.disabled=!allowed||!box.value.trim();box.disabled=!allowed;}
 function badge(state,label,description=label){
  if(!windowBadge)return;
  windowBadge.hidden=!state;windowBadge.dataset.windowState=state||'';windowBadge.textContent=label||'';windowBadge.title=description||'';windowBadge.setAttribute('aria-label',description||'');
 }
 const timeLeft=ms=>[Math.floor(ms/3600000),Math.floor(ms/60000)%60,Math.floor(ms/1000)%60].map(v=>String(v).padStart(2,'0')).join(':');
 function clock(){if(!current?.canSend)return;const now=Date.now(),ms=Math.max(0,current.window-now),q=Math.max(0,current.scope-now);
  timer.textContent='Ventana de respuesta de Messenger: '+timeLeft(ms)+(current.window===current.scope?'':' · autorización restante: '+timeLeft(q));
  timer.hidden=!!windowBadge&&current.window===current.scope;
  if(!ms||!q){current.canSend=false;clearInterval(tickId);notice.textContent='La autorización ha terminado. No se puede enviar.';badge('closed',!ms?'Ventana cerrada':'Permiso vencido',!ms?'La ventana de 24 horas de Messenger terminó.':'La autorización de envío terminó.');}
  else if(!pending){badge(Math.min(ms,q)<=3600000?'warning':'active','⏱ '+timeLeft(ms),'Ventana de Messenger: '+timeLeft(ms)+' restantes. '+(current.window===current.scope?'Envío autorizado.':'Permiso restante: '+timeLeft(q)+'.'));}
  controls();}
 function reset(clearDrafts=false){generation++;current=null;pending=false;if(clearDrafts){drafts.clear();for(const k of acceptedWaiting.keys())attempted.delete(k);acceptedWaiting.clear();}clearInterval(tickId);panel.hidden=true;notice.textContent='';timer.textContent='';badge('','','');box.value='';form.hidden=true;controls();}
 async function check(n,s,r,keepVisible=false){badge('checking','Verificando…','Comprobando ventana y permiso de Messenger.');notice.textContent=keepVisible?'Comprobando autorización de la siguiente respuesta…':'Verificando autorización de respuesta…';try{
  const v=await transport('availability',{workspaceId:s.workspace,conversationId:r.id});if(!same(n))return;
  if(attempted.has(key(s,r))||v?.canSend!==true){panel.hidden=!(keepVisible||attempted.has(key(s,r))||v?.reason==='ALREADY_RESERVED');current.canSend=false;clearInterval(tickId);controls();badge('blocked',attempted.has(key(s,r))||v?.reason==='ALREADY_RESERVED'?'Envío bloqueado · reserva':'Sin permiso de envío','No hay autorización de envío verificada; no se puede responder.');notice.textContent=acceptedWaiting.has(key(s,r))?'Respuesta aceptada; falta verificar el historial. No reenviar.':attempted.has(key(s,r))||v?.reason==='ALREADY_RESERVED'?'La respuesta ya tiene una reserva registrada. No reenviar.':'Envío no habilitado para esta conversación.';return}
  const windowMs=Date.parse(v.windowClosesAt),scopeMs=Date.parse(v.scopeClosesAt);if(!Number.isFinite(windowMs)||!Number.isFinite(scopeMs))throw Error();
  if(Math.min(windowMs,scopeMs)<=Date.now()){current.canSend=false;clearInterval(tickId);controls();badge('closed',windowMs<=Date.now()?'Ventana cerrada':'Permiso vencido');notice.textContent='La autorización ha terminado. No se puede enviar.';return;}
  Object.assign(current,{canSend:true,window:windowMs,scope:scopeMs});panel.hidden=false;notice.textContent=['GC_STAFF','OFFICIAL_STAFF'].includes(v.operatorMode)?'Autorización verificada. Al enviar, tú tomas el control de la conversación.':'Autorización verificada. Respuesta manual de prueba.';form.hidden=false;clearInterval(tickId);clock();tickId=setInterval(clock,1000);
 }catch{if(same(n)){current.canSend=false;clearInterval(tickId);controls();badge('blocked','Permiso no verificado');notice.textContent='No se pudo comprobar el permiso. No se enviará nada.';}}}
 async function open(s,r){reset();const n=generation;current={s,r,canSend:false};box.value=drafts.get(key(s,r))||'';await check(n,s,r);}
 function suspend(message){if(!current)return;current.canSend=false;clearInterval(tickId);controls();badge('checking','Verificando…',message);notice.textContent=message;}
 async function recheck(){if(!current||pending)return;current.canSend=false;controls();await check(generation,current.s,current.r,true);}
 async function confirmRecorded(requestId){if(!current)return false;const k=key(current.s,current.r);if(acceptedWaiting.get(k)!==requestId)return false;acceptedWaiting.delete(k);attempted.delete(k);drafts.delete(k);box.value='';pending=false;notice.textContent='Respuesta registrada en historial.';await recheck();return true;}
 box.addEventListener('input',()=>{if(current)drafts.set(key(current.s,current.r),box.value);controls();});
 form.addEventListener('submit',async e=>{e.preventDefault();controls();if(btn.disabled||!current)return;const n=generation,{s,r}=current,k=key(s,r),body=box.value.trim();if(attempted.has(k))return;
 const requestId=crypto.randomUUID();attempted.add(k);pending=true;controls();badge('checking','Enviando…','Envío en curso, no duplicar.');notice.textContent='Enviando una sola respuesta…';
 let ticket=null;if(onPending){try{ticket=onPending({s,r,body,requestId});}catch{}if(!ticket){attempted.delete(k);pending=false;current.canSend=false;controls();badge('blocked','Envío bloqueado');notice.textContent='No se pudo preparar la respuesta. No se envió nada.';return;}}
 try{const v=await transport('send',{workspaceId:s.workspace,conversationId:r.id,requestId,body});
  if(v?.outcome==='ACCEPTED_RECORDED'){
   if(!same(n)){attempted.delete(k);drafts.delete(k);return;}
   current.canSend=false;pending=false;clearInterval(tickId);controls();acceptedWaiting.set(k,requestId);drafts.delete(k);box.value='';badge('checking','Verificando historial…');notice.textContent='Respuesta registrada; verificando historial…';
   await onRecorded(r,ticket);return;
  }
  if(!same(n))return;current.canSend=false;pending=false;clearInterval(tickId);controls();
  const outcome=v?.outcome||'UNKNOWN';badge('blocked','Revisar envío','Envío no confirmado o bloqueado; no reintentar.');notice.textContent=({BLOCKED:'Envío bloqueado. No se realizó otro intento.',ACCEPTED_HISTORY_PENDING:'El proveedor aceptó la respuesta, pero falta confirmar el historial. No reenviar.',NOT_DISPATCHED_RESERVED:'La autorización cambió; no se despachó. Requiere revisión.',DELIVERY_UNCONFIRMED:'No se pudo confirmar el envío. No reenviar.',RESERVATION_UNCERTAIN:'Reserva no confirmada. No reintentar.'})[outcome]||'Resultado pendiente de verificar. No reintentar.';
  onOutcome(ticket,outcome);
 }catch{if(same(n)){current.canSend=false;pending=false;controls();clearInterval(tickId);badge('blocked','Revisar envío','Envío no confirmado; no reintentar.');notice.textContent='Resultado no confirmado. Verifica el historial antes de continuar.';onOutcome(ticket,'DELIVERY_UNCONFIRMED');}}
 });
 return {open,reset,recheck,suspend,confirmRecorded,isPending:()=>pending};
}
window.cl360MessengerComposer={mount};
})();
