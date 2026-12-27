const assert=require('node:assert/strict'),{chromium}=require('playwright'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.webp':'image/webp','.svg':'image/svg+xml','.png':'image/png','.woff':'font/woff','.woff2':'font/woff2'};
const server=http.createServer((req,res)=>{try{const u=new URL(req.url,'http://localhost');let p=path.resolve(root,'.'+decodeURIComponent(u.pathname));if(!p.startsWith(root+path.sep)&&p!==root)throw Error();if(fs.statSync(p).isDirectory())p=path.join(p,'index.html');res.setHeader('Content-Type',types[path.extname(p)]||'application/octet-stream');res.end(fs.readFileSync(p));}catch{res.statusCode=404;res.end('not found')}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
try{for(const width of [1440,768,390,320]){const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});const ignored=[];page.on('pageerror',e=>ignored.push(e.message));await page.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());await page.goto(origin+'/');await page.evaluate(()=>document.fonts.ready);
assert.equal(await page.locator('#bolsa').isVisible(),true);
assert.equal(await page.locator('.device-showcase').isVisible(),true);
const mobile=width<=820;
assert.equal(await page.locator('.mobile-controls').isVisible(),mobile);
assert.equal(await page.locator('.desktop-nav').isVisible(),!mobile);
if(mobile){
  const menu=page.locator('.mobile-menu'), toggle=menu.locator('summary'), links=menu.locator('nav');
  const access=page.locator('.site-header').getByRole('link',{name:'Acceso al sistema',exact:true}).filter({visible:true});
  assert.equal(await access.getAttribute('href'),'crm/?elegir=1');
  assert.equal(await links.isVisible(),false);
  const header=await page.locator('.topbar').boundingBox(), brand=await page.locator('.brand').boundingBox(), controls=await page.locator('.mobile-controls').boundingBox();
  assert.ok(header.height<=80 && brand.x+brand.width<=controls.x,'compact header without overlap');
  const circle=await access.boundingBox();assert.ok(circle.width>=44&&circle.height>=44&&Math.abs(circle.width-circle.height)<1);
  await toggle.focus();await page.keyboard.press('Enter');assert.equal(await links.isVisible(),true);
  await page.keyboard.press('Escape');assert.equal(await links.isVisible(),false);assert.equal(await toggle.evaluate(e=>e===document.activeElement),true);
  await toggle.click();await links.getByText('Cómo funciona',{exact:true}).click();assert.equal(await links.isVisible(),false);assert.equal(new URL(page.url()).hash,'#proceso');
  await page.goto(origin+'/');await toggle.click();await page.locator('.brand').click();assert.equal(await links.isVisible(),false);
  await page.goto(origin+'/');await toggle.click();assert.equal(await links.getByText('Buscar empleo').getAttribute('href'),'vacantes/');await toggle.click();
}

assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
assert.equal(await page.evaluate(()=>document.fonts.check('600 16px "CL Inter"')&&document.fonts.check('750 20px "CL Manrope"')),true);
for(const id of ['contenido','flujo','agentes','resultados','prueba','preguntas']){await page.locator('#'+id).scrollIntoViewIfNeeded();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,id);}
assert.deepEqual(ignored,[]);
await page.locator('#portada-puesto').fill('guardia');await page.locator('#portada-ubicacion').fill('Zapopan');await page.locator('#buscador-portada button').click();await page.waitForURL(/\/vacantes\//);const u=new URL(page.url());assert.equal(u.searchParams.get('q'),'guardia');assert.equal(u.searchParams.get('ubicacion'),'Zapopan');assert.equal(u.hash,'#vacantes');await page.goto(origin+'/');
await page.locator('.product-hero figcaption a').click();await page.waitForURL(/\/demo-tableros\//);await page.locator('#heading').waitFor();assert.match(await page.locator('#heading').innerText(),/reclutamiento/i);
await page.goto(origin+'/');assert.equal(await page.locator('#prueba #solicitar-prueba').getAttribute('href'),'saas/alta/');
assert.match(await page.locator('#solicitar-demo').getAttribute('href'),/^https:\/\/proyectocompas\.app\/diagnostico\?/);
await page.locator('#prueba #solicitar-prueba').click();await page.waitForURL(/\/saas\/alta\//);await page.locator('#access-title').waitFor();assert.match(await page.locator('#access-title').innerText(),/Conexión Laboral 360/);
await page.close();console.log('CL360 editorial '+width+'px: dimensiones, fuentes, búsqueda, demo y alta OK');}
const p=await browser.newPage({viewport:{width:1440,height:960},reducedMotion:'reduce'});await p.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());await p.goto(origin+'/');await p.evaluate(()=>document.fonts.ready);if(process.env.QA_DIR){for(const [selector,name] of [['.hero','hero'],['#proceso','proceso'],['#flujo','plataforma'],['#agentes','agentes'],['#resultados','resultados'],['#prueba','piloto']]){const loc=p.locator(selector);await loc.scrollIntoViewIfNeeded();await loc.locator('img').evaluateAll(imgs=>Promise.all(imgs.map(i=>{i.loading='eager';return i.decode().catch(()=>{});})));assert.equal(await loc.locator('img').evaluateAll(imgs=>imgs.every(i=>i.complete&&i.naturalWidth>0)),true,selector);if(selector==='#flujo'){await loc.locator('.section-heading').screenshot({path:path.join(process.env.QA_DIR,'section-'+name+'.png')});}else await loc.screenshot({path:path.join(process.env.QA_DIR,'section-'+name+'.png')});}}await p.close();
}finally{await browser.close();server.close()}})().catch(e=>{console.error(e);process.exitCode=1;server.close()});
