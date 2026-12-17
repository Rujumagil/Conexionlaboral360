const assert=require("node:assert/strict"),test=require("node:test"),fs=require("node:fs"),path=require("node:path");
const template=fs.readFileSync(path.join(__dirname,"../docs/cl360-recruiter-transition-preflight.sql"),"utf8");
const target="00000000-0000-4000-8000-000000000001", other="00000000-0000-4000-8000-000000000002";
test("legacy transition: aggregate only, no auto-import, preserves editions and excludes other accounts",async()=>{
 const {PGlite}=await import("@electric-sql/pglite"),db=new PGlite();
 try{
  await db.exec(`
   create table workspaces(id uuid,status text);
   create table workspace_members(workspace_id uuid,user_id uuid,status text,role text);
   create table cl360_recruiter_profiles(workspace_id uuid,user_id uuid,display_name text,status text);
   create table cl360_weekly_work_records(workspace_id uuid,recruiter_user_id uuid,week_start date,source_sheet text,source_row int,imported_at timestamptz,full_name text,phone text,appointment_at timestamptz,appointment_status text,hired text,hired_on date);
   create table cl360_candidates(id int,workspace_id uuid,assigned_user_id uuid,full_name text,phone text,job_slug text);
   create table cl360_jobs(workspace_id uuid,slug text);
   create table cl360_ats_identity_links(workspace_id uuid,a_week date,a_sheet text,a_row int,a_imported_at timestamptz,b_week date,b_sheet text,b_row int,b_imported_at timestamptz,confirmed_at timestamptz,revoked_at timestamptz);
   insert into workspaces values ('${target}','active'),('${other}','active');
   insert into cl360_recruiter_profiles values ('${target}','${target}','QA','active'),('${other}','${target}','QA','active');
   insert into workspace_members values ('${target}','${target}','inactive','viewer'),('${other}','${target}','active','recruiter');
   insert into cl360_weekly_work_records
   select '${target}','${target}','2026-12-14','fixture',n,'2026-12-16Z',name,phone,t,st,h,hd
   from (values
    (1,'Alfa QA','+52 555 010 0001',timestamptz '2025-12-15Z','pending','SI',date '2025-12-15'),
    (2,'Beta QA','5550100002',null,null,null,null),
    (3,'Beta QA','5215550100002',null,null,null,null),
    (4,'Gamma QA','5550100003',null,null,null,null),
    (5,'Delta QA','5550100004',null,null,null,null),
    (6,'Épsilon QA','5550100005',null,null,null,null),
    (7,'Zeta QA',null,null,null,null,null),
    (8,'','5550100008',null,null,null,null),
    (9,'Eta QA','5550100007',null,null,null,null)
   ) q(n,name,phone,t,st,h,hd);
   insert into cl360_weekly_work_records values ('${other}','${target}','2026-12-14','fixture',10,'2026-12-16Z','Otro espacio','5550100004',null,null,null,null),
    ('${target}','${other}','2026-12-14','fixture',11,'2026-12-16Z','Otra cuenta','5550100004',null,null,null,null);
   insert into cl360_candidates values
    (1,'${target}','${target}','Alfa QA','5550100001','seg'),
    (2,'${target}','${target}','Gamma QA','5550100003','seg'),(3,'${target}','${target}','Gamma QA','5550100003','otra'),
    (4,'${other}','${target}','Delta QA','5550100004','seg'),(5,'${target}','${other}','Delta QA','5550100004','seg'),
    (6,'${target}','${target}','Nombre diferente','5550100005','seg'),
    (7,'${target}','${target}','Eta QA','5550100007','sin-vacante');
   insert into cl360_jobs values ('${target}','seg'),('${other}','sin-vacante');
   insert into cl360_ats_identity_links values
    ('${target}','2026-12-14','fixture',2,'2026-12-16Z','2026-12-14','fixture',3,'2026-12-16Z','2026-12-16Z',null),
    ('${target}','2026-12-14','fixture',2,'2026-12-15Z','2026-12-14','fixture',3,'2026-12-16Z','2026-12-16Z',null);
  `);
  const query=template.replace("values (null::uuid, null::text)",`values ('${target}'::uuid, 'QA'::text)`);
  await db.exec("begin read only");
  const r=(await db.query(query)).rows[0];
  await db.exec("commit");
  assert.deepEqual(r,{scope_matches:1,base_membership_active:false,base_role_recruiter:false,target_schema_present:false,source_rows:9,name_review:1,phone_review:1,repeated_source:2,no_crm:1,multiple_crm:1,name_conflict:1,vacancy_review:1,proposed_for_human_review:1,automatic_imports:0,appointments_with_date:1,overdue_without_result:1,hires_missing_date:0,current_identity_links:1});
  await db.exec(`insert into cl360_recruiter_profiles values ('${target}','${other}','QA','active')`);
  const blocked=(await db.query(query)).rows[0];
  assert.equal(blocked.scope_matches,2);
  assert.equal(blocked.source_rows,0);
  assert.equal(blocked.automatic_imports,0);
 }finally{await db.close();}
});
