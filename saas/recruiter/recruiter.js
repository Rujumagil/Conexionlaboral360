(()=>{'use strict';
const $=id=>document.getElementById(id),labels={new:'Nuevo',contacted:'Contactado',interview:'Entrevista',evaluation:'Evaluación',hired:'Contratado',closed:'Cerrado'};
const next={new:['contacted','closed'],contacted:['interview','evaluation','closed'],interview:['contacted','evaluation','closed'],evaluation:['interview','hired','closed'],hired:[],closed:[]};
const [serviceUrl,publicKey]=['https://qwxydjotwhniahaovrff.supabase.co','sb_publishable_17NekbDHp_ssL_Pf-CnqPg_v0acxqn3'];
const client=window.supabase?.createClient(serviceUrl,publicKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,flowType:"pkce"}});
const recruiterEntry=window.cl360RecruiterEntry;
let andyBubble=null;let vacancyFocus=null;let user=null,workspace=null,workspaceRoles=new Map(),seq=0,hseq=0,rows=[],vacancies=[],busy=false,pending=null;
let executivePrevious=null,executiveTotal=0,kpiPrevious=null;
let sharedMessenger=null,sharedChoice='official';
const recruiterPush=window.cl360RecruiterPush?.mount({client,url:serviceUrl,key:publicKey,context:()=>({user,workspace,role:workspaceRoles.get(workspace),active:!$('content').hidden&&!$('recruiter-nav').hidden})});
const inboxContext=()=>{const current={user,workspace,role:workspaceRoles.get(workspace),active:activeWorkbench==='conversaciones'&&!$('content').hidden&&!$('recruiter-nav').hidden};return window.cl360SharedMessenger?.scope(current,sharedMessenger,sharedChoice,workspaceRoles)??current;};
function showInboxSource(){const node=$('inbox-shared-source');if(!node)return;node.hidden=!sharedMessenger;const picker=$('inbox-source-select');if(picker)picker.value=sharedChoice;const link=$('inbox-link');if(link)link.hidden=!!inboxContext().mirrored;}
const supervisor=window.cl360Supervisor.mount(()=>({user,workspace,role:workspaceRoles.get(workspace)}),(name,args)=>client.rpc(name,args));
const messengerTransportEndpoint=location.origin==='https://conexionlaboral360.app'?'https://app.proyectocompas.app/api/cl360/saas/messenger':location.origin==='http://127.0.0.1:56431'&&window.CL360_MESSENGER_QA_ENDPOINT==='http://127.0.0.1:56432/api/cl360/saas/messenger'?window.CL360_MESSENGER_QA_ENDPOINT:null;
const messengerTransport=messengerTransportEndpoint?async(action,payload)=>{
 if(!['availability','send'].includes(action))throw Error('action');
 const ctx=inboxContext();if(!ctx.active||ctx.role!=='recruiter'||payload?.workspaceId!==ctx.workspace)throw Error('scope');
 const {data,error}=await client.auth.getSession();const now=inboxContext();if(error||!data.session?.access_token||data.session.user.id!==ctx.user||ctx.user!==now.user||ctx.workspace!==now.workspace||!now.active)throw Error('session');
 const r=await fetch(messengerTransportEndpoint+'/'+action,{method:'POST',headers:{Authorization:'Bearer '+data.session.access_token,'Content-Type':'application/json'},body:JSON.stringify(payload),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(30000)});return r.json();
}:null;
const messenger=window.cl360SaasMessenger?.mount(inboxContext,(name,args)=>client.rpc(name,args),()=>inboxContext().mirrored?[]:rows,a=>{if(inboxContext().mirrored)return;showWorkbench('candidatos',false,true);void history(a);$('history').scrollIntoView({block:'nearest'});},messengerTransport,()=>toolbar.refreshMessage());
$('inbox-source-select')?.addEventListener('change',e=>{const choice=e.target.value;if(!sharedMessenger||!['official','local'].includes(choice)||!messenger?.canSwitch()){showInboxSource();return;}if(choice===sharedChoice)return;messenger.reset();sharedChoice=choice;showInboxSource();messenger.enter();toolbar.refreshMessage();});
const gcCampaign=window.cl360GcCampaignReport?.mount(()=>({user,workspace,role:workspaceRoles.get(workspace),active:activeWorkbench==='reportes'&&!$('content').hidden&&!$('recruiter-nav').hidden}),(name,args)=>client.rpc(name,args));
const vacancyContext=()=>({user,workspace,role:workspaceRoles.get(workspace),catalog:vacancies,active:activeWorkbench==="vacantes"&&!$("content").hidden&&!$("recruiter-nav").hidden});
const vacancyEditor=window.cl360VacancyEditor?.create(vacancyContext,(name,args)=>client.rpc(name,args),()=>snapshot());
const vacancyCenter=window.cl360VacancyCenter?.mount(vacancyContext,(name,args)=>client.rpc(name,args),{register:id=>{showWorkbench('candidatos',true,true);$('vacancy').value=id;candidateWorkbench.registration(true);},focus:focusVacancy,agenda:()=>showWorkbench('agenda',true,true),edit:v=>vacancyEditor?.open(v),refresh:()=>snapshot()});
const gcCatalogAdmin=window.cl360GcCatalogAdmin?.mount($("gc-catalog-admin"),vacancyContext,(name,args)=>client.rpc(name,args),()=>snapshot(),v=>vacancyEditor?.open(v));
function personalAttentionCandidate(id,c){
 if(user!==c.user||workspace!==c.workspace||workspaceRoles.get(workspace)!==c.role||activeWorkbench!=='inicio'||$('content').hidden||$('recruiter-nav').hidden)return null;
 const matches=rows.filter(x=>x.id===id&&!['hired','closed'].includes(x.stage));
 return matches.length===1?matches[0]:null;
}
const dashboard=window.cl360Dashboard?.mount(()=>({user,workspace,role:workspaceRoles.get(workspace),active:activeWorkbench==='inicio'&&!$('content').hidden&&!$('recruiter-nav').hidden}),(name,args)=>client.rpc(name,args),()=>({vacancies:vacancies.length,items:vacancies}),{
 lookup:personalAttentionCandidate,
 list:c=>user===c.user&&workspace===c.workspace&&workspaceRoles.get(workspace)===c.role&&activeWorkbench==='inicio'&&!$('content').hidden&&!$('recruiter-nav').hidden?rows.filter(x=>!['hired','closed'].includes(x.stage)).map(x=>({id:x.id,stage:x.stage})):[],
 openQueue:(area,kind,c)=>{
  if(user!==c.user||workspace!==c.workspace||workspaceRoles.get(workspace)!==c.role||c.role!=='recruiter'||activeWorkbench!=='inicio'||$('content').hidden||$('recruiter-nav').hidden)return false;
  if(area==='candidatos'&&kind==='thay'){showWorkbench(area,false,true);$('thay-common-review')?.scrollIntoView({block:'start'});return true;}
  if(area==='vacantes'&&kind==='profiles'){showWorkbench(area,false,true);const panel=document.querySelector('.vacancy-dossier-panel');if(panel){panel.open=true;panel.scrollIntoView({block:'start'});}return true;}
  return false;
 },
 open:(id,area,c,vacancyId)=>{
  if(!['agenda','seguimientos','candidatos'].includes(area))return false;
  const app=personalAttentionCandidate(id,c);if(!app)return false;
  if(area==='candidatos'){
   const v=vacancies.find(x=>x.id===vacancyId);if(c.role!=='recruiter'||!v)return false;
   focusVacancy({...v,total:1},[app.id]);
   const target=$('applications').querySelector('tr[data-application="'+app.id+'"] details');
   if(!target)return false;target.open=true;target.scrollIntoView({block:'nearest'});return true;
  }
  showWorkbench(area,false,true);
  if(area==='agenda'){void openInterviews(app);$('interview-panel').scrollIntoView({block:'nearest'});}
  else void openFollowups(app);
  return true;
 }
});
const thayIntake=window.cl360ThayIntakeWorkbench?.mount(()=>({user,workspace,role:workspaceRoles.get(workspace),area:activeWorkbench,catalog:vacancies,active:!$('content').hidden&&!$('recruiter-nav').hidden}),(name,args)=>client.rpc(name,args),{
 candidates:()=>{showWorkbench('candidatos',false,true);$('thay-intake-candidates')?.scrollIntoView({block:'start'});},
 chat:async(id,c)=>{if(user!==c.user||workspace!==c.workspace)return;if(sharedMessenger&&sharedChoice==='official'){if(!messenger?.canSwitch())return;messenger.reset();sharedChoice='local';showInboxSource();toolbar.refreshMessage();}showWorkbench('conversaciones',false,true);const ok=await messenger?.openById(id);if(!ok&&user===c.user&&workspace===c.workspace&&activeWorkbench==='conversaciones')$('messenger-status').textContent='La conversación no se encuentra en tu bandeja autorizada. Actualiza antes de continuar.';}
});

