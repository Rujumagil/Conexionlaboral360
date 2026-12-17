-- 2C.5: internal, opt-in ANDY priority inbox. No scheduler, LLM or outbound calls.
begin;
create table if not exists public.cl360_saas_andy_reminder_preferences(
 workspace_id uuid not null, user_id uuid not null, enabled boolean not null default false,
 version integer not null check(version>0), updated_at timestamptz not null default now(),
 primary key(workspace_id,user_id),
 foreign key(workspace_id,user_id) references public.workspace_members(workspace_id,user_id) on delete restrict
);
create table if not exists public.cl360_saas_andy_reminder_consent_events(
 workspace_id uuid not null,user_id uuid not null,version integer not null check(version>0),enabled boolean not null,occurred_at timestamptz not null,
 primary key(workspace_id,user_id,version),
 foreign key(workspace_id,user_id) references public.cl360_saas_andy_reminder_preferences(workspace_id,user_id) on delete restrict
);
alter table public.cl360_saas_andy_reminder_preferences enable row level security;
alter table public.cl360_saas_andy_reminder_consent_events enable row level security;
revoke all on public.cl360_saas_andy_reminder_preferences,public.cl360_saas_andy_reminder_consent_events from public,anon,authenticated,service_role;
grant select on public.cl360_saas_andy_reminder_preferences,public.cl360_saas_andy_reminder_consent_events to service_role;
-- Read-only inbox: derived from existing tasks/citations, never creates duplicates.
create or replace function cl360_saas_private.andy_reminders(p_workspace uuid,p_page integer default 1)
returns jsonb language plpgsql stable security definer set search_path='' set timezone='UTC' as $$
declare v_actor uuid:=auth.uid();v_now timestamptz:=statement_timestamp();v_enabled boolean;v_version integer;v_changed timestamptz;v_rows jsonb;v_total bigint;
begin
 if v_actor is null or cl360_saas_private.caller_product_role(p_workspace) is distinct from 'recruiter'
 then raise exception 'reminders_unavailable' using errcode='42501';end if;
 if p_page is null or p_page not between 1 and 10000 then raise exception 'invalid_reminder_page' using errcode='22023';end if;
 select enabled,version,updated_at into v_enabled,v_version,v_changed from public.cl360_saas_andy_reminder_preferences where workspace_id=p_workspace and user_id=v_actor;
 if coalesce(v_enabled,false)=false then
 return jsonb_build_object('workspace_id',p_workspace,'recruiter_id',v_actor,'enabled',false,'version',coalesce(v_version,0),'updated_at',v_changed,'as_of',v_now,'page',p_page,'page_size',100,'total',0,'reminders','[]'::jsonb);end if;
 with owned as materialized(select id,vacancy_label from public.cl360_saas_applications where workspace_id=p_workspace and assigned_user_id=v_actor),
 reminders as materialized(
 select 'followup'::text source,f.id,f.version,f.application_id,a.vacancy_label,f.due_at action_at,
 case when f.due_at<v_now then 'followup_overdue' else 'followup_due' end reason
 from public.cl360_saas_followups f join owned a on a.id=f.application_id
 where f.workspace_id=p_workspace and f.status='pending' and f.due_at<=v_now+interval '24 hours'
 union all
 select 'interview',i.id,i.version,i.application_id,a.vacancy_label,case when i.ends_at<=v_now then i.ends_at else i.starts_at end,
 case when i.ends_at<=v_now then 'interview_result' when i.starts_at<=v_now then 'interview_in_progress' else 'interview_upcoming' end
 from public.cl360_saas_interviews i join owned a on a.id=i.application_id
 where i.workspace_id=p_workspace and i.status in ('scheduled','confirmed') and i.starts_at<=v_now+interval '24 hours'
 ), page_rows as(select * from reminders order by action_at,source,id limit 100 offset (p_page-1)*100)
 select (select count(*) from reminders),coalesce((select jsonb_agg(to_jsonb(p) order by p.action_at,p.source,p.id) from page_rows p),'[]'::jsonb) into v_total,v_rows;
 return jsonb_build_object('workspace_id',p_workspace,'recruiter_id',v_actor,'enabled',true,'version',v_version,'updated_at',v_changed,'as_of',v_now,'page',p_page,'page_size',100,'total',v_total,'reminders',v_rows);
end $$;
-- Explicit user toggle with compare-and-set, lock existing authorization against revocation.
create or replace function cl360_saas_private.andy_reminder_consent(p_workspace uuid,p_enabled boolean,p_version integer)
returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare v_actor uuid:=auth.uid();v_old public.cl360_saas_andy_reminder_preferences%rowtype;v_new public.cl360_saas_andy_reminder_preferences%rowtype;v_now timestamptz;
begin
 perform cl360_saas_private.lock_recruiter(p_workspace);
 if v_actor is null or p_enabled is null or p_version is null or p_version<0 then raise exception 'invalid_consent' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('cl360-andy-consent:'||p_workspace::text||':'||v_actor::text,0));
 select * into v_old from public.cl360_saas_andy_reminder_preferences where workspace_id=p_workspace and user_id=v_actor for update;
 if coalesce(v_old.version,0)<>p_version then raise exception 'consent_version_conflict' using errcode='40001';end if;
 if coalesce(v_old.enabled,false)=p_enabled then return jsonb_build_object('workspace_id',p_workspace,'recruiter_id',v_actor,'enabled',p_enabled,'version',coalesce(v_old.version,0),'recorded',false);end if;
 v_now:=clock_timestamp();
 insert into public.cl360_saas_andy_reminder_preferences(workspace_id,user_id,enabled,version,updated_at)
 values(p_workspace,v_actor,p_enabled,1,v_now)
 on conflict(workspace_id,user_id) do update set enabled=excluded.enabled,version=public.cl360_saas_andy_reminder_preferences.version+1,updated_at=excluded.updated_at returning * into v_new;
 insert into public.cl360_saas_andy_reminder_consent_events(workspace_id,user_id,version,enabled,occurred_at) values(p_workspace,v_actor,v_new.version,v_new.enabled,v_now);
 return jsonb_build_object('workspace_id',p_workspace,'recruiter_id',v_actor,'enabled',v_new.enabled,'version',v_new.version,'recorded',true);
end $$;
revoke all on function cl360_saas_private.andy_reminders(uuid,integer),cl360_saas_private.andy_reminder_consent(uuid,boolean,integer) from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.andy_reminders(uuid,integer),cl360_saas_private.andy_reminder_consent(uuid,boolean,integer) to authenticated;
create or replace function public.cl360_saas_andy_reminders(p_workspace uuid,p_page integer default 1)
returns jsonb language sql stable security invoker set search_path='' as $$select cl360_saas_private.andy_reminders(p_workspace,p_page)$$;
create or replace function public.cl360_saas_andy_reminder_consent(p_workspace uuid,p_enabled boolean,p_version integer)
returns jsonb language sql security invoker set search_path='' as $$select cl360_saas_private.andy_reminder_consent(p_workspace,p_enabled,p_version)$$;
revoke all on function public.cl360_saas_andy_reminders(uuid,integer),public.cl360_saas_andy_reminder_consent(uuid,boolean,integer) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_andy_reminders(uuid,integer),public.cl360_saas_andy_reminder_consent(uuid,boolean,integer) to authenticated;
commit;
