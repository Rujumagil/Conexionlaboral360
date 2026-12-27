export const families=[['guardia','Guardia de seguridad'],['monitorista','Monitorista'],['supervisor','Supervisor de seguridad'],['quinta','Operador de quinta rueda'],['produccion','Producción'],['chofer','Ayudante de chofer'],['contable','Contabilidad'],['ventas','Ventas'],['instalaciones','Instalaciones'],['mantenimiento','Mantenimiento'],['general','Otro puesto']];
const topics=[['funciones','Funciones'],['horarios','Horarios'],['zona','Ubicación'],['prestaciones','Prestaciones'],['requisitos','Requisitos objetivos'],['documentacion','Documentación'],['sueldo','Sueldo en entrevista'],['entrevista','Entrevista'],['seguimiento','Seguimiento']];
export const vacancyQuestions=[
 ['title','¿Cómo se llama el puesto?','Ej. Auxiliar de almacén'],
 ['location','¿En qué municipio o zona se trabaja?','Evita domicilios personales.'],
 ['family','¿Qué tipo de trabajo es?','Selecciona el área que describe el puesto.',families],
 ['openings','¿Cuántas plazas hay disponibles?','Escribe un número entero, de 1 a 10,000.'],
 ['schedule','¿Qué horario o turnos ofrecemos?','Ej. Lunes a sábado; disponibilidad de horario.'],
 ['functions','¿Qué hará la persona en este puesto?','Describe dos o tres funciones importantes.'],
 ['education','¿Qué escolaridad se necesita?','Si no hay requisito obligatorio, indícalo.'],
 ['experience','¿Qué experiencia o habilidad laboral es necesaria?','Distingue lo indispensable de lo deseable.'],
 ['requirements','¿Qué otros requisitos indispensables debe cumplir?','Solo requisitos relacionados con el puesto; no datos personales.'],
 ['benefits','¿Qué prestaciones o beneficios se ofrecen?','El sueldo no se publicará.'],
 ['code','¿Qué referencia interna usaremos?','Escribe un código único, por ejemplo CL360-ALM-001.']
];
export function knowledgeQuestions(vacancies=[]){return [
 ['vacancy_code','¿Este conocimiento aplica a todas las vacantes o a una sola?','Elige el alcance.',[['','Todas las vacantes'],...vacancies.map(v=>[v.code,v.title+' · '+v.code])]],
 ['topic','¿Qué tipo de pregunta suele hacer el candidato?','Elige un tema.',topics],
 ['question','¿Cómo pregunta normalmente el candidato?','Usa un ejemplo genérico, sin datos de candidatos.'],
 ['answer','¿Qué debería responder THAY?','Escribe la respuesta institucional para revisión; sin teléfonos ni identificadores.']
];}
export function nextQuestion(kind,payload,vacancies=[]){return (kind==='vacancy'?vacancyQuestions:knowledgeQuestions(vacancies)).find(q=>!(q[0] in payload))??null;}
export const labelFor=(key)=>({title:'Puesto',location:'Zona',family:'Área',openings:'Plazas',schedule:'Horario',functions:'Funciones',education:'Escolaridad',experience:'Experiencia',requirements:'Requisitos',benefits:'Prestaciones',code:'Referencia',vacancy_code:'Alcance',topic:'Tema',question:'Pregunta',answer:'Respuesta'})[key]??key;
export function parseAnswer(kind,key,input,vacancies=[]){
 const q=(kind==='vacancy'?vacancyQuestions:knowledgeQuestions(vacancies)).find(x=>x[0]===key);
 if(!q)throw Error('Pregunta desconocida.');
 let s=String(input??'').trim();if(q[3]){if(!q[3].some(x=>x[0]===s))throw Error('Selecciona una opción.');return s;}
 if(key==='openings'){if(!/^\d{1,5}$/.test(s)||Number(s)<1||Number(s)>10000)throw Error('Indica un número de 1 a 10,000.');return Number(s);}
 if(key==='code')s=s.toUpperCase();
 if(!s||s.length>(['functions','requirements','benefits','answer'].includes(key)?600:key==='question'?180:120)||[...s].some(c=>c.charCodeAt(0)<32||c.charCodeAt(0)===127)||/\d{7,}|@|https?:\/\//i.test(s))throw Error('Escribe información laboral breve, sin datos personales, teléfonos ni enlaces.');
 if(kind==='vacancy'&&/[$€£]\s*\d|\d[\d.,]*\s*(?:mxn|pesos|d[oó]lares|usd)/i.test(s))throw Error('El sueldo no se publica en la ficha. Se informa durante la entrevista.');
 if(key==='question'){const n=s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[¿?¡!.,;:]/g,' ').replace(/\s+/g,' ').trim();if(n.length<8||!/^(que|cual|cuales|cuanto|cuanta|cuantos|cuantas|donde|cuando|como|hay|tienen|tiene|es|puedo|podria|me puedes|me pueden|horario|prestaciones|ubicacion|funciones)( |$)/.test(n))throw Error('Escribe una pregunta informativa completa, por ejemplo ¿Qué horario tienen?');}
 if(key==='code'&&!/^[A-Z0-9_-]{2,32}$/.test(s))throw Error('Usa letras, números y guiones, de 2 a 32 caracteres.');
 if(['requirements','education','experience','question','answer'].includes(key)&&/(edad máxima|edad mínima|sexo|género|embaraz|pensionad|religión|discapacidad|\b(?:curp|rfc|nss|ine|pasaporte)\b|domicilio personal)/i.test(s))throw Error('Describe solo requisitos objetivos relacionados con el puesto. No incluyas datos personales o criterios discriminatorios.');
 return s;
}
export function simulation(kind,payload){
 if(kind==='knowledge')return ['Candidato: '+(payload.question||'¿Podrías darme información?'),'THAY (simulación): '+(payload.answer||'Déjame confirmar el dato con reclutamiento.')];
 const t=payload.title||'la vacante',loc=payload.location||'la zona indicada';
 return ['THAY: Hola, soy THAY. ¿Qué puesto y zona te interesan?','Candidato: '+t,'THAY: Para continuar con tu postulación a '+t+', revisa el aviso de privacidad de la ficha. ¿Aceptas continuar?','THAY (tras consentimiento): ¿Puedes trasladarte a '+loc+' y cubrir el horario indicado?','THAY: ¿Tienes experiencia o habilidades relacionadas con el puesto?','THAY: ¿Cuentas con la escolaridad y documentación requerida? No compartas documentos por Messenger.','THAY: Gracias. El equipo de reclutamiento revisará tu información.'];
}

