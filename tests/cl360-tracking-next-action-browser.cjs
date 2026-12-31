const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),{chromium}=require('playwright-core');
const root=path.resolve(__dirname,'..'),token='a'.repeat(64),invalid='b'.repeat(64);
const endpoint='https://qwxydjotwhniahaovrff.supabase.co/functions/v1/cl360-candidate-tracking';
const stages={received:'Espera la revisión',review:'Revisa tu teléfono',contacted:'Continúa por el canal acordado',interview:'Confirma la cita',evaluation:'Espera la resolución',hired:'Confirma tu incorporación',closed:'Explora otras oportunidades'};
const server=http.createServer((req,res)=>{let p=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);if(!p.startsWith(root+path.sep)){res.writeHead(403).end();return;}if(fs.existsSync(p)&&fs.statSync(p).isDirectory())p=path.join(p,'index.html');if(!fs.existsSync(p)){res.writeHead(404).end();return;}res.writeHead(200,{'Content-Type':p.endsWith('.mjs')?'application/javascript':p.endsWith('.css')?'text/css':p.endsWith('.svg')?'image/svg+xml':'text/html'}).end(fs.readFileSync(p));});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port+'/vacantes/mis-postulaciones/';const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
try{for(const width of [320,390,1280]){const page=await browser.newPage({viewport:{width,height:850}});let current='received',mode='ok',release,requests=0;
 await page.route('**/functions/v1/cl360-candidate-tracking',async r=>{
  if(r.request().method()==='OPTIONS'){return r.fulfill({status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'POST,OPTIONS','Access-Control-Allow-Headers':'apikey,content-type'}});}
  assert.equal(r.request().url(),endpoint);assert.equal(r.request().method(),'POST');assert.deepEqual(r.request().postDataJSON(),{action:'status',token:mode==='404'?invalid:token});requests++;
  if(mode==='late')await new Promise(resolve=>release=resolve);
  const status=mode==='404'?404:mode==='429'?429:mode==='error'?503:200;
  return r.fulfill({status,headers:{'Access-Control-Allow-Origin':'*'},contentType:'application/json',body:JSON.stringify(status===200?{ok:true,ref:'QA-TEST',status:current,expiresAt:'2099-01-01T12:00:00Z'}:{ok:false})});
 });
 await page.goto(base+'#'+token);await page.locator('#result-title').waitFor();assert.equal(page.url(),base);
 for(const [state,next] of Object.entries(stages)){current=state;if(state!=='received')await page.locator('#refresh').click();await page.waitForFunction(s=>document.querySelector('#result').dataset.stage===s,state);assert.equal(await page.locator('#action-title').textContent(),next);assert.equal(await page.locator('#other-jobs').isVisible(),state==='closed');assert.match(await page.locator('#checked-at').textContent(),/centro de México/);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);}
 assert.equal(await page.evaluate(()=>localStorage.length===0&&sessionStorage.length===0),true);
 mode='error';await page.locator('#refresh').click();await page.locator('#retry').waitFor();assert.equal(await page.locator('#result').isVisible(),false);assert.equal(await page.locator('#description').textContent(),'');assert.equal(await page.locator('#code').inputValue(),'');
 mode='ok';current='interview';await page.locator('#retry').click();await page.locator('#result-title').waitFor();assert.equal(await page.locator('#action-title').textContent(),stages.interview);
 mode='late';const n=requests;await page.locator('#refresh').click();await page.waitForFunction(()=>document.querySelector('#cancel').offsetWidth>0);for(let x=0;x<30&&!release;x++)await new Promise(r=>setTimeout(r,20));assert.ok(release);await page.locator('#cancel').click();release();await page.waitForTimeout(180);assert.equal(requests,n+1);assert.equal(await page.locator('#result').isVisible(),false);assert.equal(await page.locator('#action-title').textContent(),'');
 mode='404';await page.locator('#code').fill(base+'#'+invalid);await page.locator('#check').click();await page.getByText(/No encontramos una postulación disponible/).waitFor();assert.equal(await page.locator('#lookup-actions').isVisible(),false);
 mode='429';await page.locator('#code').fill(token);await page.locator('#check').click();await page.getByText(/Demasiadas consultas/).waitFor();assert.equal(await page.locator('#retry').isVisible(),false);
 const before=requests;await page.locator('#code').fill('https://example.com/vacantes/mis-postulaciones/#'+token);await page.locator('#check').click();await page.getByText('Verifica el enlace o código privado.').waitFor();assert.equal(requests,before);
 assert.equal(await page.locator('#result').isVisible(),false);assert.equal(await page.evaluate(()=>localStorage.length===0&&sessionStorage.length===0&&!location.hash),true);
 console.log(width+' px: 7 etapas, reintento, cancelación tardía, 404/429, URL y privacidad OK');await page.close();
 }}finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exit(1)});
