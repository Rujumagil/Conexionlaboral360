// Browser smoke of real security page; synthetic responses, no network Supabase.
const fs=require('node:fs'),assert=require('node:assert/strict');
let chromium;try{({chromium}=require('playwright-core'));}catch{({chromium}=require('playwright'));}
const origin='https://cl360-security.fixture';
const clientMock=(mode)=>`(()=>{let state=${JSON.stringify(mode)},actor='00000000-0000-4000-8000-000000000001',factor={id:'00000000-0000-4000-8000-000000000002',factor_type:'totp',status:'unverified'},enrolls=0,verified=false;window.supabase={createClient(){return{auth:{async getUser(){return{data:{user:{id:actor}}}},onAuthStateChange(){},mfa:{async listFactors(){return{data:{all:state==='challenge'||verified?[{...factor,status:'verified'}]:enrolls?[factor]:[]}}},async enroll(){enrolls++;window.enrolls=enrolls;return{data:{type:'totp',id:factor.id,totp:{secret:'ABCDEFGHIJKLMNOP',qr_code:'<svg xmlns="http://www.w3.org/2000/svg"><script>window.qrCompromised=true</script></svg>'}}}},async challengeAndVerify({code}){if(code!=='123456')return{error:{message:'synthetic wrong'}};verified=true;state='verified';return{data:{}}}}},async rpc(name){if(name==='cl360_saas_mfa_status')return{data:state};if(name==='cl360_saas_mfa_rollout_state')return{data:'enrollment'};if(name==='cl360_saas_confirm_mfa'){window.confirmed=true;return{data:true};}if(name==='cl360_saas_legacy_access_summary')return{error:{message:'not Dirección'}};throw Error(name);}}}}})();`;
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});try{
 for(const mode of ['legacy_grace','enroll','challenge','denied']){
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.route('**/*',async route=>{const u=new URL(route.request().url());if(u.hostname==='cdn.jsdelivr.net')return route.fulfill({contentType:'application/javascript',body:clientMock(mode)});
   if(u.origin!==origin)return route.abort();const name=u.pathname==='/'||u.pathname==='/saas/security/'?'index.html':u.pathname.split('/').at(-1);
   if(!['index.html','security.js','security.css'].includes(name))return route.fulfill({status:404,body:'fixture'});
   await route.fulfill({body:fs.readFileSync('saas/security/'+name),contentType:name.endsWith('.js')?'application/javascript':name.endsWith('.css')?'text/css':'text/html'});
  });
  await page.goto(origin+'/saas/security/');
  if(mode==='denied'){await page.locator('#login').waitFor();assert.equal(await page.locator('#verify').isVisible(),false);await page.close();continue;}
  if(mode==='legacy_grace'||mode==='enroll'){
   await page.locator('#enrollment').waitFor();assert.equal(await page.locator('#grace-return').isVisible(),mode==='legacy_grace');assert.equal(await page.locator('#enroll').isEnabled(),false);
   await page.locator('#understood').check();await page.locator('#enroll').click();await page.locator('#setup').waitFor();
   assert.equal(await page.locator('#qr').isVisible(),false,'unsafe synthetic SVG is not displayed');
   await page.locator('#reveal').click();assert.equal(await page.locator('#manual').inputValue(),'ABCDEFGHIJKLMNOP');
  }else await page.locator('#verify').waitFor();
  await page.locator('#code').fill('987654');await page.locator('#submit').click();await page.waitForFunction(()=>document.getElementById('status').textContent.includes('Código no confirmado'));
  assert.equal(await page.locator('#protected').isVisible(),false);
  await page.locator('#code').fill('123456');await page.locator('#submit').click();await page.locator('#protected').waitFor();
  assert.equal(await page.evaluate(()=>window.confirmed),true);assert.match(await page.locator('#protected-note').textContent(),/siguiente etapa/);assert.equal(await page.locator('#audit').isVisible(),false);assert.equal(await page.locator('#manual').inputValue(),'');
  assert.equal(await page.evaluate(()=>window.qrCompromised),undefined);await page.close();
 }
 console.log('CL360 security browser: legacy grace, new MFA, challenge, wrong code, hostile QR, manual key, denied PASS');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
