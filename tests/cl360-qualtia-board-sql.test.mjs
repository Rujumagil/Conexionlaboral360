import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
test('public projection is a boolean and closes when any owned pilot eligibility is removed',async()=>{
 const db=new PGlite();
 try{
 await db.exec(`
  create role anon;create role authenticated;create schema auth;
  create table auth.users(id int,email text,email_confirmed_at timestamptz);
  create table public.cl360_saas_trial_access(workspace_id int,vacancy_id int,user_id int,activated_at timestamptz,expires_at timestamptz,revoked_at timestamptz);
  create table public.cl360_saas_vacancies(workspace_id int,id int,code text,title text,location text,status text);
  create table public.cl360_saas_vacancy_recruiters(workspace_id int,vacancy_id int,user_id int,active boolean);
  create table public.cl360_saas_workspaces(workspace_id int,status text);
  create table public.cl360_saas_memberships(workspace_id int,user_id int,status text,role text);
  create table public.workspaces(id int,organization_id int,workspace_type text,status text);
  create table public.organizations(id int,status text);
 `);
 await db.exec(readFileSync(new URL('../docs/cl360-qualtia-board.sql',import.meta.url),'utf8'));
 const visible=async()=>{await db.exec('set role anon');try{return (await db.query('select cl360_qualtia_board_visible() as visible')).rows[0].visible;}finally{await db.exec('reset role');}};
 assert.equal(await visible(),false);
 await db.exec(`
  insert into auth.users values(1,'somos.eterni.mx@gmail.com',now());
  insert into public.cl360_saas_trial_access values(2,3,1,now()-interval '1 day',now()+interval '1 day',null);
  insert into public.cl360_saas_vacancies values(2,3,'QUALTIA-PROD','Qualtia · Operario de producción / Ayudante general','San Nicolás de los Garza, Nuevo León','active');
  insert into public.cl360_saas_vacancy_recruiters values(2,3,1,true);
  insert into public.cl360_saas_workspaces values(2,'active');
  insert into public.cl360_saas_memberships values(2,1,'active','recruiter');
  insert into public.workspaces values(2,4,'client','inactive');
  insert into public.organizations values(4,'active');
 `);
 assert.equal(await visible(),true);
 await db.exec("update cl360_saas_vacancy_recruiters set user_id=99");
 assert.equal(await visible(),false);
 await db.exec("update cl360_saas_vacancy_recruiters set user_id=1;update cl360_saas_vacancies set status='closed'");
 assert.equal(await visible(),false);
 await db.exec("update cl360_saas_vacancies set status='active';update cl360_saas_trial_access set expires_at=now()");
 assert.equal(await visible(),false);
 }finally{await db.close();}
});
