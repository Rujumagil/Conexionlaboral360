const q=document.querySelector("#question"),step=document.querySelector("#step"),choices=document.querySelector("#choices"),summary=document.querySelector("#summary");
const questions=[
 ["¿Puedes trasladarte a San Nicolás de los Garza, Nuevo León?",["Sí, puedo trasladarme","Necesito revisar el traslado"]],
 ["¿Has trabajado en producción o como ayudante general?",["Sí, tengo experiencia","Aún no tengo experiencia"]],
 ["¿Qué disponibilidad quieres que revise Eterni? El turno exacto no está publicado.",["Tengo disponibilidad para revisar opciones","Necesito confirmar el horario"]]
];
const answers=[];
const el=(tag,value)=>{const e=document.createElement(tag);e.textContent=value;return e;};
function button(label,onClick){const b=el("button",label);b.type="button";b.className="button preview-link";b.onclick=onClick;return b;}
function draw(focus=false){
 summary.replaceChildren();summary.hidden=true;choices.replaceChildren();const i=answers.length;
 if(i<questions.length){
  step.textContent="Pregunta "+(i+1)+" de "+questions.length;
  q.textContent=(i===0?"Hola, soy THAY. ":"")+questions[i][0];
  for(const answer of questions[i][1])choices.append(button(answer,()=>{answers.push(answer);draw(true);}));
 }else{
  step.textContent="Resumen de muestra para Eterni";
  q.textContent="Así se vería el resumen de la preentrevista. No se envió a Eterni ni se tomó una decisión de contratación.";
  for(const [label,value] of [["Vacante","Qualtia · Operario de producción / Ayudante general"],["Traslado",answers[0]],["Experiencia",answers[1]],["Disponibilidad",answers[2]],["Siguiente paso","Revisión humana por Eterni"]])summary.append(el("dt",label),el("dd",value));
  summary.hidden=false;
  choices.append(button("Volver a probar",()=>{answers.length=0;draw(true);}));
 }
 if(focus)q.focus();
}
draw();
