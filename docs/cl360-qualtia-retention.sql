-- Draft only: apply after the base Qualtia intake and integrate the marker handoff.
-- This migration schedules nothing and never enables destructive retention.
alter table cl360_saas_private.qual_intake_queue
 add column if not exists retention_person_id uuid;
create index if not exists qual_intake_retention_origin_idx
 on cl360_saas_private.qual_intake_queue(workspace_id,application_id)
 where retention_person_id is not null;

create table if not exists cl360_saas_private.qual_retention_switch (
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default false
);
insert into cl360_saas_private.qual_retention_switch (enabled) values(false) on conflict do nothing;
alter table cl360_saas_private.qual_retention_switch enable row level security;
revoke all on cl360_saas_private.qual_retention_switch from public,anon,authenticated,service_role;

-- Call specifically after an actual created=true linked-application response, in the
-- same authenticated take transaction after setting q.application_id/taken_at.
create or replace function cl360_saas_private.qual_retention_mark(p_receipt uuid,p_application uuid)
returns void language plpgsql security invoker set search_path=''
as $retention$
begin
 update cl360_saas_private.qual_intake_queue q set retention_person_id=a.person_id
 from public.cl360_saas_applications a,public.cl360_saas_people p
 where q.id=p_receipt and q.recruiter_id=auth.uid() and q.application_id=p_application
 and q.taken_at is not null and q.retention_person_id is null
 and (a.workspace_id,a.id,a.vacancy_id,a.request_id,a.created_by)=(q.workspace_id,q.application_id,q.vacancy_id,q.id,q.recruiter_id)
 and (p.workspace_id,p.id,p.created_by)=(a.workspace_id,a.person_id,a.created_by)
 and p.created_at>=q.received_at and a.created_at>=q.received_at;
 if not found then raise exception 'retention_origin_unverified' using errcode='42501'; end if;
end
$retention$;

create or replace function cl360_saas_private.qual_retention_due()
returns table(receipt_id uuid,workspace_id uuid,application_id uuid,person_at_intake uuid,recruiter_at_intake uuid,closed_at timestamptz)
language sql stable security invoker set search_path=''
as $retention$
 select q.id,q.workspace_id,q.application_id,q.retention_person_id,q.recruiter_id,e.occurred_at
 from cl360_saas_private.qual_intake_queue q
 join public.cl360_saas_applications a
 on (a.workspace_id,a.id,a.vacancy_id,a.request_id,a.created_by)=(q.workspace_id,q.application_id,q.vacancy_id,q.id,q.recruiter_id)
 join public.cl360_saas_application_events e
 on (e.workspace_id,e.application_id,e.version,e.after_stage)=(a.workspace_id,a.id,a.version,a.stage)
 where q.taken_at is not null and q.retention_person_id is not null and a.stage in ('closed','hired')
 and e.before_stage in ('new','contacted','interview','evaluation') and e.occurred_at>=q.taken_at
 and (((e.occurred_at at time zone 'America/Mexico_City')+interval '1 year') at time zone 'America/Mexico_City') <= now()
$retention$;

-- Private admin/cron only. No data/IDs in output. Dry-run is always available.
-- Separate gate is checked inside the transaction before any destructive action.
create or replace function cl360_saas_private.qual_retention_prune(p_execute boolean default false,p_limit integer default 25)
returns jsonb language plpgsql security invoker set search_path=''
as $retention$
declare rec record; n_due integer; n_apps integer:=0; n_people integer:=0; n_retained_people integer:=0; n_blocked integer:=0;
begin
 if p_limit is null or p_limit not between 1 and 50 then raise exception 'invalid_retention_limit' using errcode='22023';end if;
 select count(*) into n_due from cl360_saas_private.qual_retention_due();
 if p_execute is distinct from true then return jsonb_build_object('dry_run',true,'due',n_due); end if;
 perform 1 from cl360_saas_private.qual_retention_switch c where c.singleton and c.enabled for share;
 if not found then raise exception 'retention_disabled' using errcode='42501'; end if;
 for rec in
  select d.* from cl360_saas_private.qual_retention_due() d
  join public.cl360_saas_applications a on (a.workspace_id,a.id)=(d.workspace_id,d.application_id)
  join cl360_saas_private.qual_intake_queue q on q.id=d.receipt_id
  order by d.closed_at,d.receipt_id limit p_limit for update of a,q skip locked
 loop
  -- Lock the proven-origin person in case another live file starts referencing it.
  -- NOWAIT defers this row rather than deadlocking with concurrent fulfilment.
  begin
   if not exists(select 1 from cl360_saas_private.qual_retention_due() d where d.receipt_id=rec.receipt_id and d.workspace_id=rec.workspace_id and d.application_id=rec.application_id) then continue;end if;
   perform 1 from public.cl360_saas_people p where p.workspace_id=rec.workspace_id and p.id=rec.person_at_intake
    and p.created_by=rec.recruiter_at_intake for update nowait;
   delete from public.cl360_saas_interview_events x using public.cl360_saas_interviews i
    where (x.workspace_id,x.interview_id)=(i.workspace_id,i.id)
     and i.workspace_id=rec.workspace_id and i.application_id=rec.application_id;
   delete from public.cl360_saas_followup_events x using public.cl360_saas_followups f
    where (x.workspace_id,x.followup_id)=(f.workspace_id,f.id)
     and f.workspace_id=rec.workspace_id and f.application_id=rec.application_id;
   delete from public.cl360_saas_interviews where workspace_id=rec.workspace_id and application_id=rec.application_id;
   delete from public.cl360_saas_followups where workspace_id=rec.workspace_id and application_id=rec.application_id;
   delete from public.cl360_saas_application_events where workspace_id=rec.workspace_id and application_id=rec.application_id;
   delete from public.cl360_saas_vacancy_audit a using public.cl360_saas_applications app
    where a.workspace_id=rec.workspace_id and app.workspace_id=rec.workspace_id and app.id=rec.application_id
     and a.vacancy_id=app.vacancy_id and a.action='reassignment' and a.details->>'application_id'=rec.application_id::text;
   -- The receipt is removed via its application foreign key. No unrelated IDs are touched.
   delete from public.cl360_saas_applications where workspace_id=rec.workspace_id and id=rec.application_id;
   delete from public.cl360_saas_people p where p.workspace_id=rec.workspace_id and p.id=rec.person_at_intake
    and p.created_by=rec.recruiter_at_intake and not exists(
      select 1 from public.cl360_saas_applications a where a.workspace_id=p.workspace_id and a.person_id=p.id
    );
   if found then n_people:=n_people+1;else n_retained_people:=n_retained_people+1;end if;
   n_apps:=n_apps+1;
  exception when foreign_key_violation or restrict_violation or lock_not_available then
   -- Roll back the matching row's entire deletion chain; never widen the cascade.
   n_blocked:=n_blocked+1;
  end;
 end loop;
 return jsonb_build_object('dry_run',false,'due',n_due,'applications_removed',n_apps,'people_removed',n_people,
  'people_preserved',n_retained_people,'needs_review',n_blocked);
end
$retention$;

revoke all on function cl360_saas_private.qual_retention_mark(uuid,uuid),
 cl360_saas_private.qual_retention_due(),cl360_saas_private.qual_retention_prune(boolean,integer)
 from public,anon,authenticated,service_role;
