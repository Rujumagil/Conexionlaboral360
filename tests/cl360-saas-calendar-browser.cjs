const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
async function routeArea(page,id){
 await page.evaluate(id=>{window.history.pushState(null,'','#'+id);window.dispatchEvent(new PopStateEvent('popstate'));},id);
 await page.locator('[data-work-area="'+id+'"]').waitFor();
}
const {chromium}=require('playwright-core');
(async()=>{const executable=process.env.CHROME_PATH||['/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>fs.existsSync(p));const browser=await chromium.launch({...(executable?{executablePath:executable}:{}),headless:true,args:['--no-sandbox']});try{
const page=await browser.newPage({viewport:{width:1280,height:850},timezoneId:'America/New_York'});
await page.route('https://cdn.jsdelivr.net/**',r=>r.fulfill({status:200,contentType:'application/javascript',body:''}));
await page.addInitScript(()=>{
 const d=new Date();d.setHours(10,0,0,0);
 const row={id:'i1',application_id:'app-a',full_name:'Persona QA <img src=x>',vacancy_label:'Guardia QA',stage:'contacted',status:'confirmed',version:2,mode:'in_person',starts_at:d.toISOString(),ends_at:new Date(d.getTime()+3600000).toISOString()};
 window.calendarCalls=[];window.delayCalendar=false;window.pageFixture=false;window.badScope=false;
 const session={user:{id:'test-user'}};
 window.supabase={createClient:()=>({auth:{onAuthStateChange:()=>{},getSession:async()=>({data:{session}}),signOut:async()=>({error:null})},rpc:async(name,p)=>{
 if(name==='cl360_saas_my_workspaces')return{data:[{id:'a',organization:'A',name:'Equipo',role:'recruiter'},{id:'b',organization:'B',name:'Equipo',role:'recruiter'}]};
 if(name==='cl360_saas_recruiter_snapshot')return{data:{workspace_id:p.p_workspace,total:0,counts:{},applications:[]}}; // calendar not limited to first 200 docket rows
 if(name==='cl360_saas_my_vacancies')return{data:[]};
 if(name==='cl360_saas_interview_calendar'){
  window.calendarCalls.push({...p});if(window.delayCalendar)await new Promise(r=>setTimeout(r,400));
  const matches=p.p_workspace==='a'&&Date.parse(row.starts_at)<Date.parse(p.p_until)&&Date.parse(row.ends_at)>Date.parse(p.p_from);
  const data=window.pageFixture&&matches?{total:201,interviews:p.p_page===1?Array.from({length:200},(_,i)=>({...row,id:'p'+i})): [{...row,id:'p200',full_name:'Página dos QA'}]}:{total:matches?1:0,interviews:matches?[row]:[]};
  return {data:{workspace_id:window.badScope?'wrong':p.p_workspace,from:p.p_from,until:p.p_until,page:p.p_page,page_size:200,...data}};
 }
 if(name==='cl360_saas_interview_history')return{data:{workspace_id:p.p_workspace,application_id:p.p_application,total:1,event_total:0,interviews:[row],events:[]}};
 return{error:true};
 }})};
});
await page.goto(pathToFileURL(path.resolve(__dirname,'../saas/recruiter/index.html')).href);
await routeArea(page,'agenda');
await page.getByRole('button',{name:'Cerrar agenda'}).waitFor();await page.getByRole('button',{name:/Ver entrevista: Persona QA/}).waitFor();
assert.equal(await page.locator('.calendar-day').count(),7);assert.equal(await page.locator('#calendar-grid img').count(),0);await page.locator('#agenda-summary .agenda-overview-grid').waitFor();await page.locator('#calendar-selected-day').waitFor();
const first=await page.evaluate(()=>window.calendarCalls.at(-1));assert.equal(Date.parse(first.p_until)-Date.parse(first.p_from),7*86400000);
fs.mkdirSync('test-results/agenda-executive',{recursive:true});
for(const width of [320,390,412]){
 await page.setViewportSize({width,height:844});await page.evaluate(()=>scrollTo(0,0));
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 assert.equal(await page.locator('.calendar-day-select:visible').count(),7);
 assert.equal(await page.locator('.calendar-day-compact:visible').count(),7);
 assert.equal(await page.locator('.calendar-entry:visible').count(),0);
 assert.equal(await page.locator('.calendar-day[data-empty=false] .calendar-day-compact small').innerText(),'1');
 await page.screenshot({path:'test-results/agenda-executive/week-'+width+'.png'});
}
await page.locator('.calendar-day[data-empty=false] .calendar-day-select').click();
await page.getByRole('button',{name:/Ver entrevista: Persona QA/}).waitFor();
assert.equal(await page.locator('.calendar-day').count(),1);
await page.getByRole('button',{name:'Mes',exact:true}).click();await page.waitForFunction(()=>document.querySelectorAll('.calendar-day').length===42);
assert.equal(await page.locator('.calendar-day-select:visible').count(),42);
await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:'test-results/agenda-executive/month-412.png'});
await page.setViewportSize({width:1280,height:850});await page.getByRole('button',{name:'Semana',exact:true}).click();await page.getByRole('button',{name:/Ver entrevista: Persona QA/}).waitFor();

await page.getByRole('button',{name:'Día',exact:true}).click();await page.waitForFunction(()=>document.querySelectorAll('.calendar-day').length===1);
await page.getByRole('button',{name:'Periodo siguiente'}).click();await page.getByText('Sin entrevistas en el periodo seleccionado.',{exact:true}).waitFor();
await page.getByRole('button',{name:'Hoy',exact:true}).click();await page.getByRole('button',{name:/Ver entrevista: Persona QA/}).waitFor();
await page.getByRole('button',{name:'Mes',exact:true}).click();await page.waitForFunction(()=>document.querySelectorAll('.calendar-day').length===42);
const month=await page.evaluate(()=>window.calendarCalls.at(-1));assert.equal(Date.parse(month.p_until)-Date.parse(month.p_from),42*86400000);
await page.getByRole('button',{name:/Ver entrevista: Persona QA/}).click();await page.locator('#interview-name').getByText('Persona QA <img src=x>',{exact:true}).waitFor();
assert.equal(await page.locator('#interview-name img').count(),0);
await page.getByRole('button',{name:'Cerrar',exact:true}).click();
await page.evaluate(()=>window.pageFixture=true);await page.getByRole('button',{name:'Hoy',exact:true}).click();await page.getByText('Mostrando 200 de 201 entrevistas del periodo.',{exact:false}).waitFor();
await page.getByRole('button',{name:'Página siguiente'}).click();await page.getByRole('button',{name:/Ver entrevista: Página dos QA/}).waitFor();assert.equal(await page.locator('.calendar-entry').count(),1);
await page.evaluate(()=>{window.pageFixture=false;window.badScope=true;});await page.getByRole('button',{name:'Hoy',exact:true}).click();await page.getByText('No se pudo verificar la agenda. No se muestran datos anteriores.',{exact:true}).waitFor();assert.equal(await page.locator('.calendar-entry').count(),0);
await page.evaluate(()=>{window.badScope=false;window.delayCalendar=true;});await page.getByRole('button',{name:'Hoy',exact:true}).click();await page.locator('#workspace').selectOption('b');await page.getByRole('button',{name:'Cerrar agenda'}).waitFor();await page.getByText('Sin entrevistas en el periodo seleccionado.',{exact:true}).waitFor();await page.waitForTimeout(500);
assert.equal(await page.locator('#calendar-body').isVisible(),true);assert.equal(await page.locator('.calendar-entry').count(),0);
await page.setViewportSize({width:390,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.getByRole('button',{name:'Día',exact:true}).click();await page.waitForFunction(()=>document.querySelectorAll('.calendar-day').length===1);
await page.locator('#calendar-date').fill('2027-03-14');
await page.waitForFunction(()=>{const v=window.calendarCalls.at(-1);return v&&new Date(v.p_from).toISOString().startsWith('2027-03-14')&&Date.parse(v.p_until)-Date.parse(v.p_from)===23*3600000;});
await page.waitForFunction(()=>document.querySelectorAll('.calendar-day').length===1);
await page.locator('#calendar-date').fill('2027-11-07');
await page.waitForFunction(()=>{const v=window.calendarCalls.at(-1);return v&&new Date(v.p_from).toISOString().startsWith('2027-11-07')&&Date.parse(v.p_until)-Date.parse(v.p_from)===25*3600000;});
await page.waitForFunction(()=>document.querySelectorAll('.calendar-day').length===1);
if(await page.locator('#mobile-more summary').isVisible()&&!await page.locator('#mobile-more').evaluate(n=>n.open))await page.locator('#mobile-more summary').click();await page.getByRole('button',{name:'Cerrar sesión'}).click();await page.getByRole('button',{name:'Iniciar sesión'}).waitFor();assert.equal(await page.locator('#calendar-body').isVisible(),false);assert.equal(await page.locator('.calendar-day').count(),0);
console.log('PASS: day/week/month, half-open calendar navigation, direct authorized interview history, paging, DST 23/25-hour days, safe text, wrong scope/stale response, mobile, logout (mock RPC)');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});



