import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {selectJobs,shareURL,publicPlace,legacyBoardJobs,thayApplicationFor} from "../assets/cl360-public-jobs.mjs";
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
 assert.match(h,/href="vacantes\/">Buscar empleo/);
 assert.match(h,/id="bolsa"/);
 assert.match(h,/action="vacantes\/#vacantes" method="get"/);
 assert.doesNotMatch(h,/supabase\.co|cl360_jobs/);
 const gateway=read("assets/cl360-board-legacy.mjs"), ui=read("assets/cl360-national-board.mjs");
 assert.match(gateway,/cl360_jobs\?select=slug,title,area&workspace_id=eq\.[\da-f-]+&status=eq\.active/);
 assert.match(ui,/thayApplicationFor\(job,jobs\)/);
 assert.match(ui,/navigator\.clipboard\.writeText\(link\.href\)/);
});
test("national search combines different fields without guessing municipality",()=>{
 const a={name:"Analista de compras",employer:"Empresa Demo",municipality:"Monterrey",state:"Nuevo León"};
 const b={...a,municipality:"Zapopan",state:"Jalisco"};
 assert.deepEqual(selectJobs([a,b],{query:"analista demo",location:"monterrey nuevo leon"}),[a]);
 const legacy=legacyBoardJobs([{slug:"coto-la-cima",title:"Coto La Cima",area:"Seguridad",location:"Av. Privada 1234",shift:"24 hrs",details:["Preferencia mujer"]}])[0];
 assert.equal(legacy.name,"Guardia de seguridad");
 assert.equal(publicPlace(legacy),"San Pedro Tlaquepaque, Jalisco");
 assert.equal(legacy.zone,"Miravalle");
 assert.deepEqual(selectJobs([legacy],{location:"Tlaquepaque Miravalle"}),[legacy]);
 assert.deepEqual(selectJobs([legacy],{location:"1234"}),[]);
 assert.equal(legacy.shift,undefined);
 assert.equal(legacy.details,undefined);
 assert.equal(legacy.state,"Jalisco");
 const unknown=legacyBoardJobs([{slug:"nueva",title:"Nueva",area:"Seguridad",location:"Calle no pública 999"}])[0];
 assert.equal(publicPlace(unknown),"Ubicación por confirmar");
 assert.equal(unknown.zone,undefined);
});

test("G&C employer logo is local and separate from the portal logo",()=>{
 const [job]=legacyBoardJobs([{slug:"coto-la-cima",title:"Coto La Cima",area:"Seguridad"}]);
 assert.equal(job.employerLogo,"../assets/cl360-employers/gc-seguridad-privada.webp");
 const image=readFileSync(new URL(job.employerLogo,import.meta.url));
 assert.equal(image.subarray(8,12).toString(),"WEBP");
 assert(image.length<25000);
});

test("known G&C openings show general duties and do not inherit unverified terms",()=>{
 const row={slug:"coto-la-cima",title:"Coto La Cima",area:"Seguridad",shift:"24 hrs",salary:"$1234",details:["Nota de operación privada"]};
 const [known,unknown]=legacyBoardJobs([row,{...row,slug:"nueva-vacante"}]);
 assert.equal(known.activities.length,3);
 assert.equal(known.confirmedShift,undefined);
 assert.equal(known.confirmedSalary,undefined);
 assert.equal(known.details,undefined);
 assert.equal(unknown.activities,undefined);
});

test("THAY uses a fail-closed exact, safe public vacancy projection",async()=>{
 const {resolveThayJob}=await import("../assets/cl360-thay-public.mjs");
 const jobs=[{slug:"coto-la-cima",title:"Prueba A",area:"Seguridad",location:"Calle privada 1234",shift:"24 hrs"},{slug:"obra-sutaj",title:"Prueba B",area:"Seguridad"}];
 const one=resolveThayJob(jobs,["coto-la-cima"]);
 assert.equal(one.title,"Prueba A");
 assert.equal(one.location,"Miravalle, San Pedro Tlaquepaque, Jalisco");
 assert.equal(one.shift,"Por confirmar");
 assert.doesNotMatch(JSON.stringify(one),/Calle privada|24 hrs/);
 assert.equal(resolveThayJob(jobs,["obra-sutaj"]).title,"Prueba B");
 assert.equal(resolveThayJob(jobs,["coto-la-cima","obra-sutaj"]),null);
 assert.equal(resolveThayJob(jobs,["desconocida"]),null);
});

