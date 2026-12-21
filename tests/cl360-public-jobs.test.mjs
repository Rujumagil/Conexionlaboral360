import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {selectJobs,shareURL,publicPlace,legacyBoardJobs} from "../assets/cl360-public-jobs.mjs";
const jobs=[{name:"Guardia",slug:"guardia-zapopan",area:"Seguridad",zone:"Zapopan",shift:"12x36"},{name:"Analista de Nómina",slug:"analista",area:"Administración",zone:"Tlaquepaque",shift:"Matutino"}];
test("search ignores case and accents and combines area and zone",()=>{
 assert.deepEqual(selectJobs(jobs,{query:"nomina",area:"Administración",zone:"Tlaquepaque"}),[jobs[1]]);
 assert.deepEqual(selectJobs(jobs,{query:"NOMINA",zone:"Zapopan"}),[]);
 assert.equal(selectJobs(jobs,{}).length,2);
});
test("a shared link selects only the published slug and preserves base paths",()=>{
 assert.deepEqual(selectJobs(jobs,{slug:"analista"}),[jobs[1]]);
 assert.deepEqual(selectJobs(jobs,{slug:"ya-no-publicada"}),[]);
 assert.equal(shareURL("https://conexionlaboral360.app/vacantes/?x=1#inicio","a&b").href,"https://conexionlaboral360.app/vacantes/?vacante=a%26b#vacantes");
 assert.equal(shareURL("https://example.test/CL360/vacantes/","analista").pathname,"/CL360/vacantes/");
});
test("commercial gateway stays distinct from the catalog and the application",()=>{
 const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 const h=read("index.html"),v=read("vacantes/index.html");
 assert.match(h,/href="#bolsa"/);
 assert.match(h,/id="bolsa"/);
 assert.match(h,/href="vacantes\/#vacantes">Ver todas las vacantes/);
 assert.doesNotMatch(h,/supabase\.co|cl360_jobs/);
 const gateway=read("assets/cl360-board-legacy.mjs"), ui=read("assets/cl360-national-board.mjs");
 assert.match(gateway,/cl360_jobs\?select=slug,title,area,location&workspace_id=eq\.[\da-f-]+&status=eq\.active/);
 assert.match(ui,/href="\.\.\/asistente\/\?vacante=/);
 assert.match(ui,/navigator\.clipboard\.writeText\(link\.href\)/);
});
test("national search combines different fields without guessing municipality",()=>{
 const a={name:"Analista de compras",employer:"Empresa Demo",municipality:"Monterrey",state:"Nuevo León"};
 const b={...a,municipality:"Zapopan",state:"Jalisco"};
 assert.deepEqual(selectJobs([a,b],{query:"analista demo",location:"monterrey nuevo leon"}),[a]);
 const legacy=legacyBoardJobs([{slug:"vigente",title:"Coto La Cima",area:"Seguridad",location:"Terraalta / Miravalle",shift:"24 hrs",details:["Preferencia mujer"]}])[0];
 assert.equal(legacy.name,"Guardia de seguridad");
 assert.equal(publicPlace(legacy),"Terraalta / Miravalle");
 assert.equal(legacy.shift,undefined);
 assert.equal(legacy.details,undefined);
 assert.equal(legacy.state,undefined);
});
