const assert=require('node:assert/strict');
const {readFile}=require('node:fs/promises');
const {createServer}=require('node:http');
const path=require('node:path');
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'..');
const source=(ref,title,location,area)=>({ref,title,location,area,shift:'Horario por confirmar',requirements:'Primaria concluida',duties:'Actividades de prueba',contact_ready:true});
const fixtures=[
 source('CL-103','Auxiliar de limpieza','Zumpango, Estado de México','Servicios'),
 source('CL-104','Preparador','Zumpango, Estado de México','Almacén'),
 source('CL-108','Auxiliar de servicios','Zumpango, Estado de México','Servicios'),
 source('CL-101','Chofer','Naucalpan, Estado de México','Logística'),
 source('CL-113','Auxiliar general','Guadalajara, Jalisco','Servicios'),
 source('CL-999','Privada no publicada','Zumpango, Estado de México','Servicios')
];
(async()=>{
 const server=createServer(async(req,res)=>{
  const u=new URL(req.url,'http://127.0.0.1'), rel=u.pathname.endsWith('/')?u.pathname+'index.html':u.pathname;
  if(!/^\/(assets|vacantes)\/[a-zA-Z0-9_./-]+$/.test(rel)||rel.includes('..'))return res.writeHead(404).end();
  const type={'.html':'text/html','.css':'text/css','.mjs':'text/javascript','.svg':'image/svg+xml','.webp':'image/webp'}[path.extname(rel)];
  if(!type)return res.writeHead(404).end();
  try{res.writeHead(200,{'Content-Type':type}).end(await readFile(path.join(root,rel)));}catch{res.writeHead(404).end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port;
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',args:['--no-sandbox']});
  for(const width of [320,390,1280]){
   const ctx=await browser.newContext({viewport:{width,height:844},isMobile:width<720,hasTouch:width<720});
   const page=await ctx.newPage();let sends=0;
   await page.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url());
    if(u.origin===origin)return route.continue();
    if(u.pathname.includes('/functions/')){
     if(req.postDataJSON()?.action==='guided_status')return route.fulfill({json:{ok:true,guided:false}});
     sends++;return route.abort();
    }
    const json=u.pathname.endsWith('/cl360_conectalen_board_listings')?fixtures:u.pathname.endsWith('/cl360_conectalen_web_ready')?fixtures.slice(0,5).map(f=>f.ref):
     u.pathname.endsWith('/cl360_eterni_freelance_public_listings')?[{ref:'ET-062',openings:2,contact_ready:true}]:
     u.pathname.endsWith('/cl360_eterni_web_ready')?['ET-062']:u.pathname.endsWith('/cl360_gc_thay_ready')?true:[];
    return route.fulfill({json});
   });
   await page.goto(origin+'/vacantes/');
   await page.getByText('6 vacantes disponibles.',{exact:true}).waitFor();
   assert.equal(await page.locator('[data-slug="cl360-vac-999"]').count(),0);
   await page.getByRole('button',{name:'Zumpango · 3',exact:true}).click();
   await page.getByText('3 vacantes disponibles.',{exact:true}).waitFor();
   assert.equal(await page.getByLabel('¿Dónde?').inputValue(),'Zumpango');
   await page.locator('[data-slug="cl360-vac-103"]').click();
   await page.getByRole('heading',{name:'Otras vacantes que puedes explorar'}).waitFor();
   assert.deepEqual(await page.locator('.related-job strong').allTextContents(),['Auxiliar de servicios','Preparador','Auxiliar general']);
   assert.equal(await page.locator('.related-job small').last().innerText(),'Misma área · revisa ubicación');
   assert(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth));
   await page.locator('.related-job').first().click();
   await page.getByRole('heading',{name:'Auxiliar de servicios',level:2}).waitFor();
   await page.goBack();
   await page.getByRole('heading',{name:'Auxiliar de limpieza',level:2}).waitFor();
   await page.getByRole('link',{name:'Postularme con THAY',exact:true}).click();
   await page.getByRole('button',{name:'Necesito revisar el traslado',exact:true}).waitFor();
   await page.getByRole('button',{name:'Necesito revisar el traslado',exact:true}).click();
   await page.getByRole('link',{name:'Explorar otras vacantes'}).click();
   await page.getByRole('heading',{name:'Alternativas para Auxiliar de limpieza'}).waitFor();
   assert.equal(await page.locator('#job-grid .job').count(),3);
   assert.equal(await page.locator('[data-slug="cl360-vac-103"]').count(),0);
   assert.equal(new URL(page.url()).search,'?similar=cl360-vac-103');
   await page.getByRole('button',{name:'Ver todas las vacantes',exact:true}).click();
   await page.getByText('6 vacantes disponibles.',{exact:true}).waitFor();
   await page.getByLabel('¿Qué trabajo buscas?').fill('limpieza');
   await page.getByLabel('¿Dónde?').fill('Tijuana');
   await page.getByRole('button',{name:'Buscar empleos'}).click();
   await page.getByText('0 vacantes disponibles.',{exact:true}).waitFor();
   await page.getByRole('button',{name:'Quitar ubicación · 1',exact:true}).click();
   await page.getByText('1 vacante disponible.',{exact:true}).waitFor();
   assert.equal(await page.getByLabel('¿Qué trabajo buscas?').inputValue(),'limpieza');
   await page.goto(origin+'/vacantes/?similar=cl360-vac-999');
   await page.getByText('No podemos confirmar la vacante original.',{exact:false}).waitFor();
   assert.equal(await page.locator('#job-grid .job').count(),6);
   await page.goto(origin+'/vacantes/eterni/?vacante=ET-062');
   await page.getByRole('button',{name:'Necesito revisar el traslado',exact:true}).click();
   assert.equal(await page.getByRole('link',{name:'Explorar otras vacantes'}).getAttribute('href'),'../?similar=eterni-vac-062#vacantes');
   assert.equal(sends,0);
   console.log('PASS '+width+'px · búsqueda, alternativas, regreso, ajuste de filtro, vacante privada excluida, THAY sin envíos');
   await ctx.close();
  }
 }finally{await browser?.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1;});
