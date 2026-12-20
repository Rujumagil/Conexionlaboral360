const {chromium}=require('playwright-core');
const assert=require('node:assert/strict'),fs=require('node:fs');
const { resolve }=require('node:path');
const directory=resolve(__dirname,'..');
const site='https://cl360-pilot.example.invalid';
const supabase='https://qwxydjotwhniahaovrff.supabase.co';
const fixture=[{slug:'almacen-demo',title:'Almacén de prueba',area:'Operación',location:'Zapopan',shift:'Diurno',details:[]}];
const routes=new Map([['/vacantes/','vacantes/index.html'],['/asistente/','asistente/index.html'],['/assets/cl360-vacancy-attribution.js','assets/cl360-vacancy-attribution.js'],['/assets/logo-oficial.svg','assets/logo-oficial.svg']]);
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
 try{for(const width of [390,1440]){
 const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});
 const requests=[],errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.origin===site&&routes.has(url.pathname)){
    const p=routes.get(url.pathname);return route.fulfill({body:fs.readFileSync(resolve(directory,p)),contentType:p.endsWith('.js')?'application/javascript':p.endsWith('.svg')?'image/svg+xml':'text/html; charset=utf-8'});
   }
   if(url.origin===supabase){
    const hdr={'access-control-allow-origin':site,'access-control-allow-methods':'GET, POST, OPTIONS','access-control-allow-headers':'apikey,content-type'};
    if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:hdr});
    if(url.pathname==='/rest/v1/cl360_jobs')return route.fulfill({json:fixture,headers:hdr});
    if(url.pathname==='/functions/v1/cl360-apply'&&req.method()==='POST'){
      requests.push(req.postDataJSON());return route.fulfill({status:201,json:{ok:true,attributionSaved:true},headers:hdr});
    }
    if(url.pathname==='/functions/v1/cl360-fly-chat'&&req.method()==='GET')return route.fulfill({status:503,json:{},headers:hdr});
   }
   return route.abort();
 });
 await page.goto(site+'/vacantes/?utm_source=meta&utm_medium=cpc&utm_campaign=qa-almacen&gclid=do-not-copy#vacantes');
 await page.locator('#job-grid').getByRole('link',{name:'Hablar con el asistente',exact:true}).click();
 const u=new URL(page.url());assert.equal(u.pathname,'/asistente/');assert.equal(u.searchParams.get('vacante'),'almacen-demo');assert.equal(u.searchParams.get('utm_campaign'),'qa-almacen');assert.equal(u.searchParams.has('gclid'),false);
 const click=(name)=>page.getByRole('button',{name,exact:true}).click({timeout:10000});
 await click('Ver la vacante sin dar datos');
 await click('Quiero postularme');await click('Sí, tengo experiencia');
 await page.getByPlaceholder('Puedes responder con tus propias palabras…').fill('Experiencia de almacén de prueba');
 await click('Enviar respuesta');await click('Me funciona el turno');await click('Continuar');
 await page.locator('#full-name').fill('Persona de prueba');
 await page.locator('#phone').fill('2025550101');
 await click('Continuar');assert.equal(requests.length,0);
 await page.locator('#consent').check();await click('Continuar');assert.equal(requests.length,0);
 await click('Sí, enviar mi postulación');
 await page.getByText(/Tu postulación se registró correctamente/).waitFor();
 assert.equal(requests.length,1);
 const p=requests[0];assert.equal(p.consent,true);assert.equal(p.job,'almacen-demo');assert.equal(p.liveChatConsent,false);
 assert.deepEqual(p.attribution,{utm_source:'meta',utm_medium:'cpc',utm_campaign:'qa-almacen'});
 assert.deepEqual(errors,[]);
 await page.close();console.log(width+' px: landing → vacante → consentimiento → recepción simulada con atribución, sin llamadas reales.');
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
