// Reuse THAY's existing bounded conversational classifier. No raw text is sent.
import {classify as classifyThay} from "../eterni/dialogo.mjs?v=clab360-1";
import {mobilityQuestion,mobilitySummary} from "../../assets/cl360-mobility.mjs?v=mobility2";
const q=(key,question,options)=>({key,question,options});
export function questions(job){
 const noExperience=/no se requiere experiencia|experiencia no necesaria|sin experiencia/i.test(job.confirmedRequirements);
 return [
 {...q("traslado",mobilityQuestion(job),mobilitySummary(job.mobility).thursdayReview||mobilitySummary(job.mobility).ownReview?[["revisar","Continuar y validar el traslado en entrevista"]]:[["si","Sí, puedo trasladarme"],["revisar","Necesito revisar el traslado"]]),...(mobilitySummary(job.mobility).thursdayReview||mobilitySummary(job.mobility).ownReview?{mandatoryReview:true}:{})},
 q("experiencia",(noExperience?"Aquí no se requiere experiencia previa. Aun así, ":"")+ "¿Tienes experiencia relacionada con el puesto de "+job.name.toLocaleLowerCase("es-MX")+"?",[["si","Sí, tengo experiencia"],["no","Aún no tengo experiencia"],["comentar","Prefiero comentarlo con CLab360"]]),
 q("disponibilidad","El horario publicado es: "+job.confirmedShift+" ¿Puedes cubrirlo?",[["disponible","Tengo disponibilidad"],["confirmar","Necesito confirmar el horario"]]),
 {...q("estudios","Estos son los requisitos publicados: "+job.confirmedRequirements+" ¿Cumples con la escolaridad indicada?",[["si","Sí, cumplo la escolaridad"],["revisar","Necesito confirmarla"]]),requirements:job.confirmedRequirements},
 ...(job.reference==="CL-101"?[q("licencia","¿Cuentas con la licencia E vigente y la antigüedad indicada? Solo confirma si la tienes; no compartas números ni documentos.",[["si","Sí, cumplo"],["revisar","Necesito confirmarlo"]])]:[]),
 q("documentacion",/^CL-1(2[89]|3[0-6])$/.test(job.reference)?"Sanmina requiere llevar físicamente INE original vigente, CURP, NSS oficial reciente, Constancia de Situación Fiscal 2026, acta de nacimiento, comprobantes de domicilio y estudios, y estado de cuenta bancario reciente. Carta de retención Infonavit solo si aplica. ¿Tienes los ocho documentos listos? Si falta alguno no podrás recibir cita ni pase hasta completarlos. No envíes datos ni archivos.":"¿Tienes lista la documentación laboral para presentarla directamente al reclutador en la entrevista presencial?",[["completa","Sí, la tengo lista"],["revisar","Me falta revisar algún documento"]]),
 q("cv","¿Tienes tu CV listo para mostrarlo presencialmente si te lo solicitan? No lo envíes por aquí.",[["si","Sí, lo tengo"],["preparar","Necesito prepararlo"]])];
}
export function interpret(question,raw,choice=false){
 if(choice)return question.options.some(([v])=>v===raw)?{kind:"value",value:raw}:{kind:"clarify"};
 const text=String(raw??"").normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().trim();
 if(!text||text.length>160||/\d(?:[ .()-]*\d){6,}|@|https?:\/\/|\b(curp|rfc|nss)\s*[:=]/i.test(text))return {kind:"clarify"};
 const result=classifyThay(question,raw);
 if(result.kind==="info"||result.kind==="salary")return result;
 if(question.mandatoryReview&&result.kind==="value")return {kind:"value",value:"revisar"};
 // An answer with qualifications needs confirmation rather than guessing.
 if(/\b(pero|aunque|tal vez|quizas|no se|creo que|si no)\b/.test(text))return {kind:"clarify"};
 if(question.key==="estudios"){
  const explicit=text.match(/^(?:yo )?(?:termine|conclui|complete|finalice) (?:la |el |mis estudios de )?(primaria|secundaria|bachillerato|preparatoria|licenciatura|ingenieria)[.!]?$/);
  const known=String(question.requirements||"").normalize("NFD").replace(/\p{M}/gu,"").toLowerCase();
  const match=known.match(/\b(primaria|secundaria|bachillerato|preparatoria) (?:concluida|concluido|terminada|terminado|completa|completo)\b/);
  const level={primaria:1,secundaria:2,bachillerato:3,preparatoria:3,licenciatura:4,ingenieria:4};
  // A conservative suggestion, never a certified qualification. Certificate/doc readiness is separate.
  if(explicit&&match&&level[explicit[1]]>=level[match[1]]&&!/\b(certificado|certificacion|constancia|titulo|cedula|tecnica|tecnico|licenciatura|ingenieria|o equivalente)\b/.test(known))return {kind:"confirm",level:explicit[1],minimum:match[1]};
  if(/\b(termine|conclui|tengo|complete|finalice)\b.*\b(primaria|secundaria|bachillerato|preparatoria|licenciatura|ingenieria|carrera)\b/.test(text))return {kind:"clarify"};
 }
 return result;
}
export function replyToFaq(topic,job){
 return ({benefits:job.confirmedBenefits,shift:job.confirmedShift,requirements:job.confirmedRequirements,activities:job.activities.join(" "),zone:job.zone,human:"Al finalizar, puedes autorizar que CLab360 te contacte. El equipo revisará la postulación."})[topic]||"CLab360 te confirmará ese dato.";
}
