-- Read-only catalog for the selected CL360 workspace. Deploy only after the
-- recruitment access prerequisites; never assigns channels or grants a role.
begin;
create or replace function cl360_saas_private.supervisor_connections(p_workspace uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or cl360_saas_private.caller_recruitment_role(p_workspace) is distinct from 'supervisor' then
  raise exception 'supervisor_connections_unavailable' using errcode='42501';
 end if;
 select jsonb_build_object('workspace_id',p_workspace,'source','cl360_channel_catalog_v1',
  'channels',jsonb_agg(jsonb_build_object('channel',c.channel,'registered',c.registered,'connected',c.connected) order by c.channel))
 into result
 from (select wanted.channel,count(cc.channel) registered,
              count(cc.channel) filter(where cc.status::text='connected') connected
       from (values ('instagram'),('messenger'),('whatsapp')) as wanted(channel)
       left join public.channel_connections cc on cc.workspace_id=p_workspace and cc.channel::text=wanted.channel
       group by wanted.channel) c;
 return result;
end $$;
revoke all on function cl360_saas_private.supervisor_connections(uuid) from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.supervisor_connections(uuid) to authenticated;
create or replace function public.cl360_saas_supervisor_connections(p_workspace uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select cl360_saas_private.supervisor_connections(p_workspace)
$$;
revoke all on function public.cl360_saas_supervisor_connections(uuid) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_supervisor_connections(uuid) to authenticated;
commit;
