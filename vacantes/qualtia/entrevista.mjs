import {commuteQuestion,commuteOptions,commuteStep} from "./rutas.mjs?v=1";
import {qualtiaFacts} from "../../assets/cl360-qualtia-facts.mjs?v=2";
// Local guided interview. Never transmit or store free text; map only to the screening allowlist.
export const steps = Object.freeze([
 { key:"traslado", question:commuteQuestion, options:commuteOptions},
 { key:"experiencia", question:"¿Has trabajado en producción o como ayudante general?", options:[["si","Sí, tengo experiencia"],["no","Aún no tengo experiencia"],["comentar","Prefiero comentarlo con Eterni"]]},
 { key:"disponibilidad", question:"¿Tienes disponibilidad para rolar turnos de 8 horas de lunes a sábado, o necesitas confirmar el horario?", options:[["disponible","Puedo revisar opciones de horario"],["confirmar","Necesito confirmar el horario"]]}
]);
const norm=text=>String(text??"").slice(0,160).normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().replace(/[^a-z0-9\s]/g," ").replace(/\s+/g," ").trim();
const yes=/^(?:si|claro|afirmativo|por supuesto|desde luego)(?:\s|$)/;
const no=/^(?:no|aun no|todavia no)(?:\s|$)/;
export const initial=()=>({index:0,answers:{},next:steps[0].question});
function info(text){
 const question=/\?|\b(cuanto|donde|que|cual|como|quisiera saber|me puedes decir|me dices|informacion|hay|tienen|incluye|cuantos|cuantas)\b/.test(text);
 const topic=text.replace(/\s*\?$/,"");
 if(!question&&!/^(sueldo|salario|prestaciones|beneficios|horarios?|turnos?|escolaridad|rutas?|transporte|requisitos|ayuno)$/.test(topic))return null;
 if(/\b(ruta|rutas|transporte|camion|camiones|parada|bajar|bajo|conductores|caseta|105|527|041|001|240)\b/.test(text))return qualtiaFacts.transport;
 if(/\b(prestaciones|beneficios|vales|cova|bono|aguinaldo|vacaciones|ahorro|kit)\b/.test(text)){
  return /\b(sueldo|salario|pago|pagan|paga|ganaria|ganan)\b/.test(text)?qualtiaFacts.salary+" "+qualtiaFacts.benefits:qualtiaFacts.benefits;
 }
 if(/\b(sueldo|salario|pago|pagan|paga|ganaria|ganan|neto|bruto|libres|impuestos)\b/.test(text))return qualtiaFacts.salary+" Eterni puede confirmar cuánto quedaría después de impuestos.";
 if(/\b(ayuno|ayunas|papeleria|documentos|doc|cita|entrevista)\b/.test(text))return qualtiaFacts.process;
 if(/\b(escolaridad|escuela|primaria|certificado|estudios|secundaria|requisitos|pedir|piden)\b/.test(text))return qualtiaFacts.schooling+" "+qualtiaFacts.process;
 if(/\b(turno|turnos|horario|horarios|horas|jornada|rotar|rolar)\b/.test(text))return qualtiaFacts.shift;
 if(/\b(donde|ubicacion|direccion|lugar)\b/.test(text))return "La vacante está en San Nicolás de los Garza, Nuevo León. Puedes preguntarme por las rutas o confirmar el punto de llegada con Eterni.";
 return null;
}
export function interpret(index,input){
 const q=steps[index], raw=String(input??""), text=norm(raw);
 if(!q||!text) return {kind:"clarify"};
 const faq=info(text+(raw.includes("?")?" ?":""));if(faq)return {kind:"faq",text:faq};
 if(/\b(humano|una persona|reclutador|hablar con alguien|hablar con eterni)\b/.test(text))return {kind:"faq",text:"Eterni puede revisar tu caso después de que autorices enviar la postulación. Este chat no abre una llamada ni envía mensajes a nadie."};
 let value;
 if(q.key==="traslado"){
  if(/\b(lejos|revisar|confirmar|no se|sin transporte|no puedo|por ver|depende|complica|no podria|no conozco)\b/.test(text)||no.test(text))value="revisar";
  else if(yes.test(text)||/\b(me queda cerca|puedo trasladarme|si puedo|tengo como llegar|puedo llegar|puedo ir)\b/.test(text))value="si";
 }else if(q.key==="experiencia"){
  if(/\b(prefiero|comentarlo|otro puesto|otra area|otra actividad)\b/.test(text))value="comentar";
  else if(no.test(text)||/\b(sin experiencia|nunca|primera vez|no tengo|no he trabajado|no trabaje)\b/.test(text))value="no";
  else if(yes.test(text)||/\b(trabaje|he trabajado|tengo experiencia|experiencia en|estuve de)\b/.test(text))value="si";
 }else{
  if(no.test(text)||/\b(necesito|confirmar|depende|solo|limitado|no se|complica|horario fijo|consultar|en la manana|por la tarde)\b/.test(text))value="confirmar";
  else if(yes.test(text)||/\b(cualquier|cualquiera|disponibilidad|horario flexible|abierto|puedo revisar|puedo rolar|puedo rotar|puedo trabajar en turnos)\b/.test(text))value="disponible";
 }
 return value?{kind:"value",value}:{kind:"clarify"};
}
const responses=[
 {si:"Perfecto, anoto que puedes trasladarte.",revisar:"Dejo el traslado por confirmar. Eso no te descarta."},
 {si:"Gracias, anoto tu experiencia.",no:"Gracias por decirlo. Puedes seguir; Eterni revisa cada caso.",comentar:"Lo dejo para que lo platiques con Eterni."},
 {disponible:"Anoto que puedes revisar opciones de horario.",confirmar:"Anoto que necesitas confirmar el horario; no voy a asumir un turno por ti."}
];
export function turn(state,input,{choice=false}={}){
 const q=steps[state.index];if(!q)return {state,message:"",done:true};
 if(q.key==="traslado"){
  const faq=info(norm(input)+(String(input).includes("?")?" ?":""));
  if(faq)return {state,message:faq+" "+q.question,done:false};
  const r=commuteStep(state,input);
  if(r.same)return {state,message:r.message,done:false};
  if(!r.value)return {state:{...state,transport:{pending:r.pending,codes:r.codes??[],options:r.options}},message:r.message,done:false};
  return {state:{index:1,answers:{...state.answers,traslado:r.value}},label:r.label,message:r.message+steps[1].question,done:false};
 }
 const result=choice&&q.options.some(x=>x[0]===input)?{kind:"value",value:input}:interpret(state.index,input);
 if(result.kind!=="value")return {state,message:result.kind==="faq"?result.text+" "+q.question:"No quiero interpretar mal tu respuesta. "+q.question,done:false};
 const index=state.index+1,done=index===steps.length;
 return {state:{index,answers:{...state.answers,[q.key]:result.value}},label:q.options.find(x=>x[0]===result.value)[1],message:responses[state.index][result.value]+" "+(done?"Ya tengo el resumen. Si quieres postularte, comparte tu nombre y teléfono abajo y autoriza el envío a Eterni.":steps[index].question),done};
}
