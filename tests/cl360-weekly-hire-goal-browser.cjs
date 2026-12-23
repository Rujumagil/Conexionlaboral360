const {chromium}=require("playwright-core"),path=require("node:path"),assert=require("node:assert/strict");
const A="11111111-1111-4111-8111-111111111111",B="22222222-2222-4222-8222-222222222222",U="33333333-3333-4333-8333-333333333333";
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||"/usr/bin/google-chrome",args:["--no-sandbox"]});try{
 const p=await browser.newPage({viewport:{width:390,height:844}});await p.setContent('<section id="goal"><strong data-goal-label></strong><p data-goal-summary></p><progress value="0" max="1" hidden></progress><p data-goal-detail></p></section>');
 await p.addScriptTag({path:path.resolve(__dirname,"../saas/recruiter/weekly-hire-goal.js")});
 await p.evaluate(({A,B,U})=>{window.qa={context:{workspace:A,user:U},hold:false,fail:false};window.g=cl360WeeklyHireGoal.mount(document.querySelector("#goal"),()=>qa.context,async(name,args)=>{
  if(name!=="cl360_saas_my_weekly_hire_goal")throw Error();if(qa.hold)await new Promise(r=>qa.release=r);
  if(qa.fail)return {data:null,error:{code:"42501"}};
  const first=args.p_workspace===A;return {data:{workspace_id:args.p_workspace,recruiter_id:U,zone:"America/Mexico_City",source:"saas_recorded_events_v1",week_start:"2026-12-21",week_end_exclusive:"2026-12-28",as_of:"2026-12-23T15:00:00Z",confirmed_hires:first?2:0,target:first?5:null,remaining:first?3:null,percent:first?40:null},error:null};
 });},{A,B,U});
 await p.evaluate(()=>g.load());await p.getByText("2 / 5 contrataciones",{exact:true}).waitFor();await p.getByText("3 por lograr · 40% de cumplimiento",{exact:true}).waitFor();assert.equal(await p.locator("progress").evaluate(x=>x.value),2);
 await p.evaluate(({B})=>{qa.context.workspace=B;return g.load();},{B});await p.getByText("Meta no configurada",{exact:true}).waitFor();assert.equal(await p.locator("progress").isVisible(),false);assert.equal(await p.getByText("2 / 5 contrataciones",{exact:true}).count(),0);
 await p.evaluate(({A})=>{qa.context.workspace=A;qa.hold=true;void g.load();},{A});await p.waitForFunction(()=>typeof qa.release==="function");
 await p.evaluate(({B})=>{qa.context.workspace=B;g.reset();qa.release();},{B});assert.equal(await p.getByText("2 / 5 contrataciones",{exact:true}).count(),0);
 await p.evaluate(()=>{qa.fail=true;qa.hold=false;return g.load();});await p.getByText("Meta sin verificar",{exact:true}).waitFor();assert.equal(await p.locator("progress").isVisible(),false);
 console.log("Weekly goal UI: confirmed, unconfigured other tenant, stale read discarded, errors no assumed zero PASS");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