const commonThayReview=window.cl360CommonThayReview?.mount($('thay-common-review'),()=>({user,workspace,role:workspaceRoles.get(workspace),catalog:vacancies,active:activeWorkbench==='candidatos'&&!$('content').hidden&&!$('recruiter-nav').hidden}),(name,args)=>client.rpc(name,args),async(id,c)=>{
 if(user!==c.user||workspace!==c.workspace)return;
 if(sharedMessenger&&sharedChoice==='official'){if(!messenger?.canSwitch())return;messenger.reset();sharedChoice='local';showInboxSource();toolbar.refreshMessage();}
 showWorkbench('conversaciones',false,true);const ok=await messenger?.openById(id);
 if(!ok&&user===c.user&&workspace===c.workspace&&activeWorkbench==='conversaciones')$('messenger-status').textContent='La conversación no está en tu bandeja autorizada.';
},(id,c)=>{if(user!==c.user||workspace!==c.workspace)return;const record=rows.find(x=>x.id===id);if(record){showWorkbench('candidatos',false,true);void history(record);}else void snapshot();});
const privacyAdmin=window.cl360PrivacyAdmin?.mount({trigger:$('toolbar-privacy'),dialog:$('privacy-admin-dialog'),host:$('privacy-admin-body'),context:()=>({user,workspace,active:!$('content').hidden&&!$('recruiter-nav').hidden}),rpc:(name,args)=>client.rpc(name,args),selectedChat:()=>messenger?.selectedReference?.(),openChat:async(id,c)=>{if(user!==c.user||workspace!==c.workspace||!messenger?.canSwitch())return false;if(sharedMessenger&&sharedChoice==='official'){messenger.reset();sharedChoice='local';showInboxSource();toolbar.refreshMessage();}showWorkbench('conversaciones',false,true);return !!await messenger?.openById(id);}});
let agendaOffers=null,agendaReminders=null;
const agendaOverview=window.cl360AgendaOverview?.mount(()=>({user,workspace,role:workspaceRoles.get(workspace),active:activeWorkbench==='agenda'&&!$('content').hidden&&!$('recruiter-nav').hidden}),(name,args)=>client.rpc(name,args),r=>{void openInterviews({id:r.application_id,full_name:r.full_name,stage:r.stage});$('interview-panel').scrollIntoView({block:'start'});});
const candidateWorkbench=window.cl360CandidateWorkbench.mount(()=>({user,workspace,rows}),(name,args)=>client.rpc(name,args),()=>render(),()=>{if(!user||!workspace||$('content').hidden||$('recruiter-nav').hidden)return;clearVacancyFocus();$('executive-stage').value='';$('executive-vacancy').value='';$('search').value='';showWorkbench('candidatos',false,true);});
const gcLegacyWork=window.cl360LegacyWork?.mount(()=>({user,workspace,role:workspaceRoles.get(workspace),area:activeWorkbench,candidateCount:rows.length}),(name,args)=>client.rpc(name,args));
const toolbar=window.cl360ProductToolbar.mount(()=>({user,workspace,role:workspaceRoles.get(workspace),messageWorkspace:inboxContext().workspace,messageMirrored:!!inboxContext().mirrored,active:!$('content').hidden&&!$('recruiter-nav').hidden}),(name,args)=>client.rpc(name,args),(area,kind)=>{if(kind==='new')focusStage('new');else showWorkbench(area,true,true);});
const weeklyHireGoal=window.cl360WeeklyHireGoal?.mount($("weekly-hire-goal"),()=>({user,workspace}),(name,args)=>client.rpc(name,args));
const msg=(t,e=false)=>{$('status').textContent=t;$('status').classList.toggle('error',e);};
const hideHistory=()=>{hseq++;$('history').hidden=true;$('history-name').textContent='';$('events').replaceChildren();};
const freelancePipeline=window.cl360FreelancePipeline?.mount({host:$('freelance-pipeline'),context:()=>({user,workspace,role:workspaceRoles.get(workspace)}),rpc:(name,args)=>client.rpc(name,args),available:ok=>{for(const link of document.querySelectorAll('[data-freelance-pipeline-nav]'))link.hidden=!ok;$('freelance-pipeline-unavailable').hidden=ok;$('freelance-pipeline-unavailable').textContent='No hay un proceso privado autorizado en este espacio.';},openCandidate:id=>{const a=rows.find(x=>x.id===id);if(a){showWorkbench('candidatos',false,true);void history(a);}}});
function clear(){recruiterPush?.reset();andyBubble?.reset();$('ops-andy-header').hidden=true;privacyAdmin?.reset();freelancePipeline?.reset();sharedMessenger=null;sharedChoice='official';showInboxSource();commonThayReview?.reset();thayIntake?.reset();agendaOverview?.reset();toolbar.clear(!!user);candidateWorkbench.clear();vacancyEditor?.reset();vacancyCenter?.reset();clearVacancyFocus();dashboard?.reset();gcLegacyWork?.reset();weeklyHireGoal?.reset();gcCatalogAdmin?.reset();const bridge=$("legacy-operations-bridge");if(bridge)bridge.hidden=true;messenger?.reset();gcCampaign?.reset();$('recruiter-nav').hidden=true;$('workbench-vacancies-list').replaceChildren();$('workbench-vacancy-count').textContent='0';$('workbench-first-step').hidden=true;$('workbench-pipeline-wrap').hidden=true;$('andy-home-summary').textContent='Revisa tu operación para ver el siguiente paso.';resetThay();supervisor.reset();hideAndyReminders();hideKpis();hideFollowups();hideCalendar();hideInterviews();rows=[];vacancies=[];executiveTotal=0;$('executive-vacancy').options.length=1;$('executive-stage').value='';$('executive-pipeline').replaceChildren();$('executive-updated').textContent='';$('vacancy').replaceChildren();$('vacancy-info').textContent='';$('counts').replaceChildren();$('applications').replaceChildren();$('list-info').textContent='';$('content').hidden=true;$('search').value='';hideHistory();}
function resetForm(){pending=null;$('create-form').reset();}
function resetAuth(){seq++;executivePrevious=null;kpiPrevious=null;user=null;workspace=null;workspaceRoles.clear();busy=false;clear();resetForm();$('workspace').replaceChildren();$('app').hidden=true;$('logout').hidden=true;$('login').hidden=false;}
function td(tr,text){const x=document.createElement('td');x.textContent=String(text??'—');tr.append(x);return x;}
function btn(parent,text,fn){const b=document.createElement('button');b.type='button';b.textContent=text;b.disabled=busy;b.addEventListener('click',fn);parent.append(b);}
function clearVacancyFocus(){vacancyFocus=null;$('vacancy-focus').hidden=true;$('vacancy-focus-label').textContent='';}
function focusVacancy(v,ids){candidateWorkbench.wantAll();if(!v||!Array.isArray(ids)||!user||!workspace)return;vacancyFocus={id:v.id,label:v.code+' · '+v.title,ids:new Set(ids),total:v.total};$('vacancy-focus-label').textContent='Vacante exacta: '+vacancyFocus.label;$('vacancy-focus').hidden=false;$('executive-vacancy').value='';$('executive-stage').value='';$('search').value='';showWorkbench('candidatos',false,true);render();}
$('vacancy-focus-clear').addEventListener('click',()=>{clearVacancyFocus();render();});
function focusStage(stage){clearVacancyFocus();candidateWorkbench.wantAll();
 showWorkbench('candidatos');
 $('executive-vacancy').value='';$('search').value='';$('executive-stage').value=stage;render();
 $('executive-applications-title').focus();
}
function stats(data){
 const root=$('counts'),pipeline=$('executive-pipeline'),c=data.counts;
 const metrics=[
  ['Vacantes asignadas',vacancies.length,'vacantes'],
  ['Por contactar',c.new||0,'candidatos'],
  ['Citas abiertas hoy',null,'agenda'],
  ['Seguimientos vencidos',null,'seguimientos'],
  ['Plazas objetivo',null,'vacantes','positions'],
  ['Chats sin respuesta',null,'conversaciones','messages']
 ];
 const before=executivePrevious?.ws===workspace&&executivePrevious?.uid===user?executivePrevious.values:null;
 executivePrevious={ws:workspace,uid:user,values:metrics.map(x=>x[1])};
 for(const [i,[label,value,area,metric]] of metrics.entries()){
  const card=document.createElement('button'),title=document.createElement('span'),number=document.createElement('strong');
  card.type='button';card.className='executive-card';card.dataset.metric=metric||area;title.textContent=label;if(metric==='messages'){card.dataset.messengerNav='';card.title='Conversaciones cuya última entrada no tiene respuesta registrada';}if(metric==='positions')card.title='Meta de plazas del catálogo asignado, no plazas disponibles verificadas';
  card.append(window.cl360Dashboard?.icon(metric||area)||document.createElement('span'));
  number.textContent=value===null?'Sin datos':String(value);card.append(title,number);
  card.onclick=()=>area==='candidatos'?focusStage('new'):showWorkbench(area,true,true);
  if(before&&before[i]!==null&&value!==null&&before[i]!==value)card.classList.add('executive-changed');root.append(card);
 }
 dashboard?.setInventory(data);
 $('dashboard-pipeline-empty').textContent=data.total===0?'No hay postulaciones asignadas en el nuevo centro. El historial anterior, si está vinculado, se muestra por separado.':'';
 $('dashboard-pipeline-empty').hidden=data.total!==0;
 $('workbench-first-step').hidden=data.total!==0;
 $('workbench-pipeline-wrap').hidden=data.total===0;
 if(data.total===0){
  $('workbench-first-copy').textContent=vacancies.length?'Tus vacantes nuevas están listas. Registra un candidato en el nuevo centro para empezar a medir su avance.':'Aún no tienes vacantes asignadas. Revisa tu catálogo antes de registrar candidatos.';
  $('workbench-first-action').href=vacancies.length?'#candidatos':'#vacantes';
  $('workbench-first-action').textContent=vacancies.length?'Registrar candidato':'Revisar vacantes';
 }
 for(const [stage,label] of data.total?Object.entries(labels):[]){
  const n=c[stage]||0,button=document.createElement('button'),title=document.createElement('span'),rail=document.createElement('span'),bar=document.createElement('span'),value=document.createElement('b');
  button.type='button';button.className='executive-stage-row';button.onclick=()=>focusStage(stage);title.textContent=label;button.dataset.stage=stage;button.dataset.hasCandidates=String(n>0);
  rail.className='executive-rail';rail.setAttribute('aria-hidden','true');bar.style.width=Math.min(100,Math.max(0,n/data.total*100))+'%';
  rail.append(bar);value.textContent=String(n);button.append(title,rail,value);pipeline.append(button);
 }
 $('executive-updated').textContent='Consultado a las '+new Intl.DateTimeFormat('es-MX',{timeStyle:'short'}).format(new Date());
 showAndy(data,null,null);
}
function showAndy(data,interviews,overdue){
 const newCount=data.counts.new||0;
 const rec=overdue>0?['seguimientos',overdue+' seguimientos vencidos. Atiende los pendientes antes de iniciar otros.','Abrir seguimientos']:
 interviews>0?['agenda',interviews+' entrevistas por atender hoy. Revisa la agenda y confirma tus citas.','Abrir agenda']:
 newCount>0?['candidatos',newCount+' postulaciones en la etapa Nuevo. Empieza por contactar a quienes aún no tienen seguimiento.','Ver candidatos']:
 data.total===0&&vacancies.length?['candidatos','Tu vacante está lista. Registra al primer candidato para comenzar el seguimiento.','Registrar candidato']:
 !vacancies.length?['vacantes','No hay vacantes asignadas en este espacio. Empieza por revisar tus vacantes.','Revisar vacantes']:
 ['reportes','Revisa el avance por etapa antes de programar los siguientes seguimientos.','Ver reportes'];
 $('andy-home-summary').textContent=rec[1];$('andy-home-action').href='#'+rec[0];$('andy-home-action').textContent=rec[2];
}
async function readWorkbenchToday(n,ws,uid,data){
 const anchor=dateKey(today()),zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
 try{
  const {data:k,error}=await client.rpc('cl360_saas_recruiter_kpis',{p_workspace:ws,p_anchor:anchor,p_period:'day',p_zone:zone});
  if(n!==seq||ws!==workspace||uid!==user||error||k?.workspace_id!==ws||k.recruiter_id!==uid||k.anchor!==anchor||k.period!=='day'||k.zone!==zone)return;
  const counts=[k.current?.open_interviews_in_period,k.current?.overdue_followups];
  if(!counts.every(v=>Number.isSafeInteger(v)&&v>=0))return;
  ['agenda','seguimientos'].forEach((area,i)=>{const el=$('counts').querySelector('[data-metric="'+area+'"] strong');if(el)el.textContent=String(counts[i]);});
  toolbar.setDaily(ws,uid,k.current);showAndy(data,...counts);dashboard?.setToday(data,k.current);
 }catch{/* Keep unavailable values distinct from verified zero. */}
}
let thaySeq=0;
const webVacancies=Object.freeze({'QUALTIA-PROD':{label:'Qualtia',prefix:'cl360_qualtia_intake_'},'LIVERPOOL-AYUDANTE-CHOFER':{label:'Liverpool',prefix:'cl360_liverpool_intake_'}});
const webPending=document.createElement('section');webPending.hidden=true;webPending.className='web-attention';webPending.setAttribute('aria-label','Postulaciones web pendientes por vacante');$('thay-vacancy').after(webPending);
const webAttention=window.cl360WebAttention?.create([$('web-attention-home'),webPending],()=>({user,workspace,role:workspaceRoles.get(workspace),catalog:vacancies,active:!$('content').hidden&&!$('recruiter-nav').hidden}),(name,args)=>client.rpc(name,args),id=>{
 if(!user||!workspace||workspaceRoles.get(workspace)!=='recruiter'||$('content').hidden||$('recruiter-nav').hidden)return;
 if(id&&!vacancies.some(v=>v.id===id))return;
 showWorkbench('thay',false,true);if(id)$('thay-vacancy').value=id;void readThay();
},entries=>{
 const counts=new Map(entries.map(row=>[row.id,row]));
 for(const option of $('thay-vacancy').options){const v=vacancies.find(x=>x.id===option.value);if(v&&window.cl360WebAttention.routes.some(r=>r.matches(v))){const row=counts.get(v.id);option.textContent=[v.title,v.location,v.code,row?row.pending+' por tomar':null,row?.overdue>0?row.overdue+' con 24 h o más':null].filter(Boolean).join(' · ');}}
});
function refreshWebAttention(){if(['inicio','thay'].includes(activeWorkbench)&&!document.hidden)void webAttention?.refresh();}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshWebAttention();});
setInterval(refreshWebAttention,120000);
const qualQueue=document.createElement('section');
qualQueue.hidden=true;
$('thay-queue').after(qualQueue);
async function loadQualQueue(n,ws,uid,vacancy){
 const valid=()=>n===thaySeq&&ws===workspace&&uid===user&&$('thay-vacancy').value===vacancy;
 const key=vacancies.find(v=>v.id===vacancy)?.code;
 if(!valid())return;
 const config=Object.hasOwn(webVacancies,key)?webVacancies[key]:(typeof key==='string'&&/^SPCE-VAC-[0-9]{3}$/.test(key)?{label:'Rubén Martínez · '+key.slice(5),prefix:'cl360_eterni_web_'}:typeof key==='string'&&/^CL-CN-CL-1(0[1-9]|1[0-4])$/.test(key)?{label:'Rubén Martínez · '+key.slice(6),prefix:'cl360_conectalen_web_'}:null);
 if(!config)return;
 const title=document.createElement('h3'),notice=document.createElement('p'),list=document.createElement('ol');
 title.textContent='Bandeja web de '+config.label; notice.setAttribute('role','status');
 notice.textContent='Consultando postulaciones recibidas…';list.className='workbench-vacancies';
 qualQueue.replaceChildren(title,notice,list);qualQueue.hidden=false;
 try{
  const {data,error}=await client.rpc(config.prefix+'my',{p_workspace:ws,p_vacancy:vacancy});
  if(!valid())return;
  if(error||!Array.isArray(data)||data.length>40)throw Error('queue');
  const commuteModule=config.prefix==='cl360_qualtia_intake_'?await import('../../vacantes/qualtia/rutas.mjs?v=1').catch(()=>null):null;
  if(!valid())return;
  for(const row of data){
   if(typeof row.id!=='string'||typeof row.taken!=='boolean'||typeof row.name!=='string')throw Error('payload');
   const li=document.createElement('li'),name=document.createElement('strong'),take=document.createElement('button');
   name.textContent=row.name+(row.taken?' · Ya en Candidatos':'');take.type='button';take.textContent='Tomar postulación';
   take.onclick=async()=>{
    if(!valid()||take.disabled)return;take.disabled=true;
    try{
     const saved=await client.rpc(config.prefix+'take',{p_workspace:ws,p_vacancy:vacancy,p_request:row.id});
     if(!valid())return;
     if(saved.error||saved.data!==true)throw Error('unavailable');
     await snapshot();if(ws===workspace&&uid===user)msg('Postulación agregada a Candidatos. No se envió ningún mensaje.');
    }catch{if(valid()){take.disabled=false;notice.textContent='No se pudo tomar la postulación. Actualiza e inténtalo de nuevo.';}}
   };
   const summary=document.createElement('details'),label=document.createElement('summary');
   label.textContent=config.prefix==='cl360_conectalen_web_'?'Resumen de postulación web':'Resumen de entrevista THAY';summary.append(label);
   const answers=[
    ['Traslado',config.prefix==='cl360_qualtia_intake_'?(commuteModule?.commuteLabel(row.screening?.traslado)??'Traslado por revisar'):(row.screening?.traslado==='si'?'Puede trasladarse':'Necesita revisar el traslado')],
    ['Experiencia',({si:'Tiene experiencia',no:'No tiene experiencia',comentar:'Prefiere comentarlo'})[row.screening?.experiencia]||'Por confirmar'],
    ['Disponibilidad',row.screening?.disponibilidad==='disponible'?'Puede revisar horarios':'Necesita confirmar horario']
   ];
   if(['cl360_eterni_web_','cl360_conectalen_web_'].includes(config.prefix))answers.push(['Documentación',({completa:'Declara tenerla completa',revisar:'Requiere revisión'})[row.screening?.documentacion]||'Por confirmar'],['CV',({si:'Disponible',preparar:'Pendiente de preparar'})[row.screening?.cv]||'Por confirmar'],...(['licencia','estudios'].filter(k=>row.screening?.[k]&&row.screening[k]!=='no_aplica').map(k=>[k==='licencia'?'Licencia/requisitos de conducción':'Certificado de estudios',row.screening[k]==='si'?'Declara contar con él':'Por confirmar'])));
   for(const [key,value] of answers){const line=document.createElement('p');line.textContent=key+': '+value;summary.append(line);}
   li.append(name);if(!row.taken&&window.cl360WebAttention){const waiting=window.cl360WebAttention.age(row.received_at),badge=document.createElement('span');badge.className='web-queue-age';badge.dataset.urgent=String(waiting.urgent);badge.textContent=(waiting.urgent?'Prioridad · ':'')+waiting.text;li.append(badge);}if(window.cl360CandidateTracker){const progress=document.createElement('div');window.cl360CandidateTracker.renderCompact(progress,window.cl360CandidateTracker.webProgress(row));li.append(progress);}li.append(summary);if(!row.taken)li.append(take);list.append(li);
  }
  notice.textContent=data.length?(config.prefix==='cl360_conectalen_web_'?'Revisa las respuestas y toma las postulaciones pendientes para darles seguimiento.':'Revisa el resumen de THAY y toma las postulaciones pendientes para darles seguimiento.'):'No hay nuevas postulaciones web de '+config.label+' por tomar.';if(data.length===40&&['cl360_eterni_web_','cl360_conectalen_web_'].includes(config.prefix))notice.textContent+=' Se muestran hasta 40 registros, con pendientes más antiguas primero; toma las postulaciones para continuar.';
 }catch{if(valid()){list.replaceChildren();notice.textContent='No se pudo verificar la bandeja web.';}}
}

