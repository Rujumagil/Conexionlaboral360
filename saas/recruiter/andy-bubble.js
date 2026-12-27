(()=>{'use strict';
 const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
 const roles=new Set(['recruiter','owner','admin']);
 const normalize=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
 function intent(text){
  if(typeof text!=='string'||text.length>160||/[@]|\d{7,}|https?:\/\//i.test(text))return null;
  const v=normalize(text);
  if(/(^|\s)(no quiero|no publiques|cancelar|borrar|eliminar|contratar|rechazar|despedir|enviar mensajes)(\s|$)/.test(v))return null;
  const choices=new Set();
  if(/\b(prioridades|pendientes|tareas|seguimientos|agenda)\b/.test(v))choices.add('prioridades');
  if(/\b(thay|conocimiento|faq|respuestas|capacitacion)\b/.test(v)&&/\b(ensenar|ensenarle|entrenar|entrenarla|capacitar|capacitarla|educar|educarla|aprender|aprenda|preparar|mejorar|respuestas|conocimiento|faq|preguntas)\b/.test(v))choices.add('knowledge');
  if(/\b(borradores?|revisar|aprobar)\b/.test(v)&&!/\b(prioridades|pendientes|agenda|tareas)\b/.test(v)&&!/\b(ensenar|entrenar|capacitar|educar)\b/.test(v))choices.add('work');
  if(/\b(vacante|vacantes|puesto|oferta)\b/.test(v)&&/\b(crear|nueva|nuevo|publicar|alta|registrar|agregar|preparar)\b/.test(v)&&!/\b(borrador|borradores|revisar|aprobar)\b/.test(v))choices.add('vacancy');
  if(/\b(vacante|vacantes|puesto|ficha)\b/.test(v)&&/\b(modificar|editar|actualizar|corregir|cambiar)\b/.test(v)&&!choices.has('knowledge'))choices.add('edit');
  return choices.size===1?[...choices][0]:null;
 }
 function mount(context,navigate,changed){
  const $=id=>document.getElementById(id),launch=$('cl360-andy-launch'),dialog=$('cl360-andy-dialog'),frame=$('cl360-andy-frame'),menu=$('cl360-andy-menu'),panel=$('cl360-andy-frame-panel'),workTitle=$('cl360-andy-work-title'),back=$('cl360-andy-back'),full=$('cl360-andy-full'),input=$('cl360-andy-intent'),form=$('cl360-andy-intent-form'),reply=$('cl360-andy-reply');
  if(!launch||!dialog||!frame||!menu||!panel||!back||!form)return null;
  let bound=null,task=null,updated=false;
  const scope=()=>{const c=context();return c?.active&&roles.has(c.role)&&uuid(c.user)&&uuid(c.workspace)?{user:c.user,workspace:c.workspace,company:typeof c.company==='string'?c.company.slice(0,140):'Empresa seleccionada'}:null;};
  const same=(a,b)=>!!a&&!!b&&a.user===b.user&&a.workspace===b.workspace;
  function unload(){dialog.classList.remove('andy-bubble-expanded');frame.removeAttribute('src');frame.hidden=true;panel.hidden=true;menu.hidden=false;back.hidden=true;full.hidden=true;task=null;input.value='';reply.textContent='';}
  function close({notify=true,focus=true}={}){
   if(dialog.open)dialog.close();
   launch.setAttribute('aria-expanded','false');if(focus&&!launch.hidden&&same(bound,scope()))launch.focus({preventScroll:true});
   if(notify&&updated&&same(bound,scope())){updated=false;unload();changed?.();}
  }
  function reset(){updated=false;close({notify:false,focus:false});unload();bound=null;const label=$('cl360-andy-company');if(label)label.textContent='';launch.hidden=true;}
  function sync(){const c=scope();if(!c){reset();return;}if(!same(c,bound)){reset();bound=c;}else bound.company=c.company;const label=$('cl360-andy-company');if(label)label.textContent=bound.company;launch.hidden=false;}
  function show(){sync();if(!bound)return;if(!dialog.open){dialog.showModal();launch.setAttribute('aria-expanded','true');if(task)back.focus();else menu.querySelector('[data-andy-intent]')?.focus({preventScroll:true});}}
  function choose(which){
   if(!same(bound,scope())||!dialog.open)return;
   if(which==='prioridades'){const hadUpdate=updated;updated=false;close({notify:false,focus:false});unload();navigate('prioridades');if(hadUpdate)changed?.();return;}
   if(!['vacancy','edit','knowledge','work'].includes(which))return;
   if(task===which)return;
   if(task&&!window.confirm('¿Volver al menú de ANDY? Se descartarán respuestas no guardadas.'))return;
   task=which;dialog.classList.add('andy-bubble-expanded');menu.hidden=true;panel.hidden=false;back.hidden=false;full.hidden=false;
   workTitle.textContent={vacancy:'Crear vacante',edit:'Modificar vacante',knowledge:'Enseñar a THAY',work:'Borradores y conocimiento'}[which];
   const url=new URL('../andy/',location.href);url.searchParams.set('workspace',bound.workspace);url.searchParams.set('embedded','1');url.searchParams.set('task',which);frame.src=url.href;frame.hidden=false;
   const external=new URL('../andy/',location.href);external.searchParams.set('workspace',bound.workspace);external.searchParams.set('task',which);full.href=external.href;
   back.focus({preventScroll:true});
  }
  launch.addEventListener('click',show);document.querySelectorAll('[data-andy-bubble-open]').forEach(a=>a.addEventListener('click',e=>{if(!scope()||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;e.preventDefault();show();}));
  $('cl360-andy-close').addEventListener('click',()=>close());
  dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
  back.addEventListener('click',()=>{if(task&&window.confirm('¿Volver al menú de ANDY? Guarda primero si quieres conservar tus respuestas.')){unload();menu.querySelector('[data-andy-intent]')?.focus({preventScroll:true});}});
  menu.querySelectorAll('[data-andy-intent]').forEach(b=>b.addEventListener('click',()=>choose(b.dataset.andyIntent)));
  form.addEventListener('submit',e=>{e.preventDefault();const task=intent(input.value);input.value='';if(task)choose(task);else reply.textContent='Puedo ayudarte a crear o modificar una vacante, preparar respuestas para THAY, revisar borradores o ver prioridades. Elige una opción; no compartas datos personales en este campo.';});
  window.addEventListener('message',e=>{if(e.origin!==location.origin||e.source!==frame.contentWindow||!same(bound,scope())||!e.data||e.data.type!=='cl360-andy-vacancy-published'||e.data.workspace!==bound.workspace||e.data.actor!==bound.user)return;updated=true;});
  sync();return {sync,reset,show};
 }
 const api={mount,intent};if(typeof module==='object'&&module.exports)module.exports=api;if(typeof window!=='undefined')window.cl360AndyBubble=api;
})();

