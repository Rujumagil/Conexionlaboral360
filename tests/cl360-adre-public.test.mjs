import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {greeting,reply} from "../assets/cl360-adre-knowledge.mjs";
const cases=[
  ["Hola","hello"],["¿Cuánto cuesta?","pricing"],["¿Qué planes tienen?","pricing"],
  ["Para mi empresa","company"],["Tengo una agencia","agency"],["¿Pueden conectar WhatsApp?","channels"],
  ["¿Cómo se separan los datos?","privacy"],["¿Cómo funciona THAY?","thay"],["¿Cómo funciona ANDY?","andy"],
  ["Medir resultados","reporting"],["Organizar entrevistas","workflow"],["Quiero una demo","demo"],
  ["¿Cómo solicito acceso?","access"],["Busco guardias para mi empresa","company"],
  ["Busco trabajo","applicant"],["Quiero postularme","applicant"],["Quiero hablar con una persona","human"],
  ["¿Qué es CL360?","overview"],["Necesito una implementación a medida","custom"],["¿Pueden cambiar el color de mi logo?","unknown"]
];
for(const [question,intent] of cases)test(question,()=>assert.equal(reply(question).intent,intent));
test("pricing does not manufacture amounts or guarantees",()=>{
  const result=reply("Precio");assert.doesNotMatch(result.text,/\$|\d+\s*MXN|garantiz/);assert.ok(result.actions.some(x=>x.href==="#solicitar-demo"));
});
test("follow-up context",()=>assert.equal(reply("Sí","pricing").intent,"clarify"));
test("unknown routes human instead of inventing",()=>assert.ok(reply("xyz123").actions.some(x=>x.href==="#solicitar-demo")));
test("all prompts have validated destinations",()=>{
  for(const [s] of cases)for(const a of reply(s).actions)assert.ok(["demo-tableros/","#solicitar-demo","vacantes/","crm/?elegir=1","saas/alta/","https://proyectocompas.app/privacidad"].includes(a.href),a.href);
  assert.ok(greeting().options.length);
});
test("public chat is local-only and text rendered safely",()=>{
  const files=["cl360-adre-public.mjs","cl360-adre-knowledge.mjs"].map(f=>readFileSync(new URL("../assets/"+f,import.meta.url),"utf8"));
  for(const s of files)assert.doesNotMatch(s,/\b(fetch|XMLHttpRequest|sendBeacon|localStorage|sessionStorage|indexedDB|innerHTML)\b/);
  assert.match(files[0],/p\.textContent=text/);
});

test("demo and trial routes are separated from custom consultation",()=>{const a=reply("Quiero una demo");assert.deepEqual(a.actions.map(x=>x.href),["demo-tableros/","saas/alta/"]);assert.ok(reply("Necesito una implementación a medida").actions.some(x=>x.href==="#solicitar-demo"));});
