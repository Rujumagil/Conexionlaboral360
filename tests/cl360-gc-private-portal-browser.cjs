const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{chromium}=require('playwright-core');
const root=path.resolve(__dirname,'../saas/privacidad');
(async()=>{
 const server=http.createServer((req,res)=>{const p=req.url==='/'?'index.html':req.url==='/portal.js'?'portal.js':null;if(!p){res.writeHead(404);res.end();return;}res.writeHead(200,{'Content-Type':p.endsWith('.js')?'text/javascript':'text/html'});res.end(fs.readFileSync(path.join(root,p)));});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/';
 const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),headless:true,args:['--no-sandbox']});
 try{
 const p=await browser.newPage({viewport:{width:375,height:812}});await p.goto(url);assert.equal(await p.locator('#case').isVisible(),false);
 await p.addInitScript(()=>{
 const A='10000000-0000-0000-0000-000000000701',B='10000000-0000-0000-0000-000000000702',F='10000000-0000-0000-0000-000000000099';
 window.qaActor=A;window.qaCalls=[];window.qaGranted=false;window.qaAllow=true;window.qaDelayed=null;
 window.CL360_GC_PRIVACY_PORTAL_QA={synthetic:true,getSession:async()=>qaActor?{user:{id:qaActor}}:null,onSessionChange:fn=>window.qaChange=fn,rpc:async(name,args)=>{
  qaCalls.push({name,keys:Object.keys(args)});
  if(qaActor!==A||args.p_case!==F||!qaAllow)return {data:null};
  if(name==='cl360_gc_portal_claim'){qaGranted=args.p_code==='x'.repeat(72);return{data:qaGranted};}
  if(qaDelayed)return qaDelayed;
  return{data:qaGranted?{folio:F,state:'identity_review_pending',expires_at:'2027-01-01T00:00:00Z',private_details:'NEVER SHOW'}:null};
 }};
 window.qaSwitch=()=>{qaActor=B;qaChange();};
 });
 await p.reload();await p.locator('#claim-form').waitFor();
 const F='10000000-0000-0000-0000-000000000099';
 await p.locator('#folio').fill(F);await p.getByRole('button',{name:'Ver estado de mi folio'}).click();await p.getByText('No hay acceso autorizado a este folio.').waitFor();
 await p.locator('#invite-code').fill('x'.repeat(72));await p.getByRole('button',{name:'Vincular folio a mi sesión'}).click();await p.getByText('Pendiente de revisión humana de identidad y representación.').waitFor();
 assert.equal(await p.locator('#invite-code').inputValue(),'');assert.doesNotMatch(await p.locator('main').innerText(),/NEVER SHOW|x{72}/);assert.equal(new URL(p.url()).search,'');
 assert.deepEqual(await p.evaluate(()=>qaCalls.at(-1).keys),['p_case']);
 await p.evaluate(()=>{qaDelayed=new Promise(r=>window.qaFinish=r)});await p.getByRole('button',{name:'Ver estado de mi folio'}).click();
 await p.evaluate(()=>{qaSwitch();qaFinish({data:{folio:'10000000-0000-0000-0000-000000000099',state:'identity_review_recorded',expires_at:'2027-01-01T00:00:00Z'}});});
 assert.equal(await p.locator('#result').isVisible(),false);assert.equal(await p.locator('#folio').inputValue(),'');
 await p.evaluate(()=>{qaActor=null;qaChange()});assert.equal(await p.locator('#case').isVisible(),false);
 console.log('Private portal UI synthetic: disabled default, session-scoped claim/status, credentials cleared, no URL or record PII, stale session response discarded PASS');
 }finally{await browser.close();await new Promise(r=>server.close(r))}
})().catch(e=>{console.error(e);process.exit(1)});
