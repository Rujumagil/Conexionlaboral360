(()=>{'use strict';
 const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
 function resolve(response,context,roles){
  const d=response?.data;
  if(response?.error||context.role!=='recruiter'||!uuid(context.user)||!uuid(context.workspace)||roles.get(context.workspace)!=='recruiter'||d?.workspace_id!==context.workspace||d?.recruiter_id!==context.user||d?.supported!==true||!uuid(d.messenger_workspace_id)||d.messenger_workspace_id===context.workspace||roles.get(d.messenger_workspace_id)!=='recruiter')return null;
  return Object.freeze({user:context.user,workspace:context.workspace,official:d.messenger_workspace_id});
 }
 function scope(current,mapping,choice,roles){
  if(mapping?.user===current.user&&mapping?.workspace===current.workspace&&roles.get(mapping.official)==='recruiter'&&roles.get(current.workspace)==='recruiter'&&choice==='official')return {...current,workspace:mapping.official,mirrored:true};
  return {...current,mirrored:false};
 }
 window.cl360SharedMessenger={resolve,scope};
})();