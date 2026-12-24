-- Pilot notice wording approved by controller; keep both gates closed and no live sessions.
begin;
do $$ begin
 if not exists(select 1 from cl360_saas_private.freelance_interview_gate where singleton and not enabled)
 or exists(select 1 from cl360_saas_private.freelance_interview_sessions)
 then raise exception 'pilot must be closed with no sessions';end if;
 if position('cba788721eae2c42d5c341ee268491e1a9318e833cd288769aae4f7e1c01b2df' in pg_get_functiondef('public.cl360_freelance_interview_begin(text,text,text)'::regprocedure))=0 then raise exception 'unexpected previous notice digest';end if;
end $$;
create or replace function public.cl360_freelance_interview_begin(p_ref text,p_invite text,p_notice_digest text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare g cl360_saas_private.freelance_interview_gate%rowtype; r record; s cl360_saas_private.freelance_interview_sessions%rowtype;
  tok text:=encode(extensions.gen_random_bytes(32),'hex'); digest bytea;
begin
 select * into g from cl360_saas_private.freelance_interview_gate where singleton for update;
 if not g.enabled or g.expires_at<=statement_timestamp() or g.expires_at>statement_timestamp()+interval '24 hours' or g.notice_digest is distinct from p_notice_digest
 or g.notice_digest is distinct from 'eef63848ef6b85ec4c2f9d875c783fb2b922bd423d02b95d9817785eed1d20a3'
 or coalesce(p_invite,'') !~ '^[a-f0-9]{64}$' or extensions.digest(convert_to(p_invite,'UTF8'),'sha256') is distinct from g.invite_digest
 or not coalesce(p_ref=any(g.pilot_refs),false) or g.last_pruned_at<statement_timestamp()-interval '26 hours'
 or not exists(select 1 from cl360_saas_private.eterni_web_gate where singleton and enabled)
 or (select count(*) from cl360_saas_private.eterni_web_route(p_ref))<>1 then
  raise exception 'interview_unavailable' using errcode='42501'; end if;
 select * into r from cl360_saas_private.eterni_web_route(p_ref);
 digest:=cl360_saas_private.freelance_interview_listing(p_ref);
 if digest is null then raise exception 'interview_unavailable' using errcode='42501'; end if;
 -- Bounded even if anonymous callers attempt repeated session creation.
 if (select count(*) from cl360_saas_private.freelance_interview_sessions where started_at>statement_timestamp()-interval '1 hour')>=12
 or (select count(*) from cl360_saas_private.freelance_interview_sessions where expires_at>statement_timestamp())>=20 then
  raise exception 'interview_limit' using errcode='54000'; end if;
 insert into cl360_saas_private.freelance_interview_sessions(token_digest,ref,workspace_id,vacancy_id,recruiter_id,listing_digest,pilot_digest,notice_version,notice_digest,expires_at)
 values(extensions.digest(convert_to(tok,'UTF8'),'sha256'),p_ref,r.workspace_id,r.vacancy_id,r.recruiter_id,digest,g.invite_digest,'eterni-freelance-web-v1',g.notice_digest,least(g.expires_at,statement_timestamp()+interval '24 hours'))
 returning * into s;
 return cl360_saas_private.freelance_interview_view(s)||jsonb_build_object('token',tok);
end $$;


revoke all on function public.cl360_freelance_interview_begin(text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.cl360_freelance_interview_begin(text,text,text) to service_role;
commit;
