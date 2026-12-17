const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const code=fs.readFileSync(path.join(__dirname,'../mensajes/app.js'),'utf8');
function cut(a,b){const start=code.indexOf(a),end=code.indexOf(b,start+a.length);assert.ok(start>=0&&end>start);return code.slice(start,end);}
function fixture(handler='astrid'){
 const api=new Function(cut('let messengerSending=','function updateComposer()')+cut('function appendAndyDraftControls(','function appendCandidateLink(')+
 'return {appendAndyDraftControls,approveMessengerSend,messengerDraftNeedsApproval};');
 const events=[],elements=new Map(),keys=new Map();
 const make=()=>({children:[],value:'',textContent:'',append(...v){this.children.push(...v);},setAttribute(){},disabled:false});
 const user={id:'astrid'},t={id:'synthetic-1',externalId:'mock-meta-1',channel:'messenger',status:'human',handler_id:handler},threads=[t];
 let activeId=t.id,andyDraftBusy=false,approval=false,draftResolution=null,assignmentDuringSession=null;
 const harness=new Function('f','return function(){with(f){return ('+api.toString()+')();}}')({
  user,threads,URL:'https://mock.invalid',KEY:'fixture-only',crypto:{randomUUID:()=> 'request-demo'},
  get activeId(){return activeId;},get andyDraftBusy(){return andyDraftBusy;},set andyDraftBusy(v){andyDraftBusy=v;},
  document:{createElement:make},$:id=>{if(!elements.has(id))elements.set(id,make());return elements.get(id);},
  db:{auth:{getSession:async()=>{if(assignmentDuringSession){t.handler_id=assignmentDuringSession;assignmentDuringSession=null;}return {data:{session:{user,access_token:'fixture-only'}}};}},rpc:async(name,params)=>{events.push([name,params]);return {data:{next_topic:'greeting',job_slug:''}};}},
  fetch:async(url,o)=>{
   const payload=JSON.parse(o.body);events.push([url,payload]);
   if(url.endsWith('/cl360-messenger-draft')){
    if(draftResolution)await draftResolution;
    return {ok:true,json:async()=>({ok:true,draft:'Hola, gracias por escribirnos. ¿Qué turno buscas?'})};
   }
   if(url.endsWith('/cl360-send'))return {ok:true,json:async()=>({ok:true})};
   throw Error('Unexpected URL; fixture never calls real services');
  },
  confirm:x=>{events.push(['confirm',x]);return approval;},
  sessionStorage:{getItem:k=>keys.get(k)||null,setItem:(k,v)=>keys.set(k,v),removeItem:k=>keys.delete(k)},
  updateComposer(){},renderActions(){},resizeReply(){},refresh:async()=>{}
 })();
 const wrap=make();harness.appendAndyDraftControls(wrap,t);if(wrap.children[0])wrap.children[0].value='auto';
 const n=()=>events.filter(e=>e[0].endsWith?.('/cl360-send')).length;
 const input=()=>{if(!elements.has('reply'))elements.set('reply',make());return elements.get('reply');};
 input();
 return {t,wrap,events,input,n,ask:()=>wrap.children[1].onclick(),send:()=>harness.approveMessengerSend(t,input().value.trim()),allow:()=>{approval=true;},switch:()=>{activeId='another-thread';},delay:()=>{let release;draftResolution=new Promise(r=>{release=r;});return release;},changeOnSend:()=>{assignmentDuringSession='another-recruiter';}};
}
(async()=>{
 const f=fixture();
 assert.equal(f.wrap.children[1].textContent,'Sugerir con Andy');
 await f.ask();
 assert.match(f.events[0][0],/cl360_messenger_memory/);
 assert.equal(f.events[0][1].p_conversation,'mock-meta-1');
 assert.match(f.input().value,/Qué turno/);
 assert.equal(f.n(),0);
 f.input().value='Hola, ¿te interesa conocer el turno de día?';
 await f.send();assert.equal(f.n(),0);
 f.allow();await f.send();assert.equal(f.n(),1);
 const sent=f.events.find(e=>e[0].endsWith?.('/cl360-send'))[1];
 assert.deepEqual(sent,{conversationId:'mock-meta-1',requestId:'request-demo',body:'Hola, ¿te interesa conocer el turno de día?'});
 await f.send();assert.equal(f.n(),1);
 const other=fixture('another-recruiter');assert.equal(other.wrap.children.length,0);other.input().value='No permitido';await other.send();assert.equal(other.n(),0);
 const moved=fixture();await moved.ask();moved.allow();moved.changeOnSend();await moved.send();assert.equal(moved.n(),0);
 const stale=fixture(),release=stale.delay(),pending=stale.ask();for(let i=0;i<8&&!stale.events.some(e=>e[0].endsWith?.('/cl360-messenger-draft'));i++)await Promise.resolve();
 assert.ok(stale.events.some(e=>e[0].endsWith?.('/cl360-messenger-draft')));stale.switch();release();await pending;assert.equal(stale.input().value,'');assert.equal(stale.n(),0);
 console.log('PASS: assigned inbox, draft does not send, decline sends nothing, approved edit sends once, wrong owner and stale context blocked');
})().catch(e=>{console.error(e);process.exitCode=1;});