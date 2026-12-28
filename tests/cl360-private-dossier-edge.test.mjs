import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {handler} from '../supabase/functions/cl360-private-dossier-files/handler.mjs';
import {reviewDue,removeReviewed} from '../supabase/functions/cl360-private-dossier-files/retention.mjs';
import {DOCUMENT_COLLECTION_DISABLED} from '../saas/recruiter/dossier/dossier.mjs';
import {steps} from '../vacantes/eterni/dialogo.mjs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
let accessed=false;
const response=await handler({env:()=>{accessed=true;throw Error('must not access');},fetcher:()=>{accessed=true;throw Error('must not fetch');}})({get body(){accessed=true;throw Error('must not read');}});
assert.equal(response.status,410);assert.equal((await response.json()).code,'document_collection_disabled');assert.equal(accessed,false);assert.match(response.headers.get('cache-control'),/no-store/);
await assert.rejects(reviewDue({rpc:()=>{accessed=true;throw Error();}}));await assert.rejects(removeReviewed({authorized:true,rpc:()=>{accessed=true;throw Error();},removeFromStorage:()=>{accessed=true;throw Error();}}));assert.equal(accessed,false);
assert.equal(DOCUMENT_COLLECTION_DISABLED,true);
const page=read('../saas/recruiter/dossier/index.html');assert(!/<(?:script|form|input|button|select)\b/i.test(page));assert.match(page,/no recibe ni almacena documentos/i);assert.match(page,/entrevista presencial/i);assert(!/documentos privados · acceso protegido/i.test(read('../saas/recruiter/recruiter.js')));
assert.match(read('../saas/recruiter/candidate-tracker.js'),/Pregunta únicamente si los requisitos y la documentación están listos/);
for(const roleType of ['logistica','supervisor','ventas','contabilidad','instalaciones','general']){
 const q=steps({roleType,zone:'Zona ficticia',name:'Puesto ficticio'});
 const cv=q.find(x=>x.key==='cv'),docs=q.find(x=>x.key==='documentacion');assert(cv&&docs);assert.match(cv.question,/listo para mostrarlo en la entrevista presencial/i);assert.match(cv.question,/No envíes CV, documentos, fotos, copias ni números/i);assert.match(docs.question,/entrevista presencial/i);
}
for(const p of ['../assets/cl360-national-board.mjs','../vacantes/eterni/index.html','../vacantes/eterni/dialogo.mjs']){const c=read(p);assert(!/CV.{0,35}(anexarlo|entregarlo)|solicitará el CV|te pedirá tu CV/i.test(c),p);assert.match(c,/entrevista presencial/i);}
console.log('CL360: endpoint permanently gone; no body reads, no inputs/collection, no transfer/deletion, readiness prompts and candidate checklist verified.');
