const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{chromium}=require('playwright-core');
const root=path.resolve(__dirname,'..'),A='00000000-0000-0000-0000-00000000000a',B='00000000-0000-0000-0000-00000000000b',ACTOR='10000000-0000-0000-0000-000000000006';
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',args:['--no-sandbox']});try{
 fs.mkdirSync('test-results/mobile-chats',{recursive:true});
 for(const width of [320,390,412]){
 const p=await browser.newPage({viewport:{width,height:844},timezoneId:'America/Mexico_City'});let actualSends=0;let releaseSend;const sendGate=new Promise(resolve=>{releaseSend=resolve});const transportCalls=[];
 await p.route(/^https?:\/\//,r=>r.abort());await p.route('https://cdn.jsdelivr.net/**',r=>r.fulfill({status:200,contentType:'application/javascript',body:''}));
 await p.route('http://127.0.0.1:56431/**',async r=>{const u=new URL(r.request().url());let f=path.join(root,u.pathname.replace(/^\//,''));if(f.endsWith(path.sep))f=path.join(f,'index.html');if(!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404,body:'fixture not found'});const ext=path.extname(f);return r.fulfill({status:200,contentType:({'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml'})[ext]||'application/octet-stream',body:fs.readFileSync(f)});});
 await p.route('http://127.0.0.1:56432/**',async r=>{const req=r.request(),headers={'access-control-allow-origin':'http://127.0.0.1:56431','access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'POST, OPTIONS'};if(req.method()==='OPTIONS')return r.fulfill({status:204,headers});const data=req.postDataJSON();const action=new URL(req.url()).pathname.split('/').pop();transportCalls.push({action,data});let answer;
 if(action==='availability'){const e=new Date(Date.now()+23*3600000).toISOString();answer=data.workspaceId===A&&data.conversationId==='thread-a'?{canSend:true,windowClosesAt:e,scopeClosesAt:e,operatorMode:'GC_STAFF'}:{canSend:false,reason:'DISABLED'};}
 else if(action==='send'){assert.equal(data.workspaceId,A);assert.equal(data.conversationId,'thread-a');assert.equal(data.body,'Mensaje ficticio de prueba');actualSends++;await sendGate;await p.evaluate(body=>qaSent.push(body),data.body);answer={outcome:'ACCEPTED_RECORDED'};}
 else throw Error('Unexpected transport');return r.fulfill({status:200,headers,contentType:'application/json',body:JSON.stringify(answer)});
 });
 await p.addInitScript(({A,B,ACTOR})=>{Object.defineProperty(navigator,'standalone',{value:true});const originalSetInterval=window.setInterval;window.setInterval=(fn,delay,...args)=>{if(delay===20000)window.qaInboxTick=()=>fn(...args);return originalSetInterval(fn,delay,...args)};window.qaIncoming=false;window.qaRevoked=false;window.qaHold=false;const session={user:{id:ACTOR},access_token:'qa-synthetic-session'};window.CL360_MESSENGER_QA_ENDPOINT='http://127.0.0.1:56432/api/cl360/saas/messenger';window.qaSent=[];window.qaCalls=[];const tagMap={};const fixture={
 [A]:[{id:'thread-a',display_name:'Alicia QA ficticia',last_message_preview:'Hola, me interesa la vacante.',last_message_at:'2026-12-23T16:00:00Z'},{id:'thread-a2',display_name:'Bruno QA ficticio',last_message_preview:'¿Cuál es el horario?',last_message_at:'2026-12-23T15:00:00Z'},{id:'thread-a3',display_name:'Carmen QA ficticia',last_message_preview:'Gracias por la información.',last_message_at:'2026-12-23T14:00:00Z'}],
 [B]:[{id:'thread-b',display_name:'Otra empresa QA',last_message_preview:'Mensaje en otro espacio',last_message_at:'2026-12-23T16:00:00Z'}]};
 window.supabase={createClient:()=>({auth:{onAuthStateChange(){},getSession:async()=>({data:{session}}),signOut:async()=>({error:null})},rpc:async(name,args={})=>{qaCalls.push({name,args});const ws=args.p_workspace;const list=fixture[ws]??[];
 if(name==='cl360_saas_my_workspaces')return{data:[{id:A,organization:'G&C QA',name:'Demostración',role:'recruiter'},{id:B,organization:'Otra empresa',name:'QA',role:'recruiter'}]};
 if(name==='cl360_saas_recruiter_snapshot')return{data:{workspace_id:ws,total:0,applications:[],counts:{}}};
 if(name==='cl360_saas_my_vacancies')return{data:[]};
 if(name==='cl360_saas_messenger_my_inbox'){
  if(args.p_conversation===null){if(qaHold&&ws===A){await new Promise(resolve=>window.qaReleasePoll=resolve);};return{data:qaRevoked&&ws===A?[]:list.map(x=>x.id==='thread-a'&&qaIncoming?{...x,last_message_preview:'Sí, tengo disponibilidad de horario.',last_message_at:'2026-12-23T16:02:00Z'}:x)};}
  if(qaRevoked&&ws===A)return{error:{code:'42501'}};
  if(!list.some(x=>x.id===args.p_conversation))return{error:true};
  const msg=[{id:'m1',direction:'incoming',body:'Hola, me interesa la vacante.',created_at:'2026-12-23T15:00:00Z'},{id:'m2',direction:'outgoing',body:'¡Hola! Cuéntame qué zona te interesa.',created_at:'2026-12-23T16:00:00Z'}];if(args.p_conversation==='thread-a')for(const [i,body] of qaSent.entries())msg.push({id:'send'+i,direction:'outgoing',status:'sent',body,created_at:'2026-12-23T16:01:00Z'});if(args.p_conversation==='thread-a'&&qaIncoming)msg.push({id:'m3',direction:'incoming',body:'Sí, tengo disponibilidad de horario.',created_at:'2026-12-23T16:02:00Z'});return{data:msg};
 }
 if(name==='cl360_saas_messenger_thay_states')return{data:{workspace_id:ws,recruiter_id:ACTOR,supported:true,states:list.map((r,i)=>({conversation_id:r.id,state:i===0?'human_pending':i===1?'active':'off'}))}};
 if(name==='cl360_saas_messenger_application_link')return{data:{application_id:null}};
 if(name==='cl360_saas_my_conversation_labels')return{data:{workspace_id:ws,recruiter_id:ACTOR,channel:'messenger',labels:list.map(r=>tagMap[r.id]).filter(Boolean)}};
 if(name==='cl360_saas_set_conversation_label'){if(!list.some(r=>r.id===args.p_conversation))return{error:true};const before=tagMap[args.p_conversation];if((before?.version??0)!==args.p_expected_version)return{error:true};const v={conversation_id:args.p_conversation,label:args.p_label,version:args.p_expected_version+1};tagMap[args.p_conversation]=v;return{data:{...v,changed:true}};}
 return{error:true};}})};
 },{A,B,ACTOR});

 await p.goto('http://127.0.0.1:56431/saas/recruiter/#conversaciones');await p.getByText('3 conversaciones visibles.',{exact:true}).waitFor();
 await p.evaluate(()=>document.getElementById('status').textContent='Demostración · contactos y mensajes ficticios');
 assert.equal(await p.locator('#messenger-refresh').isVisible(),false);assert.equal(await p.locator('#inbox-refresh-mobile').isVisible(),false);
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 await p.evaluate(()=>scrollTo(0,0));await p.screenshot({path:'test-results/mobile-chats/list-'+width+'.png'});
 await p.locator('#messenger-threads button').first().click();await p.getByText('Autorización verificada. Al enviar, tú tomas el control de la conversación.',{exact:true}).waitFor();
 assert.equal(await p.locator('#messenger-detail').isVisible(),true);assert.equal(await p.locator('#recruiter-mobile').isVisible(),false);assert.equal(await p.locator('#workspace').isVisible(),false);
 assert.match(await p.locator('#inbox-response-window').innerText(),/⏱ 2[23]:/);
 await p.locator('#cl360-compose-body').fill('Borrador ficticio, no enviar');await p.evaluate(()=>{window.originalComposer=document.getElementById('cl360-compose-body');qaIncoming=true;qaInboxTick();});
 await p.locator('#messenger-history [data-message-id=m3]').waitFor();
 await p.getByText('Autorización verificada. Al enviar, tú tomas el control de la conversación.',{exact:true}).waitFor();
 assert.equal(await p.locator('#cl360-compose-body').inputValue(),'Borrador ficticio, no enviar');assert.equal(await p.evaluate(()=>originalComposer===document.getElementById('cl360-compose-body')),true);
 const historyCount=await p.locator('#messenger-history li').count();
 await p.evaluate(()=>qaInboxTick());await p.waitForTimeout(150);assert.equal(await p.locator('#messenger-history li').count(),historyCount);
 assert.equal(await p.evaluate(()=>{const b=document.getElementById('cl360-compose-body').getBoundingClientRect();return b.bottom<=innerHeight&&b.left>=0&&document.documentElement.scrollWidth<=innerWidth+1}),true);
 await p.screenshot({path:'test-results/mobile-chats/chat-'+width+'.png'});
 await p.locator('#inbox-chat-options summary').click();assert.equal(await p.locator('#inbox-label-editor').isVisible(),true);await p.screenshot({path:'test-results/mobile-chats/options-'+width+'.png'});await p.locator('#inbox-chat-options summary').click();
 // Revocation from fresh sidebar closes the chat, removes drafts from view and never sends.
 await p.evaluate(()=>{qaRevoked=true;qaInboxTick()});await p.getByText('No hay conversaciones habilitadas en este espacio.',{exact:true}).waitFor();assert.equal(await p.locator('#messenger-detail').isVisible(),false);assert.equal(await p.locator('#messenger-history li').count(),0);
 // Delayed mobile refresh cannot repopulate another workspace.
 await p.evaluate(()=>{qaRevoked=false;qaHold=true;qaInboxTick()});await p.waitForFunction(()=>typeof qaReleasePoll==='function');
 await p.locator('#workspace').selectOption(B);await p.getByText('Otra empresa QA',{exact:true}).waitFor({timeout:5000});
 await p.evaluate(()=>{qaHold=false;qaReleasePoll?.()});await p.waitForTimeout(100);
 assert.equal(await p.locator('#messenger-threads button').count(),1);assert.doesNotMatch(await p.locator('#messenger-threads').innerText(),/Alicia/);
 assert.equal(actualSends,0);assert.equal(transportCalls.filter(x=>x.action==='send').length,0);
 await p.close();
 }
 console.log('CL360 mobile chat 320/390/412: inbox, exclusive thread, clock, auto-poll, preserved draft, revocation, stale scope, no sends PASS');
 }finally{await browser.close()}})().catch(e=>{console.error(e);process.exit(1)});
