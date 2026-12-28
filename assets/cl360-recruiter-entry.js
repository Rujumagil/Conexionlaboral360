/* Shared, read-only entry decisions for CL360. Membership and every data read remain server-authorized. */
(function(root,factory){const entry=factory();if(typeof module==="object"&&module.exports)module.exports=entry;else root.cl360RecruiterEntry=entry;})(typeof globalThis==="object"?globalThis:this,function(){
 "use strict";
 const GC="055b611b-aefe-4f3b-a80e-74042f7ff166";
 const LEGACY="c7ab2a78-08e0-4a29-8a3b-fadaf244002f";
 const LEGACY_ROLES=new Set(["owner","admin","manager","sales","support"]);
 const SAAS_ROLES=new Set(["recruiter","supervisor"]);
 const SLUGS=Object.freeze(["coto-la-cima","coto-magnolias","coto-montero","obra-sutaj","servicio-colon"]);
 const codeFor=slug=>"GC-"+slug.toUpperCase();
 const uuid=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
 function spaces(value){
  if(!Array.isArray(value))return [];
  const rows=value.filter(x=>x&&uuid(x.id)&&SAAS_ROLES.has(x.role));
  if(new Set(rows.map(x=>x.id)).size!==rows.length)return [];
  return rows;
 }
 function legacyAllowed(member){return member?.status==="active"&&LEGACY_ROLES.has(member.role);}
 function gcRecruiter(value){return spaces(value).some(x=>x.id===GC&&x.role==="recruiter");}
 function catalogReady(source,assigned){
  if(!Array.isArray(source)||!Array.isArray(assigned)||source.length!==SLUGS.length||new Set(source.map(x=>x?.slug)).size!==source.length)return false;
  if(!source.every(x=>x.status==="active"&&SLUGS.includes(x.slug)))return false;
  if(!assigned.every(x=>x&&uuid(x.id)&&typeof x.code==="string"&&typeof x.title==="string"&&x.title.trim()&&typeof x.location==="string"&&x.location.trim()))return false;
  if(new Set(assigned.map(x=>x.code)).size!==assigned.length||new Set(assigned.map(x=>x.id)).size!==assigned.length)return false;
  return SLUGS.every(slug=>assigned.some(x=>x.code===codeFor(slug)));
 }
 const routeAreas=Object.freeze({vacantes:"vacantes",candidatos:"candidatos",pipeline:"candidatos",conversaciones:"conversaciones",seguimientos:"seguimientos",fly:"prioridades",ajustes:"inicio"});
 function canonicalUrl(workspace=null,area="inicio"){return "/saas/recruiter/"+(uuid(workspace)?"?workspace="+workspace:"")+"#"+(["inicio",...Object.values(routeAreas)].includes(area)?area:"inicio");}
 function plainHome(location){return ["/crm/","/crm","/crm/index.html"].includes(location?.pathname)&&(!location?.search||location.search==="?elegir=1")&&!location?.hash;}
 function defaultArea(location){
  if(plainHome(location))return "inicio";
  // An explicit historic query or bookmark stays where its original record can be opened.
  if(location?.search||location?.hash)return null;
  const match=/^\/crm\/(vacantes|candidatos|pipeline|conversaciones|seguimientos|fly|ajustes)(?:\/index\.html|\/)?$/.exec(location?.pathname||"");
  return match?routeAreas[match[1]]:null;
 }
 function decision({location,member,authorized,source,assigned,canonicalIntakeReady=false}){
  const rows=spaces(authorized);if(!rows.length)return {redirect:null,link:null,ready:false};
  const preferred=gcRecruiter(rows)?GC:null,area=defaultArea(location);
  const link=canonicalUrl(preferred),reconciled=preferred===GC&&catalogReady(source,assigned);
  // The design choice is independent of whether historical intake has been migrated.
  // The old operation still requires its own membership and explicit navigation.
  const ready=reconciled&&canonicalIntakeReady===true;
  if(!legacyAllowed(member))return {redirect:canonicalUrl(preferred,area||"inicio"),link:null,ready:false};
  return {redirect:area?canonicalUrl(preferred,area):null,link,ready,reconciled};
 }
 function selectWorkspace(authorized,prior,requested){
  const rows=spaces(authorized);
  return rows.find(x=>x.id===prior)?.id??rows.find(x=>x.id===requested)?.id??rows[0]?.id??null;
 }
 function historyAllowed({workspace,role,member}){return workspace===GC&&role==="recruiter"&&legacyAllowed(member);}
 return Object.freeze({GC,LEGACY,SLUGS,codeFor,spaces,legacyAllowed,gcRecruiter,catalogReady,canonicalUrl,plainHome,defaultArea,decision,selectWorkspace,historyAllowed});
});
