import {PGlite} from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const db=new PGlite();
const w='055b611b-aefe-4f3b-a80e-74042f7ff166', a='757925c7-5dc1-4a29-bdd8-f96e5d2dda0e',other='11111111-1111-1111-1111-111111111111', conn='22222222-2222-2222-2222-222222222222', camp='33333333-3333-3333-3333-333333333333', c='44444444-4444-4444-4444-444444444444', contact='55555555-5555-5555-5555-555555555555', app='66666666-6666-6666-6666-666666666666', page='1444326505441160';
await db.exec(fs.readFileSync(new URL('./fixtures/cl360-gc-campaign-report-schema.sql',import.meta.url),'utf8'));
await db.exec(fs.readFileSync(new URL('../docs/cl360-saas-gc-campaign-report.sql',import.meta.url),'utf8'));
await db.exec(`insert into meta_ad_connections values('${conn}','${w}','act_1207251268652516','connected','MXN',now()); insert into meta_ad_campaigns values('${camp}','${w}','${conn}','321','Campaña real de laboratorio','ACTIVE'); insert into meta_ad_insights_daily values('${w}','${conn}','321','campaign','MXN',(now() at time zone 'America/Mexico_City')::date,35000,1000,50); insert into cl360_saas_campaign_ad_map values('${w}','${camp}','123',now()); insert into conversations values('${c}','${w}','${contact}','${a}','messenger'); insert into cl360_saas_messenger_thread_access values('${w}','${c}',true); insert into messenger_channel_configs values('${w}','${page}','connected'); insert into contact_channels values('${w}','${contact}','messenger','888');`);
for (const [num,ad,valid] of [[1,'123',true],[2,'123',true],[3,'999',false]]) {
 const mid='test-'+num, id='00000000-0000-0000-0000-00000000000'+num;
 await db.query("insert into conversation_messages values($1,$2,$3,$4,'incoming',$5,$6,now()-interval '3 hours'+$7*interval '1 minute')",[id,w,c,contact,mid,{page_id:page,psid:'888'},num]);
 if(valid) await db.query("insert into webhook_receipts values('messenger',$1,$2,'completed',$3)",[mid,page,{page_id:page,event:{sender:{id:'888'},recipient:{id:page},message:{mid},referral:{source:'ADS',ad_id:ad}}}]);
}
await db.exec(`insert into cl360_saas_applications values('${w}','${app}','${a}',now()-interval '2 hours','hired',now()-interval '10 minutes'); insert into cl360_saas_messenger_application_links values('${w}','${c}','${contact}','${app}',now()-interval '1 hour',null); insert into cl360_saas_interviews values('${w}','${app}',now()-interval '50 minutes','attended',now()-interval '30 minutes');`);
// A second conversation claims an ad in metadata but lacks a signed stored receipt.
const c2='77777777-7777-7777-7777-777777777777', k2='88888888-8888-8888-8888-888888888888';
await db.exec(`insert into conversations values('${c2}','${w}','${k2}','${a}','messenger'); insert into cl360_saas_messenger_thread_access values('${w}','${c2}',true); insert into contact_channels values('${w}','${k2}','messenger','889');`);
await db.query("insert into conversation_messages values($1,$2,$3,$4,'incoming',$5,$6,now()-interval '2 hours')",['00000000-0000-0000-0000-000000000004',w,c2,k2,'forged',{page_id:page,psid:'889',raw_event:{referral:{source:'ADS',ad_id:'123'}}}]);
// The same contact has a real receipt with an unmapped ad, which must not become a candidate.
await db.query("insert into conversation_messages values($1,$2,$3,$4,'incoming',$5,$6,now()-interval '1 hour')",['00000000-0000-0000-0000-000000000005',w,c2,k2,'unmapped',{page_id:page,psid:'889'}]);
await db.query("insert into webhook_receipts values('messenger',$1,$2,'completed',$3)",['unmapped',page,{page_id:page,event:{sender:{id:'889'},recipient:{id:page},message:{mid:'unmapped'},referral:{source:'ADS',ad_id:'987'}}}]);
await db.exec(`set role authenticated; set mock.actor='${a}'`);
let row=(await db.query('select public.cl360_saas_gc_campaign_report($1) as d',[w])).rows[0].d;

assert.equal(row.status,'connected');assert.equal(row.unmapped_referrals,1);assert.equal(row.rows.length,1);
assert.equal(row.rows[0].spend_minor,35000);assert.equal(row.rows[0].conversations,1);assert.equal(row.rows[0].applications,1);assert.equal(row.rows[0].interviewed,1);assert.equal(row.rows[0].attended,1);assert.equal(row.rows[0].hires,1);
await assert.rejects(()=>db.query('select public.cl360_saas_gc_campaign_report($1)',[other]),/campaign_report_unavailable/);
await db.exec(`set mock.actor='${other}'`);await assert.rejects(()=>db.query('select public.cl360_saas_gc_campaign_report($1)',[w]),/campaign_report_unavailable/);
await assert.rejects(()=>db.query('select * from public.cl360_saas_campaign_ad_map'),/permission denied/);
console.log('PASS: canonical evidence, dedup, actor isolation, private map and funnel');
await db.close();
