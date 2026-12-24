const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const script=fs.readFileSync(__dirname+'/../saas/recruiter/messenger-followup-review.js','utf8');
const els=new Map();
function el(){return {hidden:false,disabled:false,dataset:{},textContent:'',addEventListener(n,cb){this[n]=cb}}}
const window={},document={getElementById(id){if(!els.has(id))els.set(id,el());return els.get(id)},createElement(){return el()}};
vm.runInNewContext(script,{window,document,Object,Map,Set,Date,JSON});
const {validate,create}=window.cl360MessengerFollowupReview;
const scope={workspace:'A',user:'u'},row={conversation_id:'thread',state:'urgent',received_at:'2026-01-01T00:00:00.000Z',proposal_recorded:false,dispatch_enabled:false};
const res=(states=[row],s=scope)=>({data:{workspace_id:s.workspace,recruiter_id:s.user,dispatch_enabled:false,states}});
test('exact tenant and known thread only',()=>{assert.equal(validate(res(),scope,new Set(['thread'])).size,1);assert.equal(validate(res(),scope,new Set()).size,0);assert.equal(validate(res(),{...scope,workspace:'B'},new Set(['thread'])),null)});
test('invalid payload rejected',()=>{for(const r of [res([row,row]),res([{...row,state:'unknown'}]),res([{...row,dispatch_enabled:true}]),res([{...row,received_at:'bad'}])])assert.equal(validate(r,scope,new Set(['thread'])),null)});
test('only internal proposal RPC, no sending; duplicate blocked',async()=>{let calls=[],saved=false;const module=create({scope:()=>scope,selected:()=>({id:'thread'}),threads:()=>[{id:'thread'}],onUpdate:()=>{},rpc:async(name,args)=>{calls.push([name,args]);if(name.endsWith('propose')){saved=true;return {data:{conversation_id:'thread',proposal_recorded:true,dispatch_enabled:false}}}return res([{...row,proposal_recorded:saved}])}});
 await module.refresh();assert.equal(module.state('thread').state,'urgent');els.get('inbox-followup-propose').click();await new Promise(r=>setImmediate(r));assert.equal(module.state('thread').proposal_recorded,true);els.get('inbox-followup-propose').click();await new Promise(r=>setImmediate(r));assert.equal(calls.filter(x=>x[0].endsWith('propose')).length,1);assert(calls.every(x=>/followup_(review|propose)$/.test(x[0])));});
test('stale scope and reset hide async response',async()=>{let sc=scope,finish;const module=create({scope:()=>sc,selected:()=>({id:'thread'}),threads:()=>[{id:'thread'}],onUpdate:()=>{},rpc:()=>new Promise(r=>finish=r)});const p=module.refresh();sc={workspace:'B',user:'v'};module.reset();finish(res());await p;assert.equal(module.state('thread'),null);});
test('mirrored inbox never reads or proposes',async()=>{let calls=0;const module=create({scope:()=>({...scope,mirrored:true}),selected:()=>({id:'thread'}),threads:()=>[{id:'thread'}],onUpdate:()=>{},rpc:()=>{calls++;return res()}});await module.refresh();els.get('inbox-followup-propose').click();assert.equal(calls,0);assert.equal(module.badge('thread'),null)});
