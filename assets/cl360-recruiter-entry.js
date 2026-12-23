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
 function canonicalUrl(workspace=null){return "/saas/recruiter/"+(workspace===GC?"?workspace="+GC:"")+"#inicio";}
 function plainHome(location){return ["/crm/","/crm","/crm/index.html"].includes(location?.pathname)&&!location?.search&&!location?.hash;}
 function decision({location,member,authorized,source,assigned,canonicalIntakeReady=false}){
  if(!legacyAllowed(member))return spaces(authorized).length?{redirect:canonicalUrl(),link:null,ready:false}:{redirect:null,link:null,ready:false};
  if(!gcRecruiter(authorized))return {redirect:null,link:null,ready:false};
  const reconciled=catalogReady(source,assigned);
  const ready=reconciled&&canonicalIntakeReady===true;
  return {redirect:ready&&plainHome(location)?canonicalUrl(GC):null,link:canonicalUrl(GC),ready,reconciled};
 }
 function selectWorkspace(authorized,prior,requested){
  const rows=spaces(authorized);
  return rows.find(x=>x.id===prior)?.id??rows.find(x=>x.id===requested)?.id??rows[0]?.id??null;
 }
 function historyAllowed({workspace,role,member}){return workspace===GC&&role==="recruiter"&&legacyAllowed(member);}
 return Object.freeze({GC,LEGACY,SLUGS,codeFor,spaces,legacyAllowed,gcRecruiter,catalogReady,canonicalUrl,plainHome,decision,selectWorkspace,historyAllowed});
});
