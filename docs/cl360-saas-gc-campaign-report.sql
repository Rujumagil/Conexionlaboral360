-- G&C pilot: read-only attribution from verified Messenger receipt and account-owned ad map.
-- No webhooks, credentials, ad spending or campaign state changed.
begin;
create table if not exists public.cl360_saas_campaign_ad_map (
 workspace_id uuid not null check (workspace_id='055b611b-aefe-4f3b-a80e-74042f7ff166'::uuid),
 campaign_id uuid not null,
 external_ad_id text not null check (external_ad_id ~ '^[0-9]{1,32}$'),
 synced_at timestamptz not null default now(),
 primary key(workspace_id,external_ad_id),
 foreign key(workspace_id,campaign_id) references public.meta_ad_campaigns(workspace_id,id) on delete cascade
);
alter table public.cl360_saas_campaign_ad_map enable row level security;
revoke all on public.cl360_saas_campaign_ad_map from public,anon,authenticated;
grant select,insert,update on public.cl360_saas_campaign_ad_map to service_role;
create or replace function cl360_saas_private.gc_campaign_report(p_workspace uuid)
returns jsonb language plpgsql stable security definer set search_path='' set timezone='UTC' as $$
declare
 v_actor uuid:=auth.uid();
 v_now timestamptz:=statement_timestamp();
 v_day date:=(statement_timestamp() at time zone 'America/Mexico_City')::date;
 v_from timestamptz:=((statement_timestamp() at time zone 'America/Mexico_City')::date-29)::timestamp at time zone 'America/Mexico_City';
 v_connection uuid;
 v_sync timestamptz;
 v_rows jsonb;
 v_unmapped bigint;
