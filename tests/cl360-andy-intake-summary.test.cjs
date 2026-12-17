const assert=require("node:assert/strict"),{readFileSync}=require("node:fs"),{join}=require("node:path"),test=require("node:test");
const app=readFileSync(join(__dirname,"../crm/app.js"),"utf8");
const start=app.indexOf("function candidateReviewNotes(candidate)"),end=app.indexOf("const stageNames=",start);
assert.ok(start>=0&&end>start);
const setup=new Function("jobs","fmt",app.slice(start,end)+"; return candidateIntakeSummary;");
const job={slug:"guardia-qa",title:"Guardia Aurora QA",location:"Zona Norte QA",shift:"12x12",status:"active"};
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
