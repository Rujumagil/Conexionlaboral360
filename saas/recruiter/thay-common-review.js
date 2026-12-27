(()=>{'use strict';
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
function validRows(data){return Array.isArray(data)&&data.length<=200&&new Set(data.map(r=>r?.receipt_id)).size===data.length&&data.every(r=>r&&uuid(r.receipt_id)&&uuid(r.conversation_id)&&uuid(r.vacancy_id)&&r.state==='complete_review'&&r.application_created===false);}
function validRegistered(data){return Array.isArray(data)&&data.length<=200&&new Set(data.map(r=>r?.receipt_id)).size===data.length&&data.every(r=>r&&uuid(r.receipt_id)&&uuid(r.conversation_id)&&uuid(r.vacancy_id)&&uuid(r.application_id)&&["pending","confirmed","conflict"].includes(r.link_state));}
function validReadiness(data){return !!data&&Number.isInteger(data.eligible_vacancies)&&data.eligible_vacancies>=0&&typeof data.actor_ready==='boolean';}
function mount(host,context,rpc,openChat,openCandidate){
 if(!host)return null;
 let generation=0,activeKey=null;
 const current=()=>{const c=context();return c?.active&&c.role==='recruiter'&&uuid(c.user)&&uuid(c.workspace)?{user:c.user,workspace:c.workspace,role:c.role,active:c.active,catalog:Array.isArray(c.catalog)?[...c.catalog]:[]}:null;};
 const key=c=>c.user+'|'+c.workspace;
 const live=(c,n)=>{const now=current();return now&&n===generation&&key(c)===key(now);};
 const text=(tag,value)=>{const n=document.createElement(tag);n.textContent=value;return n;};
 function reset(){generation++;activeKey=null;host.replaceChildren();host.hidden=true;}
 function enter(){
  const c=current();if(!c){reset();return;}const k=key(c);if(activeKey===k)return;
  reset();activeKey=k;const n=generation;
  void (async()=>{
   try{
    const [result,registered,readiness]=await Promise.all([Promise.resolve().then(()=>rpc('cl360_thay_review_queue',{p_workspace:c.workspace})).catch(()=>null),Promise.resolve().then(()=>rpc('cl360_thay_registered_queue',{p_workspace:c.workspace})).catch(()=>null),Promise.resolve().then(()=>rpc('cl360_thay_portal_readiness',{p_workspace:c.workspace})).catch(()=>null)]);if(!live(c,n))return;
    const reviewOK=!result?.error&&validRows(result?.data),registeredOK=!registered?.error&&validRegistered(registered?.data);
    const regs=registeredOK?registered.data:[];const registeredIds=new Set(regs.map(r=>r.receipt_id));
    const rows=[...(reviewOK?result.data.filter(r=>!registeredIds.has(r.receipt_id)):[]),...regs];
    const statusReady=!readiness?.error&&validReadiness(readiness?.data),actorReady=statusReady&&readiness.data.actor_ready;
    if(!rows.length&&(!statusReady||readiness.data.eligible_vacancies===0))return;
    const heading=text('h2','THAY · Postulaciones y revisión');host.append(heading,text('p','Entrevistas completas, registro seguro y vínculo al expediente. La valoración y contratación siempre las confirma el equipo de reclutamiento.'));
    const refresh=text('button','Actualizar');refresh.type='button';refresh.onclick=()=>{reset();enter();};host.append(refresh);
    const summary=text('p',statusReady?(actorReady?'Cuenta técnica configurada · confirma cada entrega al candidato.':'Registro privado pendiente de configuración del administrador.'):'No se pudo verificar la configuración del registro privado.');summary.setAttribute('role','status');host.append(summary);
    if(!rows.length){host.append(text('p',reviewOK&&registeredOK?'Todavía no hay entrevistas completas ni registros disponibles por revisar.':'No pudimos verificar todas las entrevistas y registros. Actualiza el panel antes de continuar.'));host.hidden=false;return;}
    let page=0;const list=text('div','');const pagination=text('div','');host.append(list,pagination);host.hidden=false;
    function render(){
     list.replaceChildren();pagination.replaceChildren();
     for(const r of rows.slice(page*5,page*5+5)){
      const box=text('article','');box.className='thay-review-card';const v=c.catalog?.find(x=>x.id===r.vacancy_id);
      box.append(text('strong',v?.title||'Vacante asignada'),text('p',r.application_id?(r.link_state==='conflict'?'Registro recibido · vínculo existente por revisar':r.link_state==='confirmed'?'Registro recibido · vínculo confirmado por reclutador':'Registro recibido · confirma el vínculo con su chat'):'Entrevista concluida · registro pendiente'));
      const chat=text('button','Abrir chat');chat.type='button';chat.onclick=()=>{if(live(c,n))openChat(r.conversation_id,c);};
      if(r.application_id){const view=text('button','Ver expediente');view.type='button';view.onclick=()=>{if(live(c,n)&&typeof openCandidate==='function')openCandidate(r.application_id,c);};box.append(chat,view);
       if(r.link_state==='pending'){
        const link=text('button','Confirmar vínculo');link.type='button';const linkResult=text('p','');linkResult.setAttribute('role','status');link.onclick=async()=>{if(!live(c,n)||link.disabled)return;if(!window.confirm('¿Confirmas que esta postulación corresponde a la persona de este chat? Se conservará el vínculo en su expediente.'))return;if(!live(c,n))return;link.disabled=true;linkResult.textContent='Confirmando…';try{const res=await rpc('cl360_thay_confirm_registered_link',{p_workspace:c.workspace,p_receipt:r.receipt_id,p_application:r.application_id,p_confirm:true});if(!live(c,n))return;if(res?.error||res?.data?.application_id!==r.application_id)throw Error();linkResult.textContent='Vínculo confirmado por reclutador.';}catch{if(live(c,n))linkResult.textContent='No se confirmó el vínculo. Revisa la conversación y actualiza el panel; no se cambió de etapa al candidato.';}};box.append(link,linkResult);
       }list.append(box);continue;}
      const issue=text('button','Generar enlace privado');issue.type='button';issue.className='primary';issue.disabled=!actorReady;
      const result=text('p','');result.setAttribute('role','status');
      issue.onclick=async()=>{
       if(!live(c,n)||issue.disabled||!actorReady)return;
       if(!window.confirm('¿Confirmas que revisaste esta entrevista y quieres generar un enlace privado de 30 minutos? Compártelo únicamente con la persona de esta conversación.'))return;if(!live(c,n))return;
       issue.disabled=true;result.textContent='Generando enlace…';
       try{const res=await rpc('cl360_thay_issue_contact_link',{p_workspace:c.workspace,p_receipt:r.receipt_id,p_confirm:true});if(!live(c,n))return;
        const d=res?.data;if(res?.error||!uuid(d?.token)||!Number.isFinite(Date.parse(d.expires_at))||Date.parse(d.expires_at)<=Date.now())throw Error();
        const field=text('input','');field.readOnly=true;field.type='text';field.setAttribute('aria-label','Enlace privado de postulación');field.value='https://conexionlaboral360.app/postular/privado/#token='+d.token;
        const copy=text('button','Copiar enlace');copy.type='button';copy.onclick=async()=>{if(!live(c,n)||Date.parse(d.expires_at)<=Date.now()){field.value='';copy.disabled=true;return;}try{await navigator.clipboard.writeText(field.value);result.textContent='Enlace copiado. Compártelo únicamente en el chat correcto.';}catch{field.select();result.textContent='Selecciona y copia el enlace.';}};
        result.textContent='Enlace de uso único. Vence en 30 minutos.';box.append(field,copy);
       }catch{if(live(c,n)){result.textContent='No se pudo generar el enlace. Puede existir uno vigente o faltar autorización. No lo reintentes de inmediato.';}}
      };box.append(chat,issue,result);list.append(box);
     }
     if(rows.length>5){const prev=text('button','Anterior'),next=text('button','Siguiente');prev.type=next.type='button';prev.disabled=page===0;next.disabled=(page+1)*5>=rows.length;prev.onclick=()=>{if(live(c,n)&&page>0){page--;render();}};next.onclick=()=>{if(live(c,n)&&(page+1)*5<rows.length){page++;render();}};pagination.append(prev,text('span',' '+(page+1)+' / '+Math.ceil(rows.length/5)+' '),next);}
    }render();
   }catch{if(live(c,n)){host.replaceChildren();host.hidden=true;}}
  })();
 }return {enter,reset};
}
window.cl360CommonThayReview={mount,validRows,validRegistered,validReadiness};
})();
