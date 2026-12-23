(()=>{'use strict';
const zone='America/Mexico_City',GC='055b611b-aefe-4f3b-a80e-74042f7ff166',ASTRID='757925c7-5dc1-4a29-bdd8-f96e5d2dda0e';
const $=id=>document.getElementById(id),int=v=>Number.isSafeInteger(v)&&v>=0,legacyExpected=c=>c?.workspace===GC&&c?.user===ASTRID&&c?.role==='recruiter';
const specs=[['new','Postulaciones por contactar','candidatos'],['overdue','Seguimientos vencidos','seguimientos'],['today','Entrevistas abiertas hoy','agenda'],['legacyOverdue','Citas anteriores sin resultado registrado','agenda'],['legacyToday','Citas pendientes hoy · operación anterior','agenda']];
const el=(tag,value)=>{const n=document.createElement(tag);n.textContent=value;return n};
function mount(context,rpc,navigate){
 const root=$('product-toolbar'),bellWrap=$('toolbar-bell-wrap'),bell=$('toolbar-bell'),panel=$('toolbar-alerts'),closeButton=$('toolbar-alert-close'),list=$('toolbar-alert-list'),summary=$('toolbar-alert-summary'),message=$('toolbar-messages'),mb=$('toolbar-messages-badge'),bb=$('toolbar-bell-badge'),refresh=$('refresh');
 let generation=0,messageVersion=0,scope=null,counts={},messageCount=null,excludedTests=null;
 const same=(n,c)=>n===generation&&scope?.user===c.user&&scope?.workspace===c.workspace&&scope?.role===c.role&&context()?.user===c.user&&context()?.workspace===c.workspace&&context()?.role===c.role&&context()?.active===true;
 function close(restore=false){panel.hidden=true;bell.setAttribute('aria-expanded','false');if(restore&&!bellWrap.hidden)bell.focus();}
 function clear(signedIn=false){generation++;messageVersion++;scope=null;counts={};messageCount=excludedTests=null;root.hidden=!signedIn;bellWrap.hidden=true;message.hidden=true;mb.hidden=true;mb.textContent='';bb.hidden=true;bb.textContent='';list.replaceChildren();summary.textContent='';message.setAttribute('aria-label','Conversaciones');message.title='Conversaciones';bell.setAttribute('aria-label','Avisos de operación');refresh.title='Actualizar información';close();}
 const badge=(node,n,verified)=>{node.hidden=verified&&n===0;node.textContent=verified?(n>99?'99+':String(n)):'?';node.dataset.unknown=String(!verified)};
 function paint(){
  if(!scope)return;
  const expected=specs.filter(s=>!s[0].startsWith('legacy')||legacyExpected(scope)),known=expected.filter(s=>int(counts[s[0]])),unknown=known.length!==expected.length;
  const total=known.reduce((sum,s)=>sum+counts[s[0]],0);
  if(!Number.isSafeInteger(total))return;
  badge(bb,total,total>0||!unknown);bell.setAttribute('aria-label','Avisos de operación: '+(total>0?total+' acciones verificadas'+(unknown?', otras sin verificar':''):unknown?'datos sin verificar':'sin pendientes verificados'));
  bell.title=bell.getAttribute('aria-label');
  const focused=list.contains(document.activeElement)?document.activeElement?.dataset.alertKey:null;list.replaceChildren();
  for(const [key,label,area] of known.filter(s=>counts[s[0]]>0)){const b=el('button','');b.type='button';b.className='toolbar-alert-item';b.dataset.alertKey=key;b.append(el('span',label),el('strong',String(counts[key])));b.onclick=()=>{if(!scope||!context()?.active)return;close();navigate(area,key);};list.append(b);}
  summary.textContent=total>0?(unknown?'Acciones verificadas. Algunas fuentes aún no han sido verificadas.':'Acciones pendientes verificadas.'):unknown?'Aún no se han verificado todos los avisos.':'Sin pendientes verificados.';
  if(unknown){const missing=expected.filter(s=>!int(counts[s[0]])).map(s=>s[1]);const note=el('p','Sin verificar: '+missing.join(', ')+'.');note.className='toolbar-alert-unknown';list.append(note);}
  if(focused&&!panel.hidden)(Array.from(list.querySelectorAll('button')).find(b=>b.dataset.alertKey===focused)||$('toolbar-alerts-title')).focus({preventScroll:true});
  const allowed=scope.role==='recruiter';message.hidden=!allowed;
  if(allowed){const verified=int(messageCount);badge(mb,messageCount,verified);const origin=context()?.messageMirrored?'Messenger oficial':'Conversaciones';const text=verified?origin+': '+messageCount+' con última entrada sin respuesta registrada':origin+': últimas entradas sin respuesta aún sin verificar';const extra=verified&&int(excludedTests)&&excludedTests>0?' · excluye '+excludedTests+' prueba(s) verificada(s)':'';message.title=text+extra;message.setAttribute('aria-label',text+extra);}
 }
 async function readMessage(n,c){
  if(c.role!=='recruiter')return;const v=++messageVersion,w=c.messageWorkspace??c.workspace;
  const sameInbox=()=>same(n,c)&&(context()?.messageWorkspace??context()?.workspace)===w&&v===messageVersion;
  try{const {data,error}=await rpc('cl360_saas_recruiter_dashboard_capacity',{p_workspace:w});if(!sameInbox())return;if(error||!data||data.workspace_id!==w||data.recruiter_id!==c.user||data.source!=='assigned_capacity_and_verified_last_message_v1'||!int(data.last_inbound_threads)||!int(data.excluded_test_threads))throw Error();messageCount=data.last_inbound_threads;excludedTests=data.excluded_test_threads;paint();}catch{if(sameInbox()){messageCount=excludedTests=null;paint();}}
 }
 async function readLegacy(n,c){
  if(!legacyExpected(c))return;
  const anchor=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  try{const {data,error}=await rpc('cl360_gc_legacy_dashboard_period',{p_workspace:c.workspace,p_anchor:anchor,p_period:'day'});if(!same(n,c))return;const a=data?.all_time;if(error||!data||data.workspace_id!==c.workspace||data.recruiter_id!==c.user||data.source!=='legacy_owned_and_approved_rows_v1'||data.zone!==zone||data.anchor!==anchor||data.period!=='day'||!int(a?.overdue_appointments_no_result)||!int(a?.today_pending_appointments))throw Error();counts.legacyOverdue=a.overdue_appointments_no_result;counts.legacyToday=a.today_pending_appointments;paint();}catch{if(same(n,c)){delete counts.legacyOverdue;delete counts.legacyToday;paint();}}
 }
 function activate(data){const c=context();if(!c?.active||!c.user||!c.workspace||!['recruiter','supervisor'].includes(c.role))return;const n=++generation;scope={...c};counts={};messageCount=excludedTests=null;root.hidden=bellWrap.hidden=false;const timestamp=$('executive-updated').textContent;refresh.title='Actualizar información'+(timestamp?' · '+timestamp:'');if(data?.counts&&int(data.counts.new??0))counts.new=data.counts.new??0;paint();void readMessage(n,c);void readLegacy(n,c);}
 function setDaily(ws,uid,value){if(!scope||scope.workspace!==ws||scope.user!==uid||!same(generation,scope))return;if(int(value?.overdue_followups))counts.overdue=value.overdue_followups;if(int(value?.open_interviews_in_period))counts.today=value.open_interviews_in_period;paint();}
 function refreshMessage(){if(scope&&same(generation,scope)){messageCount=excludedTests=null;paint();void readMessage(generation,context());}}
 bell.onclick=()=>{if(!scope||bellWrap.hidden||!context()?.active)return;if(!panel.hidden){close(true);return;}paint();panel.hidden=false;bell.setAttribute('aria-expanded','true');$('toolbar-alerts-title').focus({preventScroll:true});};
 closeButton.onclick=()=>close(true);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden){e.preventDefault();close(true);}});
 document.addEventListener('click',e=>{if(!panel.hidden&&!bellWrap.contains(e.target))close(false);});
 message.onclick=()=>{if(scope?.role==='recruiter'&&same(generation,scope))navigate('conversaciones','messages');};
 return {clear,activate,setDaily,close,refreshMessage};
}
window.cl360ProductToolbar={mount};
})();