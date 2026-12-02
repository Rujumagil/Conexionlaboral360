(()=>{
"use strict";
const ORIGIN="https://conexionlaboral360.app",REDIRECT=ORIGIN+"/recuperar-contrasena/",URL="https://qwxydjotwhniahaovrff.supabase.co",KEY="sb_publishable_17NekbDHp_ssL_Pf-CnqPg_v0acxqn3",STORAGE_KEY="cl360-password-recovery-v1";
const $=id=>document.getElementById(id);
const memory=new Map();
const storage={
 getItem(k){return k===STORAGE_KEY+"-code-verifier"?localStorage.getItem(k):memory.get(k)??null;},
 setItem(k,v){if(k===STORAGE_KEY+"-code-verifier")localStorage.setItem(k,v);else memory.set(k,v);},
 removeItem(k){if(k===STORAGE_KEY+"-code-verifier")localStorage.removeItem(k);else memory.delete(k);}
};
const setStatus=s=>{$("status").textContent=s;};
const requestForm=$("request-form"),passwordForm=$("password-form");
let db=null,verifiedUser=null,busy=false;
function mode(recovery){requestForm.hidden=recovery;passwordForm.hidden=!recovery;}
function locked(form,on){busy=on;for(const e of form.elements)e.disabled=on;}
async function init(){
 if(location.origin!==ORIGIN||!window.supabase){setStatus("Abre la página desde el dominio oficial de Conexión Laboral 360.");return;}
 const params=new URLSearchParams(location.search),hash=new URLSearchParams(location.hash.slice(1));
 const code=params.get("code"),isError=params.has("error")||hash.has("error"),hasOldLink=hash.has("access_token")||hash.has("refresh_token");
 if(location.search||location.hash)history.replaceState(null,"",REDIRECT);
 db=window.supabase.createClient(URL,KEY,{auth:{flowType:"pkce",storageKey:STORAGE_KEY,storage,persistSession:true,autoRefreshToken:false,detectSessionInUrl:false}});
 if(code&&!isError&&!hasOldLink){
  try{
   const {data,error}=await db.auth.exchangeCodeForSession(code);
   if(error||!data?.session)throw Error("recovery");
   const {data:identity,error:identityError}=await db.auth.getUser();
   if(identityError||!identity?.user||identity.user.id!==data.session.user.id||identity.user.is_anonymous)throw Error("identity");
   verifiedUser=identity.user.id;mode(true);setStatus("Enlace verificado. Establece tu nueva contraseña.");return;
  }catch{try{await db.auth.signOut({scope:"local"});}catch{}}
  setStatus("El enlace no es válido, ha caducado o se abrió en otro navegador. Solicita uno nuevo.");
 }else if(isError||hasOldLink){setStatus("Este enlace no es válido para este flujo. Solicita uno nuevo desde aquí.");}
 else setStatus("Escribe el correo de tu cuenta para recibir un enlace nuevo.");
 mode(false);
}
requestForm.addEventListener("submit",async e=>{
 e.preventDefault();if(!db||busy||verifiedUser)return;locked(requestForm,true);
 try{
  const {error}=await db.auth.resetPasswordForEmail($("email").value.trim(),{redirectTo:REDIRECT});
  if(error){setStatus("No se pudo enviar la solicitud. Revisa la conexión o inténtalo después.");return;}
  setStatus("Si el correo está registrado, recibirás un enlace de recuperación. Ábrelo en este mismo navegador.");
 }catch{setStatus("No se pudo completar la solicitud. Inténtalo de nuevo.");}finally{locked(requestForm,false);}
});
passwordForm.addEventListener("submit",async e=>{
 e.preventDefault();if(!db||busy||!verifiedUser)return;
 const password=$("password").value;if(password.length<12||password.length>128||password!==$("confirm").value){setStatus("Las contraseñas deben coincidir y tener entre 12 y 128 caracteres.");return;}
 locked(passwordForm,true);
 try{
  const {data:identity,error:identityError}=await db.auth.getUser();
  if(identityError||identity?.user?.id!==verifiedUser){verifiedUser=null;mode(false);setStatus("La sesión de recuperación caducó. Solicita un enlace nuevo.");return;}
  const {error}=await db.auth.updateUser({password});
  if(error){setStatus("No se pudo guardar la contraseña. Usa una contraseña nueva que cumpla los requisitos o solicita otro enlace.");return;}
  verifiedUser=null;$("password").value="";$("confirm").value="";passwordForm.hidden=true;requestForm.hidden=true;
  let revoked=false;try{const {error:signoutError}=await db.auth.signOut({scope:"global"});revoked=!signoutError;}catch{}
  memory.clear();setStatus(revoked?"Contraseña actualizada. Vuelve al CRM e inicia sesión con tu nueva contraseña.":"Contraseña actualizada. Vuelve al CRM e inicia sesión; no se pudo confirmar el cierre de otras sesiones.");
 }catch{setStatus("No se pudo confirmar el cambio. Intenta iniciar sesión o solicita otro enlace.");}finally{locked(passwordForm,false);}
});
void init().catch(()=>{setStatus("No se pudo iniciar la recuperación. Comprueba tu navegador e inténtalo de nuevo.");});
})();