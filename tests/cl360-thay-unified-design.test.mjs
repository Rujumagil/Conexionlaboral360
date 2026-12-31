import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('..',import.meta.url));
const pages=['vacantes/postular/index.html','vacantes/eterni/index.html','asistente/index.html','vacantes/qualtia/index.html','vacantes/liverpool/index.html'];
const required={
 'vacantes/postular/index.html':['history','options','composer','answer','progress-bar','consent-link','status'],
 'vacantes/eterni/index.html':['history','options','composer','answer','progress-bar','status','guided-pilot','consent','contact'],
 'asistente/index.html':['messages','controls','question-form','candidate-question','progress','steps','fly-consent','legacy-mode'],
 'vacantes/qualtia/index.html':['thay-history','thay-options','thay-composer','thay-answer','thay-progress','qual-status','qual-form','qual-fields','qual-send'],
 'vacantes/liverpool/index.html':['thay-history','thay-options','thay-composer','thay-answer','thay-progress','qual-status','qual-form','qual-fields','qual-send']
};
const read=p=>readFileSync(resolve(root,p),'utf8');
test('five real public conversation entry points use the same premium asset and avatar, not duplicate themes',()=>{
 let avatar;
 for(const path of pages){const s=read(path);assert.match(s,/class="premium-interview/);assert.match(s,/href="[^"]*assets\/cl360-thay-chat\.css\?v=candidate2"/);const href=s.match(/href="([^"]*cl360-thay-chat\.css)\?v=candidate2"/)[1];assert.equal(resolve(root,dirname(path),href),resolve(root,'assets/cl360-thay-chat.css'));assert(existsSync(resolve(root,dirname(path),href)));
 const image=s.match(/<span class="thay-avatar"[^>]*>.*?<\/span>/s)?.[0];assert(image,path);if(!avatar)avatar=image;else assert.equal(image,avatar,path);
 const markup=s.replace(/<script[^>]*>[\s\S]*?<\/script>/g,"").replace(/<style[^>]*>[\s\S]*?<\/style>/g,"");const ids=[...markup.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length,path);for(const id of required[path])assert(ids.includes(id),path+' lost '+id);
 }
});
test('legacy exact-vacancy guard and specialized availability gates remain; disabled routes do not become active via style',()=>{
 const legacy=read('asistente/index.html');assert.match(legacy,/resolveThayJob\(await fetchLegacyJobs\(\),requested\)/);assert.match(legacy,/if\(!scoped\)\{await stage\("thayUnavailable"/);assert.match(legacy,/href="\.\.\/vacantes\/#vacantes"/);assert.match(legacy,/selected=scoped;jobs=\[scoped\]/);
 for(const folder of ['qualtia','liverpool']){const s=read('vacantes/'+folder+'/index.html');assert.match(s,/Las postulaciones aún no están habilitadas/);assert.match(s,/<section id="thay-chat"[^>]* hidden>/);assert.match(s,/<form id="qual-form"[^>]* hidden>/);assert.match(s,/id="qual-fields" disabled/);assert.match(s,/name="consent" type="checkbox" required/);}
});

test('CLab360 is the sole public recruiter label for the two Rubén portfolios; G&C remains separate',()=>{
 for(const p of ['vacantes/postular/index.html','vacantes/eterni/index.html']){const s=read(p);assert.match(s,/<small>Reclutador asignado<\/small><strong>CLab360<\/strong>/);assert.match(s,/recruiter-initial" aria-hidden="true">CL</);assert.doesNotMatch(s,/Rubén Martínez/);}
 for(const p of ['vacantes/postular/postular.mjs','vacantes/postular/dialogo.mjs','vacantes/eterni/postulacion.mjs','vacantes/eterni/guided-interview.mjs','assets/cl360-board-eterni-freelance.mjs','assets/cl360-board-conectalen.mjs','assets/cl360-national-board.mjs']){const s=read(p);assert.doesNotMatch(s,/Rubén Martínez/);assert.match(s,/CLab360/);}
 assert.match(read('asistente/index.html'),/Astrid/);
});

test('candidate conditions and correction are available before sending, with no unapproved salary exposure',()=>{
 const board=read('assets/cl360-national-board.mjs');assert.match(board,/candidate-apply/);assert.match(board,/Sueldo por confirmar/);
 assert.match(board,/if\(route\)\{const topApply/);
 for(const page of ['vacantes/postular/index.html','vacantes/eterni/index.html'])assert.match(read(page),/Corregir respuesta anterior/);
 const gc=read('asistente/index.html');assert.match(gc,/thayMode\?askThayPermission:askContact/);assert.match(gc,/thayConsent=true;return askThayName/);assert.match(gc,/answers.name=name;void askContact/);assert.match(gc,/thayMode&&\["loading","done"\].includes\(stage\)/);
});
