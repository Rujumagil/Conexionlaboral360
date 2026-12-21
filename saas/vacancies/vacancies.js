(()=>{'use strict';
const $=id=>document.getElementById(id);
const client=window.supabase?.createClient('https://qwxydjotwhniahaovrff.supabase.co','sb_publishable_17NekbDHp_ssL_Pf-CnqPg_v0acxqn3',{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});
let user=null,workspace=null,seq=0,state=null,busy=false,board=new Map(),pendingPublish=null;
function dismissPublish(){pendingPublish=null;const d=$('publish-dialog');if(d.open)d.close();$('publish-form').reset();}
const msg=(t,e=false)=>{$('status').textContent=t;$('status').classList.toggle('error',e);};
function clear(){state=null;board=new Map();dismissPublish();for(const id of ['counts','vacancies','recruiters','applications'])$(id).replaceChildren();$('legacy').textContent='';$('content').hidden=true;}
function resetAuth(){seq++;user=null;workspace=null;busy=false;clear();$('create-form').reset();$('workspace').replaceChildren();$('app').hidden=true;$('logout').hidden=true;$('login').hidden=false;}
function cell(row,value){const td=document.createElement('td');td.textContent=String(value??'—');row.append(td);return td;}
function btn(parent,name,run){const b=document.createElement('button');b.type='button';b.textContent=name;b.disabled=busy;b.addEventListener('click',run);parent.append(b);return b;}
function select(parent,items,label){const s=document.createElement('select');s.setAttribute('aria-label',label);s.disabled=busy;for(const x of items){const o=document.createElement('option');o.value=x.id;o.textContent=x.name;s.append(o);}parent.append(s);return s;}
function empty(id,n,text){if(!$(id).children.length){const tr=document.createElement('tr');cell(tr,text).colSpan=n;$(id).append(tr);}}
function render(){if(!state)return;for(const id of ['counts','vacancies','recruiters','applications'])$(id).replaceChildren();const admin=['owner','admin'].includes(state.role),vs=state.vacancies,rs=state.recruiters,active=vs.filter(v=>v.status==='active');
$('counts').hidden=state.role==='recruiter';$('recruiter-metrics').hidden=state.role==='recruiter';$('create-panel').hidden=!admin;$('reassign-panel').hidden=!admin;$('create-form').querySelector('button').disabled=busy;
for(const [k,v] of [['Vacantes activas',active.length],['Plazas activas',active.reduce((a,x)=>a+x.target,0)],['Contratadas (activas)',active.reduce((a,x)=>a+x.hired,0)],['Plazas pendientes',active.reduce((a,x)=>a+Math.max(0,x.target-x.hired),0)]]){const a=document.createElement('article'),s=document.createElement('span'),n=document.createElement('strong');s.textContent=k;n.textContent=String(v);a.append(s,n);$('counts').append(a);}
const names=new Map(rs.map(r=>[r.id,r.name])),vac=new Map(vs.map(v=>[v.id,v]));
for(const v of vs){const tr=document.createElement('tr');cell(tr,v.code+' · '+v.title+' · '+v.location);cell(tr,v.status==='active'?'Activa':'Cerrada');cell(tr,v.target?v.hired+' / '+v.target+' · '+Math.round(100*v.hired/v.target)+'%':'—');cell(tr,v.target?v.in_progress:'—');cell(tr,v.recruiters.map(id=>names.get(id)||'Sin nombre').join(', ')||'Sin asignación');const actions=cell(tr,'');if(admin){
btn(actions,v.status==='active'?'Cerrar':'Reabrir',()=>{if(confirm('¿Confirmas cambiar el estado de esta vacante?'))void mutate('cl360_saas_set_vacancy_status',{p_vacancy:v.id,p_status:v.status==='active'?'closed':'active'});});
if(rs.length){const s=select(actions,rs,'Reclutador para '+v.code);btn(actions,'Asignar',()=>void mutate('cl360_saas_set_vacancy_recruiter',{p_vacancy:v.id,p_user:s.value,p_active:true}));btn(actions,'Quitar asignación',()=>{if(confirm('¿Quitar acceso para nuevas postulaciones? Las existentes se conservan.'))void mutate('cl360_saas_set_vacancy_recruiter',{p_vacancy:v.id,p_user:s.value,p_active:false});});}
}else if(!board.has(v.id))actions.textContent='Solo consulta';
const listed=board.get(v.id);
if(listed&&v.status==='active'){
 const label=document.createElement('span');label.className='hint';label.textContent=listed.published?'En la bolsa':'No publicada';actions.append(label);
 if(listed.published)btn(actions,'Retirar de la bolsa',()=>{if(confirm('¿Retirar esta ficha pública sin cerrar la vacante ni cambiar sus postulaciones?'))void mutate('cl360_saas_set_job_publication',{p_vacancy:v.id,p_revision:listed.revision,p_publish:false,p_company:null,p_title:null,p_zone:null});});
 else btn(actions,'Publicar en la bolsa',()=>showPublish(v,listed));
}
$('vacancies').append(tr);}
empty('vacancies',6,'Sin vacantes registradas.');
for(const r of rs){const tr=document.createElement('tr');cell(tr,r.name);cell(tr,r.assigned);cell(tr,r.hired);$('recruiters').append(tr);}empty('recruiters',3,'Sin reclutadores activos.');
if(admin)for(const a of state.applications){const v=vac.get(a.vacancy_id);const tr=document.createElement('tr');cell(tr,a.full_name);cell(tr,v?.code||'—');cell(tr,names.get(a.assigned_user_id)||'Sin responsable activo');const actions=cell(tr,'');const targets=rs.filter(r=>r.id!==a.assigned_user_id&&v?.recruiters.includes(r.id));if(targets.length){const s=select(actions,targets,'Nuevo responsable');btn(actions,'Reasignar',()=>{if(confirm('¿Reasignar esta postulación y su historial?'))void mutate('cl360_saas_reassign_application',{p_application:a.id,p_version:a.version,p_user:s.value});});}else actions.textContent='Sin otro reclutador asignado';$('applications').append(tr);}
empty('applications',4,'Sin postulaciones pendientes de este catálogo.');$('legacy').hidden=state.role==='recruiter';$('legacy').textContent=state.legacy_unlinked+' postulaciones anteriores sin vínculo de catálogo; excluidas de cobertura.';
}
function showPublish(v,listed){
 if(busy||!workspace||!user||!board.has(v.id)||!$('publish-dialog').showModal)return;
 pendingPublish={ws:workspace,uid:user,id:v.id,revision:listed.revision};
 $('public-company').value=listed.company_name??'';
 $('public-title').value=listed.public_title??v.title;
 $('public-zone').value=listed.public_zone??v.location;
 $('publish-dialog').showModal();
}
async function snapshot(){
 const ticket=++seq,ws=workspace,uid=user,role=$('workspace').selectedOptions[0]?.dataset.role;
 clear();if(!ws||!uid)return;msg('Consultando vacantes…');
 try {
  const boardRequest=['owner','admin','recruiter'].includes(role)
   ? Promise.resolve(client.rpc('cl360_saas_job_board_snapshot',{p_workspace:ws})).catch(()=>({error:true}))
   : Promise.resolve({error:true});
  const catalogRequest=role==='recruiter'?Promise.resolve({data:null}):client.rpc('cl360_saas_vacancy_snapshot',{p_workspace:ws});
  const [{data,error},pub]=await Promise.all([catalogRequest,boardRequest]);
  if(ticket!==seq||ws!==workspace||uid!==user)return;
  const records=pub?.data;
  if(!pub?.error&&records?.workspace_id===ws&&records.enabled&&Array.isArray(records.vacancies)){
   board=new Map(records.vacancies.filter(v=>typeof v.id==='string'&&Number.isInteger(v.revision)&&v.revision>=0).map(v=>[v.id,v]));
  }
  if(role==='recruiter'){
   if(!records?.enabled||records.workspace_id!==ws||pub?.error){msg('Tu empresa aún no ha habilitado la publicación.');return;}
   state={role,vacancies:[...board.values()].map(v=>({...v,target:0,hired:0,in_progress:0,recruiters:[]})),recruiters:[],applications:[],legacy_unlinked:0};
  }else{
   if(error||!data||data.workspace_id!==ws||!['owner','admin','supervisor'].includes(data.role)||!Array.isArray(data.vacancies)||!Array.isArray(data.recruiters)||!Array.isArray(data.applications))throw Error();
   state=data;
  }
  $('content').hidden=false;render();msg('Datos autorizados actualizados.');
 }catch{if(ticket===seq){clear();msg('No se pudo verificar el acceso o cargar las vacantes.',true);}}
}
async function spaces(uid){const ticket=++seq,prior=workspace;workspace=null;clear();$('workspace').replaceChildren();msg('Consultando espacios…');try{const {data,error}=await client.rpc('cl360_saas_my_workspaces');if(ticket!==seq||uid!==user)return;if(error||!Array.isArray(data))throw Error();const allowed=data.filter(x=>['owner','admin','supervisor','recruiter'].includes(x.role));for(const x of allowed){const o=document.createElement('option');o.value=x.id;o.dataset.role=x.role;o.textContent=x.organization+' · '+x.name;$('workspace').append(o);}if(!allowed.length){msg('No tienes permiso de administración o supervisión.');return;}workspace=allowed.some(x=>x.id===prior)?prior:allowed[0].id;if(prior!==workspace)$('create-form').reset();$('workspace').value=workspace;await snapshot();}catch{if(ticket===seq){clear();msg('No se pudo consultar el acceso.',true);}}}
function session(s){const uid=s?.user?.id;if(!uid){resetAuth();msg('Inicia sesión con tu cuenta autorizada.');return;}if(uid===user)return;resetAuth();user=uid;$('login').hidden=true;$('logout').hidden=false;$('app').hidden=false;void spaces(uid);}
async function mutate(rpc,p){if(busy||!workspace||!user)return;const mayPublish=rpc==='cl360_saas_set_job_publication'&&board.has(p.p_vacancy);if(!mayPublish&&!['owner','admin'].includes(state?.role))return;const ws=workspace,uid=user;busy=true;render();let ok=false;msg('Guardando…');try{const {data,error}=await client.rpc(rpc,{p_workspace:ws,...p});ok=!error&&!!data;}catch{}finally{busy=false;if(ws===workspace&&uid===user){if(ok&&rpc==='cl360_saas_create_vacancy')$('create-form').reset();await snapshot();if(!ok&&ws===workspace&&uid===user)msg('No se confirmó el cambio. Revisa permisos, código o estado antes de reintentar.',true);}else if(state)render();}}
$('publish-cancel').addEventListener('click',dismissPublish);
$('publish-form').addEventListener('submit',e=>{
 e.preventDefault();const p=pendingPublish;
 if(busy||!p||p.ws!==workspace||p.uid!==user||!board.has(p.id))return;
 const v={p_vacancy:p.id,p_revision:p.revision,p_publish:true,p_company:$('public-company').value.trim(),p_title:$('public-title').value.trim(),p_zone:$('public-zone').value.trim()};
 dismissPublish();void mutate('cl360_saas_set_job_publication',v);
});
$('create-form').addEventListener('submit',e=>{e.preventDefault();void mutate('cl360_saas_create_vacancy',{p_code:$('code').value.trim(),p_title:$('title').value.trim(),p_location:$('location').value.trim(),p_target:Number($('target').value)});});
$('workspace').addEventListener('change',()=>{workspace=$('workspace').value;$('create-form').reset();void snapshot();});$('refresh').addEventListener('click',()=>{if(user)void spaces(user);});
$('login-form').addEventListener('submit',async e=>{e.preventDefault();if(!client)return;const b=e.target.querySelector('button');b.disabled=true;try{const {data,error}=await client.auth.signInWithPassword({email:$('email').value,password:$('password').value});if(error)throw Error();session(data.session);}catch{msg('No se pudo iniciar sesión.',true);}finally{$('password').value='';b.disabled=false;}});
$('logout').addEventListener('click',async()=>{resetAuth();try{const {error}=await client.auth.signOut({scope:'local'});if(error)throw Error();msg('Sesión cerrada.');}catch{msg('No se confirmó el cierre; cierra la pestaña.',true);}});
if(!client){msg('Autenticación no disponible.',true);return;}client.auth.onAuthStateChange((event,s)=>{if(['SIGNED_IN','SIGNED_OUT','INITIAL_SESSION'].includes(event))setTimeout(()=>session(s),0);});client.auth.getSession().then(({data,error})=>{if(error){resetAuth();msg('Sesión no verificable.',true);}else session(data.session);}).catch(()=>{resetAuth();msg('Sesión no verificable.',true);});
})();