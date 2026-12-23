(()=>{'use strict';
function mount({history,context,selected,transport,onRecorded}){
 if(typeof transport!=='function')return null;
 const panel=document.createElement('section');panel.className='messenger-link-panel messenger-composer';panel.hidden=true;
 const title=document.createElement('h3');title.textContent='Responder por Messenger';
 const notice=document.createElement('p');notice.setAttribute('role','status');notice.setAttribute('aria-live','polite');
 const timer=document.createElement('p');timer.className='hint';
 const form=document.createElement('form'),label=document.createElement('label'),box=document.createElement('textarea'),btn=document.createElement('button');
 label.textContent='Mensaje';label.htmlFor='cl360-compose-body';box.id='cl360-compose-body';box.rows=3;box.maxLength=2000;box.placeholder='Escribe una respuesta…';btn.type='submit';btn.className='primary';btn.textContent='Enviar respuesta';btn.disabled=true;
 form.append(label,box,btn);panel.append(title,notice,timer,form);history.after(panel);
 let generation=0,current=null,tickId=null,pending=false;const attempted=new Set();
 const key=(s,r)=>s.user+'|'+s.workspace+'|'+r.id;
 const same=n=>current&&generation===n&&context()?.user===current.s.user&&context()?.workspace===current.s.workspace&&selected()?.id===current.r.id;
 function controls(){const allowed=!!current?.canSend&&!pending&&Date.now()<current.window&&Date.now()<current.scope;btn.disabled=!allowed||!box.value.trim();box.disabled=!allowed;}
 function clock(){if(!current?.canSend)return;const ms=Math.max(0,current.window-Date.now());const h=Math.floor(ms/3600000),m=Math.floor(ms/60000)%60,s=Math.floor(ms/1000)%60;const q=Math.max(0,current.scope-Date.now());timer.textContent='Ventana Messenger: '+[h,m,s].map(v=>String(v).padStart(2,'0')).join(':')+' · autorización restante: '+Math.floor(q/60000)+':'+String(Math.floor(q/1000)%60).padStart(2,'0');if(!ms||Date.now()>=current.scope){current.canSend=false;notice.textContent='La autorización ha terminado. No se puede enviar.'}controls();}
 function reset(){generation++;current=null;pending=false;clearInterval(tickId);panel.hidden=true;notice.textContent='';timer.textContent='';box.value='';form.hidden=true;controls();}
 async function open(s,r){reset();const n=generation;current={s,r,canSend:false};notice.textContent='Verificando autorización de respuesta…';try{
  const v=await transport('availability',{workspaceId:s.workspace,conversationId:r.id});if(!same(n))return;
  if(attempted.has(key(s,r))||v?.canSend!==true){panel.hidden=!(attempted.has(key(s,r))||v?.reason==='ALREADY_RESERVED');notice.textContent=v?.reason==='ALREADY_RESERVED'?'La respuesta ya tiene una reserva registrada. No reenviar.':'Envío no habilitado para esta conversación.';return}
  const windowMs=Date.parse(v.windowClosesAt),scopeMs=Date.parse(v.scopeClosesAt);if(!Number.isFinite(windowMs)||!Number.isFinite(scopeMs)||Math.min(windowMs,scopeMs)<=Date.now())throw Error();
  Object.assign(current,{canSend:true,window:windowMs,scope:scopeMs});panel.hidden=false;notice.textContent=v.operatorMode==='GC_STAFF'?'Autorización verificada. Al enviar, tú tomas el control de la conversación.':'Autorización verificada. Respuesta manual de prueba.';form.hidden=false;clock();tickId=setInterval(clock,1000);
 }catch{if(same(n))notice.textContent='No se pudo comprobar el permiso. No se enviará nada.';}}
 box.addEventListener('input',controls);
 form.addEventListener('submit',async e=>{e.preventDefault();controls();if(btn.disabled||!current)return;const n=generation,{s,r}=current,k=key(s,r),body=box.value.trim();if(attempted.has(k))return;attempted.add(k);pending=true;controls();notice.textContent='Enviando una sola respuesta…';
 try{const v=await transport('send',{workspaceId:s.workspace,conversationId:r.id,requestId:crypto.randomUUID(),body});if(!same(n))return;current.canSend=false;pending=false;clearInterval(tickId);controls();
  if(v?.outcome==='ACCEPTED_RECORDED'){attempted.delete(k);box.value='';notice.textContent='Respuesta registrada en historial.';onRecorded(r);return}
  notice.textContent=({BLOCKED:'Envío bloqueado. No se realizó otro intento.',ACCEPTED_HISTORY_PENDING:'El proveedor aceptó la respuesta, pero falta confirmar el historial. No reenviar.',NOT_DISPATCHED_RESERVED:'La autorización cambió; no se despachó. Requiere revisión.',DELIVERY_UNCONFIRMED:'No se pudo confirmar el envío. No reenviar.',RESERVATION_UNCERTAIN:'Reserva no confirmada. No reintentar.'})[v?.outcome]||'Resultado pendiente de verificar. No reintentar.';
 }catch{if(same(n)){current.canSend=false;pending=false;controls();notice.textContent='Resultado no confirmado. Verifica el historial antes de continuar.';}}
 });
 return {open,reset};
}
window.cl360MessengerComposer={mount};
})();
