const {chromium}=require("playwright-core");
const assert=require("node:assert/strict");
const BASE=process.env.CL360_TEST_BASE||"http://127.0.0.1:8765";
const actor="757925c7-5dc1-4a29-bdd8-f96e5d2dda0e";
const workspace="055b611b-aefe-4f3b-a80e-74042f7ff166";
const older="11111111-1111-4111-8111-111111111111",newer="22222222-2222-4222-8222-222222222222";
const legacy="33333333-3333-4333-8333-333333333333";
function fakeScript(uid){
 return "("+function(uid,actor,workspace,older,newer,legacy){
  window.__gcTest={actor:uid,allowed:true,historyHold:false,calls:[],authCallback:null};
  const state=window.__gcTest;
  const user=()=>state.actor?{id:state.actor,email:"cuenta-ficticia@example.invalid"}:null;
  const ok=data=>({data,error:null});
  const list=[{id:older,display_name:"Contacto anterior QA",status:"open",last_message_at:"2026-12-22T11:00:00Z",last_message_preview:"Vista anterior ficticia"},{id:newer,display_name:"Contacto nuevo QA",status:"open",last_message_at:"2026-12-22T12:00:00Z",last_message_preview:"Mensaje nuevo ficticio"}];
  window.supabase={createClient(){return {
   auth:{getUser:async()=>ok({user:user()}),getSession:async()=>ok({session:user()?{user:user(),access_token:"synthetic"}:null}),onAuthStateChange(cb){state.authCallback=cb;return {data:{subscription:{unsubscribe(){}}}}},signOut:async()=>{state.actor=null;state.authCallback?.("SIGNED_OUT",null);return {error:null}},signInWithPassword:async()=>({error:null})},
   from(name){const q={select(){return q},eq(){return q},neq(){return q},in(){return q},order(){return q},limit(){return q},gte(){return q},lt(){return q},lte(){return q},is(){return q},not(){return q},range(){return q},maybeSingle(){return Promise.resolve(ok(name==="workspace_members"?{role:"manager",status:"active"}:null))},then(resolve){return Promise.resolve(ok([])).then(resolve)}};return q;},
   rpc:async(name,args)=>{
    state.calls.push({name,args});
    if(name==="cl360_saas_my_workspaces")return ok(state.allowed&&state.actor===actor?[{id:workspace,role:"recruiter"}]:[]);
    if(name==="cl360_messenger_pipeline")return ok([{id:legacy,display_name:"Contacto histórico QA",status:"open",last_message_at:"2026-12-20T10:00:00Z",last_message_preview:"Historial previo ficticio"}]);
    if(name==="cl360_saas_messenger_my_inbox"){
     if(args?.p_workspace!==workspace||state.actor!==actor||!state.allowed)return {data:null,error:{code:"42501"}};
     if(args.p_conversation===null)return ok(list);
     if(args.p_conversation!==newer&&args.p_conversation!==older)return {data:null,error:{code:"42501"}};
     if(state.historyHold)await new Promise(resolve=>{state.releaseHistory=resolve});
     const id="44444444-4444-4444-8444-444444444444";
     return ok([{id,direction:"incoming",body:"<b>Texto ficticio visible sin HTML</b>",created_at:"2026-12-22T12:00:00Z"}]);
    }
    return ok(null);
   }
  }}};
 }.toString()+")("+JSON.stringify(uid)+","+JSON.stringify(actor)+","+JSON.stringify(workspace)+","+JSON.stringify(older)+","+JSON.stringify(newer)+","+JSON.stringify(legacy)+");";
}
async function open(browser,uid,staff=null){
 const site=staff?'https://conexionlaboral360.app':BASE;
 const page=await browser.newPage({viewport:{width:390,height:844}});
 await page.route("**/*",async route=>{
  const u=new URL(route.request().url());
  if(u.origin===BASE)return route.continue();
  if(staff&&u.origin===site){
   return route.fulfill({response:await route.fetch({url:BASE+u.pathname+u.search})});
  }
  if(staff&&u.origin==='https://app.proyectocompas.app'&&u.pathname.startsWith('/api/cl360/saas/messenger/')){
   const headers={"access-control-allow-origin":site,"access-control-allow-methods":"POST, OPTIONS","access-control-allow-headers":"content-type, authorization"};
   if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
   const data=route.request().postDataJSON();
   assert.equal(route.request().headers().authorization,'Bearer synthetic');
   assert.equal(data.workspaceId,workspace);assert.ok([older,newer].includes(data.conversationId));
   if(u.pathname.endsWith('/availability')){
    const stamp=new Date(Date.now()+300000).toISOString();
    return route.fulfill({status:200,headers,json:data.conversationId===newer?{canSend:true,windowClosesAt:stamp,scopeClosesAt:stamp,operatorMode:'GC_STAFF'}:{canSend:false,reason:'NOT_AUTHORIZED'}});
   }
   staff.submissions.push(data);
   return route.fulfill({status:202,headers,json:{outcome:'DELIVERY_UNCONFIRMED'}});
  }
  if(u.hostname==="cdn.jsdelivr.net"&&u.pathname.includes("supabase-js"))return route.fulfill({status:200,contentType:"application/javascript",body:fakeScript(uid)});
  if(u.hostname.endsWith(".supabase.co"))return route.fulfill({status:200,contentType:"application/json",body:"{}"});
  return route.abort();
 });
 await page.goto(site+"/crm/conversaciones/",{waitUntil:"domcontentloaded"});
 await page.locator("#dashboard").waitFor({state:"visible",timeout:15000});
 return page;
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||"/usr/bin/google-chrome",args:["--no-sandbox","--disable-dev-shm-usage"]});
 try{
  const page=await open(browser,actor),panel=page.locator("#gc-legacy-messenger");
  await panel.waitFor({state:"visible"});await panel.getByText("2 conversaciones autorizadas de G&C.").waitFor();
  await page.locator("#inbox-threads").getByText("Contacto histórico QA").waitFor();
  assert.equal(await panel.locator("#gc-legacy-list button").first().locator("strong").textContent(),"Contacto nuevo QA");
  await panel.getByRole("button",{name:/Contacto nuevo QA/}).click();
  await panel.getByText("<b>Texto ficticio visible sin HTML</b>",{exact:true}).waitFor();
  assert.equal(await panel.locator("#gc-legacy-history b").count(),1); // only sender label, never rendered provider markup
  assert.equal(await panel.locator("#gc-legacy-history").getByText("Texto ficticio visible sin HTML",{exact:true}).count(),0);
  assert.equal(await panel.locator("form").count(),0);
  await page.evaluate(()=>{window.__gcTest.historyHold=true});
  await panel.getByRole("button",{name:/Contacto anterior QA/}).click();
  await page.waitForFunction(()=>typeof window.__gcTest.releaseHistory==="function");
  await page.evaluate(()=>document.querySelector('[data-nav="inicio"]').click());
  await page.evaluate(()=>window.__gcTest.releaseHistory());
  await panel.waitFor({state:"hidden"});assert.equal(await panel.locator("#gc-legacy-history").textContent(),"");
  await page.evaluate(()=>{window.__gcTest.historyHold=false;document.querySelector('[data-nav="conversaciones"]').click()});
  await panel.getByText("2 conversaciones autorizadas de G&C.").waitFor();
  await page.evaluate(()=>{window.__gcTest.allowed=false});
  await panel.getByRole("button",{name:"Actualizar G&C"}).click();
  await panel.getByText("No se pudo verificar la bandeja G&C. Intenta actualizar.").waitFor();
  assert.equal(await panel.locator("#gc-legacy-list button").count(),0);
  assert.equal(await panel.locator("#gc-legacy-history").textContent(),"");
  assert.ok(await page.locator("#inbox-threads").getByText("Contacto histórico QA").isVisible());
  const calls=await page.evaluate(()=>window.__gcTest.calls.filter(x=>x.name==="cl360_saas_messenger_my_inbox"));
  assert.ok(calls.every(x=>x.args.p_workspace===workspace&&[null,older,newer].includes(x.args.p_conversation)));
  await page.close();
  const other=await open(browser,"88888888-8888-4888-8888-888888888888");
  await other.locator("#gc-legacy-messenger").waitFor({state:"hidden"});
  assert.equal(await other.evaluate(()=>window.__gcTest.calls.filter(x=>x.name==="cl360_saas_messenger_my_inbox").length),0);
  await other.close();
  const staff={submissions:[]},manual=await open(browser,actor,staff),manualPanel=manual.locator("#gc-legacy-messenger");
  await manualPanel.getByRole("button",{name:/Contacto anterior QA/}).click();
  await manualPanel.getByText(/La opción de responder aparece/).waitFor();
  await manualPanel.getByRole("heading",{name:"Responder por Messenger"}).waitFor({state:"hidden"});
  await manualPanel.getByRole("button",{name:/Contacto nuevo QA/}).click();
  await manualPanel.getByText(/tú tomas el control/).waitFor();
  await manualPanel.getByText(/Ventana Messenger:/).waitFor();
  await manualPanel.getByLabel("Mensaje",{exact:true}).fill("Respuesta manual ficticia");
  assert.equal(staff.submissions.length,0);
  await manualPanel.getByRole("button",{name:"Enviar respuesta"}).click();
  await manualPanel.getByText(/No reenviar/).waitFor();
  assert.equal(staff.submissions.length,1);
  assert.equal(staff.submissions[0].conversationId,newer);
  assert.equal(staff.submissions[0].body,"Respuesta manual ficticia");
  assert.equal(await manualPanel.getByRole("button",{name:"Enviar respuesta"}).isDisabled(),true);
  await manual.close();
  console.log("Legacy G&C: latest canonical list, read-only history, separate legacy, navigation race and denial PASS");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
