import test from 'node:test';
import assert from 'node:assert/strict';
import {questions,interpret,replyToFaq} from '../vacantes/postular/dialogo.mjs';
const job={reference:'CL-101',name:'Chofer vendedor',zone:'Naucalpan',confirmedRequirements:'Licencia E vigente; primaria; 1 año de experiencia.',confirmedShift:'Lunes a sábado',confirmedBenefits:'Confirmar con reclutamiento',activities:['Reparto']};
test('all 14 openings exactly match allowed screening keys; license only for CL-101',()=>{
 for(let n=101;n<=114;n++){
  const qs=questions({...job,reference:'CL-'+n});assert.equal(qs.length,n===101?7:6);
  assert.deepEqual(qs.map(q=>q.key),['traslado','experiencia','disponibilidad','estudios',...(n===101?['licencia']:[]),'documentacion','cv']);
  for(const q of qs){assert.ok(q.question);for(const [v] of q.options)assert.deepEqual(interpret(q,v,true),{kind:'value',value:v});}
 }
});
test('free-language classification, conservative on ambiguity and PII',()=>{
 const qs=questions(job),[commute,exp,shift,study]=qs;
 assert.deepEqual(interpret(commute,'Sí, puedo llegar'),{kind:'value',value:'si'});
 assert.deepEqual(interpret(exp,'No tengo experiencia'),{kind:'value',value:'no'});
 assert.deepEqual(interpret(shift,'Puedo trabajar'),{kind:'value',value:'disponible'});
 assert.equal(interpret(commute,'Sí pero me queda lejos').kind,'clarify');
 assert.equal(interpret(study,'Terminé secundaria').kind,'clarify');
 assert.equal(interpret(exp,'5500000000').kind,'clarify');assert.equal(interpret(exp,'correo@ejemplo.test').kind,'clarify');
 assert.equal(interpret(exp,'¿Cuánto es el sueldo?').kind,'salary');
 assert.deepEqual(interpret(exp,'¿Cuál es el horario?'),{kind:'info',topic:'shift'});
 assert.equal(replyToFaq('shift',job),job.confirmedShift);
 assert.equal(replyToFaq('requirements',job),job.confirmedRequirements);
 assert.equal(replyToFaq('benefits',job),job.confirmedBenefits);
});
test('no experience requirement is not turned into a rejection',()=>{
 const q=questions({...job,reference:'CL-103',name:'Auxiliar de limpieza',confirmedRequirements:'Primaria concluida. No se requiere experiencia.'})[1];
 assert.match(q.question,/no se requiere experiencia previa/);assert.deepEqual(interpret(q,'No',true),{kind:'clarify'});assert.deepEqual(interpret(q,'No'),{kind:'value',value:'no'});
});

test('explicit higher education gets a conversational confirmation only for an unambiguous published minimum',()=>{
 const q=questions({...job,reference:'CL-103',name:'Auxiliar de limpieza',confirmedRequirements:'Primaria concluida. No se requiere experiencia.'})[3];
 assert.deepEqual(interpret(q,'Terminé la secundaria'),{kind:'confirm',level:'secundaria',minimum:'primaria'});
 for(const input of ['Terminé la secundaria pero no tengo certificado','Tengo secundaria','Terminé la primaria 1234567890','Terminé la primaria?','Terminé la primaria aunque no tengo papeles'])assert.equal(interpret(q,input).kind,'clarify',input);
 assert.equal(interpret({...q,requirements:'Primaria concluida con certificado'},'Terminé la secundaria').kind,'clarify');
 assert.equal(interpret({...q,requirements:'Preparatoria concluida'},'Terminé la secundaria').kind,'clarify');
});
test('confirmed catalog with interview policy always produces review, no automatic rejection',()=>{
 const today=new Date().toISOString().slice(0,10),future=new Date(Date.now()+7*86400e3).toISOString().slice(0,10);
 const q=questions({...job,mobility:{transport:'yes',verified_on:today,valid_until:future,zones:[],own_transport:null,own_transport_review:true,thursday_review:true}})[0];
 assert.match(q.question,/jueves se validan en entrevista presencial/);assert.equal(q.options.length,1);assert.equal(q.options[0][0],'revisar');assert.deepEqual(interpret(q,'Sí, puedo llegar'),{kind:'value',value:'revisar'});assert.deepEqual(interpret(q,'revisar',true),{kind:'value',value:'revisar'});assert.equal(interpret(q,'si',true).kind,'clarify');
});

test('Sanmina asks eight physical documents and does not promise a pass if missing',()=>{const q=questions({...job,reference:'CL-128',name:'Ayudante día Sanmina',confirmedRequirements:'Sin experiencia; secundaria.'}).find(x=>x.key==='documentacion');assert.match(q.question,/INE original vigente.*CURP.*NSS.*Constancia.*acta.*domicilio.*estudios.*estado de cuenta/s);assert.match(q.question,/no podrás recibir cita ni pase/);assert.deepEqual(interpret(q,'me falta revisar algún documento',true),{kind:'clarify'});assert.deepEqual(interpret(q,'revisar',true),{kind:'value',value:'revisar'});});
