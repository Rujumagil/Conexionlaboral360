const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const script=fs.readFileSync(require('node:path').join(__dirname,'../saas/recruiter/dashboard.js'),'utf8');
class Node{
 constructor(tag){this.tagName=tag;this.children=[];this.parent=null;this.dataset={};this.hidden=false;this.style={};this.listeners={};this.classList={remove(){},toggle(){}};this.text='';}
 set textContent(v){this.text=String(v);this.children=[]}get textContent(){return this.text+this.children.map(x=>x.textContent).join(' ')}
 append(...nodes){for(let node of nodes){if(typeof node==='string'){let n=new Node('text');n.textContent=node;node=n;}node.parent=this;this.children.push(node)}}
 replaceChildren(...nodes){this.text='';this.children=[];this.append(...nodes)}
 before(node){let p=this.parent;if(p){node.parent=p;p.children.splice(p.children.indexOf(this),0,node)}}
 after(node){let p=this.parent;if(p){node.parent=p;p.children.splice(p.children.indexOf(this)+1,0,node)}}
 setAttribute(){}addEventListener(k,f){this.listeners[k]=f}
 click(){this.listeners.click?.()}
 remove(){let p=this.parent;if(p)p.children.splice(p.children.indexOf(this),1)}
 querySelector(q){return this.querySelectorAll(q)[0]||null}
 querySelectorAll(q){return collect(this).filter(n=>q==='button'?n.tagName==='button':q==='[data-legacy-note]'?'legacyNote'in n.dataset:false)}
}
function collect(n){return [n,...n.children.flatMap(collect)]}
const flush=()=>new Promise(r=>setImmediate(r));
function fixture(){
 const body=new Node('body'),els={};
 for(const id of ['dashboard-period','counts','dashboard-priority-list','dashboard-period-label','dashboard-period-metrics','dashboard-attendance','dashboard-trend','dashboard-trend-legend','dashboard-legacy-hero','dashboard-legacy-goal','dashboard-legacy-distribution']){const n=new Node('div');els[id]=n;body.append(n)}
 for(const p of ['week','day','month']){let b=new Node('button');b.dataset.period=p;els['dashboard-period'].append(b)}
 const doc={getElementById:id=>els[id],createElement:t=>new Node(t),createElementNS:(_,t)=>new Node(t),querySelector:()=>null};
 const window={},sandbox={window,document:doc,Intl,Date,Math,Object,Number,console};vm.runInNewContext(script,sandbox);
 let context={workspace:'qa',user:'r1',role:'recruiter',active:true},mode='ok',calls=[],release,releaseQuality;
 const board=window.cl360Dashboard.mount(()=>context,async(name,args)=>{
  calls.push(name);const w=context.workspace,u=context.user,r=context.role;
  const response=(source,extra)=>({data:{schema_version:1,source,workspace_id:w,recruiter_id:u,as_of:new Date().toISOString(),timezone:'America/Mexico_City',...extra},error:null});
  if(name==='cl360_saas_cohort_report'){
   const d=response('canonical_saas_current_assignment_cohort',{scope:r==='supervisor'?'workspace_aggregate':'own_current_assignment',cohort_from:args.p_from,cohort_until_exclusive:args.p_until,
    counts:{applications:2,people:1,contacted_applications:1,contacted_people:1,scheduled_applications:1,scheduled_people:1,attended_applications:1,attended_people:1,hired_stage_applications:0,hired_stage_people:0},
    attendance:{attended_interviews:1,no_show_interviews:1,cancelled_interviews:0},current_inventory:{pending_tasks:2,overdue_tasks:1,open_interviews:0},excluded_missing_creation_evidence:1,effective_contracts:null,verified_ad_cost:null});
   if(mode==='hold')return new Promise(resolve=>release=()=>resolve(d));if(mode==='invalid')d.data.recruiter_id='wrong';return d;
  }
  if(name==='cl360_saas_recruitment_quality_report'){
   const d=response('canonical_recruitment_quality_current_assignment',{scope:'own_current_assignment',cohort_from:args.p_from,cohort_until_exclusive:args.p_until,
    counts:{applications:2,people:1,consented_application_count:1,checklist_configured_application_count:1,checklist_complete_application_count:1,checklist_complete_people:1,contacted_people:1,scheduled_people:1,attended_people:0,hired_stage_people:0},
    qa_excluded_applications:2,qa_exclusion_status:'explicit_markers_only_unmarked_not_verified_real',excluded_missing_creation_evidence:1,
    human_viability_decisions:null,viability_rate:null,effective_contracts:null,
    rates:{contact_rate_people:100,schedule_rate_people:100,attendance_rate_people:0,hire_stage_rate_people:0,checklist_confirmation_rate_applications:100}});
   if(mode==='qualityHold')return new Promise(resolve=>releaseQuality=()=>resolve(d));if(mode==='qualityMissing')return {error:{code:'PGRST202'}};if(mode==='invalid')d.data.workspace_id='foreign';if(mode==='badRate')d.data.rates.hire_stage_rate_people=100;
   if(mode==='zero'){for(const k of Object.keys(d.data.counts))d.data.counts[k]=0;for(const k of Object.keys(d.data.rates))d.data.rates[k]=null;}
   return d;
  }
  if(name==='cl360_saas_freelance_portfolio_report')return response('private_freelance_pipeline_recorded_v1',{from_date:args.p_from,until_exclusive:args.p_until,scope_count:22,distinct_people:1,effective_contracts:null,verified_bank_receipts_mxn:null,pipelines:Array.from({length:22},(_,i)=>({code:'QA'+(i+1),vacancy_id:'synthetic-'+i,applications:i===0?1:0,people:i===0?1:0,hired_stage:i===0?1:0,due3:i===0?1:0,verified3:i===0?1:0,due7:i===0?1:0,verified7:i===0?1:0,due15:i===0?1:0,verified15:0,recorded_markers:i===0?1:0,markers_without_amount:i===0?1:0,ambiguous_markers:0,unverified_markers:0,recorded_amount_mxn:null,recorded_entry_mxn:null,recorded_retention_mxn:null}))});
  if(name==='cl360_saas_andy_operational_attention')return response('canonical_saas_operational_attention',{scope:'own_current_assignment',read_only:true,total:1,returned:1,items:[{reason:'OVERDUE_FOLLOWUP',deadline:new Date().toISOString()}]});
  return {error:{message:'fixture unavailable'}};
 },()=>({vacancies:0}));
 return {body,board,els,calls,setContext:x=>context=x,setMode:x=>mode=x,release:()=>release(),releaseQuality:()=>releaseQuality()};
}
test('dashboard mounts actual UI, 22 collapsible pipeline cards, explicit denominator and null financial evidence',async()=>{
 const f=fixture();f.board.open();await flush();const text=f.body.textContent;
 assert.match(text,/Cohorte canónica y resultados/);assert.match(text,/Personas únicas registradas 1/);assert.match(text,/22 procesos activos autorizados/);
 assert.equal(collect(f.body).filter(x=>x.tagName==='details').length,22);
 assert.match(text,/Día 15: 0\/1/);assert.match(text,/Ingreso: Sin importe registrado/);assert.match(text,/no acreditan cobro, saldo ni depósito bancario/);assert.match(text,/ANDY · prioridades operativas/);assert.match(text,/Seguimiento vencido ·/);
});
test('wrong recruiter response fails closed instead of retaining old figures',async()=>{
 const f=fixture();f.board.open();await flush();f.setMode('invalid');f.els['dashboard-period'].children[1].click();await flush();
 assert.match(f.body.textContent,/Sin datos verificados de esta cohorte/);assert.doesNotMatch(f.body.textContent,/Personas únicas registradas/);
});
test('stale tenant response and role change reset; supervisor cannot query private portfolio',async()=>{
 const f=fixture();f.setMode('hold');f.board.open();await flush();
 f.setContext({workspace:'other',user:'r2',role:'supervisor',active:true});f.board.reset();f.release();await flush();
 assert.doesNotMatch(f.body.textContent,/Personas únicas registradas/);assert.equal(collect(f.body).filter(x=>x.tagName==='details').length,0);
 f.setMode('ok');f.calls.length=0;f.board.open();await flush();assert.match(f.body.textContent,/Agregado de la empresa/);assert(!f.calls.includes('cl360_saas_freelance_portfolio_report'));
});


