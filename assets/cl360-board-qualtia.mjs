// Only a literal true enables the single approved informational card.
const api="https://qwxydjotwhniahaovrff.supabase.co/rest/v1/rpc/cl360_qualtia_board_visible";
const publicKey="sb_publishable_17NekbDHp_ssL_Pf-CnqPg_v0acxqn3";
export async function fetchQualtiaListing(){
 try{
  const r=await fetch(api,{headers:{apikey:publicKey},cache:"no-store",signal:AbortSignal.timeout(3500)});
  if(!r.ok||await r.json()!==true)return [];
  return [{slug:"qualtia-operario-produccion",name:"Operario de producción / Ayudante general",employer:"Qualtia",municipality:"San Nicolás de los Garza",state:"Nuevo León",area:"Producción",infoOnly:true}];
 }catch{return [];}
}
