const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),os=require('node:os');
let pw;try{pw=require('playwright-core')}catch{pw=require('playwright')}
const root=path.resolve(__dirname,'..'),prefix='/Conexionlaboral360/';
const type={'.html':'text/html','.css':'text/css','.js':'application/javascript','.webmanifest':'application/manifest+json','.png':'image/png','.svg':'image/svg+xml'};
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost');
 if(url.searchParams.has('simulate-network-loss'))return req.socket.destroy();
 let rel=url.pathname.startsWith(prefix)?url.pathname.slice(prefix.length):url.pathname.slice(1);
 if(rel.endsWith('/'))rel+='index.html';
 const name=path.resolve(root,rel);
 if(!name.startsWith(root+'/')||!fs.existsSync(name)||!fs.statSync(name).isFile())return res.writeHead(404).end();
 res.writeHead(200,{'content-type':type[path.extname(name)]||'text/plain','cache-control':'no-store'});
 res.end(fs.readFileSync(name));
});
async function setupContext(context){
 await context.route('https://**/*',r=>r.fulfill({status:200,contentType:'application/javascript',body:''}));
 await context.addInitScript(()=>{
  window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>{}}})};
 });
 return {context,page:await context.newPage()};
}
async function pageFor(browser,options={}){return setupContext(await browser.newContext({viewport:{width:390,height:844},...options}))}
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 const executable=process.env.CHROME_PATH||['/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>fs.existsSync(p));
 const launch={...(executable?{executablePath:executable}:{}),headless:true,args:['--no-sandbox']};
 const browser=await pw.chromium.launch(launch);
 const profiles=[];
 try{
  for(const base of ['/saas/recruiter/',prefix+'saas/recruiter/']){
   // Incognito contexts are not installable on standard Chrome. Use a clean regular profile.
   const profile=fs.mkdtempSync(path.join(os.tmpdir(),'cl360-pwa-'));profiles.push(profile);
   const {context,page}=await setupContext(await pw.chromium.launchPersistentContext(profile,{...launch,viewport:{width:390,height:844}}));
   await page.goto(origin+base);
   const button=page.getByRole('button',{name:'Instalar app',exact:true});
   await button.waitFor();
   await page.waitForFunction(()=>navigator.serviceWorker.controller!==null);
   const reg=await page.evaluate(async()=>{const reg=await navigator.serviceWorker.ready;return{scope:reg.scope,script:reg.active.scriptURL,caches:await caches.keys()}});
   assert.equal(reg.scope,origin+base);assert.equal(reg.script,origin+base+'sw.js');assert.deepEqual(reg.caches,[]);
   const manifest=await (await page.request.get(origin+base+'manifest.webmanifest')).json();
   assert.equal(manifest.display,'standalone');
   assert.equal(new URL(manifest.start_url,origin+base+'manifest.webmanifest').href,origin+base+'#inicio');
   assert.equal(new URL(manifest.scope,origin+base+'manifest.webmanifest').href,origin+base);
   for(const icon of manifest.icons){
    const r=await page.request.get(new URL(icon.src,origin+base).href);assert.equal(r.status(),200);
    const buf=await r.body();const n=Number(icon.sizes.split('x')[0]);assert.equal(buf.readUInt32BE(16),n);assert.equal(buf.readUInt32BE(20),n);
   }
   const session=await context.newCDPSession(page);
   const actual=await session.send('Page.getAppManifest');assert.equal(actual.url,origin+base+'manifest.webmanifest');assert.equal(actual.errors.length,0);
   const errors=await session.send('Page.getInstallabilityErrors');console.log('Chromium installability:',JSON.stringify(errors));assert.deepEqual(errors.installabilityErrors,[]);
   for(const w of [320,390,768,1440]){await page.setViewportSize({width:w,height:844});assert(await page.evaluate(()=>{const r=document.querySelector('#cl360-install-button').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&document.documentElement.scrollWidth<=innerWidth;}));}
   // Use a fake browser install event for deterministic acceptance, not an OS installation.
   await page.evaluate(()=>{window.qaPromptCalls=0;const e=new Event('beforeinstallprompt',{cancelable:true});e.prompt=async()=>{window.qaPromptCalls++};e.userChoice=Promise.resolve({outcome:'accepted'});window.dispatchEvent(e)});
   await button.click();assert.equal(await page.evaluate(()=>window.qaPromptCalls),1);
   await page.getByText(/Instalación solicitada/).waitFor();
   await page.evaluate(()=>window.dispatchEvent(new Event('appinstalled')));assert.equal(await button.isVisible(),false);
   await page.goto(origin+base+'?simulate-network-loss=1');await page.getByRole('heading',{name:'Sin conexión'}).waitFor({timeout:10000});
   assert.equal(await page.locator('#app').count(),0);assert.deepEqual(await page.evaluate(()=>caches.keys()),[]);
   await context.close();
  }
  // Safari fallback and installed display modes: synthetic platform simulation only.
  const {context,page}=await pageFor(browser,{userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile Safari/604.1'});
  await context.addInitScript(()=>{Object.defineProperty(navigator,'standalone',{configurable:true,value:false});window.addEventListener('beforeinstallprompt',e=>e.stopImmediatePropagation(),true)});
  await page.goto(origin+'/saas/recruiter/');await page.getByRole('button',{name:'Instalar app'}).click();
  await page.getByText(/Safari, toca Compartir/).waitFor();
  await context.close();
  const installed=await pageFor(browser);
  await installed.context.addInitScript(()=>Object.defineProperty(navigator,'standalone',{value:true}));
  await installed.page.goto(origin+'/saas/recruiter/');
  assert.equal(await installed.page.getByRole('button',{name:'Instalar app'}).count(),0);
  await installed.context.close();
  console.log('PASS: manifest, PNGs, Chromium installability, scoped worker, 320–1440, prompt, standalone, iOS help, offline privacy.');
 }finally{await browser.close();server.close();for(const p of profiles)fs.rmSync(p,{recursive:true,force:true})}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
