const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const app=fs.readFileSync("crm/app.js","utf8");
function get(name){return app.match(new RegExp("function "+name+"\\([^\\n]*\\)\\{[\\s\\S]*?\\n\\}"))[0];}
const ctx=vm.createContext({});
vm.runInContext(app.match(/function messengerState\(x\)\{[^\n]*\}/)[0]+"\n"+get("dashboardInboxStats")+"\n"+get("dashboardCandidateSources")+"\n"+get("hasDeclaredIntake"),ctx);
const run=(fn,...args)=>JSON.parse(JSON.stringify(ctx[fn](...args)));
test("Bandeja unificada no cuenta duplicados de Messenger ni conversaciones ficticias de WhatsApp",()=>{
 const ext=[{id:"e1",candidate_id:"p1",status:"open"},{id:"e2",assigned_user_id:"a",status:"open"},{id:"e3",status:"closed"}];
 const internal=[{id:"i1",candidate_id:"p1",status:"waiting"},{id:"i2",candidate_id:"p2",status:"waiting"},{id:"i3",candidate_id:"p3",status:"waiting"},{id:"i4",candidate_id:"p1",status:"waiting",live_chat_enabled:true}];
 const people=[{id:"p2",screening_data:{source_channel:"whatsapp_manual"}}];
 const s=run("dashboardInboxStats",ext,internal,people,true,false);
 assert.equal(s.waiting,3);assert.equal(s.human,1);assert.equal(s.messenger,3);assert.deepEqual(s.visible.map(x=>x.id),["i3","i4"]);
 assert.equal(run("dashboardInboxStats",ext,internal,people,false,false).waiting,null);
 assert.equal(run("dashboardInboxStats",ext,internal,people,true,true).human,null);
});
test("Origen de expedientes no confunde chats y postulaciones",()=>assert.deepEqual(run("dashboardCandidateSources",[{source:"landing"},{source:"facebook"},{source:"whatsapp"},{source:"fly"}]),{whatsapp:1,messenger:1,web:1,other:1}));
test("Metadatos de registro no cuentan como preentrevista",()=>{
 assert.equal(ctx.hasDeclaredIntake({screening_data:{source_channel:"whatsapp_manual",review_mode:"human_confirmed"}}),false);
 assert.equal(ctx.hasDeclaredIntake({screening_data:{preferred_zone:"Zapopan"}}),true);
});