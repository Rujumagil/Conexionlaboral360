// Trusted internal worker; NOT a public Edge route. Do not schedule against real files until
// the retention operator workflow has been verified and hold changes are serialized.
const ids=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export async function reviewDue({rpc}){
 const items=await rpc('dossier_file_purge_due',{});
 if(!Array.isArray(items)||items.length>50)throw Error('invalid_batch');
 return items.map(x=>{
  if(!ids.test(x.workspace_id)||!ids.test(x.application_id)||!ids.test(x.id)||x.path!==x.workspace_id+'/'+x.application_id+'/'+x.id)throw Error('invalid_scope');
  return {workspace_id:x.workspace_id,application_id:x.application_id,id:x.id,path:x.path};
 });
}
export async function removeReviewed({rpc,removeFromStorage,reviewed,authorized=false}){
 if(!authorized||!Array.isArray(reviewed)||!reviewed.length||reviewed.length>50)throw Error('explicit_review_required');
 const seen=new Set();let confirmed=0;
 for(const x of reviewed){
  if(!ids.test(x.workspace_id)||!ids.test(x.application_id)||!ids.test(x.id)||x.path!==x.workspace_id+'/'+x.application_id+'/'+x.id||seen.has(x.path))throw Error('invalid_scope');
  seen.add(x.path);
 }
 for(const x of reviewed){
  const args={p_w:x.workspace_id,p_a:x.application_id,p_did:x.id};
  const path=await rpc('dossier_file_purge_recheck',args);
  if(path!==x.path)continue; // legal hold, wrong state or changed scope
  await removeFromStorage('cl360-private-dossiers',path);
  await rpc('dossier_file_purged',args);
  confirmed++;
 }
 return confirmed;
}
