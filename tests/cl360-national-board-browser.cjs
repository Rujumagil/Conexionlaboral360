const assert = require('node:assert/strict');
const {readFile} = require('node:fs/promises');
const {createServer} = require('node:http');
const path = require('node:path');
const {chromium} = require('playwright-core');

const root = path.resolve(__dirname,'..');
const fileTypes = new Map([['.html','text/html'],['.css','text/css'],['.mjs','text/javascript'],['.svg','image/svg+xml']]);
const accepted = new Set(['/vacantes/index.html','/assets/cl360-national-board.css','/assets/cl360-national-board.mjs','/assets/cl360-board-legacy.mjs','/assets/cl360-public-jobs.mjs','/assets/logo-oficial.svg']);
const jobs = [
 ['cima-demo','Coto ficticio A','Terraalta / Miravalle'],['magnolias-demo','Coto ficticio B','San Agustín'],['montero-demo','Coto ficticio C','Cruz Verde'],['sutaj-demo','Servicio ficticio D','Revolución'],['colon-demo','Servicio ficticio E','Colón']
].map(([slug,title,location])=>({slug,title,location,area:'Seguridad',details:['Preferencia mujer'],shift:'24 hrs'}));

(async()=>{
 const server = createServer(async(req,res)=>{
  const u = new URL(req.url,'http://127.0.0.1');
  const p = u.pathname.endsWith('/')?u.pathname+'index.html':u.pathname;
  if (!accepted.has(p)){res.writeHead(404).end();return;}
  try {res.writeHead(200,{'Content-Type':fileTypes.get(path.extname(p))}).end(await readFile(path.join(root,p.slice(1))));}
  catch {res.writeHead(404).end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin = 'http://127.0.0.1:'+server.address().port;
 const url = origin+'/vacantes/';
 let browser;
 try {
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',args:['--no-sandbox']});
  for (const width of [320,390,1280]){
   const ctx=await browser.newContext({viewport:{width,height:844},isMobile:width<720,hasTouch:width<720,permissions:['clipboard-read','clipboard-write']});
   const page=await ctx.newPage();
   let invalidApiQuery;
   await page.route('**/*',async route=>{
    const u=new URL(route.request().url());
    if(u.origin===origin)return route.continue();
    if(u.pathname!=='/rest/v1/cl360_jobs')return route.abort();
    if(u.searchParams.get('select')!=='slug,title,area,location'||u.searchParams.get('status')!=='eq.active')invalidApiQuery=u.search;
    return route.fulfill({json:jobs});
   });
   await page.goto(url+'?utm_source=prueba');
   await page.getByText('5 vacantes disponibles.',{exact:true}).waitFor();
   assert.equal(invalidApiQuery,undefined);
   assert.equal(await page.locator('#job-grid .job').count(),5);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth));
   assert.equal(await page.locator('#job-detail').isVisible(),width>=720);
   await page.getByLabel('¿Qué trabajo buscas?').fill('guardia G&C');
   await page.getByLabel('¿Dónde?').fill('miravalle');
   await page.getByRole('button',{name:'Buscar empleos'}).click();
   await page.getByText('1 vacante disponible.',{exact:true}).waitFor();
   assert.equal(await page.locator('#job-grid .job').count(),1);
   await page.locator('.job-link').click();
   const apply=page.getByRole('link',{name:'Postularme',exact:true});
   await apply.waitFor();
   assert.equal(await apply.getAttribute('href'),'../asistente/?vacante=cima-demo');
   assert(!/Preferencia mujer|24 hrs/.test(await page.locator('#job-detail').innerText()));
   assert.match(page.url(),/utm_source=prueba.*vacante=cima-demo/);
   await page.getByRole('button',{name:'Copiar enlace'}).click();
   await page.getByText('Enlace copiado.',{exact:true}).waitFor();
   assert.match(await page.evaluate(()=>navigator.clipboard.readText()),/\?vacante=cima-demo#vacantes$/);
   if(width<720){
    await page.getByRole('button',{name:'Volver a resultados'}).click();
    await page.locator('.job-link').waitFor();
   }
   await page.getByRole('button',{name:'Limpiar filtros'}).click();
   await page.getByText('5 vacantes disponibles.',{exact:true}).waitFor();
   await page.goto(url+'?vacante=sutaj-demo#vacantes');
   await apply.waitFor();
   assert.equal(await apply.getAttribute('href'),'../asistente/?vacante=sutaj-demo');
   await page.goto(url+'?vacante=no-existe#vacantes');
   await page.getByText('Esa vacante ya no está publicada.',{exact:false}).waitFor();
   assert.equal(await apply.count(),0);
   await page.goto(url+'#contacto');
   await page.getByRole('link',{name:'llama a su equipo de reclutamiento'}).waitFor();
   await ctx.close();
   console.log('PASS buscador, ficha, destino, compartir, vacante retirada y retorno · '+width+' px');
  }
 } finally {await browser?.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
