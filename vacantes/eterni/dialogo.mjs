// One question at a time; no raw question or answer is retained or sent.
export const steps=job=>[
 {key:"traslado",question:"¿Puedes trasladarte a "+job.zone+" o necesitas revisar el trayecto?",options:[["si","Sí, puedo trasladarme"],["revisar","Necesito revisar el traslado"]]},
 {key:"experiencia",question:job.roleType==="logistica"?"¿Tienes más de tres años comprobables conduciendo quinta rueda?":job.roleType==="supervisor"?"¿Tienes al menos un año de experiencia supervisando servicios de seguridad privada?":job.roleType==="contabilidad"?"¿Tienes experiencia o conocimientos prácticos en pólizas contables, cargo y abono y conciliaciones bancarias?":job.roleType==="ventas"?"¿Tienes al menos seis meses de experiencia en ventas o atención a clientes?":job.roleType==="vending"?"¿Tienes experiencia conduciendo camionetas estándar de carga ligera y licencia vigente adecuada al vehículo?":job.roleType==="carga_ligera"?"¿Tienes experiencia conduciendo vehículos de carga de 3.5 toneladas?":job.roleType==="mantenimiento_general"?"¿Tienes experiencia en mantenimiento de inmuebles o manejo de herramientas?":job.roleType==="instalaciones"?"¿Has usado herramientas manuales o apoyado alguna instalación? No pasa nada si aún no tienes experiencia.":"¿Tienes experiencia en el puesto de "+job.name.toLocaleLowerCase("es-MX")+"?",options:[["si","Sí, tengo experiencia"],["no","Aún no cuento con esa experiencia"],["comentar","Prefiero comentarlo con CLab360"]]},
 {key:"disponibilidad",question:"¿Tienes disponibilidad para el turno de esta vacante?",options:[["disponible","Tengo disponibilidad"],["confirmar","Necesito confirmar el horario"]]},
 ...(job.roleType==="logistica"?[{key:"estudios",question:"¿Cuentas con secundaria concluida y certificado de estudios para mostrar en la entrevista presencial?",options:[["si","Sí, cuento con certificado"],["revisar","Necesito revisarlo"]]}]:[]),
 ...(["logistica","supervisor"].includes(job.roleType)?[{key:"licencia",question:job.roleType==="logistica"?"¿Tienes licencia federal B/E y constancia de aptitud médica vigentes? Solo confirma si las tienes, sin compartir información médica.":"¿Tienes licencia de manejo vigente y sabes conducir automóvil estándar?",options:[["si","Sí"],["revisar","Necesito confirmar"]]}]:[]),
 {key:"documentacion",question:job.roleType==="logistica"?"¿Tienes lista la documentación laboral: identificación, acta, CURP, RFC/constancia fiscal, NSS, comprobante de domicilio, certificado de estudios y cartas laborales para mostrar en la entrevista presencial?":"¿Tienes lista la documentación laboral: identificación, acta, CURP, RFC/constancia fiscal, NSS, comprobante de domicilio reciente y certificado de estudios para mostrar en la entrevista presencial?",options:[["completa","Sí, tengo mi documentación completa"],["revisar","Me falta o debo revisar algún documento"]]},
 {key:"cv",question:"¿Tienes tu CV actualizado y listo para mostrarlo en la entrevista presencial? Solo registra si está listo. No envíes CV, documentos, fotos, copias ni números de identificación a CL360 o THAY.",options:[["si","Sí, tengo mi CV"],["preparar","Necesito prepararlo"]]}
];
const norm=t=>String(t??"").slice(0,160).normalize("NFD").replace(/\p{M}/gu,"").toLocaleLowerCase("es-MX").trim();
export function classify(q,input,choice=false){
 const raw=String(input??""),s=norm(raw);
 if(choice&&q.options.some(([v])=>v===input))return {kind:"value",value:input};
 if(/\b(sueldo|salario|cuanto pagan|cuanto se paga|cuanto gano|cuanto ganaria|cuanto es el pago|cuanto se gana|cuanto me pagan|neto|bruto|cuanto ofrecen)\b/.test(s))return {kind:"salary"};
 if(/\b(prestaciones|beneficios)\b/.test(s))return {kind:"info",topic:"benefits"};
 if(/\b(horario|turno|jornada)\b/.test(s)&&(/\?|\b(cual|como|que)\b/.test(s)||/^(horario|turno)$/.test(s)))return {kind:"info",topic:"shift"};
 if(/\b(ubicacion|donde|direccion|requisitos|experiencia necesaria|funciones)\b/.test(s)&&(/\?|\b(cual|como|que|donde)\b/.test(s)||/^(ubicacion|requisitos|funciones)$/.test(s)))return {kind:"info",topic:/requisitos|experiencia necesaria/.test(s)?"requirements":/funciones/.test(s)?"activities":"zone"};
 if(/\b(humano|persona|reclutador|ruben)\b/.test(s))return {kind:"info",topic:"human"};
 if(!s||raw.includes("?")||/[0-9]{7,}/.test(s))return {kind:"clarify"};
 let value;
 if(q.key==="traslado"){
  if(/^(no|aun no|todavia no)\b|\b(lejos|revisar|confirmar|depende|sin transporte|no puedo)\b/.test(s))value="revisar";
  else if(/^(si|claro|afirmativo|por supuesto)\b|\b(me queda cerca|puedo trasladarme|puedo llegar)\b/.test(s))value="si";
 }else if(q.key==="experiencia"){
  if(/\b(prefiero|comentar|otro puesto)\b/.test(s))value="comentar";
  else if(/^(no|aun no|todavia no)\b|\b(sin experiencia|nunca|primera vez|no tengo)\b/.test(s))value="no";
  else if(/^(si|claro|afirmativo)\b|\b(tengo experiencia|he trabajado)\b/.test(s))value="si";
 }else if(q.key==='documentacion'){
  if(/^(no|aun no|todavia no)\b|\b(falta|revisar|incompleta)\b/.test(s))value='revisar';else if(/^(si|claro|afirmativo)\b|\b(completa|tengo todos)\b/.test(s))value='completa';
 }else if(q.key==='cv'){
  if(/^(no|aun no|todavia no)\b|\b(preparar|actualizar|no tengo)\b/.test(s))value='preparar';else if(/^(si|claro|afirmativo)\b|\b(tengo cv|actualizado)\b/.test(s))value='si';
 }else if(q.key==='licencia'||q.key==='estudios'){
  if(/^(no|aun no|todavia no)\b|\b(confirmar|revisar|vencida|falta)\b/.test(s))value='revisar';else if(/^(si|claro|afirmativo)\b/.test(s))value='si';
 }else if(q.key==='disponibilidad'){
  if(/^(no|aun no|todavia no)\b|\b(confirmar|necesito|depende|solo|revisar)\b/.test(s))value="confirmar";
  else if(/^(si|claro|afirmativo)\b|\b(disponibilidad|puedo trabajar|disponible)\b/.test(s))value="disponible";
 }
 return value?{kind:"value",value}:{kind:"clarify"};
}
