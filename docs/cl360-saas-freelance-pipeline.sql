-- Private optional per-vacancy pipeline. No seeded customer, financial terms or candidate.
-- Existing canonical applications remain authoritative; no external communications.
begin;
create table cl360_saas_private.freelance_pipeline_scope (
 workspace_id uuid not null,vacancy_id uuid not null,recruiter_id uuid not null,
 enabled boolean not null default false,
 title text not null check(char_length(title) between 1 and 100),
 partner_label text not null check(char_length(partner_label) between 1 and 100),
 employer_label text not null check(char_length(employer_label) between 1 and 100),
 entry_amount_mxn integer not null check(entry_amount_mxn between 0 and 100000),
 retention_amount_mxn integer not null check(retention_amount_mxn between 0 and 100000),
 potential_bonus_mxn integer not null check(potential_bonus_mxn between 0 and 100000),
 primary key(workspace_id,vacancy_id,recruiter_id),
 foreign key(workspace_id,vacancy_id,recruiter_id) references public.cl360_saas_vacancy_recruiters(workspace_id,vacancy_id,user_id) on delete cascade
);
create table cl360_saas_private.freelance_pipeline_events (
 workspace_id uuid not null, application_id uuid not null, vacancy_id uuid not null, actor_id uuid not null,
 version integer not null check(version>0), request_id uuid not null,
 command text not null check(command in ('advance','hold','resume','paid_entry','paid_retention')),
 milestone text check(milestone in ('attraction','initial_interview','documents_reviewed','registered','partner_interview','partner_references','partner_evaluations','employer_appointment','employer_validation','employer_evaluations','driving_test','hired','induction','day3','day7','day15','guarantee_closed')),
 recorded_at timestamptz not null default clock_timestamp(),
 primary key(workspace_id,application_id,version),
 unique(workspace_id,application_id,request_id),
 foreign key(workspace_id,application_id) references public.cl360_saas_applications(workspace_id,id) on delete cascade,
 check((command='advance')=(milestone is not null))
);
alter table cl360_saas_private.freelance_pipeline_scope enable row level security;
alter table cl360_saas_private.freelance_pipeline_events enable row level security;
revoke all on cl360_saas_private.freelance_pipeline_scope,cl360_saas_private.freelance_pipeline_events from public,anon,authenticated,service_role;

create function cl360_saas_private.freelance_pipeline_milestones()
returns text[] language sql immutable set search_path='' as $$
 select array['attraction','initial_interview','documents_reviewed','registered','partner_interview','partner_references','partner_evaluations','employer_appointment','employer_validation','employer_evaluations','driving_test','hired','induction','day3','day7','day15','guarantee_closed']
$$;
-- Same current canonical recruiter role, exact private scope, active assignment. No broader role or hardcoded IDs.
create function cl360_saas_private.freelance_pipeline_access(p_workspace uuid)
returns setof cl360_saas_private.freelance_pipeline_scope language sql stable security definer set search_path='' as $$
 select s.* from cl360_saas_private.freelance_pipeline_scope s
 join public.cl360_saas_vacancy_recruiters r on (r.workspace_id,r.vacancy_id,r.user_id)=(s.workspace_id,s.vacancy_id,s.recruiter_id)
 join public.cl360_saas_vacancies v on (v.workspace_id,v.id)=(s.workspace_id,s.vacancy_id)
 where s.workspace_id=p_workspace and s.recruiter_id=auth.uid() and s.enabled and r.active
 and v.status='active' and cl360_saas_private.caller_recruitment_role(p_workspace)='recruiter'
$$;
create function cl360_saas_private.freelance_pipeline_state(p_workspace uuid,p_application uuid)
returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('version',coalesce(max(e.version),0),
 'completed',coalesce(jsonb_agg(jsonb_build_object('key',e.milestone,'at',e.recorded_at) order by e.version) filter(where e.command='advance'),'[]'::jsonb),
 'held',coalesce((array_agg(e.command order by e.version desc) filter(where e.command in ('hold','resume')))[1]='hold',false),
 'entryPaid',coalesce(bool_or(e.command='paid_entry'),false),
 'retentionPaid',coalesce(bool_or(e.command='paid_retention'),false))
 from cl360_saas_private.freelance_pipeline_events e where e.workspace_id=p_workspace and e.application_id=p_application
$$;
create function cl360_saas_private.freelance_pipeline_read(p_workspace uuid,p_page int)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare cfg cl360_saas_private.freelance_pipeline_scope%rowtype; total int; items jsonb;
begin
 if p_page is null or p_page<1 or p_page>2000 then raise exception 'invalid_page' using errcode='22023'; end if;
 select * into cfg from cl360_saas_private.freelance_pipeline_access(p_workspace);
 if not found or (select count(*) from cl360_saas_private.freelance_pipeline_access(p_workspace))<>1 then return null; end if;
 select count(*)::int into total from public.cl360_saas_applications a
 where (a.workspace_id,a.vacancy_id,a.assigned_user_id)=(cfg.workspace_id,cfg.vacancy_id,cfg.recruiter_id);
 select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'name',x.full_name,'stage',x.stage,'hiredAt',x.hired_at,
 'createdAt',x.created_at,'canonicalVersion',x.version,'pipeline',cl360_saas_private.freelance_pipeline_state(cfg.workspace_id,x.id)) order by x.created_at desc,x.id),'[]'::jsonb) into items
 from (select a.id,a.stage,a.hired_at,a.created_at,a.version,p.full_name from public.cl360_saas_applications a
 join public.cl360_saas_people p on (p.workspace_id,p.id)=(a.workspace_id,a.person_id)
 where (a.workspace_id,a.vacancy_id,a.assigned_user_id)=(cfg.workspace_id,cfg.vacancy_id,cfg.recruiter_id)
 order by a.created_at desc,a.id limit 5 offset (p_page-1)*5) x;
 return jsonb_build_object('workspace_id',cfg.workspace_id,'recruiter_id',cfg.recruiter_id,'vacancy_id',cfg.vacancy_id,
 'title',cfg.title,'partner',cfg.partner_label,'employer',cfg.employer_label,
 'entryAmount',cfg.entry_amount_mxn,'retentionAmount',cfg.retention_amount_mxn,'possibleBonus',cfg.potential_bonus_mxn,'page',p_page,'total',total,'items',items);
