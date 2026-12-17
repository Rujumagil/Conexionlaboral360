const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
(async()=>{
 const {PGlite}=await import('@electric-sql/pglite');const db=new PGlite();
 const ws='c7ab2a78-08e0-4a29-8a3b-fadaf244002f',other='00000000-0000-0000-0000-000000000009',a='10000000-0000-0000-0000-000000000001',b='10000000-0000-0000-0000-000000000002';
 const id=n=>'20000000-0000-0000-0000-'+String(n).padStart(12,'0');
 try{
 await db.exec("create role authenticated;create role anon;create role service_role;create schema auth;create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.actor',true),'')::uuid$$;create table public.workspaces(id uuid,status text);create table public.workspace_members(workspace_id uuid,user_id uuid,status text,role text);create table public.contacts(id uuid,workspace_id uuid,display_name text,first_name text,last_name text);create table public.conversations(id uuid,workspace_id uuid,assigned_user_id uuid,channel text,status text,contact_id uuid,last_message_at timestamptz,last_message_preview text);create function public.cl360_messenger_inbox(p_conversation uuid) returns jsonb language sql stable security definer as $$select jsonb_build_array(jsonb_build_object('id',p_conversation,'body','fixture history'))$$;");
 await db.query("insert into workspaces values($1,'active'),($2,'active')",[ws,other]);
 await db.query("insert into workspace_members values($1,$2,'active','sales'),($1,$3,'active','sales')",[ws,a,b]);
 for(const [n,w,u,ch,status] of [[1,ws,a,'messenger','open'],[2,ws,b,'messenger','open'],[3,other,a,'messenger','open'],[4,ws,a,'whatsapp','open'],[5,ws,a,'messenger','closed'],[6,ws,null,'messenger','open']])await db.query("insert into conversations values($1,$2,$3,$4,$5,null,now(),'preview')",[id(n),w,u,ch,status]);
 const sql=fs.readFileSync(path.join(__dirname,'../docs/cl360-saas-messenger-personal-center.sql'),'utf8');
 await db.exec(sql);await db.exec(sql);
 async function read(actor,conv=null){await db.exec('set role authenticated');try{await db.query("select set_config('test.actor',$1,false)",[actor]);return (await db.query('select public.cl360_messenger_my_inbox($1) result',[conv])).rows[0].result;}finally{await db.exec('reset role');}}
 assert.deepEqual((await read(a)).map(x=>x.id).sort(),[id(1),id(5)]);
 assert.deepEqual((await read(b)).map(x=>x.id),[id(2)]);
 assert.equal((await read(a,id(1)))[0].body,'fixture history');
 for(const n of [2,3,4,6])await assert.rejects(read(a,id(n)),/personal_inbox_unavailable/);
 await assert.rejects(read('',id(1)),/personal_inbox_unavailable/);
 const publicAccess=await db.query("select has_function_privilege('anon','public.cl360_messenger_my_inbox(uuid)','EXECUTE') a");assert.equal(publicAccess.rows[0].a,false);
 await db.query('update conversations set assigned_user_id=$1 where id=$2',[b,id(1)]);
 await assert.rejects(read(a,id(1)),/personal_inbox_unavailable/);
 assert.equal((await read(b,id(1)))[0].body,'fixture history');
 assert.deepEqual((await read(a)).map(x=>x.id),[id(5)]);
 console.log('PASS: personal history, closed allowed, cross-recruiter/company/channel denied, anonymous denied and reassignment revokes access');
 }finally{await db.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
