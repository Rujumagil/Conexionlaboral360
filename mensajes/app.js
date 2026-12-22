(()=>{
"use strict";
const URL="https://qwxydjotwhniahaovrff.supabase.co",KEY="sb_publishable_17NekbDHp_ssL_Pf-CnqPg_v0acxqn3",WS="c7ab2a78-08e0-4a29-8a3b-fadaf244002f";
const db=window.supabase?.createClient(URL,KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});
const $=id=>document.getElementById(id);
const fmt=s=>s?new Date(s).toLocaleString("es-MX",{dateStyle:"short",timeStyle:"short"}):"—";
const statusNames={waiting:"Pendiente",bot:"Andy",human:"Atención humana",closed:"Cerrada"};
let user=null,threads=[],candidates=[],jobs=[],previews=[],activeId=null,loading=false,installPrompt=null,refreshTimer=null,messengerReadError=false;
let messageAlertsEnabled=false;
const messageScope=new window.URL("./",document.baseURI).href;
const inboxParams=new URLSearchParams(location.search);
const personalRequested=inboxParams.get("vista")==="personal";
const qaRequestedId=inboxParams.get("prueba")==="envio-manual"?inboxParams.get("conversation"):null;
const qaMarker="Prueba CL360 envío manual";
let qaReadyThread=null, assignedReadyThread=null, assignedDeadline=0, assignedClock=null;
function clearMessengerWindow(){
 clearInterval(assignedClock);assignedClock=null;assignedDeadline=0;assignedReadyThread=null;
 const label=$("messenger-window");label.hidden=true;label.textContent="";
}
function showMessengerWindow(t,deadline){
 clearMessengerWindow();assignedDeadline=deadline;assignedReadyThread=t.id;
 const label=$("messenger-window");
 function tick(){
  if(activeId!==t.id){clearMessengerWindow();return;}
  const ms=assignedDeadline-performance.now(), total=Math.max(0,Math.ceil(ms/1000));
  label.hidden=false;
  if(ms<=0){
   clearInterval(assignedClock);assignedClock=null;assignedReadyThread=null;
   label.textContent="Ventana de Messenger cerrada. Espera un nuevo mensaje para responder.";
   updateComposer();return;
  }
  const pad=n=>String(n).padStart(2,"0");
  label.textContent="Tiempo restante para responder: "+pad(Math.floor(total/3600))+":"+pad(Math.floor(total%3600/60))+":"+pad(total%60);
 }
 tick();if(assignedReadyThread===t.id)assignedClock=setInterval(tick,1000);
}
const sendEndpoint="https://app.proyectocompas.app/api/integrations/meta/messenger/cl360-send";
function canUseAssignedComposer(t){
 return personalMessenger&&!!t&&t.channel==="messenger"&&t.id===assignedReadyThread&&performance.now()<assignedDeadline&&
  !!user?.id&&t.handler_id===user.id&&t.status!=="closed"&&t.externalId!==qaRequestedId;
}
function canUseStaffComposer(t){return canUsePilotComposer(t)||canUseAssignedComposer(t);}
async function assignedMessengerEligibility(t, actor){
 try{
  const {data:{session},error}=await db.auth.getSession();
  if(error||session?.user?.id!==actor||user?.id!==actor)return null;
  const startedAt=performance.now();
  const response=await fetch(sendEndpoint+"?mode=assigned",{method:"POST",redirect:"error",
   signal:AbortSignal.timeout(5000),headers:{Authorization:"Bearer "+session.access_token,"Content-Type":"application/json"},
   body:JSON.stringify({conversationId:t.externalId,action:"eligibility"})});
  const result=await response.json().catch(()=>null);
  if(response.ok&&result?.ok===true&&result.code==="ELIGIBLE"&&Number.isFinite(result.remainingMs)&&result.remainingMs>0&&result.remainingMs<=86400000)return {deadline:startedAt+result.remainingMs};
  return ["WINDOW_CLOSED","DELIVERY_UNCONFIRMED"].includes(result?.code)?result.code:null;
 }catch{return null;}
}
const qaCompleted=new Set();
function canUsePilotComposer(t){
 return personalMessenger&&!!t&&t.channel==="messenger"&&t.externalId===qaRequestedId&&
  t.id===qaReadyThread&&!!user?.id&&t.handler_id===user.id&&t.status!=="closed";
}
const staffInboxRoles=new Set(["owner","admin","manager","sales","support"]);
let personalMessenger=personalRequested,authVersion=0,authChanging=false,personalInboxFailed=false,webInboxUnavailable=false,inboxChannel='all';
function setInboxMode(personal){
 inboxChannel='all';webInboxUnavailable=false;
 document.querySelectorAll('[data-inbox-channel]').forEach(b=>{const active=b.dataset.inboxChannel==='all';b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));});
 personalMessenger=personal;personalInboxFailed=false;
 $("inbox-title").textContent=personal?"Mis conversaciones":"Conversaciones";
 $("inbox-subtitle").textContent=personal?"Messenger · conversaciones asignadas a tu cuenta":"Atención de candidatos";
 $("inbox-personal-channels").hidden=!personal;$("inbox-personal-channels").classList.toggle("hidden",!personal);
 $("search").placeholder=personal?"Buscar por nombre":"Buscar candidato o vacante";
 for(const item of [$("composer"),$("info-toggle"),...document.querySelectorAll("[data-filter=waiting],[data-filter=bot],[data-filter=human],[data-tab=waiting],[data-tab=bot],[data-tab=human]")]){
  item.hidden=personal;item.classList.toggle("hidden",personal);
 }
 for(const item of document.querySelectorAll("[data-filter=review],[data-filter=active],[data-tab=review],[data-tab=active],[data-tab=closed]")){
  item.hidden=!personal;item.classList.toggle("hidden",!personal);
 }
}
setInboxMode(personalRequested);
const pushClient=window.CL360Push?.setup({db,url:URL,key:KEY,scope:messageScope,getActor:()=>user?.id,onStatus:message=>{$("install-hint").textContent=message;}});
for(const [id,action] of [["push-menu","enable"],["push-test-menu","test"],["push-disable-menu","disable"]]){
 $(id)?.addEventListener("click",()=>{$("app-menu").classList.add("hidden");pushClient?.perform(action);});
}
$("sound-menu")?.addEventListener("click",async()=>{
 $("app-menu").classList.add("hidden");
 try{await window.CL360Sound.test();$("install-hint").textContent="Sonido activado. Debes escuchar dos tonos; sonará con mensajes entrantes mientras esta app esté visible.";}
 catch(e){$("install-hint").textContent="No se pudo reproducir. Revisa volumen y permisos de audio: "+e.message;}
});
async function pollMessageAlerts(contacts,actor){
 if(!messageAlertsEnabled||user?.id!==actor||!window.CL360Alerts)return;
 const {data,error}=await db.from("cl360_followups").select("id,candidate_id,title,due_at,status,assigned_user_id").eq("workspace_id",WS).eq("status","pending").order("due_at").limit(500);
 if(error||user?.id!==actor)return;
 const events=window.CL360Alerts.collect(contacts,data||[],actor);
 try{await window.CL360Alerts.notify(actor,events,()=>user?.id===actor&&messageAlertsEnabled,messageScope);}
 catch{$("install-hint").textContent="No se pudo mostrar el aviso. Consulta el centro de seguimiento.";}
}
const candidate=id=>candidates.find(c=>c.id===id);
const job=slug=>jobs.find(j=>j.slug===slug)?.title||slug||"Postulación";
const phone=p=>{const digits=String(p||"").replace(/\D/g,"");return digits.length===10?"52"+digits:digits;};
function setActiveChat(open){
 $("conversation-section").classList.toggle("no-active-chat",!open);
 $("chat-welcome").setAttribute("aria-hidden",open?"true":"false");
}
function resizeReply(){
 const field=$("reply");
 field.style.height="auto";
 field.style.height=Math.min(field.scrollHeight,120)+"px";
}
function accessState(mode,message=""){
 $("session-gate").classList.toggle("hidden",mode==="signedIn"||mode==="login");
 $("signin").classList.toggle("hidden",mode!=="login");$("app").classList.toggle("hidden",mode!=="signedIn");
 $("session-message").textContent=message;
 $("session-retry").hidden=mode!=="retry";$("session-change").hidden=mode!=="denied";
}
function resetInboxSession(){
 ++authVersion;
 if(refreshTimer){clearInterval(refreshTimer);refreshTimer=null;}
 user=null;threads=[];candidates=[];jobs=[];previews=[];messageAlertsEnabled=false;
 window.CL360Sound?.reset();
 clearPersonalMessenger();$("thread-list").replaceChildren();$("context-details").replaceChildren();$("context-panel").classList.add("hidden");
 $("app-menu").classList.add("hidden");$("reply").value="";$("search").value="";$("meta").textContent="";$("state").textContent="";
 $("send-whatsapp").removeAttribute("href");$("filter").value="all";$("signin-error").textContent="";
}
async function authenticate(){
 resetInboxSession();const version=authVersion,currentRun=()=>version===authVersion;
 accessState("checking","Comprobando tu sesión de Conexión Laboral 360…");
 if(!db){accessState("retry","No se pudo cargar el servicio de acceso.");return;}
 try{
  const {data,error}=await db.auth.getUser();
  if(!currentRun())return;
  if(error?.name==="AuthSessionMissingError"||error?.code==="session_not_found"||(!error&&!data?.user)){
   accessState("login");return;
  }
  if(error||!data?.user){
   if(error?.status===401||error?.code==="refresh_token_not_found"||error?.code==="refresh_token_already_used"){accessState("login");return;}
   accessState("retry","No se pudo comprobar tu sesión. Reintenta; no hace falta volver a escribir la contraseña.");return;
  }
  const current=data.user;let personal=personalRequested,initial;
  if(!personal){
   const {data:member,error:membershipError}=await db.from("workspace_members").select("role,status").eq("workspace_id",WS).eq("user_id",current.id).eq("status","active").maybeSingle();
   if(!currentRun())return;
   if(membershipError){accessState("retry","No se pudieron consultar los permisos de tu cuenta. Reintenta.");return;}
   personal=!(member?.status==="active"&&staffInboxRoles.has(member.role));
  }
  if(personal){
   // A personal URL never falls back to the team inbox. The server checks the personal grant.
   initial=await db.rpc("cl360_messenger_my_inbox",{p_conversation:null});
   if(!currentRun())return;
   if(!validPersonalInbox(initial,current.id)){
    if(initial.error&&(initial.error.code==="42501"||initial.error.message==="personal_inbox_unavailable")){
     accessState("denied","Tu sesión está activa, pero esta cuenta no tiene acceso a esta bandeja.");return;
    }
    accessState("retry","No se pudo verificar el acceso a Mis conversaciones. Tu sesión no se cerró.");return;
   }
  }
  setInboxMode(personal);user=current;accessState("signedIn");setFilter("all");
  // A previous session's pending reads cannot stop the new session from loading.
  loading=false;
  if(personal)await refreshPersonalMessenger(current.id,false,initial);else await refresh();
  if(!currentRun())return;
  const requested=new URLSearchParams(location.search).get("conversation");
  if(requested&&threads.some(t=>t.id==="messenger:"+requested))await openConversation("messenger:"+requested);
  if(currentRun())refreshTimer=setInterval(()=>{if(document.visibilityState==="visible")refresh(true);},30000);
 }catch{
  if(currentRun()){resetInboxSession();accessState("retry","No se pudo verificar el acceso. Reintenta sin volver a iniciar sesión.");}
 }
}
async function signOutInbox(){
 if(authChanging)return;
 authChanging=true;resetInboxSession();accessState("checking","Cerrando sesión…");
 try{
  const {error}=await db.auth.signOut();if(error)throw error;
  accessState("login");
 }catch{accessState("denied","No se pudo cerrar la sesión. Usa Cambiar de cuenta para reintentar.");}
 finally{authChanging=false;}
}
const personalAndyHandoffReasons=Object.freeze({
 human_requested:"La persona pidió hablar con reclutamiento.",
 callback_requested:"La persona pidió una llamada. Revisa el consentimiento antes de contactar.",
 preinterview_ready:"Hay una preentrevista para revisar. No se ha confirmado una cita.",
 needs_review:"Andy dejó un caso que necesita revisión humana."
});
function renderPersonalAndyHandoff(reason){
 const controls=$("human-controls");controls.replaceChildren();
 if(typeof reason!=="string"||!Object.hasOwn(personalAndyHandoffReasons,reason))return;
 const notice=document.createElement("p");notice.className="control-note";notice.setAttribute("role","status");
 const title=document.createElement("strong");title.textContent="Andy · Revisión pendiente";
 notice.append(title,document.createTextNode(" · "+personalAndyHandoffReasons[reason]));
 controls.append(notice);
}
function validPersonalInbox({data,error},actor){
 return !error&&Array.isArray(data)&&data.every(x=>x&&x.assigned_user_id===actor&&typeof x.id==="string");
}
async function refreshPersonalMessenger(actor,silent,initial){
 const version=authVersion;loading=true;$("refresh").disabled=true;
 if(!silent)$("count").textContent="Consultando tus conversaciones…";
 try{
  const inbox=initial??await db.rpc("cl360_messenger_my_inbox",{p_conversation:null});
  if(user?.id!==actor||version!==authVersion)return;
  if(!validPersonalInbox(inbox,actor))throw Error("scope");
  const {data}=inbox;
  personalInboxFailed=false;messengerReadError=false;threads=[];candidates=[];jobs=[];previews=[];
  for(const x of data){
   const id="messenger:"+x.id;threads.push({id,externalId:x.id,channel:"messenger",candidate_id:id,status:["closed","archived"].includes(x.status)?"closed":"human",handler_id:actor,last_message_at:x.last_message_at,
    andyHandoffReason:["open","pending"].includes(x.status)&&typeof x.andy_handoff_reason==="string"&&Object.hasOwn(personalAndyHandoffReasons,x.andy_handoff_reason)?x.andy_handoff_reason:null});
   candidates.push({id,full_name:x.display_name||"Contacto de Facebook",job_slug:"Facebook Messenger"});
   if(x.last_message_preview)previews.push({conversation_id:id,source:"candidate",visibility:"candidate",body:x.last_message_preview});
  }
  try{
   const web=await db.rpc("cl360_web_my_threads");
   if(user?.id!==actor||version!==authVersion)return;
   webInboxUnavailable=!!web.error||!Array.isArray(web.data)||!web.data.every(x=>x?.assigned_user_id===actor&&typeof x.id==="string"&&(!x.handler_id||x.handler_id===actor));
   if(!webInboxUnavailable)for(const x of web.data){
    const id="web:"+x.id;
    threads.push({id,externalId:x.id,channel:"web",candidate_id:id,status:x.status,handler_id:x.handler_id,last_message_at:x.last_message_at,webLive:true});
    candidates.push({id,full_name:x.full_name,job_slug:x.job_title||x.job_slug||"Bolsa web"});
    if(x.last_message_preview)previews.push({conversation_id:id,source:"candidate",visibility:"candidate",body:x.last_message_preview});
   }
  }catch{if(user?.id!==actor||version!==authVersion)return;webInboxUnavailable=true;}
  renderThreads();
  if(activeId&&threads.some(t=>t.id===activeId))await openConversation(activeId,false,true);
  else if(activeId)clearPersonalMessenger();
 }catch{
  if(user?.id===actor&&version===authVersion){threads=[];candidates=[];previews=[];personalInboxFailed=true;clearPersonalMessenger();renderThreads();}
 }finally{if(version===authVersion){loading=false;$("refresh").disabled=false;}}
}
function clearPersonalMessenger(){
 activeId=null;qaReadyThread=null;clearMessengerWindow();updateComposer();setActiveChat(false);$("timeline").replaceChildren();renderPersonalAndyHandoff(null);$("person").textContent="Selecciona una conversación";
 $("conversation-section").classList.add("hidden-mobile");$("inbox-section").classList.remove("hidden-mobile");
}
async function refresh(silent=false){
 if(!user||loading)return;
 if(personalMessenger){await refreshPersonalMessenger(user.id,silent===true);return;}
 const actor=user.id,version=authVersion;
 loading=true;$("refresh").disabled=true;
 if(!silent)$("count").textContent="Actualizando conversaciones…";
 const [t,c,j,m,fb]=await Promise.all([
  db.from("cl360_conversations").select("id,candidate_id,status,handler_id,last_message_at,fly_session_hash,live_chat_enabled").eq("workspace_id",WS).order("last_message_at",{ascending:false}).limit(300),
  db.from("cl360_candidates").select("id,full_name,phone,job_slug,stage").eq("workspace_id",WS).limit(500),
  db.from("cl360_jobs").select("slug,title,status").eq("workspace_id",WS).limit(100),
  db.from("cl360_chat_messages").select("conversation_id,source,visibility,body,created_at").eq("workspace_id",WS).order("created_at",{ascending:false}).limit(500),
  db.rpc("cl360_messenger_pipeline")
 ]);
 if(user?.id!==actor||version!==authVersion)return;
 loading=false;$("refresh").disabled=false;
 if(t.error||c.error||j.error){$("count").textContent="Error al cargar. Pulsa ↻ para reintentar.";return;}
 messengerReadError=!!fb.error||!Array.isArray(fb.data);
 const external=messengerReadError?[]:fb.data;
 if(!messengerReadError){window.CL360Sound?.observe(external,actor);void pollMessageAlerts(external,actor).catch(()=>{});}
 threads=t.data||[];candidates=c.data||[];jobs=j.data||[];previews=m.error?[]:(m.data||[]);
 const linked=new Set(external.map(x=>x.candidate_id).filter(Boolean));
 threads=threads.filter(t=>!linked.has(t.candidate_id)||t.live_chat_enabled);
 for(const x of external){
  const id="messenger:"+x.id;
  const real=x.candidate_id&&candidate(x.candidate_id);
  threads.push({id,externalId:x.id,channel:"messenger",candidate_id:real?real.id:id,andy:x.andy||null,status:["closed","archived"].includes(x.status)?"closed":x.assigned_user_id?"human":"waiting",handler_id:x.assigned_user_id,last_message_at:x.last_message_at});
  if(!real)candidates.push({id,full_name:x.display_name||"Contacto de Facebook",job_slug:"Facebook Messenger"});
  if(x.last_message_preview)previews.push({conversation_id:id,source:"candidate",visibility:"candidate",body:x.last_message_preview});
 }
 renderThreads();
 if(activeId&&threads.some(x=>x.id===activeId))await openConversation(activeId,false,true);
 else if(activeId){activeId=null;setActiveChat(false);$("conversation-section").classList.add("hidden-mobile");$("inbox-section").classList.remove("hidden-mobile");}
}
function setFilter(value){
 if(!(personalMessenger?["all","review","active","closed"]:["all","waiting","human","bot","closed"]).includes(value))return;
 $("filter").value=value;
 document.querySelectorAll("[data-filter]").forEach(b=>{
  const active=b.dataset.filter===value;b.classList.toggle("active",active);b.setAttribute("aria-pressed",String(active));
 });
 document.querySelectorAll("[data-tab]").forEach(b=>{const active=b.dataset.tab===value;b.classList.toggle("active",active);b.setAttribute("aria-pressed",String(active));});
 renderThreads();
}
function renderThreads(){
 const normalized=s=>s.toLocaleLowerCase("es-MX").normalize("NFD").replace(/\p{Diacritic}/gu,"");
 const q=$("search").value.trim(),personalQuery=personalMessenger?normalized(q):"",teamQuery=q.toLocaleLowerCase("es-MX"),digits=q.replace(/\D/g,""),filter=$("filter").value;
 const matches=(t,type)=>type==="all"||(type==="review"?Boolean(t.andyHandoffReason):type==="active"?t.status!=="closed":type==="human"?t.status==="human"&&t.handler_id===user?.id:t.status===type);
 const priority=t=>personalMessenger?(t.andyHandoffReason?0:t.status==="closed"?2:1):(t.status==="waiting"?0:t.status==="human"&&t.handler_id===user?.id?1:t.status==="bot"?2:t.status==="human"?3:4);
 const selectedChannel=t=>!personalMessenger||inboxChannel==="all"||t.channel===inboxChannel;
 const filtered=threads.filter(t=>{
  if(!selectedChannel(t))return false;
  const c=candidate(t.candidate_id);
  const name=String(c?.full_name||"");
  return matches(t,filter)&&(!q||(personalMessenger?normalized(name).includes(personalQuery):name.toLocaleLowerCase("es-MX").includes(teamQuery)||job(c?.job_slug).toLocaleLowerCase("es-MX").includes(teamQuery)||(digits.length>=3&&String(c?.phone||"").replace(/\D/g,"").includes(digits))));
 }).sort((a,b)=>priority(a)-priority(b)||new Date(b.last_message_at||0)-new Date(a.last_message_at||0));
 const failed=personalMessenger&&personalInboxFailed;
 $("count").textContent=failed?"No se pudo verificar tu bandeja personal. No mostramos conversaciones anteriores.":filtered.length+" "+(filtered.length===1?"conversación":"conversaciones")+(messengerReadError?" · Messenger no disponible":"")+(personalMessenger&&webInboxUnavailable&&inboxChannel!=="messenger"?" · Web no disponible":"");
 const waiting=threads.filter(t=>matches(t,personalMessenger?"review":"waiting")).length;
 const labels={all:"Todos",review:"Por revisar",active:"Abiertas",waiting:"Pendientes",human:"Mis chats",bot:"Andy",closed:personalMessenger?"Cerradas":"Cerrados"};
 document.querySelectorAll("[data-filter]").forEach(button=>{const type=button.dataset.filter;button.textContent=labels[type]+(failed?"":" ("+threads.filter(t=>selectedChannel(t)&&matches(t,type)).length+")");});
 $("inbox-badge").hidden=!waiting;$("inbox-badge").textContent=String(waiting);
 const limit=personalMessenger&&threads.length>=300;$("personal-list-limit").hidden=!limit;$("personal-list-limit").classList.toggle("hidden",!limit);
 $("inbox-subtitle").textContent=personalMessenger?(waiting?waiting+(waiting===1?" conversación derivada por Andy":" conversaciones derivadas por Andy"):"Messenger y Web · solo tus conversaciones asignadas"):(waiting?waiting+" pendiente"+(waiting===1?"":"s")+" de atención":"Atención a candidatos");
 const list=$("thread-list");list.replaceChildren();
 if(failed)return;
 if(!filtered.length){
  const p=document.createElement("p");p.className="empty";
  p.textContent=q?"No hay conversaciones con esa búsqueda.":filter==="review"?"No hay conversaciones derivadas por Andy en esta lista.":filter==="all"?(personalMessenger?"No tienes conversaciones asignadas en este canal.":"Aún no hay conversaciones vinculadas a postulaciones."):"No hay conversaciones en esta sección.";list.append(p);
 }
 filtered.forEach(t=>{
  const c=candidate(t.candidate_id),button=document.createElement("button");button.type="button";
  button.className="thread"+(activeId===t.id?" selected":"");
  button.setAttribute("aria-label","Abrir conversación con "+(c?.full_name||"candidato"));
  const avatar=document.createElement("span");avatar.className="avatar";avatar.textContent=(c?.full_name||"C").trim().charAt(0).toUpperCase();
  const info=document.createElement("div");info.className="thread-info";
  const line=document.createElement("div");line.className="thread-line";
  const name=document.createElement("strong");name.textContent=c?.full_name||"Candidato";
  const date=document.createElement("small");date.textContent=fmt(t.last_message_at);line.append(name,date);
  const desc=document.createElement("div");desc.className="small";desc.textContent=job(c?.job_slug);
  info.append(line,desc);
  const last=previews.find(m=>m.conversation_id===t.id&&
   (m.source==="candidate"||m.source==="fly"||(m.source==="staff"&&m.visibility==="candidate")));
  if(last){
   const preview=document.createElement("span");preview.className="thread-preview";
   const who=document.createElement("span");who.className="preview-author";who.textContent=t.channel==="messenger"?"Messenger: ":last.source==="candidate"?"Candidato: ":last.source==="fly"?"Andy: ":"Astrid: ";
   preview.append(who,document.createTextNode(last.body||""));info.append(preview);
  }
  const state=document.createElement("span");state.className="state "+(t.andyHandoffReason?"review":t.status);state.textContent=personalMessenger?(t.andyHandoffReason?"Revisar derivación de Andy":t.status==="closed"?"Cerrada":"Abierta"):statusNames[t.status]||t.status;info.append(state);
  button.append(avatar,info);button.addEventListener("click",()=>openConversation(t.id));list.append(button);
 });
}
let messengerSending=false;
function messengerKey(t){return "cl360-send-pending:"+user?.id+":"+t.externalId;}
function messengerPending(t){try{return sessionStorage.getItem(messengerKey(t));}catch{return "unavailable";}}
async function sendFacebook(t,body){
 if((personalMessenger&&(!canUseStaffComposer(t)||(!canUseAssignedComposer(t)&&qaCompleted.has(t.id))))||messengerSending||messengerPending(t)||t.status==="closed"||(t.handler_id&&t.handler_id!==user?.id)||body.length>2000)return;
 const assigned=canUseAssignedComposer(t);
 const key=messengerKey(t),requestId=crypto.randomUUID(),sender=user?.id;
 messengerSending=true;
 try{
  const {data:{session},error}=await db.auth.getSession();
  if(error||!session||session.user.id!==sender||user?.id!==sender||activeId!==t.id||(personalMessenger&&(assigned?!canUseAssignedComposer(t):!canUsePilotComposer(t)))){if(activeId===t.id)$("reply-hint").textContent="Inicia sesión nuevamente.";return;}
  sessionStorage.setItem(key,requestId);
  updateComposer();
  const response=await fetch(sendEndpoint+(assigned?"?mode=assigned":""),{method:"POST",headers:{Authorization:"Bearer "+session.access_token,"Content-Type":"application/json"},body:JSON.stringify({conversationId:t.externalId,requestId,body,...(assigned?{action:"send"}:{})}),redirect:"error"});
  const result=await response.json().catch(()=>null);
  if(response.ok&&result?.ok===true){
   if(!assigned||result.code!=="SENT_HISTORY_PENDING")sessionStorage.removeItem(key);
   if(personalMessenger&&!assigned)qaCompleted.add(t.id);
   if(activeId===t.id&&user?.id===sender&&$("reply").value.trim()===body){$("reply").value="";resizeReply();}
   await refresh(true);
   if(activeId===t.id&&user?.id===sender)$("reply-hint").textContent=result.code==="SENT_HISTORY_PENDING"?"Meta confirmó el envío; historial pendiente de sincronizar.":"Mensaje enviado a Facebook.";
  }else if(["ORIGIN","SESSION","ROLE","INPUT","WORKSPACE","CONVERSATION","ASSIGNED","PAGE","WINDOW_CLOSED","RECIPIENT","CONFIG"].includes(result?.code)){
   sessionStorage.removeItem(key);
   if(activeId===t.id)$("reply-hint").textContent=result.code==="WINDOW_CLOSED"?"La ventana de 24 horas está cerrada.":"Envío no autorizado: "+result.code;
  }
 }catch{/* Uncertain delivery: keep the attempt blocked; never retry automatically. */}
 finally{messengerSending=false;const hint=$("reply-hint").textContent;updateComposer();if(activeId===t.id&&!messengerPending(t)&&hint)$("reply-hint").textContent=hint;}
}
function updateComposer(){
 const t=threads.find(x=>x.id===activeId),c=t&&candidate(t.candidate_id);
 const personalWeb=personalMessenger&&t?.channel==="web"&&t.webLive===true;
 const pilot=canUsePilotComposer(t), assigned=canUseAssignedComposer(t);
 const permitted=pilot||assigned||personalWeb;
 if(personalMessenger){
  $("composer").hidden=!permitted;$("composer").classList.toggle("hidden",!permitted);
  if(!permitted){$("reply").disabled=true;$("send-inapp").disabled=true;return;}
 }
 if(t?.channel==="messenger"){
  const blocked=t.status==="closed"||(t.handler_id&&t.handler_id!==user?.id)||(pilot&&qaCompleted.has(t.id));
  const pending=messengerPending(t);
  $("reply").disabled=!!blocked||!!pending||messengerSending;
  $("copy").disabled=true;$("send-inapp").disabled=!!blocked||!!pending||messengerSending||!$("reply").value.trim();
  const wa=$("send-whatsapp");wa.hidden=true;$("copy").hidden=true;wa.removeAttribute("href");wa.classList.add("disabled-link");wa.setAttribute("aria-disabled","true");
  $("channel-state").textContent=pilot?"· Prueba de Messenger":"· Facebook Messenger";$("reply-hint").textContent=pilot&&qaCompleted.has(t.id)?"La prueba ya se envió. No envíes otra respuesta.":blocked?"Conversación cerrada o asignada a otra persona.":pending?"Envío sin confirmar. Verifica en Meta antes de repetirlo.":messengerSending?"Enviando a Messenger…":"La respuesta se enviará a Facebook Messenger.";return;
 }
 const owner=t?.status==="human"&&t.handler_id===user?.id;
 const direct=!!owner&&(personalWeb||!!t.fly_session_hash&&t.live_chat_enabled===true);
 const whatsApp=!!owner&&!!c?.phone;
 const reply=$("reply").value.trim(),wa=$("send-whatsapp");
 $("reply").disabled=!(direct||whatsApp);
 $("copy").disabled=!(direct||whatsApp)||!reply;
 $("send-inapp").disabled=!direct||!reply;
 wa.hidden=personalWeb;$("copy").hidden=personalWeb;wa.removeAttribute("href");wa.classList.add("disabled-link");wa.setAttribute("aria-disabled","true");
 if(whatsApp&&reply){wa.href="https://wa.me/"+phone(c.phone)+"?text="+encodeURIComponent(reply);wa.classList.remove("disabled-link");wa.setAttribute("aria-disabled","false");}
 $("channel-state").textContent=!owner?"· Esperando toma humana":direct?"· Chat interno habilitado":whatsApp?"· Solo WhatsApp":"· Sin canal activo";
 $("reply-hint").textContent=!owner?"Toma primero el control de la conversación.":
  !direct&&whatsApp?"Esta postulación no tiene chat interno vinculado. Puedes responder por WhatsApp.":
  direct?"Enviar aquí entrega la respuesta al chat vinculado del candidato. WhatsApp abre otra aplicación y debes pulsar Enviar allí.":"No hay un canal de respuesta habilitado.";
}
async function openConversation(id,changeLayout=true,preserveDraft=false){
 const t=threads.find(x=>x.id===id);if(!t||(personalMessenger&&(t.channel==="web"?!t.webLive||(t.handler_id&&t.handler_id!==user?.id):t.channel!=="messenger"||t.handler_id!==user?.id)))return;
 const openedBy=user?.id,version=authVersion;
 const draft=preserveDraft?$("reply").value:"";
 const oldScroll=preserveDraft?$("timeline").scrollTop:0;
 const oldHeight=preserveDraft?$("timeline").scrollHeight:0;
 if(!preserveDraft||activeId!==id){qaReadyThread=null;clearMessengerWindow();}
 activeId=id;setActiveChat(true);renderThreads();
 if(changeLayout){$("context-panel").classList.add("hidden");$("info-toggle").setAttribute("aria-expanded","false");}
 const c=candidate(t.candidate_id);
 $("chat-avatar").textContent=(c?.full_name||"C").charAt(0).toUpperCase();
 $("person").textContent=c?.full_name||"Candidato";
 $("meta").textContent=job(c?.job_slug)+(c?.phone?" · "+c.phone:"");
 $("state").textContent=statusNames[t.status]||t.status;
 $("timeline").textContent="Cargando historial…";
 if(personalMessenger)renderPersonalAndyHandoff(null);
 $("reply").value=draft;resizeReply();updateComposer();
 if(changeLayout){$("conversation-section").classList.remove("hidden-mobile");$("inbox-section").classList.add("hidden-mobile");}
 const [response,live]=await Promise.all([
 t.channel==="messenger"?db.rpc(personalMessenger?"cl360_messenger_my_inbox":"cl360_messenger_inbox",{p_conversation:t.externalId}):t.channel==="web"?db.rpc("cl360_web_my_history",{p_conversation:t.externalId}):db.from("cl360_chat_messages").select("id,source,visibility,body,created_at").eq("workspace_id",WS).eq("conversation_id",id).order("created_at",{ascending:true}).limit(150),
 t.channel==="messenger"&&!personalMessenger?db.rpc("cl360_messenger_live_intake",{p_conversation:t.externalId}):Promise.resolve({data:null})
 ]);
 const error=response.error||!Array.isArray(response.data);
 const data=t.channel==="messenger"?(Array.isArray(response.data)?response.data:[]).map(m=>({...m,source:m.direction==="incoming"?"candidate":"staff",visibility:"candidate",body:m.body||"["+ (m.message_type||"Mensaje") +"]"})):response.data;
 if(activeId!==id||user?.id!==openedBy||version!==authVersion)return;
 const timeline=$("timeline");timeline.replaceChildren();
 if(error||!data?.length){const p=document.createElement("p");p.className="conversation-empty";p.textContent=error?"No se pudo consultar el historial.":"Todavía no hay mensajes guardados en este expediente.";timeline.append(p);}
 else if(!data.some(m=>m.source!=="system")){
  const p=document.createElement("p");p.className="conversation-empty";
  p.textContent="Este expediente solo contiene eventos del sistema. Consulta el resumen en ⓘ o utiliza WhatsApp para continuar. El historial que no se guardó anteriormente no puede recuperarse.";
  timeline.append(p);
 }
 else data.forEach(m=>{
  if(m.source==="system")return;
  const bubble=document.createElement("div");bubble.className="bubble "+(m.source==="fly"?"andy":m.source==="candidate"?"candidate":m.source==="staff"?"staff":"system");
  if(m.source==="candidate"&&typeof m.id==="string"){bubble.dataset.evidenceMessage=m.id;bubble.tabIndex=-1;}
  if(m.source==="staff"&&m.visibility==="internal")bubble.classList.add("internal-note");
  const author=document.createElement("b");author.textContent=({fly:t.channel==="web"?"Asistente web":"Andy",candidate:"Candidato",staff:m.visibility==="candidate"?(t.channel==="messenger"?"Página · "+({sent:"Enviado",delivered:"Entregado",read:"Leído",failed:"Fallido"}[m.status]||m.status||""):"Astrid · enviado en el chat"):"Nota interna",system:"Sistema"})[m.source]||"Mensaje";
  const text=document.createElement("p");text.textContent=m.body;
  const date=document.createElement("small");date.textContent=fmt(m.created_at);
  bubble.append(author,text,date);timeline.append(bubble);
 });
 if(preserveDraft&&oldHeight>0&&oldHeight-oldScroll>timeline.clientHeight+75)timeline.scrollTop=oldScroll;
 else timeline.scrollTop=timeline.scrollHeight;
 if(personalMessenger){
  if(t.channel==="web"){
   const wrap=$("human-controls");wrap.replaceChildren();
   if(error){
    t.webLive=false;updateComposer();return;
   }
   if((t.status==="waiting"||t.status==="bot")&&!t.handler_id){
    const button=document.createElement("button");button.type="button";button.className="subtle";button.textContent="Tomar conversación web";
    button.onclick=async()=>{
     if(button.disabled||activeId!==id||authVersion!==version)return;
     button.disabled=true;const result=await db.rpc("cl360_web_act_on_my_thread",{p_conversation:t.externalId,p_action:"take",p_body:null});
     if(authVersion!==version||activeId!==id)return;
     if(result.error){button.textContent="No se pudo tomar. Actualiza la bandeja.";return;}
     await refresh(true);
    };
    wrap.append(button);
   }
   updateComposer();return;
  }
  const latestIncoming=error?null:[...response.data].reverse().find(m=>m?.direction==="incoming");
  qaReadyThread=t.externalId===qaRequestedId&&typeof latestIncoming?.body==="string"&&latestIncoming.body.trim()===qaMarker?t.id:null;
  const permission=!error&&t.externalId!==qaRequestedId&&t.handler_id===openedBy&&t.status!=="closed"
   ?await assignedMessengerEligibility(t,openedBy):null;
  if(activeId!==id||user?.id!==openedBy||authVersion!==version)return;
  if(permission?.deadline)showMessengerWindow(t,permission.deadline);else clearMessengerWindow();
  updateComposer();
  renderPersonalAndyHandoff(error?null:t.andyHandoffReason);
  if(permission==="WINDOW_CLOSED"||permission==="DELIVERY_UNCONFIRMED"){
   const hint=document.createElement("p");hint.className="control-note";hint.setAttribute("role","status");
   hint.textContent=permission==="WINDOW_CLOSED"?"Para responder por Messenger, espera un mensaje nuevo de esta persona. La ventana de 24 horas cerró.":"Hay un envío sin confirmar. Revisa el chat en Meta antes de volver a escribir.";
   $("human-controls").append(hint);
  }
  return;
 }
 renderActions(t);
 renderContext(t,data||[],live.error?null:live.data);
}

