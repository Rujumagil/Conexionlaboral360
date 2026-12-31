import {mobilitySummary,routeSuggestions,assessMobility} from '../../assets/cl360-mobility.mjs';
const $=id=>document.getElementById(id), today='2027-01-04', dates={verified_on:'2026-12-31',valid_until:'2027-01-31'}, days=['mon','tue','wed','thu'];
const complete=days.map(day=>({day,arrival_compatible:true,return_compatible:true}));
const profile={...dates,transport:'yes',own_transport:false,zones:['Zona Norte QA','Zona Centro QA'],shift_days:days,routes:[
 {id:'norte',name:'Ruta Norte QA',...dates,zones:['Zona Norte QA'],stops:[{id:'norte-a',name:'Parada A QA',service:complete}]},
 {id:'centro',name:'Ruta Centro QA',...dates,zones:['Zona Centro QA'],stops:[{id:'centro-a',name:'Parada B QA',service:complete.slice(0,3)}]}
]};
function ask(question,choices){$('question').textContent=question;$('options').replaceChildren();for(const [label,fn] of choices){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=fn;$('options').append(b)}}
function finish(selection){const r=assessMobility(profile,selection,today);$('options').replaceChildren();$('question').textContent='Resultado de movilidad';$('result').textContent=(r.status==='confirmed'?'Movilidad confirmada: ':'Revisión humana: ')+r.reason+' Puedes continuar con el proceso; no es una decisión de contratación.';$('restart').hidden=false;}
function zone(z){const matches=routeSuggestions(profile,z,today);if(!matches.length){finish({method:'unknown'});return;}ask('THAY: Encontré opciones en tu zona. Elige una ruta.',matches.map(r=>[r.name,()=>selectRoute(r.id)]).concat([['No puedo verificar una ruta',()=>finish({method:'unknown'})]]))}
function selectRoute(id){const stops=profile.routes.find(r=>r.id===id).stops;ask('THAY: ¿Qué parada de esta ruta puedes utilizar?',stops.map(s=>[s.name,()=>ask('THAY: ¿Puedes llegar a esta parada por tu cuenta?', [['Sí, es accesible',()=>finish({method:'company',route_id:id,stop_id:s.id,accessible:true})],['Necesito verificarla',()=>finish({method:'company',route_id:id,stop_id:s.id,accessible:false})]])]));}
function start(){$('result').textContent='';$('restart').hidden=true;ask('THAY: '+mobilitySummary(profile,today).label+'. ¿En qué zona aproximada vives?',profile.zones.map(z=>[z,()=>zone(z)]).concat([['Otra zona',()=>finish({method:'unknown'})],['Puedo llegar por mis propios medios',()=>finish({method:'own',can_commute:true})]]));}
$('restart').onclick=start;start();
