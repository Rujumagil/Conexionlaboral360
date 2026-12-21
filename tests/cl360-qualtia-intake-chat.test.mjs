import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initial,interpret,turn} from '../vacantes/qualtia/entrevista.mjs';
test('THAY adapts the next question to a typed answer without keeping raw messages',()=>{
 let state=initial();
 const faq=turn(state,'¿Cuánto pagan?');assert.equal(faq.state,state);assert.match(faq.message,/no ha publicado el sueldo/);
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
 assert.match(interpret(2,'¿Cuál es el turno?').text,/no está publicado/);
 assert.equal(interpret(0,'Sí, puedo llegar').value,'si');
 assert.equal(interpret(1,'Preferiría comentarlo en persona').value,'comentar');
 assert.equal(interpret(2,'Puedo revisar opciones de horario').value,'disponible');
});
