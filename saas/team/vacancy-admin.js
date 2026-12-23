(()=>{'use strict';
const el=(tag,t)=>{const e=document.createElement(tag);if(t!==undefined)e.textContent=t;return e};
function mount(root,context,rpc,onSaved){
 if(!root||!window.cl360VacancyEditor)return null;let gen=0;const editor=window.cl360VacancyEditor.create(context,rpc,onSaved);
 function reset(){gen++;root.hidden=true;root.replaceChildren();editor.reset();}
 const same=(n,c)=>n===gen&&context()?.active&&context()?.workspace===c.workspace&&context()?.user===c.user;
 async function enter(){reset();const c=context(),n=gen;if(!c?.active||!c.workspace||!c.user)return;
  try{const r=await rpc('cl360_saas_vacancy_edit_catalog',{p_workspace:c.workspace}),d=r.data;if(!same(n,c)||r.error||!d||d.workspace_id!==c.workspace||d.actor_id!==c.user||!Array.isArray(d.vacancies)||d.vacancies.length>1000||!d.vacancies.every(window.cl360VacancyEditor.valid))return;
   root.hidden=false;root.append(el('h2','Gestión de vacantes'),el('p','Edita título, zona y plazas del catálogo interno. No altera publicaciones ni candidatos. Las asignaciones se conservan.'));const list=el('ul');list.className='team-vacancy-list';
   for(const v of d.vacancies){const li=el('li'),details=el('div');details.append(el('strong',v.title),el('p',v.code+' · '+v.location+' · '+v.target+' plazas · '+(v.status==='active'?'Activa':'Cerrada')));const b=el('button','Editar vacante');b.type='button';b.onclick=()=>{if(same(n,c))editor.open(v)};const status=el('button',v.status==='active'?'Cerrar vacante':'Reabrir vacante');status.type='button';status.onclick=async()=>{if(!same(n,c)||!window.confirm((v.status==='active'?'Cerrar':'Reabrir')+' esta vacante. Se conserva el historial.'))return;status.disabled=true;try{const r=await rpc('cl360_saas_set_vacancy_status',{p_workspace:c.workspace,p_vacancy:v.id,p_status:v.status==='active'?'closed':'active'});if(!same(n,c))return;if(r.error||typeof r.data!=='boolean')throw Error();await onSaved();}catch{if(same(n,c)){status.disabled=false;details.append(el('p','No se confirmó el cambio. Actualiza antes de reintentar.'));}}};li.append(details,b,status);list.append(li);}
   if(!list.children.length)list.append(el('li','No hay vacantes en este catálogo.'));root.append(list);
  }catch{/* Unauthorized or unavailable: hide management rather than imply a permission. */}
 }
 return {enter,reset};
}
window.cl360TeamVacancies={mount};
})();
