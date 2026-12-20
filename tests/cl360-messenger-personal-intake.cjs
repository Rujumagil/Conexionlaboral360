const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const test = require('node:test');

test('registro personal: consentimiento, alcance, reintento, duplicados e historial', async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  const ws='c7ab2a78-08e0-4a29-8a3b-fadaf244002f';
  const id=n=>'10000000-0000-0000-0000-'+String(n).padStart(12,'0');
  const dir=path.join(__dirname,'../docs');
  try {
    await db.exec(`
    create role anon;create role authenticated;create role service_role;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.actor',true),'')::uuid$$;
    create table auth.users(id uuid primary key);
    create table workspaces(id uuid primary key,status text);
    create table profiles(id uuid primary key);
    create table workspace_members(workspace_id uuid,user_id uuid,status text,role text);
    create table cl360_recruiter_profiles(workspace_id uuid,user_id uuid,status text,team_id uuid);
    create table contacts(id uuid,workspace_id uuid,display_name text,first_name text,last_name text);
    create table conversations(id uuid primary key,workspace_id uuid,channel text,assigned_user_id uuid,status text,contact_id uuid,last_message_at timestamptz,last_message_preview text);
    create table conversation_messages(id uuid,conversation_id uuid,workspace_id uuid,direction text,body text,message_type text,status text,created_at timestamptz);
    create table cl360_jobs(workspace_id uuid,slug text,status text,area text);
    create table cl360_candidates(id uuid primary key default gen_random_uuid(),workspace_id uuid,full_name text,phone text,job_slug text,area text,experience text,source text,stage text,consent_at timestamptz,assigned_user_id uuid,next_followup_at timestamptz,screening_data jsonb);
    create table cl360_messenger_candidate_links(conversation_id uuid primary key,workspace_id uuid,candidate_id uuid,linked_by uuid);
    create table cl360_followups(id uuid primary key default gen_random_uuid(),workspace_id uuid,candidate_id uuid,title text,due_at timestamptz,status text,assigned_user_id uuid,created_by uuid);
    create table cl360_events(workspace_id uuid,candidate_id uuid,kind text,origin text,actor_user_id uuid,note text);
    `);
    for (const row of [1,2,3]) {
      await db.query('insert into auth.users values($1)',[id(row)]);
      await db.query('insert into profiles values($1)',[id(row)]);
    }
    await db.query("insert into workspaces values($1,'active'),($2,'active')",[ws,id(10)]);
    await db.query("insert into workspace_members values($1,$2,'inactive','viewer'),($1,$3,'active','manager'),($2,$4,'active','manager')",[ws,id(1),id(2),id(3)]);
    await db.query("insert into cl360_recruiter_profiles values($1,$2,'active',$3)",[ws,id(1),id(20)]);
    for(const [n,w,u,ch,status] of [[30,ws,1,'messenger','open'],[31,ws,1,'messenger','open'],[32,ws,2,'messenger','open'],[33,id(10),1,'messenger','open'],[34,ws,1,'messenger','closed'],[35,ws,1,'whatsapp','open'],[36,ws,1,'messenger','open']])
      await db.query('insert into conversations(id,workspace_id,channel,assigned_user_id,status) values($1,$2,$3,$4,$5)',[id(n),w,ch,id(u),status]);
    await db.query("insert into cl360_jobs values($1,'fixture-a','active','Zona A'),($1,'fixture-b','active','Zona B'),($1,'fixture-closed','closed','Zona A')",[ws]);
    await db.query("insert into conversation_messages values($1,$2,$3,'incoming','Historial ficticio','text','received',now())",[id(90),id(30),ws]);
    await db.exec(fs.readFileSync(path.join(dir,'cl360-saas-messenger-personal-center.sql'),'utf8'));
    const migration=fs.readFileSync(path.join(dir,'cl360-messenger-personal-intake.candidate.sql'),'utf8');
    await db.exec(migration);
    await db.exec(migration);
    await db.query('insert into cl360_messages_private.personal_inbox_access(workspace_id,user_id) values($1,$2)',[ws,id(1)]);
    const timestamp=new Date(Date.now()+7_200_000).toISOString();
    const register=async (o={})=>{
      const { actor=1,conversation=30,job='fixture-a',phone='3312345678',consent=true,review=true,assignee=null,role='authenticated' }=o;
      await db.exec('set role '+role);
      try {
        await db.query("select set_config('test.actor',$1,false)",[actor===null?'':id(actor)]);
        return (await db.query("select public.cl360_messenger_candidate_register_v2($1,'Persona ficticia',$2,$3,'Zona A','Declarada',$4,$5,$6,$7,'turno por confirmar','consultar','prefiero_comentarlo') result",
          [id(conversation),phone,job,consent,review,timestamp,assignee===null?null:id(assignee)])).rows[0].result;
      } finally { await db.exec('reset role'); }
    };
    await assert.rejects(register(),/access_denied/,'la bandeja de lectura no autoriza altas');
    await assert.rejects(register({role:'anon'}),/permission denied/);
    await db.query('insert into cl360_messages_private.personal_intake_access(workspace_id,user_id) values($1,$2)',[ws,id(1)]);
    for (const bad of [{actor:null},{assignee:2},{actor:3},{conversation:32},{conversation:33},{conversation:34},{conversation:35}]) {
      await assert.rejects(register(bad),/access_denied|conversation_not_owned/);
    }
    for (const bad of [{consent:false},{review:false}]) await assert.rejects(register(bad),/explicit_consent_and_review_required/);
    await assert.rejects(register({job:'fixture-closed'}),/job_not_active/);
    assert.equal((await db.query('select count(*)::int as n from cl360_candidates')).rows[0].n,0);

    // A foreign tenant's same fictional telephone is deliberately irrelevant.
    await db.query("insert into cl360_candidates(workspace_id,phone,job_slug) values($1,'3312345678','fixture-a')",[id(10)]);
    const done=await register();
    assert.equal(done.assigned_user_id,id(1));
    assert.equal(done.already_linked,false);
    assert.deepEqual(await register(),{candidate_id:done.candidate_id,already_linked:true});
    await assert.rejects(register({conversation:31,job:'fixture-b',phone:'+52 1 33 1234 5678'}),/intake_requires_manual_review/);
    await assert.rejects(register({conversation:31,phone:'+52 33 1234 5678'}),/intake_requires_manual_review/);
    assert.deepEqual((await db.query("select stage,assigned_user_id from cl360_candidates where id=$1",[done.candidate_id])).rows,[{stage:'new',assigned_user_id:id(1)}]);
    assert.equal((await db.query('select count(*)::int as n from cl360_events')).rows[0].n,1);
    assert.equal((await db.query('select count(*)::int as n from cl360_followups')).rows[0].n,1);
    assert.equal((await db.query('select count(*)::int as n from cl360_messenger_candidate_links')).rows[0].n,1);
    assert.equal((await db.query('select count(*)::int as n from conversation_messages')).rows[0].n,1);
    assert.equal((await db.query('select status from workspace_members where user_id=$1',[id(1)])).rows[0].status,'inactive');
    await db.query('update conversations set assigned_user_id=$1 where id=$2',[id(2),id(30)]);
    await assert.rejects(register(),/conversation_not_owned/);
    await db.query("update cl360_recruiter_profiles set status='inactive' where user_id=$1",[id(1)]);
    await assert.rejects(register({conversation:36,phone:'3398765432'}),/access_denied/);
    await db.query("update cl360_recruiter_profiles set status='active' where user_id=$1",[id(1)]);
    await db.query('delete from cl360_messages_private.personal_intake_access where user_id=$1',[id(1)]);
    await assert.rejects(register({conversation:36,phone:'3398765432'}),/access_denied/);
    await assert.rejects(register({actor:2,conversation:32}),/candidate_already_exists_use_manual_link/);
    assert.equal((await register({actor:2,conversation:32,phone:'3398765432'})).assigned_user_id,id(2));
  } finally { await db.close(); }
});
