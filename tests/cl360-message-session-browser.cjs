const {chromium}=require("playwright-core"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const root=path.resolve(__dirname,".."),actor="7c93c656-6ac9-458f-bc5e-000000000001",thread="7c93c656-6ac9-458f-bc5e-000000000002";
const origin="https://fixture.invalid",domain="https://cdn.jsdelivr.net";
const mock=`(()=>{
 const actor="${actor}",thread="${thread}";
 window.qa={calls:[],signIns:0,signOuts:0};
 window.supabase={createClient(url,key,options){
  if(!options.auth.persistSession||!options.auth.autoRefreshToken||options.auth.detectSessionInUrl!==false)throw Error("No reutiliza configuración de sesión persistente");
  const current=()=>localStorage.getItem("fixture:same-origin-session")==="active";
  let listener;
  addEventListener("storage",e=>{if(e.key==="fixture:same-origin-session"&&!e.newValue)listener?.("SIGNED_OUT",null);});
  return {auth:{
    getUser:async()=>{if(window.qaGate)await window.qaGate;return sessionStorage.getItem("fixture:offline")==="yes"?{data:{user:null},error:{status:503}}:current()?{data:{user:{id:actor}}}:{data:{user:null},error:{name:"AuthSessionMissingError"}};},
    getSession:async()=>current()?{data:{session:{user:{id:actor},access_token:"qa-fake-token"}}}:{data:{session:null}},
    signInWithPassword:async()=>{window.qa.signIns++;localStorage.setItem("fixture:same-origin-session","active");return {error:null};},
    signOut:async()=>{window.qa.signOuts++;localStorage.removeItem("fixture:same-origin-session");listener?.("SIGNED_OUT",null);return {error:null};},
    onAuthStateChange(fn){listener=fn;}
   },
   from(name){window.qa.calls.push(name);const q={select:()=>q,eq:()=>q,order:()=>q,limit:async()=>({data:[]}),maybeSingle:async()=>sessionStorage.getItem("fixture:role")==="staff"?{data:{status:"active",role:"manager"}}:{data:null}};return q;},
   rpc:async(name,args)=>{window.qa.calls.push(name);if(name!=="cl360_messenger_my_inbox")return {data:[]};
    if(sessionStorage.getItem("fixture:role")==="deny")return {error:{code:"42501",message:"personal_inbox_unavailable"}};
    if(args.p_conversation===thread)return {data:[{id:"fixture-msg",direction:"incoming",body:sessionStorage.getItem("fixture:pilot")==="yes"?"Prueba CL360 envío manual":"Historial propio de prueba",created_at:"2026-12-18T18:00:00Z"}]};
    const assigned=sessionStorage.getItem("fixture:role")==="invalid"?"other":actor;
    if(window.qaListError)return {error:{code:"503"}};
    return {data:[
     {id:thread,assigned_user_id:assigned,display_name:"Chat de prueba",status:"open",last_message_at:"2026-12-20T12:00:00Z"},
     {id:"review",assigned_user_id:assigned,display_name:"José Demo",status:"pending",andy_handoff_reason:"callback_requested",last_message_at:"2026-12-19T12:00:00Z"},
     {id:"closed",assigned_user_id:assigned,display_name:"Histórico",status:"closed",andy_handoff_reason:"callback_requested",last_message_at:"2026-12-20T13:00:00Z"},
     {id:"unknown",assigned_user_id:assigned,display_name:"Caso sin señal",status:"open",andy_handoff_reason:"unknown",last_message_at:"2026-12-20T14:00:00Z"}
    ]};
   }
  };
 }};
})();`;
// Real pinned browser SDK. The only Auth/PostgREST server is a synthetic route handler.
async function realSdk(browser){
 const bundle=path.join(path.dirname(require.resolve("@supabase/supabase-js")),"umd/supabase.js");
 const sdkUrl=domain+"/npm/@supabase/supabase-js@2.119.2/dist/umd/supabase.js";
 const init=fs.readFileSync(path.join(root,"crm/app.js"),"utf8").split("\n").find(line=>line.startsWith("const db="));
 assert.match(init,/persistSession:true/);
 const project=fs.readFileSync(path.join(root,"mensajes/app.js"),"utf8").match(/const URL="([^"]+)"/)[1];
 const person={id:actor,email:"fixture@example.invalid",aud:"authenticated",role:"authenticated",app_metadata:{},user_metadata:{},created_at:"2026-12-18T00:00:00Z"};
 const calls=[];
 const context=await browser.newContext({serviceWorkers:"block"});
 try{
  await context.route("**/*",async route=>{
   const u=new URL(route.request().url());
   if(u.href===sdkUrl)return route.fulfill({path:bundle,contentType:"application/javascript"});
   if(u.origin===project){
    const method=route.request().method();
    if(method==="OPTIONS")return route.fulfill({status:204,headers:{"access-control-allow-origin":origin,"access-control-allow-methods":"GET,POST,OPTIONS","access-control-allow-headers":"*"}});
    const json=(body,status=200)=>route.fulfill({status,json:body,headers:{"access-control-allow-origin":origin}});
    calls.push([method,u.pathname,u.searchParams.get("grant_type")]);
    if(u.pathname==="/auth/v1/token"&&u.searchParams.get("grant_type")==="password")return json({access_token:"fixture-opaque-access",refresh_token:"fixture-opaque-refresh",expires_in:3600,token_type:"bearer",user:person});
    if(route.request().headers().authorization!=="Bearer fixture-opaque-access")return json({message:"fixture: authentication required"},401);
    if(u.pathname==="/auth/v1/user")return json(person);
    if(u.pathname==="/rest/v1/workspace_members")return json([]);
    if(u.pathname==="/rest/v1/rpc/cl360_messenger_my_inbox")return json([]);
    return json({message:"fixture: unexpected request"},404);
   }
   if(u.origin!==origin)return route.abort();
   if(u.pathname==="/crm/")return route.fulfill({contentType:"text/html",body:`<!doctype html><meta charset="utf-8"><script src="${sdkUrl}"></script><button id="enter">Acceso de prueba</button><a href="/mensajes/" hidden>Conversaciones</a><script>(()=>{const URL="${project}",KEY="fixture-publishable";${init}document.querySelector("button").onclick=async()=>{const r=await db.auth.signInWithPassword({email:"fixture@example.invalid",password:"fixture-only"});if(!r.error)document.querySelector("a").hidden=false;};})();</script>`});
   const name=u.pathname==="/mensajes/"?"mensajes/index.html":u.pathname.slice(1),asset=path.resolve(root,name);
   if(asset.startsWith(root+path.sep)&&fs.existsSync(asset)&&fs.statSync(asset).isFile())return route.fulfill({path:asset,contentType:asset.endsWith(".html")?"text/html":asset.endsWith(".js")?"application/javascript":undefined});
   return route.abort();
  });
  const page=await context.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.goto(origin+"/crm/");
  await page.getByRole("button",{name:"Acceso de prueba"}).click();
  try{await page.getByRole("link",{name:"Conversaciones"}).click({timeout:10000});}catch(error){throw Error(error.message+" · "+JSON.stringify({errors,calls}));}
  await page.getByRole("heading",{name:"Mis conversaciones",exact:true}).waitFor();
  assert.equal(await page.locator("#signin-form").isVisible(),false);
  await page.reload();await page.getByRole("heading",{name:"Mis conversaciones",exact:true}).waitFor();
  assert.equal(calls.filter(([,pathname])=>pathname==="/auth/v1/token").length,1);
  assert.equal(calls.filter(([,pathname])=>pathname==="/auth/v1/user").length,2);
  assert.equal(calls.filter(([,pathname])=>pathname==="/rest/v1/rpc/cl360_messenger_my_inbox").length,2);
  assert.ok(!calls.some(([,pathname])=>pathname==="/rest/v1/rpc/cl360_messenger_pipeline"));
  console.log("PASS: SDK Supabase 2.119.2, un acceso inicial, dos cargas de bandeja en el mismo origen, sin pedir otra contraseña");
 }finally{await context.close();}
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||"/usr/bin/google-chrome",args:["--no-sandbox","--disable-dev-shm-usage"]});
 try{
  for(const width of [320,390,1440]){
   const context=await browser.newContext({viewport:{width,height:860},serviceWorkers:"block"});
   const outbound=[],eligibility=[];
   let assignedCode="WINDOW_CLOSED",assignedRemaining=60000;
   await context.route("**/*",route=>{
    const u=new URL(route.request().url());
    if(u.origin==="https://app.proyectocompas.app"&&u.pathname==="/api/integrations/meta/messenger/cl360-send"){
     const request=route.request(), headers={"access-control-allow-origin":origin,"access-control-allow-methods":"POST,OPTIONS","access-control-allow-headers":"authorization,content-type"};
     if(request.method()==="OPTIONS")return route.fulfill({status:204,headers});
     const payload=request.postDataJSON(),assigned=u.searchParams.get("mode")==="assigned";
     if(assigned&&payload.action==="eligibility"){
      eligibility.push(payload.conversationId);
      return route.fulfill({status:assignedCode==="ELIGIBLE"?200:409,headers,json:{ok:assignedCode==="ELIGIBLE",code:assignedCode,...(assignedCode==="ELIGIBLE"?{remainingMs:assignedRemaining}:{})}});
     }
     outbound.push({method:request.method(),auth:request.headers().authorization,body:payload,assigned});
     return route.fulfill({status:200,headers,json:{ok:true,code:"SENT"}});
    }
    if(u.origin===domain)return route.fulfill({contentType:"application/javascript",body:mock});
    if(u.origin!==origin)return route.abort();
    if(u.pathname==="/crm/")return route.fulfill({contentType:"text/html",body:`<!doctype html><meta charset="utf-8"><a href="/mensajes/?vista=personal&conversation=${thread}">Mis conversaciones</a><a href="/mensajes/">Bandeja</a>`});
    const name=u.pathname==="/mensajes/"?"mensajes/index.html":u.pathname.slice(1),file=path.resolve(root,name);
    if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.abort();
    return route.fulfill({path:file,contentType:file.endsWith(".html")?"text/html":file.endsWith(".js")?"application/javascript":undefined});
   });
   const page=await context.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));
   await page.addInitScript(()=>{window.qaGate=new Promise(resolve=>{window.qaRelease=resolve;});});
   await page.goto(origin+"/crm/");
   await page.evaluate(()=>localStorage.setItem("fixture:same-origin-session","active"));
   await page.getByRole("link",{name:"Mis conversaciones"}).click();
   await page.getByText("Comprobando tu sesión de Conexión Laboral 360…").waitFor();
   assert.equal(await page.locator("#signin-form").isVisible(),false);
   assert.equal(await page.locator("#app").isVisible(),false);
   await page.evaluate(()=>window.qaRelease());
   await page.getByText("Historial propio de prueba").waitFor();
   assert.equal(await page.locator("#composer").isVisible(),false);
   assert.deepEqual(await page.evaluate(()=>window.qa.calls),["cl360_messenger_my_inbox","cl360_web_my_threads","cl360_messenger_my_inbox"]);
   assert.equal(await page.evaluate(()=>window.qa.signIns),0);
   await page.getByText(/La ventana de 24 horas cerró/).waitFor();
   assert.ok(eligibility.includes(thread));
   assert.equal(outbound.length,0);
   assignedCode="DELIVERY_UNCONFIRMED";
   await page.reload();await page.evaluate(()=>window.qaRelease());
   await page.getByText(/Hay un envío sin confirmar/).waitFor();
   assert.equal(await page.locator("#composer").isVisible(),false);
   assert.equal(outbound.length,0);
   assignedCode="ELIGIBLE";
   await page.reload();await page.evaluate(()=>window.qaRelease());
   await page.getByText(/Tiempo restante para responder: 00:0[01]:\d{2}/).waitFor();
   await page.locator("#reply").fill("Respuesta manual ficticia");
   await page.locator("#send-inapp").click();
   await page.getByText("Mensaje enviado a Facebook.",{exact:true}).waitFor();
   assert.equal(outbound.length,1);
   assert.equal(outbound[0].assigned,true);
   assert.equal(outbound[0].body.action,"send");
   assert.equal(outbound[0].body.conversationId,thread);
   assert.equal(outbound[0].body.body,"Respuesta manual ficticia");
   assignedRemaining=1200;
   await page.reload();await page.evaluate(()=>window.qaRelease());
   await page.getByText(/Ventana de Messenger cerrada/).waitFor();
   assert.equal(await page.locator("#composer").isVisible(),false);
   assert.equal(outbound.length,1);
   outbound.length=0;
   assignedCode="WINDOW_CLOSED";
   const qaLink=origin+"/mensajes/?vista=personal&prueba=envio-manual&conversation="+thread;
   await page.goto(qaLink);await page.evaluate(()=>window.qaRelease());
   await page.getByText("Historial propio de prueba").waitFor();
   assert.equal(await page.locator("#composer").isVisible(),false);
   await page.evaluate(()=>sessionStorage.setItem("fixture:pilot","yes"));
   await page.reload();await page.evaluate(()=>window.qaRelease());
   await page.getByText("Prueba CL360 envío manual",{exact:true}).waitFor();
   await page.locator("#reply").fill("Respuesta ficticia");
   await page.locator("#send-inapp").click();
   await page.waitForFunction(()=>document.querySelector("#send-inapp").disabled&&
      /Mensaje enviado|La prueba ya se envió/.test(document.querySelector("#reply-hint").textContent));
   assert.equal(outbound.length,1);
   assert.equal(outbound[0].method,"POST");
   assert.equal(outbound[0].auth,"Bearer qa-fake-token");
   assert.equal(outbound[0].body.conversationId,thread);
   assert.equal(outbound[0].body.body,"Respuesta ficticia");
   await page.evaluate(()=>sessionStorage.removeItem("fixture:pilot"));
   await page.goto(origin+"/crm/");
   await page.getByRole("link",{name:"Bandeja"}).click();await page.evaluate(()=>window.qaRelease());
   await page.getByRole("heading",{name:"Mis conversaciones",exact:true}).waitFor();
   await page.locator(".thread").first().waitFor();
   assert.deepEqual(await page.evaluate(()=>window.qa.calls),["workspace_members","cl360_messenger_my_inbox","cl360_web_my_threads"]);
   assert.equal(await page.evaluate(()=>window.qa.signOuts+window.qa.signIns),0);
   const review=page.locator('[data-filter="review"]');
   await review.waitFor();
   assert.equal(await review.textContent(),"Por revisar (1)");
   assert.match(await page.locator(".thread").first().getAttribute("aria-label"),/José Demo/);
   assert.equal(await page.locator(".state.review").count(),1);
   await review.click();
   assert.equal(await page.locator(".thread").count(),1);
   await page.locator("#search").fill("jose");
   assert.equal(await page.locator(".thread").count(),1);
   await page.locator("#search").fill("");
   await page.locator('[data-filter="active"]').click();
   assert.equal(await page.locator(".thread").count(),3);
   await page.locator('[data-filter="closed"]').click();
   assert.equal(await page.locator(".thread").count(),1);
   assert.match(await page.locator(".thread").getAttribute("aria-label"),/Histórico/);
   const box=await page.locator('[data-filter="closed"]').boundingBox();
   assert.ok(box.x>=0&&box.x+box.width<=width);
   await page.evaluate(()=>{window.qaListError=true;});
   await page.locator("#refresh").click();
   await page.getByText("No se pudo verificar tu bandeja personal.",{exact:false}).waitFor();
   assert.equal(await page.locator(".thread").count(),0);
   assert.equal(await review.textContent(),"Por revisar");
   await review.click();
   assert.match(await page.locator("#count").textContent(),/No se pudo verificar/);
   await page.evaluate(()=>{window.qaListError=false;});
   await page.locator("#refresh").click();
   await page.locator(".state.review").waitFor();
   assert.ok((await page.evaluate(()=>window.qa.calls)).slice(1).every(name=>["cl360_messenger_my_inbox","cl360_web_my_threads"].includes(name)));
   console.log("PASS: derivados, abiertas, cerradas, búsqueda y reintento en "+width+" px");


   await page.evaluate(()=>sessionStorage.setItem("fixture:offline","yes"));
   await page.reload();await page.evaluate(()=>window.qaRelease());
   await page.getByRole("button",{name:"Reintentar"}).waitFor();
   assert.equal(await page.locator("#signin-form").isVisible(),false);
   await page.evaluate(()=>sessionStorage.removeItem("fixture:offline"));
   await page.getByRole("button",{name:"Reintentar"}).click();
   await page.getByRole("heading",{name:"Mis conversaciones",exact:true}).waitFor();

   await page.evaluate(()=>sessionStorage.setItem("fixture:role","deny"));
   await page.reload();await page.evaluate(()=>window.qaRelease());
   await page.getByRole("button",{name:"Cambiar de cuenta"}).waitFor();
   assert.equal(await page.locator("#signin-form").isVisible(),false);
   assert.equal(await page.evaluate(()=>window.qa.signOuts),0);
   assert.equal(await page.evaluate(()=>localStorage.getItem("fixture:same-origin-session")),"active");

   await page.evaluate(()=>sessionStorage.setItem("fixture:role","invalid"));
   await page.goto(origin+"/mensajes/?vista=personal");await page.evaluate(()=>window.qaRelease());
   await page.getByRole("button",{name:"Reintentar"}).waitFor();
   assert.equal(await page.locator("#app").isVisible(),false);
   assert.deepEqual(await page.evaluate(()=>window.qa.calls),["cl360_messenger_my_inbox"]);

   await page.evaluate(()=>sessionStorage.setItem("fixture:role","staff"));
   await page.goto(origin+"/mensajes/");await page.evaluate(()=>window.qaRelease());
   await page.getByRole("heading",{name:"Conversaciones",exact:true}).waitFor();
   assert.ok((await page.evaluate(()=>window.qa.calls)).includes("cl360_messenger_pipeline"));
   assert.ok(!(await page.evaluate(()=>window.qa.calls)).includes("cl360_messenger_my_inbox"));
   assert.equal(await page.locator('[data-filter="review"]').isVisible(),false);

   const sibling=await context.newPage();await sibling.goto(origin+"/crm/");
   await sibling.evaluate(()=>localStorage.removeItem("fixture:same-origin-session"));
   await page.getByRole("heading",{name:"Entrar a Conversaciones"}).waitFor();
   assert.equal(await page.locator("#app").isVisible(),false);
   assert.equal(await page.locator("#timeline").textContent(),"");

   await page.reload();await page.evaluate(()=>window.qaRelease());
   await page.getByRole("heading",{name:"Entrar a Conversaciones"}).waitFor();
   assert.equal(await page.evaluate(()=>window.qa.calls.length),0);
   await page.getByLabel("Correo",{exact:true}).fill("fixture@example.invalid");
   await page.getByLabel("Contraseña",{exact:true}).fill("not-a-real-secret");
   await page.getByRole("button",{name:"Entrar a mis mensajes"}).click();
   await page.locator("#app").waitFor();
   assert.equal(await page.evaluate(()=>window.qa.signIns),1);
   assert.deepEqual(errors,[]);
   console.log("PASS: persistencia, bandeja personal/equipo, espera sin login, denegación, reintento y cierre entre pestañas · "+width+" px");
   await context.close();
  }
  await realSdk(browser);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
