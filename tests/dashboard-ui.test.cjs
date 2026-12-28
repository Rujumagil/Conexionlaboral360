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
function fixture(exact=false,recruitment=false){
 const body=new Node('body'),els={};
 for(const id of ['dashboard-summary-headline','dashboard-summary-detail','dashboard-summary-pill','dashboard-period','counts','dashboard-priority-list','dashboard-period-label','dashboard-period-metrics','dashboard-attendance','dashboard-trend','dashboard-trend-legend','dashboard-legacy-hero','dashboard-legacy-goal','dashboard-legacy-distribution']){const n=new Node('div');els[id]=n;body.append(n)}
 for(const p of ['week','day','month']){let b=new Node('button');b.dataset.period=p;els['dashboard-period'].append(b)}
 const doc={getElementById:id=>els[id],createElement:t=>new Node(t),createElementNS:(_,t)=>new Node(t),querySelector:()=>null};
 const window={},sandbox={window,document:doc,Intl,Date,Math,Object,Number,console};vm.runInNewContext(script,sandbox);
 let context={workspace:'qa',user:'r1',role:'recruiter',active:true},mode='ok',calls=[],release,opened=[],available=true;const app='10000000-0000-4000-8000-000000000001',evidence='10000000-0000-4000-8000-000000000002',vacancy='10000000-0000-4000-8000-000000000003',conversation='10000000-0000-4000-8000-000000000004'; let dossierRelease;
 const board=window.cl360Dashboard.mount(()=>context,async(name,args)=>{
  calls.push(name);const w=context.workspace,u=context.user,r=context.role;
  const response=(source,extra)=>({data:{schema_version:1,source,workspace_id:w,recruiter_id:u,as_of:new Date().toISOString(),timezone:'America/Mexico_City',...extra},error:null});
  if(recruitment){
   if(name==='cl360_thay_review_queue')return {data:[{receipt_id:evidence,conversation_id:conversation,vacancy_id:vacancy,state:'complete_review',application_created:false}]};
   if(name==='cl360_thay_registered_queue')return {data:[]};
   if(name==='cl360_dossier_vacancy_profiles')return {data:{source:'dossier_vacancy_profiles_v1',workspace_id:mode==='invalid'?'other':w,recruiter_id:u,profiles:[{vacancy_id:vacancy,revision:0,required_keys:[]}]}};
   if(name==='cl360_dossier_snapshot'){const value={data:{workspace_id:mode==='invalid'?'other':w,application_id:app,vacancyId:vacancy,canReview:true,profileRevision:1,requiredCount:3,humanConfirmedCount:1,outstandingCount:2,documentationComplete:false}};if(mode==='dossierHold')return new Promise(resolve=>dossierRelease=()=>resolve(value));return value;}
  }
  if(name==='cl360_saas_cohort_report'){
   const d=response('canonical_saas_current_assignment_cohort',{scope:r==='supervisor'?'workspace_aggregate':'own_current_assignment',cohort_from:args.p_from,cohort_until_exclusive:args.p_until,
    counts:{applications:2,people:1,contacted_applications:1,contacted_people:1,scheduled_applications:1,scheduled_people:1,attended_applications:1,attended_people:1,hired_stage_applications:0,hired_stage_people:0},
    attendance:{attended_interviews:1,no_show_interviews:1,cancelled_interviews:0},current_inventory:{pending_tasks:2,overdue_tasks:1,open_interviews:0},excluded_missing_creation_evidence:1,effective_contracts:null,verified_ad_cost:null});
   if(mode==='hold')return new Promise(resolve=>release=()=>resolve(d));if(mode==='invalid')d.data.recruiter_id='wrong';return d;
  }
  if(name==='cl360_saas_freelance_portfolio_report')return response('private_freelance_pipeline_recorded_v1',{from_date:args.p_from,until_exclusive:args.p_until,scope_count:22,distinct_people:1,effective_contracts:null,verified_bank_receipts_mxn:null,pipelines:Array.from({length:22},(_,i)=>({code:'QA'+(i+1),vacancy_id:'synthetic-'+i,applications:i===0?1:0,people:i===0?1:0,hired_stage:i===0?1:0,due3:i===0?1:0,verified3:i===0?1:0,due7:i===0?1:0,verified7:i===0?1:0,due15:i===0?1:0,verified15:0,recorded_markers:i===0?1:0,markers_without_amount:i===0?1:0,ambiguous_markers:0,unverified_markers:0,recorded_amount_mxn:null,recorded_entry_mxn:null,recorded_retention_mxn:null}))});
  if(name==='cl360_saas_andy_operational_attention')return response('canonical_saas_operational_attention',{scope:'own_current_assignment',read_only:true,total:1,returned:1,items:[{reason:'OVERDUE_FOLLOWUP',deadline:new Date().toISOString(),...(exact?{application_id:app,evidence_id:evidence,evidence_version:1}:{})}]});
  return {error:{message:'fixture unavailable'}};
 },()=>({vacancies:recruitment?1:0,items:recruitment?[{id:vacancy}]:[]}),exact?{lookup:(id,c)=>id===app&&c.workspace==='qa'&&available?{full_name:'Candidato QA',vacancy_label:'Vacante QA'}:null,list:c=>recruitment&&c.workspace==='qa'?[{id:app,stage:'new'}]:[],openQueue:(area,kind,c)=>{if(!available)return false;opened.push({area,kind,workspace:c.workspace});return true;},open:(id,area,c,vacancyId)=>{if(!available)return false;opened.push({id,area,workspace:c.workspace,...(vacancyId?{vacancyId}:{})});return true;}}:null);
 return {body,board,els,calls,opened,app,vacancy,summary:window.cl360Dashboard.dailySummary,dossierRelease:()=>dossierRelease(),setAvailable:x=>available=x,setContext:x=>context=x,setMode:x=>mode=x,release:()=>release()};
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

test('ANDY priority opens exact authorized candidate follow-up, rejects stale action after tenant switch',async()=>{
 const f=fixture(true);f.board.open();await flush();
 const action=collect(f.body).find(x=>x.tagName==='button'&&x.className?.includes('dashboard-andy-action'));
 assert(action);assert.match(action.textContent,/Candidato QA/);assert.match(action.textContent,/Vacante QA/);
 action.click();assert.deepEqual(f.opened,[{id:f.app,area:'seguimientos',workspace:'qa'}]);
 f.setContext({workspace:'different',user:'r2',role:'recruiter',active:true});f.board.reset();action.click();
 assert.equal(f.opened.length,1);assert.doesNotMatch(f.body.textContent,/Candidato QA/);
});
test('missing current assignment falls back to general agenda/seguimiento, never opens wrong candidate',async()=>{
 const f=fixture(true);f.setAvailable(false);f.board.open();await flush();
 assert(!collect(f.body).some(x=>x.className?.includes('dashboard-andy-action')));
 assert.equal(collect(f.body).find(x=>x.tagName==='a'&&x.textContent.includes('Seguimiento vencido')).href,'#seguimientos');assert.equal(f.opened.length,0);
});
test('revoked candidate action does not navigate and prompts refresh',async()=>{
 const f=fixture(true);f.board.open();await flush();const action=collect(f.body).find(x=>x.className?.includes('dashboard-andy-action'));
 f.setAvailable(false);action.click();assert.equal(f.opened.length,0);assert.equal(action.disabled,true);assert.match(f.body.textContent,/La asignación cambió/);
});

test('THAY pending review and profiles open dedicated queues; exact authorized dossier action',async()=>{
 const f=fixture(true,true);f.board.open();await flush();await flush();
 const nodes=collect(f.body),review=nodes.find(x=>x.tagName==='button'&&x.textContent.includes('Entrevistas THAY por revisar')),profiles=nodes.find(x=>x.tagName==='button'&&x.textContent.includes('Vacantes sin expediente configurado')),dossier=nodes.find(x=>x.className?.includes('dashboard-dossier-action'));
 assert(review&&profiles&&dossier);assert.match(dossier.textContent,/Candidato QA.*2 de 3 requisitos/);review.click();profiles.click();dossier.click();
 assert.deepEqual(f.opened,[{area:'candidatos',kind:'thay',workspace:'qa'},{area:'vacantes',kind:'profiles',workspace:'qa'},{id:f.app,area:'candidatos',workspace:'qa',vacancyId:f.vacancy}]);
 assert.equal(f.calls.filter(x=>x==='cl360_dossier_snapshot').length,1);
});
test('dossier and profile foreign workspace fails closed while agenda remains available',async()=>{
 const f=fixture(true,true);f.setMode('invalid');f.board.open();await flush();await flush();
 assert.match(f.body.textContent,/Vacantes sin expediente configurado: sin verificar/);assert.doesNotMatch(f.body.textContent,/2 de 3 requisitos/);assert.match(f.body.textContent,/Seguimiento vencido/);
});
test('stale async dossier result and old buttons cannot leak after company switch',async()=>{
 const f=fixture(true,true);f.setMode('dossierHold');f.board.open();await flush();const button=collect(f.body).find(x=>x.tagName==='button'&&x.textContent.includes('Entrevistas THAY por revisar'));assert(button);
 f.setContext({workspace:'other',user:'r2',role:'supervisor',active:true});f.board.reset();f.dossierRelease();await flush();button.click();assert.equal(f.opened.length,0);assert.doesNotMatch(f.body.textContent,/2 de 3 requisitos/);
 f.calls.length=0;f.setMode('ok');f.board.open();await flush();assert(!f.calls.includes('cl360_thay_review_queue'));assert(!f.calls.includes('cl360_dossier_snapshot'));
});

test('coherent daily summary ranks what is actually pending, distinguishes unknown from zero',()=>{
 const f=fixture(),s=f.summary;
 assert.equal(s(2,{open_interviews_in_period:0,overdue_followups:0},{last_inbound_threads:0}).headline,'2 postulaciones por contactar.');
 assert.match(s(2,{open_interviews_in_period:1,overdue_followups:3},{last_inbound_threads:4}).headline,/3 seguimientos vencidos/);
 assert.match(s(2,{},null).detail,/consulta/);
 assert.equal(s(0,{open_interviews_in_period:0,overdue_followups:0},{last_inbound_threads:0}).tone,'clear');
 assert.equal(s(0,null,null).tone,'waiting');
 assert.doesNotMatch(s(0,null,null).headline,/Sin pendientes/);
});
test('summary follows canonical personal snapshot and resets on tenant switch',()=>{
 const f=fixture();f.board.setInventory({total:2,counts:{new:2}});assert.match(f.els['dashboard-summary-headline'].textContent,/2 postulaciones por contactar/);
 f.board.setToday({total:2,counts:{new:2}},{overdue_followups:3,open_interviews_in_period:0});assert.match(f.els['dashboard-summary-headline'].textContent,/3 seguimientos vencidos/);
 f.board.reset();assert.doesNotMatch(f.els['dashboard-summary-headline'].textContent,/3 seguimientos/);
 f.board.setInventory({total:0,counts:{}});assert.match(f.els['dashboard-summary-headline'].textContent,/por verificar/);
});
