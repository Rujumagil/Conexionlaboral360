import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initial,interpret,turn} from '../vacantes/qualtia/entrevista.mjs';
test('THAY adapts the next question to a typed answer without keeping raw messages',()=>{
 let state=initial();
 const faq=turn(state,'¿Cuánto pagan?');assert.equal(faq.state,state);assert.match(faq.message,/\$2,730 MXN semanales antes de impuestos/);
 const ambiguous=turn(state,'datos que no representan una respuesta 8818888888');assert.equal(ambiguous.state,state);assert.doesNotMatch(ambiguous.message,/8818888888/);
 const travel=turn(state,'Vivo lejos, necesito revisar el traslado');assert.equal(travel.state.answers.traslado,'revisar');assert.match(travel.message,/no te descarta/);
 const work=turn(travel.state,'No tengo experiencia');assert.equal(work.state.answers.experiencia,'no');assert.match(work.message,/Puedes seguir/);
 const schedule=turn(work.state,'confirmar',{choice:true});assert.equal(schedule.done,true);
 assert.deepEqual(schedule.state.answers,{traslado:'revisar',experiencia:'no',disponibilidad:'confirmar'});
 assert.match(schedule.message,/autoriza el envío a Eterni/);
 assert.equal(turn(schedule.state,'si').done,true);
});
test('ordinary questions only use confirmed facts and stay in the current step',()=>{
 const place=interpret(0,'¿Dónde queda?');assert.match(place.text,/San Nicolás de los Garza, Nuevo León/);
 assert.match(interpret(2,'¿Cuál es el turno?').text,/Lunes a sábado, turnos rotativos de 8 horas/);
 assert.equal(interpret(0,'Sí, puedo llegar').value,'si');
 assert.equal(interpret(1,'Preferiría comentarlo en persona').value,'comentar');
 assert.equal(interpret(2,'Puedo revisar opciones de horario').value,'disponible');
});

test('THAY answers listed routes, benefits and process without advancing or asking for sensitive details',()=>{
 const state=initial();
 for(const [input,expected] of [
  ['¿Por dónde pasa la ruta 041?',/105, 527, 041, 001 y 240.*Av\. Conductores.*Petro Seven y Banregio/],
  ['rutas',/9 rutas/],
  ['¿Qué prestaciones tienen?',/\$580.*\$1,950.*4%.*18 días.*12 días.*\$400/],
  ['¿La vacante pide secundaria?',/mínima: primaria/],
  ['¿Tengo que ir en ayunas?',/Eterni te confirmará.*si debes acudir en ayunas/],
 ]){
  const faq=turn(state,input);
  assert.strictEqual(faq.state,state);
  assert.equal(faq.done,false);
  assert.match(faq.message,expected);
 }
 assert.equal(interpret(2,'Puedo rolar los tres turnos').value,'disponible');
});
