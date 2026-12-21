import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {selectJobs,shareURL} from "../assets/cl360-public-jobs.mjs";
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
 assert.match(v,/cl360_jobs\?select=slug,title,area,location,shift,details&workspace_id=eq\.[\da-f-]+&status=eq\.active/);
 assert.match(v,/href="\.\.\/asistente\/\?vacante=/);
 assert.match(v,/navigator\.clipboard\.writeText\(link\.href\)/);
});