test('quality report isolates QA and labels human confirmed checklist as evidence, not viability',async()=>{
 const f=fixture();f.board.open();await flush();const text=f.body.textContent;
 assert.match(text,/Calidad del proceso · evidencia humana/);assert.match(text,/Excluye 2 postulaciones marcadas como prueba/);assert.match(text,/criterios confirmados por una persona: 1\/1/);
 assert.match(text,/Viabilidad confirmada por reclutador: sin indicador de decisión humana/);assert.match(text,/Contrataciones efectivas: sin fuente verificada/);
 f.setMode('invalid');f.els['dashboard-period'].children[1].click();await flush();assert.match(f.body.textContent,/No fue posible verificar las métricas de calidad/);assert.doesNotMatch(f.body.textContent,/Excluye 2 postulaciones/);
});
test('zero denominators and malformed rate cannot display a false percentage',async()=>{
 const f=fixture();f.setMode('zero');f.board.open();await flush();assert.match(f.body.textContent,/Contactado: 0\/0 · sin denominador/);
 f.setMode('badRate');f.els['dashboard-period'].children[1].click();await flush();assert.match(f.body.textContent,/No fue posible verificar las métricas de calidad/);
});
test('supervisor does not receive private recruiter quality report',async()=>{
 const f=fixture();f.setContext({workspace:'other',user:'r2',role:'supervisor',active:true});f.board.open();await flush();
 assert(!f.calls.includes('cl360_saas_recruitment_quality_report'));assert.doesNotMatch(f.body.textContent,/Calidad del proceso · evidencia humana/);
});

test('missing or pending quality RPC never obstructs canonical cohort and portfolio',async()=>{
 const f=fixture();f.setMode('qualityHold');f.board.open();await flush();
 assert.match(f.body.textContent,/Cohorte canónica y resultados/);assert.match(f.body.textContent,/22 procesos activos autorizados/);
 assert.doesNotMatch(f.body.textContent,/Calidad del proceso · evidencia humana/);
 f.setMode('qualityMissing');f.els['dashboard-period'].children[1].click();await flush();
 f.releaseQuality();await flush();assert.doesNotMatch(f.body.textContent,/Calidad del proceso · evidencia humana/);
 assert.match(f.body.textContent,/Cohorte canónica y resultados/);
});
