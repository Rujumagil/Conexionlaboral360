import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {answerAt,sampleSummary} from "../publicar-vacante/demostracion.mjs";
const page=readFileSync(new URL("../publicar-vacante/index.html",import.meta.url),"utf8");
const script=readFileSync(new URL("../publicar-vacante/demostracion.mjs",import.meta.url),"utf8");
test("the actual trial, job board and sales contact are separate routes",()=>{
  assert.match(page,/href="\.\.\/saas\/alta\/">Quiero publicar mi vacante/);
  assert.match(page,/href="\.\.\/vacantes\/" class="jobs">¿Buscas empleo/);
  assert.match(page,/href="#demo">Probar a THAY/);
  assert.match(page,/href="https:\/\/proyectocompas\.app\/\?utm_source=conexionlaboral360/);
  assert.match(page,/https:\/\/wa\.me\/523329230432\?text=VACANTE/);
  assert.match(page,/30 días desde la activación/);
  assert.match(page,/Sin tarjeta ni cobros automáticos/);
});
test("THAY commercial demo has no entry or transport for personal data",()=>{
  assert.match(page,/connect-src 'none'; form-action 'none'/);
  assert.match(page,/No se pide nombre ni teléfono/);
  assert.doesNotMatch(page,/<(?:form|input|textarea|iframe)\b/i);
  assert.doesNotMatch(script,/fetch\(|XMLHttpRequest|sendBeacon|WebSocket|localStorage|sessionStorage|indexedDB|document\.cookie/);
});
test("the summary includes each answer and stays neutral across both options",()=>{
  const normal=sampleSummary([0,0,0]),alternate=sampleSummary([1,1,1]);
  assert.equal(normal.length,5);
  assert.equal(alternate.find(([k])=>k==="Traslado a Zapopan")[1],"Necesito revisar el trayecto");
  assert.equal(normal.at(-1)[1],alternate.at(-1)[1]);
  assert.match(normal.at(-1)[1],/reclutador revisa/);
  assert.equal(answerAt(0,-1),null);
  assert.deepEqual(sampleSummary([0,0]),[]);
  assert.deepEqual(sampleSummary([0,3,0]),[]);
});

test("the first screen offers two real vacancy examples apart from the simulation",()=>{
 const hero=page.match(/<section class="hero"[\s\S]*?<\/section>/)?.[0];
 assert.ok(hero);
 assert.match(hero,/href="\.\.\/vacantes\/liverpool\/"/);
 assert.match(hero,/href="\.\.\/vacantes\/qualtia\/"/);
 assert.match(hero,/Ejemplos de nuestra bolsa/);
 assert.match(page,/La prueba no incluye pauta ni garantiza un número de postulaciones/);
 const board=readFileSync(new URL("../vacantes/index.html",import.meta.url),"utf8");
 assert.match(board,/class="employer" href="\.\.\/publicar-vacante\/">Para empresas/);
});
