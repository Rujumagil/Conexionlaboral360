-- New SaaS recruiter push only. Existing CRM and Compás notifications untouched.
begin;
create table cl360_saas_private.recruiter_push_device (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null,user_id uuid not null,endpoint text not null,
 p256dh text not null,auth_key text not null,enabled boolean not null default true,
 enabled_at timestamptz not null default clock_timestamp(),test_requested_at timestamptz,
 last_test_at timestamptz,last_seen timestamptz not null default clock_timestamp(),
 unique(workspace_id,endpoint)
);
create index recruiter_push_device_endpoint_idx on cl360_saas_private.recruiter_push_device(endpoint);
create table cl360_saas_private.recruiter_push_delivery(
 device_id uuid not null references cl360_saas_private.recruiter_push_device(id),
 event_key text not null,batch_id uuid not null,event_type text not null,
 state text not null default 'claimed' check(state in ('claimed','accepted','failed','uncertain')),
 claimed_at timestamptz not null default clock_timestamp(),completed_at timestamptz,
 primary key(device_id,event_key)
);
alter table cl360_saas_private.recruiter_push_device enable row level security;
alter table cl360_saas_private.recruiter_push_delivery enable row level security;
revoke all on cl360_saas_private.recruiter_push_device,cl360_saas_private.recruiter_push_delivery from public,anon,authenticated,service_role;
-- Explicit current actor equivalent of caller_product_role + caller_recruitment_role.
-- Do not impersonate auth.uid() or use stale membership claims in dispatch.
create function cl360_saas_private.recruiter_push_role(p_workspace uuid,p_actor uuid)
returns text language sql stable security definer set search_path='' as $$
 select case when a.role='recruiter' then 'recruiter' when a.role='supervisor' and exists(
 select 1 from public.cl360_saas_supervisor_activation e where e.workspace_id=a.workspace_id and e.user_id=a.user_id and e.enabled) then 'supervisor' end
 from public.cl360_saas_memberships a
 join public.cl360_saas_workspaces s on s.workspace_id=a.workspace_id
 join public.workspace_members m on m.workspace_id=a.workspace_id and m.user_id=a.user_id
 join public.workspaces w on w.id=a.workspace_id
 join public.organizations o on o.id=w.organization_id
 left join public.cl360_saas_trial_access t on t.workspace_id=a.workspace_id
 where a.workspace_id=p_workspace and a.user_id=p_actor and a.status='active' and s.status='active' and o.status='active'
 and ((t.workspace_id is null and m.status='active' and w.status='active')
 or (t.user_id=a.user_id and a.role='recruiter' and m.role='viewer' and m.status='inactive'
 and w.status='inactive' and w.workspace_type='client' and t.revoked_at is null
 and (statement_timestamp()<t.expires_at or cl360_saas_private.eterni_internal_grant(t.workspace_id,t.user_id,t.internal_granted_at,statement_timestamp()))))
