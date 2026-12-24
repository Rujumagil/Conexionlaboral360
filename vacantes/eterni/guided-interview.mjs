// Candidate-facing flow for the gated durable server. Only selected enums cross the wire.
export const NOTICE_DIGEST="eef63848ef6b85ec4c2f9d875c783fb2b922bd423d02b95d9817785eed1d20a3";
export async function mountGuided({job,api,say,steps,classify,doc=document,storage=sessionStorage,invite=null}){
 const $=id=>doc.getElementById(id),ref=job.reference,qs=steps(job).map(q=>q.key==="licencia"&&job.roleType==="logistica"?{...q,question:"¿Cuentas con licencia federal B o E vigente? No compartas números ni documentos."}:q),key='cl360.guided.v2.'+ref;
 let token=null,state=null,busy=false;
 const store=()=>{try{if(token)storage.setItem(key,token)}catch{/* current tab remains usable */}};
 const remove=()=>{try{storage.removeItem(key)}catch{}};
 function valid(x){return x?.ok===true&&x.ref===ref&&['orientation','consent_pending','questions','await_contact','complete','withdrawn','handoff'].includes(x.status)&&Number.isSafeInteger(x.revision)&&x.revision>=1&&Number.isFinite(Date.parse(x.expiresAt))&&x.noticeVersion==='eterni-freelance-interview-v2'&&x.noticeDigest===NOTICE_DIGEST&&(x.status!=='questions'||qs.some(q=>q.key===x.question))}
 function button(label,fn){const b=doc.createElement('button');b.type='button';b.textContent=label;b.disabled=busy;b.addEventListener('click',fn);$('options').append(b);}
 const message=(v)=>{$('status').textContent=v;};
 function render(announce=true){
  $('options').replaceChildren();$('options').hidden=false;$('contact').hidden=true;$('contact-fields').disabled=true;$('consent-panel').hidden=true;$('composer').hidden=!state||['complete','withdrawn','handoff','await_contact'].includes(state.status);
  if(!state){$('progress').textContent='No se pudo verificar la sesión';button('Cerrar y volver a la vacante',()=>{remove();token=null;location.reload()});return;}
  const q=qs.find(q=>q.key===state.question);
  const i=q?qs.indexOf(q):state.status==='await_contact'||state.status==='complete'?qs.length:0;
  $('progress-bar').max=qs.length;$('progress-bar').value=i;
  $('progress').textContent=q?'Pregunta '+(i+1)+' de '+qs.length:({orientation:'Conoce la vacante',consent_pending:'Autorización',await_contact:'Datos de contacto',complete:'Postulación registrada',withdrawn:'Sesión finalizada',handoff:'Atención humana'})[state.status];
  if(state.status==='orientation'){if(announce)say('THAY','Hola, soy THAY. Te acompaño a conocer la vacante. ¿Te interesa iniciar tu postulación?');button('Quiero postularme',()=>void step('begin'));}
  if(state.status==='consent_pending'){if(announce)say('THAY','Para continuar con tu postulación, hagamos una breve preentrevista. Tus respuestas se utilizarán exclusivamente para tu postulación y seguimiento con Rubén Martínez. Puedes consultar el aviso de privacidad en esta página. ¿Autorizas el registro?');$('consent-panel').hidden=false;$('consent').checked=false;$('guided-privacy').hidden=false;$('guided-consent-copy').hidden=false;$('legacy-privacy').hidden=true;$('legacy-consent-copy').hidden=true;button('No autorizo',()=>void step('consent_decline'));}
  if(q&&state.status==='questions'){if(announce)say('THAY',q.question);for(const [value,label] of q.options)button(label,()=>{say('Tú',label);void step('answer',{question:q.key,value})});}
  if(state.status==='await_contact'){if(announce)say('THAY','Gracias por contestar. Para terminar, registra tus datos de contacto en el formulario seguro. Rubén Martínez revisará tu postulación.');$('contact').hidden=false;$('contact-fields').disabled=busy;$('send').disabled=busy;}
  if(state.status==='complete'){if(announce)say('THAY','Gracias. Tu postulación quedó registrada para revisión de Rubén Martínez. No garantiza contratación.');$('contact').reset();}
  if(state.status==='withdrawn'){$('contact').reset();if(announce)say('THAY','Entendido. La preentrevista se detuvo. Para solicitudes de privacidad sobre datos ya enviados, consulta el aviso de esta página.');remove();}
  if(state.status==='handoff'){$('contact').reset();if(announce)say('THAY','Puedes solicitar atención directamente al equipo de reclutamiento por el canal oficial de la vacante. No se enviaron automáticamente tus datos de contacto.');remove();}
  if(!['complete','handoff','withdrawn'].includes(state.status))button('Prefiero atención humana',()=>void step('human'));
  if(!['handoff','withdrawn'].includes(state.status))button('Retirar autorización / salir',()=>void step('withdraw'));
 }
 async function start(){
  if(busy)return;busy=true;message('Preparando tu sesión…');
  try{const r=await api({action:'guided_begin',ref,invite,noticeDigest:NOTICE_DIGEST});invite=null;if(r.status!==200||!valid(r.data)||!/^[a-f0-9]{64}$/.test(r.data.token))throw Error();token=r.data.token;state=r.data;store();message('Sesión de THAY disponible.');}
  catch{invite=null;state=null;message('No fue posible iniciar una sesión. Puedes consultar la vacante o intentar más tarde.');}finally{busy=false;render();}
 }
 async function step(op,extra={}){
  if(busy||!token)return;busy=true;message('Verificando avance…');render(false);
  try{const r=await api({action:'guided_step',token,op,revision:state?.revision??null,...extra});
   if(r.status!==200||!valid(r.data))throw Error();state=r.data;
   message(r.data.reason==='existing_intake_review'?'Ya existe una postulación para revisión. No se creó otra.':r.data.stale?'Recuperamos tu avance registrado.':'Avance verificado.');
  }catch{message('No se pudo confirmar el avance. Consulta tu sesión antes de volver a enviar.');$('options').replaceChildren();busy=false;button('Recuperar mi avance',()=>void step('read'));button('Salir sin reenviar',()=>void step('withdraw'));$('contact-fields').disabled=true;$('send').disabled=true;$('composer').hidden=true;return;}
  finally{busy=false;}
  render();
 }
 $('consent').addEventListener('change',()=>{if($('consent').checked&&state?.status==='consent_pending')void step('consent_accept',{noticeDigest:NOTICE_DIGEST})});
 $('contact').addEventListener('submit',e=>{e.preventDefault();if(busy||state?.status!=='await_contact'||!$('contact').reportValidity())return;const f=new FormData($('contact'));void step('submit',{name:f.get('name'),phone:f.get('phone'),website:f.get('website')});});
 $('composer').addEventListener('submit',async e=>{
  e.preventDefault();if(busy||!state)return;const raw=$('answer').value;$('answer').value='';
  const q=qs.find(q=>q.key===state.question),r=classify(q||{key:'done',options:[]},raw,false);
  if(r.kind==='salary'){busy=true;try{const out=await api({action:'salary',ref});say('THAY',out.data?.ok===true&&typeof out.data.answer==='string'?out.data.answer:'Rubén Martínez deberá confirmarte el sueldo.');}catch{say('THAY','Rubén Martínez deberá confirmarte el sueldo.');}finally{busy=false;}}
  else if(r.kind==='info'&&r.topic==='human')void step('human');
  else if(r.kind==='info'){ // FAQ of potentially sensitive qualifications is intentionally not relayed from static catalog.
   const facts={benefits:job.confirmedBenefits,shift:job.confirmedShift,activities:job.activities.join(' '),zone:job.zone+', '+job.state};const v=facts[r.topic];if(typeof v==='string'&&!/\b(edad|pensionad|medic|salud|embaraz|sexo|genero)/i.test(v.normalize('NFD').replace(/\p{M}/gu,'')))say('THAY',v);else say('THAY','Rubén Martínez deberá confirmar ese dato.');}
  else say('THAY',q?'Para registrar tu respuesta con precisión, selecciona una de las opciones.':'Elige iniciar tu postulación o solicita atención humana.');
 });
 $('thay-chat').hidden=false;
 $('guided-pilot').hidden=true;try{token=storage.getItem(key)}catch{}
 if(token&&/^[a-f0-9]{64}$/.test(token)){await step('read');}else if(typeof invite==='string'&&/^[a-f0-9]{64}$/.test(invite)){token=null;await start();}else{state=null;render();}
}
