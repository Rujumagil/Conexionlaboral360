(()=>{'use strict';
const el=(tag,txt)=>{const e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;return e};
const uuid=v=>typeof v==='string'&&/^[0-9a-f-]{36}$/i.test(v);
const valid=v=>v&&uuid(v.id)&&typeof v.code==='string'&&typeof v.title==='string'&&typeof v.location==='string'&&Number.isSafeInteger(v.target)&&v.target>=1&&v.target<=10000&&['active','closed'].includes(v.status);
function create(context,rpc,onSaved){
 const dialog=el('dialog');dialog.className='vacancy-editor-dialog';dialog.setAttribute('aria-labelledby','vacancy-editor-heading');document.body.append(dialog);
 let gen=0,working=false;
 function reset(){gen++;working=false;if(dialog.open)dialog.close();dialog.replaceChildren();}
 function same(n,c){const x=context();return n===gen&&x?.active&&x.workspace===c.workspace&&x.user===c.user;}
 dialog.addEventListener('cancel',e=>{if(working)e.preventDefault();else reset();});
 function field(label,name,type,value){const l=el('label',label),input=el('input');input.name=name;input.type=type;input.value=value;input.required=true;if(type==='number'){input.min='1';input.max='10000';input.step='1'}else{input.minLength=2;input.maxLength=120}l.append(input);return {l,input};}
 function open(v){reset();const c=context(),n=gen;if(!c?.active||!c.workspace||!c.user||!valid(v))return;
  const title=el('h2','Editar vacante'),caption=el('p',v.code+' · '+(v.status==='active'?'Activa':'Cerrada'));title.id='vacancy-editor-heading';
  const hint=el('p','Edita el catálogo interno CL360. La vacante conserva código, identificación, asignaciones e historial. La ficha de bolsa pública y anuncios no cambian automáticamente.');
  hint.className='hint';const form=el('form'),a=field('Nombre de vacante','title','text',v.title),b=field('Zona / municipio (sin domicilio exacto)','location','text',v.location),t=field('Plazas objetivo confirmadas','target','number',String(v.target));
  const status=el('p','');status.setAttribute('role','status');status.setAttribute('aria-live','polite');const buttons=el('div');buttons.className='vacancy-editor-actions';const close=el('button','Cancelar'),save=el('button','Guardar cambios');close.type='button';save.type='submit';save.className='primary';
  close.onclick=()=>{if(!working)reset()};buttons.append(close,save);form.append(a.l,b.l,t.l,el('p','Si necesitas cambiar turno, requisitos o descripción pública, realiza esa edición en la operación de ficha pública (no incluida aquí).'),status,buttons);dialog.append(title,caption,hint,form);
  form.onsubmit=async e=>{e.preventDefault();if(working||!same(n,c))return;const fields={title:a.input.value.trim(),location:b.input.value.trim(),target:Number(t.input.value)};if(fields.title.length<2||fields.title.length>120||fields.location.length<2||fields.location.length>120||!Number.isSafeInteger(fields.target)||fields.target<1||fields.target>10000){status.textContent='Revisa los datos y plazas del 1 al 10000.';return;}
   working=true;save.disabled=close.disabled=true;status.textContent='Guardando información autorizada…';
   try{const expected={title:v.title,location:v.location,target:v.target,status:v.status};const r=await rpc('cl360_saas_edit_vacancy',{p_workspace:c.workspace,p_vacancy:v.id,p_expected:expected,p_title:fields.title,p_location:fields.location,p_target:fields.target});if(!same(n,c))return;if(r.error||r.data?.id!==v.id||typeof r.data.changed!=='boolean')throw Error();working=false;reset();await onSaved();}
   catch{if(same(n,c)){working=false;save.disabled=close.disabled=false;status.textContent='No se confirmó el cambio. Si la vacante cambió o el permiso terminó, cancela y actualiza antes de volver a intentar.';}}
  };
  dialog.showModal();a.input.focus();
 }
 return {open,reset};
}
window.cl360VacancyEditor={create,valid};
})();
