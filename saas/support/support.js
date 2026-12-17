(()=>{'use strict';
const $=id=>document.getElementById(id), labels={access:'Problema de acceso',permissions:'Revisar permisos',configuration:'Verificar configuración'};
const client=globalThis.supabase?.createClient('https://qwxydjotwhniahaovrff.supabase.co','sb_publishable_17NekbDHp_ssL_Pf-CnqPg_v0acxqn3',{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const time=v=>new Date(v).toLocaleString('es-MX',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Mexico_City'});
let version=0,busy=false,showTimer;
const msg=t=>{$('status').textContent=t;};
function clearDiagnostic(){clearTimeout(showTimer);$('diagnostic').textContent='';$('diagnostic-section').hidden=true;}
function clear(){version++;busy=false;clearDiagnostic();$('request').hidden=true;$('ticket-section').hidden=true;$('company').replaceChildren();$('tickets').replaceChildren();}
function button(label,run){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=run;return b;}
async function diagnose(v,id){
 if(v!==version||busy)return;
 busy=true;clearDiagnostic();msg('Comprobando autorización…');
 try{const r=await client.rpc('cl360_saas_support_read_access',{p_ticket:id});const a=r.data, expires=Date.parse(a?.valid_until);
 if(v!==version)return;
 if(r.error||!a||typeof a.workspace!=='string'||a.available!==true||!Number.isSafeInteger(a.recruiters_active)||!Number.isSafeInteger(a.coordinators_active)||!(expires>Date.now()))throw Error();
 $('diagnostic').textContent=a.workspace+': acceso de CL360 activo. Reclutadores activos: '+a.recruiters_active+'. Coordinadores activos: '+a.coordinators_active+'.';
 $('diagnostic-section').hidden=false;showTimer=setTimeout(clearDiagnostic, Math.min(20_000,expires-Date.now()));msg('Diagnóstico consultado y registrado.');
 }catch{if(v===version){clearDiagnostic();msg('Autorización no disponible, revocada o vencida.');}}
 finally{if(v===version)busy=false;}
}
async function change(v,rpc,args,success){
 if(v!==version||busy)return;busy=true;clearDiagnostic();msg('Confirmando cambio…');let ok=false;
 try{const r=await client.rpc(rpc,args);ok=!r.error&&(r.data===true||(typeof r.data==='string'&&uuid.test(r.data)));}catch{}
 if(v!==version)return;busy=false;await load(ok?success:'No se confirmó el cambio.');
}
async function load(statusText){
 clear();const v=version;busy=true;msg('Verificando autorización…');
 try{const r=await client.rpc('cl360_saas_support_feed');const a=r.data;
 if(v!==version)return;
 if(r.error||!a||!Array.isArray(a.companies)||!Array.isArray(a.tickets))throw Error();
 for(const x of a.companies){if(!x||!uuid.test(x.id)||typeof x.name!=='string')continue;const o=document.createElement('option');o.value=x.id;o.textContent=x.name;$('company').append(o);}
 $('request').hidden=$('company').options.length===0;
 for(const t of a.tickets){if(!t||!uuid.test(t.id)||typeof t.name!=='string'||!Object.hasOwn(labels,t.reason)||!Number.isFinite(Date.parse(t.valid_until)))continue;
  const row=document.createElement('li'),label=document.createElement('p');
  label.textContent=t.name+' · '+labels[t.reason]+' · '+(t.revoked?'Revocada':t.usable?'Vigente hasta '+time(t.valid_until)+' (CDMX)':'No disponible');row.append(label);
  if(t.operator===true&&t.usable===true)row.append(button('Ver diagnóstico',()=>void diagnose(v,t.id)));
  if(t.coordinator===true&&t.usable===true)row.append(button('Revocar',()=>void change(v,'cl360_saas_support_revoke',{p_ticket:t.id},'Autorización revocada.')));
  $('tickets').append(row);
 }
 $('ticket-section').hidden=false;msg(statusText||($('tickets').childElementCount?'':'Sin autorizaciones registradas.'));
 }catch{if(v===version){clear();msg('No pudimos verificar acceso a Soporte. Usa tu cuenta autorizada de Conexión Laboral 360.');}}
 finally{if(v===version)busy=false;}
}
$('authorize').onsubmit=e=>{e.preventDefault();const p_workspace=$('company').value,p_reason=$('reason').value;if(uuid.test(p_workspace)&&Object.hasOwn(labels,p_reason))void change(version,'cl360_saas_support_request',{p_workspace,p_reason},'Autorización registrada por 30 minutos.');};
$('refresh').onclick=()=>void load();
if(!client){msg('Autenticación no disponible.');return;}
client.auth.onAuthStateChange(e=>{if(e==='SIGNED_OUT'){clear();msg('Sesión cerrada.');}});
void load();
})();