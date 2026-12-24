const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright-core');
const root=path.resolve(__dirname,'..'),WS='50000000-0000-4000-8000-000000000001',OTHER='50000000-0000-4000-8000-000000000002',ACTOR='10000000-0000-4000-8000-000000000001';
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',args:['--no-sandbox']});try{
 fs.mkdirSync('test-results/mobile-vacancies',{recursive:true});
 const p=await browser.newPage({viewport:{width:390,height:844},timezoneId:'America/Mexico_City',isMobile:true,deviceScaleFactor:2,hasTouch:true});
 await p.route(/^https?:\/\//,r=>r.abort());
 await p.route('https://cdn.jsdelivr.net/**',r=>r.fulfill({status:200,contentType:'application/javascript',body:''}));
 await p.addInitScript(({WS,ACTOR,OTHER})=>{
   let session={user:{id:ACTOR}};window.qaReads=[];Object.defineProperty(navigator,'standalone',{value:true});
   const records=Array.from({length:33},(_,i)=>({id:'30000000-0000-4000-8000-'+String(i+1).padStart(12,'0'),code:'DEMO-'+String(i+1).padStart(3,'0'),title:['Auxiliar contable · L–V 8–18','Auxiliar técnico · L–S 11–20','Guardia de seguridad · 12x12','Monitorista · 12x12','Operario de producción','Operador de quinta rueda','Operador de ruta · Vigencia por confirmar'][i%7],location:['Linda Vista, CDMX','Benito Juárez, CDMX','Guadalajara, Jalisco','Santa Fe, CDMX','San Nicolás, Nuevo León','Tultitlán, Estado de México','Tlalnepantla, Estado de México'][i%7],status:i>=31?'closed':'active'}));const vacancies=records.filter(v=>v.status==='active');window.qaFailVacancy=false;
   const rpc=async(name,a={})=>{qaReads.push({name,a});const ws=a.p_workspace;const active=ws===WS;const basic={workspace_id:ws,recruiter_id:ACTOR};
    const envelope={...basic,schema_version:1,timezone:'America/Mexico_City',as_of:new Date().toISOString()};
    if(name==='cl360_saas_my_workspaces')return{data:[{id:WS,organization:'CL360 · Demo',name:'Reclutamiento',role:'recruiter'},{id:OTHER,organization:'Otra empresa demo',name:'Reclutamiento',role:'recruiter'}]};
    if(name==='cl360_saas_recruiter_snapshot')return{data:{workspace_id:ws,total:active?2:0,applications:active?[{id:'a1',full_name:'Persona de demostración 1',phone:null,vacancy_label:'Guardia de seguridad',stage:'new',version:1},{id:'a2',full_name:'Persona de demostración 2',phone:null,vacancy_label:'Guardia de seguridad',stage:'contacted',version:1}]:[],counts:active?{new:1,contacted:1}:{}}};
    if(name==='cl360_saas_my_vacancies')return{data:active?vacancies:[]};
    if(name==='cl360_saas_my_vacancy_center'){if(window.qaFailVacancy)return{error:{code:'42501'}};return{data:{...basic,source:'assigned_vacancies_linked_apps_v1',can_edit:false,vacancies:active?records.map((v,i)=>({...v,target:i===5?19:1,total:i<2?1:0,new_count:i<2?1:0,contacted_count:0,interview_count:0,evaluation_count:0,hired_stage_count:0,closed_count:0,confirmed_hires:0,upcoming_interviews:0})):[],recent_links:[]}};}
    if(name==='cl360_saas_recruiter_dashboard_capacity')return{data:{...basic,source:'assigned_capacity_and_verified_last_message_v1',assigned_vacancies:active?31:0,assigned_positions:active?49:0,last_inbound_threads:active?1:0,excluded_test_threads:0}};
    if(name==='cl360_saas_recruiter_kpis'){const d=new Date(a.p_anchor+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+1);return{data:{...basic,source:'saas_recorded_events_v1',anchor:a.p_anchor,period:a.p_period,zone:a.p_zone,start_date:a.p_anchor,end_date_exclusive:d.toISOString().slice(0,10),applications:{applications_created:active?2:0,hires:0},interviews:{scheduled:active?1:0,attended:0,no_show:0},followups:{completed:0},current:{open_interviews_in_period:active?1:0,overdue_followups:active?1:0}}};}
    if(name==='cl360_saas_my_weekly_hire_goal')return{data:{...basic,zone:'America/Mexico_City',source:'saas_recorded_events_v1',week_start:'2026-12-21',week_end_exclusive:'2026-12-28',as_of:new Date().toISOString(),target:active?5:null,confirmed_hires:0,remaining:active?5:null,percent:active?0:null}};
    if(name==='cl360_saas_freelance_portfolio_report')return{data:{...envelope,source:'private_freelance_pipeline_recorded_v1',from_date:a.p_from,until_exclusive:a.p_until,scope_count:active?vacancies.length:0,distinct_people:0,effective_contracts:null,verified_bank_receipts_mxn:null,pipelines:active?vacancies.map(v=>({code:v.code,vacancy_id:v.id,applications:0,people:0,hired_stage:0,due3:0,verified3:0,due7:0,verified7:0,due15:0,verified15:0,recorded_markers:0,markers_without_amount:0,ambiguous_markers:0,unverified_markers:0,recorded_amount_mxn:null,recorded_entry_mxn:null,recorded_retention_mxn:null})):[]}};
    if(name==='cl360_saas_andy_operational_attention')return{data:{...envelope,source:'canonical_saas_operational_attention',scope:'own_current_assignment',read_only:true,total:0,returned:0,items:[]}};
    if(name==='cl360_saas_cohort_report')return{data:{...envelope,source:'canonical_saas_current_assignment_cohort',scope:'own_current_assignment',cohort_from:a.p_from,cohort_until_exclusive:a.p_until,counts:{applications:active?2:0,people:active?2:0,contacted_applications:active?1:0,contacted_people:active?1:0,scheduled_applications:active?1:0,scheduled_people:active?1:0,attended_applications:0,attended_people:0,hired_stage_applications:0,hired_stage_people:0},attendance:{attended_interviews:0,no_show_interviews:0,cancelled_interviews:0},current_inventory:{pending_tasks:0,overdue_tasks:0,open_interviews:0},excluded_missing_creation_evidence:0,effective_contracts:null,verified_ad_cost:null}};
    if(name==='cl360_saas_messenger_my_inbox')return{data:[]};
    if(name==='cl360_saas_my_conversation_labels')return{data:{...basic,channel:'messenger',labels:[]}};
    return{error:{code:'PGRST202'}};
   };
   window.supabase={createClient:()=>({auth:{onAuthStateChange(){},getSession:async()=>({data:{session}}),getUser:async()=>({data:{user:session.user}}),signOut:async()=>({error:null})},rpc,from:()=>({select(){return this},eq(){return this},maybeSingle:async()=>({data:{role:'manager',status:'active'},error:null})})})};
 },{WS,ACTOR,OTHER});

 await p.goto(pathToFileURL(path.join(root,'saas/recruiter/index.html')).href+'?workspace='+WS+'#vacantes');
 await p.getByText('Información autorizada actualizada.').waitFor();
 await p.locator('#vacancy-center-filters').waitFor();
 await p.getByText('1–5 de 33',{exact:true}).waitFor();
 assert.equal(await p.locator('#workbench-vacancies-list .vacancy-card:visible').count(),5);
 assert.equal(await p.locator('#workbench-vacancies-list .vacancy-card').count(),33);
 assert.equal(await p.locator('#vacancy-center-summary').getByText('31',{exact:true}).count(),1);
 assert.equal(await p.locator('#vacancy-center-summary').getByText('2',{exact:true}).count(),2);
 assert.equal(await p.locator('.vacancy-summary-more').evaluate(e=>e.open),false);
 await p.locator('.vacancy-summary-more summary').click();assert(await p.getByText('Cerradas asignadas',{exact:true}).isVisible());await p.locator('.vacancy-summary-more summary').click();
 assert.match(await p.locator('#vacancy-state-chips button[aria-pressed=true]').innerText(),/Todas\s+33/);
 for(const w of [320,390,412]){
   await p.setViewportSize({width:w,height:844});
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   await p.evaluate(()=>{document.getElementById('status').textContent='Vista de demostración · datos ficticios';window.scrollTo(0,0)});
   await p.screenshot({path:'test-results/mobile-vacancies/inicio-'+w+'.png',fullPage:false});
 }
 await p.evaluate(()=>window.scrollTo(0,document.getElementById('workbench-vacancies-list').getBoundingClientRect().top+scrollY-document.querySelector('.product-top').offsetHeight-8));await p.screenshot({path:'test-results/mobile-vacancies/tarjetas-412.png'});await p.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));await p.screenshot({path:'test-results/mobile-vacancies/paginas-412.png'});
 await p.locator('.vacancy-disclosure:visible').first().locator('summary').click();
 await p.locator('.vacancy-disclosure[open] .vacancy-card-actions').waitFor();
 assert.equal(await p.locator('.vacancy-disclosure[open] .vacancy-card-actions a').count(),3);
 assert.equal(await p.getByRole('button',{name:'Editar vacante',exact:true}).count(),0);
 await p.evaluate(()=>window.scrollTo(0,document.querySelector('.vacancy-disclosure[open]').getBoundingClientRect().top+scrollY-document.querySelector('.product-top').offsetHeight-8));await p.screenshot({path:'test-results/mobile-vacancies/detalle-412.png'});
 await p.locator('#vacancy-page-next').click();
 assert.equal(await p.locator('#vacancy-page-info').innerText(),'6–10 de 33');
 assert.equal(await p.locator('#workbench-vacancies-list .vacancy-card:visible').count(),5);
 assert.match(await p.locator('.vacancy-state.review:visible').first().innerText(),/Activa · revisar/);
 // Exact canonical staffing link reveals a card on another page without changing tenant or filters.
 await p.evaluate(()=>document.querySelector('#workbench-vacancies-list .vacancy-card:nth-child(23)').dispatchEvent(new Event('cl360:vacancy-reveal',{bubbles:true})));
 assert.equal(await p.locator('#vacancy-page-info').innerText(),'21–25 de 33');
 assert(await p.locator('#workbench-vacancies-list .vacancy-card:nth-child(23)').isVisible());
 // Filter controls reset the page and never change the assigned counts.
 await p.locator('[data-vacancy-state=closed]').click();
 assert.equal(await p.locator('#workbench-vacancies-list .vacancy-card:visible').count(),2);
 assert.equal(await p.locator('#vacancy-center-paging').isVisible(),false);
 assert.equal(await p.locator('#vacancy-center-summary').getByText('31',{exact:true}).count(),1);
 await p.locator('[data-vacancy-state=active]').click();
 assert.equal(await p.locator('#vacancy-page-info').innerText(),'1–5 de 31');
 await p.locator('#vacancy-center-search').fill('BENITO JUAREZ');
 assert.equal(await p.locator('#workbench-vacancies-list .vacancy-card:visible').count(),5);
 assert.equal(await p.locator('#vacancy-center-paging').isVisible(),false);
 await p.locator('#vacancy-center-search').fill('no existe');
 await p.getByText('No hay vacantes que coincidan con estos filtros.').waitFor();
 await p.locator('#vacancy-center-search').fill('');
 await p.locator('[data-vacancy-state=all]').click();
 // Desktop keeps unpaginated presentation and original select.
 await p.setViewportSize({width:1440,height:900});
 assert.equal(await p.locator('#workbench-vacancies-list .vacancy-card:visible').count(),33);
 assert(await p.locator('#vacancy-center-status').isVisible());
 assert.equal(await p.locator('#vacancy-state-chips').isVisible(),false);
 await p.setViewportSize({width:390,height:844});
 assert.equal(await p.locator('#workbench-vacancies-list .vacancy-card:visible').count(),5);
 // Authorized catalog fallback must not keep stale metrics or claim unverified results.
 await p.evaluate(()=>window.qaFailVacancy=true);
 await p.locator('#mobile-more summary').click();await p.locator('[data-mobile-action=refresh]').click();
 await p.getByText(/No se pudo verificar el detalle de resultados/).waitFor();
 assert.equal(await p.locator('#workbench-vacancies-list .vacancy-card:visible').count(),5);
 assert.equal(await p.getByText('Detalle de plazas y resultados pendiente de verificar.',{exact:true}).count(),31);
 assert.equal(await p.locator('#vacancy-center-summary').getByText('Sin datos',{exact:true}).count(),3);
 await p.locator('#workspace').selectOption(OTHER);await p.getByText('Información autorizada actualizada.').waitFor();
 assert.equal(await p.locator('#workbench-vacancies-list .vacancy-card:visible').count(),0);
 assert.equal(await p.locator('#vacancy-center-paging').isVisible(),false);
 assert.equal(await p.evaluate(()=>qaReads.some(x=>/(?:^|_)(set|create|send|command|advance|delete)(?:_|$)/.test(x.name))),false);
 console.log('PASS: 31 active + 2 closed, search, chips, 5/page, exact staffing reveal, detail/actions, 320/390/412 and desktop, fallback, no mutations or cross-workspace carry.');
 }finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
