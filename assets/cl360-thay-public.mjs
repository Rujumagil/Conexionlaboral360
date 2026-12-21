import {legacyBoardJobs,publicPlace} from "./cl360-public-jobs.mjs?v=detalle146";
// Input is the read-only public G&C projection. Never accept a recipient, workspace or title from the URL.
export function resolveThayJob(rows,params){
 if(!Array.isArray(params)||params.length!==1||!/^[a-z0-9-]{1,120}$/.test(params[0])||!Array.isArray(rows))return null;
 const hits=legacyBoardJobs(rows).filter(x=>x.slug===params[0]&&x.area==="Seguridad"&&x.zone&&x.activities?.length);
 if(hits.length!==1)return null;
 const v=hits[0];
 return Object.freeze({slug:v.slug,title:v.siteLabel||v.name,area:v.area,location:[v.zone,publicPlace(v)].filter((x,i,a)=>x&&a.indexOf(x)===i).join(", "),shift:"Por confirmar",activities:v.activities});
}
