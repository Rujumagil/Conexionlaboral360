(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.cl360FreelancePipeline=api})(typeof window==='object'?window:globalThis,function(){
'use strict';
const groups=[
 ['Reclutamiento freelance',[['attraction','Atracción y contacto'],['initial_interview','Entrevista inicial y filtro técnico'],['documents_reviewed','Documentación y trayectoria revisadas'],['registered','Registro de candidato']]],
 ['Consultoría',[['partner_interview','Entrevista de validación'],['partner_references','Referencias y evaluación externa'],['partner_evaluations','Evaluaciones adicionales autorizadas'],['employer_appointment','Presentación y cita con empresa']]],
 ['Recursos Humanos',[['employer_validation','Validación por RH'],['employer_evaluations','Evaluaciones externas confirmadas'],['driving_test','Prueba técnica de manejo'],['hired','Contratación confirmada'],['induction','Inducción y asignación']]],
 ['Seguimiento',[['day3','Día 3'],['day7','Día 7'],['day15','Día 15 · permanencia efectiva'],['guarantee_closed','Cierre de garantía']]]
];
const order=groups.flatMap(g=>g[1]),uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validDate=t=>typeof t==='string'&&Number.isFinite(Date.parse(t));
const money=n=>new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN',maximumFractionDigits:0}).format(n);
const int=n=>Number.isSafeInteger(n)&&n>=0;
const el=(d,t,c,x)=>{const n=d.createElement(t);if(c)n.className=c;if(x!==undefined)n.textContent=x;return n};
function view(x){
 const p=x?.pipeline;
 if(!x||!uuid.test(x.id)||typeof x.name!=='string'||!['new','contacted','interview','evaluation','hired','closed'].includes(x.stage)||!validDate(x.createdAt)||!p||!int(p.version)||typeof p.held!=='boolean'||typeof p.entryPaid!=='boolean'||typeof p.retentionPaid!=='boolean'||!Array.isArray(p.completed)||p.completed.length>order.length||p.completed.length>p.version||p.completed.some((s,i)=>s.key!==order[i][0]||!validDate(s.at)))return null;
 const done=new Set(p.completed.map(s=>s.key));if(p.entryPaid&&!done.has('hired')||p.retentionPaid&&!done.has('day15'))return null;
 const next=order[p.completed.length]??null,group=next?groups.findIndex(g=>g[1].some(k=>k[0]===next[0])):3;
 const hiringVerified=x.stage==='hired'&&validDate(x.hiredAt);
 const due=day=>{if(!hiringVerified)return false;const local=d=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'}).format(d);const from=Date.parse(local(new Date(x.hiredAt))),today=Date.parse(local(new Date()));return Number.isFinite(from)&&Number.isFinite(today)&&today-from>=day*86400000};
 const needsHire=next&&['hired','induction','day3','day7','day15','guarantee_closed'].includes(next[0]),day=next&&({day3:3,day7:7,day15:15,guarantee_closed:15})[next[0]];
 return {x,p,next,group,done,hiringVerified,canAdvance:!!next&&!p.held&&x.stage!=='closed'&&(!needsHire||hiringVerified)&&(!day||due(day)),canEntry:hiringVerified&&done.has('hired')&&!p.entryPaid&&!p.held,canRetention:hiringVerified&&done.has('day15')&&!p.retentionPaid&&!p.held};
}
function mount({host,context,rpc,openCandidate,available=()=>{}}){
 let gen=0,page=1,busy=false,data=null;
 const d=host.ownerDocument;
 const same=(n,c)=>n===gen&&context()?.workspace===c.workspace&&context()?.user===c.user&&context()?.role==='recruiter';
 function reset(){gen++;page=1;busy=false;data=null;host.hidden=true;host.replaceChildren();available(false)}
 async function load(pg=1){
  const c=context(),n=++gen;if(!c?.user||!c?.workspace||c.role!=='recruiter'){reset();return}
  busy=true;
  try{
   const {data:r,error}=await rpc('cl360_saas_freelance_pipeline',{p_workspace:c.workspace,p_page:pg});if(!same(n,c))return;
   if(error||!r){reset();return}
   if(r.workspace_id!==c.workspace||r.recruiter_id!==c.user||!uuid.test(r.vacancy_id)||r.page!==pg||!int(r.total)||!Array.isArray(r.items)||r.items.length>5||r.items.length>r.total||!r.items.every(view)||![r.title,r.partner,r.employer].every(s=>typeof s==='string'&&s.length<=100)||![r.entryAmount,r.retentionAmount,r.possibleBonus].every(int))throw Error();
   data=r;page=pg;host.hidden=false;available(true);render();
  }catch{if(same(n,c))reset()}
  finally{if(same(n,c))busy=false}
 }
 function render(){
  host.replaceChildren();const h=el(d,'div','fp-heading');h.append(el(d,'div','fp-kicker','CONTROL INTERNO · PROCESO POR VACANTE'),el(d,'h2','',data.title),el(d,'p','hint','Consulta el avance comprobado y las comisiones registradas. No envía datos a consultoría o empresa.'));host.append(h);
  const summary=el(d,'div','fp-summary');for(const [i,g] of groups.entries()){const s=el(d,'span','fp-phase');s.append(el(d,'strong','',String(i+1)),el(d,'span','',i===1?data.partner:i===2?data.employer:g[0]));summary.append(s)}host.append(summary);
  host.append(el(d,'p','hint',data.total+' postulaciones propias · 5 por página. Bono mensual potencial: '+money(data.possibleBonus)+' (sujeto a confirmación; no se cuenta como ingreso).'));
  const status=el(d,'p','hint');status.setAttribute('role','status');host.append(status);
  function button(label,action,disabled=false){const b=el(d,'button','',label);b.type='button';b.disabled=disabled;b.addEventListener('click',action);return b}
  if(!data.items.length)host.append(el(d,'p','hint','Aún no tienes postulaciones canónicas asignadas a este proceso. Aparecerán aquí cuando se registren en esta vacante.'));
  for(const row of data.items){const v=view(row),card=el(d,'article','fp-card');const top=el(d,'div','fp-card-top');top.append(el(d,'h3','',row.name),el(d,'span','fp-badge',v.p.held?'En pausa':row.stage==='closed'?'Expediente cerrado':v.next?(v.group===1?data.partner:v.group===2?data.employer:groups[v.group][0]):'Proceso completado'));card.append(top);
   const details=el(d,'details','fp-detail');details.append(el(d,'summary','',v.p.completed.length+' de '+order.length+' pasos comprobados · '+(v.next?'Siguiente: '+v.next[1]:'Completado')));
   const list=el(d,'div','fp-grid');
   for(const [i,g] of groups.entries()){const block=el(d,'section','fp-block');block.append(el(d,'h4','',i===1?data.partner:i===2?data.employer:g[0]));for(const [k,label] of g[1]){const ok=v.done.has(k),p=el(d,'p',ok?'fp-done':'fp-pending');p.append(el(d,'span','fp-dot',ok?'✓':'○'),el(d,'span','',label));block.append(p)}list.append(block)}details.append(list);card.append(details);
   const pay=el(d,'div','fp-pay');const state=(paid,eligible)=>paid?'Cobro registrado':eligible?'Por cobrar':'Aún no devengada';pay.append(el(d,'span','',money(data.entryAmount)+' ingreso · '+state(v.p.entryPaid,v.hiringVerified&&v.done.has('hired'))),el(d,'span','',money(data.retentionAmount)+' permanencia · '+state(v.p.retentionPaid,v.hiringVerified&&v.done.has('day15'))));card.append(pay);
   const controls=el(d,'div','fp-controls');
   function confirmAction(label,command,milestone){const box=el(d,'div','fp-confirm');box.append(el(d,'p','',label),button('Confirmar registro',async()=>{box.replaceChildren();await change(row,command,milestone,status)}),button('Cancelar',()=>box.remove()));card.append(box)}
   if(v.next&&row.stage!=='closed')controls.append(button('Confirmar '+v.next[1],()=>confirmAction('Confirma únicamente si este paso ya ocurrió.','advance',v.next[0]),!v.canAdvance));
   if(row.stage!=='closed')controls.append(button(v.p.held?'Reanudar':'Pausar',()=>confirmAction(v.p.held?'¿Reanudar seguimiento?':'¿Pausar el seguimiento interno?',v.p.held?'resume':'hold',null)));
   if(v.canEntry)controls.append(button('Registrar cobro de ingreso',()=>confirmAction('Confirma que realmente recibiste el pago.','paid_entry',null)));
   if(v.canRetention)controls.append(button('Registrar cobro de permanencia',()=>confirmAction('Confirma que realmente recibiste el pago.','paid_retention',null)));
   if(typeof openCandidate==='function')controls.append(button('Abrir expediente',()=>openCandidate(row.id)));card.append(controls);host.append(card);
  }
  const pager=el(d,'div','fp-controls');pager.append(button('Anterior',()=>void load(page-1),page<=1),el(d,'span','',page+' / '+Math.max(1,Math.ceil(data.total/5))),button('Siguiente',()=>void load(page+1),page*5>=data.total));host.append(pager);
 }
 async function change(row,command,milestone,status){
  const c=context(),n=gen;if(busy||!c?.user||!same(n,c))return;busy=true;status.textContent='Registrando…';
  const request=crypto.randomUUID();
  try{const {error}=await rpc('cl360_saas_freelance_pipeline_command',{p_workspace:c.workspace,p_application:row.id,p_expected:row.pipeline.version,p_request:request,p_command:command,p_milestone:milestone});if(!same(n,c))return;if(error)throw Error();await load(page)}
  catch{if(same(n,c)){status.textContent='No se confirmó el registro. Actualiza el pipeline antes de volver a intentar.';await load(page)}}finally{if(same(n,c))busy=false}
 }
 return {load,reset}
}
return {mount,view,groups}
});
