const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const s=fs.readFileSync(path.join(__dirname,'../mensajes/app.js'),'utf8');
const start=s.indexOf('function personalDraftScope('),end=s.indexOf('function appendCandidateLink(',start);assert.ok(start>=0&&end>start);
function fixture({reassign=false}={}){
 const user={id:'astrid-test'},t={id:'messenger:demo',externalId:'demo',channel:'messenger',status:'human',handler_id:user.id};
 const nodes=new Map(),events=[];const create=()=>({value:'',textContent:'',children:[],append(...v){this.children.push(...v);},setAttribute(){}});
 const get=k=>{if(!nodes.has(k))nodes.set(k,create());return nodes.get(k);};get('reply');
 let confirmations=0;
 const args={personalMessenger:true,user,activeId:t.id,threads:[t],andyDraftBusy:false,messengerSending:false,$:get,
  document:{createElement:create},WS:'qa-workspace',URL:'https://mock.invalid',KEY:'mock-only',messengerPending:()=>false,
  db:{auth:{getSession:async()=>({data:{session:{user,access_token:'fixture-only'}}})},rpc:async(name,p)=>{
   events.push([name,p]);
   if(name==='cl360_messenger_my_inbox')return {data:++confirmations===2&&reassign?[]:[{id:'demo',assigned_user_id:user.id,status:'open'}]};
   if(name==='cl360_messenger_memory')return {data:{next_topic:'greeting'}};
   throw Error('Unexpected RPC');
  }},
  fetch:async url=>{events.push([url]);if(!url.endsWith('/cl360-messenger-draft'))throw Error('No send allowed');return {ok:true,json:async()=>({ok:true,draft:'Hola, gracias por tu mensaje.'})};},
  resizeReply(){},updateComposer(){},renderActions(){throw Error('Personal inbox cannot load shared actions');},confirm:()=>true};
 const api=new Function('fixture','with(fixture){'+s.slice(start,end)+';return {appendAndyDraftControls};}')(args);
 const wrap=create();api.appendAndyDraftControls(wrap,t);wrap.children[0].value='auto';
 return {ask:()=>wrap.children[1].onclick(),events,reply:()=>get('reply').value};
}
(async()=>{
 const f=fixture();await f.ask();assert.equal(f.reply(),'Hola, gracias por tu mensaje.');assert.deepEqual(f.events.map(x=>x[0]),['cl360_messenger_my_inbox','cl360_messenger_memory','https://mock.invalid/functions/v1/cl360-messenger-draft','cl360_messenger_my_inbox']);
 const revoked=fixture({reassign:true});await revoked.ask();assert.equal(revoked.reply(),'');
 assert.match(s,/if\(personalMessenger\)return;\s*const t=threads\.find/);
 console.log('PASS: owned draft is displayed without sending and a reassigned thread does not receive the suggestion');
})().catch(e=>{console.error(e);process.exitCode=1;});