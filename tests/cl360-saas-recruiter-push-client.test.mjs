import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import fs from 'node:fs';
const worker=fs.readFileSync(new URL('../saas/recruiter/sw.js',import.meta.url),'utf8');
const clientJs=fs.readFileSync(new URL('../saas/recruiter/recruiter-push.js',import.meta.url),'utf8');
test('push payload only known count categories, notification click restricted to app',async()=>{
 const listeners={},notifications=[],opened=[],self={registration:{scope:'https://conexionlaboral360.app/saas/recruiter/',showNotification:async(...a)=>notifications.push(a)},addEventListener:(t,fn)=>listeners[t]=fn,clients:{matchAll:async()=>[],openWindow:async u=>opened.push(u)}};
 vm.runInNewContext(worker,{self,URL,Response});
 let promise;listeners.push({data:{json:()=>({type:'cl360-recruiter',counts:{message:2,unknown:'Sensitive text',test:0},title:'private candidate'})},waitUntil:p=>promise=p});await promise;
 assert.equal(notifications.length,1);assert.equal(notifications[0][1].body,'2 · Mensajes nuevos');assert.equal(notifications[0][1].data.area,'conversaciones');
 listeners.notificationclick({notification:{data:{area:'https://evil.invalid'},close(){}},waitUntil:p=>promise=p});assert.equal(opened.length,0);
 listeners.notificationclick({notification:{data:{area:'conversaciones'},close(){}},waitUntil:p=>promise=p});await promise;assert.equal(opened[0],'https://conexionlaboral360.app/saas/recruiter/#conversaciones');
 listeners.push({data:{json:()=>({type:'cl360-recruiter',counts:{intake:1}})},waitUntil:p=>promise=p});await promise;assert.equal(notifications[1][1].data.area,'thay');
});
test('explicit enable gesture, selected workspace, test and disable; no registration on load',async()=>{
 const nodes={};for(const id of ['recruiter-push-settings','recruiter-push-status','recruiter-push-enable','recruiter-push-disable','recruiter-push-test'])nodes[id]={addEventListener:(e,f)=>nodes[id][e]=f};
 let ctx={user:'qa-user',workspace:'qa-workspace',role:'recruiter',active:true},isEnabled=false,sub=null,permissionCalls=0,calls=[];
 const registration={scope:'https://conexionlaboral360.app/saas/recruiter/',active:{},update:async()=>{},pushManager:{getSubscription:async()=>sub,subscribe:async()=>sub={endpoint:'https://fcm.googleapis.com/fcm/send/qa',toJSON:()=>({keys:{p256dh:'a'.repeat(87),auth:'b'.repeat(22)}}),unsubscribe:async()=>{sub=null;}}}};
 const Notification={permission:'default',requestPermission:async()=>{permissionCalls++;Notification.permission='granted';return 'granted'}};
 const window={isSecureContext:true,Notification,PushManager:{}},navigator={serviceWorker:{getRegistration:async()=>registration,ready:Promise.resolve(registration)}};
 const client={auth:{getSession:async()=>({data:{session:{user:{id:ctx.user},access_token:'qa'}}})},rpc:async(name,a)=>{calls.push(a);if(a.p_action==='enable')isEnabled=true;if(['disable','disable_all'].includes(a.p_action))isEnabled=false;return{data:{ok:true,enabled:isEnabled}}}};
 vm.runInNewContext(clientJs,{window,navigator,Notification,document:{getElementById:id=>nodes[id]},location:{href:registration.scope},URL,Uint8Array,atob,AbortSignal,setTimeout,fetch:async()=>({ok:true,json:async()=>({ok:true,publicKey:'A'.repeat(87)})})});
 const p=window.cl360RecruiterPush.mount({client,url:'https://db.invalid',key:'qa',context:()=>ctx});await p.sync();assert.equal(permissionCalls,0);assert.deepEqual(calls.map(a=>a.p_action),['status']);
 const tick=()=>new Promise(r=>setImmediate(r));nodes['recruiter-push-enable'].click();await tick();assert.equal(permissionCalls,1);assert.equal(isEnabled,true);assert.equal(calls.at(-1).p_workspace,'qa-workspace');assert.match(nodes['recruiter-push-status'].textContent,/Avisos activos/);
 nodes['recruiter-push-test'].click();await tick();assert.equal(calls.at(-1).p_action,'test');
 nodes['recruiter-push-disable'].click();await tick();assert.equal(isEnabled,false);assert.equal(calls.at(-1).p_action,'disable');
 ctx={...ctx,workspace:'other'};p.reset();assert.equal(nodes['recruiter-push-settings'].hidden,true);
});
