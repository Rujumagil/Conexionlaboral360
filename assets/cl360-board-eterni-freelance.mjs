// Public facts only. Never store a client's identity or remuneration in this module.
const specs=Object.freeze([
  {"ref":"ET-059","role":"Técnico multifuncional","state":"Ciudad de México (CDMX)","zone":"CDMX, inmuebles por proyecto","type":"mantenimiento_general","shift":"L-V 9:00–17:00; S 8:00–13:00; disponibilidad eventual por confirmar"},
  {"ref":"ET-062","role":"Operador de 3.5 toneladas","state":"Estado de México","zone":"Zona AIFA","type":"carga_ligera","shift":"L-S 6:00–15:00"},
  {"ref":"ET-066","role":"Operador de ruta vending","state":"Estado de México","zone":"Tlalnepantla","type":"vending","shift":"L-V 6:30–16:30; sábados ocasionales remunerados por proyecto"},
  {"ref":"ET-020","role":"Auxiliar contable","state":"Ciudad de México (CDMX)","zone":"Lindavista","type":"contabilidad","shift":"L-V 8:00–18:00; S 9:00–12:00"},
  {"ref":"ET-063","role":"Promotor de ventas Oriente","state":"Ciudad de México (CDMX)","zone":"Iztapalapa y zona Oriente","type":"ventas","shift":"11:00–20:00; 6 días, descanso entre semana"},
  {"ref":"ET-064","role":"Promotor de ventas Centro-Poniente","state":"Ciudad de México (CDMX)","zone":"Centro, Polanco y Santa Fe","type":"ventas","shift":"11:00–20:00; 6 días, descanso entre semana"},
  {"ref":"ET-065","role":"Auxiliar técnico de instalaciones","state":"Ciudad de México (CDMX)","zone":"Álamos, Benito Juárez","type":"instalaciones","shift":"L-S 11:00–20:00"},
  {
    "ref": "ET-024",
    "role": "Guardia de seguridad",
    "state": "Ciudad de México (CDMX)",
    "zone": "Cuauhtémoc",
    "type": "guard",
    "shift": "12x12"
  },
  {
    "ref": "ET-028",
    "role": "Guardia de seguridad",
    "state": "Ciudad de México (CDMX)",
    "zone": "Cuauhtémoc",
    "type": "guard",
    "shift": "12x12"
  },
  {
    "ref": "ET-032",
    "role": "Guardia de seguridad",
    "state": "Ciudad de México (CDMX)",
    "zone": "Cuauhtémoc",
    "type": "guard",
    "shift": "12x12"
  },
  {
    "ref": "ET-037",
    "role": "Guardia de seguridad",
    "state": "Ciudad de México (CDMX)",
    "zone": "Tlalpan",
    "type": "guard",
    "shift": "24x24"
  },
  {
    "ref": "ET-038",
    "role": "Supervisor nocturno",
    "state": "Ciudad de México (CDMX)",
    "zone": "Poniente",
    "type": "supervisor",
    "shift": "L-S 12 h"
  },
  {
    "ref": "ET-039",
    "role": "Monitorista",
    "state": "Ciudad de México (CDMX)",
    "zone": "Santa Fe",
    "type": "monitor",
    "shift": "24x24 (confirmar disponibilidad del servicio)"
  },
  {
    "ref": "ET-040",
    "role": "Monitorista",
    "state": "Ciudad de México (CDMX)",
    "zone": "Santa Fe",
    "type": "monitor",
    "shift": "12x12 (confirmar disponibilidad del servicio)"
  },
  {
    "ref": "ET-041",
    "role": "Guardia de seguridad",
    "state": "Ciudad de México (CDMX)",
    "zone": "Magdalena Contreras",
    "type": "guard",
    "shift": "24x24"
  },
  {
    "ref": "ET-045",
    "role": "Guardia de seguridad",
    "state": "Ciudad de México (CDMX)",
    "zone": "Benito Juárez",
    "type": "guard",
    "shift": "24x24"
  },
  {
    "ref": "ET-047",
    "role": "Guardia de seguridad",
    "state": "Ciudad de México (CDMX)",
    "zone": "Lomas de Chapultepec",
    "type": "guard",
    "shift": "12x24"
  },
  {
    "ref": "ET-048",
    "role": "Guardia de seguridad",
    "state": "Ciudad de México (CDMX)",
    "zone": "Azcapotzalco",
    "type": "guard",
    "shift": "12x12"
  },
  {
    "ref": "ET-049",
    "role": "Guardia de seguridad",
    "state": "Estado de México",
    "zone": "Tultitlán",
    "type": "guard",
    "shift": "12x12"
  },
  {
    "ref": "ET-050",
    "role": "Guardia de seguridad",
    "state": "Estado de México",
    "zone": "Tepotzotlán",
    "type": "guard",
    "shift": "24x24"
  },
  {
    "ref": "ET-051",
    "role": "Guardia de seguridad",
    "state": "Ciudad de México (CDMX)",
    "zone": "Azcapotzalco",
    "type": "guard",
    "shift": "12x12 nocturno"
  },
  {
    "ref": "ET-052",
    "role": "Guardia de seguridad",
    "state": "Estado de México",
    "zone": "Cuautitlán Izcalli",
    "type": "guard",
    "shift": "12x12"
  },
  {
    "ref": "ET-053",
    "role": "Guardia de seguridad",
    "state": "Ciudad de México (CDMX)",
    "zone": "Cuauhtémoc",
    "type": "guard",
    "shift": "24x24"
  },
  {
    "ref": "ET-054",
    "role": "Guardia de seguridad",
    "state": "Estado de México",
    "zone": "Cuautitlán Izcalli",
    "type": "guard",
    "shift": "24x24"
  },
  {
    "ref": "ET-055",
    "role": "Guardia de seguridad",
    "state": "Ciudad de México (CDMX)",
    "zone": "Álvaro Obregón",
    "type": "guard",
    "shift": "24x24"
  },
  {
    "ref": "ET-056",
    "role": "Guardia de seguridad",
    "state": "Ciudad de México (CDMX)",
    "zone": "Benito Juárez",
    "type": "guard",
    "shift": "12x12"
  },
  {
    "ref": "ET-057",
    "role": "Guardia de seguridad",
    "state": "Estado de México",
    "zone": "Tlalnepantla",
    "type": "guard",
    "shift": "24x24"
  },
  {
    "ref": "ET-058",
    "role": "Guardia de seguridad",
    "state": "Ciudad de México (CDMX)",
    "zone": "Venustiano Carranza",
    "type": "guard",
    "shift": "L-S 7–19"
  },
  {
    "ref": "ET-067",
    "role": "Operador de quinta rueda",
    "state": "Estado de México / CDMX",
    "zone": "Tultitlán, Cuautitlán y Azcapotzalco",
    "type": "logistica",
    "shift": "Según programación de rutas; algunos inicios a las 03:00. Descansos por confirmar."
  }
]);
const profiles=Object.freeze({
 mantenimiento_general:{area:"Mantenimiento",activities:["Apoyar mantenimiento de inmuebles por proyecto."],requirements:"Disponibilidad para el horario y traslado; confirmar experiencia y habilidades de mantenimiento con reclutamiento.",benefits:"Rubén Martínez confirmará las condiciones y prestaciones."},
 carga_ligera:{area:"Logística",activities:["Operación de vehículo de carga de 3.5 toneladas."],requirements:"Disponibilidad de horario y traslado a la zona AIFA; confirmar experiencia y licencia adecuada con reclutamiento.",benefits:"Rubén Martínez confirmará las condiciones y prestaciones."},
 vending:{area:"Logística",activities:["Conducir camioneta de carga ligera, abastecer máquinas expendedoras, registrar inventarios con aplicaciones y reportar incidencias."],requirements:"Experiencia conduciendo vehículos estándar de carga ligera, licencia vigente adecuada al vehículo, uso de aplicaciones y disponibilidad para carga, descarga y recorridos. No requiere experiencia previa en vending."},
 contabilidad:{area:"Administración",activities:["Apoyar registros y pólizas contables, provisiones y conciliaciones.","Apoyar la elaboración de estados financieros."],requirements:"Carrera técnica o licenciatura en Contabilidad o afín; fundamentos contables sólidos. Experiencia de alrededor de un año deseable."},
 ventas:{area:"Ventas",activities:["Atender clientes y realizar seguimiento comercial.","Promover servicios en las sucursales asignadas."],requirements:"Secundaria concluida, seis meses de experiencia en ventas o atención al cliente y disponibilidad de horario y traslado entre sucursales."},
 instalaciones:{area:"Mantenimiento",activities:["Apoyar instalaciones de pantallas y equipos multimedia.","Preparar herramientas y materiales, siguiendo instrucciones y protocolos de seguridad."],requirements:"Primaria concluida; no se requiere experiencia previa en instalaciones. Manejo de herramientas manuales deseable."},
 guard:{area:"Seguridad",activities:["Vigilancia intramuros y atención de incidencias.","Seguir consignas del servicio."],requirements:"Disponibilidad para el turno y documentación laboral requerida."},
 monitor:{area:"Seguridad",activities:["Monitorear el servicio de seguridad.","Atender y reportar incidencias conforme a protocolos."],requirements:"Disponibilidad de turno y documentación laboral requerida."},
 supervisor:{area:"Seguridad",activities:["Supervisar los servicios nocturnos de seguridad privada.","Coordinar al personal y atender incidencias."],requirements:"Al menos un año de experiencia en supervisión de seguridad; manejo estándar y licencia vigente."},
 logistica:{area:"Logística",activities:["Traslado seguro de mercancía, revisión de la unidad y seguimiento de rutas.","Cumplir protocolos de CEDIS y registrar evidencias de entrega."],requirements:"Secundaria, más de tres años comprobables en quinta rueda; licencia federal B/E y apto médico vigentes."}
});
export function freelanceBoardJobs(rows,readyRefs=[]){
 if(!Array.isArray(rows))return [];
 return specs.flatMap(s=>{
  const matches=rows.filter(r=>r?.ref===s.ref);
  if(matches.length!==1)return [];
  const row=matches[0];
  if(!Number.isSafeInteger(row.openings)||row.openings<1||row.openings>10000)return [];
  const p=profiles[s.type];
  return [{slug:"eterni-vac-"+s.ref.slice(3),reference:s.ref,name:s.role,employer:"Rubén Martínez · Reclutamiento",state:s.state,zone:s.zone,area:p.area,source:"eterni-freelance",infoOnly:true,openings:row.openings,shift:s.shift,confirmedShift:s.shift,confirmedBenefits:p.benefits||"Prestaciones de ley.",confirmedRequirements:p.requirements,activities:p.activities,roleType:s.type,contactReady:row.contact_ready===true,webReady:Array.isArray(readyRefs)&&readyRefs.includes(s.ref)}];
 });
}
export function freelanceMessengerFor(job,catalog){
 if(!job||!Array.isArray(catalog)||!catalog.includes(job)||catalog.filter(j=>j?.slug===job.slug).length!==1||job.source!=="eterni-freelance"||job.contactReady!==true)return null;
 if(!specs.some(s=>s.ref===job.reference&&job.slug==="eterni-vac-"+s.ref.slice(3)))return null;
 return {href:"https://m.me/1265671229952551",reference:job.reference};
}
export function freelanceWebFor(job,catalog){
 if(!job||!Array.isArray(catalog)||!catalog.includes(job)||catalog.filter(j=>j?.slug===job.slug).length!==1||job.source!=="eterni-freelance"||job.webReady!==true)return null;
 if(!specs.some(s=>s.ref===job.reference&&job.slug==="eterni-vac-"+s.ref.slice(3)))return null;
 return {href:"./eterni/?vacante="+encodeURIComponent(job.reference),team:"Rubén Martínez"};
}
export async function fetchEterniFreelanceListings(){
 try{
  const r=await fetch("https://qwxydjotwhniahaovrff.supabase.co/rest/v1/rpc/cl360_eterni_freelance_public_listings",{headers:{apikey:"sb_publishable_17NekbDHp_ssL_Pf-CnqPg_v0acxqn3"},cache:"no-store",signal:AbortSignal.timeout(3500)});
  if(!r.ok)return [];
  const rows=await r.json();
  let ready=[];try{const a=await fetch("https://qwxydjotwhniahaovrff.supabase.co/rest/v1/rpc/cl360_eterni_web_ready",{headers:{apikey:"sb_publishable_17NekbDHp_ssL_Pf-CnqPg_v0acxqn3"},cache:"no-store",signal:AbortSignal.timeout(3500)});if(a.ok)ready=await a.json();}catch{}
  return freelanceBoardJobs(rows,ready);
 }catch{return [];}
}
