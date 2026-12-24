(()=>{'use strict';
const GC='055b611b-aefe-4f3b-a80e-74042f7ff166',A='757925c7-5dc1-4a29-bdd8-f96e5d2dda0e';
const txt=(tag,t)=>{const e=document.createElement(tag);if(t!==undefined)e.textContent=t;return e};
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const int=x=>Number.isSafeInteger(x)&&x>=0,date=x=>typeof x==='string'&&Number.isFinite(Date.parse(x));
const format=x=>date(x)?new Date(x).toLocaleString('es-MX',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Mexico_City'}):'Sin fecha registrada';
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es-MX');
const allowed=c=>c?.workspace===GC&&c.user===A&&c.role==='recruiter'&&['inicio','candidatos','agenda'].includes(c.area)&&c.active===true&&Array.isArray(c.catalog);
function verify(d,c){if(!allowed(c)||!d||d.workspace_id!==c.workspace||d.recruiter_id!==c.user||!date(d.as_of)||!int(d.total)||!Array.isArray(d.rows)||d.rows.length>200||d.rows.length>d.total)return null;
 const seen=new Set(),catalog=new Map(c.catalog.map(v=>[v.id,v.title]));
 for(const r of d.rows){if(!r||!uuid(r.conversation_id)||seen.has(r.conversation_id)||typeof r.display_name!=='string'||!r.display_name.trim()||r.display_name.length>240||!date(r.first_incoming_at)||!date(r.thay_contacted_at)||Date.parse(r.thay_contacted_at)<Date.parse(r.first_incoming_at)||!(r.last_message_at===null||date(r.last_message_at))||typeof r.manual_takeover!=='boolean'||typeof r.human_message_verified!=='boolean'||typeof r.link_review!=='boolean')return null;seen.add(r.conversation_id);
  // This release supports only signed initial contact. Unknown readiness states fail closed.
  if(r.state!=='thay_contacted_pending'||r.next_action!=='open_chat'||!['messenger_display','pending'].includes(r.name_source)||r.vacancy_id!=null&&!catalog.has(r.vacancy_id))return null;
 }return {total:d.total,as_of:d.as_of,rows:d.rows.map(r=>({...r,vacancyLabel:r.vacancy_id?catalog.get(r.vacancy_id)||null:null}))};
}
function mount(context,rpc,actions){
 const hosts={inicio:document.getElementById('thay-intake-dashboard'),candidatos:document.getElementById('thay-intake-candidates'),agenda:document.getElementById('thay-intake-agenda')};if(!hosts.inicio||!hosts.candidatos||!hosts.agenda)return null;
 let gen=0;
 const same=(n,c)=>n===gen&&allowed(context())&&context().user===c.user&&context().workspace===c.workspace&&context().area===c.area;
 function reset(){gen++;for(const h of Object.values(hosts)){h.hidden=true;h.replaceChildren();}}
 function button(t,fn){const b=txt('button',t);b.type='button';b.onclick=fn;return b;}
 function name(r){return r.name_source==='pending'?'Nombre por confirmar':r.display_name;}
 function render(n,c,d){if(!same(n,c))return;const h=hosts[c.area];h.replaceChildren();h.hidden=false;h.append(txt('h3','Recepción por THAY · solo lectura'));
  const split=d.total===d.rows.length?'':' · registros cargados',human=d.rows.filter(r=>r.human_message_verified);
  const stats=txt('div');stats.className='thay-intake-metrics';for(const [label,num] of [['Contactados por THAY · conversaciones',d.total],['Contacto humano verificado'+split,human.length]]){const card=txt('article');card.append(txt('span',label),txt('strong',String(num)));stats.append(card);}h.append(stats,txt('p','Contacto inicial verificado. No equivale a candidatos registrados ni a citas. Los contactos humanos son un subconjunto, no se suman.'));
  if(c.area!=='candidatos'){h.append(txt('p',c.area==='agenda'?'La agenda desde THAY todavía no está habilitada. Las citas de expedientes existentes se gestionan en la agenda autorizada.':'La preentrevista y agenda requieren una habilitación independiente y evidencia verificada de privacidad.'));h.append(button('Ver recepción de THAY',()=>{if(same(n,c))actions.candidates()}));return;}
  const filter=txt('select'),search=txt('input'),tools=txt('div');tools.className='thay-intake-tools';filter.setAttribute('aria-label','Filtrar recepción THAY');search.type='search';search.placeholder='Buscar nombre o vacante';search.setAttribute('aria-label','Buscar en recepción THAY');
  for(const [v,t] of [['all','Todos'],['human','Contacto humano verificado'],['review','Revisión de vínculo']]){const o=txt('option',t);o.value=v;filter.append(o);}filter.value='all';tools.append(search,filter);h.append(tools);const list=txt('ul');list.className='thay-intake-list';h.append(list);const nav=txt('div'),info=txt('span');nav.className='candidate-pager';let page=1;const prev=button('Anterior',()=>{if(page>1){page--;draw()}}),next=button('Siguiente',()=>{page++;draw()});info.setAttribute('aria-live','polite');nav.append(prev,info,next);h.append(nav);
  function draw(){if(!same(n,c))return;const q=norm(search.value),f=filter.value,rows=d.rows.filter(r=>(f==='all'||f==='human'&&r.human_message_verified||f==='review'&&r.link_review)&&norm(name(r)+' '+(r.vacancyLabel||'')).includes(q)).sort((a,b)=>Date.parse(b.thay_contacted_at)-Date.parse(a.thay_contacted_at));const pages=Math.max(1,Math.ceil(rows.length/5));page=Math.min(page,pages);list.replaceChildren();
   for(const r of rows.slice((page-1)*5,page*5)){const li=txt('li'),row=txt('div'),tag=txt('span','Contactado por THAY · datos pendientes');li.className='thay-intake-card';tag.className='thay-intake-tag';row.append(txt('strong',name(r)),tag);li.append(row,txt('p',(r.name_source==='messenger_display'?'Nombre del perfil por confirmar · ':'')+(r.vacancyLabel||'Vacante pendiente de confirmar')),txt('p','THAY contactó: '+format(r.thay_contacted_at)),txt('p',r.human_message_verified?'Contacto humano registrado':r.manual_takeover?'Control humano tomado · contacto no verificado':'Contacto humano aún no verificado'));
    if(window.cl360CandidateTracker){const progress=txt('div');window.cl360CandidateTracker.renderCompact(progress,window.cl360CandidateTracker.gcProgress(r));li.append(progress);}
    if(r.link_review)li.append(txt('p','Revisar posible expediente vinculado antes del seguimiento.'));
    const commands=txt('div');commands.className='thay-intake-actions';commands.append(button('Abrir conversación',()=>{if(same(n,c))actions.chat(r.conversation_id,c)}));li.append(commands);list.append(li);}
   if(!rows.length)list.append(txt('li','No hay contactos que coincidan.'));
   info.textContent='Página '+page+' de '+pages+' · '+rows.length+' coincidencias cargadas';prev.disabled=page===1;next.disabled=page>=pages;
  }
  search.oninput=filter.onchange=()=>{page=1;draw()};draw();
 }
 async function enter(){reset();const c=context(),n=gen;if(!allowed(c))return;const h=hosts[c.area];h.hidden=false;h.append(txt('h3','Recepción por THAY'),txt('p','Consultando recepción autorizada…'));
  try{const r=await rpc('cl360_gc_thay_contactados',{p_workspace:c.workspace});if(!same(n,c))return;const d=!r.error&&verify(r.data,c);if(!d)throw Error('source');render(n,c,d);}
  catch{if(same(n,c)){h.replaceChildren(txt('h3','Recepción por THAY'),txt('p','No se pudo verificar la recepción. No se muestran cifras supuestas ni acciones de agenda.'));}}
 }
 return {enter,reset};
}
window.cl360ThayIntakeWorkbench={mount,verify};
})();
