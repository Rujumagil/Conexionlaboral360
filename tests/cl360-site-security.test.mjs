import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawnSync, execFileSync } from 'node:child_process';

const expectedRoots = new Set(['assets','academia-andy','asistente','avisos','crm','demo-tableros','demo-thay','mensajes','postular','publicar-vacante','recuperar-contrasena','saas','vacantes','voice-pilot']);
const rootFiles = new Set(['index.html','aviso-candidatos.html','_headers']);
const files = execFileSync('git',['ls-files','-z'],{encoding:'utf8'}).split('\0').filter(Boolean);
const ignored = paths => {
 const r=spawnSync('git',['-c','core.excludesFile=.assetsignore','check-ignore','--no-index','-z','--stdin'],{input:paths.join('\0')+'\0',encoding:'utf8'});
 assert.ok([0,1].includes(r.status),r.stderr);
 return new Set(r.stdout.split('\0').filter(Boolean));
};
test('only reviewed runtime routes are published, even newly added internal files',()=>{
 const probes=['docs/example.sql','tests/example.cjs','supabase/functions/example/index.ts','src/example.js','new-internal/index.html','assets/.env','saas/recruiter/private.sql','assets/backup.zip','assets/script.js.map','assets/docs/internal.html'];
 const hidden=ignored([...files,...probes]);
 for(const p of probes) assert.ok(hidden.has(p),p);
 for(const p of files){
  if(!expectedRoots.has(p.split('/')[0])&&!rootFiles.has(p)) assert.ok(hidden.has(p),p);
  if ((expectedRoots.has(p.split('/')[0])||rootFiles.has(p))&&!p.endsWith('.md')) assert.ok(!hidden.has(p),`runtime unexpectedly excluded: ${p}`);
 }
});
const headerRules=fs.readFileSync('_headers','utf8').trim().split(/\n\s*\n/).map(block=>{
 const [path,...lines]=block.trim().split('\n');
 return {path,lines:lines.map(x=>x.trim())};
}).sort((a,b)=>Buffer.compare(Buffer.from(a.path),Buffer.from(b.path)));
function headers(path){
 const out={};
 for(const rule of headerRules){
  if(rule.path.endsWith('*')?!path.startsWith(rule.path.slice(0,-1)):path!==rule.path)continue;
  for(const line of rule.lines.filter(x=>x.startsWith('! ')))delete out[line.slice(2).toLowerCase()];
  for(const line of rule.lines.filter(x=>!x.startsWith('! '))){
   const i=line.indexOf(':'); assert.ok(i>0);
   const name=line.slice(0,i).toLowerCase(),value=line.slice(i+1).trim();
   out[name]=out[name]?out[name]+', '+value:value;
  }
 }
 return out;
}
test('public pages enforce HTTPS and MIME types without blocking assets',()=>{
 for(const p of ['/','/vacantes/','/asistente/','/assets/logo-oficial.svg']){
  const h=headers(p);
  assert.equal(h['strict-transport-security'],'max-age=31536000');
  assert.equal(h['x-content-type-options'],'nosniff');
  assert.equal(h['referrer-policy'],'strict-origin-when-cross-origin');
 }
});
test('private panels are no-store, unindexed and frame restricted',()=>{
 for(const p of ['/crm/','/mensajes/','/saas/alta/','/saas/recruiter/','/saas/andy/','/saas/team/','/saas/vacancies/','/saas/support/','/saas/platform/','/recuperar-contrasena/']){
  const h=headers(p);
  assert.equal(h['cache-control'],'no-store',p);
  assert.equal(h['referrer-policy'],'no-referrer',p);
  assert.equal(h['x-frame-options'],'SAMEORIGIN',p);
  assert.match(h['x-robots-tag'],/noindex/);
  assert.match(h['content-security-policy'],/frame-ancestors 'self'/);
 }
 for(const p of ['/postular/privado/','/saas/platform/commercial/']){
  const h=headers(p);
  assert.equal(h['cache-control'],'no-store');
  assert.equal(h['referrer-policy'],'no-referrer');
  assert.equal(h['x-frame-options'],'DENY');
  assert.match(h['content-security-policy'],/default-src 'none'/);
  assert.match(h['content-security-policy'],/frame-ancestors 'none'/);
  assert.match(h['x-robots-tag'],/noindex/);
 }
});
