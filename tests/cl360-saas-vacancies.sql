\set ON_ERROR_STOP on
-- Disposable PostgreSQL only.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to authenticated;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
create table public.profiles(id uuid primary key references auth.users(id),display_name text,full_name text);
create table public.organizations(id uuid primary key default gen_random_uuid(),name text not null,slug text not null unique,status text not null);
create table public.workspaces(id uuid primary key default gen_random_uuid(),organization_id uuid not null references public.organizations(id),name text not null,slug text not null,business_name text,workspace_type text not null,status text not null,unique(organization_id,slug));
create table public.workspace_members(workspace_id uuid not null references public.workspaces(id),user_id uuid not null references public.profiles(id),role text not null,status text not null,unique(workspace_id,user_id));
alter table public.organizations enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
grant select,insert,update on public.organizations,public.workspaces,public.workspace_members to service_role;
\ir ../docs/cl360-saas-access-foundation.sql
\ir ../docs/cl360-saas-client-provisioning.sql
\ir ../docs/cl360-saas-member-invitations.sql
\ir ../docs/cl360-saas-team-admin.sql
\ir ../docs/cl360-saas-recruiter-applications.sql
\ir ../docs/cl360-saas-recruiter-applications.sql
create function public.test_expect(ok boolean,label text) returns text language plpgsql security invoker as $$
begin if ok is distinct from true then raise exception 'FAIL: %',label; end if; return 'PASS: '||label; end $$;
insert into auth.users select ('10000000-0000-0000-0000-'||lpad(i::text,12,'0'))::uuid,'user'||i||'@example.invalid',now() from generate_series(1,5) i;
insert into public.profiles select id,split_part(email,'@',1),null from auth.users;
insert into public.organizations(id,name,slug,status) values
 ('00000000-0000-0000-0001-00000000000a','A','company-a','active'),('00000000-0000-0000-0001-00000000000b','B','company-b','active');
insert into public.workspaces(id,organization_id,name,slug,workspace_type,status) values
 ('00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0001-00000000000a','A jobs','a','client','active'),
 ('00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0001-00000000000b','B jobs','b','client','active');
insert into public.cl360_saas_workspaces(workspace_id,status) values ('00000000-0000-0000-0000-00000000000a','active'),('00000000-0000-0000-0000-00000000000b','active');
insert into public.workspace_members values
 ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000001','viewer','active'),
 ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000002','viewer','active'),
 ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000003','viewer','active'),
 ('00000000-0000-0000-0000-00000000000b','10000000-0000-0000-0000-000000000004','viewer','active'),
 ('00000000-0000-0000-0000-00000000000b','10000000-0000-0000-0000-000000000005','viewer','active');
insert into public.cl360_saas_memberships(workspace_id,user_id,role,status) values
 ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000001','owner','active'),
 ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000002','recruiter','active'),
 ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000003','admin','active'),
 ('00000000-0000-0000-0000-00000000000b','10000000-0000-0000-0000-000000000004','owner','active'),
 ('00000000-0000-0000-0000-00000000000b','10000000-0000-0000-0000-000000000005','recruiter','active');

-- Second recruiter in company A; first remains user2. User5 belongs to B.
insert into auth.users values('10000000-0000-0000-0000-000000000006','user6@example.invalid',now());
insert into public.profiles values('10000000-0000-0000-0000-000000000006','user6',null);
insert into public.workspace_members values('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000006','viewer','active');
insert into public.cl360_saas_memberships(workspace_id,user_id,role,status) values('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000006','recruiter','active');
\ir ../docs/cl360-saas-vacancies.sql
\ir ../docs/cl360-saas-vacancies.sql
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
select set_config('test.vacancy',public.cl360_saas_create_vacancy('00000000-0000-0000-0000-00000000000a','G01','Guardia','Zapopan',2)::text,false);
select public.test_expect(public.cl360_saas_set_vacancy_recruiter('00000000-0000-0000-0000-00000000000a',current_setting('test.vacancy')::uuid,'10000000-0000-0000-0000-000000000002',true),'assign recruiter');
select public.test_expect(public.cl360_saas_set_vacancy_recruiter('00000000-0000-0000-0000-00000000000a',current_setting('test.vacancy')::uuid,'10000000-0000-0000-0000-000000000006',true),'assign second recruiter');
do $$ begin
 begin perform public.cl360_saas_set_vacancy_recruiter('00000000-0000-0000-0000-00000000000a',current_setting('test.vacancy')::uuid,'10000000-0000-0000-0000-000000000005',true); raise exception 'foreign recruiter accepted'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
