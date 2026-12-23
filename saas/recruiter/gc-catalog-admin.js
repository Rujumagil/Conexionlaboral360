/* G&C catalog administration is a separate audited capability. Never changes recruiter role. */
(()=>{"use strict";
const GC="055b611b-aefe-4f3b-a80e-74042f7ff166";
const sites=Object.freeze([["coto-la-cima","Miravalle"],["coto-magnolias","San Agustín"],["coto-montero","Zona del Parián"],["obra-sutaj","Revolución"],["servicio-colon","Zona de Colón / Centro Sur"]]);
const uuid=v=>typeof v==="string"&&/^[0-9a-f-]{36}$/i.test(v);
function node(tag,text){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;}
function input(name,type,label,options={}){
 const wrapper=node("label",label),field=node("input");field.name=name;field.type=type;field.required=true;Object.assign(field,options);wrapper.append(field);return {wrapper,field};
}
function mount(root,context,rpc,onRecorded,onEdit=null){
 if(!root)return null;let generation=0,working=false;
 const status=node("p");status.setAttribute("role","status");status.setAttribute("aria-live","polite");
 function reset(){generation++;working=false;root.hidden=true;root.replaceChildren();status.textContent="";}
 function matches(n,c){const actual=context();return n===generation&&actual?.active===true&&actual.user===c.user&&actual.workspace===GC&&actual.role==="recruiter";}
 async function mutate(n,c,name,args,button){
  if(!matches(n,c)||working)return;working=true;button.disabled=true;status.textContent="Guardando cambios autorizados…";
  let error=null;
  try{const result=await rpc(name,{p_workspace:GC,...args});if(result.error||result.data==null)throw Error("rejected");}
  catch{error=true;}
  finally{if(matches(n,c)){working=false;status.textContent=error?"No se confirmó el cambio. Actualiza y revisa antes de intentar de nuevo.":"Cambio registrado. Actualizando vacantes…";if(error){button.disabled=false;}else await onRecorded();}}
 }
 function render(data,n,c){
  if(!matches(n,c))return;
  root.replaceChildren();root.hidden=false;
  const h=node("h3","Administración de vacantes"),hint=node("p","Permiso de gestión de catálogo G&C. Las postulaciones, conversaciones y agenda siguen en tu rol de reclutadora. No administra membresías, planes ni anuncios.");
  hint.className="hint";root.append(h,hint,status);const advanced=node('details'),summary=node('summary','Gestionar catálogo interno (editar, cerrar o agregar)');advanced.append(summary);advanced.open=!sites.every(([slug])=>data.vacancies.some(v=>v.code==='GC-'+slug.toUpperCase()));root.append(advanced);
  const reconc=node("section"),heading=node("h4","Conciliar las cinco vacantes existentes");reconc.append(heading,node("p","Objetivo inicial autorizado: 10 plazas por zona, 50 plazas en total. No se copia ningún expediente ni se modifica la bolsa pública."));
  const form=node("form"),targets=node("div");targets.className="catalog-goals";
  const inputs=sites.map(([slug,zone])=>{const x=input(slug,"number",zone,{min:"1",max:"10000",step:"1",value:"10"});targets.append(x.wrapper);return x.field;});
  const confirm=node("label","Confirmo que las plazas y zonas corresponden a la operación actual"),check=node("input");check.type="checkbox";check.required=true;confirm.prepend(check);
  const submit=node("button","Conciliar y asignarme las cinco vacantes");submit.type="submit";submit.className="primary";
  form.append(targets,confirm,submit);form.addEventListener("submit",event=>{event.preventDefault();if(!check.checked)return;const values=inputs.map(x=>({slug:x.name,target:Number(x.value)}));if(!values.every(x=>Number.isSafeInteger(x.target)&&x.target>=1&&x.target<=10000))return;void mutate(n,c,"cl360_gc_catalog_admin_reconcile",{p_targets:values},submit);});reconc.append(form);advanced.append(reconc);
  const list=node("ul");list.className="workbench-vacancies";
  for(const v of data.vacancies){const li=node("li"),desc=node("div"),name=node("strong",v.title),detail=node("span",v.code+" · "+v.location+" · "+v.target+" plazas · "+(v.status==="active"?"Activa":"Cerrada")+" · "+(v.assigned_to_me?"Asignada a mí":"Sin asignarme"));
   desc.append(name,detail);li.append(desc);const actions=node("div");
   if(v.status==="active"&&!v.assigned_to_me){const b=node("button","Asignarme");b.type="button";b.onclick=()=>void mutate(n,c,"cl360_gc_catalog_admin_assign_self",{p_vacancy:v.id},b);actions.append(b);}
   const change=node("button",v.status==="active"?"Cerrar vacante":"Reabrir vacante");change.type="button";change.onclick=()=>{const target=v.status==="active"?"closed":"active";if(!window.confirm((target==="closed"?"Cerrar":"Reabrir")+" esta vacante de G&C. Se conserva su historial."))return;void mutate(n,c,"cl360_gc_catalog_admin_set_status",{p_vacancy:v.id,p_status:target},change);};actions.append(change);if(typeof onEdit==='function'){const edit=node('button','Editar vacante');edit.type='button';edit.onclick=()=>{if(matches(n,c))onEdit(v)};actions.append(edit);}li.append(actions);list.append(li);
  }
  if(!data.vacancies.length)list.append(node("li","Todavía no hay vacantes en este catálogo."));
  advanced.append(node("h4","Catálogo administrativo de G&C"),list);
  const newForm=node("form"),fields=[input("code","text","Código",{minLength:2,maxLength:32,pattern:"[A-Za-z0-9_-]{2,32}"}),input("title","text","Nombre de vacante",{minLength:2,maxLength:120}),input("zone","text","Zona pública (sin domicilio exacto)",{minLength:2,maxLength:120}),input("target","number","Plazas confirmadas",{min:"1",max:"10000",step:"1"})];
  const add=node("button","Crear y asignarme");add.type="submit";add.className="primary";for(const f of fields)newForm.append(f.wrapper);newForm.append(add);newForm.addEventListener("submit",e=>{e.preventDefault();const values=Object.fromEntries(fields.map(x=>[x.field.name,x.field.value.trim()]));const target=Number(values.target);if(!Number.isSafeInteger(target)||target<1||target>10000)return;void mutate(n,c,"cl360_gc_catalog_admin_create",{p_code:values.code,p_title:values.title,p_location:values.zone,p_target:target},add);});
  advanced.append(node("h4","Agregar otra vacante confirmada"),newForm);
 }
 async function enter(){
  reset();const c=context(),n=generation;if(!c?.active||c.workspace!==GC||c.role!=="recruiter"||!uuid(c.user))return;
  try{
   const gate=await rpc("cl360_gc_catalog_admin_access",{p_workspace:GC});
   if(!matches(n,c)||gate.error||gate.data?.enabled!==true||gate.data?.workspace_id!==GC||gate.data?.actor_id!==c.user)return;
   const r=await rpc("cl360_gc_catalog_admin_snapshot",{p_workspace:GC});const x=r.data;
   if(!matches(n,c)||r.error||!x||x.workspace_id!==GC||x.actor_id!==c.user||!Array.isArray(x.vacancies)||x.vacancies.length>1000||new Set(x.vacancies.map(v=>v?.id)).size!==x.vacancies.length||!x.vacancies.every(v=>v&&uuid(v.id)&&typeof v.code==="string"&&typeof v.title==="string"&&typeof v.location==="string"&&Number.isSafeInteger(v.target)&&v.target>0&&["active","closed"].includes(v.status)&&typeof v.assigned_to_me==="boolean"))return;
   render(x,n,c);
  }catch{/* Deny by hiding the entire admin component; recruiter operation stays accessible. */}
 }
 return {enter,reset};
}
window.cl360GcCatalogAdmin={mount};
})();
