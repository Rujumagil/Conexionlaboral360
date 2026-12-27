import {test} from "node:test";import assert from "node:assert/strict";import {readFile} from "node:fs/promises";import vm from "node:vm";
const code=await readFile(new URL("../saas/recruiter/thay-common-review.js",import.meta.url),"utf8");
const id=(n)=>"10000000-0000-4000-8000-"+String(n).padStart(12,"0");
const row={receipt_id:id(1),conversation_id:id(2),vacancy_id:id(3),state:"complete_review",application_created:false};
function fake(){return {children:[],hidden:true,append(...n){this.children.push(...n)},replaceChildren(){this.children=[]},setAttribute(){}}}
const pending=()=>new Promise(r=>setImmediate(r));
test("valid queue and permission-scoped optional panel, no auto issue",async()=>{
 const host=fake(),ctx={active:true,role:"recruiter",user:id(4),workspace:id(5),catalog:[]},calls=[];
 const win={confirm:()=>true};const env={window:win,document:{createElement:()=>fake()},URL,Date};vm.runInNewContext(code,env);
 assert.equal(win.cl360CommonThayReview.validRows([row]),true);assert.equal(win.cl360CommonThayReview.validRows([row,row]),false);
 const panel=win.cl360CommonThayReview.mount(host,()=>ctx,async(name,args)=>{calls.push([name,args]);return {data:[row]};},()=>{});
 panel.enter();await pending();assert.equal(host.hidden,false);assert.equal(calls.length,3);assert.equal(calls[0][0],"cl360_thay_review_queue");
 panel.reset();assert.equal(host.hidden,true);assert.equal(host.children.length,0);
});
test("stale response or missing RPC does not present other workspace links",async()=>{
 const host=fake(),ctx={active:true,role:"recruiter",user:id(4),workspace:id(5)},win={};vm.runInNewContext(code,{window:win,document:{createElement:()=>fake()},Date});
 let release;const panel=win.cl360CommonThayReview.mount(host,()=>ctx,name=>name==='cl360_thay_registered_queue'?Promise.resolve({data:[]}):name==='cl360_thay_portal_readiness'?Promise.resolve({data:{eligible_vacancies:0,actor_ready:false}}):new Promise(r=>release=r),()=>{});
 panel.enter();await pending();ctx.workspace=id(6);release({data:[row]});await pending();assert.equal(host.hidden,true);
 panel.reset();
});
