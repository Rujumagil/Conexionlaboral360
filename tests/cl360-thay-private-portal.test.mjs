import {test} from "node:test";import assert from "node:assert/strict";import {extractToken,requestPortal,mount} from "../postular/privado/portal.mjs";
const token="12345678-1234-4321-8123-123456789abc";
test("token fragment only, reject extra query keys",()=>{assert.equal(extractToken("#token="+token),token);assert.equal(extractToken("#token="+token+"&other=x"),null);assert.equal(extractToken("#bad"),null);});
test("POST exact server, secret not in URL, no cookies or referrer",async()=>{const body={action:"details",token};const r=await requestPortal(body,async(url,init)=>{assert.equal(url,"https://app.proyectocompas.app/api/public/cl360/registration");assert.equal(init.credentials,"omit");assert.equal(init.referrerPolicy,"no-referrer");assert.deepEqual(JSON.parse(init.body),body);return new Response(JSON.stringify({status:"ready"}));});assert.equal(r.status,"ready");});
test("fragment removed before first network request and explicit consent before submit",async()=>{
 const nodes=new Map();for(const id of ["form","status","send","full-name","phone","consent","vacancy","notice"])nodes.set(id,{hidden:true,value:"",checked:false,reset(){this.resetCalled=true},addEventListener(k,v){this[k]=v;}});
 let stripped=false,calls=[];
 const doc={getElementById:id=>nodes.get(id)},loc={hash:"#token="+token,pathname:"/postular/privado/"},hist={replaceState(a,b,c){assert.equal(c,loc.pathname);stripped=true}};
 await mount(doc,loc,hist,async body=>{assert.equal(stripped,true);calls.push(body);return body.action==="details"?{status:"ready",title:"QA",noticeUrl:"https://example.invalid/notice",noticeVersion:"qa",expiresAt:new Date(Date.now()+60000).toISOString()}:{status:"registered"};});
 const e={preventDefault(){}};
 await nodes.get("form").submit(e);assert.equal(calls.length,1);
 nodes.get("consent").checked=true;nodes.get("full-name").value="Persona QA";nodes.get("phone").value="0000000000";await nodes.get("form").submit(e);
 assert.equal(calls.length,2);assert.equal(calls[1].confirm,true);assert.equal(nodes.get("form").hidden,true);assert.ok(nodes.get("form").resetCalled);
});
