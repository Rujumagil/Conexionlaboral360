const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const app=fs.readFileSync(path.join(__dirname,'../crm/app.js'),'utf8'),css=fs.readFileSync(path.join(__dirname,'../crm/app.css'),'utf8');
const extract=(start,end)=>{const a=app.indexOf(start),b=app.indexOf(end,a);assert.ok(a>=0&&b>a);return app.slice(a,b);};
const source="const $=id=>document.getElementById(id);let canLoad,user;const WS=\"synthetic-workspace\";\nfunction authScreen(){} function mountPrivateAndy(o){const b=document.createElement(\"button\");b.id=\"andy-private-launch\";b.onclick=()=>window.andyOpened=true;o.root.append(b);} function renderWeeklyWork(o){window.weeklyTab=o.initialTab;window.weeklyPersonal=o.personal;window.weeklyNew=o.initialNew;o.panel.textContent=\"Registro de origen: \"+o.initialRecord?.full_name;}\nconst base={workspace_id:WS,recruiter:\"Astrid Araiza\",recruiter_user_id:\"r1\",zone:\"Zapopan\",source_sheet:\"synthetic\",experience:\"Sí\",viable:\"SI\",hired:\"\",departure:\"\",work_date:\"2026-12-14\",week_start:\"2026-12-14\",imported_at:\"2026-12-14T12:00:00+00:00\",updated_at:\"2026-12-16T15:00:00+00:00\",appointment_at:\"2026-12-15T18:00:00+00:00\",appointment_status:\"pending\",information:\"Seguimiento de ejemplo, datos ficticios.\"};\nconst records=[\n {...base,source_row:2,full_name:\"Persona de ejemplo A\",phone:\"3312345678\",hired:\"SI\",hired_on:\"2026-12-15\",appointment_status:\"attended\"},\n {...base,source_row:3,full_name:\"Persona de ejemplo A\",phone:\"+52 1 3312345678\",week_start:\"2026-12-07\",work_date:\"2026-12-08\",appointment_status:\"no_show\"},\n {...base,source_row:4,full_name:\"Persona de ejemplo A\",phone:\"3312345678\",week_start:\"2026-12-07\",work_date:\"2026-12-08\",appointment_status:\"pending\"},\n {...base,source_row:5,recruiter_user_id:\"r2\",full_name:\"Persona de ejemplo B\",phone:\"3398765432\",viable:\"\",appointment_at:null},\n {...base,source_row:6,full_name:\"Persona de ejemplo C\",phone:\"3311223344\",zone:\"Tlaquepaque\",appointment_at:\"2026-12-18T18:00:00+00:00\"},\n {...base,source_row:7,full_name:\"Persona de ejemplo D\",phone:\"3355667788\",viable:\"NO\",appointment_status:\"cancelled\"}];\nconst links=[];\nwindow.fixture={records,links,failLinks:false};\nconst db={from(table){let source=table===\"cl360_ats_identity_links\"?links:records;let filters=[],update=null,insert=null;const q={select(){return q},eq(k,v){filters.push(x=>x[k]===v);return q},is(k,v){filters.push(x=>(x[k]??null)===v);return q},gte(k,v){filters.push(x=>x[k]!=null&&x[k]>=v);return q},lt(k,v){filters.push(x=>x[k]!=null&&x[k]<v);return q},order(){return q},range(a,b){return Promise.resolve(table===\"cl360_ats_identity_links\"&&window.fixture.failLinks||table===\"cl360_weekly_work_records\"&&window.fixture.failRecords?{error:{message:\"simulated\"}}:{data:source.filter(x=>filters.every(f=>f(x))).slice(a,b+1)})},insert(v){insert=v;return q},update(v){update=v;return q},single(){if(insert){const data={...insert,id:\"l\"+(links.length+1),confirmed_at:new Date().toISOString(),revoked_at:null};links.push(data);return Promise.resolve({data});}const data=source.find(x=>filters.every(f=>f(x)));if(!data)return Promise.resolve({error:{message:\"not found\"}});Object.assign(data,update);return Promise.resolve({data});}};return q;}};\n\n"+extract('function appointmentLocalDay(','function weeklyPhoneKey(')+extract('function recruiterMonthRange(','async function checkAuth(')+"links.push({...pilotIdentityPair(records[0],records[1],WS),id:\"l1\",confirmed_at:\"2026-12-16T12:00:00+00:00\",revoked_at:null},{...pilotIdentityPair(records[1],records[2],WS),id:\"l2\",confirmed_at:\"2026-12-16T13:00:00+00:00\",revoked_at:null});mountTeamPilot({id:\"r1\",email:\"ficticio@example.invalid\"},{display_name:\"Reclutadora 1\"});";
const output=path.resolve('qa-ats-screenshots');fs.mkdirSync(output,{recursive:true});
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 try{for(const size of [{width:1440,height:1000},{width:390,height:844}]){
  const page=await browser.newPage({viewport:size});const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  // Synthetic browser fixture: no production auth, calls or candidate data.
  await page.clock.setFixedTime(new Date("2026-12-16T22:00:00Z"));
  await page.route('**/*',route=>route.request().url().endsWith('logo-oficial.svg')?route.fulfill({contentType:'image/svg+xml',body:fs.readFileSync(path.join(__dirname,'../assets/logo-oficial.svg'),'utf8')}):route.abort());
  await page.setContent('<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><base href="https://fixture.invalid/crm/"><title>QA CL360</title></head><body><div id="auth-screen" class="hide"></div><button id="signout" class="hide" style="display:none">Salir</button><span id="signed" style="display:none"></span><div id="dashboard" class="hide"></div></body></html>');
  await page.addStyleTag({content:css});await page.addScriptTag({content:source});
  await page.locator('.pilot-top-priority').waitFor();
  await page.waitForFunction(()=>document.querySelector('#pilot-month-kpis .month-card:last-child strong')?.textContent==='50%');
  assert.equal(await page.locator('#pilot-month-kpis .month-card').count(),5);
  assert.equal(await page.locator('.pilot-trend-group').count(),5);
  assert.equal(await page.locator('.pilot-situation-row').count(),5);
  await page.getByLabel('Periodo de indicadores').selectOption('week');assert.equal(await page.locator('.pilot-trend-group').count(),7);
  await page.getByLabel('Periodo de indicadores').selectOption('day');assert.equal(await page.locator('.pilot-trend-group').count(),1);
  await page.getByLabel('Periodo de indicadores').selectOption('month');
  assert.equal(await page.locator('#pilot-month-kpis .month-card:last-child strong').textContent(),'50%');
  assert.match(await page.locator('.pilot-kpi-delta').first().textContent(),/vs. anterior/);
  assert.match(await page.locator('.pilot-top-priority').textContent(),/resultado[s]? por confirmar/);
  assert.equal(await page.locator('#pilot-work-center .ats-home-card').count(),0);
  assert.ok(await page.locator('#pilot-work-center .ats-home-item').count()<=3);
  assert.equal(await page.locator('#pilot-work-center .ats-phone').count(),0);
  assert.equal(await page.getByRole('button',{name:'Actualizar',exact:true}).count(),1);
  assert(await page.evaluate(()=>document.querySelector('#pilot-work-center').getBoundingClientRect().top<document.querySelector('#pilot-performance-charts').getBoundingClientRect().top));
  await page.screenshot({path:path.join(output,'executive-'+size.width+'.png')});

  assert.equal(await page.locator('.pilot-agenda-entry').count(),1);
  await page.locator('.pilot-agenda-entry').click();
  await page.getByRole('heading',{name:'Persona de ejemplo C'}).waitFor();
  const nav=size.width<900?page.locator('.pilot-mobile-nav'):page.locator('#cl360-team-pilot .app-sidebar');
  await nav.getByRole('button',{name:'Inicio'}).click();
  await page.getByRole('button',{name:'Abrir calendario'}).click();assert.deepEqual(await page.evaluate(()=>[window.weeklyTab,window.weeklyPersonal]),['agenda',true]);
  assert.equal(await page.locator('#pilot-month-kpis').isVisible(),false);
  await nav.getByRole('button',{name:'Inicio'}).click();
  if(size.width<900){await page.locator('.pilot-mobile-more summary').click();await page.locator('.pilot-more-panel').getByRole('button',{name:'Reportes'}).click();}
  else await nav.getByRole('button',{name:'Reportes'}).click();
  assert.deepEqual(await page.evaluate(()=>[window.weeklyTab,window.weeklyPersonal]),['performance',true]);assert.equal(await page.locator('#pilot-month-kpis').isVisible(),true);
  await nav.getByRole('button',{name:'Inicio'}).click();
  await page.locator('.pilot-top-priority').waitFor();
  await page.locator('.pilot-top-priority').click();await page.waitForFunction(()=>document.querySelectorAll('#pilot-work-center .ats-home-card').length===5);assert.equal(await page.locator('[data-queue=overdue]').getAttribute('aria-pressed'),'true');
  if(size.width<900){assert.equal(await page.locator('.pilot-mobile-nav').isVisible(),true);assert.equal(await page.locator('.pilot-legacy-tabs').isVisible(),false);}

  await page.getByLabel('Responsable del centro de trabajo').selectOption('team');
  await page.locator('#pilot-work-center [data-queue="unreviewed"]').click();
  assert.equal(await page.locator('#pilot-work-center .ats-home-item').count(),1);
  await page.getByLabel('Responsable del centro de trabajo').selectOption('mine');
  assert.equal(await page.locator('#pilot-work-center .ats-home-item').count(),0);
  await page.getByLabel('Responsable del centro de trabajo').selectOption('team');
  assert.equal(await page.locator('#pilot-work-center .ats-home-item').count(),1);
  if(size.width<700){const fit=await page.evaluate(()=>[...document.querySelectorAll('#pilot-work-center .ats-home-card,#pilot-work-center .ats-home-item')].map(e=>({scroll:e.scrollWidth,client:e.clientWidth,right:e.getBoundingClientRect().right})));assert.ok(fit.every(x=>x.scroll<=x.client+1&&x.right<=390),JSON.stringify(fit));}
  await page.screenshot({path:path.join(output,'home-'+size.width+'.png'),fullPage:true});
  await page.locator('#pilot-work-center').getByRole('button',{name:'Abrir expediente'}).click();
  await page.getByRole('heading',{name:'Persona de ejemplo B'}).waitFor();
  await page.getByRole('button',{name:'Volver a candidatos'}).click();
  await page.waitForFunction(()=>!document.querySelector('select[aria-label="Vista de candidatos"]')?.disabled&&document.querySelector('.ats-table tbody tr'));
  assert.equal(await page.locator('.ats-table tbody tr').count(),6);
  const directorio=page.locator('.ats-directory');
  assert.equal(await directorio.locator('.ats-phone').count(),0);
  await directorio.getByRole('button',{name:'Resultado pendiente',exact:true}).click();assert.equal(await directorio.locator('tbody tr').count(),1);
  await directorio.getByRole('button',{name:'Todos',exact:true}).click();assert.equal(await directorio.locator('tbody tr').count(),6);
  await directorio.getByLabel('Orden de candidatos').selectOption('attention');assert.equal(await directorio.locator('tbody tr').first().locator('[data-state=overdue]').count(),1);
  await directorio.getByLabel('Orden de candidatos').selectOption('alpha');
  await directorio.getByRole('searchbox').fill('Persona de ejemplo B');
  await directorio.getByRole('button',{name:'Persona de ejemplo B',exact:true}).click();
  await page.getByRole('dialog').getByRole('heading',{name:'Persona de ejemplo B'}).waitFor();
  assert.equal(await page.getByRole('dialog').locator('.ats-phone').count(),1);
  await page.keyboard.press('Escape');
  assert.equal(await page.getByRole('dialog').count(),0);
  assert.equal(await directorio.getByRole('searchbox').inputValue(),'Persona de ejemplo B');
  assert.equal(await directorio.locator('tbody tr').count(),1);
  assert.equal(await page.evaluate(()=>document.activeElement.textContent),'Persona de ejemplo B');
  await directorio.getByRole('searchbox').fill('');

  if(size.width<700){const fit=await page.evaluate(()=>[...document.querySelectorAll('.ats-directory-list,.ats-table tbody tr,.ats-open')].map(e=>({width:e.clientWidth,scroll:e.scrollWidth,right:e.getBoundingClientRect().right,container:document.querySelector('.ats-directory-list').getBoundingClientRect().right})));assert.ok(fit.every(x=>x.scroll<=x.width+1&&x.right<=x.container+1),JSON.stringify(fit));}
  await page.screenshot({path:path.join(output,'directory-'+size.width+'.png'),fullPage:true});
  await page.getByLabel('Vista de candidatos').selectOption('groups');
  assert.equal(await page.locator('.ats-group-card').count(),4);
  await page.screenshot({path:path.join(output,'groups-'+size.width+'.png'),fullPage:true});
  await page.getByRole('button',{name:'Ver expediente y registros'}).first().click();
  await page.waitForFunction(()=>document.querySelector('#pilot-candidate-dossier')?.textContent.includes('3 registro(s) en este grupo visible'));
  await page.screenshot({path:path.join(output,'dossier-'+size.width+'.png'),fullPage:true});
  await page.getByRole('button',{name:'Revocar vínculo'}).first().click();
  await page.waitForFunction(()=>document.querySelector('#pilot-candidate-dossier')?.textContent.includes('2 registro(s) en este grupo visible')||document.querySelector('#pilot-candidate-dossier')?.textContent.includes('1 registro(s) en este grupo visible'));
  await page.getByRole('button',{name:'Volver a candidatos'}).click();
  await page.waitForFunction(()=>!document.querySelector('select[aria-label="Vista de candidatos"]').disabled);
  await page.getByLabel('Vista de candidatos').selectOption('groups');
  assert.equal(await page.locator('.ats-group-card').count(),5);
  await page.locator('input[type=search]').fill('Persona de ejemplo B');assert.equal(await page.locator('.ats-group-card').count(),1);
  await page.locator('input[type=search]').fill('');await page.evaluate(()=>window.fixture.failLinks=true);await directorio.getByRole('button',{name:'Actualizar',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.ats-viewbar').textContent.includes('Agrupación no disponible'));
  assert.equal(await page.locator('.ats-table tbody tr').count(),6);assert.equal(errors.length,0,errors.join('; '));
  await nav.getByRole('button',{name:'Inicio'}).click();
  await page.getByLabel('Responsable de indicadores').selectOption('mine');
  await nav.getByRole('button',{name:size.width<900?/Candidatos$/i:/Todos los candidatos/i}).click();
  await page.waitForFunction(()=>document.querySelectorAll(".ats-table tbody tr").length===5);
  assert.equal(await page.getByLabel('Filtrar por responsable').inputValue(),'r1');
  assert.equal(await directorio.locator('tbody tr').count(),5);
  assert.equal(await directorio.getByRole('button',{name:'Persona de ejemplo B',exact:true}).count(),0);
  await directorio.getByRole('button',{name:'＋ Nuevo candidato'}).click();
  assert.deepEqual(await page.evaluate(()=>[window.weeklyTab,window.weeklyPersonal,window.weeklyNew]),['people',true,true]);
  await nav.getByRole('button',{name:'Inicio'}).click();
  await page.waitForFunction(()=>document.querySelectorAll('#pilot-performance-charts .pilot-trend-group').length>0);
  await page.evaluate(()=>window.fixture.failRecords=true);
  await page.locator('#pilot-month-kpis').getByRole('button',{name:'Actualizar'}).click();
  await page.getByText('No se pudieron verificar los indicadores.',{exact:false}).waitFor();
  assert.equal(await page.locator('.pilot-trend-group').count(),0);
  assert.equal(await page.locator('.month-card strong').first().textContent(),'—');

  console.log(JSON.stringify({size,checks:'passed',overflow:await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,viewport:innerWidth}))}));
  await page.close();
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
