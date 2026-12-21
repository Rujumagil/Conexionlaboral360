const questions = Object.freeze([
  Object.freeze({label:"Turno matutino", text:"Hola, soy THAY. La vacante de ejemplo es para auxiliar de almacén en Zapopan, en turno matutino. ¿Ese horario te funciona?", options:Object.freeze(["Sí, puedo en la mañana","Busco otro turno"])}),
  Object.freeze({label:"Experiencia en almacén", text:"Gracias. ¿Has trabajado antes en un almacén?", options:Object.freeze(["Sí, tengo experiencia","Sería mi primer empleo en almacén"])}),
  Object.freeze({label:"Traslado a Zapopan", text:"Por último, ¿puedes trasladarte a la zona de trabajo en Zapopan?", options:Object.freeze(["Sí, puedo trasladarme","Necesito revisar el trayecto"])})
]);
export function answerAt(step, index) {
  return Number.isInteger(step) && Number.isInteger(index) && step >= 0 && index >= 0 ? questions[step]?.options[index] ?? null : null;
}
export function sampleSummary(indexes) {
  if (!Array.isArray(indexes) || indexes.length !== questions.length) return [];
  const answers = questions.map((q, step) => [q.label, answerAt(step, indexes[step])]);
  if (answers.some(([,value]) => value === null)) return [];
  return [["Vacante","Auxiliar de almacén · Zapopan (ejemplo)"], ...answers, ["Siguiente paso","El reclutador revisa y decide si invita a entrevista."]];
}
export function mountDemo(doc) {
  const message=doc.querySelector("[data-demo-message]");
  const choices=doc.querySelector("[data-demo-choices]");
  const summary=doc.querySelector("[data-demo-summary]");
  const placeholder=doc.querySelector("[data-demo-placeholder]");
  if(!message||!choices||!summary||!placeholder) return;
  let indexes=[];
  function button(label, fn) {
    const el=doc.createElement("button");
    el.type="button"; el.className="button choice";
    el.textContent=label;
    el.addEventListener("click",fn,{once:true});
    choices.append(el);
  }
  function reset(){indexes=[];render(true);}
  function render(focus=false) {
    choices.replaceChildren();
    summary.replaceChildren();
    const complete=indexes.length===questions.length;
    summary.hidden=!complete;placeholder.hidden=complete;
    if(complete) {
      message.textContent="Listo. Así se vería el resumen para el reclutador. No se envió ninguna postulación.";
      for(const [key,value] of sampleSummary(indexes)){
        const dt=doc.createElement("dt");dt.textContent=key;
        const dd=doc.createElement("dd");dd.textContent=value;
        summary.append(dt,dd);
      }
      button("Reiniciar la demo",reset);
    }else{
      const q=questions[indexes.length];
      message.textContent=q.text;
      q.options.forEach((label,index)=>button(label,()=>{indexes.push(index);render(true);}));
      if(indexes.length)button("Volver a la pregunta anterior",()=>{indexes.pop();render(true);});
    }
    if(focus)message.focus({preventScroll:true});
  }
  render();
}
if(typeof document!=="undefined")mountDemo(document);