function extractIntakeEvidence(messages){
 const fields=[["Nombre declarado",/con qui[eé]n tengo el gusto\?/i],["Zona declarada",/por qu[eé] colonia o zona vives\?/i],["Experiencia declarada",/(has trabajado antes en seguridad privada|tienes experiencia trabajando en seguridad privada)\?/i]];
 const evidence=new Map();
 let pending=null;
 for(const m of messages){
  if(m.source==="staff"){pending=fields.find(([,pattern])=>pattern.test(m.body||""))?.[0]||null;continue;}
  if(m.source==="candidate"&&pending){
   const value=String(m.body||"").trim();
   if(value&&value.length<=180&&!/[?¿]|\d{7,}|https?:|@/i.test(value)&&! /^(hola|gracias|ok|no gracias|no me interesa)$/i.test(value))evidence.set(pending,value);
   pending=null;
  }
 }
 return evidence;
}
function extractMessengerDeclarations(messages){
 const phones=new Set(),shifts=new Set();
 for(const m of messages){
  if(m.source!=="candidate")continue;
  const body=String(m.body||"");
  for(const match of body.matchAll(/(?<!\d)(?:(?:\+?52)[ .()-]*(?:1[ .()-]*)?)?(?:\(?\d{2,3}\)?[ .-]*)\d{3,4}[ .-]*\d{4}(?!\d)/g)){
   let digits=match[0].replace(/\D/g,"");
   if(digits.length===13&&digits.startsWith("521"))digits=digits.slice(3);
   else if(digits.length===12&&digits.startsWith("52"))digits=digits.slice(2);
   if(digits.length===10)phones.add(digits);
  }
  for(const match of body.matchAll(/\b(?:24\s*[x×/]\s*48|24\s*[x×/]\s*24|12\s*[x×/]\s*12|12\s*[x×/]\s*24|diurno|nocturno|vespertino)\b/gi))shifts.add(match[0].toLowerCase());
 }
 return {phone:phones.size===1?[...phones][0]:"",phoneAmbiguous:phones.size>1,shift:shifts.size===1?[...shifts][0]:"",shiftAmbiguous:shifts.size>1};
}
function intakeReviewRows(live){
 const definitions=[["name","Nombre declarado"],["phone","Teléfono sugerido"],["zone","Zona declarada"],["experience","Experiencia declarada"],["shift","Turno mencionado"]];
 const available=!!live&&typeof live.fields==="object"&&live.fields!==null&&!Array.isArray(live.fields);
 return definitions.map(([key,label])=>{
  if(live?.declined)return {key,label,state:"restricted",value:"Revisar solicitud de no contacto"};
  if(!available)return {key,label,state:"unavailable",value:"Consultar historial manualmente"};
  if(live.conflicts?.[key])return {key,label,state:"conflict",value:key==="phone"?"Varios números; confirmar":key==="shift"?"Varias opciones; confirmar":"Respuestas distintas; confirmar"};
  const field=live.fields[key];
  if(typeof field?.value==="string"&&field.value.trim())return {key,label,state:"declared",value:field.value,messageId:field.message_id,createdAt:field.created_at};
  return {key,label,state:"missing",value:"Por confirmar"};
 });
}
function appendIntakeReview(panel,messages,live){
 const rows=intakeReviewRows(live);
 const available=rows.every(r=>r.state!=="unavailable");
 const count=rows.filter(r=>r.state==="declared").length;
 const detail=document.createElement("details");detail.className="context-system intake-review-v2";detail.open=true;
 const title=document.createElement("summary");title.textContent="Expediente preliminar · "+(available?count+"/5 datos por revisar":"Consulta no disponible");detail.append(title);
 const note=document.createElement("p");note.textContent="Datos declarados, no verificados. El avance mide información recopilada, no elegibilidad laboral. Confirma identidad y consentimiento antes de registrar.";detail.append(note);
 if(live?.declined){const p=document.createElement("p");p.className="intake-warning";p.textContent="Solicitud de no continuar o no contactar. No iniciar seguimiento sin revisar el historial.";detail.append(p);}
 else if(!available){const p=document.createElement("p");p.className="intake-warning";p.textContent="No se pudo verificar la extracción automática. Consulta el historial directamente; no se mostrarán sugerencias locales como datos confirmados.";detail.append(p);}
 else {
  const progress=document.createElement("progress");progress.max=5;progress.value=count;progress.className="intake-progress";progress.setAttribute("aria-label","Datos declarados: "+count+" de 5");detail.append(progress);
  const missing=rows.filter(r=>r.state==="missing").map(r=>r.label);
  const conflicts=rows.filter(r=>r.state==="conflict").length;
  const p=document.createElement("p");p.textContent=(missing.length?"Falta confirmar: "+missing.join(", ")+". ":"")+(conflicts?conflicts+" campo(s) con respuestas distintas. ":"")+(count===5?"Los cinco datos están disponibles para revisión humana.":"");detail.append(p);
 }
 for(const item of rows){
  const row=document.createElement("div");row.className="context-row intake-field intake-"+item.state;
  const name=document.createElement("small");name.textContent=item.label;
  const value=document.createElement("strong");value.textContent=item.value;row.append(name,value);
  if(item.state==="declared"&&item.messageId&&messages.some(m=>m.id===item.messageId&&m.source==="candidate")){
   const source=document.createElement("button");source.type="button";source.className="subtle intake-source";source.textContent="Ver mensaje original";source.onclick=()=>{
    const bubble=Array.from($("timeline").querySelectorAll("[data-evidence-message]")).find(el=>el.dataset.evidenceMessage===item.messageId);
    if(!bubble)return;
    $("context-panel").classList.add("hidden");$("info-toggle").setAttribute("aria-expanded","false");
    bubble.scrollIntoView({block:"center",behavior:"smooth"});bubble.classList.add("evidence-highlight");bubble.focus({preventScroll:true});setTimeout(()=>bubble.classList.remove("evidence-highlight"),2500);
   };row.append(source);
  }
  detail.append(row);
 }
 if(live?.call_requested&&!live.declined){const p=document.createElement("p");p.className="intake-warning";p.textContent="Solicitud de llamada detectada. Revisa si ya fue atendida; no se creó una tarea automáticamente.";detail.append(p);}
 panel.append(detail);
}
 
