const {chromium}=require("playwright-core"),assert=require("node:assert/strict");
const entry=require("../assets/cl360-recruiter-entry.js");
const BASE=process.env.CL360_TEST_BASE||"http://127.0.0.1:8766";
const A="10101010-1010-4010-8010-101010101010",B="20202020-2020-4020-8020-202020202020",OLD="30303030-3030-4030-8030-303030303030",DENIED="40404040-4040-4040-8040-404040404040";
const OTHER="11111111-1111-4111-8111-111111111111";
const legacyRows=entry.SLUGS.map(slug=>({slug,status:"active",title:"V-"+slug,location:"Zona histórica QA",area:"Seguridad",details:[],shift:"4x3"}));
const gcVac=legacyRows.map((x,i)=>({id:"22222222-2222-4222-8222-"+String(i).padStart(12,"0"),code:entry.codeFor(x.slug),title:"G&C QA "+i,location:"Zona autorizada QA"}));
const otherVac=[{id:"33333333-3333-4333-8333-333333333333",code:"OTRA-QA",title:"Vacante empresa B QA",location:"Zona B"}];
const historical={id:"55555555-5555-4555-8555-555555555555",display_name:"Historial anterior QA visible",status:"open",last_message_at:"2026-12-22T12:00:00Z",last_message_preview:"Registro anterior QA"};
function script(config){return "("+function(config){
 const {uid,ready,A,B,OLD,DENIED,GC,LEGACY,OTHER,gcVac,otherVac,legacyRows,historical}=config;let who=uid;
 const dual=uid===A,old=uid===OLD,denied=uid===DENIED;
 const user=()=>who?{id:who,email:"qa@example.invalid"}:null;
 const ok=data=>({data,error:null});const fail=()=>({data:null,error:{code:"42501"}});
 const members=dual||old?{role:"manager",status:"active"}:denied?{role:"viewer",status:"active"}:null;
 const list=dual?[{id:OTHER,role:"recruiter",organization:"Empresa adicional QA",name:"Reclutamiento"},{id:GC,role:"recruiter",organization:"G&C QA",name:"Reclutamiento"}]:uid===B?[{id:OTHER,role:"recruiter",organization:"Empresa B QA",name:"Reclutamiento"}]:[];
 const scoped=ws=>list.some(x=>x.id===ws);
 window.__entryQA={reads:[],rpc:[],mutations:[],authEvents:[]};
 const state=window.__entryQA;
 window.supabase={createClient(){return {
   auth:{getUser:async()=>ok({user:user()}),getSession:async()=>ok({session:user()?{user:user(),access_token:"synthetic"}:null}),onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}}},signOut:async()=>{who=null;state.authEvents.push("signOut");return {error:null}},signInWithPassword:async()=>ok({session:{user:user()}})},
   from(name){const filters={},fields=[];const q={select(s){fields.push(s);return q},eq(k,v){filters[k]=v;return q},neq(){return q},in(){return q},order(){return q},limit(){return q},gte(){return q},lt(){return q},lte(){return q},is(){return q},not(){return q},range(){return q},
    maybeSingle(){state.reads.push({name,filters:{...filters},fields:[...fields]});if(name==="workspace_members"&&filters.workspace_id===LEGACY&&filters.user_id===who)return Promise.resolve(ok(members));return Promise.resolve(ok(null));},
    then(resolve){state.reads.push({name,filters:{...filters},fields:[...fields]});const rows=name==="cl360_jobs"&&filters.workspace_id===LEGACY&&(dual||old)?legacyRows:[];return Promise.resolve(ok(rows)).then(resolve)},
    insert(){state.mutations.push(name);throw Error("write not allowed");},update(){state.mutations.push(name);throw Error("write not allowed");},delete(){state.mutations.push(name);throw Error("write not allowed");}
   };return q;},
   rpc:async(name,args={})=>{
    state.rpc.push({name,args});if(name==="cl360_saas_my_workspaces")return ok(list);
    if(name==="cl360_saas_my_vacancies"){if(!scoped(args.p_workspace))return fail();return ok(args.p_workspace===GC?(ready?gcVac:[]):otherVac);}
    if(name==="cl360_saas_recruiter_snapshot"){if(!scoped(args.p_workspace))return fail();return ok({workspace_id:args.p_workspace,applications:[],total:0,counts:{new:0,contacted:0,interview:0,evaluation:0,hired:0,closed:0}});}
    if(name==="cl360_messenger_pipeline")return ok(dual||old?[historical]:[]);
    if(name==="cl360_saas_messenger_my_inbox")return scoped(args.p_workspace)?ok([]):fail();
    if(/create|advance|command|consent|assign/.test(name)){state.mutations.push(name);return fail();}
    return ok(null);
   }
  }}};
 }.toString()+")("+JSON.stringify({...config,A,B,OLD,DENIED,GC:entry.GC,LEGACY:entry.LEGACY,OTHER,gcVac,otherVac,legacyRows,historical})+");"}
