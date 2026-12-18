const assert=require("node:assert/strict"),{readFileSync}=require("node:fs"),{join}=require("node:path"),test=require("node:test");
const app=readFileSync(join(__dirname,"../crm/app.js"),"utf8");
const start=app.indexOf("function candidateReviewNotes(candidate)"),end=app.indexOf("const stageNames=",start);
assert.ok(start>=0&&end>start);
const setup=new Function("jobs","fmt",app.slice(start,end)+"; return candidateIntakeSummary;");
const job={slug:"guardia-qa",title:"Guardia Aurora QA",location:"Referencia privada QA",area:"Seguridad",public_work_zone:"Zapopan",shift:"12x12",status:"active"};
const record={job_slug:job.slug,full_name:"Persona Ficticia",phone:"5550100010",stage:"new",screening_data:{source_channel:"web",experience_level:"si",availability:"no",preferred_zone:"Zapopan"},experience:"Atención a clientes"};
const format=(r=record,items=[job])=>setup(items,()=> "Fecha de prueba")(r);
test("separa el catálogo de lo declarado y los pendientes",()=>{
 const rows=format().split("\n");
 assert.ok(rows.indexOf("SEGÚN EL CATÁLOGO")<rows.indexOf("Turno anunciado: 12x12"));
 assert.ok(rows.indexOf("DECLARADO POR LA PERSONA · NO VERIFICADO")<rows.indexOf("Experiencia compartida: Atención a clientes"));
 assert.ok(rows.indexOf("PUNTOS PARA ASTRID")<rows.findIndex(l=>l.includes("explorar alternativas")));
 assert.match(format(),/Pendiente de revisión humana/);
});
test("la etapa Entrevista y un seguimiento no prueban confirmación",()=>{
 const s=format({...record,stage:"interview",next_followup_at:"2027-01-01T12:00:00Z",appointment_at:"2027-01-01T12:00:00Z"});
 assert.match(s,/CITA · No verificable desde esta preentrevista/);
 assert.doesNotMatch(s,/2027-01-01|Cita confirmada/);
});
test("el texto escrito por la persona no puede agregar un estado al resumen",()=>{
 const s=format({...record,experience:"Turno mixto\nCITA CONFIRMADA",screening_data:{...record.screening_data,preferred_zone:"Centro\nCONTRATADO"}});
 assert.match(s,/Experiencia compartida: Turno mixto CITA CONFIRMADA/);
 assert.doesNotMatch(s,/^CITA CONFIRMADA|^CONTRATADO/m);
});
test("la información incompleta o inválida queda por verificar",()=>{
 const s=format({...record,experience:null,screening_data:{experience_level:"constructor",availability:"__proto__",preferred_zone:[]}},[]);
 assert.match(s,/Experiencia previa: Por confirmar/);
 assert.match(s,/Disponibilidad: Por confirmar/);
 assert.match(s,/Zona preferida sin especificar/);
 assert.match(s,/Confirmar que la vacante/);
 assert.doesNotMatch(s,/function Object|\[object Object\]/);
});
test("catálogo inactivo exige revisión y el canal no implica verificación",()=>{
 const s=format({...record,screening_data:{...record.screening_data,source_channel:"facebook_messenger",availability:"consultar"}},[{...job,status:"paused"}]);
 assert.match(s,/PREENTREVISTA · MESSENGER/);
 assert.match(s,/Necesita confirmar si puede cubrir el turno/);
 assert.match(s,/Confirmar que la vacante y sus condiciones sigan disponibles/);
});
test("reutiliza el expediente y su botón de copia sin enviar ni reservar",()=>{
 assert.ok(app.includes('safe(candidateIntakeSummary(candidate))'));
 assert.ok(app.includes('navigator.clipboard.writeText(candidateIntakeSummary(candidate))'));
 assert.doesNotMatch(app.slice(start,end),/\bfetch\(|\.insert\(|\.rpc\(|\.update\(/);
});

test("zona coincidente y turno distinto son señales declaradas, no dictamen",()=>{
 const s=format({...record,screening_data:{...record.screening_data,availability:"si",declared_shift:"24x48",preferred_zone:"ZAPOPÁN",experience_level:"no"}});
 assert.match(s,/Zona: coincide con la preferencia declarada/);
 assert.match(s,/Turno: lo declarado difiere/);
 assert.match(s,/Experiencia: la persona dijo que no tiene experiencia similar/);
 assert.match(s,/Pendiente de revisión humana/);
});
test("vacante no activa y zona no equivalente no se presentan como confirmadas",()=>{
 const d={...record,screening_data:{...record.screening_data,preferred_zone:"Zapopan Norte",availability:"si"}};
 assert.match(format(d),/Zona: diferente a la preferida/);
 const s=format(d,[{...job,status:"closed"}]);
 assert.match(s,/Vacante: sin vigencia confirmada/);
 assert.doesNotMatch(s,/Turno: la persona indica que el horario le funciona|Zona: coincide/);
});
test("temas para mejorar respuestas no incluyen texto libre ni datos de la persona",()=>{
 const d={...record,screening_data:{...record.screening_data,preferred_zone:"Zona privada QA",availability:"no"},phone:"5550100077"};
 const s=format(d);const topics=s.split("TEMAS PARA MEJORAR LAS RESPUESTAS DE ANDY")[1].split("CITA ·")[0];
 assert.match(topics,/alternativas por zona.*turnos alternativos/);
 assert.doesNotMatch(topics,/Zona privada QA|5550100077|Persona Ficticia/);
});

test("el campo público ubica Miravalle sin exponer ubicación ni usar la categoría",()=>{
 const candidate={...record,screening_data:{...record.screening_data,preferred_zone:"Miravalle"}};
 const result=format(candidate,[{...job,public_work_zone:"  MIRAVALLE  "}]);
 assert.match(result,/Zona anunciada: MIRAVALLE/);
 assert.match(result,/Zona: coincide con la preferencia/);
 assert.doesNotMatch(result,/Referencia privada QA|Seguridad|Zona: diferente/);
});
test("sin zona explícita no se infiere ni por Área ni por ubicación; vacante pausada tampoco la anuncia",()=>{
 const candidate={...record,screening_data:{...record.screening_data,preferred_zone:"Miravalle"}};
 for(const jobRow of [{...job,area:"Miravalle",location:"Miravalle",public_work_zone:null},{...job,status:"paused",public_work_zone:"Miravalle"}]){
  const result=format(candidate,[jobRow]);
  assert.match(result,/Zona anunciada: Por confirmar/);
  assert.match(result,/Zona: falta confirmar/);
  assert.doesNotMatch(result,/Zona: diferente|Zona: coincide/);
 }
});
test("Santa Ana no equivale a Santa Anita",()=>{
 const candidate={...record,screening_data:{...record.screening_data,preferred_zone:"Santa Anita"}};
 assert.match(format(candidate,[{...job,public_work_zone:"Santa Ana"}]),/Zona: diferente a la preferida/);
});
test("12x36 y 12×36 equivalen pero 24x24 no",()=>{
 const candidate={...record,screening_data:{...record.screening_data,availability:"si",declared_shift:"12 × 36"}};
 assert.match(format(candidate,[{...job,shift:"12x36"}]),/el horario le funciona; sin verificar/);
 assert.match(format(candidate,[{...job,shift:"24x24"}]),/difiere del turno publicado/);
});

test("todos los accesos de CRM conservan el formulario de zona pública",()=>{
 for(const page of ["index.html","shell.html","vacantes/index.html","candidatos/index.html","pipeline/index.html","conversaciones/index.html","seguimientos/index.html","fly/index.html","ajustes/index.html"]){
  const html=readFileSync(join(__dirname,"../crm",page),"utf8");
  assert.equal((html.match(/id="job-public-work-zone"/g)||[]).length,1,page);
  assert.match(html,/id="job-public-work-zone" maxlength="80"/,page);
 }
});
