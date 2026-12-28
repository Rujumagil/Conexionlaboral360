(()=>{"use strict";
function mount(root,context,rpc){
 if(!root)return null;let generation=0;
 const label=root.querySelector("[data-goal-label]"),summary=root.querySelector("[data-goal-summary]"),rail=root.querySelector("progress"),detail=root.querySelector("[data-goal-detail]");
 function reset(){generation++;root.dataset.goalState="loading";label.textContent="Consultando meta semanal…";summary.textContent="";detail.textContent="";rail.hidden=true;rail.value=0;}
 const int=v=>Number.isSafeInteger(v)&&v>=0,day=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v));
 const fmt=v=>new Intl.DateTimeFormat("es-MX",{dateStyle:"medium",timeZone:"UTC"}).format(new Date(v+"T12:00:00Z"));
 async function load(){
  reset();const c=context(),n=generation;if(!c?.user||!c.workspace)return;
  const same=()=>{const x=context();return n===generation&&x?.user===c.user&&x.workspace===c.workspace;};
  try{
   const r=await rpc("cl360_saas_my_weekly_hire_goal",{p_workspace:c.workspace}),d=r.data;
   if(!same())return;
   if(r.error||!d||d.workspace_id!==c.workspace||d.recruiter_id!==c.user||d.zone!=="America/Mexico_City"||d.source!=="saas_recorded_events_v1"||!day(d.week_start)||!day(d.week_end_exclusive)||Date.parse(d.week_end_exclusive)-Date.parse(d.week_start)!==604800000||!int(d.confirmed_hires)||!Number.isFinite(Date.parse(d.as_of)))throw Error();
   const end=new Date(Date.parse(d.week_end_exclusive)-86400000).toISOString().slice(0,10);
   detail.textContent=fmt(d.week_start)+" al "+fmt(end)+" · CDMX · centro nuevo, confirmadas.";
   if(d.target===null){if(d.remaining!==null||d.percent!==null)throw Error();root.dataset.goalState="unconfigured";label.textContent="Meta no configurada";summary.textContent=d.confirmed_hires+" contrataciones efectivas registradas esta semana.";return;}
   if(!int(d.target)||d.target<1||!int(d.remaining)||d.remaining!==Math.max(0,d.target-d.confirmed_hires)||typeof d.percent!=="number"||!Number.isFinite(d.percent)||Math.abs(d.percent-Math.round(1000*d.confirmed_hires/d.target)/10)>.1)throw Error();
   root.dataset.goalState="configured";label.textContent=d.confirmed_hires+" / "+d.target+" contrataciones";summary.textContent=d.remaining+" por lograr · "+new Intl.NumberFormat("es-MX",{maximumFractionDigits:1}).format(d.percent)+"% de cumplimiento";
   rail.max=d.target;rail.value=Math.min(d.confirmed_hires,d.target);rail.hidden=false;
  }catch{if(same()){root.dataset.goalState="unverified";label.textContent="Meta sin verificar";summary.textContent="No se muestran cifras anteriores ni se supone un objetivo.";detail.textContent="";rail.hidden=true;}}
 }
 return {load,reset};
}
window.cl360WeeklyHireGoal={mount};
})();
