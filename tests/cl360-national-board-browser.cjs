const assert = require('node:assert/strict');
const {readFile} = require('node:fs/promises');
const {createServer} = require('node:http');
const path = require('node:path');
const {chromium} = require('playwright-core');

const root = path.resolve(__dirname,'..');
const fileTypes = new Map([['.html','text/html'],['.css','text/css'],['.mjs','text/javascript'],['.js','text/javascript'],['.svg','image/svg+xml'],['.webp','image/webp']]);
const accepted = new Set(['/index.html','/asistente/index.html','/assets/funnel.js','/assets/cl360-thay-public.mjs','/vacantes/index.html','/vacantes/eterni/index.html','/vacantes/eterni/postulacion.css','/vacantes/eterni/postulacion.mjs','/vacantes/eterni/guided-interview.mjs','/vacantes/eterni/aviso-preentrevista.html','/vacantes/eterni/dialogo.mjs','/vacantes/eterni/aviso.html','/vacantes/qualtia/entrevista.css','/demo-thay/qualtia/index.html','/demo-thay/qualtia/entrevista.mjs','/assets/cl360-commercial.css','/assets/cl360-national-board.css','/assets/cl360-national-board.mjs','/assets/cl360-mobility.mjs','/assets/cl360-board-conectalen.mjs','/assets/cl360-board-legacy.mjs','/assets/cl360-board-qualtia.mjs','/assets/cl360-board-liverpool.mjs','/assets/cl360-board-eterni-freelance.mjs','/assets/cl360-liverpool-facts.mjs','/assets/cl360-qualtia-facts.mjs','/assets/cl360-public-jobs.mjs','/assets/logo-oficial.svg','/assets/cl360-employers/gc-seguridad-privada.webp']);
const jobs = [
 ['coto-la-cima','Coto ficticio A','Calle privada 1234'],['magnolias-demo','Coto ficticio B','San Agustín'],['montero-demo','Coto ficticio C','Cruz Verde'],['obra-sutaj','Servicio ficticio D','Revolución'],['colon-demo','Servicio ficticio E','Colón']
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
   const ctx=await browser.newContext({viewport:{width,height:844},isMobile:width<720,hasTouch:width<720,reducedMotion:'reduce',permissions:['clipboard-read','clipboard-write']});
   const page=await ctx.newPage();
   let invalidApiQuery,receivedApplication=null,qualtiaVisible=false,qualtiaAccepts=false,liverpoolAccepts=false,freelance=[],webReady=[],webSubmissions=[],salaryQuestions=0,conectalen=[];
   await page.route('**/*',async route=>{
    const u=new URL(route.request().url());
    if(u.origin===origin)return route.continue();
    if(u.pathname==='/functions/v1/cl360-apply'&&route.request().method()==='POST'){
      receivedApplication=route.request().postDataJSON();
      return route.fulfill({json:{ok:true}});
    }
    if(u.pathname==='/rest/v1/rpc/cl360_conectalen_board_listings')return route.fulfill({json:conectalen});
    if(u.pathname==='/rest/v1/rpc/cl360_eterni_freelance_public_listings')return route.fulfill({json:freelance});
    if(u.pathname==='/rest/v1/rpc/cl360_eterni_web_ready')return route.fulfill({json:webReady});
    if(u.pathname==='/functions/v1/cl360-eterni-web-intake'&&route.request().method()==='POST'){
      const body=route.request().postDataJSON();
      if(body.action==='guided_status')return route.fulfill({status:200,json:{ok:true,guided:false}});
      if(body.action==='salary'){salaryQuestions++;assert.equal(body.ref,'ET-067');return route.fulfill({json:{ok:true,answer:'Sueldo de prueba $10,000 variable'}});}
      webSubmissions.push(body);return route.fulfill({status:202,json:{ok:true}});
    }
    if(u.pathname==='/functions/v1/cl360-candidate-tracking'&&route.request().method()==='POST'){webSubmissions.push(route.request().postDataJSON());return route.fulfill({status:202,json:{ok:true,tracking:true}});}
    if(u.pathname==='/rest/v1/rpc/cl360_gc_thay_ready')return route.fulfill({json:true});
    if(u.pathname==='/rest/v1/rpc/cl360_liverpool_intake_ready')return route.fulfill({json:liverpoolAccepts});
    if(u.pathname==='/rest/v1/rpc/cl360_qualtia_board_visible')return route.fulfill({json:qualtiaVisible});
    if(u.pathname==='/rest/v1/rpc/cl360_qualtia_intake_ready')return route.fulfill({json:qualtiaAccepts});
    if(u.pathname!=='/rest/v1/cl360_jobs')return route.abort();
    if(u.searchParams.get('select')!=='slug,title,area'||u.searchParams.get('status')!=='eq.active')invalidApiQuery=u.search;
    return route.fulfill({json:jobs});
   });
   await page.goto(origin+'/');
   const publicSearch=page.getByRole('search',{name:'Buscar vacantes'});
   await publicSearch.getByLabel('Puesto o empresa').fill('guardia');
   await publicSearch.getByLabel('Ciudad o zona').fill('Tlaquepaque Miravalle');
   await publicSearch.getByRole('button',{name:'Buscar vacantes'}).click();
   await page.getByText('1 vacante disponible.',{exact:true}).waitFor();
   assert.equal(await page.getByLabel('¿Qué trabajo buscas?').inputValue(),'guardia');
   assert.equal(await page.getByLabel('¿Dónde?').inputValue(),'Tlaquepaque Miravalle');
   await page.getByRole('button',{name:'Limpiar filtros'}).click();
   await page.getByText('5 vacantes disponibles.',{exact:true}).waitFor();
   assert.equal(new URL(page.url()).searchParams.has('q'),false);
   await page.goto(origin+'/');
   await page.locator('#bolsa').getByRole('link',{name:'Seguridad',exact:true}).click();
   await page.getByText('5 vacantes disponibles.',{exact:true}).waitFor();
   assert.equal(await page.getByLabel('Área',{exact:true}).inputValue(),'Seguridad');
   await page.goto(url+'?utm_source=prueba');
   await page.getByText('5 vacantes disponibles.',{exact:true}).waitFor();
   assert.equal(invalidApiQuery,undefined);
   assert.equal(await page.locator('#job-grid .job').count(),5);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth));
   assert.equal(await page.locator('#job-detail').isVisible(),width>=720);
   assert.equal(await page.getByRole('link',{name:'Postularme',exact:true}).count(),0);
   assert.equal(await page.getByText('Ver detalles',{exact:true}).count(),5);
   assert.equal(await page.locator('header .brand img').getAttribute('src'),'../assets/logo-oficial.svg');
   assert.equal(await page.locator('#job-grid .detail-employer-logo').count(),0);
   await page.getByLabel('¿Qué trabajo buscas?').fill('guardia G&C');
   await page.getByLabel('¿Dónde?').fill('Tlaquepaque Miravalle');
   await page.getByRole('button',{name:'Buscar empleos'}).click();
   await page.getByText('1 vacante disponible.',{exact:true}).waitFor();
   assert.equal(await page.locator('#job-grid .job').count(),1);
   await page.getByText('Ver detalles',{exact:true}).click();
   const apply=page.getByRole('link',{name:'Postularme',exact:true});
   await apply.waitFor();
   for(const name of ['Condiciones','Qué harás','Cómo postularte']){
    await page.getByRole('heading',{name,exact:true}).waitFor();
   }
   const logo=page.locator('#job-detail img.detail-employer-logo');
   await logo.waitFor({state:'visible'});
   assert.equal(await logo.getAttribute('src'),'../assets/cl360-employers/gc-seguridad-privada.webp');
   assert.equal(await logo.getAttribute('alt'),'');
   assert(await logo.evaluate(async image=>{await image.decode();return image.naturalWidth===336&&image.naturalHeight===229;}));
   assert.equal(await apply.getAttribute('href'),'../asistente/?vacante=coto-la-cima&asistente=thay');
   assert(!/Preferencia mujer|24 hrs|1234/.test(await page.locator('#job-detail').innerText()));
   assert.match(await page.locator('#job-detail').innerText(),/San Pedro Tlaquepaque, Jalisco/);
   assert.match(await page.locator('#job-detail').innerText(),/Transporte por confirmar/);
   assert.equal(await page.getByText('Calle privada 1234',{exact:false}).count(),0);
   assert.match(page.url(),/utm_source=prueba.*vacante=coto-la-cima/);
   await page.getByRole('button',{name:'Compartir vacante'}).click();
   await page.getByText('Enlace copiado.',{exact:true}).waitFor();
   assert.match(await page.evaluate(()=>navigator.clipboard.readText()),/\?vacante=coto-la-cima#vacantes$/);
   if(width<720){
    await page.getByRole('button',{name:'Volver a resultados'}).click();
    await page.getByText('Ver detalles',{exact:true}).waitFor();
    assert.equal(await page.getByLabel('¿Dónde?').inputValue(),'Tlaquepaque Miravalle');
    assert.equal(await page.locator('#job-grid .job').count(),1);
   }
   await page.getByRole('button',{name:'Limpiar filtros'}).click();
   await page.getByText('5 vacantes disponibles.',{exact:true}).waitFor();
   await page.goto(url+'?vacante=obra-sutaj#vacantes');
   await apply.waitFor();
   assert.equal(await apply.getAttribute('href'),'../asistente/?vacante=obra-sutaj&asistente=thay');
   await page.goto(url+'?vacante=no-existe#vacantes');
   await page.getByText('Esa vacante ya no está publicada.',{exact:false}).waitFor();
   assert.equal(await apply.count(),0);
   await page.goto(url+'#contacto');
   await page.getByRole('link',{name:'llama a su equipo de reclutamiento'}).waitFor();
   qualtiaVisible=true;
   await page.goto(url+'?vacante=qualtia-operario-produccion#vacantes');
   await page.getByRole('heading',{name:'Postulaciones en preparación',exact:true}).waitFor();
   assert.match(await page.locator('#job-detail').innerText(),/San Nicolás de los Garza, Nuevo León/);
   assert.match(await page.locator('#job-detail').innerText(),/Reclutamiento gestionado por Eterni/);
   assert.equal(await apply.count(),0);
   assert.equal(await page.locator('#job-detail a[href^="tel:"]').count(),0);
    const demo=page.getByRole('link',{name:'Probar entrevista de THAY',exact:true});
    assert.equal(await demo.count(),1);
    assert.equal(await demo.getAttribute('href'),'../demo-thay/qualtia/');
    if(width===1280){
    await page.goto(origin+'/demo-thay/qualtia/index.html');
    await page.getByRole('heading',{name:'Entrevista de muestra con THAY',exact:true}).waitFor();
    await page.getByRole('button',{name:'Necesito revisar el traslado',exact:true}).click();
    await page.getByRole('button',{name:'Aún no tengo experiencia',exact:true}).click();
    await page.getByRole('button',{name:'Necesito confirmar el horario',exact:true}).click();
    await page.getByText('Resumen de muestra para Eterni',{exact:true}).waitFor();
    await page.getByText('Revisión humana por Eterni',{exact:true}).waitFor();
    assert.equal(await page.locator('form,input,textarea').count(),0);
    assert.match((await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content')), /connect-src 'none'/);
    }
    await page.goto(url+'?vacante=qualtia-operario-produccion#vacantes');
    await page.getByRole('heading',{name:'Postulaciones en preparación',exact:true}).waitFor();
   qualtiaAccepts=true;
   await page.reload();
   const vor=page.getByRole('link',{name:'Postularme',exact:true});
   await vor.waitFor();
   assert.equal(await vor.getAttribute('href'),'./qualtia/');
   await page.locator('#job-detail .candidate-pay').getByText(/\$2,730 MXN semanales antes de impuestos/).waitFor();
   await page.locator('#job-detail').getByText(/Escolaridad mínima: primaria/).waitFor();
   assert.match(await page.locator('#job-detail').innerText(),/El equipo de Eterni revisará/);
   qualtiaAccepts=false;
   liverpoolAccepts=true;
   await page.goto(url+'?vacante=liverpool-ayudante-chofer#vacantes');
   await page.locator('#job-detail .detail-employer').getByText(/San Pedro Tlaquepaque, Jalisco/).waitFor();
   const lvp=page.locator('#job-detail').getByRole('link',{name:'Postularme',exact:true});
   assert.equal(await lvp.getAttribute('href'),'./liverpool/');
   assert.match(await page.locator('#job-detail').innerText(),/10,400 MXN/);
   liverpoolAccepts=false;
   await page.reload();
   await page.getByText('Esa vacante ya no está publicada. Puedes explorar otras opciones.',{exact:true}).waitFor();
   qualtiaVisible={unsafe:"private content"};
   await page.goto(url+'?vacante=qualtia-operario-produccion#vacantes');
   await page.getByText('Esa vacante ya no está publicada.',{exact:false}).waitFor();
   assert.equal(await page.locator('#job-grid .job').count(),5);
   freelance=[{ref:'ET-067',openings:19,contact_ready:true},{ref:'ET-024',openings:1,contact_ready:true},{ref:'ET-999',openings:1,contact_ready:true}];
   await page.goto(url+'?vacante=eterni-vac-067#vacantes');
   const freelanceDetail=page.locator('#job-detail');
   await freelanceDetail.getByRole('heading',{name:'Operador de quinta rueda',exact:true}).waitFor();
   assert.match(await freelanceDetail.innerText(),/ET-067 · 19 plazas disponibles/);
   assert(!/\$|GRIP|Selene/.test(await freelanceDetail.innerText()));assert.match(await freelanceDetail.innerText(),/Sueldo[\s\S]*Por confirmar con reclutamiento/i);
   assert.equal(await freelanceDetail.getByRole('link',{name:'Consultar por Messenger'}).getAttribute('href'),'https://m.me/1265671229952551');
   assert.equal(await freelanceDetail.getByRole('link',{name:'Postularme',exact:true}).count(),0);
   assert.equal(await page.locator('[data-slug="eterni-vac-999"]').count(),0);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth));
   webReady=['ET-067'];await page.reload();
   const webApply=freelanceDetail.getByRole('link',{name:'Postularme',exact:true});await webApply.waitFor();
   assert.equal(await webApply.getAttribute('href'),'./eterni/?vacante=ET-067');
   assert.equal(await freelanceDetail.getByRole('link',{name:'Consultar por Messenger'}).count(),1);
   assert.match(await freelanceDetail.innerText(),/CLab360/);assert(!/Reclutamiento Eterni|gestionado por Eterni/.test(await freelanceDetail.innerText()));
   await webApply.click();await page.getByText('La entrevista está disponible.',{exact:true}).waitFor();assert.equal(await page.locator('#guided-pilot').isVisible(),false);
   const details=page.locator('#vacancy-details');
   assert.equal(await details.evaluate(el=>el.open),width>=900);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth));
   assert(await page.locator('#thay-chat').evaluate(el=>el.getBoundingClientRect().top<innerHeight*0.58));
   assert(await page.locator('#options button').first().evaluate(el=>el.getBoundingClientRect().height>=44));
   if(width<900)await details.locator('summary').click();
   const readiness=await page.locator('#job-description').innerText();assert.match(readiness,/CV.*entrevista presencial/);assert.match(readiness,/no recibe ni almacena archivos/);assert.equal(await page.locator('input[type=file]').count(),0);
   if(width<900)await details.locator('summary').click();
   assert.equal(await page.locator('#progress-bar').getAttribute('max'),'7');
   assert.equal(await page.locator('#progress-bar').evaluate(el=>el.value),1);
   assert.equal(await page.locator('#contact').isVisible(),false);assert.equal(salaryQuestions,0);
   await page.locator('#answer').fill('¿Cuál es el sueldo?');await page.getByRole('button',{name:'Responder',exact:true}).click();
   await page.getByText('Sueldo de prueba $10,000 variable',{exact:false}).waitFor();assert.equal(salaryQuestions,1);
   assert.equal(await page.locator('#progress').innerText(),'Pregunta 1 de 7');
   for(let q=0;q<7;q++){await page.locator('#options button').nth(q===1||q===5||q===6?1:0).click();}
   await page.locator('#consent-panel').waitFor();assert.equal(await page.locator('#progress-bar').evaluate(el=>el.value),7);assert.equal(await page.locator('#contact').isVisible(),false);assert.equal(webSubmissions.length,0);
   await page.locator('#consent').check();await page.getByLabel('Nombre y apellido').fill('Persona Ficticia');await page.getByLabel('Teléfono de contacto en México').fill('5550100010');
   await page.getByRole('button',{name:'Enviar postulación',exact:true}).click();await page.getByText('Postulación recibida por CLab360.',{exact:true}).waitFor();
   assert.equal(webSubmissions.length,1);assert.equal(webSubmissions[0].ref,'ET-067');assert.equal(webSubmissions[0].consent,true);
   assert.equal(webSubmissions[0].screening.documentacion,'revisar');assert.equal(webSubmissions[0].screening.cv,'preparar');assert.equal(webSubmissions[0].screening.experiencia,'no');assert(!('workspace' in webSubmissions[0]));
   webReady=[];await page.goto(url+'?vacante=eterni-vac-067#vacantes');
   freelance=[{ref:'ET-067',openings:19,contact_ready:false}];
   await page.reload();await freelanceDetail.getByRole('heading',{name:'Postulaciones en preparación'}).waitFor();
   assert.equal(await freelanceDetail.getByRole('link',{name:'Consultar por Messenger'}).count(),0);
   freelance=[];
   if(width===1280){
    await page.goto(url+'?vacante=coto-la-cima#vacantes');
    await apply.click();
    await page.getByText(/Elegiste Coto ficticio A en Miravalle/).waitFor();
    assert.equal(await page.getByText('Calle privada 1234',{exact:false}).count(),0);
    assert.equal(await page.getByText('24 hrs',{exact:false}).count(),0);
    await page.getByLabel('Tu mensaje').fill('¿Cuál es el sueldo?');
    await page.getByRole('button',{name:'Enviar',exact:true}).click();
    await page.getByText(/No tengo ese dato confirmado para Coto ficticio A/).waitFor();
    await page.getByRole('button',{name:'Empezar preentrevista',exact:true}).click();
    await page.getByRole('button',{name:'Aún no',exact:true}).click();
    await page.getByPlaceholder('Puedes responder con tus propias palabras…').fill('Candidato ficticio de prueba');
    await page.getByRole('button',{name:'Enviar respuesta',exact:true}).click();
    await page.getByRole('button',{name:'Necesito revisarlo',exact:true}).click();
    await page.getByPlaceholder('Ej. Zapopan, Tlaquepaque, Centro…').fill('Miravalle');
    await page.getByRole('button',{name:'Continuar',exact:true}).click();
    await page.getByRole('button',{name:'Sí, autorizo el contacto',exact:true}).waitFor();
    assert.equal(await page.getByRole('textbox',{name:'Tu nombre',exact:true}).count(),0);
    assert.equal(await page.locator('#phone').count(),0);
    await page.getByRole('button',{name:'Sí, autorizo el contacto',exact:true}).click();
    await page.getByRole('textbox',{name:'Tu nombre',exact:true}).fill('Persona Ficticia');
    await page.getByRole('button',{name:'Continuar',exact:true}).click();
    await page.getByLabel('Tu teléfono o WhatsApp').waitFor();
    assert.equal(await page.getByLabel('Tu nombre completo').inputValue(),'Persona Ficticia');
    assert.equal(await page.locator('#consent,#live-chat-consent,#history-consent').count(),0);
    assert.equal(await page.locator('#fly-consent-wrap').isVisible(),false);
    assert.equal(await page.locator('#fly-consent').isChecked(),false);
    assert.equal(receivedApplication,null);
    await page.getByLabel('Tu teléfono o WhatsApp').fill('0000000000');
    await page.locator('#intake-form').getByRole('button',{name:'Continuar',exact:true}).click();
    await page.getByRole('button',{name:'Sí, enviar mi postulación',exact:true}).click();
    assert.equal(await page.getByText('Candidato ficticio de prueba',{exact:false}).count(),0);
    assert.equal(await page.getByText('0000000000',{exact:false}).count(),0);
    await page.getByText(/Recibimos tu postulación para Coto ficticio A/).waitFor();
    assert.equal(await page.locator('#messages .bubble').count(),1);
    assert.equal(await page.locator('#question-form').isVisible(),false);
    assert.equal(receivedApplication.job,'coto-la-cima');
    assert.equal(receivedApplication.consent,true);
    assert.equal(receivedApplication.liveChatConsent,false);
    assert.equal(receivedApplication.historyConsent,false);
    assert.equal(receivedApplication.flyConsent,false);
    assert.equal(receivedApplication.flySessionId,null);
    assert.deepEqual(receivedApplication.transcript,[]);
    await page.goto(origin+'/asistente/?vacante=obra-sutaj&asistente=thay');
    await page.getByText(/Elegiste Servicio ficticio D en Revolución/).waitFor();
    assert.equal(await page.getByText(/Coto ficticio A/).count(),0);
    await page.goto(origin+'/asistente/?vacante=no-existe&asistente=thay');
    await page.getByText(/No puedo confirmar que esa vacante siga disponible/).waitFor();
    assert.equal(await page.getByRole('button',{name:'Empezar preentrevista'}).count(),0);
    assert.equal(await page.locator('#phone').count(),0);
    console.log('PASS THAY: dos fichas exactas, pago no inventado, teléfono tras consentimiento, sin envío');
   }
   conectalen=[{ref:'CL-101',title:'Chofer QA',location:'Naucalpan, Estado de México',area:'Logística',shift:'Consultar turno',requirements:'Licencia vigente',duties:'Distribuir mercancía',contact_ready:true}];
   await page.goto(url+'?vacante=cl360-vac-101#vacantes');
   const cnDetail=page.locator('#job-detail');
   await cnDetail.getByRole('heading',{name:'Chofer QA',exact:true}).waitFor();
   await cnDetail.getByRole('heading',{name:'Consultar con reclutamiento',exact:true}).waitFor();
   assert.equal(await cnDetail.getByRole('link',{name:'Consultar por Messenger'}).getAttribute('href'),'https://m.me/1265671229952551');
   assert.equal(await cnDetail.getByRole('link',{name:'Postularme',exact:true}).count(),0);
   assert(!/plazas disponibles|Calle privada|commission/.test(await cnDetail.innerText()));
   assert(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth));
   conectalen=[];await page.reload();await page.getByText('Esa vacante ya no está publicada.',{exact:false}).waitFor();
   await ctx.close();
   console.log('PASS buscador, ficha, destino, compartir, vacante retirada y retorno · '+width+' px');
  }
 } finally {await browser?.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