test("only the active publication's own THAY route gets Postularme",()=>{
 const slugs=["coto-la-cima","obra-sutaj","coto-magnolias","coto-montero","servicio-colon"];
 const known=legacyBoardJobs(slugs.map(slug=>({slug,title:slug,area:"Seguridad"}))).map(job=>({...job,intakeReady:true}));
 for(const row of known)assert.deepEqual(thayApplicationFor(row,known),{href:"../asistente/?vacante="+row.slug+"&asistente=thay",team:"G&C"});
 const [notReady]=legacyBoardJobs([{slug:"nueva-vacante",title:"Nueva",area:"Seguridad"}]);
 assert.equal(thayApplicationFor(notReady,[...known,notReady]),null);
 assert.equal(thayApplicationFor(known[0],[...known,{...known[0]}]),null);
 const notAssigned={...known[0],intakeReady:false};assert.equal(thayApplicationFor(notAssigned,[notAssigned]),null);
 const eterni={source:"eterni-qualtia",slug:"qualtia-operario-produccion",accepts:true};
 assert.deepEqual(thayApplicationFor(eterni,[...known,eterni]),{href:"./qualtia/",team:"Eterni"});
 assert.equal(thayApplicationFor({...eterni},[eterni]),null);
 for(const rejected of [{...eterni,accepts:false},{...eterni,accepts:'true'},{...eterni,slug:"otro"},{...eterni,source:"ajeno"}])
  assert.equal(thayApplicationFor(rejected,[rejected]),null);
});


test("board entry reads and clears only public search criteria",async()=>{
 const {boardSearchFromURL,writeBoardSearch}=await import("../assets/cl360-public-jobs.mjs");
 const page="https://example.test/CL360/vacantes/?utm_source=prueba&q=%20guardia%20&ubicacion=Zapopan&area=Log%C3%ADstica#vacantes";
 assert.deepEqual(boardSearchFromURL(page),{query:"guardia",location:"Zapopan",area:"Logística"});
 const empty=writeBoardSearch(page,{query:"",location:"",area:""});
 assert.deepEqual([...empty.searchParams],[["utm_source","prueba"]]);
 assert.equal(empty.pathname,"/CL360/vacantes/");
 assert.equal(empty.hash,"#vacantes");
 assert.equal(boardSearchFromURL(page.replace("guardia","a".repeat(125))).query.length,120);
 assert.equal(shareURL(page,"guardia-zapopan").search,"?vacante=guardia-zapopan");
});


test("alternatives prioritize exact shared zone and area, do not invent proximity or qualification",async()=>{
 const {suggestionsFor,suggestedSearchURL,searchRecovery}=await import("../assets/cl360-public-jobs.mjs");
 const origin={slug:"cl360-vac-103",name:"Auxiliar de limpieza",source:"cl360-confirmed-public",zone:"Zumpango, Estado de México",area:"Servicios"};
 const local={...origin,slug:"cl360-vac-104",name:"Preparador",area:"Logística"};
 const both={...origin,slug:"cl360-vac-108",name:"Auxiliar"};
 const remote={...origin,slug:"remote",zone:"Guadalajara, Jalisco"};
 const unrelated={...local,slug:"other",zone:"Tijuana, Baja California"};
 const wrongState={...local,slug:"wrong-state",zone:"Zumpango, Otro estado"};
 const duplicate={...both,slug:"duplicate"};
 const catalog=[origin,local,both,remote,unrelated,wrongState,duplicate,{...duplicate}];
 const found=suggestionsFor(catalog,origin);
 assert.deepEqual(found.map(x=>x.job.slug),[both.slug,local.slug,remote.slug]);
 assert.deepEqual(found.map(x=>x.reason),["Misma zona y área","Misma zona","Misma área · revisa ubicación"]);
 assert.equal(suggestionsFor(catalog,{...origin}).length,0);
 assert.equal(suggestionsFor(catalog,origin,{limit:1}).length,1);
 assert.equal(suggestedSearchURL("https://example.test/vacantes/?q=personal#private","cl360-vac-103").href,"https://example.test/vacantes/?similar=cl360-vac-103#vacantes");
 assert.deepEqual(selectJobs(catalog,{location:"edomex"}).map(j=>j.slug),[origin,local,both,duplicate,duplicate].map(j=>j.slug));
 const cd={slug:"cdmx",name:"Auxiliar",zone:"Lindavista",state:"Ciudad de México"};
 assert.deepEqual(selectJobs([cd],{location:"CDMX"}),[cd]);
 assert.deepEqual(selectJobs([cd],{location:"ciudad de mexico"}),[cd]);
 assert.deepEqual(searchRecovery([origin,local],{query:"limpieza",location:"Tijuana",area:"Servicios"}).map(x=>[x.label,x.count]),[["Quitar ubicación",1]]);
});