end $$;

create function cl360_saas_private.freelance_pipeline_command(p_workspace uuid,p_application uuid,p_expected int,p_request uuid,p_command text,p_milestone text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare cfg cl360_saas_private.freelance_pipeline_scope%rowtype; a public.cl360_saas_applications%rowtype;
 prior cl360_saas_private.freelance_pipeline_events%rowtype; st jsonb; next_key text; n int; day_count int;
begin
 if p_request is null or p_expected is null or p_expected<0 or p_command is null or p_command not in ('advance','hold','resume','paid_entry','paid_retention')
 or (p_command='advance') is distinct from (p_milestone is not null) then raise exception 'invalid_command' using errcode='22023'; end if;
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
 st:=cl360_saas_private.freelance_pipeline_state(p_workspace,p_application);n:=(st->>'version')::int;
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
  if p_command='advance' then
   next_key:=(cl360_saas_private.freelance_pipeline_milestones())[jsonb_array_length(st->'completed')+1];
   if next_key is null or p_milestone is distinct from next_key then raise exception 'invalid_milestone' using errcode='22023';end if;
   if p_milestone in ('hired','induction','day3','day7','day15','guarantee_closed') then
    if a.stage<>'hired' or a.hired_at is null or not exists(select 1 from public.cl360_saas_application_events e where (e.workspace_id,e.application_id)=(a.workspace_id,a.id) and e.after_stage='hired') then raise exception 'canonical_hire_required' using errcode='42501';end if;
    day_count:=case p_milestone when 'day3' then 3 when 'day7' then 7 when 'day15' then 15 when 'guarantee_closed' then 15 else 0 end;
    if (clock_timestamp() at time zone 'America/Mexico_City')::date < (a.hired_at at time zone 'America/Mexico_City')::date+day_count then raise exception 'followup_not_due' using errcode='22023';end if;
   end if;
  else
   if a.stage<>'hired' or a.hired_at is null then raise exception 'canonical_hire_required' using errcode='42501';end if;
   if p_command='paid_entry' and ((st->>'entryPaid')::boolean or not exists(select 1 from jsonb_array_elements(st->'completed') j where j->>'key'='hired')) then raise exception 'entry_not_eligible' using errcode='22023';end if;
   if p_command='paid_retention' and ((st->>'retentionPaid')::boolean or not exists(select 1 from jsonb_array_elements(st->'completed') j where j->>'key'='day15')) then raise exception 'retention_not_eligible' using errcode='22023';end if;
  end if;
 end if;
 insert into cl360_saas_private.freelance_pipeline_events(workspace_id,application_id,vacancy_id,actor_id,version,request_id,command,milestone)
 values(p_workspace,p_application,cfg.vacancy_id,cfg.recruiter_id,n+1,p_request,p_command,p_milestone);
 return cl360_saas_private.freelance_pipeline_state(p_workspace,p_application);
end $$;
create function public.cl360_saas_freelance_pipeline(p_workspace uuid,p_page int)
returns jsonb language sql stable security invoker set search_path='' as $$ select cl360_saas_private.freelance_pipeline_read(p_workspace,p_page) $$;
create function public.cl360_saas_freelance_pipeline_command(p_workspace uuid,p_application uuid,p_expected int,p_request uuid,p_command text,p_milestone text)
returns jsonb language sql security invoker set search_path='' as $$ select cl360_saas_private.freelance_pipeline_command(p_workspace,p_application,p_expected,p_request,p_command,p_milestone) $$;
revoke all on function cl360_saas_private.freelance_pipeline_milestones(),cl360_saas_private.freelance_pipeline_access(uuid),cl360_saas_private.freelance_pipeline_state(uuid,uuid),
 cl360_saas_private.freelance_pipeline_read(uuid,int),cl360_saas_private.freelance_pipeline_command(uuid,uuid,int,uuid,text,text),
 public.cl360_saas_freelance_pipeline(uuid,int),public.cl360_saas_freelance_pipeline_command(uuid,uuid,int,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.freelance_pipeline_read(uuid,int),cl360_saas_private.freelance_pipeline_command(uuid,uuid,int,uuid,text,text),
 public.cl360_saas_freelance_pipeline(uuid,int),public.cl360_saas_freelance_pipeline_command(uuid,uuid,int,uuid,text,text) to authenticated;
commit;
