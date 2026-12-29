import test from "node:test";import assert from "node:assert/strict";
import {freelanceBoardJobs,freelanceMessengerFor} from "../assets/cl360-board-eterni-freelance.mjs";
import {publicPlace,selectJobs,thayApplicationFor} from "../assets/cl360-public-jobs.mjs";
const fixtures=[{"ref":"ET-024","openings":1,"contact_ready":true},{"ref":"ET-028","openings":1,"contact_ready":true},{"ref":"ET-032","openings":1,"contact_ready":true},{"ref":"ET-037","openings":1,"contact_ready":true},{"ref":"ET-038","openings":1,"contact_ready":true},{"ref":"ET-039","openings":2,"contact_ready":true},{"ref":"ET-040","openings":1,"contact_ready":true},{"ref":"ET-041","openings":1,"contact_ready":true},{"ref":"ET-045","openings":1,"contact_ready":true},{"ref":"ET-047","openings":1,"contact_ready":true},{"ref":"ET-048","openings":1,"contact_ready":true},{"ref":"ET-049","openings":1,"contact_ready":true},{"ref":"ET-050","openings":1,"contact_ready":true},{"ref":"ET-051","openings":1,"contact_ready":true},{"ref":"ET-052","openings":1,"contact_ready":true},{"ref":"ET-053","openings":1,"contact_ready":true},{"ref":"ET-054","openings":1,"contact_ready":true},{"ref":"ET-055","openings":1,"contact_ready":true},{"ref":"ET-056","openings":1,"contact_ready":true},{"ref":"ET-057","openings":1,"contact_ready":true},{"ref":"ET-058","openings":1,"contact_ready":true},{"ref":"ET-067","openings":19,"contact_ready":true}];
test("approved exact roster only, no salary or confidential company",()=>{
 const rows=freelanceBoardJobs([...fixtures,{ref:"ET-999",openings:1,contact_ready:true},{ref:"ET-998",openings:1,contact_ready:true}]);assert.equal(rows.length,22);assert.equal(rows.reduce((n,j)=>n+j.openings,0),41);
 assert(!/\$|GRIP|Selene|commission|salary|sueldo/i.test(JSON.stringify(rows)));
 const tem=rows.find(j=>j.reference==="ET-067");assert.equal(tem.openings,19);assert.equal(tem.area,"Logística");assert.match(publicPlace(tem),/Tultitlán/);
 assert(selectJobs(rows,{query:"guardia",location:"CDMX"}).length>0);
 assert(selectJobs(rows,{query:"monitorista",location:"Santa Fe"}).length===2);
 assert.deepEqual(freelanceMessengerFor(tem,rows),{href:"https://m.me/1265671229952551",reference:"ET-067"});
 assert.equal(thayApplicationFor(tem,rows),null);assert.equal(freelanceMessengerFor({...tem},rows),null);
 assert.equal(freelanceMessengerFor(tem,[...rows,tem]),null);
 assert.equal(freelanceBoardJobs([...fixtures,fixtures[0]]).length,21);
 assert.equal(freelanceBoardJobs([{ref:"ET-067",openings:-1,contact_ready:true}]).length,0);
 const inactive=freelanceBoardJobs([{ref:"ET-067",openings:19,contact_ready:false}]);
 assert.equal(freelanceMessengerFor(inactive[0],inactive),null);
});
import {steps} from "../vacantes/eterni/dialogo.mjs";
test("eight current refs and job-specific interview prompts; unknown refs remain closed",()=>{
 const extra=[{ref:"ET-020",openings:1,contact_ready:true},{ref:"ET-063",openings:1,contact_ready:true},{ref:"ET-064",openings:1,contact_ready:true},{ref:"ET-065",openings:3,contact_ready:true},{ref:"ET-059",openings:1,contact_ready:true},{ref:"ET-062",openings:4,contact_ready:true},{ref:"ET-066",openings:1,contact_ready:true},{ref:"ET-067",openings:19,contact_ready:true}];
 const rows=freelanceBoardJobs([...extra,{ref:"ET-999",openings:4}],extra.map(x=>x.ref));
 assert.equal(rows.length,8);assert.equal(rows.reduce((n,j)=>n+j.openings,0),31);assert(rows.every(x=>x.webReady));
 assert(!/\\$|GRIP|Selene|commission|salary|sueldo/i.test(JSON.stringify(rows)));
 const exp=ref=>steps(rows.find(j=>j.reference===ref)).find(q=>q.key==="experiencia").question;
 assert.match(exp("ET-020"),/conciliaciones/);assert.match(exp("ET-063"),/seis meses/);assert.match(exp("ET-064"),/seis meses/);assert.match(exp("ET-065"),/No pasa nada/);assert.match(exp("ET-066"),/estándar.*licencia/);assert.match(exp("ET-062"),/3.5 toneladas/);assert.match(exp("ET-059"),/mantenimiento/);
});
