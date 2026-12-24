import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const db = new PGlite();
const fixture=readFileSync(new URL('./fixture.sql',import.meta.url),'utf8');
const migration=readFileSync(new URL('../docs/cl360-central-intake-v1.candidate.sql',import.meta.url),'utf8');
const one=async(s,p=[]) => (await db.query(s,p)).rows[0];
let pass=0; async function test(name,fn){await fn();pass++;console.log('PASS',name)}
const rejects=async(fn,code)=>{let e;try{await fn()}catch(x){e=x}assert(e,'expected denial');if(code)assert.equal(e.code,code)};
const exec=async(s)=>db.exec(s);
const w='10000000-0000-4000-8000-000000000001', foreign='10000000-0000-4000-8000-000000000002', gc='10000000-0000-4000-8000-000000000003', legacy='10000000-0000-4000-8000-000000000004';
const a='20000000-0000-4000-8000-000000000001',b='20000000-0000-4000-8000-000000000002',astrid='20000000-0000-4000-8000-000000000003';
const id=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0');
const qt=id(1),lv=id(2),et=id(3),fv=id(4),gv=id(5),gv2=id(6);
const admin=async()=>{await exec("RESET ROLE; SELECT set_config('request.jwt.claim.sub','',false);")};
const actor=async(u,role='authenticated')=>{await admin();await exec("SET ROLE "+role+"; SELECT set_config('request.jwt.claim.sub','"+u+"',false);")};
const take=async(ws,s,v,r,c=true)=>(await one('SELECT public.cl360_saas_central_intake_take($1,$2,$3,$4,$5) result',[ws,s,v,r,c])).result;
const evidence=async(ws,x)=>(await one('SELECT public.cl360_saas_central_intake_evidence($1,$2) result',[ws,x])).result;
const queue=async(table,r,ws,v,u,ph)=>{await admin();await db.query('INSERT INTO cl360_saas_private.'+table+'(id,workspace_id,vacancy_id,recruiter_id,name,phone,notice_version) VALUES($1,$2,$3,$4,$5,$6,$7)',[r,ws,v,u,'Synthetic candidate',ph,'synthetic-consent-v1']);};
const candidate=async(r,owner,vslug,phone,notice,when='2026-12-24T02:00:00Z',consent=true)=>{await admin();await db.query('INSERT INTO public.cl360_candidates VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[r,legacy,owner,'Synthetic candidate',phone,vslug,consent?when:null,when,JSON.stringify({first_intake_agent:'thay',method:'guided_intake_v1',...(notice?{notice_version:notice}:{})})]);};
try{
await exec(fixture);
await exec("INSERT INTO public.organizations VALUES ('40000000-0000-4000-8000-000000000001','active');");
for(const [ws,u] of [[w,a],[foreign,b],[gc,astrid]]){
 await db.query("INSERT INTO public.workspaces VALUES($1,'40000000-0000-4000-8000-000000000001','active','client')",[ws]);
 await db.query("INSERT INTO public.cl360_saas_workspaces VALUES($1,'active')",[ws]);
 await db.query("INSERT INTO public.workspace_members VALUES($1,$2,'chat_agent','active')",[ws,u]);
 await db.query("INSERT INTO public.cl360_saas_memberships VALUES($1,$2,'recruiter','active')",[ws,u]);
}
for(const [ws,v,u,code] of [[w,qt,a,'QUALTIA-PROD'],[w,lv,a,'LIVERPOOL-AYUDANTE-CHOFER'],[w,et,a,'SPCE-VAC-067'],[foreign,fv,b,'SPCE-VAC-068'],[gc,gv,astrid,'GC-COTO-LA-CIMA'],[gc,gv2,astrid,'GC-OBRA-SUTAJ']]){
 await db.query("INSERT INTO public.cl360_saas_vacancies(workspace_id,id,code,title,location,target,created_by) VALUES($1,$2,$3,'Synthetic job','Synthetic zone',1,$4)",[ws,v,code,u]);
 await db.query("INSERT INTO public.cl360_saas_vacancy_recruiters(workspace_id,vacancy_id,user_id,assigned_by) VALUES($1,$2,$3,$3)",[ws,v,u]);
}
await test('migration installs and is repeatable',async()=>{await exec(migration);await exec(migration)});
await test('no historical backfill and G&C gate off',async()=>{assert.equal(Number((await one('SELECT count(*) n FROM cl360_saas_private.intake_provenance')).n),0);assert.equal((await one("SELECT enabled FROM cl360_saas_private.gc_central_web_gate")).enabled,false)});
await test('no direct anon/auth/service ledger access',async()=>{for(const role of ['anon','authenticated','service_role'])assert.equal((await one("SELECT has_table_privilege($1,'cl360_saas_private.intake_provenance','SELECT') sel,has_table_privilege($1,'cl360_saas_private.intake_provenance','INSERT') ins",[role])).sel,false)});
await test('only authenticated may call public take RPC',async()=>{for(const role of ['anon','service_role'])assert.equal((await one("SELECT has_function_privilege($1,'public.cl360_saas_central_intake_take(uuid,text,uuid,uuid,boolean)','EXECUTE') e",[role])).e,false);assert.equal((await one("SELECT has_function_privilege('authenticated','public.cl360_saas_central_intake_take(uuid,text,uuid,uuid,boolean)','EXECUTE') e")).e,true)});
const entries=[['qual_intake_queue','web_qualtia',qt,id(101),'5550000101'],['lvp_intake_queue','web_liverpool',lv,id(102),'5550000102'],['eterni_web_queue','web_freelance',et,id(103),'5550000103']];
const applications=[];
for(const [tab,source,v,receipt,phone] of entries){
 await queue(tab,receipt,w,v,a,phone);
 await actor(a);
 await test(source+' one canonical application + one receipt',async()=>{const r=await take(w,source,v,receipt);assert.equal(r.created,true);applications.push(r.application_id);const e=await evidence(w,r.application_id);assert.equal(e.sources.length,1);assert.equal(e.sources[0].source,source);assert.equal(e.sources[0].receipt_id,receipt);assert(!JSON.stringify(e).includes(phone))});
 await test(source+' double click idempotent',async()=>{const r=await take(w,source,v,receipt);assert.equal(r.created,false);assert.equal(r.application_id,applications.at(-1))});
 await test(source+' no cross-company access',async()=>{await actor(b);await rejects(()=>take(w,source,v,receipt),'42501');await rejects(()=>evidence(w,applications.at(-1)),'42501');await actor(a)});
}
await admin();
await test('both retention callbacks preserved',async()=>{assert.equal(Number((await one('SELECT count(*) n FROM public.retention_test_events')).n),2)});
await test('exact three people, applications and source evidence',async()=>{for(const table of ['public.cl360_saas_people','public.cl360_saas_applications','cl360_saas_private.intake_provenance','public.cl360_saas_application_events'])assert.equal(Number((await one('SELECT count(*) n FROM '+table)).n),3)});
await queue('qual_intake_queue',id(104),w,qt,a,'5550000101');await actor(a);
await test('duplicate phone requires human identity review without new record',async()=>await rejects(()=>take(w,'web_qualtia',qt,id(104)),'23505'));
await test('old direct take also blocked by trigger, no bypass',async()=>await rejects(()=>one('SELECT public.cl360_qualtia_intake_take($1,$2,$3)',[w,qt,id(104)]),'23505'));
await admin();await test('failed duplicate rolls back application and leaves queue pending',async()=>{assert.equal(Number((await one('SELECT count(*) n FROM public.cl360_saas_applications')).n),3);assert.equal((await one('SELECT taken_at,application_id FROM cl360_saas_private.qual_intake_queue WHERE id=$1',[id(104)])).taken_at,null)});
await queue('qual_intake_queue',id(106),w,qt,a,'+525550000101');await actor(a);
await test('Mexican local/international phone conflict awaits human review',async()=>await rejects(()=>take(w,'web_qualtia',qt,id(106)),'23505'));
await test('unified queue shows only authorized pending count, no PII',async()=>{const x=(await one('SELECT public.cl360_saas_central_intake_pending($1) r',[w])).r;assert.equal(x.length,1);assert.equal(Number(x[0].pending),2);assert.deepEqual(Object.keys(x[0]).sort(),['pending','source','vacancy_id']);await actor(b);await rejects(()=>one('SELECT public.cl360_saas_central_intake_pending($1)',[w]),'42501');await actor(a)});
await queue('qual_intake_queue',id(105),w,qt,a,'5550000105');await actor(a);
await test('no explicit confirmation, wrong vacancy, wrong source blocked',async()=>{await rejects(()=>take(w,'web_qualtia',qt,id(105),false),'42501');await rejects(()=>take(w,'web_qualtia',lv,id(105)),'42501');await rejects(()=>take(w,'web_liverpool',qt,id(105)),'42501')});
await test('old unauthenticated receipt not acceptable',async()=>{await actor('', 'anon');await rejects(()=>take(w,'web_qualtia',qt,id(105)),'42501');await actor(a)});
await test('existing ordinary take path creates evidence without wrapper',async()=>{assert.equal((await one('SELECT public.cl360_qualtia_intake_take($1,$2,$3) ok',[w,qt,id(105)])).ok,true);const r=await take(w,'web_qualtia',qt,id(105));assert.equal(r.created,false)});
await queue('eterni_web_queue',id(107),foreign,fv,b,'5550000101');await actor(b);
await test('same phone in other company does not cross-link or block',async()=>{const r=await take(foreign,'web_freelance',fv,id(107));assert.equal(r.created,true);assert(!applications.includes(r.application_id));assert.equal((await evidence(foreign,r.application_id)).sources.length,1)});
await candidate(id(201),astrid,'coto-la-cima','5550000201','synthetic-gc-notice-v1');await actor(astrid);
await test('G&C gate false blocks promotion',async()=>await rejects(()=>take(gc,'web_gc',gv,id(201)),'42501'));
await admin();await exec("UPDATE cl360_saas_private.gc_central_web_gate SET enabled=true,notice_version='synthetic-gc-notice-v1';");
await candidate(id(202),astrid,'coto-la-cima','5550000202',null);
await candidate(id(203),astrid,'coto-la-cima','5550000203','synthetic-gc-notice-v1','2026-12-23T18:00:00Z');
await candidate(id(204),b,'coto-la-cima','5550000204','synthetic-gc-notice-v1');
await candidate(id(205),astrid,'coto-la-cima','5550000205','synthetic-gc-notice-v1','2026-12-24T02:00:00Z',false);
await actor(astrid);
await test('G&C missing notice, pre-cutoff, foreign assignee, no consent, wrong vacancy all denied',async()=>{for(const x of [202,203,204,205])await rejects(()=>take(gc,'web_gc',gv,id(x)),'42501');await rejects(()=>take(gc,'web_gc',gv2,id(201)),'42501')});
let gcApp;
await test('G&C new exact consented source creates canonical and is idempotent',async()=>{const r=await take(gc,'web_gc',gv,id(201));gcApp=r.application_id;assert.equal(r.created,true);assert.equal((await take(gc,'web_gc',gv,id(201))).created,false);assert.equal((await evidence(gc,gcApp)).sources[0].source,'web_gc')});
await admin();
await test('legacy data preserved, not migrated or deleted',async()=>assert.equal(Number((await one('SELECT count(*) n FROM public.cl360_candidates')).n),5));
await db.query("INSERT INTO public.contacts VALUES($1,$2)",[gc,id(301)]);
await db.query("INSERT INTO public.conversations VALUES($1,$2,$3,'open','messenger',$4)",[gc,id(302),id(301),astrid]);
await db.query("INSERT INTO public.cl360_saas_messenger_thread_access VALUES($1,$2,true)",[gc,id(302)]);
await actor(astrid);
await test('existing explicit Messenger link records evidence, NOT consent',async()=>{const r=await one("SELECT public.cl360_saas_messenger_application_link_command($1,$2,$3,'link',true) result",[gc,id(302),gcApp]);assert.equal(r.result.changed,true);const sources=(await evidence(gc,gcApp)).sources;assert.equal(sources.length,2);assert.equal(sources.find(s=>s.source==='messenger_link').notice_version,null);assert.equal(sources.find(s=>s.source==='messenger_link').receipt_id,null)});
await test('Messenger repeat and unlink do not duplicate evidence',async()=>{const r=await one("SELECT public.cl360_saas_messenger_application_link_command($1,$2,$3,'link',true) result",[gc,id(302),gcApp]);assert.equal(r.result.changed,false);await one("SELECT public.cl360_saas_messenger_application_link_command($1,$2,$3,'unlink',true) result",[gc,id(302),gcApp]);const s=(await evidence(gc,gcApp)).sources;assert.equal(s.length,2);assert(s.find(x=>x.source==='messenger_link').revoked_at)});
await admin();await exec("DELETE FROM public.cl360_saas_messenger_application_links");
await actor(astrid);await test('deletion of source link removes only its evidence',async()=>{const e=await evidence(gc,gcApp);assert.equal(e.sources.length,1);assert.equal(e.sources[0].source,'web_gc')});
await actor(b);
await test('another company cannot read G&C evidence',async()=>await rejects(()=>evidence(gc,gcApp),'42501'));
await admin();await db.query("UPDATE public.cl360_saas_memberships SET status='inactive' WHERE workspace_id=$1 AND user_id=$2",[w,a]);await actor(a);
await test('revoked membership denies source intake and evidence',async()=>{await rejects(()=>take(w,'web_qualtia',qt,id(101)),'42501');await rejects(()=>evidence(w,applications[0]),'42501')});
await admin();await test('source evidence has no name, phone or free text columns',async()=>{const x=await one("SELECT count(*) n FROM information_schema.columns WHERE table_schema='cl360_saas_private' AND table_name='intake_provenance' AND column_name in ('name','phone','body','payload','screening')");assert.equal(Number(x.n),0)});
console.log('TOTAL',pass,'PASS');
}finally{await db.close()}
