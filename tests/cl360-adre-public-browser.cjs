const assert=require("node:assert/strict"),{chromium}=require("playwright"),http=require("node:http"),fs=require("node:fs"),path=require("node:path");
const root=path.resolve(__dirname,".."), types={".html":"text/html",".mjs":"text/javascript",".js":"text/javascript",".css":"text/css",".webp":"image/webp",".svg":"image/svg+xml",".png":"image/png",".woff":"font/woff"};
const server=http.createServer((req,res)=>{try{let p=path.resolve(root,"."+decodeURIComponent(new URL(req.url,"http://localhost").pathname));if(!p.startsWith(root+"/")&&p!==root)throw Error();if(fs.statSync(p).isDirectory())p=path.join(p,"index.html");res.setHeader("Content-Type",types[path.extname(p)]||"application/octet-stream");res.end(fs.readFileSync(p));}catch{res.statusCode=404;res.end("Not found")}});
(async()=>{
await new Promise(r=>server.listen(0,"127.0.0.1",r));const origin="http://127.0.0.1:"+server.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||"/usr/bin/chromium",headless:true,args:["--no-sandbox"]});
try{for(const width of [1440,768,390,320]){
 const page=await browser.newPage({viewport:{width,height:width===320?568:900},reducedMotion:"reduce"});
 const requests=[],errors=[];page.on("request",r=>requests.push({url:r.url(),method:r.method()}));page.on("pageerror",e=>errors.push(e.message));
 await page.route("**/*",r=>r.request().url().startsWith(origin)?r.continue():r.abort());await page.goto(origin);
 const launcher=page.getByRole("button",{name:"Hablar con ADRE, asesora comercial"});
 await launcher.click();const dialog=page.locator("#adre-dialog");assert.ok(await dialog.isVisible());
 assert.match(await dialog.locator(".adre-message").last().innerText(),/Soy ADRE/);
 const box=await dialog.boundingBox();assert.ok(box.x>=0 && box.x+box.width<=width+1 && box.y>=0 && box.height<= (width===320?568:900));
 await dialog.getByRole("button",{name:"¿Qué planes tienen?",exact:true}).click();assert.match(await dialog.locator(".adre-message").last().innerText(),/cotización/);
 if(process.env.QA_DIR&&width===390)await page.screenshot({path:path.join(process.env.QA_DIR,"adre-mobile.png")});
 await dialog.getByRole("button",{name:"Para mi empresa",exact:true}).click();assert.match(await dialog.locator(".adre-message").last().innerText(),/equipo interno/);
 const input=dialog.getByRole("textbox",{name:"Escribe tu duda comercial"});
 await input.fill("¿Puedo conectar WhatsApp?");await dialog.getByRole("button",{name:"Enviar",exact:true}).click();assert.match(await dialog.locator(".adre-message").last().innerText(),/no se ofrece como conexión inmediata/);
 await input.fill("Busco empleo");await input.press("Enter");assert.equal(await dialog.locator(".adre-message").last().getByRole("link",{name:"Ver vacantes"}).getAttribute("href"),"vacantes/");
 await input.fill("<img src=x onerror=alert(1)>");await input.press("Enter");assert.match(await dialog.locator(".adre-message.visitor").last().innerText(),/<img /);assert.equal(await dialog.locator(".adre-message img").count(),0);
 assert.match(await dialog.locator(".adre-message").last().innerText(),/No tengo una respuesta/);
 
 await page.keyboard.press("Escape");assert.equal(await dialog.isVisible(),false);await page.waitForFunction(()=>document.querySelector('#adre-launch').getAttribute('aria-expanded')==='false');
 await launcher.click();await dialog.getByRole("button",{name:"Reiniciar conversación"}).click();assert.equal(await dialog.locator(".adre-message").count(),1);
 await dialog.getByRole("button",{name:"Quiero una demo"}).click();
 assert.equal(await dialog.locator(".adre-message").last().getByRole("link",{name:"Solicitar prueba con Google"}).getAttribute("href"),"saas/alta/");
 await input.fill("Necesito una implementación a medida"); await input.press("Enter");
 const a=dialog.locator(".adre-message").last().getByRole("link",{name:"Solicitar diagnóstico"});await a.click();assert.equal(await dialog.isVisible(),false);
 assert.equal(new URL(page.url()).hash,"#solicitar-demo");
 assert.equal(requests.filter(r=>r.method!=="GET"||!r.url.startsWith(origin)).length,0);
 assert.deepEqual(errors,[]); assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
 await page.close();console.log("ADRE "+width+"px: menú, conversación, privacidad, derivación y cierre OK");
}}finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
