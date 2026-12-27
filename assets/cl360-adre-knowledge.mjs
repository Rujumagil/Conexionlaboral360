/* Public commercial facts only. No customer data, outbound requests or model calls. */
const links = Object.freeze({
  demo: { text: "Explorar la demo", href: "demo-tableros/" },
  diagnostic: { text: "Solicitar diagnóstico", href: "#solicitar-demo" },
  trial: { text: "Solicitar prueba con Google", href: "saas/alta/" },
  jobs: { text: "Ver vacantes", href: "vacantes/" },
  access: { text: "Acceso al sistema", href: "crm/?elegir=1" },
  register: { text: "Solicitar acceso", href: "saas/alta/" },
  privacy: { text: "Aviso de privacidad comercial", href: "https://proyectocompas.app/privacidad" },
});
const prompts = Object.freeze(["¿Cómo funciona?", "¿Qué planes tienen?", "¿Qué canales conecta?", "Quiero una demo"]);
const answer = (text, options=[], actions=[]) => ({text, options, actions: actions.map(k=>links[k])});
export const greeting=()=>answer("¡Hola! Soy ADRE, tu asistente comercial de Conexión Laboral 360. Te ayudo a conocer la plataforma y encontrar el siguiente paso para tu empresa. ¿Qué te gustaría saber?",prompts);
const normalize = input => String(input ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim().slice(0,600);
export function reply(input, prior="") {
  const s=normalize(input);
  if(!s)return {intent:"empty",...answer("¿Qué duda te gustaría resolver?",prompts)};
  let intent="unknown", result;
  // Separate applicants from corporate recruiting questions; don't request candidate data here.
  if (/\b(busco (empleo|trabajo)|quiero (trabajo|empleo|postularme)|postularme|solicitud de empleo|tienen (empleo|trabajo|vacantes)|me interesa (la|el) (vacante|puesto)|soy candidato|sueldo del puesto|mandar (mi )?cv)\b/.test(s)){
    intent="applicant";result=answer("¡Con gusto te oriento! Este espacio es de atención comercial para empresas. Si buscas empleo, consulta la bolsa y elige la vacante que te interese; ahí podrás iniciar tu postulación.",["¿Cómo funciona CL360?"],["jobs"]);
  } else if (/\b(ayuda humana|persona real|asesor humano|hablar con|contactar|contacto|telefono|humano|atencion personalizada|representante|whatsapp de ventas|solicitar diagnostico|quiero una cotizacion)\b/.test(s)){
    intent="human";result=answer("Con gusto. Puedes solicitar un diagnóstico comercial; nuestro equipo revisará tu necesidad y coordinará una demostración. No necesitas compartir tu teléfono ni documentos en este chat.",["¿Qué incluye el piloto?"],["diagnostic"]);
  } else if (/\b(a medida|desarrollo personalizado|implementacion especial|proyecto personalizado)\b/.test(s)){
    intent="custom";result=answer("Para una implementación a medida, el equipo realiza un diagnóstico para definir alcance, canales y requisitos antes de cotizar. Si solo quieres probar CL360, no necesitas ese cuestionario.",["Quiero una demo","¿Qué planes tienen?"],["diagnostic","trial"]);
  } else if (/\b(precio|precios|costo|costos|cuesta|coste|cotizacion|cotizar|planes|plan|paquete|mensualidad|cuota|presupuesto|pago|tarifa|cobran|factura)\b/.test(s)){
    intent="pricing";result=answer("El plan y su cotización dependen de tus vacantes, usuarios, canales y volumen de conversaciones. Revisamos esos puntos en el diagnóstico; no te daré un precio que no esté confirmado. ¿Reclutas para tu propia empresa o para varios clientes?",["Para mi empresa","Para varios clientes","Quiero una cotización"],["diagnostic"]);
  } else if (/\b(para mi empresa|empresa propia|recursos humanos|somos empresa|soy empresa|mi equipo)\b/.test(s)){
    intent="company";result=answer("Para un equipo interno, CL360 centraliza vacantes, expedientes, agenda, mensajes y seguimiento. ¿Qué necesitas resolver primero: atraer candidatos, organizar entrevistas o medir resultados?",["Captación de candidatos","Organizar entrevistas","Medir resultados"],["demo"]);
  } else if (/\b(varios clientes|agencia|agencias|freelance|consultoria|reclutador independiente)\b/.test(s)){
    intent="agency";result=answer("Si reclutas para varios clientes, la plataforma está pensada para separar cada operación y sus permisos. Así puedes seguir los candidatos y el trabajo del equipo autorizado. En el diagnóstico revisamos cómo organizar tus empresas.",["¿Cómo se separan los datos?","Medir resultados"],["demo","diagnostic"]);
  } else if (/\b(whatsapp|messenger|facebook|canal|canales|redes|integracion|integraciones|conectar|conecta)\b/.test(s)){
    intent="channels";result=answer("CL360 organiza la captación y el seguimiento de los canales habilitados. La disponibilidad de Messenger, web y otras conexiones se verifica por empresa; WhatsApp no se ofrece como conexión inmediata. ¿Te interesa revisar los canales de tu operación?",["Solicitar diagnóstico","¿Cómo funciona THAY?"],["diagnostic"]);
  } else if (/\b(privacidad|seguridad|datos|datos personales|permisos|aislamiento|separan|confidencial|proteccion)\b/.test(s)){
    intent="privacy";result=answer("Cada operación debe tener accesos autorizados. La información de postulantes se gestiona por el equipo correspondiente conforme a su aviso de privacidad. Este chat comercial no guarda ni transmite tus mensajes; no compartas datos personales aquí.",["¿Cómo solicito acceso?"],["privacy","diagnostic"]);
  } else if (/\b(thay|filtra|filtrar|preentrevista|filtro|viable|viables|seleccion|candidatos calificados|automatiza|automatizacion)\b/.test(s)){
    intent="thay";result=answer("THAY orienta a los candidatos y reúne información de su postulación para facilitar la revisión de RH. Sus capacidades se habilitan según el plan, los permisos y los canales verificados. Las decisiones de contratación siguen en manos del equipo; no prometemos un porcentaje de candidatos viables.",["¿Qué canales conecta?","¿Cómo funciona ANDY?"],["diagnostic"]);
  } else if (/\b(andy|coordinacion|coordinadora|administrar vacantes|publicar vacante|crear vacante|editar vacante)\b/.test(s)){
    intent="andy";result=answer("ANDY apoya al equipo de RH: organiza pendientes, ayuda a revisar el contexto y orienta sobre la siguiente acción del proceso. La configuración y publicación de vacantes dependen de los accesos autorizados.",["¿Cómo funciona THAY?","Quiero una demo"],["demo"]);
  } else if (/\b(reporte|reportes|indicador|indicadores|rendimiento|metricas|resultados|medir|tablero|dashboard|embudo)\b/.test(s)){
    intent="reporting";result=answer("El tablero permite consultar postulaciones, citas, asistencia, seguimientos y contrataciones por periodo, según el alcance y los permisos del equipo. Puedes explorar un ejemplo con datos ficticios y revisar qué métricas necesitas.",["Organizar entrevistas","Quiero una demo"],["demo","diagnostic"]);
  } else if (/\b(entrevista|entrevistas|agenda|citas|agendar|asistencia|seguimiento|seguimientos|expediente|documentacion|documentos)\b/.test(s)){
    intent="workflow";result=answer("CL360 conecta cada etapa del proceso: contacto, revisión de la postulación, agenda, asistencia, seguimiento y contratación. Tu equipo puede consultar el expediente y las tareas pendientes dentro de su operación.",["Medir resultados","¿Cómo funciona THAY?"],["demo"]);
  } else if (/\b(demo|demostracion|piloto|prueba|probar|ver la plataforma)\b/.test(s)){
    intent="demo";result=answer("Puedes explorar los tableros con datos ficticios sin registrarte. Si quieres probar CL360 con tu primera vacante, solicita la prueba de 30 días con Google, sin tarjeta ni cobros automáticos. El plazo empieza al activar tu acceso.",["¿Qué planes tienen?","¿Qué canales conecta?"],["demo","trial"]);
  } else if (/\b(acceso|registrar|registro|iniciar sesion|cuenta|contratar|alta|usuarios|activar|activacion|comprar|login)\b/.test(s)){
    intent="access";result=answer("Si tu empresa ya tiene acceso autorizado, entra al sistema. Si estás iniciando, solicita el acceso con Google o un diagnóstico; la activación no es automática.",["¿Qué planes tienen?","Quiero una demo"],["access","register","diagnostic"]);
  } else if (/\b(captacion de candidatos|atraer candidatos|recibir mas postulaciones)\b/.test(s)){
    intent="attraction";result=answer("Para captar candidatos, conviene definir una vacante clara, una zona y los canales disponibles. CL360 te permite organizar las postulaciones y su seguimiento desde esos canales habilitados. En el diagnóstico revisamos tu flujo; no garantizamos volúmenes de postulantes.",["¿Qué canales conecta?","¿Cómo funciona THAY?","Quiero una demo"],["diagnostic"]);
  } else if (/\b(captacion|atraer|reclutar|contratacion|reclutamiento|empleados|vacantes|guardias|operarios|sectores|trabajadores|personal|contrato)\b/.test(s)){
    intent="recruiting";result=answer("Podemos revisar tu proceso de reclutamiento: vacantes, captación, preentrevista, citas, seguimiento y resultados. CL360 está pensado para distintos sectores, no solo seguridad. ¿Tu prioridad es recibir más postulaciones o darles mejor seguimiento?",["Captación de candidatos","Organizar entrevistas","Medir resultados"],["demo"]);
  } else if (/\b(cl360|conexion laboral|como funciona|que es|para que sirve|que hace|plataforma|servicio|beneficios|diferencia)\b/.test(s)){
    intent="overview";result=answer("Conexión Laboral 360 es una plataforma de reclutamiento para empresas y agencias. Reúne vacantes, candidatos, agenda, conversaciones y resultados en un mismo lugar, con apoyo de agentes y revisión humana. ¿Qué área te interesa?",["¿Cómo funciona THAY?","Medir resultados","Quiero una demo"],["demo"]);
  } else if (/^(hola|buenas|buenos dias|buenas tardes|buenas noches|hey)[!. ]*$/.test(s)){
    intent="hello";result=greeting();
  } else if (/^(gracias|muchas gracias|perfecto|ok|vale|excelente)[!. ]*$/.test(s)){
    intent="thanks";result=answer("¡Con gusto! Si tienes otra duda, aquí estoy para orientarte.",prompts);
  } else if (/^(si|claro|de acuerdo|me interesa)[!. ]*$/.test(s) && prior==="pricing"){
    intent="clarify";result=answer("Para orientarte mejor: ¿reclutas para tu propia empresa o para varios clientes?",["Para mi empresa","Para varios clientes"],["diagnostic"]);
  } else {
    result=answer("No tengo una respuesta comercial confirmada para esa pregunta. Puedo ayudarte con estas áreas o dirigirte al equipo para revisar tu caso.",prompts,["diagnostic"]);
  }
  return {intent,...result};
}
