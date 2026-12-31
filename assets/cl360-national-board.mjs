import {mobilitySummary} from "./cl360-mobility.mjs?v=mobility2";
import {fetchConectalenBoardListings,conectalenMessengerFor,conectalenWebFor} from "./cl360-board-conectalen.mjs?v=mobility2";
import {fetchEterniFreelanceListings,freelanceMessengerFor,freelanceWebFor} from "./cl360-board-eterni-freelance.mjs?v=clab360-1";
import {fetchLiverpoolListing} from "./cl360-board-liverpool.mjs?v=1";
import {selectJobs,shareURL,publicPlace,legacyBoardJobs,thayApplicationFor,boardSearchFromURL,writeBoardSearch,placeLabel,suggestionsFor,suggestedSearchURL,searchRecovery} from "./cl360-public-jobs.mjs?v=discovery1";
import {fetchLegacyJobs,fetchGcThayReady} from "./cl360-board-legacy.mjs?v=thay-routing1";
import {fetchQualtiaListing} from "./cl360-board-qualtia.mjs?v=qual-facts1";
const $=id=>document.getElementById(id);
const board=$("board"), list=$("job-grid"), detail=$("job-detail"), status=$("job-status");
const form=$("job-filters"), keyword=$("job-search"), locationField=$("job-location"), area=$("job-area");
let jobs=[], ready=false;
let selected="",similar="";
function restoreSearch(){
 const url=new URL(window.location.href);
 selected=url.searchParams.get("vacante")??"";
 similar=url.searchParams.get("similar")??"";
 const filters=boardSearchFromURL(url);
 keyword.value=filters.query;
 locationField.value=filters.location;
 if(ready)area.value=[...area.options].some(o=>o.value===filters.area)?filters.area:"";
}
restoreSearch();
function make(tag,cls,value){
 const el=document.createElement(tag);
 if(cls)el.className=cls;
 if(value)el.textContent=value;
 return el;
}
function setSelection(slug,{push=false}={}){
 selected=slug;
 const url=new URL(window.location.href);
 if(slug)url.searchParams.set("vacante",slug);
 else url.searchParams.delete("vacante");
 if(push)url.hash="vacantes";
 if(url.href!==window.location.href)history[push?"pushState":"replaceState"](null,"",url);
}
function focusDetail(){
 detail.querySelector("h2")?.focus({preventScroll:true});
 detail.scrollIntoView({block:"nearest"});
}
function changeFilters(){
 const url=writeBoardSearch(window.location.href,{query:keyword.value,location:locationField.value,area:area.value});
 url.searchParams.delete("vacante");url.searchParams.delete("similar");
 selected="";similar="";
 if(url.href!==window.location.href)history.replaceState(null,"",url);
 if(ready)render();
}
form.addEventListener("submit",event=>{
 event.preventDefault();changeFilters();if(ready)$("vacantes").scrollIntoView({block:"start"});
});
area.addEventListener("change",changeFilters);
$("job-reset").addEventListener("click",()=>{form.reset();area.value="";changeFilters();});
window.addEventListener("popstate",()=>{
 restoreSearch();
 if(ready)render();
});
function applyCriteria(criteria){
 keyword.value=criteria.query||"";locationField.value=criteria.location||"";area.value=criteria.area||"";changeFilters();
 $("result-heading").focus({preventScroll:true});$("vacantes").scrollIntoView({block:"start"});
}
function renderDetail(job,{offerSelection=false}={}){
 detail.replaceChildren();
 detail.hidden=!job&&!offerSelection;
 if(!job){
  if(offerSelection)detail.append(make("h2","detail-placeholder","Selecciona una vacante"),make("p","muted","Abre Ver detalles para conocer el puesto antes de postularte."));
  return;
 }
 const back=make("button","quiet detail-back","Volver a resultados");
 back.type="button";
 back.onclick=()=>{
  setSelection("");render();
  const link=[...list.querySelectorAll("a")].find(el=>el.dataset.slug===job.slug);
  link?.focus();
 };
 const title=make("h2","",job.name); title.tabIndex=-1;
 const employer=make("div","detail-employer");
 if(job.employerLogo){
  const logo=make("img","detail-employer-logo");
  logo.src=job.employerLogo;logo.alt="";logo.width=336;logo.height=229;logo.decoding="async";
  employer.append(logo);
 }
 const identity=make("div","detail-employer-identity");
 identity.append(make("p","detail-employer-name",job.employer),make("p","muted",publicPlace(job)));
 employer.append(identity);
 detail.append(back,make("span","chip",job.area||"Vacante"),title,employer);
 const route=thayApplicationFor(job,jobs)||freelanceWebFor(job,jobs)||conectalenWebFor(job,jobs);
 const salary=job.confirmedSalary||(job.source==="gc-board"?"Se informa en entrevista":"Por confirmar con reclutamiento");
 const quick=make("div","candidate-quick");
 const pay=make("div","candidate-pay");pay.append(make("span","","Sueldo"),make("strong","",salary));
 const quickShift=make("div","candidate-pay");quickShift.append(make("span","","Horario"),make("strong","",job.confirmedShift||"Por confirmar"));
 quick.append(pay,quickShift);detail.append(quick);
 if(route){const topApply=make("a","button apply candidate-apply","Postularme con THAY");topApply.href=route.href;detail.append(topApply,make("p","detail-note","Sin cuenta ni carga de documentos. Preentrevista breve y revisión humana."));}
 const meta=make("div","detail-section");
 meta.append(make("h3","","Sobre la vacante"));
 if(job.infoOnly)meta.append(make("p","",(job.source==="eterni-freelance"||job.source==="cl360-confirmed-public")?"Reclutamiento gestionado por CLab360.":"Reclutamiento gestionado por Eterni."));
 if(job.source==="eterni-freelance"){meta.append(make("p","","Referencia "+job.reference+" · "+job.openings+(job.openings===1?" plaza disponible":" plazas disponibles")));meta.append(make("p","","Ten lista tu documentación laboral y tu CV actualizado para mostrarlos al reclutador en la entrevista presencial. CL360 solo registra si están listos o pendientes; no recibe ni almacena copias, archivos, fotos ni números de documentos."));}
 if(job.source==="cl360-confirmed-public")meta.append(make("p","","Oportunidad confirmada para consulta. Disponibilidad, condiciones finales y fecha de entrevista se verifican con reclutamiento."));
 if(job.siteLabel)meta.append(make("p","","Servicio: "+job.siteLabel));
 if(job.zone && publicPlace(job)!==job.zone)meta.append(make("p","","Zona: "+job.zone));

 const conditions=make("div","detail-section");
 conditions.append(make("h3","","Condiciones"));
 const terms=make("dl","detail-terms");
 const mobility=mobilitySummary(job.mobility);
 for(const [label,value] of [
  ["Turno",job.confirmedShift||"Por confirmar con reclutamiento"],
  ["Transporte",mobility.label],
  ...(mobility.thursdayReview?[["Jueves","Ruta por confirmar en entrevista presencial"]]:[]),
  ...(mobility.ownReview?[["Traslado propio","Sujeto a validación presencial"]]:[]),
  ...(mobility.zones.length?[["Zonas de cobertura",mobility.zones.join(" · ")]]:[]),
  ["Sueldo",salary],
  ["Pago y prestaciones",job.confirmedBenefits||(job.infoOnly?"No publicados":"Consulta las condiciones de esta vacante")],
  ...(job.confirmedRequirements?[["Requisitos",job.confirmedRequirements]]:[])
 ]){
  const term=make("div","detail-term");
  term.append(make("dt","",label),make("dd","",value));terms.append(term);
 }
 conditions.append(terms);
 const activities=make("div","detail-section");
 if(job.activities?.length){
  activities.append(make("h3","","Qué harás"));
  const duties=make("ul","detail-duties");
  for(const duty of job.activities)duties.append(make("li","",duty));
  activities.append(duties);
 }
 const next=make("div","detail-section");
 const messenger=freelanceMessengerFor(job,jobs)||conectalenMessengerFor(job,jobs);
 if(route)next.append(make("h3","","Cómo postularte"),make("p","",job.source==="cl360-confirmed-public"?"Conversa con THAY directamente en CL360. Te hará una preentrevista breve; CLab360 revisará tu postulación. No necesitas Messenger ni enviar documentos.":"Responde una preentrevista breve con THAY. El equipo de "+route.team+" revisará tu postulación y te confirmará los siguientes pasos."));
 else if(messenger)next.append(make("h3","",job.source==="cl360-confirmed-public"?"Consultar con reclutamiento":"Cómo postularte"),make("p","","Escribe al Messenger oficial de Conexión Laboral 360 e indica la referencia "+messenger.reference+". CLab360 revisará tu interés. No envíes documentos ni datos sensibles por chat."));
 else next.append(make("h3","","Postulaciones en preparación"),make("p","","La entrevista de THAY todavía no está disponible para esta vacante."));
 const actions=make("div","detail-actions");
 if(route){
  const apply=make("a","button apply","Postularme");
  apply.href=route.href;actions.append(apply);
  if(messenger){const alt=make('a','quiet','Consultar por Messenger');alt.href=messenger.href;alt.rel='noopener noreferrer';actions.append(alt,make('p','detail-note','Indica la referencia '+messenger.reference+' si eliges Messenger.'));}
 }else if(messenger){
  const consult=make("a","button apply","Consultar por Messenger");
  consult.href=messenger.href;consult.rel="noopener noreferrer";actions.append(consult);
 }else if(job.source==="eterni-qualtia"&&job.slug==="qualtia-operario-produccion"){
  const preview=make("a","button apply","Probar entrevista de THAY");
  preview.href="../demo-thay/qualtia/";
  actions.append(preview,make("p","detail-note","Demostración sin datos reales. No envía postulaciones ni mensajes."));
 }
 const link=make("a","quiet","Abrir enlace para compartir");
 link.href=shareURL(window.location.href,job.slug).href;
 actions.append(link);
 const announcement=make("p","detail-note");
 announcement.setAttribute("role","status");
 if(navigator.clipboard){
  link.hidden=true;
  const button=make("button","quiet","Compartir vacante");button.type="button";
  button.onclick=async()=>{
   try{await navigator.clipboard.writeText(link.href);announcement.textContent="Enlace copiado.";}
   catch{link.hidden=false;announcement.textContent="Abre el enlace para compartir esta vacante."; }
  };actions.append(button);
 }
 detail.append(meta,conditions);
 if(job.activities?.length)detail.append(activities);
 detail.append(next,actions,announcement);
 const related=suggestionsFor(jobs,job,{limit:3});
 if(related.length){
  const section=make("section","detail-section related-jobs");section.setAttribute("aria-label","Otras vacantes");
  section.append(make("h3","","Otras vacantes que puedes explorar"),make("p","detail-note","Coincidencias por zona o área. Revisa los requisitos y el trayecto de cada una; cada vacante tiene su propia entrevista."));
  for(const {job:other,reason} of related){
   const a=make("a","related-job");a.href=shareURL(window.location.href,other.slug).href;
   a.append(make("strong","",other.name),make("span","",publicPlace(other)),make("small","",reason));
   a.onclick=e=>{if(e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();setSelection(other.slug,{push:true});render();focusDetail();};
   section.append(a);
  }
  const more=make("a","quiet","Ver todas las alternativas");more.href=suggestedSearchURL(window.location.href,job.slug).href;
  section.append(more);detail.append(section);
 }
}
function render(){
 const criteria={query:keyword.value,location:locationField.value,area:area.value};
 const linked=jobs.find(job=>job.slug===selected);
 const origin=similar?jobs.find(job=>job.slug===similar):null;
 const related=origin?suggestionsFor(jobs,origin):[];
 const results=origin?related.map(row=>row.job):selectJobs(jobs,criteria);
 $("result-heading").textContent=origin?"Alternativas para "+origin.name:"Vacantes publicadas";
 const shortcuts=$("job-shortcuts");shortcuts.replaceChildren();
 if(origin){const b=make("button","quiet shortcut","Ver todas las vacantes");b.type="button";b.onclick=()=>applyCriteria({});shortcuts.append(b);}
 if(!origin&&!criteria.location){
  const counts=new Map();
  for(const j of selectJobs(jobs,criteria)){const place=placeLabel(j);if(place)counts.set(place,(counts.get(place)||0)+1);}
  const choices=[...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],"es-MX")).slice(0,5);
  if(choices.length){shortcuts.append(make("span","shortcut-label","Explora por zona"));
   for(const [place] of choices){const count=selectJobs(jobs,{...criteria,location:place}).length;const b=make("button","quiet shortcut",place+" · "+count);b.type="button";b.onclick=()=>applyCriteria({...criteria,location:place});shortcuts.append(b);}
  }
 }
 const visible=linked&&!results.includes(linked)?[linked,...results]:results;
 list.replaceChildren();
 board.classList.toggle("has-selection",Boolean(linked));
 status.textContent=origin?"Opciones por zona o área; verifica el trayecto y requisitos. "+results.length+" alternativas.":similar&&!origin?"No podemos confirmar la vacante original. Explora las ofertas publicadas.":selected&&!linked?"Esa vacante ya no está publicada. Puedes explorar otras opciones."
  :visible.length===1?"1 vacante disponible.":visible.length+" vacantes disponibles.";
 if(!visible.length){
  const empty=make("div","empty");empty.append(make("p","",origin?"No encontramos otras vacantes en esa zona o área.":jobs.length?"No encontramos coincidencias con tus filtros.":"Por ahora no hay vacantes publicadas."));
  if(jobs.length){const actions=make("div","search-recovery");
   for(const suggestion of origin?[]:searchRecovery(jobs,criteria)){const b=make("button","quiet",suggestion.label+" · "+suggestion.count);b.type="button";b.onclick=()=>applyCriteria(suggestion.filters);actions.append(b);}
   const all=make("button","quiet","Ver todas las vacantes");all.type="button";all.onclick=()=>applyCriteria({});actions.append(all);empty.append(actions);
  }list.append(empty);
 }
 for(const job of visible){
  const card=make("article","job"), link=make("a","job-link");
  link.href=shareURL(window.location.href,job.slug).href;
  link.dataset.slug=job.slug;
  if(linked===job)link.setAttribute("aria-current","true");
  link.append(make("h3","",job.name),make("p","",[job.employer,publicPlace(job),job.municipality?job.zone:null].filter(Boolean).join(" · ")));
  if(job.siteLabel)link.append(make("p","",job.siteLabel));
  const match=origin?related.find(row=>row.job===job):null;if(match)link.append(make("p","match-label",match.reason));
  link.append(make("p","job-pay",job.confirmedSalary?"Sueldo: "+job.confirmedSalary:"Sueldo por confirmar"));
  const bottom=make("span","job-link-footer");
  if(job.area)bottom.append(make("span","chip",job.area));
  const mobility=mobilitySummary(job.mobility);
  if(mobility.mode!=="unknown")bottom.append(make("span","chip",mobility.label));
  if(freelanceWebFor(job,jobs)||conectalenWebFor(job,jobs))bottom.append(make("span","chip","Postulación web"));
  else if(freelanceMessengerFor(job,jobs)||conectalenMessengerFor(job,jobs))bottom.append(make("span","chip","Consulta por Messenger"));
  else if(thayApplicationFor(job,jobs))bottom.append(make("span","chip","Postulación web"));
  else bottom.append(make("span","chip","Postulaciones en preparación"));
  bottom.append(make("span","job-detail-label","Ver detalles"));
  link.append(bottom);
  link.onclick=event=>{
   if(event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
   event.preventDefault();setSelection(job.slug,{push:true});render();focusDetail();
  };
  card.append(link);list.append(card);
 }
 renderDetail(linked,{offerSelection:!selected&&visible.length>0});
}
try{
 const [legacy,qualtia,gcReady,liverpool,freelance,conectalen]=await Promise.allSettled([fetchLegacyJobs(),fetchQualtiaListing(),fetchGcThayReady(),fetchLiverpoolListing(),fetchEterniFreelanceListings(),fetchConectalenBoardListings()]);
 const info=qualtia.status==="fulfilled"?qualtia.value:[];
 if(liverpool.status==="fulfilled")info.push(...liverpool.value);
 if(freelance.status==="fulfilled")info.push(...freelance.value);
 if(conectalen.status==="fulfilled")info.push(...conectalen.value);
 if(legacy.status!=="fulfilled"&&!info.length)throw Error("catalog unavailable");
 jobs=[...(legacy.status==="fulfilled"?legacyBoardJobs(legacy.value).map(job=>({...job,intakeReady:gcReady.status==='fulfilled'&&gcReady.value===true})):[]),...info];
 for(const value of [...new Set(jobs.map(j=>j.area).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"es-MX"))){
  const option=make("option","",value);option.value=value;area.append(option);
 }
 ready=true;restoreSearch();render();
}catch{
 status.textContent="No pudimos consultar las vacantes. Intenta de nuevo más tarde.";
}finally{board.removeAttribute("aria-busy");}

function openLegacyHelp(){
 if(["#postulacion","#formulario","#contacto"].includes(window.location.hash)){
  const help=$("postulacion");help.open=true;
 }
}
window.addEventListener("hashchange",openLegacyHelp);
openLegacyHelp();

