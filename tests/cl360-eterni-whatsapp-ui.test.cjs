const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
class Element{
 constructor(tag='div'){this.tagName=tag;this.children=[];this.dataset={};this.style={setProperty(){},removeProperty(){}};this.listeners={};this.value='';this.textContent='';this.hidden=false;this.scrollTop=0;this.scrollHeight=0;this.clientHeight=0;}
 append(...nodes){this.children.push(...nodes);}
 replaceChildren(...nodes){this.children=nodes;}
 addEventListener(name,fn){this.listeners[name]=fn;}
 setAttribute(){}
 querySelector(){return new Element();}
 querySelectorAll(selector){const all=[];for(const e of this.children){if(e.tagName===selector)all.push(e);all.push(...e.querySelectorAll(selector));}return all;}
 focus(){}
 click(){this.listeners.click?.();}
}
test('WhatsApp ACL, history, context reset and zero composer opens',async()=>{
 const ids=new Map(),get=id=>{if(!ids.has(id))ids.set(id,new Element());return ids.get(id);};
 const buttons=['all','messenger','whatsapp','web'].map(channel=>{const e=new Element('button');e.dataset.inboxChannel=channel;return e;});
 const doc={getElementById:get,querySelector:()=>null,querySelectorAll:()=>buttons,createElement:t=>new Element(t),hidden:false};
 let active=true,scope='official',opens=0,requests=[];
 const window={matchMedia:()=>({matches:false}),cl360MessengerComposer:{mount:()=>({reset(){},open(){opens++;},isPending:()=>false})}};
 const rpc=async(name,args)=>{requests.push({name,args});if(name==='cl360_saas_eterni_whatsapp_my_inbox'){
 if(args.p_workspace!=='official')return{error:{code:'42501'}};
 return args.p_conversation===null?{data:[{id:'wa-1',display_name:'Contacto QA',last_message_preview:'Hola QA',last_message_at:'2026-12-30T20:00:00Z'}]}:{data:[{id:'m1',direction:'incoming',body:'Hola QA',created_at:'2026-12-30T20:00:00Z'}]};
 }if(name==='cl360_saas_messenger_my_inbox')return{data:[]};return{error:true};};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../saas/recruiter/messenger.js'),'utf8'),{window,document:doc,Option:Element,setInterval:()=>1,clearInterval(){},Date,Map,Set});
 const app=window.cl360SaasMessenger.mount(()=>({user:'actor',workspace:scope,role:'recruiter',active}),rpc,()=>[],()=>{});
 const tick=()=>new Promise(resolve=>setImmediate(resolve));app.enter();await tick();buttons[2].click();await tick();
 assert.equal(get('messenger-threads').querySelectorAll('button').length,1);
 get('messenger-threads').querySelectorAll('button')[0].click();await tick();
 assert.equal(get('messenger-contact').textContent,'Contacto QA');assert.equal(get('inbox-contact-channel').textContent,'WhatsApp · Solo lectura');assert.equal(get('inbox-link').hidden,true);assert.equal(get('messenger-history').children[0].children[1].textContent,'Hola QA');assert.equal(opens,0);assert.equal(app.selectedReference(),null);
 assert.equal(requests.filter(r=>r.name==='cl360_saas_eterni_whatsapp_my_inbox').length,2);
 app.reset();scope='other';app.enter();await tick();buttons[2].click();await tick();assert.equal(get('messenger-threads').querySelectorAll('button').length,0);assert.equal(get('messenger-history').children.length,0);assert.equal(get('messenger-detail').hidden,true);assert.equal(opens,0);
 active=false;app.reset();
});