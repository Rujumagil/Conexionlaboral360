import test from "node:test";import assert from "node:assert/strict";import {readFile} from "node:fs/promises";import {PGlite} from "@electric-sql/pglite";
test("public allowlist, tenant assignment and explicit safe projection",async()=>{
 const db=new PGlite();
 try{
 await db.exec(`create role anon; create role authenticated; create role service_role; create schema cl360_saas_private;
 create table public.cl360_saas_vacancies(id uuid default gen_random_uuid(),workspace_id uuid,code text,title text,location text,target int,status text);
 create table public.cl360_saas_vacancy_recruiters(workspace_id uuid,vacancy_id uuid,user_id uuid,active boolean);
 create table public.cl360_saas_workspaces(workspace_id uuid,status text);
 create table public.cl360_saas_memberships(workspace_id uuid,user_id uuid,role text,status text);
 create table public.workspace_members(workspace_id uuid,user_id uuid,role text,status text);
 create table public.cl360_saas_trial_access(workspace_id uuid,user_id uuid,internal_granted_at timestamptz,revoked_at timestamptz);
 create table public.workspaces(id uuid,slug text,status text,workspace_type text,organization_id uuid);
 create table public.organizations(id uuid,status text);
 create table public.messenger_channel_configs(workspace_id uuid,page_id text,status text);
 create function cl360_saas_private.eterni_internal_grant(uuid,uuid,timestamptz,timestamptz) returns boolean language sql as 'select $1 = ''e0000000-0000-4000-9000-000000000002''::uuid and $2 = ''e0000000-0000-4000-9000-000000000003''::uuid and $3 is not null';`);
 const w="e0000000-0000-4000-9000-000000000002",a="e0000000-0000-4000-9000-000000000003",o="e0000000-0000-4000-9000-000000000001",other="e0000000-0000-4000-9000-000000000004";
 await db.query("insert into organizations values($1,'active')",[o]);await db.query("insert into workspaces values($1,'cl360-trial','inactive','client',$2),($3,'gc','active','client',$2)",[w,o,other]);
 await db.query("insert into cl360_saas_workspaces values($1,'active'),($2,'active')",[w,other]);
 await db.query("insert into cl360_saas_memberships values($1,$2,'recruiter','active')",[w,a]);
 await db.query("insert into workspace_members values($1,$2,'viewer','inactive')",[w,a]);
 await db.query("insert into cl360_saas_trial_access values($1,$2,now(),null)",[w,a]);
 await db.query("insert into messenger_channel_configs values('e0000000-0000-4000-9000-000000000005','1265671229952551','connected')");
 for(const x of [{"ref":"ET-024","code":"SPCE-VAC-024","title":"Guardia de seguridad · 12x12","location":"Cuauhtémoc, CDMX","target":1},{"ref":"ET-028","code":"SPCE-VAC-028","title":"Guardia de seguridad · 12x12","location":"Cuauhtémoc, CDMX","target":1},{"ref":"ET-032","code":"SPCE-VAC-032","title":"Guardia de seguridad · 12x12","location":"Cuauhtémoc, CDMX","target":1},{"ref":"ET-037","code":"SPCE-VAC-037","title":"Guardia de seguridad · 24x24","location":"Tlalpan, CDMX","target":1},{"ref":"ET-038","code":"SPCE-VAC-038","title":"Supervisor nocturno · L-S 12 h","location":"Poniente, CDMX","target":1},{"ref":"ET-039","code":"SPCE-VAC-039","title":"Monitorista · 24x24","location":"Santa Fe, CDMX","target":2},{"ref":"ET-040","code":"SPCE-VAC-040","title":"Monitorista · 12x12","location":"Santa Fe, CDMX","target":1},{"ref":"ET-041","code":"SPCE-VAC-041","title":"Guardia de seguridad · 24x24","location":"Magdalena Contreras, CDMX","target":1},{"ref":"ET-045","code":"SPCE-VAC-045","title":"Guardia de seguridad · 24x24","location":"Benito Juárez, CDMX","target":1},{"ref":"ET-047","code":"SPCE-VAC-047","title":"Guardia de seguridad · 12x24","location":"Lomas de Chapultepec, CDMX","target":1},{"ref":"ET-048","code":"SPCE-VAC-048","title":"Guardia de seguridad · 12x12","location":"Azcapotzalco, CDMX","target":1},{"ref":"ET-049","code":"SPCE-VAC-049","title":"Guardia de seguridad · 12x12","location":"Tultitlán, Estado de México","target":1},{"ref":"ET-050","code":"SPCE-VAC-050","title":"Guardia de seguridad · 24x24","location":"Tepotzotlán, Estado de México","target":1},{"ref":"ET-051","code":"SPCE-VAC-051","title":"Guardia de seguridad · 12x12 nocturno","location":"Azcapotzalco, CDMX","target":1},{"ref":"ET-052","code":"SPCE-VAC-052","title":"Guardia de seguridad · 12x12","location":"Cuautitlán Izcalli, Estado de México","target":1},{"ref":"ET-053","code":"SPCE-VAC-053","title":"Guardia de seguridad · 24x24","location":"Cuauhtémoc, CDMX","target":1},{"ref":"ET-054","code":"SPCE-VAC-054","title":"Guardia de seguridad · 24x24","location":"Cuautitlán Izcalli, Estado de México","target":1},{"ref":"ET-055","code":"SPCE-VAC-055","title":"Guardia de seguridad · 24x24","location":"Álvaro Obregón, CDMX","target":1},{"ref":"ET-056","code":"SPCE-VAC-056","title":"Guardia de seguridad · 12x12","location":"Benito Juárez, CDMX","target":1},{"ref":"ET-057","code":"SPCE-VAC-057","title":"Guardia de seguridad · 24x24","location":"Tlalnepantla, Estado de México","target":1},{"ref":"ET-058","code":"SPCE-VAC-058","title":"Guardia de seguridad · L-S 7–19","location":"Venustiano Carranza, CDMX","target":1},{"ref":"ET-067","code":"SPCE-VAC-067","title":"Operador de quinta rueda","location":"Tultitlán, Cuautitlán y Azcapotzalco","target":19}]){
  const id=(await db.query("insert into cl360_saas_vacancies(workspace_id,code,title,location,target,status) values($1,$2,$3,$4,$5,'active') returning id",[w,x.code,x.title,x.location,x.target])).rows[0].id;
  await db.query("insert into cl360_saas_vacancy_recruiters values($1,$2,$3,true)",[w,id,a]);
 }
 await db.query("insert into cl360_saas_vacancies(workspace_id,code,title,location,target,status) values($1,'SPCE-VAC-066','Operador de ruta vending','Tlalnepantla',10,'active'),($2,'SPCE-VAC-024','Guardia de seguridad · 12x12','Cuauhtémoc, CDMX',500,'active')",[w,other]);
 await db.exec(await readFile(new URL("../docs/cl360-eterni-freelance-public-listings.sql",import.meta.url),"utf8"));
 const read=async()=>{await db.exec("set role anon");try{return (await db.query("select public.cl360_eterni_freelance_public_listings() as data")).rows[0].data;}finally{await db.exec("reset role");}};
 let result=await read();assert.equal(result.length,22);assert.equal(result.reduce((n,r)=>n+r.openings,0),41);assert(result.every(r=>Object.keys(r).sort().join(",")==="contact_ready,openings,ref"&&r.contact_ready===true));
 assert(!(await db.query("select has_table_privilege('anon','public.cl360_saas_vacancies','select') p")).rows[0].p);
 await db.query("update cl360_saas_vacancies set status='closed' where workspace_id=$1 and code='SPCE-VAC-024'",[w]);assert.equal((await read()).length,21);
 await db.query("update cl360_saas_vacancies set title='Changed' where workspace_id=$1 and code='SPCE-VAC-028'",[w]);assert.equal((await read()).length,20);
 await db.query("update cl360_saas_vacancy_recruiters set active=false where workspace_id=$1 and vacancy_id=(select id from cl360_saas_vacancies where workspace_id=$1 and code='SPCE-VAC-032')",[w]);assert.equal((await read()).length,19);
 for(const x of [{"code":"SPCE-VAC-020","title":"Auxiliar contable · L-V 8–18; S 9–12","location":"Lindavista, CDMX","target":1},{"code":"SPCE-VAC-063","title":"Promotor de ventas Oriente · 11–20","location":"Iztapalapa / Oriente: Antenas, Delta y Ciudad Jardín","target":1},{"code":"SPCE-VAC-064","title":"Promotor de ventas Centro-Poniente · 11–20","location":"Centro, Polanco y Santa Fe, CDMX","target":1},{"code":"SPCE-VAC-065","title":"Auxiliar técnico de instalaciones · L-S 11–20","location":"Col. Álamos, Benito Juárez, CDMX","target":3}]){
  const id=(await db.query("insert into cl360_saas_vacancies(workspace_id,code,title,location,target,status) values($1,$2,$3,$4,$5,'active') returning id",[w,x.code,x.title,x.location,x.target])).rows[0].id;
  await db.query("insert into cl360_saas_vacancy_recruiters values($1,$2,$3,true)",[w,id,a]);
 }
 for(const [code,title,location,target] of [
 ['SPCE-VAC-059','Técnico multifuncional · L-V 9–17; S 8–13','CDMX, inmuebles por proyecto',1],
 ['SPCE-VAC-062','Operador de 3.5 toneladas · L-S 6–15','Zona AIFA, Estado de México',4],
 ['SPCE-VAC-066','Operador de ruta vending · L-V 6:30–16:30','Tlalnepantla, Estado de México',1]
 ]) {
  const id=(await db.query("insert into cl360_saas_vacancies(workspace_id,code,title,location,target,status) values($1,$2,$3,$4,$5,'active') returning id",[w,code,title,location,target])).rows[0].id;
  await db.query("insert into cl360_saas_vacancy_recruiters values($1,$2,$3,true)",[w,id,a]);
 }
 await db.query("update cl360_saas_vacancies set status='closed' where workspace_id=$1 and code not in ('SPCE-VAC-020','SPCE-VAC-059','SPCE-VAC-062','SPCE-VAC-063','SPCE-VAC-064','SPCE-VAC-065','SPCE-VAC-066','SPCE-VAC-067')",[w]);
 const added=await read();
 assert.equal(added.length,8);assert.equal(added.reduce((n,r)=>n+r.openings,0),31);
 await db.exec("update messenger_channel_configs set status='disconnected'");assert((await read()).every(x=>!x.contact_ready));
 await db.exec("update cl360_saas_trial_access set revoked_at=now()");assert.deepEqual(await read(),[]);
 }finally{await db.close();}
});