function resetThay(){thaySeq++;webAttention?.reset();qualQueue.hidden=true;qualQueue.replaceChildren();$('thay-vacancy').replaceChildren();$('thay-queue').replaceChildren();$('thay-status').textContent='Selecciona una vacante.';}
async function readThay(){
 const ws=workspace,uid=user,vacancy=$('thay-vacancy').value,n=++thaySeq;
 qualQueue.hidden=true;qualQueue.replaceChildren();$('thay-queue').replaceChildren();
 if(!uid||!ws||!vacancies.some(v=>v.id===vacancy)){$('thay-status').textContent='No hay una vacante activa asignada.';return;}
 $('thay-status').textContent='Consultando postulaciones asignadas…';
 void loadQualQueue(n,ws,uid,vacancy);refreshWebAttention();
 try{
  const {data,error}=await client.rpc('cl360_saas_thay_queue',{p_workspace:ws,p_vacancy:vacancy});
  if(n!==thaySeq||ws!==workspace||uid!==user||$('thay-vacancy').value!==vacancy)return;
  if(error||data?.workspace_id!==ws||data?.recruiter_id!==uid||data?.vacancy_id!==vacancy||!Array.isArray(data.entries)||data.entries.length>50||!Number.isSafeInteger(data.pending_total)||data.pending_total<data.entries.length)throw Error();
  for(const row of data.entries){
   if(typeof row.name!=='string'||row.stage!=='new')throw Error();
   const li=document.createElement('li'),name=document.createElement('strong'),badge=document.createElement('span');
   name.textContent=row.name;badge.textContent='Por contactar';li.append(name,badge);$('thay-queue').append(li);
  }
  $('thay-status').textContent=data.entries.length?'Mostrando '+data.entries.length+' de '+data.pending_total+' postulaciones por contactar.':'Todavía no hay postulaciones por contactar para esta vacante.';
 }catch{if(n===thaySeq){$('thay-queue').replaceChildren();$('thay-status').textContent='No se pudo verificar la recepción de esta vacante.';}}
}
$('thay-vacancy').addEventListener('change',()=>void readThay());
$('thay-refresh')?.addEventListener('click',()=>{if(activeWorkbench==='thay'&&user&&workspace)void readThay();});
for(const [v,label] of Object.entries(labels))$('executive-stage').add(new Option(label,v));
function renderWorkbench(){
 const root=$('workbench-vacancies-list');root.replaceChildren();
 $('workbench-vacancy-count').textContent=String(vacancies.length);
 resetThay();
 for(const v of vacancies){const o=document.createElement('option');o.value=v.id;o.textContent=/^SPCE-VAC-[0-9]{3}$/.test(v.code||'')?[v.title,v.location,v.code].filter(Boolean).join(' · '):v.title;$('thay-vacancy').append(o);}
 if(!vacancies.length){const li=document.createElement('li');li.textContent='No tienes vacantes asignadas.';root.append(li);return;}
 for(const vacancy of vacancies){
  const li=document.createElement('li'),group=document.createElement('div'),title=document.createElement('strong'),location=document.createElement('span'),link=document.createElement('a');
  title.textContent=vacancy.title;location.textContent=[vacancy.code,vacancy.location].filter(Boolean).join(' · ');
  link.href='#candidatos';link.textContent='Registrar candidato';
  link.addEventListener('click',()=>{$('vacancy').value=vacancy.id;candidateWorkbench.registration(true);});
  group.append(title,location);li.append(group,link);root.append(li);
 }
}
const workbenchAreas=new Set(['inicio','vacantes','candidatos','agenda','seguimientos','reportes','prioridades','thay','conversaciones','pipeline-freelance']);
let activeWorkbench='inicio';
const opsParent=area=>['pipeline-freelance','thay'].includes(area)?'candidatos':['seguimientos'].includes(area)?'agenda':area==='prioridades'?'inicio':area;
const opsAllowed=area=>workbenchAreas.has(area)&&(!['conversaciones','pipeline-freelance'].includes(area)||workspaceRoles.get(workspace)==='recruiter');
const andyLauncher=$('cl360-andy-launch'),andyOrigin=document.createComment('ANDY home launcher origin');
andyLauncher?.before(andyOrigin);
function syncOperationsShell(){
 const ready=!!user&&!!workspace&&!$('content').hidden&&!$('recruiter-nav').hidden;
 const parent=opsParent(activeWorkbench);
 document.body.dataset.opsArea=activeWorkbench;
 for(const nav of document.querySelectorAll('[data-ops-context]'))nav.hidden=!ready||nav.dataset.opsContext!==parent;
 for(const a of document.querySelectorAll('.rail-nav a,.dock-nav a,.ops-context a,#mobile-more a[href^="#"]')){
  const area=a.getAttribute('href').slice(1),exact=area===activeWorkbench;
  if(exact)a.setAttribute('aria-current','location');else a.removeAttribute('aria-current');
  a.toggleAttribute('data-ops-parent',!exact&&area===parent&&!!a.closest('.rail-nav,.dock-nav'));
 }
 const host=$('ops-andy-header');
 if(host&&andyLauncher){
  if(ready&&activeWorkbench!=='inicio'){if(andyLauncher.parentElement!==host)host.append(andyLauncher);host.hidden=andyLauncher.hidden;}
  else {if(andyLauncher.parentNode!==andyOrigin.parentNode)andyOrigin.after(andyLauncher);host.hidden=true;}
 }
}
andyBubble=window.cl360AndyBubble?.mount(()=>({user,workspace,role:workspaceRoles.get(workspace),company:$('workspace').selectedOptions[0]?.textContent,active:!$('content').hidden&&!$('recruiter-nav').hidden}),area=>showWorkbench(area,true,true),()=>{if(user&&workspace)void snapshot();});
function syncWorkbench(){
 toolbar.close(false);const id=location.hash.slice(1);
 activeWorkbench=workbenchAreas.has(id)?id:'inicio';
 if(user&&workspace&&!$('recruiter-nav').hidden&&!opsAllowed(activeWorkbench)){
  activeWorkbench='inicio';window.history.replaceState(null,'','#inicio');
 }
 for(const panel of document.querySelectorAll('[data-work-area]'))panel.hidden=panel.dataset.workArea!==activeWorkbench;
 $('inicio').classList.toggle('workbench-inner',activeWorkbench!=='inicio');
 document.querySelectorAll('[data-messenger-nav]').forEach(a=>a.hidden=workspaceRoles.get(workspace)!=='recruiter');
 if(['inicio','candidatos'].includes(activeWorkbench)&&rows.length)void candidateWorkbench.load();if(activeWorkbench==='conversaciones'){showInboxSource();messenger?.enter();}else messenger?.reset();
 if(activeWorkbench==='pipeline-freelance'&&user&&workspace&&!$('recruiter-nav').hidden)void freelancePipeline?.load();
 if(activeWorkbench==='reportes')void gcCampaign?.load();else gcCampaign?.reset();
 gcLegacyWork?.enter();
 if(activeWorkbench==='inicio')dashboard?.open();else dashboard?.leave();
 if(['inicio','thay'].includes(activeWorkbench))refreshWebAttention();
 andyBubble?.sync();
 if(['inicio','candidatos','agenda'].includes(activeWorkbench))void thayIntake?.enter();else thayIntake?.reset();
 if(activeWorkbench==='candidatos')commonThayReview?.enter();else commonThayReview?.reset();
 if(activeWorkbench==='agenda'&&user&&workspace&&!$('recruiter-nav').hidden){void agendaReminders?.refresh();if(!calendarVisible)toggleCalendar();else{void agendaOverview?.enter();void loadCalendar();}}else{agendaOverview?.reset();agendaReminders?.reset();}
 if(activeWorkbench==='vacantes'){void vacancyCenter?.enter();void gcCatalogAdmin?.enter();}else{vacancyCenter?.reset();vacancyEditor?.reset();gcCatalogAdmin?.reset();}
 syncOperationsShell();
}
function showWorkbench(area,activate=false,focus=false){
 if(!user||!workspace||$('recruiter-nav').hidden||!opsAllowed(area))return;
 if($('supervisor-team').getAttribute('aria-pressed')==='true')$('supervisor-personal').click();
 const hash='#'+area;
 if(location.hash!==hash)window.history.pushState(null,'',hash);
 syncWorkbench();
 if(activate){
  if(area==='agenda'&&!calendarVisible)$('calendar-open').click();
  if(area==='seguimientos'&&!followVisible)$('follow-open').click();
  if(area==='reportes'&&!kpiVisible)$('kpi-open').click();
  if(area==='thay')void readThay();
 }
 if(focus){
  const target=document.querySelector('[data-work-area="'+area+'"]');
  const heading=target?.querySelector('h2');
  window.scrollTo(0,0);
  heading?.setAttribute('tabindex','-1');heading?.focus({preventScroll:true});
 }
}
window.addEventListener('hashchange',syncWorkbench);
window.addEventListener('popstate',syncWorkbench);
document.addEventListener('click',e=>{
 const a=e.target.closest?.('.workbench a[href^="#"],#mobile-more a[href^="#"]');
 if(!a||e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.altKey||e.shiftKey)return;
 const area=a.getAttribute('href').slice(1);
 if(!workbenchAreas.has(area))return;
 e.preventDefault();showWorkbench(area,true,true);if(area==='candidatos'&&a.textContent.trim()==='Registrar candidato')candidateWorkbench.registration(true);
});
syncWorkbench();
function addVacancyFilters(){
 const labels=[...new Set(rows.map(x=>x.vacancy_label).filter(v=>typeof v==='string'&&v))].sort((a,b)=>a.localeCompare(b,'es-MX'));
 for(const label of labels)$('executive-vacancy').add(new Option(label,label));
}
function render(){
 const body=$('applications'),opened=new Set(Array.from(body.querySelectorAll('tr:has(details[open])')).map(tr=>tr.dataset.application));body.replaceChildren();const canon=candidateWorkbench.canon,f=canon($('search').value),stage=$('executive-stage').value,vacancy=$('executive-vacancy').value;
 const matching=rows.filter(x=>(!vacancyFocus||vacancyFocus.ids.has(x.id))&&(!stage||x.stage===stage)&&(!vacancy||x.vacancy_label===vacancy)&&canon(x.full_name+' '+x.vacancy_label).includes(f));
 const page=candidateWorkbench.list(rows,matching,[f,stage,vacancy,vacancyFocus?.id??''].join('|')),visible=page.rows;
 const filterLabel=$('candidate-filter-label');if(filterLabel)filterLabel.textContent='Filtros'+(stage||vacancy?' · '+(Number(!!stage)+Number(!!vacancy)):'');
 $('list-info').textContent=vacancyFocus?page.total+' resultados cargados de '+vacancyFocus.total+' vinculados a esta vacante.':page.total+' '+(page.total===1?'resultado':'resultados')+' · '+rows.length+' de '+executiveTotal+' postulaciones asignadas.';
 for(const r of visible){
  const tr=document.createElement('tr'),priority=candidateWorkbench.describe(r);tr.dataset.priority=priority.k;tr.dataset.application=r.id;
  const who=td(tr,r.full_name);who.className='candidate-name';const vacancyCell=td(tr,r.vacancy_label);vacancyCell.dataset.label='Vacante';
  const stageCell=td(tr,labels[r.stage]||'—');stageCell.className='candidate-badge';stageCell.dataset.stage=r.stage;
  const action=td(tr,'');action.className='candidate-next';const heading=document.createElement('strong');heading.textContent=priority.heading;action.append(heading);const qualityStatus=document.createElement('span');qualityStatus.className='candidate-quality-status';qualityStatus.textContent=candidateWorkbench.qualityLabel?.(r)||'Calidad sin verificar';action.append(qualityStatus);if(window.cl360CandidateTracker){const progress=document.createElement('div');window.cl360CandidateTracker.renderCompact(progress,window.cl360CandidateTracker.compact(r));action.append(progress);queueMicrotask(()=>{if(activeWorkbench==='candidatos')void window.cl360CandidateTracker.loadCompact(progress,{application:r,context:()=>({user,workspace,area:activeWorkbench}),rpc:(name,args)=>client.rpc(name,args),visible:()=>!$('content').hidden&&!$('recruiter-nav').hidden});});}for(const [label,text] of priority.items){const line=document.createElement('span');line.textContent=label+': '+text;action.append(line);}
  const actions=td(tr,'');actions.className='candidate-actions';btn(actions,['stale','gap'].includes(priority.k)?'Programar seguimiento':'Seguimiento',()=>void openFollowups(r));actions.lastElementChild.setAttribute('aria-label','Actividad y seguimiento');
  const detail=document.createElement('details'),summary=document.createElement('summary');summary.textContent='Ver expediente';detail.open=opened.has(r.id);summary.setAttribute('aria-expanded',String(detail.open));detail.ontoggle=()=>summary.setAttribute('aria-expanded',String(detail.open));detail.append(summary);
  const meta=document.createElement('div');meta.className='candidate-details';const number=document.createElement('p');number.textContent='Teléfono: '+(r.phone||'Sin teléfono registrado');const last=document.createElement('p');last.textContent='Última actividad registrada: '+priority.activity;meta.append(number,last);const qualityPanel=document.createElement('section');qualityPanel.className='candidate-quality-review';qualityPanel.setAttribute('aria-label','Control de calidad de entrega');meta.append(qualityPanel);candidateWorkbench.mountQuality?.(qualityPanel,r,()=>detail.open&&activeWorkbench==='candidatos'&&!$('content').hidden&&!$('recruiter-nav').hidden);
  const allowed=next[r.stage]||[];if(allowed.length){const select=document.createElement('select');select.setAttribute('aria-label','Nueva etapa de '+r.full_name);select.disabled=busy;for(const st of allowed){const o=document.createElement('option');o.value=st;o.textContent=labels[st];select.append(o);}meta.append(select);btn(meta,'Cambiar etapa',()=>{if(['hired','closed'].includes(select.value)&&!confirm('¿Confirmas el cambio a '+labels[select.value]+'?'))return;void mutate('cl360_saas_advance_application',{p_application:r.id,p_version:r.version,p_stage:select.value},false);});}
  btn(meta,'Historial',()=>{void history(r);$('history').scrollIntoView({block:'nearest'});});btn(meta,'Entrevistas',()=>{void openInterviews(r);$('interview-panel').scrollIntoView({block:'nearest'});});detail.append(meta);actions.append(detail);body.append(tr);
  if(window.cl360CandidateTracker){
   const tracker=document.createElement('section');tracker.className='cl360-tracker';tracker.hidden=true;tracker.setAttribute('aria-label','Seguimiento de la postulación');meta.prepend(tracker);
   let trackerOpen=false;
   const refreshTracker=()=>{summary.setAttribute('aria-expanded',String(detail.open));tracker.hidden=!detail.open;if(detail.open===trackerOpen)return;trackerOpen=detail.open;
    if(detail.open)void window.cl360CandidateTracker.load(tracker,{application:r,context:()=>({user,workspace,area:activeWorkbench}),rpc:(name,args)=>client.rpc(name,args),visible:()=>detail.open&&!$('content').hidden&&!$('recruiter-nav').hidden});
    else window.cl360CandidateTracker.clear(tracker);
   };detail.ontoggle=refreshTracker;if(detail.open)refreshTracker();
  }
 }
 if(!body.children.length){const tr=document.createElement('tr');td(tr,'No hay postulaciones que coincidan.').colSpan=5;body.append(tr);}
 $('create-form').querySelector('button').disabled=busy||!vacancies.length;
}
async function verifyLegacyOperations(n,ws,uid){
 const bridge=$("legacy-operations-bridge");if(!bridge)return;bridge.hidden=true;
 if(!recruiterEntry||ws!==recruiterEntry.GC||workspaceRoles.get(ws)!=="recruiter")return;
 try{
  const {data:identity,error:identityError}=await client.auth.getUser();if(identityError||identity?.user?.id!==uid||n!==seq||ws!==workspace||uid!==user)return;
  const {data:member,error}=await client.from("workspace_members").select("role,status").eq("workspace_id",recruiterEntry.LEGACY).eq("user_id",uid).eq("status","active").maybeSingle();
  if(n!==seq||ws!==workspace||uid!==user||error)return;
  bridge.hidden=!recruiterEntry.historyAllowed({workspace:ws,role:workspaceRoles.get(ws),member});
 }catch{/* Historical link stays hidden when identity/membership cannot be verified. */}
}
async function snapshot(){const n=++seq,ws=workspace,uid=user,priorThay=$('thay-vacancy').value;clear();if(!ws||!uid)return;msg('Consultando postulaciones…');try{const [{data,error},catalog,shared]=await Promise.all([client.rpc('cl360_saas_recruiter_snapshot',{p_workspace:ws}),client.rpc('cl360_saas_my_vacancies',{p_workspace:ws}),Promise.resolve().then(()=>client.rpc('cl360_saas_messenger_shared_scope',{p_workspace:ws})).catch(()=>null)]);if(n!==seq||ws!==workspace||uid!==user)return;if(error||!data||data.workspace_id!==ws||!Array.isArray(data.applications)||!Number.isSafeInteger(data.total)||data.total<0||data.applications.length>data.total||!data.counts||!Object.values(data.counts).every(x=>Number.isSafeInteger(x)&&x>=0)||catalog.error||!Array.isArray(catalog.data))throw Error();sharedMessenger=window.cl360SharedMessenger?.resolve(shared,{user:uid,workspace:ws,role:workspaceRoles.get(ws)},workspaceRoles)??null;showInboxSource();vacancies=catalog.data;for(const v of vacancies){const o=document.createElement('option');o.value=v.id;o.textContent=v.code+' · '+v.title+' · '+v.location;$('vacancy').append(o);}$('vacancy-info').textContent=vacancies.length?'':'No tienes vacantes activas asignadas. Solicita una asignación a tu administrador.';rows=data.applications;executiveTotal=data.total;addVacancyFilters();stats(data);renderWorkbench();if(vacancies.some(v=>v.id===priorThay))$('thay-vacancy').value=priorThay;$('content').hidden=false;$('recruiter-nav').hidden=false;syncWorkbench();toolbar.activate(data);void recruiterPush?.sync();void privacyAdmin?.probe();void readWorkbenchToday(n,ws,uid,data);if(activeWorkbench==='thay')void readThay();render();if(workspaceRoles.get(ws)==='supervisor')supervisor.enable();msg('Información autorizada actualizada.');void verifyLegacyOperations(n,ws,uid);void weeklyHireGoal?.load();if(activeWorkbench!=='pipeline-freelance')void freelancePipeline?.load();}catch{if(n===seq){executivePrevious=null;kpiPrevious=null;clear();msg('No se pudo verificar tu acceso o cargar las postulaciones.',true);}}}
async function spaces(uid){const n=++seq,prior=workspace;workspace=null;clear();$('workspace').replaceChildren();msg('Consultando espacios…');try{const {data,error}=await client.rpc('cl360_saas_my_workspaces');if(n!==seq||uid!==user)return;if(error||!Array.isArray(data))throw Error();const allowed=data.filter(x=>x.role==='recruiter'||x.role==='supervisor');workspaceRoles=new Map(allowed.map(x=>[x.id,x.role]));for(const x of allowed){const o=document.createElement('option');o.value=x.id;o.textContent=x.organization+' · '+x.name;o.dataset.organization=x.organization;o.dataset.spaceName=x.name;$('workspace').append(o);}if(!allowed.length){resetForm();msg('No tienes un espacio activo como reclutador CL360.');return;}workspace=recruiterEntry?.selectWorkspace(allowed,prior,new URLSearchParams(location.search).get("workspace"))??(allowed.some(x=>x.id===prior)?prior:allowed[0].id);if(prior!==workspace)resetForm();$('workspace').value=workspace;await snapshot();}catch{if(n===seq){executivePrevious=null;kpiPrevious=null;clear();resetForm();msg('Servicio no disponible o acceso no verificado.',true);}}}
function session(s){const uid=s?.user?.id;if(!uid){resetAuth();msg('Inicia sesión con tu cuenta autorizada.');return;}if(uid===user)return;resetAuth();user=uid;$('login').hidden=true;$('logout').hidden=false;$('app').hidden=false;void spaces(uid);}
async function history(r){const n=++hseq,ws=workspace,uid=user;$('history-name').textContent=r.full_name;$('events').replaceChildren();$('history').hidden=false;try{const {data,error}=await client.rpc('cl360_saas_application_history',{p_workspace:ws,p_application:r.id});if(n!==hseq||ws!==workspace||uid!==user)return;if(error||!Array.isArray(data))throw Error();for(const e of data){const li=document.createElement('li');li.textContent=(e.before_stage?labels[e.before_stage]+' → ':'Alta · ')+labels[e.after_stage]+' · '+new Date(e.occurred_at).toLocaleString('es-MX');$('events').append(li);}if(!data.length){const li=document.createElement('li');li.textContent='Sin registros visibles.';$('events').append(li);}}catch{if(n===hseq){hideHistory();msg('No se pudo consultar el historial.',true);}}}
const interviewLabels={scheduled:'Programada',confirmed:'Confirmada (registro manual)',attended:'Asistió',no_show:'No asistió',cancelled:'Cancelada'};
const interviewModes={in_person:'Presencial',phone:'Telefónica',video:'Videollamada'};
const interviewActions={schedule:'Programación',reschedule:'Reprogramación',confirm:'Confirmación',attend:'Asistencia',no_show:'Inasistencia',cancel:'Cancelación'};
let interviewSeq=0,interviewApp=null,interviewBusy=false,interviewPending=null,interviewEdit=null;
agendaOffers=window.cl360AgendaOffers?.mount(()=>({user,workspace}),(name,args)=>client.rpc(name,args),()=>{if(interviewApp)void readInterviews(interviewApp,interviewSeq);if(calendarVisible){void loadCalendar();void agendaOverview?.refresh();void agendaReminders?.refresh();}});
agendaReminders=window.cl360AgendaOffers?.mountReminders($('agenda-summary'),()=>({user,workspace,active:activeWorkbench==='agenda'&&!$('content').hidden&&!$('recruiter-nav').hidden}),(name,args)=>client.rpc(name,args),r=>void openInterviews({id:r.application_id,full_name:r.full_name,stage:r.stage}));
const interviewMessage=(t,e=false)=>{$('interview-status').textContent=t;$('interview-status').classList.toggle('error',e);};
const interviewDate=v=>{const d=new Date(v);return Number.isNaN(d.getTime())?'Fecha no verificada':d.toLocaleString('es-MX',{dateStyle:'medium',timeStyle:'short'});};
function localInput(v){const d=new Date(v);if(Number.isNaN(d.getTime()))return '';const local=new Date(d.getTime()-d.getTimezoneOffset()*60000);return local.toISOString().slice(0,16);}
function validLocal(v){if(!v)return null;const d=new Date(v);return Number.isNaN(d.getTime())||localInput(d)!==v?null:d.toISOString();}
function resetInterviewForm(){interviewEdit=null;$('interview-form').reset();$('interview-form-title').textContent='Nueva entrevista';$('interview-save').textContent='Programar entrevista';$('interview-reset').hidden=true;}
function hideInterviews(){agendaOffers?.reset();interviewSeq++;interviewApp=null;interviewBusy=false;interviewPending=null;resetInterviewForm();$('interview-panel').hidden=true;$('interview-form').hidden=true;$('interview-list').replaceChildren();$('interview-events').replaceChildren();$('interview-name').textContent='';$('interview-coverage').textContent='';interviewMessage('');}
function editInterview(r){if(interviewBusy||!interviewApp)return;interviewEdit=r;$('interview-form-title').textContent='Reprogramar entrevista';$('interview-save').textContent='Guardar nueva fecha';$('interview-reset').hidden=false;$('interview-start').value=localInput(r.starts_at);$('interview-end').value=localInput(r.ends_at);$('interview-mode').value=r.mode;$('interview-location').value=r.location||'';$('interview-form').scrollIntoView({block:'nearest'});}
function interviewButton(parent,label,fn,disabled=false){const b=document.createElement('button');b.type='button';b.textContent=label;b.disabled=interviewBusy||disabled;b.addEventListener('click',fn);parent.append(b);}
function interviewControls(disabled){for(const el of $('interview-panel').querySelectorAll('button,input,select'))if(el.id!=='interview-close')el.disabled=disabled;}
function renderInterviews(data){const list=$('interview-list'),events=$('interview-events');list.replaceChildren();events.replaceChildren();$('interview-coverage').textContent='Mostrando '+data.interviews.length+' de '+data.total+' entrevistas y '+data.events.length+' de '+data.event_total+' eventos.';
const terminal=['hired','closed'].includes(interviewApp.stage);
for(const r of data.interviews){const a=document.createElement('article');a.className='interview-card';a.dataset.status=r.status;const head=document.createElement('header'),when=document.createElement('strong'),badge=document.createElement('span');when.textContent=interviewDate(r.starts_at)+' — '+interviewDate(r.ends_at);badge.className='badge';badge.textContent=interviewLabels[r.status]||'Estado no verificado';head.append(when,badge);const detail=document.createElement('p');detail.textContent=(interviewModes[r.mode]||'Modalidad no verificada')+(r.location?' · '+r.location:'');a.append(head,detail);if(['scheduled','confirmed'].includes(r.status)){const actions=document.createElement('div');actions.className='interview-actions';const now=Date.now(),start=Date.parse(r.starts_at),end=Date.parse(r.ends_at);
 if(r.status==='scheduled'&&!terminal&&start>now)interviewButton(actions,'Confirmar cita',()=>void interviewCommand('confirm',r));
 if(!terminal){interviewButton(actions,'Reprogramar',()=>editInterview(r));if(agendaOffers)interviewButton(actions,'Proponer nueva fecha',()=>agendaOffers.setTarget(r));}
 if(start<=now)interviewButton(actions,'Asistió',()=>{if(confirm('¿Confirmas que la persona asistió?'))void interviewCommand('attend',r);});
 if(end<=now)interviewButton(actions,'No asistió',()=>{if(confirm('¿Confirmas la inasistencia?'))void interviewCommand('no_show',r);});
 interviewButton(actions,'Cancelar cita',()=>{if(confirm('¿Cancelar esta entrevista? Se conservará el historial.'))void interviewCommand('cancel',r);});a.append(actions);}
 list.append(a);}
if(!data.interviews.length){const p=document.createElement('p');p.textContent='No hay entrevistas registradas para esta postulación.';list.append(p);}
for(const e of data.events){const li=document.createElement('li');const b=e.before_state,a=e.after_state;li.textContent=(interviewActions[e.action]||'Evento')+' · '+interviewDate(e.occurred_at)+' · '+(b?interviewDate(b.starts_at)+' / '+(interviewLabels[b.status]||'—')+' → ':'')+interviewDate(a.starts_at)+' / '+(interviewLabels[a.status]||'—');events.append(li);}
if(!data.events.length){const li=document.createElement('li');li.textContent='Sin eventos registrados.';events.append(li);}
$('interview-form').hidden=terminal;}
async function readInterviews(app,n){const ws=workspace,uid=user;try{const {data,error}=await client.rpc('cl360_saas_interview_history',{p_workspace:ws,p_application:app.id});if(n!==interviewSeq||ws!==workspace||uid!==user||interviewApp?.id!==app.id)return false;
 if(error||!data||data.workspace_id!==ws||data.application_id!==app.id||!Array.isArray(data.interviews)||!Array.isArray(data.events)||!Number.isSafeInteger(data.total)||!Number.isSafeInteger(data.event_total))throw Error();
 renderInterviews(data);return true;}catch{if(n===interviewSeq){$('interview-list').replaceChildren();$('interview-events').replaceChildren();$('interview-form').hidden=true;interviewMessage('No se pudo consultar la agenda autorizada.',true);}return false;}}
