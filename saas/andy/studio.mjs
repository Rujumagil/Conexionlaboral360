import {createVacancyUpdater} from './studio-edit.mjs';
import {knowledgeCoverage,findKnowledgeDuplicate,parseKnowledgePackage} from './studio-knowledge.mjs';
import {nextQuestion,vacancyQuestions,knowledgeQuestions,labelFor,parseAnswer,simulation,families} from './studio-model.mjs';
const $=id=>document.getElementById(id), el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);return n;};
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const client=window.supabase?.createClient('https://qwxydjotwhniahaovrff.supabase.co','sb_publishable_17NekbDHp_ssL_Pf-CnqPg_v0acxqn3',{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,flowType:'pkce'}});
let actor=null,workspace=null,epoch=0,data=null,wizard=null,busy=false,spaces=[],knowledgePack=[],knowledgeGeneration=0;
const params=new URL(location.href).searchParams;const embedded=params.get('embedded')==='1'&&window.parent!==window;const task=['vacancy','edit','knowledge','work'].includes(params.get('task'))?params.get('task'):null;if(embedded)document.documentElement.dataset.andyEmbedded='true';
const current=()=>({actor,workspace,epoch}),same=c=>c.actor===actor&&c.workspace===workspace&&c.epoch===epoch;
function status(id,msg,error=false){const n=$(id);n.textContent=msg;n.classList.toggle('error',error);}
function addMessage(who,body){const li=el('li');li.className=who==='Tú'?'user':'';li.append(el('small',who),el('span',body));$('messages').append(li);$('messages').scrollTop=$('messages').scrollHeight;}
function welcome(){wizard=null;delete document.documentElement.dataset.andyWizard;$('messages').replaceChildren();addMessage('ANDY','Hola, soy ANDY. Elige Crear vacante, Modificar vacante o Enseñar a THAY. Te haré una pregunta a la vez.');$('reply-form').hidden=true;$('wizard-actions').hidden=true;$('preview').hidden=true;$('preview').replaceChildren();$('reply-input').replaceChildren();$('steps').textContent='Listo';$('progress').style.width='0%';$('chat-subtitle').textContent='Asistente de configuración';status('wizard-status','');}
function reset(){updater.reset();epoch++;data=null;busy=false;knowledgeGeneration++;knowledgePack=[];$('knowledge-coverage').hidden=true;$('knowledge-select').replaceChildren();$('knowledge-topics').replaceChildren();$('knowledge-file').value='';$('knowledge-import-list').replaceChildren();$('knowledge-file-status').textContent='';welcome();$('items').replaceChildren();$('company-panel').hidden=true;$('company-connection').replaceChildren();for(const id of ['company-label','company-notice','company-version'])$(id).value='';$('company-confirm').checked=false;}
async function rpc(name,args){const r=await client.rpc(name,args);if(r.error||r.data==null)throw Error('No se confirmó la operación.');return r.data;}
function opt(select,value,text){const n=el('option',text);n.value=value;select.append(n);}
function button(text,fn,cls=''){const b=el('button',text);b.type='button';b.className=cls;b.onclick=fn;b.disabled=busy;return b;}
function displayPayload(container,payload,keys=Object.keys(payload)){for(const k of keys){if(!(k in payload))continue;const p=el('p'),s=el('strong',labelFor(k)+': ');let v=payload[k];if(k==='family')v=families.find(f=>f[0]===v)?.[1]??v;if(k==='vacancy_code'&&v==='')v='Toda la empresa';p.append(s,document.createTextNode(String(v??'')));container.append(p);}}
function renderWizard(rebuild=false){
 if(!wizard||!data)return welcome();document.documentElement.dataset.andyWizard='active';const qs=wizard.kind==='vacancy'?vacancyQuestions:knowledgeQuestions(data.vacancies),answered=qs.filter(q=>q[0] in wizard.payload).length;
 $('wizard-actions').hidden=false;$('chat-subtitle').textContent=wizard.kind==='vacancy'?'Preparar ficha de vacante':'Enseñar a THAY';$('steps').textContent=answered+'/'+qs.length;$('progress').style.width=(100*answered/qs.length)+'%';
 if(rebuild){$('messages').replaceChildren();addMessage('ANDY',wizard.kind==='vacancy'?'Vamos a preparar la ficha. No se publicará hasta que la empresa la revise.':'Vamos a crear una respuesta institucional sin datos personales.');for(const q of qs){if(!(q[0] in wizard.payload))continue;addMessage('ANDY',q[1]);addMessage('Tú',q[3]?.find(o=>o[0]===wizard.payload[q[0]])?.[1]??wizard.payload[q[0]]);}}
 const q=nextQuestion(wizard.kind,wizard.payload,data.vacancies);$('reply-input').replaceChildren();$('submit-review').hidden=!!q;$('preview').hidden=!!q;$('simulate').disabled=!!q||busy;
 $('save-draft').disabled=answered===0||busy;
 if(!q){$('reply-form').hidden=true;$('preview').replaceChildren(el('strong','Ficha lista para revisión'));displayPayload($('preview'),wizard.payload);if(wizard.kind==='vacancy')$('preview').append(el('p','Sueldo: se informa en entrevista, no se publica.'));return;}
 $('reply-form').hidden=false;addMessage('ANDY',q[1]+'\n'+q[2]);$('reply-label').textContent=q[1];
 let input;
 if(q[3]){input=el('select');for(const o of q[3])opt(input,o[0],o[1]);}
 else if(['functions','requirements','benefits','answer','question'].includes(q[0])){input=el('textarea');input.rows=2;input.maxLength=q[0]==='question'?180:600;}
 else {input=el('input');input.type=q[0]==='openings'?'number':'text';if(input.type==='number'){input.min=1;input.max=10000;}else input.maxLength=120;if(q[0]==='code')input.value='CL360-'+wizard.id.slice(0,8).toUpperCase();}
 input.id='reply';input.setAttribute('aria-label',q[1]);input.required=!q[3];$('reply-input').append(input);input.focus({preventScroll:true});
}
function start(kind,item=null,prefill=null){if(busy||!data||updater.busy())return;if(wizard&&Object.keys(wizard.payload).length&&!confirm('¿Cambiar de borrador? Guarda primero si quieres conservar tus respuestas.'))return;updater.reset();wizard=item?{id:item.id,kind:item.kind,revision:item.revision,payload:{...item.payload}}:{id:crypto.randomUUID(),kind,revision:0,payload:prefill?{...prefill}:{}};status('wizard-status','');renderWizard(true);return true;}
const updater=createVacancyUpdater({current,same,rpc,notify:c=>{if(embedded)window.parent.postMessage({type:'cl360-andy-vacancy-published',workspace:c.workspace,actor:c.actor},location.origin);void refresh();}}); 
$('new-edit').onclick=()=>{if(busy||!data||updater.busy())return;if(wizard&&Object.keys(wizard.payload).length&&!confirm('¿Descartar cambios no guardados?'))return;welcome();void updater.open();};
$('new-vacancy').onclick=()=>start('vacancy');$('new-knowledge').onclick=()=>start('knowledge');
$('reply-form').onsubmit=e=>{e.preventDefault();if(!wizard||busy)return;const q=nextQuestion(wizard.kind,wizard.payload,data.vacancies);if(!q)return;
 try{const val=parseAnswer(wizard.kind,q[0],$('reply').value,data.vacancies);wizard.payload[q[0]]=val;addMessage('Tú',q[3]?.find(o=>o[0]===val)?.[1]??val);status('wizard-status','');renderWizard();}catch(err){status('wizard-status',err.message,true);}};
