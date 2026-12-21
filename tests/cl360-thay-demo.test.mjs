import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {profile,step,advance} from "../demo-thay/flujo.mjs";
test("runtime disabled and no network or storage APIs",()=>{
 assert.equal(profile.runtimeEnabled,false);
 for(const file of ["flujo.mjs","demo.mjs"]){
  const s=readFileSync(new URL("../demo-thay/"+file,import.meta.url),"utf8");
  assert.doesNotMatch(s,/fetch\(|XMLHttpRequest|WebSocket|sendBeacon|localStorage|sessionStorage|document\.cookie/);
 }
});
test("confirmed shift shown; missing salary never invented",()=>{
 const v=advance("inicio","turno");
 assert.match(v.message,/turno es matutino/);
 assert.match(v.message,/No tengo un sueldo confirmado/);
});
test("human review regardless of shift preference",()=>{
 const v=advance("inicio","entrevista");
 assert.match(advance(v.id,"matutino").message,/equipo confirma/);
 assert.match(advance(v.id,"otro").message,/no descarta/);
});
test("handoff explicit, demo can restart, invalid transitions rejected",()=>{
 assert.equal(step("__proto__").id,"inicio");
 assert.equal(advance("inicio","otro").id,"inicio");
 assert.match(advance("inicio","persona").message,/no envió mensajes/);
 assert.equal(advance("persona","inicio").id,"inicio");
});

test("pide el nombre antes del permiso y el teléfono solo tras autorizar",()=>{
 const start=advance("inicio","entrevista");
 const name=advance(start,"matutino");
 assert.match(name.message,/¿Cómo te llamas\?/);
 assert.doesNotMatch(name.message,/número de teléfono/);
 const consent=advance(name,"consentimiento");
 assert.match(consent.message,/únicamente sobre esta vacante/);
 assert.equal(advance(name,"telefono").id,"matutino");
 const phone=advance(consent,"telefono");
 assert.match(phone.message,/¿Cuál es tu número de teléfono\?/);
 const summary=advance(phone,"resumen");
 assert.match(summary.message,/Prueba THAY/);
 assert.match(summary.message,/teléfono ficticio/);
 assert.match(summary.message,/disponibilidad matutina/);
 assert.equal(advance(summary,"inicio").shift,null);
});
test("la persona puede seguir sin teléfono y un turno distinto queda en revisión",()=>{
 const name=advance(advance("inicio","entrevista"),"otro");
 const consent=advance(name,"consentimiento");
 const noPhone=advance(consent,"sin-telefono");
 assert.match(noPhone.message,/equipo puede revisar tu caso/);
 assert.match(noPhone.message,/Turno: solicita otra opción/);
 assert.equal(advance(noPhone,"telefono").id,"sin-telefono");
 const summary=advance(advance(consent,"telefono"),"resumen");
 assert.match(summary.message,/dejar en revisión/);
});