select public.test_expect(jsonb_array_length(public.cl360_saas_my_vacancies('00000000-0000-0000-0000-00000000000a'))=1,'assigned vacancy visible');
select public.test_expect(not has_function_privilege(current_user,'public.cl360_saas_create_application(uuid,uuid,text,text,text)','EXECUTE'),'old text-only endpoint blocked');
select public.test_expect(not has_table_privilege(current_user,'public.cl360_saas_vacancies','SELECT,INSERT,UPDATE,DELETE'),'direct vacancy table blocked');
select set_config('test.app',(public.cl360_saas_create_linked_application('00000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-000000000001','Synthetic',null,current_setting('test.vacancy')::uuid)->>'id'),false);
select public.test_expect(not (public.cl360_saas_create_linked_application('00000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-000000000001','Synthetic',null,current_setting('test.vacancy')::uuid)->>'created')::boolean,'linked request idempotent');
do $$ begin
 begin perform public.cl360_saas_create_vacancy('00000000-0000-0000-0000-00000000000a','X01','X1','Test',1); raise exception 'recruiter granted create'; exception when insufficient_privilege then null; end;
 begin perform public.cl360_saas_vacancy_snapshot('00000000-0000-0000-0000-00000000000a'); raise exception 'recruiter granted admin snapshot'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000005',false);
select public.test_expect(jsonb_array_length(public.cl360_saas_my_vacancies('00000000-0000-0000-0000-00000000000b'))=0,'other company empty');
do $$ begin
 begin perform public.cl360_saas_create_linked_application('00000000-0000-0000-0000-00000000000b',gen_random_uuid(),'Foreign',null,current_setting('test.vacancy')::uuid); raise exception 'cross tenant linked'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
select public.test_expect((public.cl360_saas_vacancy_snapshot('00000000-0000-0000-0000-00000000000a')->'vacancies'->0->>'in_progress')::int=1,'pipeline count');
select public.test_expect(public.cl360_saas_reassign_application('00000000-0000-0000-0000-00000000000a',current_setting('test.app')::uuid,1,'10000000-0000-0000-0000-000000000006'),'reassign within company');
do $$ begin
 begin perform public.cl360_saas_reassign_application('00000000-0000-0000-0000-00000000000a',current_setting('test.app')::uuid,1,'10000000-0000-0000-0000-000000000002'); raise exception 'stale reassignment'; exception when serialization_failure then null; end;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
select public.test_expect((public.cl360_saas_recruiter_snapshot('00000000-0000-0000-0000-00000000000a')->>'total')::int=0,'old recruiter loses portfolio access');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000006',false);
select public.test_expect((public.cl360_saas_recruiter_snapshot('00000000-0000-0000-0000-00000000000a')->>'total')::int=1,'new recruiter sees application');
select public.cl360_saas_advance_application('00000000-0000-0000-0000-00000000000a',current_setting('test.app')::uuid,2,'contacted');
select public.cl360_saas_advance_application('00000000-0000-0000-0000-00000000000a',current_setting('test.app')::uuid,3,'evaluation');
select public.cl360_saas_advance_application('00000000-0000-0000-0000-00000000000a',current_setting('test.app')::uuid,4,'hired');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
select public.test_expect((public.cl360_saas_vacancy_snapshot('00000000-0000-0000-0000-00000000000a')->'vacancies'->0->>'hired')::int=1,'actual hire coverage');
select public.test_expect(public.cl360_saas_set_vacancy_status('00000000-0000-0000-0000-00000000000a',current_setting('test.vacancy')::uuid,'closed'),'close vacancy');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000006',false);
select public.test_expect(jsonb_array_length(public.cl360_saas_my_vacancies('00000000-0000-0000-0000-00000000000a'))=0,'closed not selectable');
do $$ begin
 begin perform public.cl360_saas_create_linked_application('00000000-0000-0000-0000-00000000000a',gen_random_uuid(),'Closed',null,current_setting('test.vacancy')::uuid); raise exception 'closed accepted'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select public.test_expect((select count(*)=5 from public.cl360_saas_vacancy_audit),'audit creation, two assignments, reassignment, closure');
select public.test_expect((select count(*)=1 from public.cl360_saas_applications where vacancy_id=current_setting('test.vacancy')::uuid),'catalog foreign key persisted');

update public.cl360_saas_memberships set role='supervisor' where workspace_id='00000000-0000-0000-0000-00000000000a' and user_id='10000000-0000-0000-0000-000000000003';
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
select public.test_expect(jsonb_array_length(public.cl360_saas_vacancy_snapshot('00000000-0000-0000-0000-00000000000a')->'vacancies')=1,'supervisor aggregate access');
select public.test_expect(jsonb_array_length(public.cl360_saas_vacancy_snapshot('00000000-0000-0000-0000-00000000000a')->'applications')=0,'supervisor no candidate details');
do $$ begin
 begin perform public.cl360_saas_set_vacancy_status('00000000-0000-0000-0000-00000000000a',current_setting('test.vacancy')::uuid,'active'); raise exception 'supervisor allowed mutation'; exception when insufficient_privilege then null; end;
end $$;
reset role;


\ir ../docs/cl360-saas-job-board.sql
\ir ../docs/cl360-saas-job-board.sql