$('cancel-wizard').onclick=()=>{if(!wizard||busy)return;if(Object.keys(wizard.payload).length&&!confirm('¿Cerrar la sesión de borrador? Los cambios no guardados se perderán.'))return;welcome();};
$('simulate').onclick=()=>{if(!wizard||nextQuestion(wizard.kind,wizard.payload,data.vacancies))return;$('preview').hidden=false;$('preview').replaceChildren(el('strong','Simulación — no contacta candidatos'));for(const line of simulation(wizard.kind,wizard.payload))$('preview').append(el('p',line));};
async function save(submit=false){
 if(!wizard||busy)return;if(submit&&nextQuestion(wizard.kind,wizard.payload,data.vacancies))return;
 const c=current(),w=wizard;busy=true;status('wizard-status','Guardando en tu empresa…');$('save-draft').disabled=true;$('submit-review').disabled=true;
 try{const r=await rpc('cl360_andy_studio_save',{p_workspace:c.workspace,p_id:w.id,p_kind:w.kind,p_revision:w.revision,p_payload:w.payload});if(!same(c)||wizard!==w)return;if(r.id!==w.id||r.state!=='draft'||!Number.isInteger(r.revision))throw Error();w.revision=r.revision;if(submit){const result=await rpc('cl360_andy_studio_review',{p_workspace:c.workspace,p_id:w.id,p_revision:w.revision,p_action:'submit'});if(!same(c)||wizard!==w)return;if(result.state!=='review')throw Error();welcome();status('wizard-status','Enviado a revisión. No se ha publicado ni activado THAY.');}else status('wizard-status','Borrador guardado.');await refresh();}catch{if(same(c))status('wizard-status','No se confirmó el cambio. Actualiza para verificar la revisión antes de repetir.',true);}finally{if(same(c)){busy=false;$('submit-review').disabled=false;$('save-draft').disabled=false;renderItems();renderCompany();}}
}
$('save-draft').onclick=()=>void save(false);$('submit-review').onclick=()=>void save(true);
async function action(name,args,onOk){if(busy)return;const c=current();busy=true;renderItems();status('auth-status','Guardando…');try{const r=await rpc(name,{p_workspace:c.workspace,...args});if(!same(c))return;await refresh();if(same(c)){onOk?.(r);if(embedded&&name==='cl360_andy_studio_publish'&&r?.state==='published')window.parent.postMessage({type:'cl360-andy-vacancy-published',workspace:c.workspace,actor:c.actor},location.origin);}}catch{if(same(c))status('auth-status','No se confirmó. Actualiza para revisar permisos y el estado.',true);}finally{if(same(c)){busy=false;renderItems();renderCompany();}}}
function renderItems(){
 const host=$('items');host.replaceChildren();renderKnowledge();if(!data)return;if(!data.items.length){host.append(el('p','Todavía no hay borradores en este espacio.'));return;}
 const labels={draft:'Borrador',review:'En revisión',approved:'Aprobado',published:'Publicado',withdrawn:'Retirado'};
 for(const item of data.items){const card=el('article');card.className='item';const head=el('div');head.className='item-head';head.append(el('h3',item.kind==='vacancy'?(item.payload.title||'Nueva vacante'):(item.payload.question||'Nuevo conocimiento')));const pill=el('span',labels[item.state]||'Estado');pill.className='pill';pill.dataset.state=item.state;head.append(pill);card.append(head);const detail=el('details');detail.append(el('summary','Ver información'));const fields=el('div');fields.className='item-data';displayPayload(fields,item.payload);detail.append(fields);card.append(detail);const actions=el('div');actions.className='item-actions';
 if(item.own&&item.state==='draft')actions.append(button('Continuar con ANDY',()=>start(item.kind,item)));
 if(data.can_review&&item.state==='review')actions.append(button('Revisar y aprobar',()=>{detail.open=true;if(!confirm('¿Confirmas que esta información es correcta y está autorizada por tu empresa? Aún no se publicará.'))return;void action('cl360_andy_studio_review',{p_id:item.id,p_revision:item.revision,p_action:'approve'},()=>status('auth-status','Revisión aprobada.'));},'primary'));
 if(item.state==='approved'&&item.kind==='knowledge'){actions.append(el('span','Conocimiento aprobado. Solo los temas informativos autorizados podrán ser usados por THAY.'));if(data.can_review)actions.append(button('Retirar conocimiento',()=>{if(confirm('¿Retirar esta respuesta para que THAY ya no la utilice? Se conserva el historial.'))void action('cl360_andy_studio_review',{p_id:item.id,p_revision:item.revision,p_action:'withdraw'},()=>status('auth-status','Conocimiento retirado.'));}));}
 if(data.can_review&&item.state==='approved'&&item.kind==='vacancy'){
  if(!data.company||!data.recruiters.length)actions.append(el('span','Para publicar, aprueba la configuración general y asigna un reclutador activo.'));
  else{const sel=el('select');sel.setAttribute('aria-label','Reclutador responsable');for(const r of data.recruiters)opt(sel,r.id,r.name);actions.append(sel,button('Publicar en bolsa de empleo',()=>{if(!uuid(sel.value)||!confirm('¿Publicar esta ficha en la bolsa pública? No inicia campañas ni activa respuestas automáticamente.'))return;void action('cl360_andy_studio_publish',{p_id:item.id,p_revision:item.revision,p_config_revision:data.company.revision,p_recruiter:sel.value,p_confirm:true},r=>status('auth-status',r.thay_live?'Vacante publicada y disponible para THAY.':'Vacante publicada; THAY queda pendiente de activación del proceso.'));},'primary'));}
 }
 if(item.state==='published'&&uuid(item.published_ref)){const a=el('a','Ver ficha pública');a.className='link';a.href='../../vacantes/empresas/?ref='+encodeURIComponent(item.published_ref);actions.append(a);}
 card.append(actions);host.append(card);}
}
function renderKnowledge(){
 const panel=$('knowledge-coverage'),select=$('knowledge-select'),topics=$('knowledge-topics'),list=$('knowledge-import-list');
 panel.hidden=!data;if(!data)return;
 const context=current(),result=knowledgeCoverage(data),previous=select.value;select.replaceChildren();
 for(const v of result.rows)opt(select,v.code,v.title+' · '+v.code);
 if(result.rows.some(v=>v.code===previous))select.value=previous;
 const covered=result.rows.filter(v=>v.topics.every(t=>t.state==='approved'||t.state==='general')).length;
 $('knowledge-total').textContent=result.rows.length?covered+' de '+result.rows.length+' vacantes visibles con información aprobada en los cuatro temas básicos.'+(result.limited?' Vista limitada: comprueba el historial antes de crear otra respuesta.':''):'No hay vacantes activas accesibles en este espacio.';
 select.disabled=!result.rows.length||busy;topics.replaceChildren();
 const row=result.rows.find(v=>v.code===select.value);
 if(row)for(const t of row.topics){const card=el('article');card.className='knowledge-topic';card.append(el('strong',t.label));
  const state=el('span',t.state==='approved'?'Aprobada · '+t.approved:t.state==='general'?'General · '+t.general:t.state==='pending'?'En preparación':'Sin respuesta visible');state.className='knowledge-status';state.dataset.status=t.state;card.append(state);
  if(t.state==='missing'&&!result.limited)card.append(button('Preparar respuesta',()=>{if(!same(context)||!data||!data.vacancies.some(v=>v.code===row.code))return;start('knowledge',null,{vacancy_code:row.code,topic:t.topic,question:t.question});}));
  topics.append(card);
 }
 list.replaceChildren();$('knowledge-file').disabled=busy||result.limited;
 for(const payload of knowledgePack){const card=el('article');card.append(el('strong',payload.question),el('p',payload.answer),el('small',payload.vacancy_code||'Toda la empresa'));
  const existing=findKnowledgeDuplicate(payload,data.items);
  if(existing){card.append(el('p','Ya existe una respuesta visible para esta pregunta ('+({draft:'borrador',review:'en revisión',approved:'aprobada'}[existing.state])+').'));if(existing.own&&existing.state==='draft')card.append(button('Continuar borrador',()=>{if(same(context))start('knowledge',existing);}));}
  else if(!result.limited)card.append(button('Preparar borrador',()=>{if(!same(context)||!data)return;if(!findKnowledgeDuplicate(payload,data.items))start('knowledge',null,payload);else renderKnowledge();}));
  list.append(card);
 }
}
$('knowledge-select').onchange=()=>renderKnowledge();
$('knowledge-file').onchange=async()=>{
 const file=$('knowledge-file').files?.[0],c=current(),generation=++knowledgeGeneration;knowledgePack=[];renderKnowledge();
 if(!file||!data)return;
 const label=$('knowledge-file-status');label.textContent='Leyendo paquete local…';
 try{if(file.size>65536)throw Error('El paquete supera el límite de 64 KB.');const raw=await file.text();if(generation!==knowledgeGeneration||!same(c)||!data)return;
  knowledgePack=parseKnowledgePackage(raw,data);label.textContent=knowledgePack.length+' respuestas listas para revisar. No se ha guardado nada.';renderKnowledge();
 }catch(e){if(generation===knowledgeGeneration&&same(c)){label.textContent=e instanceof Error?e.message:'No se pudo leer el paquete.';renderKnowledge();}}
};
function renderCompany(){const root=$('company-panel');root.hidden=!data?.can_review;if(root.hidden)return;const c=data.company;const select=$('company-connection');select.replaceChildren();for(const x of data.connections)opt(select,x.id,'Página '+x.page_id);if(c&&data.connections.some(x=>x.id===c.connection_id))select.value=c.connection_id;$('company-label').value=c?.company_label||'';$('company-notice').value=c?.notice_url||'';$('company-version').value=c?.notice_version||'';$('company-confirm').checked=false;$('company-form').querySelector('button').disabled=!data.connections.length||busy;status('company-status',data.connections.length?'Una vez aprobada, esta configuración se aplica a toda la empresa. Los cambios de aviso después de publicar requieren revisión.':'Primero conecta la página oficial de Messenger. Puedes continuar creando borradores.');}
$('company-form').onsubmit=e=>{e.preventDefault();if(!data?.can_review||!uuid($('company-connection').value)||!$('company-confirm').checked)return;void action('cl360_andy_studio_company_approve',{p_revision:data.company?.revision||0,p_connection:$('company-connection').value,p_company:$('company-label').value.trim(),p_notice_url:$('company-notice').value.trim(),p_notice_version:$('company-version').value.trim(),p_confirm:true},()=>status('auth-status','Configuración general aprobada.'));};
function validData(d,c){return d?.workspace_id===c.workspace&&d.actor_id===c.actor&&['owner','admin','recruiter'].includes(d.role)&&typeof d.can_review==='boolean'&&Array.isArray(d.items)&&Array.isArray(d.vacancies)&&Array.isArray(d.recruiters)&&Array.isArray(d.connections)&&d.items.every(i=>uuid(i.id)&&['vacancy','knowledge'].includes(i.kind)&&typeof i.payload==='object'&&i.payload!==null&&Number.isInteger(i.revision));}
async function refresh(){if(!workspace||!actor)return;const c=current();try{const d=await rpc('cl360_andy_studio_read',{p_workspace:c.workspace});if(!same(c))return;if(!validData(d,c))throw Error();data=d;$('app').hidden=false;$('role-badge').textContent=data.can_review?'Administración':'Reclutamiento';renderCompany();renderItems();status('auth-status','Espacio autorizado.');}catch{if(same(c)){reset();$('app').hidden=true;status('auth-status','No se confirmó el acceso a ANDY. La configuración no está disponible para este espacio.',true);}}}
$('refresh').onclick=()=>void refresh();
$('workspace').onchange=async()=>{if(embedded){$('workspace').value=workspace;return;}if(busy||updater.busy()){$('workspace').value=workspace;return;}if(wizard&&!confirm('¿Cambiar empresa y descartar cambios no guardados?')){$('workspace').value=workspace;return;}reset();workspace=$('workspace').value;await refresh();};
async function boot(){if(!client){status('auth-status','No se pudo conectar con la plataforma.',true);return;}try{const {data:d,error}=await client.auth.getUser();if(error||!d.user||!uuid(d.user.id))throw Error();actor=d.user.id;const c=current();const arr=await rpc('cl360_saas_my_workspaces',{});if(c.actor!==actor)return;if(!Array.isArray(arr))throw Error();spaces=arr.filter(w=>uuid(w.id)&&['owner','admin','recruiter'].includes(w.role));if(!spaces.length){status('auth-status','No tienes un espacio habilitado para configurar reclutamiento.',true);$('login').hidden=false;return;}const selector=$('workspace');selector.replaceChildren();for(const w of spaces)opt(selector,w.id,w.organization+' · '+w.name);const requested=params.get('workspace');if(embedded&&!spaces.some(w=>w.id===requested)){status('auth-status','No tienes acceso al espacio seleccionado.');return;}workspace=spaces.some(w=>w.id===requested)?requested:spaces[0].id;selector.value=workspace;if(embedded)selector.disabled=true;welcome();await refresh();if(data&&data.workspace_id===workspace){if(task==='vacancy'||task==='knowledge'){start(task);if(embedded)$('chat-heading').scrollIntoView({block:'start'});}else if(task==='edit')void updater.open();else if(task==='work')$('studio-work')?.scrollIntoView({block:'start'});} 
 client.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_OUT'||(session?.user?.id&&session.user.id!==actor)){reset();actor=null;workspace=null;$('app').hidden=true;$('login').hidden=false;status('auth-status','La sesión cambió. Ingresa nuevamente.');}});
 }catch{$('login').hidden=false;status('auth-status','Inicia sesión para continuar.');}}
void boot();


