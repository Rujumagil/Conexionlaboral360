(()=>{'use strict';
const U=/^[0-9a-f-]{36}$/i, modes={in_person:'Presencial',phone:'Telefónica',video:'Videollamada'};
const states={offered:'Oferta preparada',accepted:'Aceptación registrada por reclutador',scheduled:'Programada',confirmed:'Confirmada',withdrawn:'Retirada'};
function parseLocal(v){
 if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(v))return null;
 const d=new Date(v),local=x=>new Date(x.getTime()-x.getTimezoneOffset()*60e3).toISOString().slice(0,16);
 if(!Number.isFinite(d.getTime())||local(d)!==v)return null;
 // Reject an ambiguous civil time instead of silently choosing one DST offset.
 for(let m=15;m<=180;m+=15)for(const sign of [-1,1])if(local(new Date(d.getTime()+sign*m*60e3))===v)return null;
 return d.toISOString();
}
function mount(context,rpc,onChanged){
 const el=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e;};
 const panel=el('section');panel.className='agenda-offer-panel';panel.hidden=true;
 const heading=el('h3','Propuestas de entrevista'),description=el('p','Declara horarios en los que puedes atender. Registra la aceptación del candidato y decide cuándo reservar. No se enviarán mensajes automáticamente.');
 const status=el('p');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const form=el('form'),list=el('div');let generation=0,app=null,busy=false,pending=null,target=null;
 const field=(label,type)=>{const l=el('label',label+' '),i=el('input');i.type=type;i.required=true;l.append(i);form.append(l);return i;};
 const start=field('Inicio','datetime-local'),end=field('Fin','datetime-local');
 const mode=el('select');for(const [value,label] of Object.entries(modes)){const option=el('option',label);option.value=value;mode.append(option);}const modeLabel=el('label','Modalidad ');modeLabel.append(mode);form.append(modeLabel);
 const location=field('Lugar o indicación (opcional)','text');location.required=false;location.maxLength=180;
 const zone=el('p'),declare=field('Confirmo que este horario está disponible para atender','checkbox');declare.required=true;
 const make=el('button','Preparar oferta');make.type='submit';form.append(zone,make);
 const resetTarget=el('button','Cancelar selección de reprogramación');resetTarget.type='button';resetTarget.hidden=true;resetTarget.onclick=()=>{target=null;resetTarget.hidden=true;make.textContent='Preparar oferta';};form.append(resetTarget);
 panel.append(heading,description,status,form,list);
 const same=(n,c)=>n===generation&&app?.id===c.app&&context()?.workspace===c.ws&&context()?.user===c.uid;
 function lock(){for(const input of panel.querySelectorAll('input,select,button'))input.disabled=busy;}
 function reset(){generation++;app=null;busy=false;pending=null;target=null;form.reset();list.replaceChildren();panel.hidden=true;resetTarget.hidden=true;make.textContent='Preparar oferta';}
 function setTarget(r){if(!app||busy||!r||!['scheduled','confirmed'].includes(r.status))return;target={id:r.id,version:r.version};resetTarget.hidden=false;make.textContent='Preparar nueva propuesta';form.scrollIntoView({block:'nearest'});}
 const click=(parent,label,fn)=>{const b=el('button',label);b.type='button';b.onclick=fn;parent.append(b);};
 function time(v,z){try{return new Date(v).toLocaleString('es-MX',{timeZone:z,dateStyle:'medium',timeStyle:'short'});}catch{return 'Fecha no verificada';}}
 function render(data){
  list.replaceChildren(); if(!data.offers.length)list.append(el('p','Aún no hay propuestas registradas.'));
  for(const r of data.offers){const row=el('article');row.className='agenda-offer-item';
   const canonicalChanged=r.interview_id&&(r.interview_version!==r.canonical_version||r.status!==r.canonical_status);
   const expired=['offered','accepted'].includes(r.status)&&Date.parse(r.expires_at)<=Date.now();
   row.append(el('strong',(states[r.status]||'No verificada')+(expired?' · Expirada':'')),el('p',time(r.starts_at,r.timezone)+' — '+time(r.ends_at,r.timezone)+' · '+r.timezone+' · '+(modes[r.mode]||'Modalidad no verificada')));
   if(canonicalChanged)row.append(el('p','La cita cambió fuera de esta propuesta. Consulta el historial canónico; no se mantiene activo su recordatorio.'));
   else if(!expired){
    const actions=el('div');actions.className='interview-actions';
    if(r.status==='offered')click(actions,'Registrar aceptación del candidato',()=>{if(confirm('¿El candidato aceptó expresamente esta fecha y horario? Solo registra su respuesta si ya ocurrió.'))void command(r,'accept_manual');});
    if(r.status==='accepted')click(actions,'Reservar cita',()=>{if(confirm('¿Reservar este horario? Se verificará nuevamente que esté libre.'))void command(r,'book');});
    if(['offered','accepted'].includes(r.status))click(actions,'Retirar propuesta',()=>{if(confirm('¿Retirar esta propuesta?'))void command(r,'withdraw');});
    if(r.status==='scheduled'&&Date.parse(r.starts_at)>Date.now())click(actions,'Confirmar entrevista',()=>{if(confirm('¿Confirmar esta entrevista programada?'))void command(r,'confirm');});
    if(r.status==='confirmed'){
     if(r.reminder_due_at){row.append(el('p','Recordatorio interno: '+time(r.reminder_due_at,r.timezone)+(r.reminder_completed_at?' · completado':' · pendiente')));if(!r.reminder_completed_at)click(actions,'Marcar recordatorio completado',()=>void command(r,'reminder_complete'));}
     else if(Date.parse(r.starts_at)>Date.now()+120000){click(actions,'Crear recordatorio interno',()=>{const due=new Date(Math.max(Date.now()+60000,Date.parse(r.starts_at)-3600000)).toISOString();if(confirm('¿Crear una tarea interna para '+time(due,r.timezone)+'? No se enviará ningún mensaje.'))void command(r,'reminder_create',{p_due_at:due});});}
    }
    row.append(actions);
   }
   list.append(row);
  }
  form.hidden=['hired','closed'].includes(app.stage);
  if(data.total>data.offers.length)list.append(el('p','Mostrando '+data.offers.length+' de '+data.total+' propuestas.'));
 }
 async function refresh(){
  if(!app)return false;const c={ws:context()?.workspace,uid:context()?.user,app:app.id},n=generation;
  try{const {data,error}=await rpc('cl360_saas_agenda_offer_snapshot',{p_workspace:c.ws,p_application:c.app});
   if(!same(n,c))return false;if(error||data?.workspace_id!==c.ws||data?.application_id!==c.app||!Array.isArray(data.offers)||!data.offers.every(r=>typeof r.id==='string'&&U.test(r.id)&&Number.isInteger(r.version)))throw Error();
   render(data);return true;
  }catch{if(same(n,c)){list.replaceChildren();form.hidden=true;status.textContent='Propuestas no disponibles. La agenda habitual sigue funcionando.';}return false;}
 }
 async function command(row,action,args={}){
  if(busy||!app)return;const n=generation,c={ws:context()?.workspace,uid:context()?.user,app:app.id};
  if(!c.ws||!c.uid)return;
  const offerId=row?.id??pending?.offerId??crypto.randomUUID(),payload={p_workspace:c.ws,p_application:c.app,p_offer:offerId,p_action:action,p_version:row?.version??null,...args};
  const key=JSON.stringify(payload);
  if(pending&&pending.key!==key){status.textContent='Existe una acción sin confirmar. Actualiza y revisa las propuestas antes de una nueva acción.';return;}
  if(!pending)pending={key,offerId,request:crypto.randomUUID()};
  busy=true;lock();status.textContent='Registrando…';let ok=false;
  try{const {data,error}=await rpc('cl360_saas_agenda_offer_command',{...payload,p_request:pending.request});ok=!error&&data?.id===offerId;}catch{}
  if(!same(n,c))return;
  busy=false;if(ok){pending=null;if(action==='offer'){form.reset();target=null;resetTarget.hidden=true;make.textContent='Preparar oferta';}}
  const refreshed=await refresh();if(!same(n,c))return;lock();
  if(refreshed){status.textContent=ok?'Cambio registrado.':'No se confirmó el cambio. Revisa las propuestas; si reintentas se conserva la solicitud.';if(ok)onChanged?.();}
 }
 form.addEventListener('submit',e=>{e.preventDefault();if(!declare.checked)return;const s=parseLocal(start.value),f=parseLocal(end.value);
  if(!s||!f||Date.parse(f)<=Date.parse(s)||Date.parse(s)<Date.now()+120000){status.textContent='Revisa una fecha futura y un intervalo inequívoco.';return;}
  const tz=Intl.DateTimeFormat().resolvedOptions().timeZone,expires=new Date(Math.min(Date.now()+3600000,Date.parse(s)-60000)).toISOString();
  // For a retry reuse the original expiry; never mutate an already submitted request.
  const old=pending?JSON.parse(pending.key):null;
  void command(null,'offer',{p_starts_at:s,p_ends_at:f,p_mode:mode.value,p_location:location.value.trim()||null,p_timezone:tz,p_expires_at:old?.p_expires_at??expires,p_target:target?.id??null,p_target_version:target?.version??null});
 });
 return {reset,setTarget,refresh,open(a,anchor){reset();app=a;anchor.after(panel);panel.hidden=false;zone.textContent='Zona horaria del dispositivo: '+Intl.DateTimeFormat().resolvedOptions().timeZone;status.textContent='Consultando propuestas…';const n=generation;void refresh().then(ok=>{if(ok&&n===generation&&app?.id===a.id)status.textContent='Propuestas autorizadas actualizadas.';});}};
}
function mountReminders(anchor,context,rpc,openApplication){
 const panel=document.createElement('section');panel.className='agenda-offer-panel';panel.hidden=true;anchor.after(panel);let gen=0;
 function reset(){gen++;panel.hidden=true;panel.replaceChildren();}
 async function refresh(){
  const c=context(),n=++gen;panel.replaceChildren();if(!c?.active||!c.workspace||!c.user){panel.hidden=true;return;}
  const heading=document.createElement('h3');heading.textContent='Recordatorios internos de entrevistas';panel.append(heading);panel.hidden=false;
  const info=document.createElement('p');info.textContent='Consultando recordatorios…';info.setAttribute('role','status');panel.append(info);
  try{
   const {data,error}=await rpc('cl360_saas_agenda_reminder_snapshot',{p_workspace:c.workspace});
   const current=context();if(n!==gen||!current?.active||current.workspace!==c.workspace||current.user!==c.user)return;
   const validReminder=r=>r&&U.test(r.interview_id)&&U.test(r.application_id)&&Number.isFinite(Date.parse(r.due_at))&&Number.isFinite(Date.parse(r.starts_at))&&Date.parse(r.due_at)<Date.parse(r.starts_at)&&typeof r.full_name==='string'&&['new','contacted','interview','evaluation'].includes(r.stage);
   if(error||data?.workspace_id!==c.workspace||!Array.isArray(data.reminders)||!Number.isSafeInteger(data.total)||data.total<0||data.reminders.length>100||data.reminders.length>data.total||!data.reminders.every(validReminder)||new Set(data.reminders.map(r=>r.interview_id)).size!==data.reminders.length)throw Error();
   info.textContent=data.total+' tareas internas pendientes; no se envían avisos automáticamente.';
   for(const r of data.reminders){
    const b=document.createElement('button');b.type='button';b.textContent=(Date.parse(r.due_at)<=Date.now()?'Vencido · ':'')+r.full_name+' · '+new Date(r.due_at).toLocaleString('es-MX',{dateStyle:'medium',timeStyle:'short'});
    b.addEventListener('click',()=>{const next=context();if(n!==gen||!next?.active||next.workspace!==c.workspace||next.user!==c.user)return;openApplication(r);});panel.append(b);
   }
  }catch{if(n===gen)info.textContent='No se pudieron consultar recordatorios. La agenda habitual sigue disponible.';}
 }
 return {reset,refresh};
}
window.cl360AgendaOffers={mount,mountReminders,parseLocal};
})();
