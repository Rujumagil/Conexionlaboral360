import {step,advance} from "./flujo.mjs";

const output=document.querySelector("[data-thay-message]");
const options=document.querySelector("[data-thay-options]");
if(output&&options) {
 let state=step();
 function render(focus=false) {
  output.textContent=state.message;
  options.replaceChildren(...state.choices.map(({id,label})=>{
   const button=document.createElement("button");
   button.type="button";
   button.className="button preview-link";
   button.textContent=label;
   button.addEventListener("click",()=>{state=advance(state.id,id);render(true)});
   return button;
  }));
  if(focus)output.focus();
 }
 render();
}