async function openInterviews(app){hideInterviews();const inAgenda=activeWorkbench==='agenda';if(!inAgenda)showWorkbench('candidatos');$(inAgenda?'agenda-interview-host':'candidate-interview-host').append($('interview-panel'));interviewApp=app;const n=interviewSeq;$('interview-name').textContent=app.full_name;$('interview-panel').hidden=false;$('interview-timezone').textContent='Hora local de este dispositivo: '+Intl.DateTimeFormat().resolvedOptions().timeZone;interviewMessage('Consultando entrevistas…');if(await readInterviews(app,n)){interviewMessage('Entrevistas autorizadas actualizadas.');agendaOffers?.open(app,$('interview-panel'));}}
async function interviewCommand(action,r=null,dates=null){
 if(interviewBusy||!workspace||!user||!interviewApp)return;
 const app=interviewApp,n=interviewSeq,ws=workspace,uid=user;
 const payload={p_workspace:ws,p_application:app.id,p_action:action,p_interview:r?.id??null,p_version:r?.version??null,
 p_starts_at:dates?.start??null,p_ends_at:dates?.end??null,p_mode:dates?.mode??null,p_location:dates?.location??null};
 const key=JSON.stringify(payload);if(!interviewPending||interviewPending.key!==key)interviewPending={key,id:crypto.randomUUID()};
 interviewBusy=true;interviewControls(true);interviewMessage('Registrando cambio…');let ok=false;
 try{const {data,error}=await client.rpc('cl360_saas_interview_command',{...payload,p_request:interviewPending.id});ok=!error&&!!data?.id;}catch{}
 if(n!==interviewSeq||ws!==workspace||uid!==user||interviewApp?.id!==app.id)return;
 interviewBusy=false;if(ok){interviewPending=null;resetInterviewForm();}const refreshed=await readInterviews(app,n);
 if(n===interviewSeq&&refreshed){void agendaOffers?.refresh();void agendaReminders?.refresh();interviewControls(false);interviewMessage(ok?'Cambio registrado.':'El cambio no se confirmó. Revisa el historial antes de reintentar.',!ok);if(andyOpen)void loadAndyReminders();if(kpiVisible)void loadKpis();if(calendarVisible){void loadCalendar();void agendaOverview?.refresh();}if(followVisible&&followApp?.id===app.id)void loadFollowups();}
}
$('interview-form').addEventListener('submit',e=>{e.preventDefault();const start=validLocal($('interview-start').value),end=validLocal($('interview-end').value);if(!start||!end||Date.parse(end)<=Date.parse(start)){interviewMessage('Revisa las fechas de inicio y fin.',true);return;}void interviewCommand(interviewEdit?'reschedule':'schedule',interviewEdit,{start,end,mode:$('interview-mode').value,location:$('interview-location').value.trim()||null});});
$('interview-close').addEventListener('click',hideInterviews);$('interview-reset').addEventListener('click',resetInterviewForm);
// Date math uses local civil days, not fixed 24-hour UTC increments (DST safe).
let calendarSeq=0,calendarVisible=false,calendarView='week',calendarAnchor=null,calendarPage=1;
const civil=d=>new Date(d.getFullYear(),d.getMonth(),d.getDate());
const addDays=(d,n)=>new Date(d.getFullYear(),d.getMonth(),d.getDate()+n);
const dateKey=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const today=()=>civil(new Date());
function parseCivil(value){if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;const [y,m,d]=value.split('-').map(Number);if(y<2000||y>2100)return null;const date=new Date(y,m-1,d);return dateKey(date)===value?date:null;}
const monday=d=>addDays(d,-((d.getDay()+6)%7));
function calendarRange(){const a=calendarAnchor||today();let start,n;if(calendarView==='day'){start=civil(a);n=1;}else if(calendarView==='week'){start=monday(a);n=7;}else{start=monday(new Date(a.getFullYear(),a.getMonth(),1));n=42;}return {start,until:addDays(start,n),days:Array.from({length:n},(_,i)=>addDays(start,i))};}
function calendarMessage(message,error=false){$('calendar-status').textContent=message;$('calendar-status').classList.toggle('calendar-status-error',error);}
function hideCalendar(){agendaReminders?.reset();agendaOverview?.reset();calendarSeq++;calendarVisible=false;calendarAnchor=null;calendarPage=1;$('calendar-body').hidden=true;$('calendar-open').textContent='Abrir agenda';$('calendar-open').setAttribute('aria-expanded','false');$('calendar-grid').replaceChildren();$('calendar-pagination').hidden=true;$('calendar-page-info').textContent='';$('calendar-range').textContent='';calendarMessage('');}
function shortDate(d){return d.toLocaleDateString('es-MX',{day:'numeric',month:'short',year:'numeric'});}
function drawCalendarHeader(range){const a=calendarAnchor||today();$('calendar-date').value=dateKey(a);$('calendar-zone').textContent='Hora local: '+Intl.DateTimeFormat().resolvedOptions().timeZone;
 $('calendar-range').textContent=calendarView==='month'?a.toLocaleDateString('es-MX',{month:'long',year:'numeric'})+' · incluye días vecinos':calendarView==='day'?a.toLocaleDateString('es-MX',{weekday:'long',day:'numeric',month:'long',year:'numeric'}):shortDate(range.start)+' – '+shortDate(addDays(range.until,-1));
 for(const b of document.querySelectorAll('[data-calendar-view]'))b.setAttribute('aria-pressed',String(b.dataset.calendarView===calendarView));
}
function validCalendarRow(r){return r&&typeof r.id==='string'&&typeof r.application_id==='string'&&typeof r.full_name==='string'&&typeof r.vacancy_label==='string'&&Object.hasOwn(labels,r.stage)&&Object.hasOwn(interviewLabels,r.status)&&Object.hasOwn(interviewModes,r.mode)&&Number.isInteger(r.version)&&r.version>0&&Number.isFinite(Date.parse(r.starts_at))&&Number.isFinite(Date.parse(r.ends_at))&&Date.parse(r.ends_at)>Date.parse(r.starts_at);}
function renderCalendar(data,range,page){const root=$('calendar-grid');root.replaceChildren();root.dataset.view=calendarView;const a=calendarAnchor||today(),t=dateKey(today());
 for(const day of range.days){const nextDay=addDays(day,1),key=dateKey(day);const section=document.createElement('section');section.className='calendar-day';section.dataset.date=key;section.dataset.today=String(key===t);section.dataset.selected=String(key===dateKey(a));section.dataset.outside=String(calendarView==='month'&&day.getMonth()!==a.getMonth());
 const entries=data.interviews.filter(r=>Date.parse(r.starts_at)<nextDay.getTime()&&Date.parse(r.ends_at)>day.getTime());section.dataset.empty=String(!entries.length);
 const h=document.createElement('h4'),b=document.createElement('button');b.type='button';b.className='calendar-day-select';
 const full=document.createElement('span'),compact=document.createElement('span'),weekday=document.createElement('span'),number=document.createElement('strong'),count=document.createElement('small');
 full.className='calendar-day-full';full.textContent=day.toLocaleDateString('es-MX',{weekday:'short',day:'numeric',month:'short'});
 compact.className='calendar-day-compact';compact.setAttribute('aria-hidden','true');weekday.textContent=day.toLocaleDateString('es-MX',{weekday:'short'});number.textContent=day.getDate();count.textContent=entries.length?String(entries.length)+(data.total>data.interviews.length?'+':''):'–';compact.append(weekday,number,count);
 b.append(full,compact);b.setAttribute('aria-label',full.textContent+' · '+entries.length+' '+(entries.length===1?'cita':'citas')+(data.total>data.interviews.length?' en la página cargada':' registradas'));
 if(key===dateKey(a))b.setAttribute('aria-current','date');b.addEventListener('click',()=>{calendarAnchor=day;calendarView='day';calendarPage=1;void loadCalendar();});h.append(b);section.append(h);
 for(const r of entries){const event=document.createElement('button');event.type='button';event.className='calendar-entry';event.dataset.status=r.status;const who=document.createElement('strong'),vac=document.createElement('span'),when=document.createElement('span'),state=document.createElement('span');who.textContent=r.full_name;vac.textContent=r.vacancy_label;
 const f=v=>new Date(v).toLocaleTimeString('es-MX',{hour:'2-digit',minute:'2-digit'});when.textContent=(Date.parse(r.starts_at)<day.getTime()?'← ':f(r.starts_at)+' – ')+(Date.parse(r.ends_at)>nextDay.getTime()?'continúa →':f(r.ends_at));
 state.textContent=interviewLabels[r.status]+' · '+interviewModes[r.mode];event.append(who,when,vac,state);event.setAttribute('aria-label','Ver entrevista: '+r.full_name+', '+interviewDate(r.starts_at));event.addEventListener('click',()=>{void openInterviews({id:r.application_id,full_name:r.full_name,stage:r.stage});$('interview-panel').scrollIntoView({block:'start'});});section.append(event);}
 if(!entries.length){const empty=document.createElement('p');empty.className='calendar-empty';empty.textContent=data.total>data.interviews.length?'Sin citas en esta página.':'Sin citas registradas.';section.append(empty);}root.append(section);}
 const pages=Math.max(1,Math.ceil(data.total/data.page_size));$('calendar-pagination').hidden=pages<2&&page===1;$('calendar-page-info').textContent='Página '+page+' de '+pages+' · '+data.total+' citas en el intervalo';$('calendar-page-prev').disabled=page<=1;$('calendar-page-next').disabled=page>=pages;
 calendarMessage(data.total===0?'Sin entrevistas en el periodo seleccionado.':'Mostrando '+data.interviews.length+' de '+data.total+' entrevistas del periodo. Selecciona una cita para abrir su historial.');agendaOverview?.setPeriod(data,a);
}
async function loadCalendar(){
 if(!calendarVisible||!workspace||!user)return;const n=++calendarSeq,ws=workspace,uid=user,range=calendarRange(),page=calendarPage;
 drawCalendarHeader(range);agendaOverview?.clearPeriod();$('calendar-grid').replaceChildren();$('calendar-pagination').hidden=true;calendarMessage('Consultando agenda autorizada…');
 try{const from=range.start.toISOString(),until=range.until.toISOString();const {data,error}=await client.rpc('cl360_saas_interview_calendar',{p_workspace:ws,p_from:from,p_until:until,p_page:page});
 if(n!==calendarSeq||!calendarVisible||ws!==workspace||uid!==user)return;
 if(error||!data||data.workspace_id!==ws||Date.parse(data.from)!==Date.parse(from)||Date.parse(data.until)!==Date.parse(until)||data.page!==page||data.page_size!==200||!Number.isSafeInteger(data.total)||data.total<0||!Array.isArray(data.interviews)||data.interviews.length>200||data.interviews.length>data.total||!data.interviews.every(r=>validCalendarRow(r)&&Date.parse(r.starts_at)<Date.parse(until)&&Date.parse(r.ends_at)>Date.parse(from))||new Set(data.interviews.map(r=>r.id)).size!==data.interviews.length)throw Error();
 if(page>1&&!data.interviews.length&&data.total){calendarPage=Math.ceil(data.total/200);void loadCalendar();return;}
 renderCalendar(data,range,page);
 }catch{if(n===calendarSeq){agendaOverview?.clearPeriod();$('calendar-grid').replaceChildren();$('calendar-pagination').hidden=true;calendarMessage('No se pudo verificar la agenda. No se muestran datos anteriores.',true);}}
}
function toggleCalendar(){if(calendarVisible){hideCalendar();return;}calendarVisible=true;calendarAnchor=today();calendarPage=1;void agendaOverview?.enter();$('calendar-body').hidden=false;$('calendar-open').textContent='Cerrar agenda';$('calendar-open').setAttribute('aria-expanded','true');void loadCalendar();}
function navigateCalendar(direction){const a=calendarAnchor||today();calendarAnchor=calendarView==='month'?new Date(a.getFullYear(),a.getMonth()+direction,1):addDays(a,direction*(calendarView==='day'?1:7));calendarPage=1;void loadCalendar();}
$('calendar-open').addEventListener('click',toggleCalendar);
for(const b of document.querySelectorAll('[data-calendar-view]'))b.addEventListener('click',()=>{calendarView=b.dataset.calendarView;calendarPage=1;void loadCalendar();});
$('calendar-prev').addEventListener('click',()=>navigateCalendar(-1));$('calendar-next').addEventListener('click',()=>navigateCalendar(1));$('calendar-today').addEventListener('click',()=>{calendarAnchor=today();calendarPage=1;void loadCalendar();});
$('calendar-date').addEventListener('change',()=>{const d=parseCivil($('calendar-date').value);if(!d){calendarMessage('Fecha no válida.',true);return;}calendarAnchor=d;calendarPage=1;void loadCalendar();});
$('calendar-page-prev').addEventListener('click',()=>{if(calendarPage>1){calendarPage--;void loadCalendar();}});$('calendar-page-next').addEventListener('click',()=>{calendarPage++;void loadCalendar();});
const followKinds={call:'Llamada',message:'Mensaje',documents:'Documentos',review:'Revisión',other:'Otro'};
const followLabels={pending:'Pendiente',completed:'Completado',cancelled:'Cancelado'};
const followActions={create:'Creación',reschedule:'Reprogramación',complete:'Finalización',cancel:'Cancelación'};
let followSeq=0,followVisible=false,followApp=null,followPage=1,activityPage=1,followEdit=null,followBusy=false,followPending=null;
function followMessage(t,e=false){$('follow-status').textContent=t;$('follow-status').classList.toggle('error',e);}
function resetFollowForm(){followEdit=null;$('follow-form').reset();$('follow-form-title').textContent='Nuevo seguimiento';$('follow-save').textContent='Crear seguimiento';$('follow-reset').hidden=true;}
function hideFollowups(){followSeq++;followVisible=false;followApp=null;followBusy=false;followPending=null;followPage=activityPage=1;resetFollowForm();$('follow-body').hidden=true;$('follow-open').textContent='Abrir seguimientos';$('follow-open').setAttribute('aria-expanded','false');$('follow-counts').replaceChildren();$('follow-list').replaceChildren();$('activity-list').replaceChildren();$('follow-pages').hidden=true;$('activity-pages').hidden=true;$('candidate-activity').hidden=true;$('follow-form').hidden=true;followMessage('');}
function setFollowContext(app){followApp=app;followPage=activityPage=1;resetFollowForm();$('follow-context').textContent=app?app.full_name:'Todas mis postulaciones';$('follow-all').hidden=!app;$('follow-filter').value=app?'all':'pending';$('follow-zone').textContent='Hora local: '+Intl.DateTimeFormat().resolvedOptions().timeZone;}
async function openFollowups(app=null){if(activeWorkbench!=='seguimientos')showWorkbench('seguimientos');hideFollowups();followVisible=true;setFollowContext(app);$('follow-body').hidden=false;$('follow-open').textContent='Cerrar seguimientos';$('follow-open').setAttribute('aria-expanded','true');await loadFollowups();if(app&&followVisible&&followApp?.id===app.id)$('follow-body').scrollIntoView({block:'nearest'});}
function followButton(parent,label,fn){const b=document.createElement('button');b.type='button';b.textContent=label;b.disabled=followBusy;b.addEventListener('click',fn);parent.append(b);}
function editFollowup(r){if(followBusy||!followApp)return;followEdit=r;$('follow-form-title').textContent='Reprogramar seguimiento';$('follow-save').textContent='Guardar cambio';$('follow-reset').hidden=false;$('follow-kind').value=r.kind;$('follow-due').value=localInput(r.due_at);$('follow-note').value=r.note||'';$('follow-form').scrollIntoView({block:'nearest'});}
function followValid(r){return r&&typeof r.id==='string'&&typeof r.application_id==='string'&&typeof r.full_name==='string'&&typeof r.vacancy_label==='string'&&Object.hasOwn(labels,r.stage)&&Object.hasOwn(followKinds,r.kind)&&Object.hasOwn(followLabels,r.status)&&Number.isInteger(r.version)&&r.version>0&&Number.isFinite(Date.parse(r.due_at))&&typeof r.overdue==='boolean'&&(r.note===null||typeof r.note==='string');}
function validCounts(c){return c&&['pending','overdue','completed','cancelled'].every(k=>Number.isSafeInteger(c[k])&&c[k]>=0)&&c.overdue<=c.pending;}
function renderFollowups(data){
 const root=$('follow-list'),counts=$('follow-counts');root.replaceChildren();counts.replaceChildren();
 for(const [label,key] of [['Pendientes (incluye vencidos)','pending'],['Vencidos','overdue'],['Completados','completed'],['Cancelados','cancelled']]){const a=document.createElement('article'),s=document.createElement('span'),v=document.createElement('strong');s.textContent=label;v.textContent=String(data.counts[key]);a.append(s,v);counts.append(a);}
 for(const r of data.followups){const card=document.createElement('article');card.className='follow-card';card.dataset.overdue=String(r.overdue);const head=document.createElement('div'),title=document.createElement('h4'),badge=document.createElement('span');head.className='follow-head';title.textContent=r.full_name+' · '+followKinds[r.kind];badge.className='badge';badge.textContent=r.overdue?'Vencido':followLabels[r.status];head.append(title,badge);const description=document.createElement('p');description.textContent=r.vacancy_label+' · '+interviewDate(r.due_at);card.append(head,description);if(r.note){const note=document.createElement('p');note.textContent=r.note;card.append(note);}
 const actions=document.createElement('div');actions.className='interview-actions';if(!followApp)followButton(actions,'Abrir candidato',()=>void openFollowups({id:r.application_id,full_name:r.full_name,stage:r.stage}));if(r.status==='pending'){if(followApp&&!['hired','closed'].includes(r.stage))followButton(actions,'Reprogramar tarea',()=>editFollowup(r));followButton(actions,'Completar tarea',()=>{if(confirm('¿Confirmas que realizaste esta tarea interna?'))void followCommand('complete',r);});followButton(actions,'Cancelar tarea',()=>{if(confirm('¿Cancelar seguimiento? Se conserva el historial.'))void followCommand('cancel',r);});}card.append(actions);root.append(card);}
 if(!data.followups.length){const p=document.createElement('p');p.textContent='Sin seguimientos en este filtro.';root.append(p);}
 const pages=Math.max(1,Math.ceil(data.total/200));$('follow-pages').hidden=pages<2&&followPage===1;$('follow-page-info').textContent='Página '+followPage+' de '+pages+' · '+data.total+' tareas';$('follow-prev').disabled=followPage<=1;$('follow-next').disabled=followPage>=pages;
 $('follow-form').hidden=!followApp||['hired','closed'].includes(followApp.stage);
 followMessage('Mostrando '+data.followups.length+' de '+data.total+' tareas. Corte servidor: '+interviewDate(data.as_of)+'.');
}
function activityLabel(e){if(e.source==='application')return 'Etapa · '+(e.before_state?.status?labels[e.before_state.status]+' → ':'Alta → ')+(labels[e.after_state?.status]||'Estado no verificado');
 if(e.source==='interview')return 'Entrevista · '+(interviewActions[e.action]||'Evento')+' · '+(e.before_state?.starts_at?interviewDate(e.before_state.starts_at)+' → ':'')+interviewDate(e.after_state?.starts_at)+' · '+(interviewLabels[e.after_state?.status]||'—');
 if(e.source==='followup')return 'Seguimiento · '+(followActions[e.action]||'Evento')+' · '+(followKinds[e.after_state?.kind]||'—')+' · '+(e.before_state?.due_at?interviewDate(e.before_state.due_at)+' → ':'')+interviewDate(e.after_state?.due_at)+' · '+(followLabels[e.after_state?.status]||'—');
 return 'Reasignación de postulación registrada';}
