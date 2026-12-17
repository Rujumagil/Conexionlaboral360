(()=>{'use strict';
const $=id=>document.getElementById(id);
const auth=window.supabase?.createClient('https://qwxydjotwhniahaovrff.supabase.co','sb_publishable_17NekbDHp_ssL_Pf-CnqPg_v0acxqn3',{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});
const login=$('login'),form=$('login-form');
const list=$('list'),rows=$('companies'),more=$('more'),logout=$('logout'),status=$('status');
const labels={pending:'Pendiente de activación',active:'Activo',suspended:'Pausado'};
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
let version=0,actor=null,cursor=null,busy=false;
function clear(){version++;actor=null;cursor=null;busy=false;rows.replaceChildren();list.hidden=true;more.hidden=true;more.disabled=false;}
function showLogin(){clear();logout.hidden=true;login.hidden=false;status.textContent='Inicia sesión con una cuenta autorizada.';}
async function load(append=false){
 if(busy||!actor)return;
 const v=version, prior=append?cursor:null;busy=true;more.disabled=true;status.textContent='Verificando autorización…';
 try{
  const {data,error}=await auth.rpc('cl360_saas_platform_companies',{p_after:prior});
  if(v!==version)return;
  if(error||!Array.isArray(data)||data.some(x=>!x||!uuid.test(x.workspace_id)||!Object.hasOwn(labels,x.status)||typeof x.company!=='string'||typeof x.workspace!=='string'||typeof x.available!=='boolean'))throw Error();
  if(!append)rows.replaceChildren();
  for(const x of data){
   const li=document.createElement('li'),name=document.createElement('strong'),label=document.createElement('p');
   name.textContent=x.company+' · '+x.workspace;label.textContent=labels[x.status];li.append(name,label);
   if(x.status==='active'||(x.status==='suspended'&&x.available)){
    const b=document.createElement('button');b.type='button';b.textContent=x.status==='active'?'Pausar CL360':'Reanudar CL360';
    b.onclick=async()=>{
     if(busy||v!==version||!confirm(b.textContent+' para '+x.company+' · '+x.workspace+'?'))return;
     busy=true;b.disabled=true;status.textContent='Guardando el cambio…';let ok=false;
     const next=x.status==='active'?'suspended':'active';
     try{const r=await auth.rpc('cl360_saas_platform_set_availability',{p_workspace:x.workspace_id,p_expected:x.status,p_next:next});ok=!r.error&&r.data===next;}catch{}
     if(v!==version)return;busy=false;await load();if(v===version&&!ok&& !list.hidden)status.textContent='No se confirmó el cambio. Revisa el estado actualizado.';
    };li.append(b);
   }
   rows.append(li);
  }
  cursor=data.at(-1)?.workspace_id??prior;more.hidden=data.length!==50;list.hidden=false;
  status.textContent=rows.childElementCount?'Administración autorizada.':'Todavía no hay espacios de empresa registrados en CL360.';
 }catch{if(v===version){clear();logout.hidden=false;status.textContent='No tienes acceso a este panel o no se pudo verificar tu permiso.';}}
 finally{if(v===version){busy=false;more.disabled=false;}}
}
async function start(){
 try{const r=await auth.auth.getUser();if(r.error||!r.data?.user?.id){showLogin();return;}clear();actor=r.data.user.id;login.hidden=true;logout.hidden=false;await load();}
 catch{showLogin();}
}
more.onclick=()=>void load(true);
logout.onclick=async()=>{clear();try{await auth.auth.signOut({scope:'local'});}catch{}showLogin();};
form.onsubmit=async e=>{
 e.preventDefault();if(!auth)return;const button=form.querySelector('button');button.disabled=true;
 try{const r=await auth.auth.signInWithPassword({email:$('email').value,password:$('password').value});if(r.error)throw Error();await start();}
 catch{status.textContent='No se pudo iniciar sesión.';}
 finally{$('password').value='';button.disabled=false;}
};
if(!auth){status.textContent='Autenticación no disponible.';return;}
auth.auth.onAuthStateChange((event)=>{if(event==='SIGNED_OUT')showLogin();});
void start();
})();