begin
 if p_workspace is distinct from '055b611b-aefe-4f3b-a80e-74042f7ff166'::uuid
 or v_actor is distinct from '757925c7-5dc1-4a29-bdd8-f96e5d2dda0e'::uuid
 or cl360_saas_private.caller_recruitment_role(p_workspace) is distinct from 'recruiter'
 then raise exception 'campaign_report_unavailable' using errcode='42501'; end if;
 select c.id,c.last_synced_at into v_connection,v_sync from public.meta_ad_connections c
 where c.workspace_id=p_workspace and c.ad_account_id='act_1207251268652516' and c.status='connected' and c.currency='MXN';
 if v_connection is null or v_sync is null then
  return jsonb_build_object('workspace_id',p_workspace,'status','not_synced','rows','[]'::jsonb);
 end if;

 -- The signed, service-only canonical receipt proves the referral. User-authored
 -- message text and raw metadata alone are NOT evidence. Only assigned enabled threads.
 with verified as (
 select m.conversation_id,m.contact_id,m.id,m.sent_at,r.payload#>'{event,referral}' as top_ref,
 r.payload#>'{event,message,referral}' as message_ref
 from public.conversation_messages m
 join public.conversations c on c.workspace_id=m.workspace_id and c.id=m.conversation_id and c.contact_id=m.contact_id
 join public.cl360_saas_messenger_thread_access a on a.workspace_id=c.workspace_id and a.conversation_id=c.id and a.enabled
 join public.webhook_receipts r on r.provider='messenger' and r.external_event_id=m.external_message_id and r.status='completed'
 join public.messenger_channel_configs cfg on cfg.workspace_id=m.workspace_id and cfg.page_id=r.page_id and cfg.status='connected'
 where m.workspace_id=p_workspace and m.direction='incoming' and c.channel='messenger' and c.assigned_user_id=v_actor
 and r.page_id='1444326505441160' and m.metadata->>'page_id'=r.page_id
 and r.payload->>'page_id'=r.page_id and r.payload#>>'{event,recipient,id}'=r.page_id
 and r.payload#>>'{event,sender,id}'=m.metadata->>'psid'
 and r.payload#>>'{event,message,is_echo}' is distinct from 'true'
 and m.sent_at<=v_now
 and exists(select 1 from public.contact_channels cc where cc.workspace_id=m.workspace_id and cc.contact_id=m.contact_id and cc.channel='messenger' and cc.external_id=r.payload#>>'{event,sender,id}')
 ), candidate_referrals as (
 select v.*,coalesce(v.top_ref,v.message_ref) as ref from verified v
 where v.top_ref is null or v.message_ref is null or v.top_ref=v.message_ref
 ), first_ref as (
 select distinct on (conversation_id) conversation_id,contact_id,sent_at,ref->>'ad_id' as ad_id
 from candidate_referrals where ref->>'source'='ADS' and ref->>'ad_id' ~ '^[0-9]{1,32}$'
 order by conversation_id,sent_at,id
 ), cohort as (
 select f.*,m.campaign_id
 from first_ref f left join public.cl360_saas_campaign_ad_map m on m.workspace_id=p_workspace and m.external_ad_id=f.ad_id
 left join public.meta_ad_campaigns mc on mc.workspace_id=p_workspace and mc.id=m.campaign_id and mc.connection_id=v_connection
 where f.sent_at>=v_from and (m.campaign_id is null or mc.id is not null)
 ), app_candidates as (
 select distinct on (a.id) a.id,a.stage,a.hired_at,k.campaign_id,k.sent_at
 from cohort k join public.cl360_saas_messenger_application_links l on l.workspace_id=p_workspace and l.conversation_id=k.conversation_id
 and l.contact_id=k.contact_id and l.revoked_at is null and l.confirmed_at>=k.sent_at and l.confirmed_at<=v_now
 join public.cl360_saas_applications a on a.workspace_id=l.workspace_id and a.id=l.application_id
 where k.campaign_id is not null and a.assigned_user_id=v_actor and a.created_at>=k.sent_at and a.created_at<=v_now
 order by a.id,k.sent_at,k.conversation_id
 ), conv_counts as (
 select campaign_id,count(*) conversations from cohort where campaign_id is not null group by campaign_id
 ), app_counts as (
 select a.campaign_id,count(*) applications,
 count(*) filter(where exists(select 1 from public.cl360_saas_interviews i where i.workspace_id=p_workspace and i.application_id=a.id and i.created_at>=a.sent_at and i.created_at<=v_now and i.status in ('scheduled','confirmed','attended','no_show'))) interviewed,
 count(*) filter(where exists(select 1 from public.cl360_saas_interviews i where i.workspace_id=p_workspace and i.application_id=a.id and i.status='attended' and i.outcome_at>=a.sent_at and i.outcome_at<=v_now)) attended,
 count(*) filter(where a.stage='hired' and a.hired_at>=a.sent_at and a.hired_at<=v_now) hires
 from app_candidates a group by a.campaign_id
 ), spend as (
 select external_entity_id,sum(spend_minor) spend_minor,sum(impressions) impressions,sum(clicks) clicks,count(*) metric_days
 from public.meta_ad_insights_daily where workspace_id=p_workspace and connection_id=v_connection and insight_level='campaign' and currency='MXN' and insight_date between v_day-29 and v_day
 group by external_entity_id
 ), campaigns as (
 select mc.id,mc.name,mc.effective_status,coalesce(s.spend_minor,0) spend_minor,coalesce(s.impressions,0) impressions,coalesce(s.clicks,0) clicks,coalesce(s.metric_days,0) metric_days,
 coalesce(c.conversations,0) conversations,coalesce(a.applications,0) applications,coalesce(a.interviewed,0) interviewed,coalesce(a.attended,0) attended,coalesce(a.hires,0) hires
 from public.meta_ad_campaigns mc left join spend s on s.external_entity_id=mc.external_campaign_id
 left join conv_counts c on c.campaign_id=mc.id left join app_counts a on a.campaign_id=mc.id
 where mc.workspace_id=p_workspace and mc.connection_id=v_connection
 )
 select (select coalesce(jsonb_agg(to_jsonb(q) order by q.name,q.id),'[]'::jsonb) from campaigns q),
 (select count(*) from cohort k where k.campaign_id is null)
 into v_rows,v_unmapped;
 return jsonb_build_object('workspace_id',p_workspace,'status','connected','currency','MXN','last_synced_at',v_sync,
 'start_date',v_day-29,'end_date',v_day,'as_of',v_now,'rows',v_rows,'unmapped_referrals',v_unmapped,'attribution_method','first_verified_message_ad_referral');
end $$;
revoke all on function cl360_saas_private.gc_campaign_report(uuid) from public,anon,authenticated;
grant execute on function cl360_saas_private.gc_campaign_report(uuid) to authenticated;
create or replace function public.cl360_saas_gc_campaign_report(p_workspace uuid)
returns jsonb language sql stable set search_path='' as $$
select cl360_saas_private.gc_campaign_report(p_workspace)
$$;
revoke all on function public.cl360_saas_gc_campaign_report(uuid) from public,anon,authenticated;
grant execute on function public.cl360_saas_gc_campaign_report(uuid) to authenticated;
commit;
