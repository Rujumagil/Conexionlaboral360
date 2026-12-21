export async function fetchLegacyJobs(){
const url="https://qwxydjotwhniahaovrff.supabase.co/rest/v1/cl360_jobs?select=slug,title,area&workspace_id=eq.c7ab2a78-08e0-4a29-8a3b-fadaf244002f&status=eq.active&order=created_at.asc";
const response=await fetch(url,{headers:{"apikey":"sb_publishable_17NekbDHp_ssL_Pf-CnqPg_v0acxqn3"}});
 if(!response.ok) throw new Error("catalog unavailable");
 const result=await response.json();
 if(!Array.isArray(result)) throw new Error("invalid catalog");
 return result;
}

export async function fetchGcThayReady(){
 const url="https://qwxydjotwhniahaovrff.supabase.co/rest/v1/rpc/cl360_gc_thay_ready";
 try{
  const response=await fetch(url,{headers:{apikey:"sb_publishable_17NekbDHp_ssL_Pf-CnqPg_v0acxqn3"},cache:"no-store",signal:AbortSignal.timeout(3000)});
  return response.ok&&await response.json()===true;
 }catch{return false;}
}
