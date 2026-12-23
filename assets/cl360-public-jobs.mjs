export function normal(value) {
 return String(value??"").normalize("NFD").replace(/\p{M}/gu,"").toLocaleLowerCase("es-MX").trim();
}
export function selectJobs(jobs,filters={}) {
 const terms=v=>normal(v).split(/[\s,]+/).filter(Boolean);
 const {area,zone,slug}=filters;
 return jobs.filter(job=>{
  if((slug && job.slug!==slug) || (area && job.area!==area) || (zone && job.zone!==zone)) return false;
  const what=normal([job.name,job.siteLabel,job.employer,job.area,job.zone,job.shift].join(" "));
  const where=normal([job.municipality,job.state,job.zone,job.modality].join(" "));
  return terms(filters.query).every(t=>what.includes(t)) && terms(filters.location).every(t=>where.includes(t));
 });
}
export function shareURL(page,slug) {
 const url=new URL("./",page);
 url.searchParams.set("vacante",slug);
 url.hash="vacantes";
 return url;
}
export function publicPlace(job) {
 return [job.municipality,job.state].filter(Boolean).join(", ") || job.zone || "Ubicación por confirmar";
}
// Reviewed general labels for the existing G&C workspace only. These are not street addresses.
// Miravalle municipality confirmed by the account owner. Revolución uses the Guadalajara
// reference already present in the public listing. Do not derive a municipality from a free-text address.
const GC_GUARD_ACTIVITIES = Object.freeze([
 "Controlar ingresos y salidas.",
 "Realizar rondines de vigilancia.",
 "Registrar incidencias en bitácora y documentar con evidencia fotográfica."
]);
const GC_PUBLIC_ZONES = new Map([
 ["coto-la-cima", {zone:"Miravalle", municipality:"San Pedro Tlaquepaque", state:"Jalisco"}],
 ["obra-sutaj", {zone:"Revolución", municipality:"Guadalajara", state:"Jalisco"}],
 ["coto-magnolias", {zone:"San Agustín"}],
 ["coto-montero", {zone:"Zona del Parián"}],
 ["servicio-colon", {zone:"Zona de Colón / Centro Sur"}]
]);
// The caller fetches only the existing G&C public workspace, without operational addresses.
export function legacyBoardJobs(rows) {
 return rows.filter(x=>x && typeof x.slug==="string" && x.slug.trim() && typeof x.title==="string" && x.title.trim()).map(x=>({
  slug:x.slug,
  name:x.area==="Seguridad"?"Guardia de seguridad":x.title,
  siteLabel:x.area==="Seguridad"?x.title:"",
  employer:"G&C Seguridad Privada",
  source:"gc-board",
  employerLogo:"../assets/cl360-employers/gc-seguridad-privada.webp",
  area:typeof x.area==="string"?x.area:"",
  ...(GC_PUBLIC_ZONES.get(x.slug)||{}),
  ...(GC_PUBLIC_ZONES.has(x.slug)&&x.area==="Seguridad"?{activities:GC_GUARD_ACTIVITIES}:{})
 }));
}

export function isLegacyThayEntry(job){
 return !!job&&job.source==="gc-board"&&job.area==="Seguridad"&&GC_PUBLIC_ZONES.has(job.slug)
  &&typeof job.zone==="string"&&job.zone.length>0&&Array.isArray(job.activities)&&job.activities.length>0;
}
// Public routes are derived only from known server-side publication adapters.
// An unknown/duplicate listing is never sent to a default recruiting team.
export function thayApplicationFor(job,catalog){
 if(!job||!Array.isArray(catalog)||!catalog.includes(job)||catalog.filter(row=>row?.slug===job.slug).length!==1)return null;
 if(isLegacyThayEntry(job)&&job.intakeReady===true)return {href:"../asistente/?vacante="+encodeURIComponent(job.slug)+"&asistente=thay",team:"G&C"};
 if(job.source==="eterni-qualtia"&&job.slug==="qualtia-operario-produccion"&&job.accepts===true)return {href:"./qualtia/",team:"Eterni"};
 if(job.source==="eterni-liverpool"&&job.slug==="liverpool-ayudante-chofer"&&job.accepts===true)return {href:"./liverpool/",team:"Eterni"};
 return null;
}


// Company-scoped notice registry. A draft never appears on the deployed job board.
// A future reviewer may mark this exact version approved only after operational
// retention/ARCO, responsible-party and vacancy-specific content verification.
const GC_NOTICE = Object.freeze({
 version:"gc-candidatos-2026-12-23-v1",
 href:"../aviso-gc-candidatos/",
 controller:"Agencia de Servicios de Seguridad Privada G&C, S.A. de C.V.",
 status:"draft"
});
export function jobPrivacyNoticeFor(job,catalog,{includeDraft=false}={}){
 if(!job||!Array.isArray(catalog)||!catalog.includes(job)||catalog.filter(row=>row?.slug===job.slug).length!==1)return null;
 if(!isLegacyThayEntry(job))return null;
 return GC_NOTICE.status==="approved"||includeDraft===true?GC_NOTICE:null;
}

const searchText=value=>typeof value==="string"?value.replace(/[\x00-\x1f\x7f]/g," ").trim().slice(0,120):"";
const searchFields=[["q","query"],["ubicacion","location"],["area","area"]];
export function boardSearchFromURL(page) {
 const url=new URL(page);
 return Object.fromEntries(searchFields.map(([param,key])=>[key,searchText(url.searchParams.get(param))]));
}
export function writeBoardSearch(page,criteria) {
 const url=new URL(page);
 for(const [param,key] of searchFields){
  const value=searchText(criteria[key]);
  if(value)url.searchParams.set(param,value);
  else url.searchParams.delete(param);
 }
 return url;
}
