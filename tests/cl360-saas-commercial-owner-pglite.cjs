// Local disposable SQL tests. Install pinned @electric-sql/pglite separately.
const {PGlite}=require('@electric-sql/pglite'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const f=path.join(__dirname,'cl360-saas-commercial-owner.sql');
const migration=fs.readFileSync(f,'utf8').replace(/^\\set[^\n]*\n/gm,'').replace(/^\\ir (.+)$/gm,(_,p)=>fs.readFileSync(path.resolve(path.dirname(f),p),'utf8'));
const bootstrap=fs.readFileSync(path.resolve(__dirname,'../docs/cl360-saas-commercial-owner-bootstrap.candidate.sql'),'utf8').replace(/^\\set[^\n]*\n/gm,'');
const db=new PGlite();
let passes=0;
const notice=n=>{if(n.message.startsWith('PASS:')){console.log(n.message);passes++;}};
async function q(sql){return db.query(sql);}
async function run(op,email='owner@example.invalid',expected=null){
 const sql=bootstrap.replaceAll(":'owner_email'","'"+email+"'").replaceAll(":'owner_operation'","'"+op+"'");
 try{await db.exec(sql);}catch(e){await db.exec('rollback');if(!expected||!String(e.message).includes(expected))throw e;console.log('PASS: bootstrap rejects '+expected);passes++;return;}
 if(expected)throw Error('bootstrap unexpectedly succeeded: '+expected);console.log('PASS: bootstrap '+op);passes++;
}
(async()=>{
 await db.exec(migration,{onNotice:notice});
 await run('prepare','missing@example.invalid','owner_identity_not_unique_and_confirmed');
 await run('prepare','operator@example.invalid','existing_owner_mismatch');
 // Synthetic fixture reset for trusted-administrator bootstrap only.
 await db.exec("delete from cl360_saas_private.commercial_owner; delete from auth.mfa_factors where user_id='10000000-0000-0000-0000-000000000001'; update auth.sessions set aal='aal1',factor_id=null,created_at=now(),not_after=now()+interval '1 day' where user_id='10000000-0000-0000-0000-000000000001';");
 await run('activate','owner@example.invalid','owner_activation_not_eligible');
 await db.exec("insert into auth.users values ('10000000-0000-0000-0000-000000000004','OWNER@EXAMPLE.INVALID',now(),null,null)");
 await run('prepare','owner@example.invalid','owner_identity_not_unique_and_confirmed');
 await db.exec("delete from auth.users where id='10000000-0000-0000-0000-000000000004'; insert into auth.sessions values ('20000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000001','aal1',null,null,now());");
 await run('prepare','owner@example.invalid','fresh_owner_session_not_unique');
 await db.exec("delete from auth.sessions where id='20000000-0000-0000-0000-000000000004'; insert into auth.mfa_factors values ('60000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000001','unverified','totp');");
 await run('prepare','owner@example.invalid','pending_factor_requires_review');
 await db.exec("delete from auth.mfa_factors where id='60000000-0000-0000-0000-000000000004'");
 await run('prepare');
 let rows=(await q("select active,enrollment_session_id is not null as session_bound from cl360_saas_private.commercial_owner")).rows;
 assert.deepEqual(rows,[{active:false,session_bound:true}]);console.log('PASS: bootstrap OFF with exact session binding');passes++;
 await run('activate','owner@example.invalid','owner_totp_session_not_verified');
 await db.exec("insert into auth.mfa_factors values ('60000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','verified','totp'); update auth.sessions set aal='aal2',factor_id='60000000-0000-0000-0000-000000000001' where user_id='10000000-0000-0000-0000-000000000001';");
 await run('activate');
 rows=(await q("select active,enrollment_session_id is null as session_cleared from cl360_saas_private.commercial_owner")).rows;assert.deepEqual(rows,[{active:true,session_cleared:true}]);
 assert.equal((await q("select count(*)::int as n from public.cl360_saas_platform_operators where user_id='10000000-0000-0000-0000-000000000001' and active")).rows[0].n,0);console.log('PASS: owner active, no legacy platform operator grant');passes++;
 await run('prepare','owner@example.invalid','already_active_owner_requires_review');
 await run('revoke');assert.equal((await q("select active from cl360_saas_private.commercial_owner")).rows[0].active,false);
 assert.equal((await q("select count(*)::int as n from auth.mfa_factors where user_id='10000000-0000-0000-0000-000000000001' and status='verified'")).rows[0].n,1);
 console.log('PASS: rollback retains verified Auth factor and disables commercial grant');passes++;
 console.log('CL360 COMMERCIAL SQL QA PASSED '+passes);await db.close();
})().catch(async e=>{console.error(e);process.exitCode=1;await db.close()});