$$;
revoke all on function cl360_saas_private.recruiter_push_role(uuid,uuid) from public,anon,authenticated,service_role;
create function cl360_saas_private.recruiter_push_manage(p_workspace uuid,p_action text,p_endpoint text,p_p256dh text,p_auth text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); device cl360_saas_private.recruiter_push_device%rowtype; now_at timestamptz:=clock_timestamp();
begin
 if actor is null or p_action is null or p_action not in ('config','status','enable','disable','disable_all','test') then raise exception 'unauthorized' using errcode='42501'; end if;
 if p_action not in ('disable','disable_all') and (cl360_saas_private.caller_recruitment_role(p_workspace) not in ('recruiter','supervisor') or cl360_saas_private.caller_recruitment_role(p_workspace) is null) then raise exception 'unauthorized' using errcode='42501'; end if;
 if p_action='config' then return jsonb_build_object('ok',true); end if;
 if p_action='status' and p_endpoint is null then return jsonb_build_object('ok',true,'enabled',false); end if;
 if p_endpoint is null or length(p_endpoint)>2048 or p_endpoint!~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/[^[:space:]#]+$' then raise exception 'invalid_endpoint' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_endpoint,428));
 if p_action='disable_all' then
  update cl360_saas_private.recruiter_push_device set enabled=false,test_requested_at=null where endpoint=p_endpoint and user_id=actor;
  return jsonb_build_object('ok',true,'enabled',false);
 end if;
 select * into device from cl360_saas_private.recruiter_push_device where workspace_id=p_workspace and endpoint=p_endpoint and user_id=actor;
 if p_action='disable' then
  update cl360_saas_private.recruiter_push_device set enabled=false,test_requested_at=null where id=device.id;
  return jsonb_build_object('ok',true,'enabled',false);
 elsif p_action='enable' then
  if p_p256dh is null or p_p256dh!~'^[A-Za-z0-9_-]{87}$' or p_auth is null or p_auth!~'^[A-Za-z0-9_-]{22}$' then raise exception 'invalid_keys' using errcode='22023'; end if;
  if exists(select 1 from cl360_saas_private.recruiter_push_device where endpoint=p_endpoint and user_id<>actor) then raise exception 'device_owned_by_other_actor' using errcode='42501'; end if;
  if (select count(*) from cl360_saas_private.recruiter_push_device where user_id=actor and workspace_id=p_workspace and enabled and endpoint<>p_endpoint)>=5 then raise exception 'maximum_devices' using errcode='22023'; end if;
  insert into cl360_saas_private.recruiter_push_device(workspace_id,user_id,endpoint,p256dh,auth_key,enabled,enabled_at,last_seen)
  values(p_workspace,actor,p_endpoint,p_p256dh,p_auth,true,now_at,now_at)
  on conflict(workspace_id,endpoint) do update set p256dh=excluded.p256dh,auth_key=excluded.auth_key,enabled=true,
   enabled_at=case when recruiter_push_device.enabled then recruiter_push_device.enabled_at else excluded.enabled_at end,last_seen=excluded.last_seen
  where recruiter_push_device.user_id=actor returning * into device;
 elsif p_action='test' then
  if device.id is null or not device.enabled then raise exception 'device_not_registered' using errcode='42501'; end if;
  if device.last_test_at is null or device.last_test_at<now_at-interval '5 minutes' then
   update cl360_saas_private.recruiter_push_device set test_requested_at=now_at,last_test_at=now_at where id=device.id returning * into device;
  end if;
 end if;
 return jsonb_build_object('ok',true,'enabled',coalesce(device.enabled,false),'test_pending',coalesce(device.test_requested_at is not null,false));
end $$;
revoke all on function cl360_saas_private.recruiter_push_manage(uuid,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.recruiter_push_manage(uuid,text,text,text,text) to authenticated;
create function public.cl360_saas_push_manage(p_workspace uuid,p_action text,p_endpoint text default null,p_p256dh text default null,p_auth text default null)
returns jsonb language sql security invoker set search_path='' as $$select cl360_saas_private.recruiter_push_manage(p_workspace,p_action,p_endpoint,p_p256dh,p_auth)$$;
revoke all on function public.cl360_saas_push_manage(uuid,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_push_manage(uuid,text,text,text,text) to authenticated;
create function cl360_saas_private.recruiter_push_claim(p_token text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare secret text; batch uuid:=gen_random_uuid(); now_at timestamptz:=statement_timestamp(); result jsonb;
begin
 select decrypted_secret into secret from vault.decrypted_secrets where name='cl360_push_dispatch_token' limit 1;
 if secret is null or p_token is null or length(p_token)<>64 or secret<>p_token then raise exception 'access_denied' using errcode='42501'; end if;
 if not pg_try_advisory_xact_lock(hashtext('cl360_saas_recruiter_push')) then return '[]'::jsonb; end if;
 with devices as materialized (
 select d.*,cl360_saas_private.recruiter_push_role(d.workspace_id,d.user_id) rrole
 from cl360_saas_private.recruiter_push_device d
 where d.enabled and cl360_saas_private.recruiter_push_role(d.workspace_id,d.user_id) in ('supervisor','recruiter')
 ), own as materialized (
 select d.id device_id,d.enabled_at,a.* from devices d join public.cl360_saas_applications a
 on a.workspace_id=d.workspace_id and a.assigned_user_id=d.user_id where a.stage not in ('closed','hired')
 ), web_receipts as (
 select 'freelance' source,id,workspace_id,vacancy_id,recruiter_id,received_at from cl360_saas_private.eterni_web_queue where taken_at is null
 union all select 'qualtia',id,workspace_id,vacancy_id,recruiter_id,received_at from cl360_saas_private.qual_intake_queue where taken_at is null
 union all select 'liverpool',id,workspace_id,vacancy_id,recruiter_id,received_at from cl360_saas_private.lvp_intake_queue where taken_at is null
 ), events as (
 select d.id device_id,'test:'||extract(epoch from d.test_requested_at)::text event_key,'test' kind from devices d
 where d.test_requested_at is not null and d.test_requested_at>=now_at-interval '15 minutes'
 union all select a.device_id,'application:'||a.id::text,'candidate' from own a where a.created_at>=greatest(a.enabled_at,now_at-interval '24 hours')
 union all select d.id,'intake:'||q.source||':'||q.id::text,'intake' from devices d join web_receipts q on (q.workspace_id,q.recruiter_id)=(d.workspace_id,d.user_id)
 join public.cl360_saas_vacancy_recruiters v on (v.workspace_id,v.vacancy_id,v.user_id)=(q.workspace_id,q.vacancy_id,d.user_id) and v.active
 join public.cl360_saas_vacancies va on (va.workspace_id,va.id)=(q.workspace_id,q.vacancy_id) and va.status='active'
 where d.rrole='recruiter' and q.received_at>=greatest(d.enabled_at,now_at-interval '24 hours')
 union all select a.device_id,'followup:'||f.id||':'||f.version,'overdue' from own a join public.cl360_saas_followups f on (f.workspace_id,f.application_id)=(a.workspace_id,a.id)
 where f.status='pending' and f.due_at between greatest(a.enabled_at-interval '24 hours',now_at-interval '24 hours') and now_at
 union all select a.device_id,'interview:'||i.id||':'||i.version,'interview' from own a join public.cl360_saas_interviews i on (i.workspace_id,i.application_id)=(a.workspace_id,a.id)
 where i.status in ('scheduled','confirmed') and i.starts_at between now_at and now_at+interval '24 hours'
 union all select a.device_id,'outcome:'||i.id||':'||i.version,'outcome' from own a join public.cl360_saas_interviews i on (i.workspace_id,i.application_id)=(a.workspace_id,a.id)
 where i.status in ('scheduled','confirmed') and i.ends_at between greatest(a.enabled_at-interval '24 hours',now_at-interval '24 hours') and now_at
 union all select d.id,'message:'||m.id::text,'message' from devices d
 join public.conversations c on c.workspace_id=d.workspace_id and c.assigned_user_id=d.user_id and c.channel='messenger' and c.status not in ('closed','archived')
 join public.cl360_saas_messenger_thread_access a on (a.workspace_id,a.conversation_id)=(c.workspace_id,c.id) and a.enabled
 join public.conversation_messages m on (m.workspace_id,m.conversation_id)=(c.workspace_id,c.id)
 where d.rrole='recruiter' and m.direction='incoming' and m.created_at>=greatest(d.enabled_at,now_at-interval '24 hours')
 ), eligible as (
 select distinct e.* from events e where not exists(select 1 from cl360_saas_private.recruiter_push_delivery l where l.device_id=e.device_id and l.event_key=e.event_key)
 ), selected as (select distinct device_id from eligible order by device_id limit 12),
 claimed as (
 insert into cl360_saas_private.recruiter_push_delivery(device_id,event_key,batch_id,event_type)
 select e.device_id,e.event_key,batch,e.kind from eligible e join selected s using(device_id) order by e.device_id,e.event_key limit 1000
 on conflict do nothing returning device_id,event_type
 ), counts as (select device_id,event_type,count(*) n from claimed group by device_id,event_type),
 grouped as (select device_id,jsonb_object_agg(event_type,n) counts from counts group by device_id)
 select coalesce(jsonb_agg(jsonb_build_object('device_id',d.id,'endpoint',d.endpoint,'p256dh',d.p256dh,'auth_key',d.auth_key,'batch_id',batch,'counts',g.counts)),'[]'::jsonb) into result
 from grouped g join devices d on d.id=g.device_id;
 update cl360_saas_private.recruiter_push_device d set test_requested_at=null where exists(select 1 from cl360_saas_private.recruiter_push_delivery l where l.device_id=d.id and l.batch_id=batch and l.event_type='test');
 return result;
end $$;
revoke all on function cl360_saas_private.recruiter_push_claim(text) from public,anon,authenticated,service_role;
create function public.cl360_saas_push_claim(p_token text) returns jsonb language sql security definer set search_path='' as $$select cl360_saas_private.recruiter_push_claim(p_token)$$;
revoke all on function public.cl360_saas_push_claim(text) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_push_claim(text) to service_role;
create function cl360_saas_private.recruiter_push_current(p_device uuid,p_batch uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from cl360_saas_private.recruiter_push_device d join cl360_saas_private.recruiter_push_delivery l on l.device_id=d.id where d.id=p_device and d.enabled and l.batch_id=p_batch and l.state='claimed' and cl360_saas_private.recruiter_push_role(d.workspace_id,d.user_id) in ('recruiter','supervisor'))
$$;
revoke all on function cl360_saas_private.recruiter_push_current(uuid,uuid) from public,anon,authenticated,service_role;
create function public.cl360_saas_push_current(p_device uuid,p_batch uuid) returns boolean language sql security definer set search_path='' as $$select cl360_saas_private.recruiter_push_current(p_device,p_batch)$$;
revoke all on function public.cl360_saas_push_current(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_push_current(uuid,uuid) to service_role;
create function cl360_saas_private.recruiter_push_finish(p_device uuid,p_batch uuid,p_state text,p_gone boolean) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_state not in ('accepted','failed','uncertain') then raise exception 'invalid_outcome'; end if;
 update cl360_saas_private.recruiter_push_delivery set state=p_state,completed_at=clock_timestamp() where device_id=p_device and batch_id=p_batch and state='claimed';
 if not found then return false; end if;
 if p_gone and p_state='failed' then update cl360_saas_private.recruiter_push_device set enabled=false,test_requested_at=null where endpoint=(select endpoint from cl360_saas_private.recruiter_push_device where id=p_device); end if;
 return true;
end $$;
revoke all on function cl360_saas_private.recruiter_push_finish(uuid,uuid,text,boolean) from public,anon,authenticated,service_role;
create function public.cl360_saas_push_finish(p_device uuid,p_batch uuid,p_state text,p_gone boolean) returns boolean language sql security definer set search_path='' as $$select cl360_saas_private.recruiter_push_finish(p_device,p_batch,p_state,p_gone)$$;
revoke all on function public.cl360_saas_push_finish(uuid,uuid,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_push_finish(uuid,uuid,text,boolean) to service_role;
-- Scheduler installed separately after Edge validation; no actual outbound request in this migration.
commit;
