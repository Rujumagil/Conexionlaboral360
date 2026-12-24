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
 window.kpiCalls=[];window.kpiDelay=false;window.kpiBad=false;const session={user:{id:'uid'}};
 window.supabase={createClient:()=>({auth:{onAuthStateChange:()=>{},getSession:async()=>({data:{session}}),signOut:async()=>({error:null})},rpc:async(name,p)=>{
 if(name==='cl360_saas_my_workspaces')return{data:[{id:'a',organization:'A',name:'Equipo',role:'recruiter'},{id:'b',organization:'B',name:'Equipo',role:'recruiter'}]};
 if(name==='cl360_saas_recruiter_snapshot')return{data:{workspace_id:p.p_workspace,total:0,counts:{},applications:[]}};
 if(name==='cl360_saas_my_vacancies')return{data:[]};
 if(name==='cl360_saas_recruiter_kpis'){
 window.kpiCalls.push({...p});const ws=p.p_workspace,anchor=p.p_anchor,period=p.p_period,zone=p.p_zone;const [y,m,d]=anchor.split('-').map(Number);const a=new Date(y,m-1,d),start=period==='month'?new Date(y,m-1,1):period==='week'?new Date(y,m-1,d-(a.getDay()+6)%7):a,end=period==='month'?new Date(y,m,1):new Date(start.getFullYear(),start.getMonth(),start.getDate()+(period==='week'?7:1));const key=x=>[x.getFullYear(),String(x.getMonth()+1).padStart(2,'0'),String(x.getDate()).padStart(2,'0')].join('-');
 if(window.kpiDelay)await new Promise(r=>setTimeout(r,400));const yes=ws==='a';
 return {data:{workspace_id:window.kpiBad?'wrong':ws,recruiter_id:'uid',anchor,period,zone,source:'saas_recorded_events_v1',start_date:key(start),end_date_exclusive:key(end),from:start.toISOString(),until:end.toISOString(),as_of:new Date().toISOString(),applications:{applications_created:yes?8:0,hires:yes?2:0},interviews:{scheduled:yes?5:0,rescheduled:1,confirmed:1,attended:yes?3:0,no_show:yes?1:0,cancelled:1},followups:{completed:7,cancelled:0},current:{open_interviews_in_period:4,pending_followups:5,overdue_followups:2},attendance_rate:yes?75:null}};
 }
 return {error:true};}})};
});
await page.goto(pathToFileURL(path.resolve(__dirname,'../saas/recruiter/index.html')).href);
await routeArea(page,'reportes');
await page.getByRole('button',{name:'Abrir indicadores'}).click();await page.getByText('75%',{exact:true}).waitFor();
assert.equal(await page.locator('#kpi-results article').count(),11);assert.equal(await page.locator('#kpi-current article').count(),3);
await page.locator('#kpi-period').selectOption('day');await page.locator('#kpi-date').fill('2025-03-09');await page.locator('#kpi-date').dispatchEvent('change');await page.getByText('75%',{exact:true}).waitFor();assert.match(await page.locator('#kpi-status').textContent(),/9 mar/);
await page.locator('#kpi-period').selectOption('week');await page.getByText('75%',{exact:true}).waitFor();assert.match(await page.locator('#kpi-status').textContent(),/3 mar/);
await page.evaluate(()=>window.kpiBad=true);await page.getByRole('button',{name:'Actualizar indicadores'}).click();await page.getByText('No se pudo verificar el acceso o los indicadores.',{exact:false}).waitFor();assert.equal(await page.locator('#kpi-results article').count(),0);
await page.evaluate(()=>{window.kpiBad=false;window.kpiDelay=true});await page.getByRole('button',{name:'Actualizar indicadores'}).click();await page.locator('#workspace').selectOption('b');await page.waitForTimeout(500);assert.equal(await page.locator('#kpi-body').isVisible(),false);assert.equal(await page.locator('#kpi-results article').count(),0);
await page.getByRole('button',{name:'Abrir indicadores'}).click();await page.getByText('Sin resultados',{exact:true}).waitFor();assert.equal(await page.getByText('75%',{exact:true}).count(),0);
await page.setViewportSize({width:390,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
if(await page.locator('#mobile-more summary').isVisible()&&!await page.locator('#mobile-more').evaluate(n=>n.open))await page.locator('#mobile-more summary').click();await page.getByRole('button',{name:'Cerrar sesión'}).click();await page.getByRole('button',{name:'Iniciar sesión'}).waitFor();assert.equal(await page.locator('#kpi-body').isVisible(),false);assert.equal(await page.locator('#kpi-results article').count(),0);
console.log('PASS: KPI period controls, DST, historical versus current totals, null rate, foreign/stale responses, mobile and logout (mock RPC)');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});

