// Synthetic identities only; no production database connection.
const fs=require('node:fs');
const assert=require('node:assert/strict');
const {PGlite}=require('@electric-sql/pglite');
const db=new PGlite();
const run=sql=>db.exec(sql);
const scalar=async(sql,args=[])=>Object.values((await db.query(sql,args)).rows[0])[0];
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const user=n=>id(n),space=n=>id(100+n),session=n=>id(200+n),factor=n=>id(300+n);
const values=(...v)=>'('+v.join(',')+')';
const lit=x=>"'"+x+"'";
const u=n=>lit(user(n)),w=n=>lit(space(n)),s=n=>lit(session(n)),f=n=>lit(factor(n));
const claims=(n,aal)=>JSON.stringify({sub:user(n),session_id:session(n),aal});
async function actor(n,aal){await run('RESET ROLE;SET ROLE authenticated');await db.query("SELECT set_config('request.jwt.claims',$1,false)",[claims(n,aal)]);}
async function owner(){await run("RESET ROLE;select set_config('request.jwt.claims','{}',false)");}
async function sessionState(x){return scalar('SELECT public.cl360_saas_mfa_status()')}
const allowed=()=>scalar('SELECT cl360_saas_private.caller_product_role($1)',[space(1)]);
const scope=(n)=>scalar('SELECT cl360_saas_private.legacy_workspace_session_permitted($1)',[space(n)]);
const lock=()=>scalar('SELECT cl360_saas_private.lock_recruiter($1)',[space(1)]);
const reject425=async fn=>{await assert.rejects(fn(),e=>e.code==='42501')};
async function checks(setup,base,patches){
await run(setup);
await run(`INSERT INTO auth.users SELECT ('00000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,now(),null,null FROM generate_series(1,8) i;
INSERT INTO public.organizations VALUES (${w(10)},'Fixture','active');
INSERT INTO public.workspaces VALUES (${w(1)},${w(10)},'Alpha','active','client'),(${w(2)},${w(10)},'Beta','inactive','client'),(${w(3)},${w(10)},'Outside','active','client');
INSERT INTO public.cl360_saas_workspaces VALUES (${w(1)},'active'),(${w(2)},'active');
INSERT INTO public.workspace_members VALUES (${w(1)},${u(1)},'viewer','active'),(${w(1)},${u(2)},'manager','active'),(${w(1)},${u(3)},'owner','active');
INSERT INTO public.cl360_saas_memberships VALUES (${w(1)},${u(1)},'recruiter','active');
INSERT INTO cl360_saas_private.commercial_owner VALUES (${u(4)},true);
INSERT INTO auth.sessions VALUES ${Array.from({length:8},(_,i)=>{const n=i+1;return '('+s(n)+','+u(n)+',null,null,'+(n===4?"'aal2',"+f(4):"'aal1',null")+')'}).join(',')};
INSERT INTO auth.mfa_factors VALUES (${f(4)},${u(4)},'verified','totp');
INSERT INTO public.contacts VALUES (${w(1)},${id(401) ? lit(id(401)) : ''}),(${w(3)},${lit(id(403))});
`);
await run(base);
assert.equal(await scalar("SELECT count(*)::int FROM pg_policies WHERE policyname='cl360_mfa_workspace_guard'"),0,'phase A additive');
await actor(1,'aal1');assert.equal(await allowed(),'recruiter');assert.equal(await scalar('SELECT public.cl360_saas_mfa_rollout_state()'),'enrollment');
await owner();
for(const item of patches){
 const original=await db.query('SELECT pg_get_functiondef(to_regprocedure($1)) AS d',[item.signature]);let d=original.rows[0].d;
 assert.equal(await scalar('SELECT md5($1)',[d]),item.fingerprint,'real guard fingerprint');
 for(const edit of item.ins){let chars=Array.from(d);chars.splice(edit.pos-1,0,edit.str);d=chars.join('');}
 await run(d);
}
await run("CREATE POLICY cl360_mfa_workspace_guard ON public.contacts AS RESTRICTIVE FOR ALL TO authenticated USING (cl360_saas_private.legacy_workspace_session_permitted(workspace_id)) WITH CHECK (cl360_saas_private.legacy_workspace_session_permitted(workspace_id));");
await actor(1,'aal1');assert.equal(await sessionState(),'legacy_grace');assert.equal(await allowed(),'recruiter');await lock();assert.equal(await scope(1),true);
await actor(2,'aal1');assert.equal(await sessionState(),'legacy_grace');assert.equal(await allowed(),null);assert.equal(await scope(1),true);
await actor(3,'aal1');assert.equal(await sessionState(),'legacy_grace');assert.equal(await scope(1),true);assert.equal(await scalar('SELECT count(*)::int FROM public.contacts'),2);
await owner();await run(`INSERT INTO public.workspace_members VALUES (${w(1)},${u(5)},'manager','active'),(${w(2)},${u(6)},'viewer','inactive');INSERT INTO public.cl360_saas_memberships VALUES (${w(2)},${u(6)},'recruiter','active');INSERT INTO public.cl360_saas_trial_access VALUES (${w(2)},${u(6)},now()+interval '1 day',null,null);`);
await actor(5,'aal1');assert.equal(await scope(1),false);assert.equal(await scalar('SELECT count(*)::int FROM public.contacts'),1);assert.equal(await sessionState(),'denied');
await actor(6,'aal1');assert.equal(await sessionState(),'enroll');assert.equal(await scalar('SELECT cl360_saas_private.caller_product_role($1)',[space(2)]),null);await reject425(()=>scalar('SELECT cl360_saas_private.lock_recruiter($1)',[space(2)]));
await actor(1,'aal2');assert.equal(await sessionState(),'denied');assert.equal(await allowed(),null);await reject425(lock);
await owner();await run(`INSERT INTO auth.mfa_factors VALUES (${f(6)},${u(6)},'verified','totp'),(${f(1)},${u(1)},'verified','totp');UPDATE auth.sessions SET aal='aal2',factor_id=${f(6)} WHERE id=${s(1)};`);
await actor(1,'aal2');assert.equal(await sessionState(),'challenge');assert.equal(await allowed(),null);
await owner();await run(`UPDATE auth.sessions SET factor_id=${f(1)} WHERE id=${s(1)};UPDATE auth.sessions SET aal='aal2',factor_id=${f(6)} WHERE id=${s(6)};`);
await actor(1,'aal2');assert.equal(await sessionState(),'verified');assert.equal(await allowed(),null);assert.equal(await scalar('SELECT public.cl360_saas_confirm_mfa()'),true);assert.equal(await allowed(),'recruiter');await lock();
await actor(6,'aal2');assert.equal(await sessionState(),'verified');assert.equal(await scalar('SELECT public.cl360_saas_confirm_mfa()'),true);assert.equal(await scalar('SELECT cl360_saas_private.caller_product_role($1)',[space(2)]),'recruiter');await scalar('SELECT cl360_saas_private.lock_recruiter($1)',[space(2)]);
await owner();await run(`DELETE FROM auth.mfa_factors WHERE id=${f(1)};UPDATE auth.sessions SET aal='aal1',factor_id=null WHERE id=${s(1)};`);
await actor(1,'aal1');assert.equal(await sessionState(),'recovery_required');assert.equal(await allowed(),null);await reject425(lock);
await actor(4,'aal2');assert.equal(await sessionState(),'verified');const audit=await scalar('SELECT public.cl360_saas_legacy_access_summary()');assert.ok(audit.roles.some(x=>x.shared_role==='manager'&&x.grandfathered===1));
await actor(2,'aal1');await reject425(()=>scalar('SELECT public.cl360_saas_legacy_access_summary()'));
await run('RESET ROLE;SET ROLE anon');await reject425(()=>scalar('SELECT public.cl360_saas_mfa_status()'));
await owner();await run(`UPDATE public.workspace_members SET status='inactive' WHERE workspace_id=${w(1)} and user_id=${u(2)};`);
await actor(2,'aal1');assert.equal(await scope(1),false);
console.log('CL360 MFA synthetic: existing pilot, new trial, spoofed AAL2, foreign factor, confirmed factor, removal, cross-workspace/no shared bypass, Direction summary, anon and revoked legacy PASS');
await db.close();
}
const migration=fs.readFileSync('docs/cl360-security-mfa-staged.candidate.sql','utf8');
const base=fs.readFileSync('docs/cl360-security-mfa-enrollment.candidate.sql','utf8');
const literal=migration.match(/FROM jsonb_array_elements\(('.*?')::jsonb\) LOOP/s)?.[1];
assert.ok(literal,'migration manifest');
const records=JSON.parse(literal.slice(1,-1).replace(/''/g,"'"));
assert.equal(records.length,43);assert.equal(new Set(records.map(x=>x.signature)).size,43);
assert.equal(records.every(x=>/^[0-9a-f]{32}$/.test(x.fingerprint)),true);
const patches=records.filter(x=>['cl360_saas_private.caller_product_role(uuid)','cl360_saas_private.lock_recruiter(uuid)'].includes(x.signature));
checks("CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN;\nCREATE SCHEMA auth; GRANT USAGE ON SCHEMA auth TO authenticated;\nCREATE TABLE auth.users(id uuid primary key,email_confirmed_at timestamptz,deleted_at timestamptz,banned_until timestamptz);\nCREATE TABLE auth.sessions(id uuid primary key,user_id uuid not null,oauth_client_id uuid,not_after timestamptz,aal text,factor_id uuid);\nCREATE TABLE auth.mfa_factors(id uuid primary key,user_id uuid not null,status text,factor_type text);\nCREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE SET search_path='' AS $$ SELECT (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid $$;\nCREATE TABLE public.organizations(id uuid primary key,name text,status text);\nCREATE TABLE public.workspaces(id uuid primary key,organization_id uuid,name text,status text,workspace_type text);\nCREATE TABLE public.workspace_members(workspace_id uuid,user_id uuid,role text,status text,primary key(workspace_id,user_id));\nCREATE TABLE public.cl360_saas_workspaces(workspace_id uuid primary key,status text);\nCREATE TABLE public.cl360_saas_memberships(workspace_id uuid,user_id uuid,role text,status text,primary key(workspace_id,user_id));\nCREATE TABLE public.cl360_saas_trial_access(workspace_id uuid,user_id uuid,expires_at timestamptz,revoked_at timestamptz,internal_granted_at timestamptz);\nCREATE TABLE public.cl360_saas_supervisor_activation(workspace_id uuid,user_id uuid,enabled boolean);\nCREATE TABLE public.cl360_saas_platform_operators(user_id uuid,active boolean);\nCREATE TABLE public.profiles(id uuid,platform_role text,status text);\nCREATE SCHEMA cl360_saas_private; GRANT USAGE ON SCHEMA cl360_saas_private TO authenticated;\nCREATE TABLE cl360_saas_private.commercial_owner(user_id uuid,active boolean);\nCREATE TABLE cl360_saas_private.thay_privacy_officers(workspace_id uuid,actor_id uuid,enabled boolean);\nCREATE TABLE cl360_saas_private.thay_privacy_delegations(workspace_id uuid,actor_id uuid,enabled boolean,authorized_at timestamptz,expires_at timestamptz);\nCREATE FUNCTION cl360_saas_private.commercial_owner_state() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$select case when exists(select 1 from cl360_saas_private.commercial_owner o where o.active and o.user_id=auth.uid()) and current_setting('request.jwt.claims',true)::jsonb->>'aal'='aal2' then 'authorized' else 'denied' end$$;\nCREATE FUNCTION cl360_saas_private.eterni_internal_grant(uuid,uuid,timestamptz,timestamptz) RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$SELECT FALSE$$;\nCREATE TABLE public.contacts(workspace_id uuid,id uuid primary key);\nALTER TABLE public.contacts ENABLE ROW LEVEL SECURITY;\nGRANT SELECT ON public.contacts TO authenticated;\nCREATE POLICY test_shared_read ON public.contacts FOR SELECT TO authenticated USING (true);\nCREATE OR REPLACE FUNCTION cl360_saas_private.caller_product_role(p_workspace uuid)\n RETURNS text\n LANGUAGE sql\n STABLE SECURITY DEFINER\n SET search_path TO ''\nAS $function$\n select a.role from public.cl360_saas_memberships a\n join public.cl360_saas_workspaces s on s.workspace_id=a.workspace_id\n join public.workspace_members m on m.workspace_id=a.workspace_id and m.user_id=a.user_id\n join public.workspaces w on w.id=a.workspace_id\n join public.organizations o on o.id=w.organization_id\n left join public.cl360_saas_trial_access t on t.workspace_id=a.workspace_id\n where a.workspace_id=p_workspace and a.user_id=(select auth.uid())\n and a.status='active' and s.status='active' and o.status='active'\n and ((t.workspace_id is null and m.status='active' and w.status='active')\n  or (t.user_id=a.user_id and a.role='recruiter' and m.role='viewer' and m.status='inactive'\n   and w.status='inactive' and w.workspace_type='client' and t.revoked_at is null and (statement_timestamp()<t.expires_at or cl360_saas_private.eterni_internal_grant(t.workspace_id,t.user_id,t.internal_granted_at,statement_timestamp()))))\n$function$;\nCREATE OR REPLACE FUNCTION cl360_saas_private.lock_recruiter(p_workspace uuid)\n RETURNS void\n LANGUAGE plpgsql\n SECURITY DEFINER\n SET search_path TO ''\nAS $function$\nbegin\n -- Trial operations are scoped to the owner and one CL360 space. Shared membership stays inactive.\n if exists(select 1 from public.cl360_saas_trial_access t where t.workspace_id=p_workspace) then\n  perform 1 from public.cl360_saas_trial_access t\n  join public.cl360_saas_workspaces s on s.workspace_id=t.workspace_id\n  join public.workspaces w on w.id=t.workspace_id\n  join public.organizations o on o.id=w.organization_id\n  join public.cl360_saas_memberships m on m.workspace_id=t.workspace_id and m.user_id=t.user_id\n  join public.workspace_members wm on wm.workspace_id=t.workspace_id and wm.user_id=t.user_id\n  where t.workspace_id=p_workspace and t.user_id=auth.uid() and m.role='recruiter'\n  and m.status='active' and wm.status='inactive' and wm.role='viewer' and s.status='active'\n  and w.workspace_type='client' and w.status='inactive' and o.status='active'\n  for share of t,s,w,o,m,wm;\n  if not found or not exists(select 1 from public.cl360_saas_trial_access t\n    where t.workspace_id=p_workspace and t.revoked_at is null and (clock_timestamp()<t.expires_at or cl360_saas_private.eterni_internal_grant(t.workspace_id,t.user_id,t.internal_granted_at,clock_timestamp())))\n  then raise exception 'recruitment_access_denied' using errcode='42501'; end if;\n  return;\n end if;\n perform 1 from public.cl360_saas_workspaces s join public.workspaces w on w.id=s.workspace_id\n join public.organizations o on o.id=w.organization_id\n where s.workspace_id=p_workspace and s.status='active' and w.status='active' and o.status='active'\n for share of s,w,o;\n if not found then raise exception 'recruitment_access_denied' using errcode='42501'; end if;\n perform 1 from public.cl360_saas_memberships m join public.workspace_members wm using(workspace_id,user_id)\n where m.workspace_id=p_workspace and m.user_id=auth.uid() and m.status='active'\n and wm.status='active' and (m.role='recruiter' or (m.role='supervisor' and exists(select 1 from public.cl360_saas_supervisor_activation e where e.workspace_id=m.workspace_id and e.user_id=m.user_id and e.enabled))) for share of m,wm;\n if not found then raise exception 'recruitment_access_denied' using errcode='42501'; end if;\n if exists(select 1 from public.cl360_saas_memberships m where m.workspace_id=p_workspace and m.user_id=auth.uid() and m.role='supervisor') then\n  perform 1 from public.cl360_saas_supervisor_activation e where e.workspace_id=p_workspace and e.user_id=auth.uid() and e.enabled for share;\n  if not found then raise exception 'recruitment_access_denied' using errcode='42501'; end if;\n end if;\nend $function$;\nGRANT EXECUTE ON FUNCTION cl360_saas_private.caller_product_role(uuid),cl360_saas_private.lock_recruiter(uuid) TO authenticated;\n",base,patches).catch(e=>{console.error(e);process.exitCode=1});
