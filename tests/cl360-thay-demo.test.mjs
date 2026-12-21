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
