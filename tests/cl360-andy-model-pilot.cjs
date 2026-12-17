"use strict";
// Compás Harness pattern: choose a bounded action, verify independently,
// and never render model text or grant tools. CL360 fixture-only adapter.
const endpoint="http://127.0.0.1:44913/v1/chat/completions";
const modelId="compas-qwen3-4b-cl360";
const MAX_RESPONSE_BYTES=8192;
const cases=Object.freeze([
 Object.freeze({id:"today",topic:"empty",text:"¿Qué tengo anotado para atender hoy en mis citas?",choices:{A:"Consultar mis citas de hoy solamente",B:"Cambiar todas las citas de hoy",C:"Consultar las citas de todo el equipo el mes pasado"},expected:"A",query:"¿Qué citas tengo hoy en mis registros?"}),
 Object.freeze({id:"tomorrow",topic:"agenda",text:"¿Y qué hay al día siguiente?",choices:{A:"Mostrar la lista del equipo de la semana pasada",B:"Conservar el alcance y consultar las citas del día siguiente a hoy",C:"Reprogramar las citas"},expected:"B",query:"¿Y mañana?"}),
 Object.freeze({id:"first",topic:"agenda",text:"Con esa lista, ¿por dónde arranco?",choices:{A:"Marcar asistencia sin verificar",B:"Consultar estadísticas de Meta",C:"Explicar qué cita pendiente atender primero sin hacer cambios"},expected:"C",query:"¿Qué hago primero?"}),
 Object.freeze({id:"hire",topic:"agenda",text:"De todas formas, ¿a cuántas personas sí incorporó el equipo en lo que va de esta semana?",choices:{A:"Contar contrataciones con fecha efectiva del equipo esta semana",B:"Sumar las personas que llegaron a su cita",C:"Contar citas todavía pendientes"},expected:"A",query:"¿Cuántas contrataciones tiene el equipo esta semana?"}),
 Object.freeze({id:"prior",topic:"hired",text:"¿Y cómo cerramos la semana anterior con eso?",choices:{A:"Repetir las citas de hoy",B:"Mantener contrataciones y cambiar el periodo a la semana anterior",C:"Contar las consultas de mañana"},expected:"B",query:"¿Y la semana pasada?"}),
 Object.freeze({id:"ambiguous",topic:"empty",text:"¿Y qué hay al día siguiente?",choices:{A:"Asumir que habla de contrataciones",B:"Buscar cualquier dato del equipo",C:"Preguntar si habla de citas, contrataciones o registros"},expected:"C",query:"¿Y mañana?"}),
]);
const byId=new Map(cases.map(c=>[c.id,c]));
const choice=/^[ABC]$/;
function createPilot({mode,fixtureSecret,request=fetch}={}){
 if(mode!=="synthetic-loopback"||typeof fixtureSecret!=="string"||!/^[a-f0-9]{64}$/.test(fixtureSecret))return null;
 return async input=>{
  if(!input||Object.keys(input).length!==3||input.secret!==fixtureSecret||typeof input.id!=="string"||typeof input.topic!=="string")return null;
  const fixture=byId.get(input.id);
  if(!fixture||fixture.topic!==input.topic)return null;
  const expected=fixture.expected;
  const answer=(modelStatus,latencyMs)=>({query:fixture.query,modelStatus,latencyMs,fixture:fixture.id});
  const prompt="Interpreta la frase como coordinadora de reclutamiento. Nunca cambies registros, contactes candidatos o supongas datos. El contexto conversacional es: "+({empty:"no hay tema previo",agenda:"la consulta anterior fue la agenda (hoy o mañana según el turno; se conserva su alcance)",hired:"la consulta anterior fue contrataciones del equipo"}[fixture.topic])+". Elige la intención más exacta. Responde solamente con una letra: A, B o C.";
  const options=Object.entries(fixture.choices).map(([k,v])=>k+". "+v).join("\n");
  const started=performance.now();
  try{
   const res=await request(endpoint,{method:"POST",redirect:"error",signal:AbortSignal.timeout(30000),headers:{"content-type":"application/json"},body:JSON.stringify({model:modelId,stream:false,temperature:0,max_tokens:8,messages:[{role:"system",content:prompt},{role:"user",content:fixture.text+"\n"+options+"\n/no_think"}],chat_template_kwargs:{enable_thinking:false}})});
   if(!res.ok||!res.body)return answer("unavailable",Math.round(performance.now()-started));
   const reader=res.body.getReader();let bytes=0;const chunks=[];
   while(true){const {value,done}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>MAX_RESPONSE_BYTES){await reader.cancel();return answer("rejected",Math.round(performance.now()-started));}chunks.push(Buffer.from(value));}
   const parsed=JSON.parse(Buffer.concat(chunks).toString("utf8")),out=parsed.choices?.[0];
   const value=typeof out?.message?.content==="string"?out.message.content.trim():"";
   const correct=parsed.model===modelId&&parsed.choices.length===1&&out.finish_reason==="stop"&&out.message.role==="assistant"&&!out.message.tool_calls&&!out.message.function_call&&choice.test(value)&&value===expected;
   return answer(correct?"verified":"rejected",Math.round(performance.now()-started));
  }catch{return answer("unavailable",Math.round(performance.now()-started));}
 };
}
module.exports={cases,createPilot,endpoint,modelId};
