import {qualtiaFacts} from "./cl360-qualtia-facts.mjs?v=2";
// Only a literal true enables the single approved informational card.
const api="https://qwxydjotwhniahaovrff.supabase.co/rest/v1/rpc/cl360_qualtia_board_visible";
const publicKey="sb_publishable_17NekbDHp_ssL_Pf-CnqPg_v0acxqn3";
const readiness="https://qwxydjotwhniahaovrff.supabase.co/rest/v1/rpc/cl360_qualtia_intake_ready";
async function intakeAccepting(){
 try{
  const r=await fetch(readiness,{headers:{apikey:publicKey},cache:"no-store",signal:AbortSignal.timeout(3000)});
  return r.ok&&await r.json()===true;
 }catch{return false;}
}
export async function fetchQualtiaListing(){
 try{
  const r=await fetch(api,{headers:{apikey:publicKey},cache:"no-store",signal:AbortSignal.timeout(3500)});
  if(!r.ok||await r.json()!==true)return [];
  return [{slug:"qualtia-operario-produccion",name:"Operario de producción / Ayudante general",employer:"Qualtia",municipality:"San Nicolás de los Garza",state:"Nuevo León",area:"Producción",source:"eterni-qualtia",infoOnly:true,confirmedSalary:qualtiaFacts.salary,confirmedBenefits:qualtiaFacts.benefits,confirmedShift:qualtiaFacts.shift,confirmedRequirements:qualtiaFacts.schooling+" Transporte de empresa con 10 rutas o traslado por tus propios medios; confirma tu opción con THAY.",activities:["Apoyar en la línea de producción.","Seguir las normas de seguridad y calidad.","Mantener el orden en el área de trabajo."],accepts:await intakeAccepting()}];
 }catch{return [];}
}
