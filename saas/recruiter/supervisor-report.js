(()=>{'use strict';
const fields=['captured','contacted','scheduled','attended','approved','documents','effective_hires','target','hired_stage'];
const heading=['Captados','Contactados','Entrevistas programadas','Entrevistas realizadas','Aprobados','Expedientes integrados','Contrataciones efectivas','Meta de contratación','En etapa Contratado'];
const known=['captured','contacted','scheduled','attended','hired_stage'];
const statusText='Por confirmar';
const safeMetric=n=>Number.isSafeInteger(n)&&n>=0;
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const rowOk=r=>exact(r,['label',...fields])&&typeof r.label==='string'&&r.label.length>0&&r.label.length<=120&&fields.every(k=>known.includes(k)?safeMetric(r[k]):r[k]===null);
const summary=(label,rows)=>Object.fromEntries([['label',label],...fields.map(k=>[k,rows.every(r=>safeMetric(r[k]))&&known.includes(k)?rows.reduce((n,r)=>n+r[k],0):null])]);
function reportRows(d){
 const team=summary('Equipo de reclutamiento',d.team),self={...d.self,label:'Mi gestión'},total=summary('Total del espacio',[...d.team,d.self]);
 return [...d.team,team,self,total];
}
const values=r=>[r.label,...fields.map(k=>r[k]??statusText)];
function escapeXml(s){return String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g,'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'})[k]);}
const encoder=new TextEncoder(),xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const sheet=r=>xml+'<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'+r.map((line,i)=>'<row r="'+(i+1)+'">'+line.map((v,k)=>{const a=String.fromCharCode(65+k)+(i+1);return typeof v==='number'?'<c r="'+a+'" t="n"><v>'+v+'</v></c>':'<c r="'+a+'" t="inlineStr"><is><t xml:space="preserve">'+escapeXml(v)+'</t></is></c>';}).join('')+'</row>').join('')+'</sheetData></worksheet>';
const crc=b=>{let c=0xffffffff;for(const n of b){c^=n;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0;};
function zip(entries){
 const sizes=Object.entries(entries).map(([name,data])=>[encoder.encode(name),encoder.encode(data)]),locals=sizes.reduce((n,[k,v])=>n+30+k.length+v.length,0),central=sizes.reduce((n,[k])=>n+46+k.length,0);
 const out=new Uint8Array(locals+central+22),d=new DataView(out.buffer),w16=(p,n)=>d.setUint16(p,n,true),w32=(p,n)=>d.setUint32(p,n,true);let p=0,q=locals;
 for(const [k,v] of sizes){
  const c=crc(v);w32(p,0x04034b50);w16(p+4,20);w16(p+12,33);w32(p+14,c);w32(p+18,v.length);w32(p+22,v.length);w16(p+26,k.length);out.set(k,p+30);out.set(v,p+30+k.length);
  w32(q,0x02014b50);w16(q+4,20);w16(q+6,20);w16(q+14,33);w32(q+16,c);w32(q+20,v.length);w32(q+24,v.length);w16(q+28,k.length);w32(q+42,p);out.set(k,q+46);p+=30+k.length+v.length;q+=46+k.length;
 }
 w32(q,0x06054b50);w16(q+8,sizes.length);w16(q+10,sizes.length);w32(q+12,central);w32(q+16,locals);return out;
}
function workbook(d){return zip({
 '[Content_Types].xml':xml+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
 '_rels/.rels':xml+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
 'xl/workbook.xml':xml+'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Corte semanal" sheetId="1" r:id="rId1"/><sheet name="Criterios" sheetId="2" r:id="rId2"/></sheets></workbook>',
 'xl/_rels/workbook.xml.rels':xml+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/></Relationships>',
 'xl/worksheets/sheet1.xml':sheet([['Corte semanal de supervisión'],['Inicio (inclusive)',d.start_date],['Fin (exclusivo)',d.end_date_exclusive],[],['Reclutador / alcance',...heading],...reportRows(d).map(values)]),
 'xl/worksheets/sheet2.xml':sheet([['Cómo leer los resultados'],['Semana de lunes a sábado, horario de Ciudad de México.'],['La fuente es únicamente actividad registrada en el espacio SaaS, no el CRM histórico.'],['Una identidad registrada por etapa y periodo; no se fusionan identidades no verificadas.'],['El primer registro válido acredita la etapa a quien la registró.'],['En etapa Contratado no equivale a ingreso efectivo confirmado.'],['Sin fuente validada: aprobado, expediente, contratación efectiva y meta.'],['No se calcula conversión de cohorte ni cumplimiento o brecha sin meta autorizada.']])
});}
function mount(getScope,rpc){
 const $=id=>document.getElementById(id),nav=$('supervisor-nav'),personal=$('content'),panel=$('supervisor-panel'),button=$('supervisor-export'),body=$('supervisor-rows'),date=$('supervisor-date'),status=$('supervisor-status');
 const cards=$('supervisor-kpi-cards'),connections=$('supervisor-connections'),connectionStatus=$('supervisor-connections-status');
 const channelNames={instagram:'Instagram',messenger:'Messenger',whatsapp:'WhatsApp'};
 let active=false,seq=0;
 const resetConnections=()=>{connections.replaceChildren();connectionStatus.textContent='';};
 function current(s,ticket){const now=getScope();return active&&ticket===seq&&now.user===s.user&&now.workspace===s.workspace&&now.role===s.role;}
 function node(tag,label){const n=document.createElement(tag);n.textContent=label;return n;}
 async function loadConnections(s,ticket){
  connectionStatus.textContent='Consultando el catálogo de canales…';
  try{
   const {data,error}=await rpc('cl360_saas_supervisor_connections',{p_workspace:s.workspace});
   if(!current(s,ticket))return;
   if(error||!exact(data,['source','workspace_id','channels'])||data.source!=='cl360_channel_catalog_v1'||data.workspace_id!==s.workspace||
      !Array.isArray(data.channels)||data.channels.length!==3||new Set(data.channels.map(r=>r?.channel)).size!==3||
      !data.channels.every(r=>exact(r,['channel','registered','connected'])&&Object.hasOwn(channelNames,r.channel)&&safeMetric(r.registered)&&safeMetric(r.connected)&&r.connected<=r.registered))throw Error();
   for(const r of data.channels){
    const card=node('li',''), label=r.registered===0?'Sin registro en este catálogo':r.connected===0?'Registrado; conexión por revisar':r.connected===r.registered?'Registrado como conectado':r.connected+' de '+r.registered+' registrados como conectados';
    card.className='coord-card';card.append(node('strong',channelNames[r.channel]), node('p',label));connections.append(card);
   }
   connectionStatus.textContent='';
  }catch{if(current(s,ticket)){resetConnections();connectionStatus.textContent='Estado de los canales no disponible. No significa que estén desconectados.';}}
 }
 function renderKpis(data){
  if(data.team.length===0){cards.append(node('p','No hay reclutadores activos en este espacio.'));return;}
  for(const r of data.team){
   const card=node('article','');card.className='coord-card';card.append(node('h4',r.label),node('p','Acceso al espacio: activo'));
   const list=document.createElement('dl');for(const [k,label] of [['captured','Captados'],['contacted','Contactados'],['scheduled','Entrevistas programadas'],['attended','Entrevistas realizadas'],['hired_stage','En etapa Contratado']]){list.append(node('dt',label),node('dd',String(r[k])));}
   card.append(list);cards.append(card);
  }
 }
 const clear=()=>{seq++;body.replaceChildren();cards.replaceChildren();resetConnections();$('supervisor-range').textContent='';status.textContent='';button.disabled=true;$('supervisor-refresh').disabled=false;};
 const select=(team)=>{active=team;panel.hidden=!team;personal.hidden=team;$('supervisor-personal').setAttribute('aria-pressed',String(!team));$('supervisor-team').setAttribute('aria-pressed',String(team));if(team){$('supervisor-title').focus();void refresh();}else clear();};
 const reset=()=>{clear();active=false;nav.hidden=true;panel.hidden=true;$('supervisor-personal').setAttribute('aria-pressed','true');$('supervisor-team').setAttribute('aria-pressed','false');};
 const enable=()=>{nav.hidden=false;const d=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const p=k=>d.find(x=>x.type===k)?.value;date.value=p('year')+'-'+p('month')+'-'+p('day');};
 function render(data){
  renderKpis(data);
  for(const [idx,row] of reportRows(data).entries()){
   const tr=document.createElement('tr');tr.classList.toggle('supervisor-total',idx>=data.team.length);
   values(row).forEach((v,i)=>{const c=document.createElement(i===0?'th':'td');if(i===0)c.scope='row';c.textContent=String(v);tr.append(c);});body.append(tr);
  }
  const end=new Date(data.end_date_exclusive+'T12:00:00Z');end.setUTCDate(end.getUTCDate()-1);
  const f=d=>new Intl.DateTimeFormat('es-MX',{timeZone:'UTC',dateStyle:'medium'}).format(d);
  $('supervisor-range').textContent=f(new Date(data.start_date+'T12:00:00Z'))+' a '+f(end)+' · CDMX';
  status.textContent=data.team.length+' reclutadores activos. Los campos por confirmar no se cuentan como cero.';
 }
 async function refresh(download=false){
  const s=getScope(),ticket=++seq,anchor=date.value;body.replaceChildren();cards.replaceChildren();resetConnections();button.disabled=true;$('supervisor-refresh').disabled=true;$('supervisor-range').textContent='';
  status.textContent='Consultando métricas autorizadas…';
  try{
   if(!s.workspace||s.role!=='supervisor'||!/^\d{4}-\d\d-\d\d$/.test(anchor))throw Error();
   const {data,error}=await rpc('cl360_saas_supervisor_report',{p_workspace:s.workspace,p_anchor:anchor});
   const now=getScope();if(!active||ticket!==seq||now.user!==s.user||now.workspace!==s.workspace||now.role!==s.role||date.value!==anchor)return;
   const a=new Date(anchor+'T12:00:00Z');a.setUTCDate(a.getUTCDate()-((a.getUTCDay()+6)%7));const start=a.toISOString().slice(0,10);a.setUTCDate(a.getUTCDate()+6);
   if(error||!exact(data,['source','workspace_id','start_date','end_date_exclusive','team','self'])||data.workspace_id!==s.workspace||data.source!=='saas_supervisor_aggregate_v1'||data.start_date!==start||data.end_date_exclusive!==a.toISOString().slice(0,10)||!rowOk(data.self)||!Array.isArray(data.team)||!data.team.every(rowOk))throw Error();
   render(data);button.disabled=false;void loadConnections(s,ticket);
   if(download){
    const href=URL.createObjectURL(new Blob([workbook(data)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
    const a=document.createElement('a');a.href=href;a.download='CL360_corte_'+data.start_date+'.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(href),1000);
   }
  }catch{if(ticket===seq&&active)status.textContent='No se pudo verificar tu acceso o consultar la semana. No mostramos resultados anteriores.';}
  finally{if(ticket===seq)$('supervisor-refresh').disabled=false;}
 }
 $('supervisor-personal').onclick=()=>select(false);$('supervisor-team').onclick=()=>select(true);
 $('supervisor-refresh').onclick=()=>void refresh();date.onchange=()=>void refresh();button.onclick=()=>void refresh(true);
 return {reset,enable};
}
if(typeof module!=='undefined'&&module.exports)module.exports={workbook,reportRows};
else globalThis.cl360Supervisor={mount};
})();
