export function normal(value) {
 return String(value??"").normalize("NFD").replace(/\p{M}/gu,"").toLocaleLowerCase("es-MX").trim();
}
export function selectJobs(jobs,filters={}) {
 const q=normal(filters.query);
 const {area,zone,slug}=filters;
 return jobs.filter(job=>{
  if(slug && job.slug!==slug || area && job.area!==area || zone && job.zone!==zone) return false;
  return !q || normal([job.name,job.area,job.zone,job.shift].join(" ")).includes(q);
 });
}
export function shareURL(page,slug) {
 const url=new URL("./",page);
 url.searchParams.set("vacante",slug);
 url.hash="vacantes";
 return url;
}