function appendAndyProgress(panel,progress){
 if(!progress)return;
 const detail=document.createElement("details");detail.className="context-system";detail.open=true;
 const heading=document.createElement("summary");heading.textContent="Continuidad con Andy";detail.append(heading);
 const note=document.createElement("p");note.textContent="El historial de Andy muestra lo enviado, no confirma las respuestas del contacto ni sus requisitos.";detail.append(note);
 const labels={greeting:"Presentación",ask_zone:"Zona",ask_experience:"Experiencia",ask_phone:"Teléfono",ask_shift:"Disponibilidad de turno",clarify:"Aclaración",info_pending:"Información por confirmar",vacancy:"Vacante",vacancies:"Vacantes",handoff:"Derivación a Astrid"};
 const topics=Array.isArray(progress.topics_sent)?progress.topics_sent.map(x=>labels[x]).filter(Boolean):[];
 const rows=[["Respuestas enviadas por Andy",String(progress.sent_count||0)],["Temas tratados",topics.join(" · ")||"Sin historial automático"],["Último tema",labels[progress.last_topic]||"Sin información"],["Nombre revisado",progress.name_confirmed?"Confirmado":"Por confirmar"],["Vacante revisada",progress.job_slug?job(progress.job_slug):"Por confirmar"],["Turno conversado",progress.shift_discussed?"Marcado":"Por confirmar"],["Experiencia conversada",progress.experience_discussed?"Marcada":"Por confirmar"],["Postulación explicada",progress.application_discussed?"Marcada":"Por confirmar"],["Seguimiento",progress.human_requested||progress.handoff_sent?"Revisar atención humana":"Continuar conversación"]];
 for(const [label,value] of rows){const row=document.createElement("div");row.className="context-row";const name=document.createElement("small");name.textContent=label;const content=document.createElement("strong");content.textContent=value;row.append(name,content);detail.append(row);}
 panel.append(detail);
}
function renderContext(t,messages,live){
 const panel=$("context-details");panel.replaceChildren();
 const c=candidate(t.candidate_id);
 const rows=[["Nombre",c?.full_name||"No informado"],["Vacante",job(c?.job_slug)],
  ["Teléfono",c?.phone||"Sin teléfono"],["Estado",statusNames[t.status]||t.status],
  ["Chat interno",t.live_chat_enabled?"Autorizado":"No habilitado en este expediente"]];
 for(const [label,value] of rows){
  const row=document.createElement("div");row.className="context-row";
  const name=document.createElement("small");name.textContent=label;
  const content=document.createElement("strong");content.textContent=value;
  row.append(name,content);panel.append(row);
 }
 if(t.channel==="messenger"){appendIntakeReview(panel,messages,live);appendAndyProgress(panel,t.andy);}
 const system=messages.filter(m=>m.source==="system");
 if(system.length){
  const detail=document.createElement("details");detail.className="context-system";
  const summary=document.createElement("summary");summary.textContent="Preentrevista y eventos ("+system.length+")";
  detail.append(summary);
  for(const m of system){const entry=document.createElement("article");entry.textContent=m.body;detail.append(entry);}
  panel.append(detail);
 }
}
let andyDraftBusy=false;
function appendAndyMemoryControls(wrap,t){
 if(t.status==="closed"||(t.handler_id&&t.handler_id!==user?.id))return;
 const b=document.createElement("button");b.type="button";b.className="subtle";b.textContent="Memoria de Andy";
 b.onclick=async()=>{
  if(activeId!==t.id||!user||b.disabled)return;
  const actor=user.id;b.disabled=true;
  try{
   const {data:mem,error}=await db.rpc("cl360_messenger_memory",{p_conversation:t.externalId});
   if(error||!mem||activeId!==t.id||user?.id!==actor)return;
   const dialog=document.createElement("dialog");dialog.style.cssText="max-width:min(440px,92vw);width:100%;padding:20px;border:1px solid #cbd5e1;border-radius:14px;color:inherit;background:var(--surface,#fff)";
   const heading=document.createElement("h2");heading.textContent="Memoria de Andy";dialog.append(heading);
   const intro=document.createElement("p");intro.textContent="Marca únicamente los datos confirmados durante la conversación.";dialog.append(intro);
   const check=(label,checked)=>{const row=document.createElement("label");row.style.cssText="display:flex;gap:8px;margin:12px 0;align-items:center";const input=document.createElement("input");input.type="checkbox";input.checked=!!checked;row.append(input,document.createTextNode(label));dialog.append(row);return input;};
   const name=check("Nombre confirmado",mem.name_confirmed);
   const jobLabel=document.createElement("label");jobLabel.textContent="Vacante de interés";jobLabel.style.display="block";
   const jobSelect=document.createElement("select");jobSelect.style.cssText="display:block;width:100%;margin:8px 0";jobLabel.append(jobSelect);
   const none=document.createElement("option");none.value="";none.textContent="Sin confirmar";jobSelect.append(none);
   for(const job of jobs.filter(j=>j.status==="active")){const o=document.createElement("option");o.value=job.slug;o.textContent=job.title;jobSelect.append(o);}
   jobSelect.value=mem.job_slug||"";dialog.append(jobLabel);
   const shift=check("Turno conversado",mem.shift_discussed&&!!jobSelect.value);
   const experience=check("Experiencia laboral conversada",mem.experience_discussed&&!!jobSelect.value);
   const application=check("Proceso de postulación explicado",mem.application_discussed&&!!jobSelect.value);
   const milestones=[shift,experience,application];
   jobSelect.onchange=()=>{for(const item of milestones){item.checked=false;item.disabled=!jobSelect.value;}};
   for(const item of milestones)item.disabled=!jobSelect.value;
   const summary=document.createElement("p");summary.setAttribute("aria-live","polite");dialog.append(summary);
   const updateSummary=()=>{const next=human.checked?"Atención de Astrid":!name.checked?"Preguntar nombre":!jobSelect.value?"Elegir vacante":!shift.checked?"Conversar turno":!experience.checked?"Conversar experiencia":!application.checked?"Explicar postulación":"Ofrecer seguimiento humano";summary.textContent="Siguiente paso sugerido: "+next;};
   const oldChange=jobSelect.onchange;jobSelect.onchange=()=>{oldChange();updateSummary();};
   const human=check("Solicita atención humana",mem.human_requested);for(const item of [name,shift,experience,application,human])item.onchange=updateSummary;updateSummary();
   const hint=document.createElement("p");hint.setAttribute("role","status");dialog.append(hint);
   const buttons=document.createElement("div");buttons.style.cssText="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap";
   const cancel=document.createElement("button");cancel.type="button";cancel.textContent="Cancelar";cancel.className="subtle";cancel.onclick=()=>dialog.close();
   const save=document.createElement("button");save.type="button";save.textContent="Guardar memoria";save.className="subtle";
   save.onclick=async()=>{
    if(activeId!==t.id||user?.id!==actor){dialog.close();return;}
    save.disabled=true;hint.textContent="Guardando…";
    const {error}=await db.rpc("cl360_messenger_memory",{p_conversation:t.externalId,p_patch:{revision:mem.revision,name_confirmed:name.checked,job_slug:jobSelect.value,shift_discussed:shift.checked,human_requested:human.checked,experience_discussed:experience.checked,application_discussed:application.checked}});
    if(error){hint.textContent="No se guardó. Cierra y vuelve a abrir la memoria para revisar la información actual.";save.disabled=false;return;}
    dialog.close();if(activeId===t.id&&user?.id===actor){await refresh(true);$("reply-hint").textContent="Memoria actualizada. Andy utilizará el siguiente tema confirmado.";}
   };
   buttons.append(cancel,save);dialog.append(buttons);dialog.addEventListener("close",()=>dialog.remove(),{once:true});document.body.append(dialog);dialog.showModal();
  }catch{if(activeId===t.id)$("reply-hint").textContent="No se pudo consultar la memoria.";}
  finally{b.disabled=false;}
 };
 wrap.append(b);
}
function appendAndyDraftControls(wrap,t){
 if(t.status==="closed"||(t.handler_id&&t.handler_id!==user?.id))return;
 const topics={auto:"Siguiente paso según memoria",greeting:"Saludo y nombre",vacancies:"Vacantes disponibles",schedule:"Turnos y disponibilidad",experience:"Experiencia laboral",pay_frequency:"Frecuencia de pago",benefits:"Prestaciones",uniform:"Uniforme y equipo",start:"Proceso de ingreso",application:"Cómo postularse",handoff:"Derivar a Astrid"};
 const select=document.createElement("select");select.setAttribute("aria-label","Tema de respuesta de Andy");
 for(const [value,label] of Object.entries(topics)){const option=document.createElement("option");option.value=value;option.textContent=label;select.append(option);}
 const button=document.createElement("button");button.type="button";button.className="subtle";button.textContent=andyDraftBusy?"Preparando borrador…":"Sugerir con Andy";button.disabled=andyDraftBusy||!!messengerPending(t)||messengerSending;
 button.onclick=async()=>{
  if(andyDraftBusy||messengerPending(t)||messengerSending||activeId!==t.id)return;
  const initial=$("reply").value,actor=user?.id;
  if(initial.trim()&&!confirm("¿Quieres reemplazar el borrador actual por una sugerencia de Andy?"))return;
  andyDraftBusy=true;button.disabled=true;button.textContent="Preparando borrador…";
  try{
   const {data:{session},error}=await db.auth.getSession();
   if(error||!session||session.user.id!==actor)throw Error("SESSION");
   const {data:mem,error:memoryError}=await db.rpc("cl360_messenger_memory",{p_conversation:t.externalId});
   if(memoryError||!mem)throw Error("MEMORY");
   if(activeId!==t.id||user?.id!==actor)return;
   const topic=select.value==="auto"?mem.next_topic:select.value;
   if(!["greeting","vacancies","schedule","experience","pay_frequency","benefits","uniform","start","application","handoff"].includes(topic))throw Error("TOPIC");
   const response=await fetch(URL+"/functions/v1/cl360-messenger-draft",{method:"POST",headers:{apikey:KEY,Authorization:"Bearer "+session.access_token,"Content-Type":"application/json"},body:JSON.stringify({conversationId:t.externalId,topic,jobSlug:mem.job_slug||""})});
   const result=await response.json().catch(()=>null);
   if(!response.ok||result?.ok!==true||typeof result.draft!=="string")throw Error(result?.code||"UNAVAILABLE");
   if(activeId!==t.id||user?.id!==actor||$("reply").value!==initial||messengerPending(t)||messengerSending)return;
   const current=threads.find(x=>x.id===t.id);
   if(!current||current.status==="closed"||(current.handler_id&&current.handler_id!==actor))return;
   $("reply").value=result.draft;resizeReply();updateComposer();$("reply-hint").textContent="Borrador de Andy. Revisa y edita antes de enviar; aún no se ha enviado.";
  }catch(error){if(activeId===t.id&&user?.id===actor)$("reply-hint").textContent=error?.message==="DATA_POLICY"?"Generación de IA pausada por protección de datos. Puedes escribir y enviar una respuesta manual.":"Andy no pudo preparar la sugerencia. Puedes escribir una respuesta manual.";}
  finally{andyDraftBusy=false;button.disabled=false;button.textContent="Sugerir con Andy";if(activeId===t.id&&user?.id===actor){const hint=$("reply-hint").textContent;const current=threads.find(x=>x.id===t.id);if(current)renderActions(current);$("reply-hint").textContent=hint;}}
 };
 wrap.append(select,button);
}
function appendCandidateLink(wrap,t){
 if(t.status==="closed"||(t.handler_id&&t.handler_id!==user?.id))return;
 const b=document.createElement("button");b.type="button";b.className="subtle";b.textContent="Expediente CRM";wrap.append(b);
 b.onclick=async()=>{
  const actor=user?.id;if(!actor||activeId!==t.id)return;b.disabled=true;
  try{
   const {data:link,error}=await db.rpc("cl360_messenger_candidate_link",{p_conversation:t.externalId});
   if(error||!link)throw Error("LINK");if(activeId!==t.id||user?.id!==actor)return;
   const dialog=document.createElement("dialog");dialog.style.cssText="width:min(460px,92vw);padding:20px;border:1px solid #cbd5e1;border-radius:14px";
   const heading=document.createElement("h2");heading.textContent="Expediente de reclutamiento";dialog.append(heading);
   const hint=document.createElement("p");hint.setAttribute("role","status");
   const close=document.createElement("button");close.type="button";close.className="subtle";close.textContent="Cerrar";close.onclick=()=>dialog.close();
   if(link.candidate_id){const linked=candidate(link.candidate_id);hint.textContent=linked?"Vinculado: "+linked.full_name+" · "+job(linked.job_slug):"Existe un expediente vinculado. Consulta el CRM.";const a=document.createElement("a");a.href="../crm/";a.textContent="Abrir CRM";a.target="_blank";a.rel="noopener noreferrer";dialog.append(hint,a,close);}
   else if(t.handler_id!==actor){hint.textContent="Toma el control humano para vincular un expediente.";dialog.append(hint,close);}
   else{
    const label=document.createElement("label");label.textContent="Busca por nombre o teléfono confirmado";const search=document.createElement("input");search.type="search";search.autocomplete="off";search.style.width="100%";label.append(search);
    const select=document.createElement("select");select.style.width="100%";select.setAttribute("aria-label","Expediente existente");
    const fill=()=>{select.replaceChildren();const empty=document.createElement("option");empty.value="";empty.textContent="Selecciona un expediente";select.append(empty);const q=search.value.trim().toLocaleLowerCase("es-MX");if(q.length<3)return;for(const c of candidates.filter(c=>!c.id.startsWith("messenger:")&&(c.full_name?.toLocaleLowerCase("es-MX").includes(q)||c.phone?.includes(q))).slice(0,30)){const o=document.createElement("option");o.value=c.id;o.textContent=c.full_name+" · "+job(c.job_slug)+" · tel. termina "+String(c.phone||"").slice(-4);select.append(o);}};
    search.oninput=fill;fill();
    const confirmLabel=document.createElement("label");confirmLabel.style.cssText="display:flex;gap:8px;margin:14px 0";const check=document.createElement("input");check.type="checkbox";confirmLabel.append(check,document.createTextNode("Confirmé que corresponde a la misma persona y que autorizó vincular esta conversación con su expediente."));
    const save=document.createElement("button");save.type="button";save.textContent="Vincular expediente";save.className="subtle";save.onclick=async()=>{if(!select.value||!check.checked){hint.textContent="Selecciona el expediente y confirma identidad y autorización.";return;}if(activeId!==t.id||user?.id!==actor){dialog.close();return;}save.disabled=true;try{const {data,error}=await db.rpc("cl360_messenger_candidate_link",{p_conversation:t.externalId,p_candidate:select.value,p_confirm:true});if(error||!data?.candidate_id)throw Error("LINK");dialog.close();if(activeId===t.id)$("reply-hint").textContent="Expediente vinculado correctamente.";}catch{hint.textContent="No se pudo vincular. Verifica permisos o si ya existe un vínculo.";save.disabled=false;}};
    hint.textContent="No se crearán nuevos candidatos ni se copiarán mensajes. Si no aparece el expediente, revisa el CRM.";dialog.append(label,select,confirmLabel,hint,save,close);
   }
   dialog.addEventListener("close",()=>dialog.remove(),{once:true});document.body.append(dialog);dialog.showModal();
  }catch{if(activeId===t.id)$("reply-hint").textContent="No se pudo consultar el expediente vinculado.";}finally{b.disabled=false;}
 };
}

