import test from "node:test";
import assert from "node:assert/strict";
import {legacyBoardJobs,jobPrivacyNoticeFor} from "../assets/cl360-public-jobs.mjs";
import {readFileSync} from "node:fs";
test("only exact unique G&C vacancy ficha can preview its own versioned notice; no public draft",()=>{
 const slugs=["coto-la-cima","obra-sutaj","coto-magnolias","coto-montero","servicio-colon","unknown"];
 const jobs=legacyBoardJobs(slugs.map(slug=>({slug,title:"Guardia",area:"Seguridad"})));
 const foreign={...jobs[0],source:"eterni-qualtia",slug:"qualtia-operario-produccion"};const catalog=[...jobs,foreign];
 for(const j of jobs.slice(0,5)){
  assert.equal(jobPrivacyNoticeFor(j,catalog),null);
  const notice=jobPrivacyNoticeFor(j,catalog,{includeDraft:true});
  assert.equal(notice.controller,"Agencia de Servicios de Seguridad Privada G&C, S.A. de C.V.");
  assert.equal(notice.href,"../aviso-gc-candidatos/");assert.equal(notice.status,"draft");
  assert.equal(notice.version,"gc-candidatos-2026-12-23-v1");
 }
 assert.equal(jobPrivacyNoticeFor(foreign,catalog,{includeDraft:true}),null);
 assert.equal(jobPrivacyNoticeFor(jobs[5],catalog,{includeDraft:true}),null);
 assert.equal(jobPrivacyNoticeFor(jobs[0],[...catalog,{...jobs[0]}],{includeDraft:true}),null);
 assert.equal(jobPrivacyNoticeFor({...jobs[0]},catalog,{includeDraft:true}),null);
 const page=readFileSync(new URL("../aviso-gc-candidatos/index.html",import.meta.url),"utf8");
 assert.match(page,/Borrador de revisión. No vigente/);assert.match(page,/Av\. del Cedro 412/);assert.match(page,/número oficial de reclutamiento de Astrid 33 1970 8528/);
 assert.match(page,/No se utilizará para acreditar identidad, recibir identificaciones, compartir expedientes/);
 assert.match(page,/solo para recibir solicitudes iniciales/);
 assert.match(page,/no envíes documentos, identificaciones o información privada por WhatsApp ni Messenger/);
 assert.match(page,/Astrid Araiza atiende únicamente el reclutamiento/);assert.match(page,/exclusivamente por Rubén Martínez/);assert.match(page,/Astrid no tendrá acceso a los expedientes privados/);
 assert.match(page,/portal privado de CL360 como futura vía de verificación y respuesta/);
 assert.match(page,/Una sesión o un código por sí solos no acreditan identidad/);
 assert.match(page,/procedimiento propio de verificación de identidad y representación/);
 assert.match(page,/versión aprobada de ese procedimiento/);
 assert.match(page,/no expresa un plazo ya operativo/);
 assert.doesNotMatch(page,/href="https:\/\/wa\.me\//);
 const board=readFileSync(new URL("../assets/cl360-national-board.mjs",import.meta.url),"utf8");
 assert.ok(board.indexOf("jobPrivacyNoticeFor(job,jobs")<board.indexOf('const apply=make("a","button apply","Postularme")'));
 assert.match(board,/includeDraft:\["localhost","127\.0\.0\.1","\[::1\]"\]\.includes\(location\.hostname\)/);
});
