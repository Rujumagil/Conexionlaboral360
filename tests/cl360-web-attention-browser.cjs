const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright-core');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',args:['--no-sandbox']});
 try{
 for(const width of [320,390,1280]){
  const page=await browser.newPage({viewport:{width,height:844}});
  await page.setContent('<main style="width:100%;max-width:560px"><section id="home" class="web-attention" hidden></section><section id="queue" class="web-attention" hidden></section></main>');
  await page.addStyleTag({path:path.resolve(__dirname,'../saas/recruiter/web-attention.css')});
  await page.addScriptTag({path:path.resolve(__dirname,'../saas/recruiter/web-attention.js')});
  await page.evaluate(()=>{
   window.qa={calls:[],opened:[],context:{user:'qa',workspace:'w1',role:'recruiter',active:true,catalog:[{id:'v1',code:'SPCE-VAC-020',title:'Auxiliar',location:'CDMX'},{id:'v2',code:'CL-CN-CL-103',title:'Limpieza',location:'Zumpango'}]},blocked:false,mfa:'verified'};
   const q=qa, old=new Date(Date.now()-50*3600000).toISOString(),newer=new Date(Date.now()-3600000).toISOString();
   q.rpc=async(name,args)=>{q.calls.push([name,args]);if(name==='cl360_saas_mfa_status')return {data:q.mfa};if(q.blocked)return new Promise(resolve=>{q.release=resolve});return {data:name.includes('eterni')?[{vacancy_id:'v1',pending:1,overdue:0,oldest_at:newer}]:[{vacancy_id:'v2',pending:3,overdue:2,oldest_at:old}]};};
   q.panel=cl360WebAttention.create([document.querySelector('#home'),document.querySelector('#queue')],()=>q.context,q.rpc,id=>q.opened.push(id),()=>{});
   return q.panel.refresh();
  });
  assert.match(await page.locator('#home').innerText(),/4 pendientes · 2 con 24 h o más/);
  assert.equal(await page.locator('#home li').first().getAttribute('data-urgent'),'true');
  await page.locator('#home li button').first().click();
  assert.deepEqual(await page.evaluate(()=>qa.opened),['v2']);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  // Start delayed query then switch tenant / reset; late response must not appear.
  await page.evaluate(()=>{qa.blocked=true;void qa.panel.refresh();});
  await page.waitForFunction(()=>qa.release);
  await page.evaluate(()=>{qa.context={...qa.context,workspace:'w2',role:'supervisor'};qa.panel.reset();qa.release({data:[{vacancy_id:'v2',pending:100,overdue:100,oldest_at:new Date().toISOString()}]});});
  assert(await page.locator('#home').isHidden());
  await page.evaluate(async()=>{qa.blocked=false;qa.context={...qa.context,role:'recruiter'};qa.mfa='legacy_grace';await qa.panel.refresh();});
  assert.match(await page.locator('#home').innerText(),/No se pudo verificar el total/);
  assert(!await page.locator('#home li').count());
  console.log('PASS '+width+'px: priority count, scope, navigation, stale response and MFA denial');
  await page.close();
 }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
