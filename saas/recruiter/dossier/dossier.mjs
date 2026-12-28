const BASE='https://qwxydjotwhniahaovrff.supabase.co', KEY='sb_publishable_17NekbDHp_ssL_Pf-CnqPg_v0acxqn3';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, MAX=5242880;
const MIME=new Set(['application/pdf','image/jpeg','image/png']), LABEL={cv:'CV',ine:'INE',curp:'CURP',acta_nacimiento:'Acta de nacimiento',rfc:'Constancia fiscal',nss:'NSS',domicilio:'Domicilio',estudios:'Estudios',licencia:'Licencia',certificacion:'Certificación'};
export function scopeOf(fragment){const p=new URLSearchParams(fragment.replace(/^#/,''));if(p.getAll('w').length!==1||p.getAll('a').length!==1||Array.from(p.keys()).some(k=>!['w','a'].includes(k)))return null;const w=p.get('w'),a=p.get('a');return UUID.test(w||'')&&UUID.test(a||'')?{w,a}:null;}
export function validFile(file){return !!file&&MIME.has(file.type)&&Number.isInteger(file.size)&&file.size>0&&file.size<=MAX;}
async function mount(){
 const $=id=>document.getElementById(id), status=msg=>{$('status').textContent=msg},scope=scopeOf(location.hash);
 const session=window.supabase?.createClient(BASE,KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,flowType:'pkce'}});
 if(!scope||!session){status('Selecciona una postulación desde tu cartera. La carga no está disponible sin un expediente autorizado.');return;}
 const original=await session.auth.getUser();
 if(original.error||!original.data?.user?.id){status('Inicia sesión desde tu panel de reclutamiento.');return;}
 const uid=original.data.user.id;let generation=0,active=false,busy=false;
 const hide=()=>{generation++;active=false;$('files').hidden=true;$('upload-row').hidden=true;$('documents').replaceChildren();$('consent').replaceChildren();$('file').value='';};
 async function credential(g){
  const {data,error}=await session.auth.getSession();const identity=await session.auth.getUser();
  if(g!==generation||error||identity.error||identity.data?.user?.id!==uid||data.session?.user.id!==uid||!data.session?.access_token)throw Error('session');
  return data.session.access_token;
 }
 async function request(g,body,extra={},action='json'){
  const token=await credential(g);return fetch(BASE+'/functions/v1/cl360-private-dossier-files',{method:'POST',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',headers:{apikey:KEY,Authorization:'Bearer '+token,'Content-Type':action==='json'?'application/json':body.type,...extra},body:action==='json'?JSON.stringify(body):body});
 }
 async function load(){
  hide();const g=generation;
  try{
   const r=await request(g,{action:'list',...scope});if(g!==generation)return;if(!r.ok){status('El expediente documental todavía está deshabilitado o tu cuenta no tiene autorización y doble factor verificados. No envíes documentos por otro canal.');return;}
   const j=await r.json();if(g!==generation||!j?.ok||!Array.isArray(j.data?.files)||!Array.isArray(j.data?.consents))throw Error();
   for(const d of j.data.files){
    if(!UUID.test(d.id||'')||!Object.hasOwn(LABEL,d.kind)||!MIME.has(d.mime))continue;
    const li=document.createElement('li'),label=document.createElement('span');label.textContent=LABEL[d.kind]+' · '+({clean:'Disponible',quarantined:'En cuarentena',rejected:'No disponible'}[d.state]||'No disponible');li.append(label);
    if(d.state==='clean'){const b=document.createElement('button');b.textContent='Descargar';b.type='button';b.onclick=()=>void get(d);li.append(b);} $('documents').append(li);
   }
   if(!$('documents').children.length){const li=document.createElement('li');li.textContent='Sin documentos registrados.';$('documents').append(li);}
   for(const c of j.data.consents){if(UUID.test(c.id||'')&&Object.hasOwn(LABEL,c.kind)){const o=document.createElement('option');o.value=c.id;o.textContent=LABEL[c.kind];$('consent').append(o);}}
   active=true;$('files').hidden=false;$('upload-row').hidden=!$('consent').options.length;status('Acceso verificado para este expediente.');
  }catch{if(g===generation){hide();status('No se pudo verificar el acceso. No envíes archivos.');}}
 }
 async function get(d){
  if(!active||busy)return;busy=true;const g=generation;
  try{
   const t=await request(g,{action:'ticket',...scope,id:d.id});const j=await t.json();
   if(g!==generation||!t.ok||!j?.ok||!/^[a-f0-9]{64}$/.test(j.data?.ticket||''))throw Error();
   const r=await request(g,{action:'download',ticket:j.data.ticket});if(g!==generation||!r.ok||!MIME.has(r.headers.get('content-type')))throw Error();
   const b=await r.blob();if(g!==generation||!validFile(b))throw Error();
   const url=URL.createObjectURL(b), link=document.createElement('a');link.href=url;link.download='documento.'+({'application/pdf':'pdf','image/jpeg':'jpg','image/png':'png'}[b.type]);link.rel='noreferrer';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
   status('Descarga autorizada. Conserva el archivo únicamente para este expediente.');
  }catch{if(g===generation)status('La autorización expiró o no está disponible. Intenta de nuevo.');}finally{busy=false;}
 }
 $('file').onchange=()=>{$('upload').disabled=!active||!validFile($('file').files[0])};
 $('upload').onclick=async()=>{
  const file=$('file').files[0],cid=$('consent').value;if(!active||busy||!validFile(file)||!UUID.test(cid||'')||$('upload-row').hidden)return;
  const g=generation;busy=true;$('upload').disabled=true;
  try{const r=await request(g,file,{'x-cl360-action':'upload','x-cl360-workspace':scope.w,'x-cl360-application':scope.a,'x-cl360-consent':cid},'upload');if(g!==generation||!r.ok)throw Error();await load();}
  catch{if(g===generation)status('Archivo no admitido o escaneo no verificado. No se puso a disposición.');}
  finally{$('file').value='';busy=false;$('upload').disabled=true;}
 };
 session.auth.onAuthStateChange((event,s)=>{if(event==='SIGNED_OUT'||s?.user?.id!==uid){hide();status('Sesión finalizada. Regresa a tu cartera.');}});
 window.addEventListener('pagehide',hide);await load();
}
if(typeof window!=='undefined'&&typeof document!=='undefined')mount().catch(()=>{const el=document.getElementById('status');if(el)el.textContent='Acceso documental no disponible.';});
