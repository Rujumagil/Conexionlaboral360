const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {createServer}=require('node:http');
const {readFile}=require('node:fs/promises');
const {resolve,extname,join}=require('node:path');
const root=resolve(__dirname,'..');
const A='10000000-0000-4000-8000-000000000001',B='10000000-0000-4000-8000-000000000002',ACT='20000000-0000-4000-8000-000000000001',REC='20000000-0000-4000-8000-000000000002',CON='30000000-0000-4000-8000-000000000001';
const items={ [A]:[],[B]:[]},company={};
const mock=`window.supabase={createClient(){return {auth:{getUser:async()=>({data:{user:{id:'${ACT}'}},error:null}),onAuthStateChange:()=>{}},rpc:async(name,p)=>{const r=await fetch('/__rpc/'+name,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(p)});return await r.json()}}}};`;
const rpc=(name,p)=>{
 if(name==='cl360_saas_my_workspaces')return [{id:A,name:'Principal',organization:'Empresa A',role:'owner'},{id:B,name:'Principal',organization:'Empresa B',role:'owner'}];
 if(name==='cl360_andy_public_vacancies')return [{ref:'50000000-0000-4000-8000-000000000001',title:'Auxiliar de almacén',code:'QA-001',company:'Empresa A',location:'Zapopan',schedule:'Lunes a viernes',openings:2,functions:'Surtido',education:'Secundaria',experience:'Deseable',requirements:'Disponibilidad',benefits:'Prestaciones de ley',notice_url:'https://example.com/privacy',messenger_url:'https://m.me/1234567890123456'}];
 const group=items[p.p_workspace];assert.ok(group);
 if(name==='cl360_andy_studio_read')return {workspace_id:p.p_workspace,actor_id:ACT,role:'owner',can_review:true,company:company[p.p_workspace]||null,connections:[{id:CON,page_id:'1234567890123456'}],recruiters:[{id:REC,name:'Reclutador A'}],vacancies:group.filter(i=>i.state==='published').map(i=>({code:i.payload.code,title:i.payload.title,id:i.id})),items:group};
 if(name==='cl360_andy_studio_save'){let i=group.find(x=>x.id===p.p_id);if(!i){i={id:p.p_id,kind:p.p_kind,revision:0,state:'draft',own:true};group.push(i)}assert.equal(i.revision,p.p_revision);i.payload=p.p_payload;i.revision++;return {id:i.id,state:i.state,revision:i.revision};}
 if(name==='cl360_andy_studio_company_approve'){assert.equal(p.p_confirm,true);company[p.p_workspace]={revision:1,company_label:p.p_company,notice_url:p.p_notice_url,notice_version:p.p_notice_version,connection_id:p.p_connection};return company[p.p_workspace]}
 const i=group.find(x=>x.id===p.p_id);assert.ok(i);assert.equal(p.p_revision,i.revision);
 if(name==='cl360_andy_studio_review'){i.state={submit:'review',approve:'approved',withdraw:'withdrawn'}[p.p_action];i.revision++;return {state:i.state,revision:i.revision,id:i.id}}
 if(name==='cl360_andy_studio_publish'){assert.equal(p.p_confirm,true);assert.equal(p.p_recruiter,REC);i.state='published';i.published_ref='50000000-0000-4000-8000-000000000001';i.revision++;return {state:i.state,revision:i.revision,thay_live:false}}
 throw Error(name);
};
const server=createServer(async(req,res)=>{try{const u=new URL(req.url,'http://localhost');if(u.pathname.startsWith('/__rpc/')){let b='';for await(const c of req)b+=c;const data=rpc(u.pathname.split('/').pop(),JSON.parse(b));res.setHeader('content-type','application/json');res.end(JSON.stringify({data,error:null}));return}let p=resolve(root,'.'+u.pathname);if(!p.startsWith(root+'/'))throw Error();if(u.pathname.endsWith('/'))p=join(p,'index.html');const type={'.html':'text/html','.css':'text/css','.mjs':'text/javascript','.svg':'image/svg+xml'}[extname(p)]||'text/plain';res.setHeader('content-type',type);res.end(await readFile(p))}catch(e){res.statusCode=404;res.end('Not found')}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});try{
 for(const width of [1280,390]){items[A].length=0;items[B].length=0;delete company[A];const page=await browser.newPage({viewport:{width,height:900}});page.on('dialog',d=>d.accept());await page.route('https://cdn.jsdelivr.net/**',route=>route.fulfill({status:200,contentType:'text/javascript',body:mock}));await page.route('https://**/*',route=>route.abort()); // Local requests only, mocked client.
 // Playwright uses most recently registered matching route. Override mock after block-all.
 await page.route('https://cdn.jsdelivr.net/**',route=>route.fulfill({status:200,contentType:'text/javascript',body:mock}));await page.goto(origin+'/saas/andy/');
 await page.getByText('Espacio autorizado.').waitFor();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 await page.getByRole('button',{name:'Crear vacante'}).click();
 const values=['Auxiliar de almacén','Zapopan','general','2','Lunes a viernes','Surtido y orden','Secundaria','Experiencia deseable','Disponibilidad','Prestaciones de ley','QA-001'];
 for(const v of values){const input=page.locator('#reply');if(await input.evaluate(e=>e.tagName==='SELECT'))await input.selectOption(v);else await input.fill(v);await page.getByRole('button',{name:'Continuar',exact:true}).click();}
 await page.getByText('Ficha lista para revisión').waitFor();await page.getByRole('button',{name:'Simular entrevista'}).click();await page.getByText('Simulación — no contacta candidatos').waitFor();
 await page.getByRole('button',{name:'Enviar a revisión'}).click();await page.getByRole('button',{name:'Revisar y aprobar'}).waitFor();await page.getByRole('button',{name:'Revisar y aprobar'}).click();
 await page.getByText('Revisión aprobada.').waitFor();
 await page.locator('#company-label').fill('Empresa A');await page.locator('#company-notice').fill('https://example.com/privacy');await page.locator('#company-version').fill('qa-v1');await page.locator('#company-confirm').check();await page.getByRole('button',{name:'Aprobar configuración general'}).click();
 await page.getByRole('button',{name:'Publicar en bolsa de empleo'}).waitFor();await page.getByRole('button',{name:'Publicar en bolsa de empleo'}).click();await page.getByText('Vacante publicada; THAY queda pendiente').waitFor();
 await page.locator('#workspace').selectOption(B);await page.getByText('Todavía no hay borradores').waitFor();assert.equal(await page.getByText('Auxiliar de almacén').count(),0);
 await page.goto(origin+'/vacantes/empresas/');await page.getByRole('heading',{name:'Auxiliar de almacén'}).waitFor();assert.match(await page.getByRole('link',{name:'Consultar por Messenger'}).getAttribute('href'),/^https:\/\/m\.me\//);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);await page.close();console.log('ANDY '+width+'px: flujo de creación, aprobación, publicación, cambio empresa y ficha pública OK');
 }
 }finally{await browser.close();server.close()}})().catch(e=>{console.error(e);server.close();process.exitCode=1})