function appendCandidateRegistration(wrap,t){
 if(t.channel!=="messenger"||t.status==="closed"||t.handler_id!==user?.id)return;
 const button=document.createElement("button");button.type="button";button.className="subtle";button.textContent="Registrar postulación";wrap.append(button);
 button.onclick=async()=>{
  const actor=user?.id;if(!actor||activeId!==t.id||button.disabled)return;
  button.disabled=true;
  try{
   // No usar respuestas preliminares como datos confirmados sin revisión manual.
   const [existing,transcript,team,live]=await Promise.all([
    db.rpc("cl360_messenger_candidate_link",{p_conversation:t.externalId}),
    db.rpc("cl360_messenger_inbox",{p_conversation:t.externalId}),
    db.rpc("cl360_messenger_recruiters"),
    db.rpc("cl360_messenger_live_intake",{p_conversation:t.externalId})
   ]);
   if(existing.error||transcript.error||team.error||!Array.isArray(team.data))throw Error("SERVICE_NOT_READY");
   if(activeId!==t.id||user?.id!==actor)return;
   const dialog=document.createElement("dialog");
   dialog.style.cssText="width:min(510px,94vw);max-height:90vh;overflow:auto;padding:20px;border:1px solid #cbd5e1;border-radius:14px;background:var(--surface,#fff);color:inherit";
   const heading=document.createElement("h2");heading.textContent="Registrar candidato en CRM";dialog.append(heading);
   const hint=document.createElement("p");hint.setAttribute("role","status");hint.style.minHeight="1.5em";
   const cancel=document.createElement("button");cancel.type="button";cancel.className="subtle";cancel.textContent="Cerrar";cancel.onclick=()=>dialog.close();
   if(existing.data?.candidate_id){
    const p=document.createElement("p");p.textContent="Esta conversación ya tiene un expediente vinculado. Revisa el CRM; no crearemos otro registro.";
    const link=document.createElement("a");link.href="../crm/";link.target="_blank";link.rel="noopener noreferrer";link.textContent="Abrir CRM";
    dialog.append(p,link,cancel);
   }else{
    const intro=document.createElement("p");
    intro.textContent="Las respuestas extraídas son solo sugerencias. Verifica cada dato con la persona y confirma su permiso explícito antes de guardar.";
    dialog.append(intro);
    const review=live.error?null:live.data;
    const suggested=key=>review&&!review.conflicts?.[key]?review.fields?.[key]?.value||"":"";
    if(review?.declined){const notice=document.createElement("p");notice.textContent="El historial contiene una solicitud de no continuar o de no contactar. Verifica si existe una autorización posterior antes de registrar.";dialog.append(notice);}
    if(review&&Object.keys(review.conflicts||{}).length){const notice=document.createElement("p");notice.textContent="Hay respuestas distintas en el historial. Los campos en conflicto se dejaron vacíos para revisión.";dialog.append(notice);}
    if(live.error){const notice=document.createElement("p");notice.textContent="La lectura automática no está disponible. Verifica los datos directamente en el historial.";dialog.append(notice);}
    const field=(title,value,max,type="text")=>{
     const label=document.createElement("label");label.style.cssText="display:block;margin:12px 0;font-size:14px;font-weight:600";label.textContent=title;
     const input=type==="textarea"?document.createElement("textarea"):document.createElement("input");
     if(type!=="textarea")input.type=type;
     input.style.cssText="display:block;width:100%;box-sizing:border-box;margin-top:6px;padding:9px;border:1px solid #b9c9d7;border-radius:8px";
     input.maxLength=max;input.value=value||"";label.append(input);dialog.append(label);return input;
    };
    const name=field("Nombre confirmado",suggested("name"),120);
    const phoneInput=field("Teléfono proporcionado por el candidato (10 dígitos)",suggested("phone"),16,"tel");
    const declaredShift=field("Turno declarado (revisar)",suggested("shift"),120);
    if(review?.conflicts?.shift){const shiftHint=document.createElement("p");shiftHint.textContent="Se detectaron varias opciones de turno. Confirma con la persona.";dialog.append(shiftHint);}
    const zone=field("Zona declarada (revisar)",suggested("zone"),120);
    const experience=field("Experiencia declarada (no es una evaluación)",suggested("experience"),1000,"textarea");
    const jobLabel=document.createElement("label");jobLabel.style.cssText="display:block;margin:12px 0";jobLabel.textContent="Vacante confirmada";
    const jobSelect=document.createElement("select");jobSelect.style.cssText="width:100%;display:block;padding:9px;margin-top:6px";
    const blank=document.createElement("option");blank.value="";blank.textContent="Selecciona la vacante";jobSelect.append(blank);
    for(const vacancy of jobs.filter(j=>j.status==="active")){const opt=document.createElement("option");opt.value=vacancy.slug;opt.textContent=vacancy.title;jobSelect.append(opt);}
    jobLabel.append(jobSelect);dialog.append(jobLabel);
    if(t.andy?.job_slug&&jobs.some(j=>j.slug===t.andy.job_slug&&j.status==="active"))jobSelect.value=t.andy.job_slug;
    const reviewSelect=(label,options)=>{
     const row=document.createElement("label");row.style.cssText="display:block;margin:12px 0";row.textContent=label;
     const select=document.createElement("select");select.style.cssText="width:100%;display:block;padding:9px;margin-top:6px";
     for(const [value,text] of options){const opt=document.createElement("option");opt.value=value;opt.textContent=text;select.append(opt);}
     row.append(select);dialog.append(row);return select;
    };
    const availability=reviewSelect("Compatibilidad de turno (confirmar con la persona)",[["consultar","Por confirmar"],["si","La persona confirma que le funciona"],["no","La persona indica que no le funciona"]]);
    const experienceLevel=reviewSelect("Experiencia previa declarada",[["prefiero_comentarlo","Por confirmar / comentar"],["si","Confirma experiencia previa"],["no","Indica que no tiene experiencia previa"]]);
    jobSelect.onchange=()=>{availability.value="consultar";};
    const teamLabel=document.createElement("label");teamLabel.style.cssText="display:block;margin:12px 0";teamLabel.textContent="Asignar seguimiento a";
    const person=document.createElement("select");person.style.cssText="width:100%;display:block;padding:9px;margin-top:6px";
    for(const member of team.data){
     if(!member.user_id)continue;
     const opt=document.createElement("option");opt.value=member.user_id;opt.textContent=member.name||"Integrante del equipo";person.append(opt);
    }
    const astrid=team.data.find(member=>/astrid.*araiza/i.test(member.name||""));
    person.value=astrid?.user_id||actor;
    teamLabel.append(person);dialog.append(teamLabel);
    const due=field("Fecha y hora del siguiente contacto","",32,"datetime-local");
    const tomorrow=new Date(Date.now()+24*60*60*1000);
    due.value=new Date(tomorrow.getTime()-tomorrow.getTimezoneOffset()*60000).toISOString().slice(0,16);
    const check=(statement)=>{
     const label=document.createElement("label");label.style.cssText="display:flex;align-items:flex-start;gap:8px;margin:12px 0;font-size:13px";
     const input=document.createElement("input");input.type="checkbox";label.append(input,document.createTextNode(statement));dialog.append(label);return input;
    };
    const permission=check("Confirmo que la persona autorizó explícitamente el registro de sus datos para esta postulación.");
    const verified=check("Revisé su identidad, teléfono, vacante y respuestas; no estoy usando inferencias de Andy como hechos.");
    const save=document.createElement("button");save.type="button";save.className="subtle";save.textContent="Confirmar registro y crear seguimiento";
    save.onclick=async()=>{
     if(activeId!==t.id||user?.id!==actor){dialog.close();return;}
     if(!permission.checked||!verified.checked){hint.textContent="Debes confirmar autorización y revisión humana.";return;}
     const digits=phoneInput.value.replace(/\D/g,"");const normalized=digits.length===13&&digits.startsWith("521")?digits.slice(3):digits.length===12&&digits.startsWith("52")?digits.slice(2):digits;
     const when=new Date(due.value);
     if(name.value.trim().length<3||normalized.length!==10||!/^\d{10}$/.test(normalized)||!jobSelect.value||!person.value||!Number.isFinite(when.getTime())||when<=new Date(Date.now()+60000)||when>new Date(Date.now()+30*86400000)){
      hint.textContent="Revisa nombre, teléfono de 10 dígitos, vacante, responsable y fecha futura.";return;
     }
     save.disabled=true;hint.textContent="Registrando y creando seguimiento…";
     try{
     const {data,error}=await db.rpc("cl360_messenger_candidate_register_v2",{
      p_conversation:t.externalId,p_name:name.value.trim(),p_phone:normalized,p_job_slug:jobSelect.value,
      p_zone:zone.value.trim(),p_experience:experience.value.trim(),
      p_consent:true,p_review_confirm:true,p_due_at:when.toISOString(),p_assignee:person.value,
      p_shift_declared:declaredShift.value.trim(),p_availability:availability.value,p_experience_level:experienceLevel.value
     });
     if(error||!data?.candidate_id){
      hint.textContent=String(error?.message||"").includes("candidate_already_exists")
       ?"Ese teléfono ya tiene expediente para esta vacante. Usa «Expediente CRM» para vincularlo."
       :"No se guardó el registro. Verifica permisos, datos y que el servicio ya esté habilitado.";
      save.disabled=false;return;
     }
     dialog.close();
     if(activeId===t.id&&user?.id===actor){
      $("reply-hint").textContent=data.already_linked?"El expediente ya estaba vinculado.":"Candidato registrado; seguimiento creado en CRM para el responsable elegido.";
      await refresh(true);
     }
     }catch{hint.textContent="No se pudo confirmar el registro. Actualiza el chat antes de reintentar.";save.disabled=false;}
    };
    dialog.append(hint,save,cancel);
   }
   dialog.addEventListener("close",()=>dialog.remove(),{once:true});
   document.body.append(dialog);dialog.showModal();
  }catch{
   if(activeId===t.id&&user?.id===actor)$("reply-hint").textContent="Registro supervisado aún no disponible. Falta habilitar y probar la función segura del CRM.";
  }finally{button.disabled=false;}
 };
}