function renderActivity(data){const root=$('activity-list');root.replaceChildren();for(const e of data.events){const li=document.createElement('li');li.textContent=interviewDate(e.occurred_at)+' · '+e.vacancy_label+' · '+activityLabel(e);root.append(li);}if(!data.events.length){const li=document.createElement('li');li.textContent='Sin actividad registrada.';root.append(li);}
 const pages=Math.max(1,Math.ceil(data.total/200));$('activity-pages').hidden=pages<2&&activityPage===1;$('activity-page-info').textContent='Página '+activityPage+' de '+pages+' · '+data.total+' eventos';$('activity-prev').disabled=activityPage<=1;$('activity-next').disabled=activityPage>=pages;$('candidate-activity').hidden=false;}
async function loadFollowups(){
 if(!followVisible||!workspace||!user)return;const n=++followSeq,ws=workspace,uid=user,app=followApp,filter=$('follow-filter').value,pg=followPage,ap=activityPage;
 $('follow-list').replaceChildren();$('follow-counts').replaceChildren();$('activity-list').replaceChildren();$('follow-pages').hidden=true;$('activity-pages').hidden=true;$('candidate-activity').hidden=true;$('follow-form').hidden=true;
 followMessage('Consultando tareas autorizadas…');
 try{const [snapshot,timeline]=await Promise.all([client.rpc('cl360_saas_followup_snapshot',{p_workspace:ws,p_filter:filter,p_page:pg,p_application:app?.id??null}),app?client.rpc('cl360_saas_candidate_timeline',{p_workspace:ws,p_application:app.id,p_page:ap}):Promise.resolve(null)]);
 if(n!==followSeq||!followVisible||workspace!==ws||user!==uid)return;
 const d=snapshot.data;if(snapshot.error||!d||d.workspace_id!==ws||d.application_id!==(app?.id??null)||d.filter!==filter||d.page!==pg||d.page_size!==200||!Number.isSafeInteger(d.total)||d.total<0||!validCounts(d.counts)||!Number.isFinite(Date.parse(d.as_of))||!Array.isArray(d.followups)||d.followups.length>200||d.followups.length>d.total||!d.followups.every(r=>followValid(r)&&(!app||r.application_id===app.id))||new Set(d.followups.map(r=>r.id)).size!==d.followups.length)throw Error();
 if(pg>1&&!d.followups.length&&d.total){followPage=Math.ceil(d.total/200);void loadFollowups();return;}
 renderFollowups(d);
 if(app){const t=timeline?.data;if(timeline?.error||!t||t.workspace_id!==ws||t.application_id!==app.id||t.page!==ap||t.page_size!==200||!Number.isSafeInteger(t.total)||t.total<0||!Array.isArray(t.events)||t.events.length>200||t.events.length>t.total||!t.events.every(e=>e&&typeof e.vacancy_label==='string'&&Number.isFinite(Date.parse(e.occurred_at))&&['application','assignment','interview','followup'].includes(e.source)))throw Error();
 if(ap>1&&!t.events.length&&t.total){activityPage=Math.ceil(t.total/200);void loadFollowups();return;}renderActivity(t);}
 }catch{if(n===followSeq){$('follow-list').replaceChildren();$('follow-counts').replaceChildren();$('activity-list').replaceChildren();$('follow-pages').hidden=true;$('candidate-activity').hidden=true;$('follow-form').hidden=true;followMessage('No se pudo verificar el acceso o cargar seguimientos. No se muestran datos anteriores.',true);}}
}
async function followCommand(action,r=null,dates=null){
 if(followBusy||!followVisible||!workspace||!user)return;const application=r?.application_id??followApp?.id;if(!application)return;
 const ws=workspace,uid=user,n=followSeq,payload={p_workspace:ws,p_application:application,p_action:action,p_followup:r?.id??null,p_version:r?.version??null,p_due_at:dates?.due??null,p_kind:dates?.kind??null,p_note:dates?.note??null};
 const key=JSON.stringify(payload);if(!followPending||followPending.key!==key)followPending={key,id:crypto.randomUUID()};
 followBusy=true;for(const el of $('follow-body').querySelectorAll('button,input,select'))el.disabled=true;followMessage('Registrando tarea…');let ok=false;
 try{const {data,error}=await client.rpc('cl360_saas_followup_command',{...payload,p_request:followPending.id});ok=!error&&!!data?.id;}catch{}
 if(n!==followSeq||workspace!==ws||user!==uid)return;
 followBusy=false;for(const el of $('follow-body').querySelectorAll('button,input,select'))el.disabled=false;if(ok){followPending=null;resetFollowForm();}
 if(andyOpen)void loadAndyReminders();if(kpiVisible)void loadKpis();const expected=followSeq+1;await loadFollowups();if(!ok&&followSeq===expected&&!$('follow-status').classList.contains('error'))followMessage('No se confirmó la acción. Revisa el historial antes de reintentar.',true);
}
$('follow-open').addEventListener('click',()=>followVisible?hideFollowups():void openFollowups());
$('follow-all').addEventListener('click',()=>void openFollowups());
$('follow-filter').addEventListener('change',()=>{followPage=1;void loadFollowups();});
$('follow-prev').addEventListener('click',()=>{if(followPage>1){followPage--;void loadFollowups();}});$('follow-next').addEventListener('click',()=>{followPage++;void loadFollowups();});
$('activity-prev').addEventListener('click',()=>{if(activityPage>1){activityPage--;void loadFollowups();}});$('activity-next').addEventListener('click',()=>{activityPage++;void loadFollowups();});
$('follow-reset').addEventListener('click',resetFollowForm);$('follow-form').addEventListener('submit',e=>{e.preventDefault();const due=validLocal($('follow-due').value);if(!due){followMessage('Revisa la fecha y hora.',true);return;}void followCommand(followEdit?'reschedule':'create',followEdit,{due,kind:$('follow-kind').value,note:$('follow-note').value.trim()||null});});

