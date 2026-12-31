// Mobility evidence is advisory. Never reject an applicant on their address.
// No address, coordinates, or raw candidate text is persisted by this module.
const allowed=new Set(['yes','no','unknown']);
const norm=s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').trim().toLocaleLowerCase('es-MX');
const text=(s,max=100)=>typeof s==='string'&&s.trim()===s&&s.length>0&&s.length<=max&&!/[\x00-\x1f\x7f]/.test(s);
const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
function fresh(record,today){
 return validDate(record?.verified_on)&&validDate(record?.valid_until)&&validDate(today)&&record.verified_on<=today&&today<=record.valid_until;
}
export function mobilitySummary(mobility,today=new Date().toISOString().slice(0,10)){
 const mode=allowed.has(mobility?.transport)?mobility.transport:'unknown';
 const verified=fresh(mobility,today);
 const zones=verified&&mode==='yes'&&Array.isArray(mobility.zones)?[...new Set(mobility.zones.filter(x=>text(x)))].slice(0,20):[];
 return {mode:verified?mode:'unknown',label:verified&&mode==='yes'?'Transporte de empresa':verified&&mode==='no'?'Sin transporte de empresa':'Transporte por confirmar',zones,own:verified&&typeof mobility.own_transport==='boolean'?mobility.own_transport:null,verified,ownReview:verified&&mobility?.own_transport_review===true,thursdayReview:verified&&mobility?.thursday_review===true};
}
export function assessMobility(profile,selection,today=new Date().toISOString().slice(0,10)){
 const summary=mobilitySummary(profile,today);
 // Candidate can continue even when no service or no route can be verified.
 const review=reason=>({status:'review',reason,screening:'revisar'});
 if(!selection||selection.method==='unknown')return review('Traslado por confirmar con reclutamiento.');
 if(!summary.verified)return review('La información de movilidad requiere actualización.');
 if(summary.thursdayReview)return review('El horario del jueves se valida en entrevista presencial.');
 if(selection.method==='own')return summary.own===true&&selection.can_commute===true
  ?{status:'confirmed',reason:'Traslado propio permitido y confirmado por el candidato.',screening:'si'}
  :review('Verificar si se permite el traslado por cuenta propia.');
 if(selection.method!=='company'||summary.mode!=='yes')return review('No hay transporte de empresa confirmado para esta opción.');
 const route=Array.isArray(profile.routes)?profile.routes.find(r=>r.id===selection.route_id):null;
 if(!route||!fresh(route,today)||!text(selection.stop_id))return review('Ruta o parada pendiente de verificar.');
 const stop=Array.isArray(route.stops)?route.stops.find(s=>s.id===selection.stop_id):null;
 if(!stop||selection.accessible!==true)return review('Confirma que puedes llegar a la parada.');
 const required=Array.isArray(profile.shift_days)?profile.shift_days:[];
 if(!required.length||!Array.isArray(stop.service)||!required.every(day=>stop.service.some(s=>s.day===day&&s.arrival_compatible===true&&s.return_compatible===true)))return review('Confirma ida y regreso compatibles en todos los días del turno.');
 return {status:'confirmed',reason:'Parada accesible y servicio de ida y regreso verificado.',screening:'si',route_id:route.id,stop_id:stop.id};
}
export function routeSuggestions(profile,zone,today=new Date().toISOString().slice(0,10)){
 const query=norm(zone);
 if(!text(query)||query.length<3)return [];
 if(mobilitySummary(profile,today).mode!=='yes')return [];
 return (Array.isArray(profile.routes)?profile.routes:[]).filter(r=>fresh(r,today)&&text(r.id)&&text(r.name)&&Array.isArray(r.zones)&&r.zones.some(z=>norm(z)===query)).map(r=>({id:r.id,name:r.name})).slice(0,3);
}
export function mobilityQuestion(job,today){
 const s=mobilitySummary(job?.mobility,today);
 // Maintain the existing screening contract; absent evidence never becomes a positive result.
 if(s.mode==='yes')return 'Esta vacante cuenta con transporte de empresa'+(s.zones.length?' en '+s.zones.join(', '):'')+'. '+(s.thursdayReview?'Las rutas del jueves se validan en entrevista presencial. ':'')+(s.ownReview?'El transporte por cuenta propia está sujeto a validación presencial. ':'')+'¿Puedes llegar al trabajo en un horario compatible? Si necesitas confirmar una ruta, selecciona revisar.';
 if(s.mode==='no')return 'Esta vacante no cuenta con transporte de empresa. ¿Puedes trasladarte por tus propios medios en un horario compatible?';
 return 'Para empezar, ¿puedes trasladarte a '+job.zone+'?';
}
