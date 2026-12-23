(()=>{'use strict';
const GC='055b611b-aefe-4f3b-a80e-74042f7ff166';
const $=id=>document.getElementById(id);
function mount(context,rpc){
 const root=$('gc-campaign-report'),status=$('gc-campaign-status'),list=$('gc-campaign-list'),refresh=$('gc-campaign-refresh');
 if(!root||!status||!list||!refresh)return null;
 const money=new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'});
 const count=new Intl.NumberFormat('es-MX');
 const validNumber=v=>Number.isSafeInteger(v)&&v>=0;
 let generation=0;
 function reset(){generation++;root.hidden=true;status.textContent='';list.replaceChildren();refresh.disabled=false;}
 function current(s,n){const c=context();return n===generation&&c?.active&&c.user===s.user&&c.workspace===s.workspace&&c.role==='recruiter';}
 function metric(card,label,value){const d=document.createElement('div'),term=document.createElement('dt'),desc=document.createElement('dd');term.textContent=label;desc.textContent=value;d.append(term,desc);card.append(d);}
 async function load(){
  reset();const s=context(),n=generation;
  if(!s?.active||s.workspace!==GC||s.role!=='recruiter'||!s.user)return;
  root.hidden=false;refresh.disabled=true;status.textContent='Consultando resultados verificados…';
  try{
   const {data:d,error}=await rpc('cl360_saas_gc_campaign_report',{p_workspace:s.workspace});
   if(!current(s,n))return;
   if(error||!d||d.workspace_id!==s.workspace)throw Error();
   if(d.status==='not_synced'){status.textContent='Meta Ads todavía no tiene una sincronización confirmada.';return;}
   const fields=['spend_minor','impressions','clicks','metric_days','conversations','applications','interviewed','attended','hires'];
   if(d.status!=='connected'||d.currency!=='MXN'||!Array.isArray(d.rows)||!validNumber(d.unmapped_referrals)||!Number.isFinite(Date.parse(d.last_synced_at))||!d.rows.every(r=>typeof r.name==='string'&&fields.every(f=>validNumber(r[f]))))throw Error();
   status.textContent='Última sincronización Meta: '+new Date(d.last_synced_at).toLocaleString('es-MX',{timeZone:'America/Mexico_City'})+'. Periodo: '+d.start_date+' a '+d.end_date+'. '+(d.rows.length?d.rows.length+' campañas registradas.':'Todavía no hay campañas sincronizadas.')+(d.unmapped_referrals?' Referencias de anuncio por identificar: '+count.format(d.unmapped_referrals)+'.':'');
   for(const r of d.rows){
    const article=document.createElement('article'),h=document.createElement('h4'),dl=document.createElement('dl');
    article.className='panel';h.textContent=r.name;dl.className='stats kpi-stats';article.append(h,dl);
    metric(dl,'Inversión Meta',r.metric_days?money.format(r.spend_minor/100):'Sin datos');
    metric(dl,'Impresiones',r.metric_days?count.format(r.impressions):'Sin datos');metric(dl,'Clics',r.metric_days?count.format(r.clicks):'Sin datos');
    metric(dl,'Conversaciones atribuidas',count.format(r.conversations));metric(dl,'Postulaciones asociadas',count.format(r.applications));metric(dl,'Con entrevista registrada',count.format(r.interviewed));metric(dl,'Asistieron',count.format(r.attended));metric(dl,'Contratados',count.format(r.hires));
    metric(dl,'Costo por postulación atribuida',r.metric_days&&r.applications?money.format(r.spend_minor/100/r.applications):'—');
    metric(dl,'Costo por contratación atribuida',r.metric_days&&r.hires?money.format(r.spend_minor/100/r.hires):'—');
    list.append(article);
   }
  }catch{if(current(s,n)){list.replaceChildren();status.textContent='Reporte aún no disponible o acceso no autorizado.';}}
  finally{if(current(s,n))refresh.disabled=false;}
 }
 refresh.addEventListener('click',()=>void load());return{load,reset};
}
window.cl360GcCampaignReport={mount};
})();
