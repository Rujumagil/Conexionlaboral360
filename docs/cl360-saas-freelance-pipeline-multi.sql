-- Add configurable multi-vacancy pipelines without changing existing enabled scope or events.
begin;
alter table cl360_saas_private.freelance_pipeline_scope add column template text not null default 'tem' check(template in ('tem','standard'));
alter table cl360_saas_private.freelance_pipeline_scope alter column entry_amount_mxn drop not null,alter column retention_amount_mxn drop not null,alter column potential_bonus_mxn drop not null;
-- Replace only the two exact constraints created by the previous migration.
alter table cl360_saas_private.freelance_pipeline_events
 drop constraint freelance_pipeline_events_command_check,drop constraint freelance_pipeline_events_check;
alter table cl360_saas_private.freelance_pipeline_events
 add constraint freelance_pipeline_command_v2 check(command in ('advance','skip','hold','resume','paid_entry','paid_retention')),
 add constraint freelance_pipeline_pair_v2 check((command in ('advance','skip'))=(milestone is not null)),
 add column amount_mxn int check(amount_mxn is null or (amount_mxn>0 and command in ('paid_entry','paid_retention')));
create function cl360_saas_private.freelance_pipeline_template(p_template text) returns text[] language sql immutable set search_path='' as $$
 select case p_template when 'tem' then cl360_saas_private.freelance_pipeline_milestones()
 when 'standard' then array_remove(array_remove(cl360_saas_private.freelance_pipeline_milestones(),'driving_test'),'guarantee_closed') end
$$;
create function cl360_saas_private.freelance_pipeline_state_v2(p_workspace uuid,p_application uuid)
returns jsonb language sql stable set search_path='' as $$
 select cl360_saas_private.freelance_pipeline_state(p_workspace,p_application)||
 jsonb_build_object('progress',coalesce(jsonb_agg(jsonb_build_object('key',e.milestone,'at',e.recorded_at,'status',case when e.command='advance' then 'verified' else 'not_applicable' end) order by e.version) filter(where e.command in ('advance','skip')),'[]'::jsonb),
 'entryPaidAmount',max(e.amount_mxn) filter(where e.command='paid_entry'),
 'retentionPaidAmount',max(e.amount_mxn) filter(where e.command='paid_retention'))
 from cl360_saas_private.freelance_pipeline_events e where e.workspace_id=p_workspace and e.application_id=p_application
$$;
create function cl360_saas_private.freelance_pipeline_catalog(p_workspace uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',s.vacancy_id,'title',s.title,'code',v.code,'vacancyTitle',v.title) order by v.code,s.vacancy_id),'[]'::jsonb)
 from cl360_saas_private.freelance_pipeline_access(p_workspace) s join public.cl360_saas_vacancies v on (v.workspace_id,v.id)=(s.workspace_id,s.vacancy_id)
$$;
create function cl360_saas_private.freelance_pipeline_read_v2(p_workspace uuid,p_vacancy uuid,p_page int)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare cfg cl360_saas_private.freelance_pipeline_scope%rowtype; total int; items jsonb;
begin
 if p_page is null or p_page<1 or p_page>2000 then raise exception 'invalid_page' using errcode='22023';end if;
 select * into cfg from cl360_saas_private.freelance_pipeline_access(p_workspace) x where x.vacancy_id=p_vacancy;
 if not found then return null;end if;
 select count(*)::int into total from public.cl360_saas_applications a where (a.workspace_id,a.vacancy_id,a.assigned_user_id)=(cfg.workspace_id,cfg.vacancy_id,cfg.recruiter_id);
 select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'name',x.full_name,'stage',x.stage,'hiredAt',x.hired_at,'createdAt',x.created_at,
 'canonicalVersion',x.version,'pipeline',cl360_saas_private.freelance_pipeline_state_v2(cfg.workspace_id,x.id)) order by x.created_at desc,x.id),'[]'::jsonb) into items
 from (select a.id,a.stage,a.hired_at,a.created_at,a.version,p.full_name from public.cl360_saas_applications a join public.cl360_saas_people p on (p.workspace_id,p.id)=(a.workspace_id,a.person_id)
 where (a.workspace_id,a.vacancy_id,a.assigned_user_id)=(cfg.workspace_id,cfg.vacancy_id,cfg.recruiter_id)
 order by a.created_at desc,a.id limit 5 offset (p_page-1)*5) x;
 return jsonb_build_object('workspace_id',cfg.workspace_id,'recruiter_id',cfg.recruiter_id,'vacancy_id',cfg.vacancy_id,'title',cfg.title,'partner',cfg.partner_label,'employer',cfg.employer_label,
 'template',cfg.template,'milestones',to_jsonb(cl360_saas_private.freelance_pipeline_template(cfg.template)),
 'entryAmount',cfg.entry_amount_mxn,'retentionAmount',cfg.retention_amount_mxn,'possibleBonus',cfg.potential_bonus_mxn,'page',p_page,'total',total,'items',items);
