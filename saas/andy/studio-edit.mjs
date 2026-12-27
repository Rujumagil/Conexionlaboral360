const fields=[['title','Nombre del puesto',120],['location','Municipio o zona',120],['target','Plazas disponibles',5],['schedule','Horarios',120],['functions','Actividades',600],['education','Escolaridad',120],['experience','Experiencia',120],['requirements','Requisitos',600],['benefits','Prestaciones',600]];
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
export function createVacancyUpdater({current,same,rpc,notify}){
 const $=id=>document.getElementById(id),panel=$('studio-edit'),select=$('edit-select'),form=$('edit-form'),host=$('edit-fields'),status=$('edit-status');
 let rows=[],row=null,scope=null,saving=false,generation=0;
 const tell=(msg,error=false)=>{status.textContent=msg;status.classList.toggle('error',error);};
 const valid=()=>scope&&same(scope);
 function reset(){generation++;rows=[];row=null;scope=null;saving=false;panel.hidden=true;select.disabled=false;$('edit-reload').disabled=false;select.replaceChildren();host.replaceChildren();form.hidden=true;status.textContent='';}
 function render(){row=rows.find(r=>r.id===select.value)||null;host.replaceChildren();form.hidden=!row;$('edit-public').checked=false;$('edit-public-label').hidden=!row?.expected.public_ref||row.status!=='active';if(!row)return;
 $('edit-info').textContent=row.code+' · '+(row.status==='active'?'Activa':row.status)+' · Se conserva la misma vacante.';
 for(const [key,label,max] of fields){const wrapper=document.createElement('label'),input=document.createElement(max===600?'textarea':'input');wrapper.textContent=label;input.name=key;input.id='edit-field-'+key;if(key==='target'){input.type='number';input.min='1';input.max='10000';input.step='1';}else input.maxLength=max;input.required=['title','location','target'].includes(key);input.value=String(row[key]??row.details[key]??'');wrapper.append(input);host.append(wrapper);}
 }
 async function open(selected=null){if(saving)return;const n=++generation;scope=current();const c=scope;panel.hidden=false;form.hidden=true;rows=[];row=null;select.replaceChildren();tell('Consultando las vacantes autorizadas…');panel.scrollIntoView({block:'start'});
 try{const d=await rpc('cl360_andy_vacancy_edit_read',{p_workspace:c.workspace});if(n!==generation||!same(c))return;if(d.workspace_id!==c.workspace||d.actor_id!==c.actor||!Array.isArray(d.vacancies)||!d.vacancies.every(v=>uuid(v.id)&&typeof v.code==='string'&&typeof v.title==='string'&&v.expected&&v.details&&typeof v.details==='object'))throw Error();rows=d.vacancies;for(const r of rows){const o=document.createElement('option');o.value=r.id;o.textContent=r.code+' · '+r.title;select.append(o);}if(selected&&rows.some(r=>r.id===selected))select.value=selected;render();tell(rows.length?'Elige la vacante y modifica solo los campos necesarios.':'No tienes vacantes autorizadas para modificar.');}catch{if(n===generation&&same(c))tell('No se pudo consultar el catálogo autorizado. Verifica tu acceso e inténtalo nuevamente.',true);}
 }
 select.onchange=()=>{if(!saving&&valid())render();};
 $('edit-reload').onclick=()=>void open(row?.id);
 form.onsubmit=async e=>{e.preventDefault();if(saving||!row||!valid())return;const r=row,c=scope,patch={};for(const [k] of fields){const input=$('edit-field-'+k),old=r[k]??r.details[k]??'',v=k==='target'?Number(input.value):input.value.trim();if(v===old)continue;if(v===''&&!input.required){tell('Para conservar un campo opcional, deja su valor anterior. No se permite borrar información desde este formulario.',true);return;}patch[k]=v;}
 if(!Object.keys(patch).length){tell('No detecté cambios.');return;}const updatePublic=!$('edit-public-label').hidden&&$('edit-public').checked;if(!confirm('¿Guardar los cambios en '+r.code+'? '+(updatePublic?'También se actualizará su misma ficha pública.':'La ficha pública no se modificará.')))return;
 saving=true;select.disabled=true;$('edit-reload').disabled=true;for(const input of form.elements)input.disabled=true;tell('Guardando actualización…');
 try{const answer=await rpc('cl360_andy_vacancy_update',{p_workspace:c.workspace,p_vacancy:r.id,p_expected:r.expected,p_patch:patch,p_update_public:updatePublic,p_confirm:true});if(!same(c)||row!==r)return;if(answer.id!==r.id||typeof answer.changed!=='boolean'||typeof answer.public_updated!=='boolean')throw Error();saving=false;await open(r.id);if(!same(c))return;tell(answer.changed?'Actualización guardada. Se conserva el mismo código y expediente.'+(answer.public_updated?' Ficha pública actualizada.':''):'La información no cambió.');if(answer.changed)notify(c);}
 catch{if(same(c)&&row===r)tell('No se confirmó la actualización. Recarga para verificar el estado antes de volver a guardar.',true);}
 finally{if(same(c)){saving=false;select.disabled=false;$('edit-reload').disabled=false;for(const input of form.elements)input.disabled=false;}}
 };
 return {open,reset,busy:()=>saving};
}