let kpiSeq=0,kpiVisible=false;
const kpiLabels={applications:{applications_created:'Postulaciones registradas',hires:'Contrataciones registradas'},interviews:{scheduled:'Entrevistas programadas',rescheduled:'Reprogramaciones',confirmed:'Confirmaciones',attended:'Asistencias',no_show:'Inasistencias',cancelled:'Cancelaciones de citas'},followups:{completed:'Seguimientos completados',cancelled:'Seguimientos cancelados'},current:{open_interviews_in_period:'Citas abiertas en el periodo',pending_followups:'Seguimientos pendientes ahora',overdue_followups:'Seguimientos vencidos ahora'}};
function hideKpis(){kpiSeq++;kpiVisible=false;$('kpi-body').hidden=true;$('kpi-open').setAttribute('aria-expanded','false');$('kpi-open').textContent='Abrir indicadores';$('kpi-results').replaceChildren();$('kpi-current').replaceChildren();$('kpi-status').textContent='';$('kpi-period').value='month';$('kpi-date').value='';}
function kpiCard(root,label,value,changed=false){const card=document.createElement('article'),title=document.createElement('span'),number=document.createElement('strong');title.textContent=label;number.textContent=String(value);if(changed)card.classList.add('executive-changed');card.append(title,number);root.append(card);}
async function loadKpis(){
 if(!kpiVisible||!workspace||!user)return;
 const n=++kpiSeq,ws=workspace,uid=user,anchor=$('kpi-date').value,period=$('kpi-period').value,zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
 const status=$('kpi-status'),results=$('kpi-results'),current=$('kpi-current');results.replaceChildren();current.replaceChildren();status.textContent='Consultando registros…';
 try{
 if(!parseCivil(anchor)||!zone||!['day','week','month'].includes(period))throw Error();
 const {data:d,error}=await client.rpc('cl360_saas_recruiter_kpis',{p_workspace:ws,p_anchor:anchor,p_period:period,p_zone:zone});
 if(n!==kpiSeq||ws!==workspace||uid!==user)return;
 const count=v=>Number.isSafeInteger(v)&&v>=0;
 const start=parseCivil(d?.start_date||''),end=parseCivil(d?.end_date_exclusive||'');
 if(error||!d||d.workspace_id!==ws||d.recruiter_id!==uid||d.anchor!==anchor||d.period!==period||d.zone!==zone||d.source!=='saas_recorded_events_v1'||!start||!end||end<=start||
 !Number.isFinite(Date.parse(d.as_of))||!Number.isFinite(Date.parse(d.from))||!Number.isFinite(Date.parse(d.until))||Date.parse(d.until)<=Date.parse(d.from)||
 !Object.entries(kpiLabels).every(([group,keys])=>Object.keys(keys).every(key=>count(d[group]?.[key])))||d.current.overdue_followups>d.current.pending_followups)throw Error();
 const a=parseCivil(anchor),expectedStart=period==='day'?a:period==='week'?monday(a):new Date(a.getFullYear(),a.getMonth(),1),expectedEnd=period==='day'?addDays(expectedStart,1):period==='week'?addDays(expectedStart,7):new Date(a.getFullYear(),a.getMonth()+1,1);
 if(dateKey(start)!==dateKey(expectedStart)||dateKey(end)!==dateKey(expectedEnd)||Date.parse(d.from)!==expectedStart.getTime()||Date.parse(d.until)!==expectedEnd.getTime())throw Error();
 const denominator=d.interviews.attended+d.interviews.no_show,expectedRate=denominator?Math.round(10000*d.interviews.attended/denominator)/100:null;
 if(d.attendance_rate!==expectedRate)throw Error();
 const stamp=JSON.stringify([uid,ws,anchor,period,zone]);
 const prior=kpiPrevious?.stamp===stamp?kpiPrevious.data:null;
 const ordered=[['applications','applications_created'],['interviews','attended'],['interviews','no_show'],['applications','hires']];
 for(const [group,key] of ordered)kpiCard(results,kpiLabels[group][key],d[group][key],!!prior&&prior[group][key]!==d[group][key]);
 kpiCard(results,'Tasa de asistencia',d.attendance_rate===null?'Sin resultados':d.attendance_rate+'%',!!prior&&prior.attendance_rate!==d.attendance_rate);
 for(const group of ['applications','interviews','followups'])for(const [key,label] of Object.entries(kpiLabels[group]))if(!ordered.some(([g,k])=>g===group&&k===key))kpiCard(results,label,d[group][key],!!prior&&prior[group][key]!==d[group][key]);
 for(const [key,label] of Object.entries(kpiLabels.current))kpiCard(current,label,d.current[key],!!prior&&prior.current[key]!==d.current[key]);
 kpiPrevious={stamp,data:d};
 status.textContent=shortDate(start)+' – '+shortDate(addDays(end,-1))+' · '+zone+' · Datos al '+interviewDate(d.as_of)+'.';
 }catch{if(n===kpiSeq){kpiPrevious=null;results.replaceChildren();current.replaceChildren();status.textContent='No se pudo verificar el acceso o los indicadores. No se muestran datos anteriores.';}}
}
$('kpi-open').addEventListener('click',()=>{if(kpiVisible){hideKpis();return;}kpiVisible=true;$('kpi-body').hidden=false;$('kpi-open').setAttribute('aria-expanded','true');$('kpi-open').textContent='Cerrar indicadores';$('kpi-date').value=dateKey(today());void loadKpis();});
$('kpi-period').addEventListener('change',()=>void loadKpis());$('kpi-date').addEventListener('change',()=>void loadKpis());$('kpi-refresh').addEventListener('click',()=>void loadKpis());

