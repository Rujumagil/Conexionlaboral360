-- Read-only executive summary; no recruitment or personal data.
begin;
create or replace function cl360_saas_private.platform_overview()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a uuid:=auth.uid(); counts jsonb; recent jsonb;
begin
 if a is null or not exists(select 1 from public.cl360_saas_platform_operators where user_id=a and active)
 then raise exception 'platform_access_denied' using errcode='42501'; end if;
 select jsonb_build_object('companies',count(distinct w.organization_id),'spaces',count(*),
 'active',count(*) filter (where s.status='active' and w.status='active' and o.status='active'),
 'pending',count(*) filter (where s.status='pending'),
 'suspended',count(*) filter (where s.status='suspended'),
 'unavailable',count(*) filter (where s.status='active' and (w.status is distinct from 'active' or o.status is distinct from 'active')))
 into counts
 from public.cl360_saas_workspaces s join public.workspaces w on w.id=s.workspace_id
 join public.organizations o on o.id=w.organization_id where w.workspace_type='client';
 select coalesce(jsonb_agg(to_jsonb(t) order by t.at desc,t.id desc),'[]'::jsonb) into recent from (
   select e.id,e.occurred_at as at,o.name as company,w.name as workspace,e.previous_status,e.next_status,
    e.actor_id=a as by_me
   from public.cl360_saas_platform_access_events e
   join public.cl360_saas_workspaces s on s.workspace_id=e.workspace_id
   join public.workspaces w on w.id=s.workspace_id and w.workspace_type='client'
   join public.organizations o on o.id=w.organization_id
   order by e.occurred_at desc,e.id desc limit 12
 ) t;
 return jsonb_build_object('counts',counts,'recent',recent);
end $$;
create or replace function public.cl360_saas_platform_overview()
returns jsonb language sql stable security invoker set search_path='' as $$ select cl360_saas_private.platform_overview() $$;
revoke all on function cl360_saas_private.platform_overview(),public.cl360_saas_platform_overview() from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.platform_overview(),public.cl360_saas_platform_overview() to authenticated;
commit;
