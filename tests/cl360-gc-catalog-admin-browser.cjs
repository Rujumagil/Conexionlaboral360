const {chromium}=require("playwright-core"),path=require("node:path"),assert=require("node:assert/strict");
const GC="055b611b-aefe-4f3b-a80e-74042f7ff166",A="757925c7-5dc1-4a29-bdd8-f96e5d2dda0e",B="11111111-1111-4111-8111-111111111111";
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||"/usr/bin/google-chrome",args:["--no-sandbox"]});try{
 const p=await browser.newPage({viewport:{width:390,height:844}});
 await p.setContent('<main><h2>Mis vacantes</h2><section id="admin" hidden></section></main>');
 await p.addScriptTag({path:path.resolve(__dirname,"../saas/recruiter/gc-catalog-admin.js")});
 await p.evaluate(({GC,A,B})=>{
  window.qa={context:{user:A,workspace:GC,role:"recruiter",active:true},allowed:false,rpcs:[],recorded:0,hold:false};
  const q=window.qa;
  const v={id:"22222222-2222-4222-8222-222222222222",code:"GC-QA",title:"Vacante QA",location:"Zona QA",target:10,status:"active",assigned_to_me:false};
  window.qaControl=window.cl360GcCatalogAdmin.mount(document.querySelector("#admin"),()=>q.context,async(name,args)=>{
   q.rpcs.push({name,args});if(name==="cl360_gc_catalog_admin_access")return {data:q.allowed?{enabled:true,workspace_id:GC,actor_id:A}:{enabled:false},error:null};
   if(name==="cl360_gc_catalog_admin_snapshot"){if(q.hold)await new Promise(r=>q.release=r);return {data:{workspace_id:GC,actor_id:A,vacancies:[v]},error:null};}
   return {data:{ok:true},error:null};
  },async()=>{q.recorded++;});
  window.confirm=()=>true;
 },{GC,A,B});
 await p.evaluate(()=>window.qaControl.enter());assert.equal(await p.locator("#admin").isVisible(),false);
 await p.evaluate(({B})=>{qa.context.workspace=B;qa.allowed=true;qa.rpcs=[];return qaControl.enter();},{B});assert.equal(await p.evaluate(()=>qa.rpcs.length),0);
 await p.evaluate(({GC})=>{qa.context.workspace=GC;return qaControl.enter();},{GC});await p.getByRole("heading",{name:"Administración de vacantes"}).waitFor();
 assert.equal(await p.getByRole("spinbutton").count(),6);for(const z of ["Miravalle","San Agustín","Zona del Parián","Revolución","Zona de Colón / Centro Sur"])assert.equal(await p.getByRole("spinbutton",{name:z,exact:true}).inputValue(),"10");
 await p.getByRole("checkbox",{name:/Confirmo que las plazas/}).check();
 await p.getByRole("button",{name:"Conciliar y asignarme las cinco vacantes"}).click();
 await p.waitForFunction(()=>qa.recorded===1);const batch=await p.evaluate(()=>qa.rpcs.filter(x=>x.name==="cl360_gc_catalog_admin_reconcile"));
 assert.equal(batch.length,1);assert.equal(batch[0].args.p_workspace,GC);assert.equal(batch[0].args.p_targets.length,5);assert.ok(batch[0].args.p_targets.every(x=>x.target===10));
 await p.evaluate(()=>{qa.hold=true;void qaControl.enter();});await p.waitForFunction(()=>typeof qa.release==="function");
 await p.evaluate(({B})=>{qa.context.workspace=B;qaControl.reset();qa.release();},{B});await p.locator("#admin").waitFor({state:"hidden"});assert.equal(await p.locator("#admin").textContent(),"");
 console.log("G&C catalog capability UI: exact gate, 5x10 explicit click, tenant change race and denial PASS");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
