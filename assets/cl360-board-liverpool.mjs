import {liverpoolFacts} from "./cl360-liverpool-facts.mjs?v=1";
export async function fetchLiverpoolListing(){
 try{
  const r=await fetch("https://qwxydjotwhniahaovrff.supabase.co/rest/v1/rpc/cl360_liverpool_intake_ready",{headers:{apikey:"sb_publishable_17NekbDHp_ssL_Pf-CnqPg_v0acxqn3"},cache:"no-store",signal:AbortSignal.timeout(3500)});
  if(!r.ok||await r.json()!==true)return [];
  return [{slug:"liverpool-ayudante-chofer",name:"Ayudante de chofer",employer:"Liverpool",municipality:"San Pedro Tlaquepaque",state:"Jalisco",area:"Logística",source:"eterni-liverpool",infoOnly:true,accepts:true,confirmedSalary:liverpoolFacts.salary,confirmedBenefits:liverpoolFacts.benefits,confirmedShift:liverpoolFacts.shift,confirmedRequirements:"Experiencia como ayudante de chofer y conocimiento de la ciudad.",activities:["Apoyar en las entregas y en la carga y descarga de mercancía."]}];
 }catch{return [];}
}
