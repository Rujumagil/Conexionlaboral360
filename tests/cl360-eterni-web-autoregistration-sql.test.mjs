import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const sql=readFileSync(new URL('../docs/cl360-eterni-web-autoregistration.candidate.sql',import.meta.url),'utf8');
test('gate defaults closed; no grant to API users',()=>{
 assert.match(sql,/enabled boolean not null default false/);
 assert.match(sql,/expires_at>clock_timestamp\(\)/);
 assert.match(sql,/revoke all on function [^;]+ from public,anon,authenticated,service_role/);
 assert.doesNotMatch(sql,/grant execute|set_config\(|request\.jwt\.claims/i);
});
test('scope, authorization and legacy-only intake',()=>{
 assert.match(sql,/eterni_web_route\(g.ref\)/);
 assert.match(sql,/s\.id=q\.id or s\.receipt_id=q\.id/);
 assert.match(sql,/freelance_interview_arco a where a.receipt_id=q.id/);
 assert.match(sql,/q\.screening is null or q\.dedupe is null/);
 assert.match(sql,/auth.users u where u.id=g.technical_actor_id/);
 assert.match(sql,/m\.status='active'.*wm\.status='inactive'/);
});
test('canonical registration uses actual assigned recruiter and technical actor',()=>{
 assert.match(sql,/values\(q.workspace_id,person,q.recruiter_id,g.technical_actor_id,q.id,v_title,q.vacancy_id,'new',1/);
 assert.match(sql,/values\(q.workspace_id,app,g.technical_actor_id,'new',1,stamp\)/);
 assert.match(sql,/application_id=app,taken_at=clock_timestamp\(\),name=null,phone=null/);
 assert.match(sql,/exception when unique_violation then app:=null;result:='possible_duplicate'/);
 assert.match(sql,/perform pg_advisory_xact_lock/);
 assert.match(sql,/receipt_id uuid primary key/);
});
test('origin evidence matches immutable receipt and technical creator',()=>{
 assert.match(sql,/q\.id,q\.workspace_id,q\.vacancy_id,q\.recruiter_id,a\.id,a\.created_by/);
 assert.match(sql,/q\.recruiter_id=a\.assigned_user_id and l\.state='registered'/);
 assert.match(sql,/e\.actor_user_id=a\.created_by/);
 assert.match(sql,/q\.id,q\.workspace_id,q\.vacancy_id,q\.recruiter_id,ap\.id,ap\.created_by/);
 assert.match(sql,/web_qualtia/); assert.match(sql,/web_liverpool/);
});
