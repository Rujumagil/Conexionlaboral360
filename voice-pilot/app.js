(()=>{
"use strict";
const ORIGIN="https://conexionlaboral360.app";
const GATEWAY="https://compas-fly-voice-gateway.proyectocompas-info.workers.dev";
const URL="https://qwxydjotwhniahaovrff.supabase.co",KEY="sb_publishable_17NekbDHp_ssL_Pf-CnqPg_v0acxqn3",WS="c7ab2a78-08e0-4a29-8a3b-fadaf244002f";
const $=id=>document.getElementById(id);
let db,objectURL=null,busy=false,ready=false;
function clearAudio(){const a=$("audio");a.pause();a.removeAttribute("src");a.load();a.hidden=true;if(objectURL)window.URL.revokeObjectURL(objectURL);objectURL=null;}
async function session(){
 const {data:{user},error}=await db.auth.getUser();
 if(error||!user||user.is_anonymous!==false)throw Error("Inicia sesión en Mensajes con una cuenta autorizada.");
 const {data:member,error:denied}=await db.from("workspace_members").select("role,status").eq("workspace_id",WS).eq("user_id",user.id).eq("status","active").maybeSingle();
 if(denied||!member||!["owner","admin","manager"].includes(member.role))throw Error("Tu cuenta no tiene acceso a este piloto.");
 const {data:{session:s},error:e}=await db.auth.getSession();if(e||!s?.access_token||s.user?.id!==user.id)throw Error("Sesión no disponible.");
 return s.access_token;
}
function controls(){ $("check").disabled=busy; $("speak").disabled=busy||!ready; }
async function call(path,body){
 const token=await session();
 return fetch(GATEWAY+path,{method:body?"POST":"GET",headers:{Authorization:"Bearer "+token,...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(15000)});
}
async function check(){
 busy=true;ready=false;controls();
 try{const r=await call("/v1/status");if(!r.ok)throw Error("Gateway no disponible o acceso denegado ("+r.status+").");
 const data=await r.json();ready=data.enabled===true&&data.mode==="neural";
 $("status").textContent=ready?"Acceso verificado. Motor neuronal habilitado.":"Acceso verificado. Motor neuronal desactivado; no hay consumo.";
 }catch(e){$("status").textContent=e.message||"No fue posible comprobar el acceso.";}finally{busy=false;controls();}
}
async function speak(){
 if(!ready||busy)return;busy=true;controls();clearAudio();
 $("result").textContent="Generando una sola muestra…";
 try{const id=$("phrase").value;if(!["greeting","ask_availability","human_handoff"].includes(id))throw Error("Frase no permitida.");
 const r=await call("/v1/speech",{phraseId:id});if(!r.ok)throw Error("No se generó audio ("+r.status+").");
 if(!/^audio\/mpeg(?:;|$)/i.test(r.headers.get("Content-Type")||""))throw Error("Respuesta de audio inválida.");
 const blob=await r.blob();if(!blob.size||blob.size>2000000)throw Error("Tamaño de audio inválido.");
 objectURL=window.URL.createObjectURL(blob);$("audio").src=objectURL;$("audio").hidden=false;$("result").textContent="Muestra lista. Presiona reproducir.";
 }catch(e){$("result").textContent=e.message||"No fue posible generar la muestra.";}finally{busy=false;controls();}
}
async function init(){
 if(location.origin!==ORIGIN||!window.supabase){$("session").textContent="Abre esta prueba desde el dominio oficial de CL360.";return;}
 db=window.supabase.createClient(URL,KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});
 try{await session();$("session").textContent="Sesión administrativa verificada.";controls();}catch(e){$("session").textContent=e.message;}
}
$("check").addEventListener("click",check);$("speak").addEventListener("click",speak);window.addEventListener("pagehide",clearAudio);void init();
})();