let andySeq=0,andyOpen=false,andyPage=1,andyVersion=null,andyEnabled=false,andyBusy=false;
const reminderLabels={followup_overdue:'Seguimiento vencido',followup_due:'Seguimiento próximo',interview_result:'Registrar resultado de entrevista',interview_in_progress:'Entrevista en curso',interview_upcoming:'Entrevista próxima'};
function clearAndyRows(){$('andy-reminder-list').replaceChildren();$('andy-reminder-pages').hidden=true;$('andy-reminder-page').textContent='';}
function hideAndyReminders(){andySeq++;andyOpen=false;andyPage=1;andyVersion=null;andyEnabled=false;andyBusy=false;clearAndyRows();$('andy-reminder-body').hidden=true;$('andy-reminder-open').setAttribute('aria-expanded','false');$('andy-reminder-open').textContent='Abrir prioridades';$('andy-reminder-status').textContent='';$('andy-reminder-toggle').disabled=true;}
async function loadAndyReminders(){
 if(!andyOpen||!workspace||!user||andyBusy)return;
 const n=++andySeq,ws=workspace,uid=user,pg=andyPage;andyVersion=null;$('andy-reminder-toggle').disabled=true;clearAndyRows();$('andy-reminder-status').textContent='Consultando consentimiento y prioridades…';
 try{
 const {data:d,error}=await client.rpc('cl360_saas_andy_reminders',{p_workspace:ws,p_page:pg});
 if(n!==andySeq||ws!==workspace||uid!==user)return;
 const validCount=v=>Number.isSafeInteger(v)&&v>=0;
 if(error||!d||d.workspace_id!==ws||d.recruiter_id!==uid||typeof d.enabled!=='boolean'||!validCount(d.version)||d.page!==pg||d.page_size!==100||!validCount(d.total)||!Array.isArray(d.reminders)||d.reminders.length>100||d.reminders.length>d.total||!Number.isFinite(Date.parse(d.as_of))||(!d.enabled&&(d.total!==0||d.reminders.length!==0))||!d.reminders.every(r=>r&&['followup','interview'].includes(r.source)&&Object.hasOwn(reminderLabels,r.reason)&&r.reason.startsWith(r.source+'_')&&typeof r.id==='string'&&typeof r.application_id==='string'&&typeof r.vacancy_label==='string'&&validCount(r.version)&&r.version>0&&Number.isFinite(Date.parse(r.action_at)))||new Set(d.reminders.map(r=>r.source+':'+r.id+':'+r.version)).size!==d.reminders.length)throw Error();
 andyVersion=d.version;andyEnabled=d.enabled;$('andy-reminder-toggle').disabled=false;$('andy-reminder-toggle').textContent=d.enabled?'Desactivar recordatorios':'Activar recordatorios internos';
 if(!d.enabled){$('andy-reminder-status').textContent='Desactivados. Actívalos solo si quieres ver prioridades internas en este espacio.';return;}
 if(pg>1&&!d.reminders.length){andyPage=Math.max(1,Math.ceil(d.total/100));void loadAndyReminders();return;}
 $('andy-reminder-status').textContent=d.total+' prioridades internas verificadas · '+interviewDate(d.as_of)+'.';
 for(const r of d.reminders){const card=document.createElement('article'),title=document.createElement('strong'),description=document.createElement('p'),action=document.createElement('button');card.className='andy-reminder-card';title.textContent=reminderLabels[r.reason];description.textContent=r.vacancy_label+' · '+interviewDate(r.action_at);action.type='button';action.textContent=r.source==='followup'?'Abrir seguimientos':'Abrir agenda';action.onclick=()=>{if(n!==andySeq||ws!==workspace||uid!==user)return;if(r.source==='followup'){const app=rows.find(x=>x.id===r.application_id);void openFollowups(app||null);}else{const app=rows.find(x=>x.id===r.application_id);if(app)void openInterviews(app);else showWorkbench('agenda',true,true);}};card.append(title,description,action);$('andy-reminder-list').append(card);}
 if(!d.reminders.length){const p=document.createElement('p');p.textContent='Sin prioridades en las próximas 24 horas ni vencidas.';$('andy-reminder-list').append(p);}
 $('andy-reminder-pages').hidden=d.total<=100;$('andy-reminder-prev').disabled=pg<=1;$('andy-reminder-next').disabled=pg>=Math.ceil(d.total/100);$('andy-reminder-page').textContent='Página '+pg+' de '+Math.max(1,Math.ceil(d.total/100));
 }catch{if(n===andySeq){clearAndyRows();andyVersion=null;$('andy-reminder-status').textContent='No se pudo verificar tu consentimiento o tus prioridades. No se muestran datos anteriores.';}}
}
$('andy-reminder-open').addEventListener('click',()=>{if(andyOpen){hideAndyReminders();return;}andyOpen=true;$('andy-reminder-body').hidden=false;$('andy-reminder-open').setAttribute('aria-expanded','true');$('andy-reminder-open').textContent='Cerrar prioridades';void loadAndyReminders();});
$('andy-reminder-refresh').addEventListener('click',()=>void loadAndyReminders());
$('andy-reminder-prev').addEventListener('click',()=>{if(andyPage>1){andyPage--;void loadAndyReminders();}});
$('andy-reminder-next').addEventListener('click',()=>{andyPage++;void loadAndyReminders();});
$('andy-reminder-toggle').addEventListener('click',async()=>{
 if(!andyOpen||andyBusy||andyVersion===null||!workspace||!user)return;
 const ws=workspace,uid=user,version=andyVersion,enabled=!andyEnabled,n=++andySeq;andyBusy=true;clearAndyRows();$('andy-reminder-toggle').disabled=true;$('andy-reminder-status').textContent='Guardando tu decisión…';
 try{const {data:d,error}=await client.rpc('cl360_saas_andy_reminder_consent',{p_workspace:ws,p_enabled:enabled,p_version:version});if(n!==andySeq||ws!==workspace||uid!==user)return;if(error||!d||d.workspace_id!==ws||d.recruiter_id!==uid||d.enabled!==enabled||!Number.isSafeInteger(d.version))throw Error();}catch{if(n===andySeq)$('andy-reminder-status').textContent='Consentimiento no confirmado. Consultando estado actual…';}
 finally{if(n===andySeq&&ws===workspace&&uid===user){andyBusy=false;andyPage=1;await loadAndyReminders();}}
});

