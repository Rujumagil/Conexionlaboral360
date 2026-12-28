(()=>{'use strict';
const txt=(tag,t)=>{const e=document.createElement(tag);if(t!==undefined)e.textContent=t;return e};
const int=x=>Number.isSafeInteger(x)&&x>=0,date=x=>typeof x==='string'&&Number.isFinite(Date.parse(x));
const statuses={scheduled:'Programada',confirmed:'Confirmada (registro manual)',attended:'Asistió',no_show:'No asistió',cancelled:'Cancelada'},modes={in_person:'Presencial',phone:'Telefónica',video:'Videollamada'};
const civil=d=>new Date(d.getFullYear(),d.getMonth(),d.getDate()),plus=(d,n)=>new Date(d.getFullYear(),d.getMonth(),d.getDate()+n);
function valid(d,c,from,until){return d&&d.workspace_id===c.workspace&&Date.parse(d.from)===Date.parse(from)&&Date.parse(d.until)===Date.parse(until)&&d.page===1&&d.page_size===200&&int(d.total)&&Array.isArray(d.interviews)&&d.interviews.length<=200&&d.interviews.length<=d.total&&new Set(d.interviews.map(r=>r?.id)).size===d.interviews.length&&d.interviews.every(r=>r&&typeof r.id==='string'&&Object.hasOwn(statuses,r.status)&&date(r.starts_at)&&date(r.ends_at)&&Date.parse(r.ends_at)>Date.parse(r.starts_at)&&Date.parse(r.starts_at)<Date.parse(until)&&Date.parse(r.ends_at)>Date.parse(from));}
function count(d,predicate){if(!d)return null;return {value:d.interviews.filter(predicate).length,partial:d.total>d.interviews.length};}
function periodCounts(d){return {attended:count(d,r=>r.status==='attended'),noShow:count(d,r=>r.status==='no_show'),cancelled:count(d,r=>r.status==='cancelled')};}
// Local operational guidance, only for verified calendar rows. No writer or transport.
function nextInterviewAction(r,now=Date.now()){
 if(!r||!['new','contacted','interview','evaluation'].includes(r.stage)||!Object.hasOwn(statuses,r.status)||!Object.hasOwn(modes,r.mode)||!date(r.starts_at)||!date(r.ends_at)||!Number.isFinite(now)||Date.parse(r.ends_at)<=Date.parse(r.starts_at))return null;
 const start=Date.parse(r.starts_at),end=Date.parse(r.ends_at);
 if(r.status==='no_show'&&end<=now)return {label:'Revisar nueva fecha',draft:'Hola. Vemos que no se realizó la entrevista anterior. ¿Todavía te interesa continuar con el proceso? Si es así, podemos revisar una nueva fecha y confirmar el horario cuando esté disponible.'};
 if(!['scheduled','confirmed'].includes(r.status))return null;
 if(start<=now)return {label:end<=now?'Pendiente de registrar resultado':'Cita en curso · verificar asistencia',draft:null};
 // Device zone is also the calendar zone; state it explicitly to avoid ambiguous scheduling.
 try{
  const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
  if(!zone)return null;
  const when=new Date(start).toLocaleString('es-MX',{timeZone:zone,dateStyle:'full',timeStyle:'short'})+' ('+zone+')';
  const modality=modes[r.mode].toLocaleLowerCase('es-MX');
  if(r.status==='scheduled')return {label:'Preparar confirmación',draft:'Hola. Tenemos registrada tu entrevista '+modality+' para el '+when+'. ¿Nos confirmas si podrás asistir? Si necesitas cambiar la fecha, avísanos para revisar disponibilidad.'};
  return {label:'Preparar recordatorio',draft:'Hola. Te recordamos tu entrevista '+modality+' confirmada para el '+when+'. Si necesitas cambiar el horario, avísanos para revisar disponibilidad.'};
 }catch{return null;}
}
function mount(context,rpc,openInterview){
 const h=document.getElementById('agenda-summary'),selected=document.getElementById('calendar-selected-day');if(!h||!selected)return null;
 let gen=0,periodToken=0,key=null,todayCount=null,upcoming=null,confirm=null,period=null;
 const allowed=c=>c?.user&&c.workspace&&c.role==='recruiter'&&c.active;
 const same=(n,c)=>n===gen&&allowed(context())&&context().workspace===c.workspace&&context().user===c.user;
 function render(){h.replaceChildren();if(!allowed(context())){h.hidden=true;return;}h.hidden=false;const root=txt('div');root.className='agenda-overview-grid';
  const cards=[['Citas hoy registradas',todayCount],['Próximas · 7 días',upcoming],['Pendientes de confirmar · 7 días',confirm],['Asistieron · periodo',period?.attended],['No asistieron · periodo',period?.noShow],['Canceladas · periodo',period?.cancelled]];
  for(const [i,[label,d]] of cards.entries()){const card=txt('article');card.dataset.metric=['today','upcoming','confirm','attended','no-show','cancelled'][i];card.dataset.known=String(!!d);card.dataset.hasValue=String(!!d?.value);card.append(txt('span',label),txt('strong',d?String(d.value):'Sin datos'));if(d?.partial)card.append(txt('small','Solo registros de esta lectura'));root.append(card);}
  const summary=txt('p');summary.className='agenda-today-summary';const phrase=(d,one,many)=>d?d.value+(d.partial?'+':'')+' '+(d.value===1?one:many):null;
  const parts=[phrase(todayCount,'cita registrada hoy','citas registradas hoy'),phrase(confirm,'por confirmar en 7 días','por confirmar en 7 días')].filter(Boolean);
  summary.textContent=parts.length?parts.join(' · '):'Consultando indicadores autorizados…';if(!todayCount&&!upcoming&&!confirm&&key)summary.textContent='Indicadores aún sin verificar.';
  const details=txt('details');details.className='agenda-metric-help';details.append(txt('summary','Acerca de estos indicadores'),txt('p','Citas hoy incluye todos los estados registrados. Pendiente de confirmar significa programada; la confirmación se registra manualmente. Los resultados corresponden al periodo seleccionado, no se suman con el historial anterior.'));h.append(summary,root,details);
 }
 function reset(){gen++;periodToken++;key=null;todayCount=upcoming=confirm=period=null;h.hidden=true;h.replaceChildren();selected.hidden=true;selected.replaceChildren();}
 function clearPeriod(){periodToken++;period=null;selected.hidden=true;selected.replaceChildren();if(allowed(context()))render();}
 async function enter(force=false){const c=context();if(!allowed(c)){reset();return;}const identity=c.user+'|'+c.workspace;if(key===identity&&!force)return;key=identity;const n=++gen;todayCount=upcoming=confirm=null;render();
  const now=new Date(),start=civil(now),end=plus(start,1),future=new Date(now.getFullYear(),now.getMonth(),now.getDate()+7,now.getHours(),now.getMinutes(),now.getSeconds(),now.getMilliseconds()),from=now.toISOString(),until=future.toISOString();
  const get=async(a,b)=>{try{const x=await rpc('cl360_saas_interview_calendar',{p_workspace:c.workspace,p_from:a,p_until:b,p_page:1});return !x.error&&valid(x.data,c,a,b)?x.data:null}catch{return null}};
  const [d,u]=await Promise.all([get(start.toISOString(),end.toISOString()),get(from,until)]);if(!same(n,c))return;
  todayCount=d?{value:d.total,partial:false}:null;upcoming=count(u,r=>Date.parse(r.starts_at)>=Date.parse(from)&&['scheduled','confirmed'].includes(r.status));confirm=count(u,r=>Date.parse(r.starts_at)>=Date.parse(from)&&r.status==='scheduled');render();
 }
 function setPeriod(data,anchor){const c=context();if(!allowed(c)||!data||!Array.isArray(data.interviews)||!int(data.total)||!anchor)return;const token=++periodToken;const visible=()=>{const next=context();return token===periodToken&&allowed(next)&&next.workspace===c.workspace&&next.user===c.user;};period=periodCounts(data);render();selected.replaceChildren();selected.hidden=false;const day=civil(anchor),until=plus(day,1),dateName=day.toLocaleDateString('es-MX',{weekday:'long',day:'numeric',month:'long'});selected.append(txt('h3','Día seleccionado'),txt('p',dateName+' · hora local del dispositivo'));
  const rows=data.interviews.filter(x=>Date.parse(x.starts_at)<until.getTime()&&Date.parse(x.ends_at)>day.getTime()).sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at));const list=txt('div');list.className='agenda-selected-list';
  for(const r of rows){const card=txt('article');card.className='agenda-selected-card';const b=txt('button');b.type='button';b.className='agenda-selected-item';b.dataset.status=r.status;const time=v=>new Date(v).toLocaleTimeString('es-MX',{hour:'2-digit',minute:'2-digit'});b.append(txt('strong',r.full_name),txt('span',time(r.starts_at)+' – '+time(r.ends_at)),txt('span',r.vacancy_label),txt('small',statuses[r.status]+' · '+modes[r.mode]));b.onclick=()=>{if(visible())openInterview(r);};card.append(b);
   const action=nextInterviewAction(r);
   if(action&&action.draft){
    const details=txt('details'),summary=txt('summary',action.label),draft=txt('textarea'),note=txt('p','Borrador local · sin envío automático. Revisa la fecha, modalidad y canal autorizado antes de copiarlo.');
    details.className='agenda-interview-draft';draft.rows=4;draft.setAttribute('aria-label','Borrador de seguimiento de entrevista');draft.disabled=true;
    details.append(summary,note,draft);let initialized=false;
    details.ontoggle=()=>{if(!details.open)return;const current=visible()?nextInterviewAction(r):null;if(!current?.draft){initialized=false;draft.value='';draft.disabled=true;note.textContent='Actualiza la agenda antes de preparar el mensaje. No se ha enviado nada.';return;}if(!initialized){draft.value=current.draft;initialized=true;}draft.disabled=false;note.textContent='Borrador local · sin envío automático. Revisa la fecha, modalidad y canal autorizado antes de copiarlo.';};
    card.append(details);
   }else if(action){const cue=txt('p',action.label+' · abrir la cita y registrar solo lo comprobado.');cue.className='agenda-result-review';card.append(cue);}
   list.append(card);}
  if(!rows.length)list.append(txt('p',data.total>data.interviews.length?'Sin citas para este día en la página cargada.':'Sin citas registradas para este día.'));
  selected.append(list);if(data.total>data.interviews.length)selected.append(txt('p','Se muestran las citas de la página autorizada actual.'));
 }
 return {enter,refresh:()=>enter(true),reset,clearPeriod,setPeriod};
}
window.cl360AgendaOverview={mount,valid,periodCounts,nextInterviewAction};
})();

