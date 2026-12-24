(()=>{'use strict';
const labels=Object.freeze({
 waiting:'En espera · menos de 1 min',
 urgent:'URGENTE · revisar respuesta',
 review:'Resultado por verificar · no reenviar',
 expired:'Ventana Messenger cerrada',
});
function validate(result,scope,allowed){
 const v=result?.data;
 if(result?.error||!scope||v?.workspace_id!==scope.workspace||v.recruiter_id!==scope.user||v.dispatch_enabled!==false||!Array.isArray(v.states)||v.states.length>300)return null;
 const next=new Map();
 for(const r of v.states){
  if(typeof r?.conversation_id!=='string'||!Object.hasOwn(labels,r.state)||typeof r.proposal_recorded!=='boolean'||r.dispatch_enabled!==false||!Number.isFinite(Date.parse(r.received_at))||next.has(r.conversation_id))return null;
  if(allowed.has(r.conversation_id))next.set(r.conversation_id,r);
 }
 return next;
}
function create({scope,rpc,threads,selected,onUpdate}){
 let rows=new Map(),seq=0,submitting=false,fetching=false,proposalBlocked=new Set();
 const ctx=()=>{const s=scope();return s&&!s.mirrored?s:null;};
 const key=s=>s?.user+'|'+s?.workspace;
 const reset=()=>{seq++;rows.clear();proposalBlocked.clear();submitting=false;fetching=false;};
 const state=id=>rows.get(id)||null;
 const badge=id=>{const r=state(id);if(!r||!ctx())return null;const el=document.createElement('small');el.className='inbox-thay-badge';el.dataset.thayState=r.state==='urgent'?'urgent':'human_pending';el.textContent=r.proposal_recorded?'Propuesta interna registrada':labels[r.state];return el;};
 const detail=document.getElementById('inbox-followup-review');
 const button=document.getElementById('inbox-followup-propose');
 const message=document.getElementById('inbox-followup-status');
 function render(){
  const s=ctx(),r=state(selected()?.id);
  const ready=!!s&&!!r;
  if(detail)detail.hidden=!ready;
  if(message)message.textContent=ready?(r.proposal_recorded?'Propuesta interna registrada. Revisa la conversación y decide el siguiente paso.':labels[r.state]+'. No se envía ningún mensaje automático.'):'';
  if(button){button.hidden=!ready||r.state!=='urgent'||r.proposal_recorded;button.disabled=submitting||proposalBlocked.has(r?.conversation_id);}
 }
 async function refresh(){
  const s=ctx(),n=seq;if(!s||fetching)return;
  fetching=true;
  try{
   const result=await rpc('cl360_saas_messenger_followup_review',{p_workspace:s.workspace});
   if(n!==seq||key(s)!==key(ctx()))return;
   const next=validate(result,s,new Set(threads().map(t=>t.id)))||new Map();
   const changed=JSON.stringify([...next])!==JSON.stringify([...rows]);rows=next;render();if(changed)onUpdate();
  }catch{if(n===seq&&key(s)===key(ctx())){rows.clear();render();onUpdate();}}
  finally{if(n===seq)fetching=false;}
 }
 async function propose(){
  const s=ctx(),id=selected()?.id,n=seq;
  if(!s||!id||state(id)?.state!=='urgent'||state(id)?.proposal_recorded||submitting||proposalBlocked.has(id))return;
  submitting=true;proposalBlocked.add(id);render();
  let confirmed=false;
  try{
   const r=await rpc('cl360_saas_messenger_followup_propose',{p_workspace:s.workspace,p_conversation:id});
   confirmed=!r?.error&&r?.data?.conversation_id===id&&r.data.proposal_recorded===true&&r.data.dispatch_enabled===false;
  }catch{}
  if(n!==seq||key(s)!==key(ctx()))return;
  submitting=false;await refresh();
  if(n!==seq||key(s)!==key(ctx())||selected()?.id!==id)return;
  render();
  if(!confirmed&&message)message.textContent='La propuesta no se confirmó. Actualiza la bandeja y verifica; no se realizó ningún envío.';
 }
 button?.addEventListener('click',()=>void propose());
 return {reset,state,badge,render,refresh,clear(id){seq++;fetching=false;submitting=false;if(rows.delete(id)){render();onUpdate();}}};
}
window.cl360MessengerFollowupReview={create,validate};
})();