async function mutate(rpc,params,isCreate){if(busy||!workspace||!user)return;const ws=workspace,uid=user;busy=true;render();let ok=false;msg('Registrando cambio…');try{const {data,error}=await client.rpc(rpc,{p_workspace:ws,...params});ok=!error&&!!data?.id;}catch{}finally{busy=false;if(uid===user&&ws===workspace){if(ok&&isCreate)resetForm();await snapshot();if(!ok&&uid===user&&ws===workspace)msg('El cambio no se confirmó. Revisa el resultado antes de reintentar.',true);}else if(user&&workspace)render();}}
$('create-form').addEventListener('submit',e=>{e.preventDefault();if(busy||!workspace||!user)return;const payload={p_name:$('person').value.trim(),p_phone:$('phone').value.trim(),p_vacancy_id:$('vacancy').value};if(!pending||pending.ws!==workspace||JSON.stringify(payload)!==pending.payload)pending={ws:workspace,payload:JSON.stringify(payload),id:crypto.randomUUID()};void mutate('cl360_saas_create_linked_application',{...payload,p_request:pending.id},true);});
$('history-close').addEventListener('click',hideHistory);$('search').addEventListener('input',render);for(const id of ['executive-stage','executive-vacancy'])$(id).addEventListener('change',()=>{if(id==='executive-vacancy')clearVacancyFocus();hideHistory();hideInterviews();if(followApp)hideFollowups();render();});$('workspace').addEventListener('change',()=>{workspace=$('workspace').value;executivePrevious=null;kpiPrevious=null;resetForm();void snapshot();});$('executive-jump-kpi').onclick=()=>showWorkbench('reportes',true,true);$('refresh').addEventListener('click',()=>{if(user)void spaces(user);});
$('login-form').addEventListener('submit',async e=>{e.preventDefault();if(!client)return;const b=e.target.querySelector('button');b.disabled=true;try{const {data,error}=await client.auth.signInWithPassword({email:$('email').value,password:$('password').value});if(error)throw Error();session(data.session);}catch{msg('No se pudo iniciar sesión.',true);}finally{$('password').value='';b.disabled=false;}});
$('logout').addEventListener('click',async()=>{const pushStopped=await Promise.race([recruiterPush?.logout()??true,new Promise(resolve=>setTimeout(()=>resolve(false),4000))]);resetAuth();try{const {error}=await client.auth.signOut({scope:'local'});if(error)throw Error();msg(pushStopped?'Sesión cerrada.':'Sesión cerrada. No se confirmó la desactivación de avisos; revisa los permisos de notificación del navegador.');}catch{msg('No se pudo confirmar cierre de sesión; cierra esta pestaña.',true);}});
if(!client){msg('Autenticación no disponible.',true);return;}
let googleMessage='';const googleAuth=window.cl360GoogleAuth?.mount({client,serviceUrl,publicKey,form:$('login-form'),message:t=>{googleMessage=t;msg(t,Boolean(t));}});
void googleAuth?.check();
(async()=>{await googleAuth?.finish();client.auth.onAuthStateChange((event,s)=>{if(['SIGNED_IN','SIGNED_OUT','INITIAL_SESSION'].includes(event))setTimeout(()=>session(s),0);});const {data,error}=await client.auth.getSession();if(error)throw Error();session(data.session);if(!data.session&&googleMessage)msg(googleMessage,true);})().catch(()=>{resetAuth();msg('Sesión no verificable.',true);});
})();