function renderActions(t){
 const wrap=$("human-controls");wrap.replaceChildren();
 if(t.channel==="messenger"){const info=document.createElement("span");info.className="control-note";info.textContent=t.status==="closed"?"Conversación cerrada.":t.handler_id===user?.id?"Atención humana · Tienes el control.":t.handler_id?"Atención humana · Asignada a otro integrante.":"Andy supervisado · Solo borradores.";wrap.append(info);
 if(t.status!=="closed"&&(!t.handler_id||t.handler_id===user?.id)){
  const b=document.createElement("button");b.type="button";b.className="subtle";b.textContent=t.handler_id?"Volver a Andy supervisado":"Tomar control humano";b.disabled=messengerSending||andyDraftBusy;
  b.onclick=async()=>{if(b.disabled||activeId!==t.id||messengerSending||andyDraftBusy)return;b.disabled=true;const {error}=await db.rpc("cl360_messenger_control",{p_conversation:t.externalId,p_action:t.handler_id?"release":"take"});if(error){alert("No se pudo cambiar la atención. Actualiza la conversación.");b.disabled=false;return;}await refresh(true);};
  wrap.append(b);
  const auto=document.createElement("button");auto.type="button";auto.className="subtle";auto.disabled=true;auto.textContent="Andy automático · Próximamente";wrap.append(auto);
 }
 appendCandidateLink(wrap,t);
 appendCandidateRegistration(wrap,t);
 appendAndyMemoryControls(wrap,t);
 if(!t.handler_id)appendAndyDraftControls(wrap,t);if(messengerPending(t)&&messengerPending(t)!=="unavailable"){const b=document.createElement("button");b.type="button";b.className="subtle";b.textContent="Verifiqué en Meta";b.onclick=()=>{if(messengerSending)return;if(confirm("Confirma que revisaste el historial en Meta. Esto desbloquea un nuevo envío, no reenvía el anterior.")){sessionStorage.removeItem(messengerKey(t));updateComposer();renderActions(t);}};wrap.append(b);}updateComposer();return;}
 const c=candidate(t.candidate_id),mine=t.status==="human"&&t.handler_id===user?.id;
 const info=document.createElement("span");info.className="control-note";
 info.textContent=mine?"Tienes el control. Andy no responderá a esta conversación vinculada.":t.status==="human"?"El caso está asignado a otra persona.":t.status==="closed"?"Este caso está cerrado.":"Puedes tomar este caso para intervenir.";
 wrap.append(info);
 const make=(label,action)=>{
  const b=document.createElement("button");b.type="button";b.className="subtle";b.textContent=label;
  b.addEventListener("click",async()=>{b.disabled=true;const {error}=await db.rpc("cl360_take_conversation",{p_conversation:t.id,p_action:action});if(error){b.disabled=false;alert("No se pudo actualizar el caso: "+error.message);return;}await refresh();});
  wrap.append(b);
 };
 if(t.status==="waiting"||t.status==="bot")make("Tomar conversación","take");
 if(mine)make("Dejar pendiente","release");
 if(t.status==="closed")make("Reabrir","reopen");
 if(t.status!=="closed"&&(t.status!=="human"||mine))make("Cerrar caso","close");
 if(c?.phone){const a=document.createElement("a");a.className="subtle";a.href="https://wa.me/"+phone(c.phone);a.target="_blank";a.rel="noopener noreferrer";a.textContent="WhatsApp ↗";wrap.append(a);}
 updateComposer();
}
$("signin-form").addEventListener("submit",async event=>{
 event.preventDefault();if(!db)return;
 const button=event.currentTarget.querySelector('button[type="submit"]');button.disabled=true;$("signin-error").textContent="";
 try{
  const {error}=await db.auth.signInWithPassword({email:$("email").value.trim(),password:$("password").value});
  if(error){$("signin-error").textContent=error.status===400||error.status===401?"No se pudo iniciar sesión con esos datos.":"El servicio de acceso no respondió. Reintenta.";return;}
  await authenticate();
 }catch{$("signin-error").textContent="El servicio de acceso no respondió. Reintenta.";}
 finally{button.disabled=false;$("password").value="";}
});
$("signout").addEventListener("click",signOutInbox);
$("session-change").addEventListener("click",signOutInbox);
$("session-retry").addEventListener("click",()=>{void authenticate();});
db?.auth.onAuthStateChange?.((event,session)=>{
 if(event==="SIGNED_OUT"&&!authChanging){resetInboxSession();accessState("login");}
 else if(event==="SIGNED_IN"&&user&&session?.user?.id!==user.id){
  resetInboxSession();accessState("checking","Comprobando la cuenta activa…");
  const version=authVersion;setTimeout(()=>{if(version===authVersion)void authenticate();},0);
 }
});
window.addEventListener("pageshow",event=>{if(event.persisted&&!authChanging)void authenticate();});
$("refresh").addEventListener("click",refresh);
$("filter").addEventListener("change",()=>setFilter($("filter").value));
document.querySelectorAll("[data-inbox-channel]").forEach(btn=>btn.addEventListener("click",()=>{
 const next=btn.dataset.inboxChannel;if(!personalMessenger||!["all","messenger","web"].includes(next))return;
 inboxChannel=next;
 document.querySelectorAll("[data-inbox-channel]").forEach(b=>{const active=b===btn;b.classList.toggle("active",active);b.setAttribute("aria-pressed",String(active));});
 if(activeId&&next!=="all"&&!threads.some(t=>t.id===activeId&&t.channel===next)){clearPersonalMessenger();$("reply").value="";}
 setFilter("all");
}));
document.querySelectorAll("[data-filter]").forEach(btn=>btn.addEventListener("click",()=>setFilter(btn.dataset.filter)));
document.querySelectorAll("[data-tab]").forEach(btn=>btn.addEventListener("click",()=>setFilter(btn.dataset.tab)));
$("menu-toggle").addEventListener("click",()=>{
 const open=$("app-menu").classList.toggle("hidden")===false;
 $("menu-toggle").setAttribute("aria-expanded",String(open));
});
$("menu-refresh").addEventListener("click",()=>{$("app-menu").classList.add("hidden");refresh();});
$("install-menu").addEventListener("click",()=>{$("app-menu").classList.add("hidden");$("install").click();});
$("alerts-menu").addEventListener("click",async()=>{
 $("app-menu").classList.add("hidden");
 if(!window.Notification||!window.isSecureContext){$("install-hint").textContent="Este navegador no permite avisos del sistema.";return;}
 const actor=user?.id;if(!actor)return;
 const permission=await Notification.requestPermission();
 if(user?.id!==actor)return;
 if(permission!=="granted"){$("install-hint").textContent="Permiso no concedido. Consulta el centro de seguimiento.";return;}
 messageAlertsEnabled=true;$("install-hint").textContent="Avisos inteligentes activados mientras Mensajes esté abierto.";await refresh(true);
});
document.addEventListener("pointerdown",event=>{if(!event.target.closest(".header-actions")&&!event.target.closest("#app-menu")){$("app-menu").classList.add("hidden");$("menu-toggle").setAttribute("aria-expanded","false");}});
document.addEventListener("keydown",event=>{if(event.key==="Escape"){$("app-menu").classList.add("hidden");$("context-panel").classList.add("hidden");$("info-toggle").setAttribute("aria-expanded","false");}});
$("info-toggle").addEventListener("click",()=>{
 const isOpen=!$("context-panel").classList.toggle("hidden");
 $("info-toggle").setAttribute("aria-expanded",String(isOpen));
});
$("info-close").addEventListener("click",()=>{
 $("context-panel").classList.add("hidden");
 $("info-toggle").setAttribute("aria-expanded","false");
});
$("search").addEventListener("input",renderThreads);
$("back").addEventListener("click",()=>{
 $("context-panel").classList.add("hidden");
 $("info-toggle").setAttribute("aria-expanded","false");
 $("conversation-section").classList.add("hidden-mobile");$("inbox-section").classList.remove("hidden-mobile");
});
$("reply").addEventListener("input",()=>{resizeReply();updateComposer();});
$("reply").addEventListener("keydown",event=>{
 if(event.key==="Enter"&&!event.shiftKey&&!event.isComposing&&!$("send-inapp").disabled){
  event.preventDefault();$("send-inapp").click();
 }
});
$("send-inapp").addEventListener("click",async()=>{
 const t=threads.find(x=>x.id===activeId),body=$("reply").value.trim();
 const personalWeb=personalMessenger&&t?.channel==="web"&&t.webLive===true;
 if(personalMessenger&&!personalWeb&&!canUseStaffComposer(t))return;
 if(t?.channel==="messenger"){if(body)await sendFacebook(t,body);return;}
 if(!t||t.status!=="human"||t.handler_id!==user?.id||!body||(!personalWeb&&(!t.fly_session_hash||t.live_chat_enabled!==true)))return;
 const button=$("send-inapp");button.disabled=true;
 const {error}=await (personalWeb?db.rpc("cl360_web_act_on_my_thread",{p_conversation:t.externalId,p_action:"send",p_body:body}):db.rpc("cl360_staff_send_candidate_message",{p_conversation:t.id,p_body:body}));
 if(error){$("reply-hint").textContent=error.message?.includes("candidate_channel")?"La sesión del candidato está caducada o no vinculada; utiliza WhatsApp.":"No pude enviar el mensaje. Intenta nuevamente.";button.disabled=false;return;}
 $("reply").value="";resizeReply();
 await refresh();
 $("reply-hint").textContent="Mensaje enviado al chat vinculado. Se mostrará cuando el candidato abra o mantenga activo el chat.";
});
$("copy").addEventListener("click",async()=>{try{await navigator.clipboard.writeText($("reply").value.trim());$("reply-hint").textContent="Texto copiado. Aún no se ha enviado.";}catch{$("reply-hint").textContent="Selecciona el texto para copiarlo manualmente."; }});
window.addEventListener("beforeinstallprompt",event=>{event.preventDefault();installPrompt=event;});
window.addEventListener("appinstalled",()=>{$("install-hint").textContent="Mensajes instalado";installPrompt=null;});
$("install").addEventListener("click",async()=>{
 if(window.matchMedia("(display-mode: standalone)").matches){$("install-hint").textContent="Ya estás usando la aplicación instalada.";return;}
 if(installPrompt){const prompt=installPrompt;installPrompt=null;await prompt.prompt();const result=await prompt.userChoice;$("install-hint").textContent=result?.outcome==="accepted"?"Instalación solicitada":"Puedes instalar desde el navegador";}
 else $("install-hint").textContent=/iPhone|iPad/i.test(navigator.userAgent)?"En Safari: Compartir → Agregar a pantalla de inicio":"En Chrome: ⋮ → Instalar aplicación o Agregar a pantalla principal";
});
if("serviceWorker" in navigator&&location.protocol==="https:")navigator.serviceWorker.register("./sw.js",{scope:"./"}).catch(()=>{});
void authenticate();
})();