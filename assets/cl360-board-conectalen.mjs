// Public allowlist of approved references, not customer identities or private source records.
const known=new Set(Array.from({length:14},(_,i)=>'CL-'+(101+i)));
const fields=['ref','title','location','area','shift','requirements','duties','contact_ready'];
const areas=new Set(['Logística','Almacén','Servicios','Administración','Mantenimiento','Seguridad','Atención a clientes']);
const validText=(s,max)=>typeof s==='string'&&s.trim()===s&&s.length>=2&&s.length<=max&&!/[\x00-\x1f\x7f]/.test(s);
export function conectalenBoardJobs(rows,readyRefs=[]){
 if(!Array.isArray(rows))return [];
 return rows.flatMap(r=>{
  if(!r||typeof r!=='object'||Object.keys(r).length!==fields.length||!fields.every(k=>Object.hasOwn(r,k))||!known.has(r.ref)||rows.filter(x=>x?.ref===r.ref).length!==1
    ||!validText(r.title,120)||!validText(r.location,120)||!areas.has(r.area)||!validText(r.shift,500)||!validText(r.requirements,700)||!validText(r.duties,500)||typeof r.contact_ready!=='boolean')return [];
  return [{slug:'cl360-vac-'+r.ref.slice(3),reference:r.ref,name:r.title,employer:'Rubén Martínez · Reclutamiento',zone:r.location,area:r.area,source:'cl360-confirmed-public',infoOnly:true,shift:r.shift,confirmedShift:r.shift,confirmedRequirements:r.requirements,confirmedBenefits:'Sueldo, prestaciones, disponibilidad y proceso se confirman con reclutamiento.',activities:[r.duties],contactReady:r.contact_ready,webReady:Array.isArray(readyRefs)&&readyRefs.includes(r.ref)}];
 });
}
export function conectalenMessengerFor(job,catalog){
 if(!job||!Array.isArray(catalog)||!catalog.includes(job)||catalog.filter(x=>x?.slug===job.slug).length!==1||job.source!=='cl360-confirmed-public'||job.contactReady!==true||!known.has(job.reference)||job.slug!=='cl360-vac-'+job.reference.slice(3))return null;
 return {href:'https://m.me/1265671229952551',reference:job.reference};
}
export function conectalenWebFor(job,catalog){
 if(!job||!Array.isArray(catalog)||!catalog.includes(job)||catalog.filter(x=>x?.slug===job.slug).length!==1||job.source!=='cl360-confirmed-public'||job.webReady!==true||!known.has(job.reference)||job.slug!=='cl360-vac-'+job.reference.slice(3))return null;
 return {href:'./postular/?vacante='+encodeURIComponent(job.reference),team:'Rubén Martínez'};
}
export async function fetchConectalenBoardListings(){
 try{
  const r=await fetch('https://qwxydjotwhniahaovrff.supabase.co/rest/v1/rpc/cl360_conectalen_board_listings',{headers:{apikey:'sb_publishable_17NekbDHp_ssL_Pf-CnqPg_v0acxqn3'},cache:'no-store',signal:AbortSignal.timeout(3500)});
  if(!r.ok)return [];
  const rows=await r.json();let ready=[];
  try{const response=await fetch('https://qwxydjotwhniahaovrff.supabase.co/rest/v1/rpc/cl360_conectalen_web_ready',{headers:{apikey:'sb_publishable_17NekbDHp_ssL_Pf-CnqPg_v0acxqn3'},cache:'no-store',signal:AbortSignal.timeout(3500)});if(response.ok){const x=await response.json();if(Array.isArray(x)&&x.every(v=>known.has(v))&&new Set(x).size===x.length)ready=x;}}catch{}
  return conectalenBoardJobs(rows,ready);
 }catch{return [];}
}
