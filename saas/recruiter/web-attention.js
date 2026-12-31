(()=>{'use strict';
const routes=[
 {rpc:'cl360_eterni_web_pending',matches:v=>/^SPCE-VAC-[0-9]{3}$/.test(v.code||'')},
 {rpc:'cl360_conectalen_web_pending',matches:v=>/^CL-CN-CL-1(0[1-9]|1[0-4])$/.test(v.code||'')}
];
function age(value,now=Date.now()){
 const ms=typeof value==='string'?Date.parse(value):NaN;
 if(!Number.isFinite(ms)||ms>now+300000)return {text:'Hora por verificar',urgent:false,known:false};
 const minutes=Math.max(0,Math.floor((now-ms)/60000));
 return {text:minutes<60?(minutes<1?'Hace menos de un minuto':'Hace '+minutes+' min'):minutes<1440?'Hace '+Math.floor(minutes/60)+' h':'Hace '+Math.floor(minutes/1440)+' d '+Math.floor(minutes%1440/60)+' h',urgent:minutes>=1440,known:true};
}
function summarize(groups,catalog,now=Date.now()){
 const entries=[],used=new Set();let complete=true;
 for(const group of groups){
  const own=new Map(catalog.filter(group.route.matches).map(v=>[v.id,v])),seen=new Set();
  if(group.error||!Array.isArray(group.data)||group.data.length>50)throw Error('pending');
  for(const row of group.data){
   if(!row||typeof row.vacancy_id!=='string'||seen.has(row.vacancy_id)||!Number.isSafeInteger(row.pending)||row.pending<1)throw Error('pending shape');
   seen.add(row.vacancy_id);
   if(!own.has(row.vacancy_id))continue; // ET RPC can include CN; keep each portfolio exclusive.
   if(used.has(row.vacancy_id))throw Error('overlap');used.add(row.vacancy_id);
   const detailed=Number.isSafeInteger(row.overdue)&&row.overdue>=0&&row.overdue<=row.pending&&age(row.oldest_at,now).known;
   if(!detailed)complete=false;
   const vacancy=own.get(row.vacancy_id);
   entries.push({id:vacancy.id,title:vacancy.title,location:vacancy.location||'',code:vacancy.code,pending:row.pending,overdue:detailed?row.overdue:null,oldest:detailed?row.oldest_at:null});
  }
 }
 entries.sort((a,b)=>(Number((b.overdue||0)>0)-Number((a.overdue||0)>0))||(a.oldest&&b.oldest?Date.parse(a.oldest)-Date.parse(b.oldest):a.oldest?-1:b.oldest?1:0)||b.pending-a.pending||a.title.localeCompare(b.title,'es-MX'));
 return {entries,total:entries.reduce((a,b)=>a+b.pending,0),overdue:complete?entries.reduce((a,b)=>a+b.overdue,0):null};
}
function create(hosts,context,rpc,open,labels){
 let version=0,flight=null,last=null;
 const el=(tag,cls,value)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(value!==undefined)node.textContent=value;return node;};
 const active=c=>c&&c.user&&c.workspace&&c.role==='recruiter'&&c.active;
 const same=(a,b)=>active(b)&&a.user===b.user&&a.workspace===b.workspace&&a.role===b.role;
 const reset=()=>{version++;flight=null;last=null;for(const h of hosts){h.hidden=true;h.replaceChildren();}};
 const draw=(result,state='ready')=>{
  for(const [idx,host] of hosts.entries()){
   host.replaceChildren();host.hidden=false;
   const head=el('div','web-attention-head');head.append(el('h3','', 'Postulaciones web por tomar'));
   const refresh=el('button','web-attention-refresh','Actualizar pendientes');refresh.type='button';refresh.disabled=state==='loading';refresh.onclick=()=>void refreshData();head.append(refresh);host.append(head);
   const status=el('p','web-attention-status',state==='loading'?'Consultando recepción de THAY…':state==='error'?'No se pudo verificar el total. Actualiza antes de asumir que no hay pendientes.':result.total===0?'No se muestran postulaciones web pendientes en tu recepción autorizada.':result.total+' pendiente'+(result.total===1?'':'s')+' · '+(result.overdue===null?'Antigüedad no disponible':result.overdue+' con 24 h o más de espera'));
   status.setAttribute('role','status');status.setAttribute('aria-live','polite');host.append(status);
   if(state!=='ready')continue;
   if(result.total){const list=el('ul','web-attention-list');for(const row of (idx===0?result.entries.slice(0,3):result.entries)){
    const li=el('li','web-attention-row');if(row.overdue>0)li.dataset.urgent='true';
    const b=el('button','web-attention-open');b.type='button';b.append(el('strong','',row.title),el('span','', [row.location,row.code].filter(Boolean).join(' · ')));
    b.append(el('span','web-attention-badge',row.pending+' por tomar'+(row.overdue>0?' · '+row.overdue+' de 24 h o más':'')));
    if(row.oldest)b.append(el('small','', 'Más antigua: '+age(row.oldest).text.toLowerCase()));
    b.onclick=()=>open(row.id);li.append(b);list.append(li);
   }host.append(list);}
   if(idx===0&&result.entries.length>3){const more=el('button','web-attention-refresh','Ver todas las vacantes con pendientes');more.type='button';more.onclick=()=>open(null);host.append(more);}
   host.append(el('p','web-attention-foot','Prioridad interna: primero se muestran las postulaciones más antiguas. El plazo de 24 h es una referencia de atención; no se envían mensajes automáticamente.'));
  }
 }
 async function refreshData(){
  const c=context();if(!active(c)){reset();return;}
  const available=routes.filter(route=>c.catalog.some(route.matches));if(!available.length){reset();return;}
  if(flight&&same(flight,c))return;
  const epoch=++version;flight=c;
  if(!last)draw(null,'loading');
  try{
   const mfa=await rpc('cl360_saas_mfa_status');
   if(epoch!==version||!same(c,context()))return;
   if(mfa?.error||mfa?.data!=='verified')throw Error('access not verified');
   const groups=await Promise.all(available.map(async route=>({route,...await rpc(route.rpc,{p_workspace:c.workspace})})));
   if(epoch!==version||!same(c,context()))return;
   const result=summarize(groups,c.catalog);last=result;draw(result);labels(result.entries);
  }catch{if(epoch===version&&same(c,context())){last=null;draw(null,'error');labels([]);}}
  finally{if(epoch===version)flight=null;}
 }
 return {refresh:refreshData,reset};
}
window.cl360WebAttention=Object.freeze({age,summarize,create,routes});
})();
