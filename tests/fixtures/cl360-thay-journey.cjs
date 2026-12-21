'use strict';
// Isolated test adapter only. Never bundle this file into a website or deploy as a public write API.
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
module.exports=async function proveThayFixtureRoutes({a,b,rpc,createVacancy,assignVacancy}){
 const catalog=new Map();
 for(const v of [a,b]){
  const id=await createVacancy(v);
  await assignVacancy(v,id);
  catalog.set(v.listing,Object.freeze({...v,id}));
 }
 const reviews=[];
 // A candidate selects an exact test listing, not a company name. Preferences inform review,
 // never switch the workspace or reject the person.
 async function screenAndDeliver({listing,name,zone,shift,consent,request=randomUUID()}){
  if(!consent)throw new Error('consent_missing');
  const v=catalog.get(listing);
  if(!v)throw new Error('unrecognized_listing');
  const {data:currentlyAssigned,error}=await rpc(v.recruiter,'cl360_saas_my_vacancies',{p_workspace:v.workspace});
  if(error||!currentlyAssigned?.some(x=>x.id===v.id))throw new Error('vacancy_assignment_unverified');
  const signals={zone:zone===v.zone?'coincide':'revisar',shift:shift===v.shift?'coincide':'revisar'};
  const result=await rpc(v.recruiter,'cl360_saas_create_linked_application',{p_workspace:v.workspace,p_request:request,p_name:name,p_phone:'',p_vacancy_id:v.id});
  if(result.error)throw new Error('handoff_failed');
  if(result.data.created)reviews.push({name,organization:v.organization,recipient:v.recipient,signals});
  return {app:result.data.id,request};
 }
 const prueba1={listing:a.listing,name:'prueva 1',zone:a.zone,shift:a.shift,consent:true};
 // Deliberate mismatch; this must land with the chosen vacancy's recruiter, marked for human review.
 const prueba2={listing:b.listing,name:'prueva 2',zone:b.zone,shift:a.shift,consent:true};
 await assert.rejects(screenAndDeliver({...prueba1,consent:false}),/consent_missing/);
 await assert.rejects(screenAndDeliver({...prueba2,listing:'unmapped-public-listing'}),/unrecognized_listing/);
 const one=await screenAndDeliver(prueba1);
 const duplicate=await screenAndDeliver({...prueba1,request:one.request});
 assert.equal(duplicate.app,one.app);
 await screenAndDeliver(prueba2);
 assert.equal(reviews.length,2);
 for(const [v,me,other] of [[a,'prueva 1','prueva 2'],[b,'prueva 2','prueva 1']]){
  const own=await rpc(v.recruiter,'cl360_saas_thay_queue',{p_workspace:v.workspace,p_vacancy:catalog.get(v.listing).id});
  assert.equal(own.error,null);
  assert.equal(own.data.pending_total,1);
  assert.deepEqual(own.data.entries.map(e=>e.name),[me]);assert.ok(!JSON.stringify(own.data).includes(other));
  const partner=v===a?b:a;
  const cross=await rpc(partner.recruiter,'cl360_saas_thay_queue',{p_workspace:v.workspace,p_vacancy:catalog.get(v.listing).id});
  assert.equal(cross.error.code,'42501');
 }
 assert.deepEqual(reviews[0].signals,{zone:'coincide',shift:'coincide'});
 assert.deepEqual(reviews[1].signals,{zone:'coincide',shift:'revisar'});
 return reviews;
};