-- Publishing is a distinct, off-by-default step in a disposable two-company fixture.
set role anon;
select public.test_expect((select count(*)=0 from public.cl360_saas_list_published_jobs()),'board empty until explicitly published');
select public.test_expect(not has_function_privilege(current_user,'public.cl360_saas_set_job_publication(uuid,uuid,integer,boolean,text,text,text)','EXECUTE'),'anon cannot publish');
select public.test_expect(not has_table_privilege(current_user,'public.cl360_saas_job_publications','SELECT'),'anon cannot read source tables');
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
select public.cl360_saas_set_vacancy_status('00000000-0000-0000-0000-00000000000a',current_setting('test.vacancy')::uuid,'active');
select public.test_expect(not (public.cl360_saas_job_board_snapshot('00000000-0000-0000-0000-00000000000a')->>'enabled')::boolean,'open job still private and board disabled');
do $$ begin
 begin perform public.cl360_saas_set_job_publication('00000000-0000-0000-0000-00000000000a',current_setting('test.vacancy')::uuid,0,true,'Empresa demostración','Guardia ficticia','Zona Centro'); raise exception 'disabled board allowed publication'; exception when insufficient_privilege then null; end;
end $$;
reset role;
insert into public.cl360_saas_job_board_settings(workspace_id,enabled,allow_assigned_recruiters) values ('00000000-0000-0000-0000-00000000000a',true,false),('00000000-0000-0000-0000-00000000000b',true,false);
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
select public.test_expect(not (public.cl360_saas_job_board_snapshot('00000000-0000-0000-0000-00000000000a')->>'enabled')::boolean,'assigned recruiter still requires enabled delegation');
do $$ begin
 begin perform public.cl360_saas_set_job_publication('00000000-0000-0000-0000-00000000000a',current_setting('test.vacancy')::uuid,0,true,'Empresa demostración','Guardia ficticia','Zona Centro'); raise exception 'unapproved recruiter allowed publication'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
do $$ begin
 begin perform public.cl360_saas_set_job_publication('00000000-0000-0000-0000-00000000000a',current_setting('test.vacancy')::uuid,0,true,'Empresa demostración','Guardia ficticia','Zona Centro'); raise exception 'supervisor allowed publication'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000004',false);
select set_config('test.board_other',public.cl360_saas_create_vacancy('00000000-0000-0000-0000-00000000000b','B01','Interna B','Zona B',1)::text,false);
do $$ begin
 begin perform public.cl360_saas_set_job_publication('00000000-0000-0000-0000-00000000000b',current_setting('test.vacancy')::uuid,0,true,'Empresa demostración','Guardia ficticia','Zona Centro'); raise exception 'another workspace allowed publication'; exception when insufficient_privilege then null; end;
end $$;
reset role;
update public.cl360_saas_job_board_settings set allow_assigned_recruiters=true where workspace_id='00000000-0000-0000-0000-00000000000a';
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
select public.test_expect(jsonb_array_length(public.cl360_saas_job_board_snapshot('00000000-0000-0000-0000-00000000000a')->'vacancies')=1,'enabled recruiter sees only assigned vacancies');
select public.test_expect((public.cl360_saas_set_job_publication('00000000-0000-0000-0000-00000000000a',current_setting('test.vacancy')::uuid,0,true,'Empresa demostración','Guardia ficticia','Zona Centro')->>'published')::boolean,'authorized assigned recruiter published explicit public fields');
do $$ begin
 begin perform public.cl360_saas_set_job_publication('00000000-0000-0000-0000-00000000000a',current_setting('test.vacancy')::uuid,0,true,'Empresa demostración','Guardia ficticia','Zona Centro'); raise exception 'stale publish accepted'; exception when serialization_failure then null; end;
end $$;
reset role;
set role anon;
select public.test_expect((select count(*)=1 from public.cl360_saas_list_published_jobs()),'only explicitly published vacancy is visible; private company B listing excluded');
select public.test_expect((select (to_jsonb(j)-array['public_id','company_name','title','zone'])='{}'::jsonb
 from public.cl360_saas_list_published_jobs() j),'public projection contains no workspace, internal IDs, notes or applicant data');
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
select public.test_expect(not (public.cl360_saas_set_job_publication('00000000-0000-0000-0000-00000000000a',current_setting('test.vacancy')::uuid,1,false,null,null,null)->>'published')::boolean,'authorized manual withdrawal');
select public.test_expect((public.cl360_saas_set_job_publication('00000000-0000-0000-0000-00000000000a',current_setting('test.vacancy')::uuid,2,true,'Empresa demostración','Guardia ficticia','Zona Centro')->>'published')::boolean,'explicit republish');
select public.test_expect(public.cl360_saas_set_vacancy_status('00000000-0000-0000-0000-00000000000a',current_setting('test.vacancy')::uuid,'closed'),'closing withdraws the listing');
select public.test_expect(public.cl360_saas_set_vacancy_status('00000000-0000-0000-0000-00000000000a',current_setting('test.vacancy')::uuid,'active'),'reopening does not republish');
reset role;
set role anon;
select public.test_expect((select count(*)=0 from public.cl360_saas_list_published_jobs()),'no implicit republication on reopening');
reset role;
select public.test_expect((select count(*)=4 from public.cl360_saas_job_publication_audit),'publication actions and closure audited');
