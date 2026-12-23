const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{chromium}=require('playwright-core');
const root=path.resolve(__dirname,'..'),A='00000000-0000-0000-0000-00000000000a',B='00000000-0000-0000-0000-00000000000b',ACTOR='10000000-0000-0000-0000-000000000006';
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',args:['--no-sandbox']});try{
 fs.mkdirSync('test-results/channel-inbox',{recursive:true});
 for(const width of [1440,390]){
 const p=await browser.newPage({viewport:{width,height:940},timezoneId:'America/Mexico_City'});let actualSends=0;const transportCalls=[];
 await p.route(/^https?:\/\//,r=>r.abort());await p.route('https://cdn.jsdelivr.net/**',r=>r.fulfill({status:200,contentType:'application/javascript',body:''}));
 await p.route('http://127.0.0.1:56431/**',async r=>{const u=new URL(r.request().url());let f=path.join(root,u.pathname.replace(/^\//,''));if(f.endsWith(path.sep))f=path.join(f,'index.html');if(!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404,body:'fixture not found'});const ext=path.extname(f);return r.fulfill({status:200,contentType:({'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml'})[ext]||'application/octet-stream',body:fs.readFileSync(f)});});
 await p.route('http://127.0.0.1:56432/**',async r=>{const req=r.request(),headers={'access-control-allow-origin':'http://127.0.0.1:56431','access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'POST, OPTIONS'};if(req.method()==='OPTIONS')return r.fulfill({status:204,headers});const data=req.postDataJSON();const action=new URL(req.url()).pathname.split('/').pop();transportCalls.push({action,data});let answer;
 if(action==='availability')answer=data.workspaceId===A&&data.conversationId==='thread-a'?{canSend:true,windowClosesAt:new Date(Date.now()+3600000).toISOString(),scopeClosesAt:new Date(Date.now()+600000).toISOString(),operatorMode:'GC_STAFF'}:{canSend:false,reason:'DISABLED'};
 else if(action==='send'){assert.equal(data.workspaceId,A);assert.equal(data.conversationId,'thread-a');assert.equal(data.body,'Mensaje ficticio de prueba');actualSends++;await p.evaluate(body=>qaSent.push(body),data.body);answer={outcome:'ACCEPTED_RECORDED'};}
 else throw Error('Unexpected transport');return r.fulfill({status:200,headers,contentType:'application/json',body:JSON.stringify(answer)});
 });
 await p.addInitScript(({A,B,ACTOR})=>{const session={user:{id:ACTOR},access_token:'qa-synthetic-session'};window.CL360_MESSENGER_QA_ENDPOINT='http://127.0.0.1:56432/api/cl360/saas/messenger';window.qaSent=[];window.qaCalls=[];const tagMap={};const fixture={
 [A]:[{id:'thread-a',display_name:'Alicia QA ficticia',last_message_preview:'Hola, me interesa la vacante.',last_message_at:'2026-12-23T16:00:00Z'},{id:'thread-a2',display_name:'Bruno QA ficticio',last_message_preview:'¿Cuál es el horario?',last_message_at:'2026-12-23T15:00:00Z'},{id:'thread-a3',display_name:'Carmen QA ficticia',last_message_preview:'Gracias por la información.',last_message_at:'2026-12-23T14:00:00Z'}],
 [B]:[{id:'thread-b',display_name:'Otra empresa QA',last_message_preview:'Mensaje en otro espacio',last_message_at:'2026-12-23T16:00:00Z'}]};
 window.supabase={createClient:()=>({auth:{onAuthStateChange(){},getSession:async()=>({data:{session}}),signOut:async()=>({error:null})},rpc:async(name,args={})=>{qaCalls.push({name,args});const ws=args.p_workspace;const list=fixture[ws]??[];
 if(name==='cl360_saas_my_workspaces')return{data:[{id:A,organization:'G&C QA',name:'Demostración',role:'recruiter'},{id:B,organization:'Otra empresa',name:'QA',role:'recruiter'}]};
 if(name==='cl360_saas_recruiter_snapshot')return{data:{workspace_id:ws,total:0,applications:[],counts:{}}};
 if(name==='cl360_saas_my_vacancies')return{data:[]};
 if(name==='cl360_saas_messenger_my_inbox'){
  if(args.p_conversation===null)return{data:list};
  if(!list.some(x=>x.id===args.p_conversation))return{error:true};
  const msg=[{id:'m1',direction:'incoming',body:'Hola, me interesa la vacante.',created_at:'2026-12-23T15:00:00Z'},{id:'m2',direction:'outgoing',body:'¡Hola! Cuéntame qué zona te interesa.',created_at:'2026-12-23T16:00:00Z'}];if(args.p_conversation==='thread-a')for(const [i,body] of qaSent.entries())msg.push({id:'send'+i,direction:'outgoing',body,created_at:'2026-12-23T16:01:00Z'});return{data:msg};
 }
 if(name==='cl360_saas_messenger_application_link')return{data:{application_id:null}};
 if(name==='cl360_saas_my_conversation_labels')return{data:{workspace_id:ws,recruiter_id:ACTOR,channel:'messenger',labels:list.map(r=>tagMap[r.id]).filter(Boolean)}};
 if(name==='cl360_saas_set_conversation_label'){if(!list.some(r=>r.id===args.p_conversation))return{error:true};const before=tagMap[args.p_conversation];if((before?.version??0)!==args.p_expected_version)return{error:true};const v={conversation_id:args.p_conversation,label:args.p_label,version:args.p_expected_version+1};tagMap[args.p_conversation]=v;return{data:{...v,changed:true}};}
 return{error:true};}})};
 },{A,B,ACTOR});
 await p.goto('http://127.0.0.1:56431/saas/recruiter/#conversaciones');await p.getByText('3 conversaciones visibles.',{exact:true}).waitFor();
 assert.equal(await p.locator('#messenger-threads button').count(),3);assert.equal(await p.locator('#messenger-detail').isVisible(),false);
 await p.evaluate(()=>document.getElementById('status').textContent='Vista QA · contactos y mensajes ficticios');
 await p.screenshot({path:'test-results/channel-inbox/list-'+width+'.png',fullPage:true});
 const mobile=width===390;await p.locator('#messenger-threads button').first().press('Enter');await p.getByText('Historial autorizado actualizado.',{exact:true}).waitFor();await p.getByText('Autorización verificada. Al enviar, tú tomas el control de la conversación.',{exact:true}).waitFor();
 assert.equal(await p.locator('#messenger-history .messenger-in').count(),1);assert.equal(await p.locator('#messenger-history .messenger-out').count(),1);assert.equal(await p.locator('#messenger-contact').innerText(),'Alicia QA ficticia');
 assert.equal(await p.locator('.inbox-list').isVisible(),!mobile);assert.equal(await p.locator('#inbox-back').isVisible(),mobile);
 await p.locator('#inbox-label-editor').selectOption('followup');await p.screenshot({path:'test-results/channel-inbox/pre-label-'+width+'.png'});await p.locator('#inbox-label-save').click();await p.getByText('Etiqueta guardada.',{exact:true}).waitFor();assert.equal(await p.locator('.inbox-tag').first().textContent(),'En seguimiento');
 assert.equal(await actualSends,0);await p.screenshot({path:'test-results/channel-inbox/chat-'+width+'.png',fullPage:true});
 if(mobile)await p.locator('#inbox-back').click();await p.locator('#inbox-label-filter').selectOption('followup');assert.equal(await p.locator('#messenger-threads button').count(),1);await p.locator('#inbox-label-filter').selectOption('all');if(mobile){await p.locator('#messenger-threads button').first().click();await p.getByText('Autorización verificada. Al enviar, tú tomas el control de la conversación.',{exact:true}).waitFor();}
 await p.locator('#cl360-compose-body').fill('Mensaje ficticio de prueba');await p.getByRole('button',{name:'Enviar respuesta'}).click();await p.getByText('Mensaje ficticio de prueba',{exact:true}).waitFor();assert.equal(actualSends,1);
 await p.locator('#inbox-label-editor').selectOption('');await p.locator('#inbox-label-save').click();await p.getByText('Etiqueta retirada.',{exact:true}).waitFor();assert.equal(await p.locator('.inbox-tag').count(),0);
 if(mobile)await p.locator('#inbox-back').click();
 await p.locator('#messenger-search').fill('Bruno');assert.equal(await p.locator('#messenger-threads button').count(),1);await p.locator('#messenger-threads button').first().click();await p.getByText('Historial autorizado actualizado.',{exact:true}).waitFor();await p.waitForFunction(()=>document.getElementById('cl360-compose-body').disabled===true);assert.equal(await p.locator('.messenger-composer').isVisible(),false);if(mobile)await p.locator('#inbox-back').click();
 await p.locator('#messenger-search').fill('');const before=transportCalls.length;await p.locator('[data-inbox-channel=whatsapp]').click();await p.getByText('WhatsApp todavía no está habilitado en esta bandeja.',{exact:true}).waitFor();assert.equal(await p.locator('#messenger-threads button').count(),0);await p.locator('[data-inbox-channel=web]').click();assert.equal(await p.locator('#messenger-threads button').count(),0);assert.equal(transportCalls.length,before);await p.locator('[data-inbox-channel=messenger]').click();assert.equal(await p.locator('#messenger-threads button').count(),3);
 await p.locator('#workspace').selectOption(B);await p.getByText('Otra empresa QA',{exact:true}).waitFor();assert.equal(await p.locator('#messenger-threads button').count(),1);assert.equal(await p.locator('#messenger-history li').count(),0);assert.equal(await p.getByText('Alicia QA ficticia',{exact:true}).count(),0);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 await p.getByRole('button',{name:'Cerrar sesión'}).click();await p.getByRole('button',{name:'Iniciar sesión'}).waitFor();assert.equal(await p.locator('#messenger-threads button').count(),0);assert.equal(await p.locator('#messenger-history li').count(),0);await p.close();
 }
 console.log('CL360 inbox desktop/mobile: two panes, channels, tags, safe composer/disabled, tenant switch PASS');
 }finally{await browser.close()}})().catch(e=>{console.error(e);process.exit(1)});
