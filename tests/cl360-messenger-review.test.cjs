const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const js = fs.readFileSync(path.join(root, "mensajes/app.js"), "utf8");
const sql = fs.readFileSync(path.join(root, "docs/cl360-messenger-human-registration.sql"), "utf8");

test("El expediente preliminar distingue preguntas y respuestas declaradas", () => {
  const source = js.match(/function extractIntakeEvidence\(messages\)\{[\s\S]*?\n\}/)?.[0];
  assert.ok(source, "Existe extractor de evidencia");
  const extract = vm.runInNewContext("(" + source + ")");
  const evidence = extract([
    {source:"staff",body:"¿Con quién tengo el gusto?"},
    {source:"candidate",body:"María Ejemplo"},
    {source:"staff",body:"¿Por qué colonia o zona vives?"},
    {source:"candidate",body:"Zapopan"},
    {source:"staff",body:"¿Tienes experiencia trabajando en seguridad privada?"},
    {source:"candidate",body:"He trabajado dos años"},
  ]);
  assert.equal(evidence.get("Nombre declarado"),"María Ejemplo");
  assert.equal(evidence.get("Zona declarada"),"Zapopan");
  assert.equal(evidence.get("Experiencia declarada"),"He trabajado dos años");
});

test("No convierte preguntas, enlaces ni teléfonos en respuestas verificadas", () => {
  const source = js.match(/function extractIntakeEvidence\(messages\)\{[\s\S]*?\n\}/)?.[0];
  const extract = vm.runInNewContext("(" + source + ")");
  const evidence = extract([
    {source:"staff",body:"¿Con quién tengo el gusto?"},
    {source:"candidate",body:"https://example.invalid/registro"},
    {source:"staff",body:"¿Por qué colonia o zona vives?"},
    {source:"candidate",body:"3312345678"},
    {source:"candidate",body:"Ya les escribí"},
  ]);
  assert.equal(evidence.size,0);
});

test("El alta requiere autorización humana y no registra al abrir la conversación", () => {
  assert.match(sql,/p_consent is distinct from true or p_review_confirm is distinct from true/);
  assert.match(js,/const permission=check\(/);
  assert.match(js,/const verified=check\(/);
  assert.match(js,/save\.onclick=async\(\)=>\{/);
  assert.match(sql,/conversation_owner is distinct from actor/);
  assert.match(sql,/for update;/i);
});

test("Alta atómica: registro, vínculo, seguimiento y evento auditado", () => {
  for(const table of ["cl360_candidates","cl360_messenger_candidate_links","cl360_followups","cl360_events"]){
    assert.match(sql,new RegExp("insert into public\\."+table+"\\("));
  }
  assert.match(sql,/already_linked',true/);
  assert.match(sql,/candidate_already_exists_use_manual_link/);
  assert.match(sql,/assignee_not_available/);
  assert.match(sql,/grant execute on function public\.cl360_messenger_candidate_register/);
  assert.doesNotMatch(sql,/create\s+trigger|http_post|pg_net|send_email/i);
});

test("Selector limitado a personal activo del workspace", () => {
  assert.match(sql,/m\.workspace_id=ws and m\.status='active'/);
  assert.match(sql,/role::text in \('owner','admin','manager','sales','support'\)/);
  assert.match(js,/appendCandidateRegistration\(wrap,t\)/);
});

 test("Messenger serializes same vacancy and phone and recognizes Mexican legacy prefixes",()=>{
 assert.match(sql,/pg_advisory_xact_lock/);
 assert.match(sql,/length\(normalized_phone\)=13 and left\(normalized_phone,3\)='521'/);
 assert.match(sql,/in \(normalized_phone,'52'\|\|normalized_phone,'521'\|\|normalized_phone\)/);
 assert.ok(sql.indexOf("pg_advisory_xact_lock") < sql.indexOf("candidate_already_exists_use_manual_link"));
 });

function renderIntakeForTest(live) {
  const rows = js.match(/function intakeReviewRows\(live\)\{[\s\S]*?\n\}/)?.[0];
  const render = js.match(/function appendIntakeReview\(panel,messages,live\)\{[\s\S]*?\n\}/)?.[0];
  assert.ok(rows && render, "Existe el renderizado del expediente basado en la revisión del servidor");
  const element = () => ({
    children:[], textContent:"",
    append(...items){this.children.push(...items);},
    setAttribute(){}
  });
  const document = {createElement:element};
  const panel = element();
  vm.runInNewContext(rows + "\n" + render + "\nappendIntakeReview(panel,[],live)", {document,panel,live});
  const detail = panel.children[0];
  return {
    title: detail.children[0].textContent,
    entries: detail.children.filter(row => row.className?.startsWith("context-row ")).map(row => row.children.map(child => child.textContent))
  };
}

test("El expediente muestra las declaraciones del servidor y deja sin confirmar los datos faltantes", () => {
  const result = renderIntakeForTest({fields:{
    name:{value:"María Ejemplo"},
    zone:{value:"Zapopan"},
    experience:{value:"Dos años"}
  }});
  assert.match(result.title,/3\/5 datos por revisar/);
  assert.deepEqual(result.entries,[
    ["Nombre declarado","María Ejemplo"],
    ["Teléfono sugerido","Por confirmar"],
    ["Zona declarada","Zapopan"],
    ["Experiencia declarada","Dos años"],
    ["Turno mencionado","Por confirmar"]
  ]);
});

test("El expediente no muestra datos declarados si la persona pidió no continuar", () => {
  const result = renderIntakeForTest({declined:true,fields:{name:{value:"María Ejemplo"}}});
  assert.equal(result.entries.length,5);
  assert.ok(result.entries.every(([,value])=>value==="Revisar solicitud de no contacto"));
});
