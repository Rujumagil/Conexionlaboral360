const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright-core');
const root=path.resolve(__dirname,'..'),WS='50000000-0000-4000-8000-000000000001',OTHER='50000000-0000-4000-8000-000000000002',ACTOR='10000000-0000-4000-8000-000000000001';
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',args:['--no-sandbox']});try{
 fs.mkdirSync('test-results/mobile-pro',{recursive:true});
 const p=await browser.newPage({viewport:{width:390,height:844},timezoneId:'America/Mexico_City',isMobile:true,deviceScaleFactor:2,hasTouch:true});
 await p.route(/^https?:\/\//,r=>r.abort());
 await p.route('https://cdn.jsdelivr.net/**',r=>r.fulfill({status:200,contentType:'application/javascript',body:''}));
 await p.addInitScript(({WS,ACTOR,OTHER})=>{
   const APP1='10000000-0000-4000-8000-000000000011',APP2='10000000-0000-4000-8000-000000000012',F='20000000-0000-4000-8000-000000000011',I='20000000-0000-4000-8000-000000000012';let session={user:{id:ACTOR}};window.qaReads=[];Object.defineProperty(navigator,'standalone',{value:true});
   const vacancies=Array.from({length:22},(_,i)=>({id:'30000000-0000-4000-8000-'+String(i+1).padStart(12,'0'),code:'DEMO-'+String(i+1).padStart(3,'0'),title:['Guardia de seguridad','Monitorista','Operario de producción'][i%3],location:['Guadalajara','Zapopan','Tlaquepaque'][i%3]}));
   const rpc=async(name,a={})=>{qaReads.push({name,a});const ws=a.p_workspace;const active=ws===WS;const basic={workspace_id:ws,recruiter_id:ACTOR};
    const envelope={...basic,schema_version:1,timezone:'America/Mexico_City',as_of:new Date().toISOString()};
    if(name==='cl360_saas_my_workspaces')return{data:[{id:WS,organization:'CL360 Martínez',name:'Demostración',role:'recruiter'},{id:OTHER,organization:'Otra empresa demo',name:'Reclutamiento',role:'recruiter'}]};
    if(name==='cl360_saas_recruiter_snapshot')return{data:{workspace_id:ws,total:active?2:0,applications:active?[{id:APP1,full_name:'Persona de demostración 1',phone:null,vacancy_label:'Guardia de seguridad',stage:'new',version:1},{id:APP2,full_name:'Persona de demostración 2',phone:null,vacancy_label:'Guardia de seguridad',stage:'contacted',version:1}]:[],counts:active?{new:1,contacted:1}:{}}};
    if(name==='cl360_saas_candidate_workbench')return{data:{...envelope,rows:active?[{id:APP1,version:1,stage:'new',due_at:new Date(Date.now()-3600000).toISOString(),interview_at:null,activity_at:null},{id:APP2,version:1,stage:'contacted',due_at:null,interview_at:new Date(Date.now()+3600000).toISOString(),activity_at:null}]:[]}};
    if(name==='cl360_saas_my_vacancies')return{data:active?vacancies:[]};
    if(name==='cl360_saas_my_vacancy_center')return{data:{...basic,source:'assigned_vacancies_linked_apps_v1',can_edit:false,vacancies:active?vacancies.map(v=>({...v,target:2,status:'active',total:0,new_count:0,contacted_count:0,interview_count:0,evaluation_count:0,hired_stage_count:0,closed_count:0,confirmed_hires:0,upcoming_interviews:0})):[],recent_links:[]}};
    if(name==='cl360_saas_recruiter_dashboard_capacity')return{data:{...basic,source:'assigned_capacity_and_verified_last_message_v1',assigned_vacancies:active?22:0,assigned_positions:active?44:0,last_inbound_threads:active?1:0,excluded_test_threads:0}};
    if(name==='cl360_saas_recruiter_kpis'){const d=new Date(a.p_anchor+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+1);return{data:{...basic,source:'saas_recorded_events_v1',anchor:a.p_anchor,period:a.p_period,zone:a.p_zone,start_date:a.p_anchor,end_date_exclusive:d.toISOString().slice(0,10),applications:{applications_created:active?2:0,hires:0},interviews:{scheduled:active?1:0,attended:0,no_show:0},followups:{completed:0},current:{open_interviews_in_period:active?1:0,overdue_followups:active?1:0}}};}
    if(name==='cl360_saas_my_weekly_hire_goal')return{data:{...basic,zone:'America/Mexico_City',source:'saas_recorded_events_v1',week_start:'2026-12-21',week_end_exclusive:'2026-12-28',as_of:new Date().toISOString(),target:active?5:null,confirmed_hires:0,remaining:active?5:null,percent:active?0:null}};
    if(name==='cl360_saas_freelance_portfolio_report')return{data:{...envelope,source:'private_freelance_pipeline_recorded_v1',from_date:a.p_from,until_exclusive:a.p_until,scope_count:active?vacancies.length:0,distinct_people:0,effective_contracts:null,verified_bank_receipts_mxn:null,pipelines:active?vacancies.map(v=>({code:v.code,vacancy_id:v.id,applications:0,people:0,hired_stage:0,due3:0,verified3:0,due7:0,verified7:0,due15:0,verified15:0,recorded_markers:0,markers_without_amount:0,ambiguous_markers:0,unverified_markers:0,recorded_amount_mxn:null,recorded_entry_mxn:null,recorded_retention_mxn:null})):[]}};
    if(name==='cl360_saas_andy_operational_attention')return{data:{...envelope,source:'canonical_saas_operational_attention',scope:'own_current_assignment',read_only:true,total:active?2:0,returned:active?2:0,items:active?[{application_id:APP1,evidence_id:F,evidence_version:1,reason:'OVERDUE_FOLLOWUP',deadline:new Date(Date.now()-3600000).toISOString()},{application_id:APP2,evidence_id:I,evidence_version:1,reason:'UPCOMING_INTERVIEW',deadline:new Date(Date.now()+3600000).toISOString()}]:[]}};
    if(name==='cl360_thay_review_queue')return{data:active?[{receipt_id:'40000000-0000-4000-8000-000000000001',conversation_id:'40000000-0000-4000-8000-000000000002',vacancy_id:vacancies[0].id,state:'complete_review',application_created:false}]:[]};
    if(name==='cl360_thay_registered_queue')return{data:[]};
    if(name==='cl360_thay_portal_readiness')return{data:{eligible_vacancies:active?22:0,actor_ready:active}};
    if(name==='cl360_dossier_vacancy_profiles')return{data:{...basic,source:'dossier_vacancy_profiles_v1',profiles:active?vacancies.map((v,i)=>({vacancy_id:v.id,code:v.code,title:v.title,location:v.location,revision:i===0?1:0,required_keys:i===0?['commute_feasibility']:[],policy_revision:1,suggested_keys:['commute_feasibility'],optional_keys:[]})):[]}};
    if(name==='cl360_dossier_snapshot'){if(!active||a.p_application!==APP1)return{error:{code:'42501'}};return{data:{workspace_id:ws,application_id:APP1,vacancyId:vacancies[0].id,canConfigure:true,canReview:true,profileRevision:1,requiredCount:1,humanConfirmedCount:0,outstandingCount:1,documentationComplete:false,items:[{key:'commute_feasibility',state:'unrecorded',sequence:0,reviewMethod:null,noticeVersion:null}]}};}
    if(name==='cl360_saas_cohort_report')return{data:{...envelope,source:'canonical_saas_current_assignment_cohort',scope:'own_current_assignment',cohort_from:a.p_from,cohort_until_exclusive:a.p_until,counts:{applications:active?2:0,people:active?2:0,contacted_applications:active?1:0,contacted_people:active?1:0,scheduled_applications:active?1:0,scheduled_people:active?1:0,attended_applications:0,attended_people:0,hired_stage_applications:0,hired_stage_people:0},attendance:{attended_interviews:0,no_show_interviews:0,cancelled_interviews:0},current_inventory:{pending_tasks:0,overdue_tasks:0,open_interviews:0},excluded_missing_creation_evidence:0,effective_contracts:null,verified_ad_cost:null}};
    if(name==='cl360_saas_followup_snapshot'){const linked=active&&a.p_application===APP1;return{data:{...envelope,application_id:a.p_application,filter:a.p_filter,page:a.p_page,page_size:200,total:linked?1:0,counts:{pending:linked?1:0,overdue:linked?1:0,completed:0,cancelled:0},followups:linked?[{id:F,application_id:APP1,full_name:'Persona de demostración 1',vacancy_label:'Guardia de seguridad',stage:'new',kind:'call',status:'pending',version:1,due_at:new Date(Date.now()-3600000).toISOString(),overdue:true,note:null}]:[]}};}
    if(name==='cl360_saas_candidate_timeline')return{data:{...envelope,application_id:a.p_application,page:a.p_page,page_size:200,total:0,events:[]}};
    if(name==='cl360_saas_interview_history'){const linked=active&&a.p_application===APP2;return{data:{...envelope,application_id:a.p_application,total:linked?1:0,event_total:0,interviews:linked?[{id:I,version:1,status:'scheduled',mode:'in_person',starts_at:new Date(Date.now()+3600000).toISOString(),ends_at:new Date(Date.now()+7200000).toISOString(),location:'Sede QA'}]:[],events:[]}};}
    if(name==='cl360_saas_messenger_my_inbox')return{data:[]};
    if(name==='cl360_saas_my_conversation_labels')return{data:{...basic,channel:'messenger',labels:[]}};
    return{error:{code:'PGRST202'}};
   };
   window.supabase={createClient:()=>({auth:{onAuthStateChange(){},getSession:async()=>({data:{session}}),getUser:async()=>({data:{user:session.user}}),signOut:async()=>({error:null})},rpc,from:()=>({select(){return this},eq(){return this},maybeSingle:async()=>({data:{role:'manager',status:'active'},error:null})})})};
 },{WS,ACTOR,OTHER});
 await p.goto(pathToFileURL(path.join(root,'saas/recruiter/index.html')).href+'?workspace='+WS+'#inicio');
 await p.getByText('Información autorizada actualizada.').waitFor();
 await p.getByText('0 / 5 contrataciones',{exact:true}).waitFor();
 await p.waitForFunction(()=>document.querySelector('#counts [data-metric=messages] strong').textContent==='1');
 await p.locator('#dashboard-summary-headline').filter({hasText:/1 seguimiento vencido/}).waitFor();
 await p.locator('.dashboard-trend-empty').filter({hasText:'Sin contrataciones registradas'}).waitFor();
 assert.equal(await p.locator('.dashboard-bar-track').count(),0);
 await p.locator('#dashboard-summary-detail').filter({hasText:/1 cita abierta hoy/}).waitFor();
 assert.equal(await p.locator('#dashboard-report-details').evaluate(n=>n.open),false);
 assert.equal(await p.locator('#mobile-more').evaluate(n=>n.open),false);
 assert.deepEqual(await p.locator('.dock-nav>a:visible').evaluateAll(a=>a.map(x=>x.getAttribute('href'))),['#inicio','#candidatos','#conversaciones','#agenda','#vacantes']);assert.equal(await p.locator('.product-top #mobile-more>summary').isVisible(),true);
 for(const w of [320,390,412]){
   await p.setViewportSize({width:w,height:844});
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.equal(await p.locator('.product-top #workspace').count(),1);assert.equal(await p.locator('#inicio .executive-scope').count(),0);assert.equal(await p.locator('#workspace option').count(),2);assert.equal(await p.locator('#workspace').inputValue(),WS);assert.equal(await p.locator('#workspace-profile-company').innerText(),'CL360 Martínez');assert.equal(await p.locator('#workspace-profile-avatar').innerText(),'CM');assert(await p.evaluate(()=>{const el=document.getElementById('workspace'),b=el.getBoundingClientRect();return b.width>=42&&b.height>=42&&document.elementFromPoint(b.left+b.width/2,b.top+b.height/2)===el}));
   assert(await p.evaluate(()=>document.querySelector('.dashboard-attention').getBoundingClientRect().top<document.querySelector('.dashboard-today').getBoundingClientRect().top&&document.querySelector('.dashboard-today').getBoundingClientRect().top<document.querySelector('.dashboard-goal').getBoundingClientRect().top));
   assert(await p.evaluate(()=>document.querySelector('#counts .executive-card').getBoundingClientRect().height<105));
   await p.evaluate(()=>{document.getElementById('status').textContent='Vista de demostración · datos ficticios';window.scrollTo(0,0)});
   await p.screenshot({path:'test-results/mobile-pro/inicio-'+w+'.png',fullPage:false});
 }
 // Check the new layer against the same synthetic, fully working home surface, at desktop and mobile.
 await p.setViewportSize({width:1440,height:1000});await p.locator('.rail-nav').waitFor({state:'visible'});assert.equal(await p.locator('.ops-nav-primary a:visible').count(),5);assert.equal(await p.locator('.ops-nav-secondary a:visible').count(),1);
 await p.waitForFunction(()=>document.querySelector('#inicio .executive-scope #workspace'));
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await p.evaluate(()=>{scrollTo(0,0);document.getElementById('status').textContent='Vista de demostración · datos ficticios'});
 await p.screenshot({path:'test-results/mobile-pro/glass-desktop.png',fullPage:false});
 await p.setViewportSize({width:412,height:844});await p.locator('.product-top #workspace').waitFor({state:'visible'});
 await p.locator('#cl360-andy-launch').click();await p.locator('#cl360-andy-dialog[open]').waitFor();
 await p.screenshot({path:'test-results/mobile-pro/glass-andy.png',fullPage:false});
 await p.getByRole('button',{name:'Cerrar conversación'}).click();
 assert.equal(await p.locator('#cl360-andy-dialog').evaluate(n=>n.open),false);
 await p.evaluate(()=>window.scrollTo(0,document.querySelector('.dashboard-today').getBoundingClientRect().top+window.scrollY-document.querySelector('.product-top').offsetHeight-8));await p.screenshot({path:'test-results/mobile-pro/resumen-412.png',fullPage:false});await p.evaluate(()=>window.scrollTo(0,0));
 await p.locator('.dock-nav>a[href="#candidatos"]').click();
 await p.locator('#candidate-overview-summary').filter({hasText:'1 seguimiento vencido'}).waitFor();
 assert.equal(await p.locator('[data-ops-context=candidatos]').isVisible(),true);assert.equal(await p.locator('[data-ops-context=agenda]').isVisible(),false);await p.locator('#ops-andy-header #cl360-andy-launch').click();await p.locator('#cl360-andy-dialog[open]').waitFor();await p.getByRole('button',{name:'Cerrar conversación'}).click();
 assert.equal(await p.locator('#candidate-filter-details').evaluate(n=>n.open),false);
 assert.equal(await p.locator('#executive-stage').isVisible(),false);assert.equal(await p.locator('.candidate-pager').isVisible(),false);
 for(const w of [320,390,412]){
   await p.setViewportSize({width:w,height:844});await p.evaluate(()=>scrollTo(0,0));
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   assert(await p.evaluate(()=>{const r=document.querySelector('#applications tr[data-application]').getBoundingClientRect();return r.top<innerHeight*.76}));
   await p.screenshot({path:'test-results/mobile-pro/candidatos-'+w+'.png'});
 }
 await p.locator('#candidate-filter-details>summary').click();
 await p.locator('#executive-stage').selectOption('contacted');
 assert.equal(await p.locator('#applications tr[data-application]').count(),1);
 assert.equal(await p.locator('#candidate-filter-label').innerText(),'Filtros · 1');
 await p.locator('#executive-stage').selectOption('');
 await p.locator('#candidate-filter-details>summary').click();
 await p.locator('#search').fill('demostración 1');assert.equal(await p.locator('#applications tr[data-application]').count(),1);
 await p.locator('#search').fill('');
 await p.locator('#applications tr[data-application]').first().getByText('Ver expediente',{exact:true}).click();
 assert.equal(await p.locator('#applications tr[data-application]').first().locator('details').evaluate(n=>n.open),true);
 await p.locator('#applications tr[data-application]').first().getByText('Ver expediente',{exact:true}).click();
 await p.locator('#applications tr[data-application]').first().getByRole('button',{name:'Actividad y seguimiento',exact:true}).click();
 await p.locator('#follow-context').filter({hasText:'Persona de demostración 1'}).waitFor();
 await p.locator('.dock-nav>a[href="#candidatos"]').click();
 await p.setViewportSize({width:1440,height:1000});await p.evaluate(()=>scrollTo(0,0));await p.screenshot({path:'test-results/mobile-pro/candidatos-desktop.png'});assert(await p.evaluate(()=>document.querySelector('.candidate-cartridge').getBoundingClientRect().top<document.querySelector('#thay-common-review').getBoundingClientRect().top));
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await p.setViewportSize({width:412,height:844});await p.locator('.dock-nav>a[href="#inicio"]').click();
 await p.locator('.dock-nav>a[href="#vacantes"]').click();await p.locator('[data-work-area=vacantes]').waitFor();assert.equal(await p.locator('.product-top #workspace').isVisible(),true);
 await p.locator('.dock-nav>a[href="#agenda"]').click();await p.locator('[data-ops-context=agenda] a[href="#seguimientos"]').click();await p.locator('[data-work-area=seguimientos]').waitFor();assert.equal(await p.locator('.dock-nav>a[href="#agenda"][data-ops-parent]').isVisible(),true);
 await p.locator('.dock-nav>a[href="#candidatos"]').click();await p.locator('[data-ops-context=candidatos] a[href="#thay"]').click();await p.locator('[data-work-area=thay]').waitFor();assert.equal(await p.locator('.dock-nav>a[href="#candidatos"][data-ops-parent]').isVisible(),true);
 await p.locator('#mobile-more summary').click();assert(await p.locator('.mobile-more-sheet').isVisible());await p.locator('.mobile-more-sheet a[href="#reportes"]').click();await p.locator('[data-work-area=reportes]').waitFor();assert.equal(await p.locator('.product-top #workspace').isVisible(),true);assert.equal(await p.locator('#mobile-more').evaluate(n=>n.open),false);
 await p.locator('.dock-nav>a[href="#inicio"]').click();await p.locator('[data-work-area=inicio]').waitFor();
 await p.locator('#dashboard-report-details > summary').click();
 await p.getByText(/22 procesos activos autorizados/).waitFor();
 assert.equal(await p.locator('.dashboard-portfolio-row:visible').count(),5);
 assert.match(await p.locator('.dashboard-portfolio-row:visible').first().innerText(),/Guardia de seguridad · Guadalajara/);
 await p.locator('.dashboard-portfolio-paging button').last().click();assert.match(await p.locator('.dashboard-portfolio-paging span').innerText(),/6–10 de 22/);
 assert.equal(await p.locator('.dashboard-portfolio-row:visible').count(),5);
 await p.locator('#dashboard-report-details > summary').click();assert.equal(await p.locator('.dashboard-portfolio-row:visible').count(),0);
 // Each verified dashboard priority opens the exact candidate with an authorized read, not a mutation.
 const openPriority=async(name)=>{
  const details=p.locator('#dashboard-andy-details');if(!await details.evaluate(n=>n.open))await details.locator('summary').click();
  await p.locator('.dashboard-andy-action:not(.dashboard-dossier-action)').filter({hasText:name}).click();
 };
 await openPriority('Persona de demostración 1');await p.locator('#follow-context').filter({hasText:'Persona de demostración 1'}).waitFor();
 await p.locator('#follow-list .follow-card').filter({hasText:'Persona de demostración 1'}).waitFor();
 assert(await p.evaluate(id=>qaReads.some(x=>x.name==='cl360_saas_followup_snapshot'&&x.a.p_application===id),'10000000-0000-4000-8000-000000000011'));
 await p.locator('.dock-nav>a[href="#inicio"]').click();await openPriority('Persona de demostración 2');
 await p.locator('#agenda-interview-host #interview-panel').waitFor();await p.locator('#interview-name').filter({hasText:'Persona de demostración 2'}).waitFor();
 await p.locator('#interview-list .interview-card').filter({hasText:'Sede QA'}).waitFor();
 assert(await p.evaluate(id=>qaReads.some(x=>x.name==='cl360_saas_interview_history'&&x.a.p_application===id),'10000000-0000-4000-8000-000000000012'));
 await p.locator('.dock-nav>a[href="#inicio"]').click();await p.locator('[data-work-area=inicio]').waitFor();

 await p.locator('.dashboard-dossier-action').filter({hasText:'Persona de demostración 1'}).click();
 await p.locator('tr[data-application="10000000-0000-4000-8000-000000000011"] details[open]').waitFor();
 assert.equal(await p.locator('#applications tr[data-application]').count(),1);
 await p.locator('.dock-nav>a[href="#inicio"]').click();
 await p.getByRole('button',{name:/Vacantes sin expediente configurado/}).click();
 await p.locator('.vacancy-dossier-panel[open]').waitFor();
 await p.locator('.dock-nav>a[href="#inicio"]').click();
 await p.getByRole('button',{name:/Entrevistas THAY por revisar/}).click();
 await p.locator('#thay-common-review').getByText('THAY · Postulaciones y revisión').waitFor();
 await p.locator('.dock-nav>a[href="#inicio"]').click();
 await p.evaluate(()=>window.scrollTo(0,0));await p.locator('#mobile-more summary').click();await p.screenshot({path:'test-results/mobile-pro/mas-412.png',fullPage:false});
 await p.keyboard.press('Escape');assert.equal(await p.locator('#mobile-more').evaluate(n=>n.open),false);
 await p.locator('#workspace').selectOption(OTHER);await p.getByText('Información autorizada actualizada.').waitFor();await p.getByText('Meta no configurada',{exact:true}).waitFor();
 assert.equal(await p.locator('#dashboard-report-details').evaluate(n=>n.open),false);
 assert.equal(await p.locator('.dashboard-andy-action').count(),0);await p.locator('#dashboard-summary-headline').filter({hasText:'Sin pendientes en estos indicadores'}).waitFor();
 assert.equal(await p.locator('.dashboard-portfolio-row:visible').count(),0);
 await p.setViewportSize({width:1440,height:900});await p.locator('.rail-nav').waitFor({state:'visible'});await p.waitForFunction(()=>document.querySelector('#dashboard-report-details').open&&document.querySelector('#inicio .executive-scope #workspace'));assert.equal(await p.locator('#dashboard-report-details').evaluate(n=>n.open),true);
 assert.equal(await p.locator('#refresh').isVisible(),true);assert.equal(await p.locator('#inicio .executive-scope #workspace').count(),1);assert.equal(await p.locator('.product-top #workspace').count(),0);assert.equal(await p.locator('#workspace').inputValue(),OTHER);
 await p.setViewportSize({width:390,height:844});await p.locator('.product-top #workspace').waitFor({state:'visible'});assert.equal(await p.locator('.product-top #workspace').isVisible(),true);assert.equal(await p.locator('#workspace').inputValue(),OTHER);assert.equal(await p.locator('#workspace-profile-company').innerText(),'Otra empresa demo');assert.equal(await p.locator('#workspace-profile-avatar').innerText(),'OE');await p.evaluate(()=>scrollTo(0,0));await p.screenshot({path:'test-results/mobile-pro/perfil-390.png'});await p.locator('#mobile-more summary').click();await p.getByRole('button',{name:'Cerrar sesión'}).click();await p.getByRole('button',{name:'Iniciar sesión'}).waitFor();assert.equal(await p.locator('#workspace').isVisible(),false);assert.equal(await p.locator('#workspace option').count(),0);
 assert.equal(await p.evaluate(()=>qaReads.some(x=>/(?:^|_)(set|create|send|command|advance|delete)(?:_|$)/.test(x.name))),false);
 console.log('PASS: 320/390/412px, 5 tabs, More routes, priority order, detailed reports, portfolio pagination, tenant reset, desktop, no mutations.');
 }finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
