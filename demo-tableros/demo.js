
'use strict';
const el=id=>document.getElementById(id);
const orgs={
 norte:{name:'Empresa Norte · Demo',jobs:['Auxiliar de almacén','Ventas de sucursal'],team:['Reclutadora 1','Reclutador 2','Reclutadora 3']},
 centro:{name:'Empresa Centro · Demo',jobs:['Atención a clientes','Soporte técnico'],team:['Reclutadora 1','Reclutadora 4']}
};
const names=['Postulaciones','Preentrevistas','Entrevistas con resultado','Asistencias','Contrataciones'];
const stageDates=['14 dic · 09:00','15 dic · 09:20','16 dic · 11:00','16 dic · 11:30','18 dic · 16:00'];
const stages=['Postulación registrada','Andy registró la preentrevista','RH cerró el resultado de entrevista','RH confirmó la asistencia','RH registró la contratación'];
const seq=[4,1,3,0,2,1,0,0,3,2,0,1];
const data=Object.entries(orgs).flatMap(([company,o],c)=>o.jobs.flatMap((_,job)=>o.team.flatMap((actor,r)=>['this','last'].flatMap((period,p)=>Array.from({length:6+(c+job+r+p)%3},(_,i)=>({id:(c?'C':'N')+'-'+(job+1)+(r+1)+(p+1)+'-'+(i+1),company,job,actor,period,booked:(i+job+r)%2===1,stage:seq[(i+job+r+p+c)%seq.length]}))))));
const state={company:'norte',job:'all',period:'this',role:'personal',show:2,selected:null,recruiter:null,busy:false};
const actors=()=>orgs[state.company].team;
const allowed=r=>r.company===state.company&&(state.role==='leader'||r.actor===actors()[0])&&(state.job==='all'||r.job===Number(state.job));
const rows=()=>data.filter(r=>allowed(r)&&r.period===state.period);
const measures=rs=>names.map((_,i)=>rs.filter(r=>r.stage>=i).length);
const ratio=(a,b)=>b?Math.round(100*a/b)+' %':'—';
const current=()=>data.filter(r=>allowed(r)&&r.period==='this');
const urgent=()=>current().filter(r=>r.stage===1&&!r.booked);
const count=(n,s)=>n+' '+s;
let previous=[], focusAfter=null;
function status(t){el('live').textContent=t;}
function opts(){
 el('company').innerHTML=Object.entries(orgs).map(([k,o])=>'<option value="'+k+'">'+o.name+'</option>').join('');
 el('company').value=state.company;
 el('job').innerHTML='<option value="all">Todas las vacantes</option>'+orgs[state.company].jobs.map((j,i)=>'<option value="'+i+'">'+j+'</option>').join('');
 el('job').value=state.job;
}
function render({animate=false}={}){
 el('app').classList.toggle('animate',animate);const isLead=state.role==='leader', rr=rows(), totals=measures(rr);
 el('personal').setAttribute('aria-pressed',String(!isLead));el('leader').setAttribute('aria-pressed',String(isLead));
 el('heading').textContent=isLead?'Panel del líder de reclutamiento':'Mi centro de reclutamiento';
 el('sub').textContent=isLead?'Resultados agregados del equipo de esta empresa.':'Mis candidatos, vacantes y próximos pasos.';
 const values=[totals[0],totals[2],ratio(totals[3],totals[2]),totals[4]];
 const titles=['Postulaciones','Entrevistas con resultado','Tasa de asistencia','Contrataciones'];
 const hints=['Entraron en el periodo',count(totals[2]-totals[3],'inasistencias'),totals[3]+' de '+totals[2]+' con resultado','Con contratación registrada'];
 const keys=[0,2,3,4];
 let markup='<div class="cards">'+values.map((num,i)=>'<button class="card '+(animate&&previous[i]!==num?'changed ':'')+(!isLead&&state.show===keys[i]?'active':'')+'" data-stage="'+keys[i]+'"><span class="label">'+titles[i]+'</span><span class="n">'+num+'</span><small>'+hints[i]+'</small></button>').join('')+'</div>';
 previous=values;
 const pending=urgent().length;const awaiting=current().filter(r=>r.stage===1&&r.booked).length;
 markup+='<section class="signal" aria-label="Prioridades de hoy"><div><b>Requiere atención hoy</b><p>'+pending+' preentrevistas por revisar · '+awaiting+' entrevistas sin resultado. La agenda de hoy no cambia con el periodo de resultados.</p></div><button data-today>Ver prioridades</button></section>';
 markup+='<div class="columns"><section class="panel"><h2>De la postulación a la contratación</h2><p class="quiet">Personas que llegaron a cada etapa en el periodo, dentro de los filtros.</p><div class="bars" aria-label="Avance por etapa">'+totals.map((n,i)=>'<button class="bar" data-stage="'+i+'"><span>'+names[i]+'</span><span class="rail" aria-hidden="true"><span class="fill" style="--w:'+((totals[0]?n/totals[0]:0)*100)+'%"></span></span><b>'+n+'</b></button>').join('')+'</div><p class="insight">'+(totals[0]?totals[1]+' de '+totals[0]+' postulaciones llegaron a preentrevista; '+(totals[0]-totals[1])+' todavía no llegaron a esta etapa.':'No hay postulaciones para estos filtros.')+'</p></section>';
 if(isLead){
  const recruiters=actors().map(name=>({name,totals:measures(rr.filter(r=>r.actor===name)),pending:urgent().filter(r=>r.actor===name).length}));
  const r=recruiters.find(x=>x.name===state.recruiter);
  markup+='<section class="panel"><h2>Avance de mi equipo</h2><p class="quiet">Selecciona un reclutador para ver resultados agregados. No se abren expedientes desde esta vista.</p><div class="team">'+recruiters.map((p,i)=>'<button data-recruiter="'+i+'" aria-pressed="'+(p===r)+'"><strong>'+p.name+'</strong><span><b>'+p.totals[2]+'</b>Entrevistas</span><span><b>'+p.totals[4]+'</b>Contratos</span><span><b>'+p.pending+'</b>Por revisar hoy</span></button>').join('')+'</div>'+(r?'<div class="detail"><h3>'+r.name+'</h3><p>'+r.totals[0]+' postulaciones · '+r.totals[1]+' preentrevistas · '+ratio(r.totals[3],r.totals[2])+' de asistencia ('+r.totals[3]+'/'+r.totals[2]+')</p><p class="quiet">Siguiente acción: '+(r.pending?'revisar '+r.pending+' preentrevistas.':'sin preentrevistas pendientes.')+'</p></div>':'')+'</section>';
 } else {
  const list=(state.show==='today'?urgent():rr.filter(r=>r.stage>=state.show)), selected=list.find(r=>r.id===state.selected);
  markup+='<section class="panel"><h2>'+(state.show==='today'?'Prioridades de hoy':names[state.show])+' · '+list.length+'</h2><p class="quiet">Abre un expediente para ver qué pasó y qué sigue.</p><div class="tally">'+(list.length?list.map(r=>'<button data-record="'+r.id+'" aria-pressed="'+(selected===r)+'"><span><b>Expediente demo '+r.id+'</b><small>'+orgs[r.company].jobs[r.job]+'</small></span><span aria-hidden="true">›</span></button>').join(''):'<p class="empty">No hay expedientes para esta selección.</p>')+'</div>';
  if(selected)markup+='<section class="detail" aria-label="Historial del expediente"><h3>Historial · '+selected.id+'</h3><ol class="timeline">'+(selected.booked&&selected.stage===1?[...stages.slice(0,2),'RH agendó la entrevista']:stages.slice(0,selected.stage+1)).map((s,i)=>'<li><small>'+stageDates[i].replace(/^\d+/,d=>selected.period==='last'?String(Number(d)-7):d)+'</small><p>'+(selected.stage===2&&i===2?'RH registró inasistencia':s)+'</p></li>').join('')+'</ol><b>Siguiente paso: </b>'+['Completar la preentrevista',(selected.booked?'Registrar resultado de la entrevista':'RH revisa la preentrevista'),'Valorar reprogramación','Registrar decisión','Confirmar fecha de ingreso'][selected.stage]+'</section>';
  markup+='</section>';
 }
 markup+='</div><section class="panel agenda"><h2>Agenda de hoy</h2><p class="quiet">Vista de '+orgs[state.company].name+(state.job==='all'?' · Todas las vacantes':' · '+orgs[state.company].jobs[Number(state.job)])+'.</p><ul><li>'+pending+' preentrevistas pendientes de revisión.</li><li>'+awaiting+' entrevistas agendadas sin resultado.</li><li>'+current().filter(r=>r.stage===2).length+' casos con inasistencia para valorar reprogramación.</li></ul></section>';
 el('app').innerHTML=markup;
 if(focusAfter){el('app').querySelector(focusAfter)?.focus();focusAfter=null;}
}
function clearSelection(){state.selected=null;state.recruiter=null;state.show=2;}
function changeRole(role){if(state.busy)return;state.role=role;clearSelection();status('Vista '+(role==='leader'?'del líder':'del reclutador')+' · '+orgs[state.company].name);render({animate:true});}
el('personal').onclick=()=>changeRole('personal');el('leader').onclick=()=>changeRole('leader');
el('company').onchange=e=>{state.company=e.target.value;state.job='all';clearSelection();opts();status('Mostrando únicamente '+orgs[state.company].name);render({animate:true});};
el('job').onchange=e=>{state.job=e.target.value;clearSelection();status(state.job==='all'?'Mostrando todas las vacantes de esta empresa.':'Filtro aplicado: '+orgs[state.company].jobs[Number(state.job)]);render({animate:true});};
el('period').onchange=e=>{state.period=e.target.value;clearSelection();status('Periodo actualizado. La agenda de hoy no cambió.');render({animate:true});};
el('app').onclick=e=>{
 const b=e.target.closest('button'); if(!b)return;
 if(b.hasAttribute('data-today')){if(state.role==='leader'){el('app').querySelector('.team button')?.focus();}else{state.show='today';state.selected=null;focusAfter='[data-today]';render();}return;}
 if(b.dataset.recruiter!==undefined){state.recruiter=actors()[Number(b.dataset.recruiter)];focusAfter='[data-recruiter="'+b.dataset.recruiter+'"]';render();return;}
 if(b.dataset.record){state.selected=b.dataset.record;focusAfter='[data-record="'+b.dataset.record+'"]';render();return;}
 if(b.dataset.stage!==undefined){const n=Number(b.dataset.stage);if(state.role==='leader'){status(names[n]+': '+measures(rows())[n]+' en el periodo. Consulta el desglose agregado por reclutador abajo.');el('app').querySelector('.team button')?.focus();}else{state.show=n;state.selected=null;focusAfter=(b.classList.contains('card')?'.card':'.bar')+'[data-stage="'+n+'"]';render();}}
};
el('refresh').onclick=()=>{
 if(state.busy)return;
 state.busy=true;
 const controls=['company','job','period','refresh','personal','leader'].map(el);controls.forEach(c=>c.disabled=true);
 el('refresh').textContent='Actualizando…';status('Buscando un nuevo evento simulado…');
 setTimeout(()=>{
  const event=current().find(r=>r.stage===1&&r.booked);
  if(event){event.stage=3;}
  state.busy=false;controls.forEach(c=>c.disabled=false);el('refresh').textContent='Actualizar demo';
  status(event?'Actualización simulada: RH registró asistencia a una entrevista agendada. '+(state.period==='last'?'Solo cambió la agenda de hoy.':'Se actualizaron los indicadores de esta vista.'):'No hay más eventos simulados pendientes en estos filtros.');
  render({animate:true});
 },420);
};
opts();status('Los datos cambian según empresa, vacante, periodo y rol de demostración.');render();
