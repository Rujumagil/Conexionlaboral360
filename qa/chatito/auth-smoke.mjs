import EmbeddedPostgres from 'embedded-postgres';
import {randomBytes, createHmac} from 'node:crypto';
import {spawn,spawnSync} from 'node:child_process';
import {existsSync, readFileSync, writeFileSync, openSync} from 'node:fs';
const secretPath='./.qa-private.json';
if(!existsSync(secretPath))writeFileSync(secretPath,JSON.stringify({pg:randomBytes(32).toString('hex'),jwt:randomBytes(40).toString('hex'),password:randomBytes(24).toString('base64url')}),{mode:0o600,flag:'wx'});
const s=JSON.parse(readFileSync(secretPath));
const pg=new EmbeddedPostgres({databaseDir:process.cwd()+'/db',port:55436,user:'postgres',password:s.pg,persistent:true,postgresFlags:['-h','127.0.0.1','-c','unix_socket_directories='], onLog:()=>{},onError:e=>process.stderr.write(String(e)+'\n')});
if(!existsSync('./db/PG_VERSION'))await pg.initialise();
await pg.start();
const db=pg.getPgClient();
await db.connect();
await db.query("create schema if not exists auth");
for(const role of ['anon','authenticated','service_role','supabase_auth_admin'])await db.query(`do $$ begin create role ${role}; exception when duplicate_object then null; end $$;`);
await db.end();
const authLog=openSync('./auth.log','a',0o600);
const authEnv={...process.env,GOTRUE_API_HOST:'127.0.0.1',PORT:'58436',API_EXTERNAL_URL:'http://127.0.0.1:58436',GOTRUE_SITE_URL:'http://127.0.0.1:58436',GOTRUE_DB_DRIVER:'postgres',GOTRUE_DB_DATABASE_URL:'postgres://postgres:'+s.pg+'@127.0.0.1:55436/postgres?sslmode=disable&search_path=auth',DB_NAMESPACE:'auth',GOTRUE_JWT_SECRET:s.jwt,GOTRUE_JWT_ADMIN_ROLES:'service_role',GOTRUE_DISABLE_SIGNUP:'true',GOTRUE_EXTERNAL_EMAIL_ENABLED:'true',GOTRUE_MAILER_AUTOCONFIRM:'true'};
const m=spawnSync('./auth',['migrate'],{env:authEnv,stdio:['ignore',authLog,authLog]});
if(m.status!==0){await pg.stop();throw Error('Local auth migration failed');}
const child=spawn('./auth',['serve'],{env:authEnv,stdio:['ignore',authLog,authLog]});
const base='http://127.0.0.1:58436';
let ok=false;
for(let i=0;i<80&&child.exitCode===null;i++){
  try{if((await fetch(base+'/health')).ok){ok=true;break}}catch{}
  await new Promise(r=>setTimeout(r,250));
}
if(!ok){await pg.stop();throw Error('Local auth health failed');}
const claims={role:'service_role',exp:Math.floor(Date.now()/1000)+60};
const unsigned=[{alg:'HS256',typ:'JWT'},claims].map(x=>Buffer.from(JSON.stringify(x)).toString('base64url')).join('.');
const key=unsigned+'.'+createHmac('sha256',s.jwt).update(unsigned).digest('base64url');
const email='chatito-qa@example.invalid';
const account=await fetch(base+'/admin/users',{method:'POST',headers:{authorization:'Bearer '+key,'content-type':'application/json'},body:JSON.stringify({email,password:s.password,email_confirm:true,user_metadata:{display_name:'Chatito QA'}})});
if(!account.ok){const error=await account.json();if(error.error_code!=='email_exists')throw Error('Local account creation failed: '+account.status+' '+JSON.stringify(error));}
const login=await fetch(base+'/token?grant_type=password',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,password:s.password})});
if(!login.ok)throw Error('Local sign-in failed: '+login.status);
const token=await login.json();
const user=await fetch(base+'/user',{headers:{authorization:'Bearer '+token.access_token}});
if(!user.ok||(await user.json()).email!==email)throw Error('Local login identity could not be verified');
console.log('Verified local Supabase Auth login for Chatito QA');
const sqlPath=process.argv[2];
const migrationPath=process.argv[3];
if(sqlPath&&migrationPath){
  const local=pg.getPgClient();
  await local.connect();
  if(!(await local.query("select to_regclass('public.qa_identities') as t")).rows[0].t){
    const fixture = readFileSync(sqlPath,'utf8');
    const start = fixture.indexOf('create table public.qa_identities');
    if(start<0)throw Error('QA fixture schema not found');
    await local.query(fixture.slice(start)); // Keep the Auth service's own auth.uid().
  }
  await local.query(readFileSync(migrationPath,'utf8'));
  const actor=token.user.id,ws='c7ab2a78-08e0-4a29-8a3b-fadaf244002f',chat='18181000-0000-4000-8000-000000000003';
  await local.query('insert into qa_identities values ($1,$2,$3) on conflict do nothing',[actor,email,'Chatito QA']);
  await local.query('insert into profiles values ($1) on conflict do nothing',[actor]);
  await local.query("insert into workspaces values ($1,'active') on conflict do nothing",[ws]);
  await local.query("insert into workspace_members values ($1,$2,'sales','active') on conflict do nothing",[ws,actor]);
  await local.query("insert into conversations values ($1,$2,'messenger',$3,'human') on conflict do nothing",[chat,ws,actor]);
  await local.query("insert into cl360_jobs values ($1,'vacante-qa','Seguridad ficticia','active') on conflict do nothing",[ws]);
  await local.query('begin');
  await local.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",[actor,JSON.stringify({sub:actor,role:'authenticated'})]);
  await local.query('set local role authenticated');
  const {rows}=await local.query("select cl360_messenger_candidate_register_v2($1,'Candidato QA','0000000001','vacante-qa','Zona ficticia','Experiencia ficticia',true,true,now()+interval '1 day',$2,'Diurno','si','si') as r",[chat,actor]);
  if(!rows[0].r.candidate_id)throw Error('Candidate not registered');
  await local.query('commit');
  await local.end();
  console.log('Verified local candidate registration as Chatito QA using the repository SQL');
}
child.kill('SIGTERM');
await new Promise(resolve=>child.once('exit',resolve));
await pg.stop();
