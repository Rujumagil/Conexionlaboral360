import {greeting, reply} from "./cl360-adre-knowledge.mjs?v=2";
const launch = document.querySelector("#adre-launch");
const dialog = document.querySelector("#adre-dialog");
if (launch && dialog && typeof dialog.showModal === "function") {
  const log=dialog.querySelector(".adre-log"), choices=dialog.querySelector(".adre-choices"), form=dialog.querySelector("form"), input=form.querySelector("input");
  let intent="", turns=0;
  const append=(label,text,kind,actions = []) => {
    const row=document.createElement("article");row.className="adre-message "+kind;
    const by=document.createElement("small");by.textContent=label;
    const p=document.createElement("p");p.textContent=text;
    row.append(by,p);
    if(actions.length){
      const nav=document.createElement("div");nav.className="adre-links";
      for(const action of actions){
        const a=document.createElement("a");a.href=action.href;a.textContent=action.text;
        if(action.href.startsWith("#")) a.addEventListener("click",()=>dialog.close());
        nav.append(a);
      }
      row.append(nav);
    }
    log.append(row);
    // Keep the transcript bounded and entirely in this page's memory.
    while(log.children.length>31)log.firstElementChild.remove();
    log.scrollTop=log.scrollHeight;
  };
  const render=(result)=>{
    append("ADRE",result.text,"agent",result.actions);
    choices.replaceChildren();
    for(const question of result.options){
      const button=document.createElement("button");button.type="button";button.textContent=question;
      button.addEventListener("click",()=>ask(question));
      choices.append(button);
    }
    log.scrollTop=log.scrollHeight;
  };
  function ask(text) {
    const clean=String(text).trim().slice(0,600);
    if(!clean)return;
    append("Tú",clean,"visitor");
    if(turns<80){turns++;const result=reply(clean,intent);intent=result.intent;render(result);}
    else {render({text:"Para continuar con una consulta más amplia, reinicia esta conversación o solicita un diagnóstico.",actions:[{text:"Solicitar diagnóstico",href:"#solicitar-demo"}],options:[]});}
    input.value="";
    input.focus({preventScroll:true});
  }
  function reset(){
    log.replaceChildren();intent="";turns=0;input.value="";render(greeting());
  }
  dialog.querySelector(".adre-reset").addEventListener("click",reset);
  dialog.querySelector(".adre-close").addEventListener("click",()=>dialog.close());
  launch.addEventListener("click",()=>{
    if(!log.childElementCount)reset();
    dialog.showModal();launch.setAttribute("aria-expanded","true");
    dialog.querySelector(".adre-close").focus({preventScroll:true});
  });
  dialog.addEventListener("close",()=>{launch.setAttribute("aria-expanded","false");launch.focus({preventScroll:true});});
  form.addEventListener("submit",event=>{event.preventDefault();ask(input.value);});
  launch.hidden=false;
}