end $$;
create or replace function cl360_saas_private.freelance_pipeline_command(p_workspace uuid,p_application uuid,p_expected int,p_request uuid,p_command text,p_milestone text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare cfg cl360_saas_private.freelance_pipeline_scope%rowtype; a public.cl360_saas_applications%rowtype;
 prior cl360_saas_private.freelance_pipeline_events%rowtype; st jsonb; next_key text; n int; day_count int; paid_amount int;
begin
 if p_request is null or p_expected is null or p_expected<0 or p_command is null or p_command not in ('advance','skip','hold','resume','paid_entry','paid_retention')
 or (p_command in ('advance','skip')) is distinct from (p_milestone is not null) then raise exception 'invalid_command' using errcode='22023'; end if;
 perform cl360_saas_private.lock_recruiter(p_workspace);
 select s.* into cfg from cl360_saas_private.freelance_pipeline_scope s
 join public.cl360_saas_vacancy_recruiters r on (r.workspace_id,r.vacancy_id,r.user_id)=(s.workspace_id,s.vacancy_id,s.recruiter_id)
 join public.cl360_saas_vacancies v on (v.workspace_id,v.id)=(s.workspace_id,s.vacancy_id)
 where s.workspace_id=p_workspace and s.recruiter_id=auth.uid() and s.enabled and r.active and v.status='active'
 and cl360_saas_private.caller_recruitment_role(p_workspace)='recruiter'
 and exists(select 1 from public.cl360_saas_applications a1 where (a1.workspace_id,a1.id,a1.vacancy_id,a1.assigned_user_id)=(s.workspace_id,p_application,s.vacancy_id,s.recruiter_id)) for share of s,r,v;
 if not found then raise exception 'pipeline_unavailable' using errcode='42501';end if;
 select * into a from public.cl360_saas_applications x where (x.workspace_id,x.id,x.vacancy_id,x.assigned_user_id)=(cfg.workspace_id,p_application,cfg.vacancy_id,cfg.recruiter_id) for update;
 if not found then raise exception 'pipeline_unavailable' using errcode='42501';end if;
 select * into prior from cl360_saas_private.freelance_pipeline_events e where e.workspace_id=p_workspace and e.application_id=p_application and e.request_id=p_request;
 st:=cl360_saas_private.freelance_pipeline_state_v2(p_workspace,p_application);n:=(st->>'version')::int;
 if found then
  if (prior.command,prior.milestone,prior.actor_id,prior.vacancy_id) is distinct from (p_command,p_milestone,cfg.recruiter_id,cfg.vacancy_id) then raise exception 'request_conflict' using errcode='22023';end if;
  return st;end if;
 if n<>p_expected then raise exception 'stale_pipeline' using errcode='40001';end if;
 if a.stage='closed' then raise exception 'application_closed' using errcode='42501';end if;
 if p_command='hold' then
  if (st->>'held')::boolean then raise exception 'already_held' using errcode='22023';end if;
 elsif p_command='resume' then
  if not (st->>'held')::boolean then raise exception 'not_held' using errcode='22023';end if;
 else
  if (st->>'held')::boolean then raise exception 'pipeline_held' using errcode='42501';end if;
  if p_command in ('advance','skip') then
   next_key:=(cl360_saas_private.freelance_pipeline_template(cfg.template))[jsonb_array_length(st->'progress')+1];
   if next_key is null or p_milestone is distinct from next_key then raise exception 'invalid_milestone' using errcode='22023';end if;
   if p_command='skip' and p_milestone not in ('partner_references','partner_evaluations','employer_evaluations','induction') then raise exception 'required_milestone' using errcode='22023';end if;
   if p_command='advance' and p_milestone in ('hired','induction','day3','day7','day15','guarantee_closed') then
    if a.stage<>'hired' or a.hired_at is null or not exists(select 1 from public.cl360_saas_application_events e where (e.workspace_id,e.application_id)=(a.workspace_id,a.id) and e.after_stage='hired') then raise exception 'canonical_hire_required' using errcode='42501';end if;
    day_count:=case p_milestone when 'day3' then 3 when 'day7' then 7 when 'day15' then 15 when 'guarantee_closed' then 15 else 0 end;
    if (clock_timestamp() at time zone 'America/Mexico_City')::date < (a.hired_at at time zone 'America/Mexico_City')::date+day_count then raise exception 'followup_not_due' using errcode='22023';end if;
   end if;
  else
   if a.stage<>'hired' or a.hired_at is null then raise exception 'canonical_hire_required' using errcode='42501';end if;
   if p_command='paid_entry' and (coalesce(cfg.entry_amount_mxn,0)<=0 or (st->>'entryPaid')::boolean or not exists(select 1 from jsonb_array_elements(st->'completed') j where j->>'key'='hired')) then raise exception 'entry_not_eligible' using errcode='22023';end if;
   if p_command='paid_retention' and (coalesce(cfg.retention_amount_mxn,0)<=0 or (st->>'retentionPaid')::boolean or not exists(select 1 from jsonb_array_elements(st->'completed') j where j->>'key'='day15')) then raise exception 'retention_not_eligible' using errcode='22023';end if;
  end if;
 end if;
 paid_amount:=case p_command when 'paid_entry' then cfg.entry_amount_mxn when 'paid_retention' then cfg.retention_amount_mxn else null end;
 insert into cl360_saas_private.freelance_pipeline_events(workspace_id,application_id,vacancy_id,actor_id,version,request_id,command,milestone,amount_mxn)
 values(p_workspace,p_application,cfg.vacancy_id,cfg.recruiter_id,n+1,p_request,p_command,p_milestone,paid_amount);
 return cl360_saas_private.freelance_pipeline_state_v2(p_workspace,p_application);
end $$;

create function public.cl360_saas_freelance_pipeline_catalog(p_workspace uuid) returns jsonb language sql stable security invoker set search_path='' as $$ select cl360_saas_private.freelance_pipeline_catalog(p_workspace) $$;
create function public.cl360_saas_freelance_pipeline_v2(p_workspace uuid,p_vacancy uuid,p_page int) returns jsonb language sql stable security invoker set search_path='' as $$ select cl360_saas_private.freelance_pipeline_read_v2(p_workspace,p_vacancy,p_page) $$;
revoke all on function cl360_saas_private.freelance_pipeline_template(text),cl360_saas_private.freelance_pipeline_state_v2(uuid,uuid),cl360_saas_private.freelance_pipeline_read_v2(uuid,uuid,int),cl360_saas_private.freelance_pipeline_catalog(uuid),public.cl360_saas_freelance_pipeline_catalog(uuid),public.cl360_saas_freelance_pipeline_v2(uuid,uuid,int) from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.freelance_pipeline_read_v2(uuid,uuid,int),cl360_saas_private.freelance_pipeline_catalog(uuid),public.cl360_saas_freelance_pipeline_catalog(uuid),public.cl360_saas_freelance_pipeline_v2(uuid,uuid,int) to authenticated;
commit;
