const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
const root=path.join(__dirname,"..");
const js=fs.readFileSync(path.join(root,"mensajes/app.js"),"utf8");
const sql=fs.readFileSync(path.join(root,"supabase/migrations/20261202205000_cl360_andy_handoff_outcome.sql"),"utf8");
const canReview=vm.runInNewContext(js.match(/function canReviewMessengerOutcome\([\s\S]*?\n\}/)[0]+"\ncanReviewMessengerOutcome");
test("Andy solo pregunta al responsable actual, con expediente real del mismo responsable",()=>{
 const thread={channel:"messenger",status:"human",handler_id:"astrid",candidate_id:"c1"};
 const candidate={id:"c1",assigned_user_id:"astrid"};
 assert.equal(canReview(thread,"astrid",candidate),true);
 for(const x of [{...thread,status:"waiting"},{...thread,status:"closed"},{...thread,handler_id:"otro"},{...thread,channel:"whatsapp"}])assert.equal(canReview(x,"astrid",candidate),false);
 assert.equal(canReview(thread,"astrid",{...candidate,assigned_user_id:"otro"}),false);
 assert.equal(canReview({...thread,candidate_id:"messenger:x"},"astrid",{...candidate,id:"messenger:x"}),false);
});
test("el resultado es un diálogo interno y solo guarda al enviar con confirmación",()=>{
 const ui=js.slice(js.indexOf("function appendMessengerOutcome"),js.indexOf("function renderActions"));
 assert.match(ui,/No se envía al candidato/);
 assert.match(ui,/slot\.isConnected.*data\?\.available/);
 assert.match(ui,/form\.onsubmit=async/);
 assert.match(ui,/!checked\.checked/);
 assert.match(ui,/p_expected_updated_at:snapshot\.updated_at/);
 assert.doesNotMatch(ui,/send_candidate_message|messenger_send|fetch\(/);
});
test("el procedimiento valida el control humano, el consentimiento y la fecha antes de cambiar la etapa",()=>{
 for(const phrase of ["c.assigned_user_id=actor","c.consent_at is not null","cl360_messenger_handoff_pilot","p.expires_at>statement_timestamp()","human_control_required","explicit_confirmation_required","stale_outcome","invalid_next_date","perform public.cl360_set_stage","existing_interview_requires_crm_review"])assert.ok(sql.includes(phrase),phrase);
 assert.ok(sql.indexOf("invalid_next_date")<sql.indexOf("perform public.cl360_set_stage"));
 assert.match(sql,/on conflict\(conversation_id\) do update/);
 assert.doesNotMatch(sql,/send_candidate_message|pg_net|http_post|cl360_weekly_work_records/i);
});
test("abrir la pregunta no cambia nada; enviar una entrevista exige fecha y confirmación",async()=>{
 const source=js.slice(js.indexOf("function canReviewMessengerOutcome"),js.indexOf("function renderActions"));
 const calls=[];
 const el=(tag,type)=>({tag,type,children:[],value:"",disabled:false,checked:false,
  append(...xs){this.children.push(...xs);},setAttribute(){},addEventListener(){},showModal(){},close(){this.closed=true;}});
 const document={createElement:el,createComment:()=>({isConnected:true,replaceWith(node){wrap.children[0]=node;}}),createTextNode:text=>({text}),body:el("body")};
 const record={id:"c1",full_name:"Ejemplo QA",assigned_user_id:"astrid"};
 const thread={id:"messenger:chat",externalId:"chat",channel:"messenger",status:"human",handler_id:"astrid",candidate_id:"c1"};
 const context={document,user:{id:"astrid"},activeId:thread.id,candidate:()=>record,refresh:async()=>{},$:()=>el("p"),fmt:String,db:{rpc:async(name,data)=>{
  calls.push({name,data});return {data:{available:true,stage:"new",outcome:data.p_outcome}};
 }}};
 const render=vm.runInNewContext(source+"\nappendMessengerOutcome",context);
 const wrap=el("div");render(wrap,thread);
 await new Promise(setImmediate);
 assert.equal(calls.length,1);
 assert.equal(calls[0].data.p_outcome,undefined);
 await wrap.children[0].children[2].onclick();
 assert.equal(calls.length,2);
 const dialog=document.body.children[0],form=dialog.children[2];
 const [choice,date,confirmation]=form.children;
 const result=choice.children[0];result.value="interview";result.onchange();
 const dateInput=date.children[1],checkbox=confirmation.children[0];
 await form.onsubmit({preventDefault(){}});
 assert.equal(calls.length,2);
 checkbox.checked=true;
 await form.onsubmit({preventDefault(){}});
 assert.equal(calls.length,2);
 const future=new Date(Date.now()+86400000);
 dateInput.value=new Date(future.getTime()-future.getTimezoneOffset()*60000).toISOString().slice(0,16);
 await form.onsubmit({preventDefault(){}});
 assert.equal(calls.length,3);
 assert.equal(calls[2].data.p_outcome,"interview");
 assert.equal(calls[2].data.p_confirm,true);
 assert.equal(calls[2].data.p_conversation,"chat");
 assert.equal(dialog.closed,true);
});