async function open(browser,uid,ready,path="/crm/",width=1280){
 const p=await browser.newPage({viewport:{width,height:850}});await p.route("**/*",r=>{const u=new URL(r.request().url());if(u.origin===BASE)return r.continue();if(u.hostname==="cdn.jsdelivr.net"&&u.pathname.includes("supabase-js"))return r.fulfill({status:200,contentType:"application/javascript",body:script({uid,ready})});if(u.hostname.endsWith(".supabase.co"))return r.fulfill({status:200,contentType:"application/json",body:"{}"});return r.abort();});
 await p.goto(BASE+path,{waitUntil:"domcontentloaded"});
 return p;
}
async function modern(p,workspace,expected){
 await p.locator("#product-toolbar").waitFor({state:"visible"});assert.equal(await p.locator(".executive-heading").count(),0);
 await p.getByText("Información autorizada actualizada.").waitFor();
 assert.equal(await p.locator("#workspace").inputValue(),workspace);
 assert.equal(await p.locator("#workbench-vacancy-count").textContent(),String(expected));
}
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||"/usr/bin/google-chrome",args:["--no-sandbox","--disable-dev-shm-usage"]});try{
 const p=await open(browser,A,false);await p.locator("#dashboard").waitFor({state:"visible"});assert.match(p.url(),/\/crm\/$/);
 await p.getByText("Estamos conciliando las vacantes",{exact:false}).waitFor();
 await p.getByRole("link",{name:"Abrir centro de reclutamiento nuevo"}).click();await modern(p,entry.GC,0);
 await p.locator("#legacy-operations-bridge").waitFor({state:"hidden"});await p.locator(".rail-nav a[href=\"#reportes\"]").click();await p.locator("#legacy-operations-bridge").waitFor({state:"visible"});assert.equal(await p.getByRole("link",{name:"Abrir operación anterior"}).getAttribute("href"),"/crm/?legacy=1");
 await p.locator("#workspace").selectOption(OTHER);await modern(p,OTHER,1);await p.locator("#legacy-operations-bridge").waitFor({state:"hidden"});
 assert.equal(await p.locator("#workbench-vacancy-count").textContent(),"1");
 await p.locator("#workspace").selectOption(entry.GC);await modern(p,entry.GC,0);await p.locator("#legacy-operations-bridge").waitFor({state:"visible"});
 await p.getByRole("link",{name:"Abrir operación anterior"}).click();await p.locator("#dashboard").waitFor({state:"visible"});assert.match(p.url(),/legacy=1/);
 await p.evaluate(()=>document.querySelector('[data-nav="conversaciones"]').click());await p.locator("#inbox-threads").getByText("Historial anterior QA visible").waitFor();assert.match(p.url(),/legacy=1/);
 assert.equal(await p.evaluate(()=>window.__entryQA.mutations.length),0);await p.close();
 const complete=await open(browser,A,true,"/crm/",390);await complete.locator("#dashboard").waitFor({state:"visible"});await complete.getByText("Tus vacantes están conciliadas.",{exact:false}).waitFor();assert.match(complete.url(),/\/crm\/$/);await complete.getByRole("link",{name:"Abrir centro de reclutamiento nuevo"}).click();await modern(complete,entry.GC,5);
 await complete.getByRole("navigation",{name:"Menú de reclutamiento móvil"}).waitFor();assert.equal(await complete.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await complete.locator("#legacy-operations-bridge").waitFor({state:"hidden"});if(!await complete.locator('#mobile-more').evaluate(n=>n.open))await complete.locator('#mobile-more summary').click();await complete.locator(".dock-nav a[href=\"#reportes\"]").click();await complete.locator("#legacy-operations-bridge").waitFor({state:"visible"});await complete.getByRole("link",{name:"Abrir operación anterior"}).click();await complete.locator("#dashboard").waitFor({state:"visible"});assert.match(complete.url(),/legacy=1/);await complete.close();
 const b=await open(browser,B,false);await modern(b,OTHER,1);await b.locator(".rail-nav a[href=\"#reportes\"]").click();await b.locator("#legacy-operations-bridge").waitFor({state:"hidden"});
 assert.ok(await b.evaluate(({gc})=>window.__entryQA.rpc.every(x=>x.args?.p_workspace!==gc),{gc:entry.GC}));await b.close();
 const forged=await open(browser,B,false,"/saas/recruiter/?workspace="+entry.GC+"#inicio");await modern(forged,OTHER,1);await forged.locator(".rail-nav a[href=\"#reportes\"]").click();await forged.locator("#legacy-operations-bridge").waitFor({state:"hidden"});await forged.close();
 const legacy=await open(browser,OLD,false);await legacy.locator("#dashboard").waitFor({state:"visible"});assert.equal(await legacy.locator("#cl360-modern-entry").count(),0);assert.match(legacy.url(),/\/crm\/$/);await legacy.close();
 const denied=await open(browser,DENIED,false);await denied.getByText("Tu cuenta todavía no tiene acceso a este CRM.").waitFor();assert.equal(await denied.locator("#dashboard").isVisible(),false);await denied.close();
 console.log("Common recruiter entry: incomplete/complete catalogue, desktop/mobile, historical route, tenant isolation and roles PASS");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});

