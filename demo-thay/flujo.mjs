export const profile=Object.freeze({id:"thay",role:"reclutamiento",mode:"demo",runtimeEnabled:false});
const flow={
 inicio:["Hola, soy Thay, agente de IA de reclutamiento. Vamos a probar una vacante ficticia de auxiliar de almacén. ¿Qué te gustaría revisar?",[["turno","Conocer el turno"],["entrevista","Probar la preentrevista"],["persona","Pedir atención de RH"]]],
 turno:["En este ejemplo el turno es matutino. No tengo un sueldo confirmado. ¿Quieres ver cómo seguiría el proceso?",[["entrevista","Probar la preentrevista"],["persona","Pedir atención de RH"],["inicio","Volver al inicio"]]],
 entrevista:["La vacante de ejemplo es de turno matutino. ¿Ese horario te funciona?",[["matutino","Sí, me funciona"],["otro","Prefiero otro turno"],["persona","Prefiero hablar con RH"]]],
 matutino:["Gracias, anoto que el turno te funciona. El equipo confirma los siguientes pasos. ¿Cómo te llamas? Si quieres, agrega tu apellido. Usa el nombre ficticio de la demo.",[["consentimiento","Usar nombre ficticio"],["persona","Prefiero hablar con RH"]]],
 otro:["Gracias por decirme. RH puede revisar alternativas; esto no descarta tu postulación. ¿Cómo te llamas? Si quieres, agrega tu apellido. Usa el nombre ficticio de la demo.",[["consentimiento","Usar nombre ficticio"],["persona","Prefiero hablar con RH"]]],
 consentimiento:["¿Autorizas que el equipo de reclutamiento use tu número para llamarte o escribirte únicamente sobre esta vacante? Puedes seguir sin compartirlo.",[["telefono","Sí, autorizo"],["sin-telefono","Prefiero seguir sin teléfono"]]],
 telefono:["¿Cuál es tu número de teléfono? Serviría para dar seguimiento a esta vacante. En la demo usa el número ficticio; no escribas datos reales.",[["resumen","Usar teléfono ficticio"],["sin-telefono","No compartir teléfono"]]],
 "sin-telefono":["Está bien. Sin teléfono, el equipo puede revisar tu caso por el canal en el que te postulaste. La demo no guarda datos ni envía mensajes.",[["inicio","Reiniciar"]]],
 resumen:["Este sería el resumen para RH: nombre de prueba «Prueba THAY» y teléfono ficticio, con autorización únicamente para esta vacante. El equipo revisa si corresponde agendar. La demo no envía mensajes ni registra una postulación.",[["inicio","Reiniciar"]]],
 persona:["En operación, RH revisaría el caso y se encargaría del siguiente paso. Esta demo no envió mensajes ni registró una postulación.",[["inicio","Reiniciar"]]]
};
export function step(id="inicio",shift=null){
 if(!Object.hasOwn(flow,id))id="inicio";
 const [base,choices]=flow[id];
 const p=shift==="matutino"||shift==="otro"?shift:null;
 const note=id==="resumen"||id==="sin-telefono"?p==="otro"?" Turno: solicita otra opción; dejar en revisión.":p==="matutino"?" Turno: confirma disponibilidad matutina.":"":"";
 return {id,shift:p,message:base+note,choices:choices.map(([id,label])=>({id,label}))};
}
export function advance(state,choice){
 const current=typeof state==="object"&&state!==null?step(state.id,state.shift):step(state);
 if(!current.choices.some(x=>x.id===choice))return current;
 const shift=choice==="inicio"?null:choice==="matutino"||choice==="otro"?choice:current.shift;
 return step(choice,shift);
}
