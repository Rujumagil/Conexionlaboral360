const assert=require('node:assert/strict'),path=require('node:path'),{chromium}=require('playwright-core');
const JS=path.resolve(__dirname,'../saas/recruiter/candidate-workbench.js');
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'/usr/bin/chromium',args:['--no-sandbox']});try{
 for(const width of [320,390,1280]){
 const p=await b.newPage({viewport:{width,height:830}});
 await p.setContent('<section id="candidate-next-action-home" hidden></section><div id="candidate-states"></div><p id="candidate-overview-summary"></p><details id="candidate-filter-details"></details><p id="candidate-priority-status"></p><button id="candidate-register-open"></button><div id="candidate-register-body"></div><input id="person"><p id="candidate-page-info"></p><button id="candidate-prev"></button><button id="candidate-next"></button><div id="results"></div>');
 await p.addScriptTag({path:JS});
 const result=await p.evaluate(async()=>{
 const now='2026-12-31T16:00:00Z',old='2026-12-29T15:00:00Z',boundary='2026-12-30T16:00:00Z',recent='2026-12-31T15:30:00Z',future='2027-01-02T16:00:00Z';
 const inputs=[['old-contact','contacted',old,null,null],['boundary-new','new',boundary,null,null],['recent-eval','evaluation',recent,null,null],['future-task','contacted',old,future,null],['future-interview','interview',old,null,future],['overdue','contacted',recent,old,null],['today','interview',recent,null,now],['closed','closed',old,old,null],['hired','hired',old,null,null],['missing','evaluation',old,null,null],['mismatch','evaluation',old,null,null],['new-recent','new',recent,null,null]];
 const rows=inputs.map(([id,stage,,])=>({id,stage,version:1,updated_at:recent}));
 const data={workspace_id:'ws',recruiter_id:'u',as_of:now,rows:inputs.filter(x=>x[0]!=='missing').map(([id,stage,activity_at,due_at,interview_at])=>({id,stage,activity_at,due_at,interview_at,version:id==='mismatch'?2:1}))};
 let scope={user:'u',workspace:'ws',rows},mode='success',pending;
 const rpc=async name=>name==='cl360_candidate_delivery_quality_queue'?{error:1}:mode==='success'?{data}:mode==='error'?{error:1}:await new Promise(resolve=>pending=resolve);
 let w,visible,opened=0;const redraw=()=>{visible=w.list(scope.rows,scope.rows,'').rows.map(r=>r.id);};
 w=window.cl360CandidateWorkbench.mount(()=>scope,rpc,redraw,()=>opened++);
 await w.load();
 const labels=Object.fromEntries(rows.map(r=>[r.id,w.describe(r)])),first=visible;
 const home=document.getElementById('candidate-next-action-home'),homeText=home.textContent;home.querySelector('button').click();const attention1=visible;document.querySelector('#candidate-next').click();const attention2=visible;
 const overview=document.getElementById('candidate-overview-summary').textContent;
 mode='error';await w.load();const failed=w.describe(rows[0]);
 mode='pending';const late=w.load();scope={user:'other',workspace:'other',rows:[]};w.clear();pending({data});await late;
 return {homeText,opened,hidden:home.hidden,labels,first,attention:[...attention1,...attention2],overview,failed,cleared:document.getElementById('candidate-overview-summary').textContent};
 });
 assert.match(result.homeText,/3 postulaciones sin próxima acción/);assert.equal(result.opened,1);assert.equal(result.hidden,true);
 assert.deepEqual(result.first,['overdue','today','old-contact','boundary-new','new-recent']);
 assert.deepEqual(result.attention,['overdue','today','old-contact','boundary-new','new-recent','recent-eval']);
 assert.equal(result.labels['old-contact'].k,'stale');
 assert.equal(result.labels['boundary-new'].k,'stale');
 assert.equal(result.labels['recent-eval'].k,'gap');
 assert.equal(result.labels['future-task'].k,'open');
 assert.equal(result.labels['future-interview'].k,'open');
 assert.equal(result.labels.closed.k,'done');
 assert.equal(result.labels.hired.k,'done');
 assert.equal(result.labels.missing.verified,false);
 assert.equal(result.labels.mismatch.verified,false);
 assert.match(result.overview,/2 sin acción pendiente \(24 h o más\)/);
 assert.match(result.overview,/1 sin próxima acción/);
 assert.match(result.overview,/2 sin fechas verificadas/);
 assert.equal(result.failed.k,'open');assert.equal(result.failed.verified,false);assert.equal(result.cleared,'');
 console.log(width+'px · prioridades, límite 24h, estados finales, actividad no verificada, aislamiento OK');
 await p.close();
 }
 }finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)});
