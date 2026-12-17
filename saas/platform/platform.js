(()=>{'use strict';
const $=id=>document.getElementById(id);
const auth=window.supabase?.createClient('https://qwxydjotwhniahaovrff.supabase.co','sb_publishable_17NekbDHp_ssL_Pf-CnqPg_v0acxqn3',{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});
const workspace=$('workspace'),rows=$('companies'),more=$('more'),logout=$('logout'),status=$('status');
const login=$('login'),form=$('login-form'),filter=$('company-filter');
const labels={pending:'Pendiente',active:'Activo',suspended:'Pausado',unavailable:'No disponible'};
const metrics={companies:'Empresas',spaces:'Espacios',active:'Activos',pending:'Pendientes',suspended:'Pausados',unavailable:'No disponibles'};
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
let version=0,actor=null,cursor=null,busy=false,companies=[];const views=['overview','directory','history'];
const fmt=new Intl.DateTimeFormat('es-MX',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Mexico_City'});
const label=x=>x.status==='active'&&!x.available?'unavailable':x.status;
const create=(tag,value)=>{const n=document.createElement(tag);n.textContent=value;return n;};
function clear(){version++;actor=null;cursor=null;busy=false;companies=[];rows.replaceChildren();$('audit').replaceChildren();$('kpis').replaceChildren();workspace.hidden=true;more.hidden=true;more.disabled=false;}
function showLogin(){clear();logout.hidden=true;login.hidden=false;status.textContent='Inicia sesión con una cuenta autorizada.';}
function view(section){if(!views.includes(section))return;for(const x of views){$(x).hidden=x!==section;document.querySelector('[data-view="'+x+'"]').setAttribute('aria-pressed',String(x===section));}}
function renderDirectory(){
 const v=version, selected=filter.value;rows.replaceChildren();
 const visible=companies.filter(x=>selected==='all'||label(x)===selected);
 $('loaded-count').textContent='Mostrando '+visible.length+' de '+companies.length+' espacios cargados.';
 for(const x of visible){
  const li=document.createElement('li'),d=document.createElement('div');
  d.append(create('strong',x.company+' · '+x.workspace),create('p',labels[label(x)]));li.append(d);
  if(x.status==='active'||(x.status==='suspended'&&x.available)){
   const b=create('button',x.status==='active'?'Pausar CL360':'Reanudar CL360');b.type='button';
   b.onclick=async()=>{
    if(busy||v!==version||!confirm(b.textContent+' para '+x.company+' · '+x.workspace+'?'))return;
    busy=true;b.disabled=true;status.textContent='Guardando cambio…';
    const next=x.status==='active'?'suspended':'active';let ok=false;
    try{const r=await auth.rpc('cl360_saas_platform_set_availability',{p_workspace:x.workspace_id,p_expected:x.status,p_next:next});ok=!r.error&&r.data===next;}catch{}
    if(v!==version)return;busy=false;await load(false,ok?'Cambio confirmado.':'No se confirmó el cambio. Revisa el estado actualizado.');
   };li.append(b);
  }
  rows.append(li);
 }
}
function renderOverview(data){
 if(!data||!Array.isArray(data.recent)||Object.keys(metrics).some(k=>!Number.isSafeInteger(data.counts?.[k])||data.counts[k]<0))throw Error();
 $('kpis').replaceChildren();$('audit').replaceChildren();
 for(const [k,v] of Object.entries(metrics)){const d=document.createElement('div');d.append(create('dt',v),create('dd',String(data.counts[k])));$('kpis').append(d);}
 for(const e of data.recent){
  if(!e||typeof e.company!=='string'||typeof e.workspace!=='string'||!Object.hasOwn(labels,e.previous_status)||!Object.hasOwn(labels,e.next_status)||!Number.isFinite(Date.parse(e.at)))continue;
  const li=document.createElement('li'),info=document.createElement('div'),at=create('time',fmt.format(new Date(e.at)));
  at.dateTime=e.at;info.append(create('strong',e.company+' · '+e.workspace),create('p',labels[e.previous_status]+' → '+labels[e.next_status]+(e.by_me===true?' · Por ti':'')));li.append(info,at);$('audit').append(li);
 }
 $('audit-empty').hidden=$('audit').childElementCount>0;
}
async function load(append=false,notice=''){
 if(busy||!actor)return;
 const v=version,prior=append?cursor:null;
 busy=true;more.disabled=true;status.textContent='Verificando autorización…';
 try{
  const [result,overview]=await Promise.all([auth.rpc('cl360_saas_platform_companies',{p_after:prior}),append?null:auth.rpc('cl360_saas_platform_overview')]);
  if(v!==version)return;
  const {data,error}=result;
  if(error||overview?.error||!Array.isArray(data)||data.some(x=>!x||!uuid.test(x.workspace_id)||!Object.hasOwn(labels,x.status)||typeof x.company!=='string'||typeof x.workspace!=='string'||typeof x.available!=='boolean'))throw Error();
  companies=append?companies.concat(data):data;
  if(!append)renderOverview(overview.data);
  renderDirectory();
  cursor=data.at(-1)?.workspace_id??prior;more.hidden=data.length!==50;workspace.hidden=false;
  status.textContent=notice||(companies.length?'Administración autorizada.':'Todavía no hay espacios registrados en CL360.');
 }catch{if(v===version){clear();logout.hidden=false;status.textContent='No tienes acceso a este panel o no se pudo verificar tu permiso.';}}
 finally{if(v===version){busy=false;more.disabled=false;}}
}
async function start(){
 try{const r=await auth.auth.getUser();if(r.error||!r.data?.user?.id){showLogin();return;}clear();actor=r.data.user.id;login.hidden=true;logout.hidden=false;await load();}
 catch{showLogin();}
}
for(const n of document.querySelectorAll('[data-view]'))n.onclick=()=>view(n.dataset.view);
filter.onchange=renderDirectory;more.onclick=()=>void load(true);$('refresh-panel').onclick=()=>void load();
logout.onclick=async()=>{clear();try{await auth.auth.signOut({scope:'local'});}catch{}showLogin();};
form.onsubmit=async e=>{
 e.preventDefault();if(!auth)return;const button=form.querySelector('button');button.disabled=true;
 try{const r=await auth.auth.signInWithPassword({email:$('email').value,password:$('password').value});if(r.error)throw Error();await start();}
 catch{status.textContent='No se pudo iniciar sesión.';}
 finally{$('password').value='';button.disabled=false;}
};
if(!auth){status.textContent='Autenticación no disponible.';return;}
auth.auth.onAuthStateChange(e=>{if(e==='SIGNED_OUT')showLogin();});
void start();
})();
