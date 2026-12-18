const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
(async()=>{
 const {PGlite}=await import('@electric-sql/pglite');const db=new PGlite();
 const ws='c7ab2a78-08e0-4a29-8a3b-fadaf244002f',other='00000000-0000-0000-0000-000000000009',a='10000000-0000-0000-0000-000000000001',b='10000000-0000-0000-0000-000000000002';
 const restricted='10000000-0000-0000-0000-000000000003';
 const id=n=>'20000000-0000-0000-0000-'+String(n).padStart(12,'0');
 try{
 await db.exec("create role authenticated;create role anon;create role service_role;create schema auth;create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.actor',true),'')::uuid$$;create table auth.users(id uuid primary key);create table public.workspaces(id uuid primary key,status text);create table public.cl360_recruiter_profiles(workspace_id uuid,user_id uuid,status text);create table public.workspace_members(workspace_id uuid,user_id uuid,status text,role text);create table public.contacts(id uuid,workspace_id uuid,display_name text,first_name text,last_name text);create table public.conversations(id uuid,workspace_id uuid,assigned_user_id uuid,channel text,status text,contact_id uuid,last_message_at timestamptz,last_message_preview text,metadata jsonb);create table public.conversation_messages(id uuid,conversation_id uuid,workspace_id uuid,direction text,body text,message_type text,status text,created_at timestamptz);");
 await db.query("insert into workspaces values($1,'active'),($2,'active')",[ws,other]);
 await db.query("insert into workspace_members values($1,$2,'active','sales'),($1,$3,'active','sales')",[ws,a,b]);
 for(const [n,w,u,ch,status] of [[1,ws,a,'messenger','open'],[2,ws,b,'messenger','open'],[3,other,a,'messenger','open'],[4,ws,a,'whatsapp','open'],[5,ws,a,'messenger','closed'],[6,ws,null,'messenger','open'],[7,ws,restricted,'messenger','open'],[8,other,restricted,'messenger','open']])await db.query("insert into conversations values($1,$2,$3,$4,$5,null,now(),'preview')",[id(n),w,u,ch,status]);
 await db.query("insert into auth.users values($1)",[restricted]);
 await db.query("insert into workspace_members values($1,$2,'inactive','viewer')",[ws,restricted]);
 await db.query("insert into cl360_recruiter_profiles values($1,$2,'active')",[ws,restricted]);
 for(const [n,w,conv,body] of [[91,ws,1,'fixture history'],[92,ws,7,'own restricted chat'],[93,other,7,'other company must not appear']])
   await db.query("insert into conversation_messages values($1,$2,$3,'in',''||$4,'text','received',now())",[id(n),id(conv),w,body]);
 const sql=fs.readFileSync(path.join(__dirname,'../docs/cl360-saas-messenger-personal-center.sql'),'utf8');
 await db.exec(sql);await db.exec(sql);
 async function read(actor,conv=null){await db.exec('set role authenticated');try{await db.query("select set_config('test.actor',$1,false)",[actor]);return (await db.query('select public.cl360_messenger_my_inbox($1) result',[conv])).rows[0].result;}finally{await db.exec('reset role');}}
 assert.deepEqual((await read(a)).map(x=>x.id).sort(),[id(1),id(5)]);
 assert.deepEqual((await read(b)).map(x=>x.id),[id(2)]);
 assert.equal((await read(a,id(1)))[0].body,'fixture history');
 const pending={version:1,status:'pending_review',reason:'callback_requested'};
 const writeMarker=async(n,marker)=>db.query("update conversations set metadata=$1::jsonb where id=$2",[JSON.stringify({cl360_andy_handoff:marker,private_example:'must not be returned'}),id(n)]);
 await writeMarker(1,pending);
 await writeMarker(3,pending); // same actor, other tenant
 await writeMarker(4,pending); // same actor, wrong channel
 await writeMarker(5,pending); // same actor, closed
 await writeMarker(6,pending); // no recruiter assigned
 await writeMarker(7,{...pending,reason:'preinterview_ready'}); // specially granted recruiter
 await writeMarker(8,pending); // same restricted recruiter, different tenant
 const own=await read(a);
 assert.equal(own.find(x=>x.id===id(1)).andy_handoff_reason,'callback_requested');
 assert.equal(Object.hasOwn(own.find(x=>x.id===id(5)),'andy_handoff_reason'),false);
 assert.doesNotMatch(JSON.stringify(own),/private_example|must not be returned|pending_review/);
 assert.doesNotMatch(JSON.stringify(await read(b)),/andy_handoff_reason/);
 for(const bad of [null,'pending_review',[],{...pending,version:'1'},{...pending,status:'closed'},{...pending,reason:'free text'}, {...pending,phone:'never project extra keys'}]){
   await writeMarker(1,bad);
   assert.equal(Object.hasOwn((await read(a)).find(x=>x.id===id(1)),'andy_handoff_reason'),false);
 }
 await writeMarker(1,pending);
 assert.equal(Object.hasOwn((await read(a,id(1)))[0],'andy_handoff_reason'),false); // detail response still the original messages array
 for(const n of [2,3,4,6])await assert.rejects(read(a,id(n)),/personal_inbox_unavailable/);
 await assert.rejects(read('',id(1)),/personal_inbox_unavailable/);
 const publicAccess=await db.query("select has_function_privilege('anon','public.cl360_messenger_my_inbox(uuid)','EXECUTE') a");assert.equal(publicAccess.rows[0].a,false);
 await db.query('update conversations set assigned_user_id=$1 where id=$2',[b,id(1)]);
 await assert.rejects(read(a,id(1)),/personal_inbox_unavailable/);
 assert.equal((await read(b,id(1)))[0].body,'fixture history');
 assert.deepEqual((await read(a)).map(x=>x.id),[id(5)]);
 assert.equal((await read(b)).find(x=>x.id===id(1)).andy_handoff_reason,'callback_requested');
 await assert.rejects(read(restricted),/personal_inbox_unavailable/);
 await db.query("insert into cl360_messages_private.personal_inbox_access(workspace_id,user_id) values($1,$2)",[ws,restricted]);
 const restrictedInbox=await read(restricted);
 assert.deepEqual(restrictedInbox.map(x=>x.id),[id(7)]);
 assert.equal(restrictedInbox[0].andy_handoff_reason,'preinterview_ready');
 assert.deepEqual((await read(restricted,id(7))).map(x=>x.body),['own restricted chat']);
 for(const n of [1,2,6,8])await assert.rejects(read(restricted,id(n)),/personal_inbox_unavailable/);
 const stillInactive=await db.query("select status,role from workspace_members where user_id=$1",[restricted]);
 assert.deepEqual(stillInactive.rows,[{status:'inactive',role:'viewer'}]);
 await db.exec('set role authenticated');
 try{await assert.rejects(db.query("select * from cl360_messages_private.personal_inbox_access"),/permission denied/);}finally{await db.exec('reset role');}
 await db.query("update cl360_recruiter_profiles set status='inactive' where user_id=$1",[restricted]);
 await assert.rejects(read(restricted,id(7)),/personal_inbox_unavailable/);
 await db.query("update cl360_recruiter_profiles set status='active' where user_id=$1",[restricted]);
 await db.query("delete from cl360_messages_private.personal_inbox_access where user_id=$1",[restricted]);
 await assert.rejects(read(restricted),/personal_inbox_unavailable/);
 console.log('PASS: restricted membership is read-only, separately revocable, and cannot read another owner or tenant');
 console.log('PASS: personal history, closed allowed, cross-recruiter/company/channel denied, anonymous denied and reassignment revokes access');
 }finally{await db.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
