-- Candidate only; grants narrow RPCs but no workspace enabled during migration.
-- No PII, candidate text, generated answers, automatic publishing/learning or candidate action.
begin;
create table cl360_saas_private.faq_review_scope (
 workspace_id uuid primary key references public.cl360_saas_workspaces(workspace_id) on delete restrict,
 enabled boolean not null default false
);
create table cl360_saas_private.faq_review_proposals (
 workspace_id uuid not null,
 id uuid not null default gen_random_uuid(),
 vacancy_id uuid not null,
 vacancy_audit_id uuid not null,
 topic text not null,
 fact text not null,
 proposed_by uuid not null,
 proposed_at timestamptz not null default clock_timestamp(),
 request_id uuid not null,
 primary key(workspace_id,id),
 unique(workspace_id,proposed_by,request_id),
 foreign key(workspace_id,vacancy_id) references public.cl360_saas_vacancies(workspace_id,id) on delete restrict,
 foreign key(workspace_id,vacancy_audit_id) references public.cl360_saas_vacancy_audit(workspace_id,id) on delete restrict,
 check ((topic='workPattern' and fact in ('4x3','5x2','6x1','12x36','rotating','confirm_with_recruiter'))
 or (topic='shift' and fact in ('day','night','rotating','multiple','confirm_with_recruiter'))
 or (topic='training' and fact in ('provided','required','confirm_with_recruiter'))
 or (topic='certificate' and fact in ('primary','secondary','high_school','confirm_with_recruiter'))
 or (topic='start' and fact in ('immediate','scheduled','confirm_with_recruiter'))
 or (topic='benefits' and fact in ('statutory','above_statutory','confirm_with_recruiter'))
 or (topic='compensation' and fact='confirm_with_recruiter')
 or (topic='interview' and fact='recruiter_coordinates')
 or (topic='location' and fact='public_vacancy_zone')
 or (topic='cv' and fact in ('attach_with_consent','ask_recruiter')))
);
create table cl360_saas_private.faq_review_decisions (
 workspace_id uuid not null,
 proposal_id uuid not null,
 version integer not null default 2 check(version=2),
 reviewed_by uuid not null,
 reviewed_at timestamptz not null default clock_timestamp(),
 request_id uuid not null,
 decision text not null check(decision in ('reviewed_draft','rejected')),
 primary key(workspace_id,proposal_id),
 unique(workspace_id,reviewed_by,request_id),
 foreign key(workspace_id,proposal_id) references cl360_saas_private.faq_review_proposals(workspace_id,id) on delete restrict
);
alter table cl360_saas_private.faq_review_scope enable row level security;
alter table cl360_saas_private.faq_review_proposals enable row level security;
alter table cl360_saas_private.faq_review_decisions enable row level security;
revoke all on cl360_saas_private.faq_review_scope,cl360_saas_private.faq_review_proposals,cl360_saas_private.faq_review_decisions from public,anon,authenticated,service_role;
create function cl360_saas_private.faq_fact_allowed(p_topic text,p_fact text)
returns boolean language sql immutable set search_path='' as $$
 select ((p_topic='workPattern' and p_fact in ('4x3','5x2','6x1','12x36','rotating','confirm_with_recruiter'))
 or (p_topic='shift' and p_fact in ('day','night','rotating','multiple','confirm_with_recruiter'))
 or (p_topic='training' and p_fact in ('provided','required','confirm_with_recruiter'))
 or (p_topic='certificate' and p_fact in ('primary','secondary','high_school','confirm_with_recruiter'))
 or (p_topic='start' and p_fact in ('immediate','scheduled','confirm_with_recruiter'))
 or (p_topic='benefits' and p_fact in ('statutory','above_statutory','confirm_with_recruiter'))
 or (p_topic='compensation' and p_fact='confirm_with_recruiter')
 or (p_topic='interview' and p_fact='recruiter_coordinates')
 or (p_topic='location' and p_fact='public_vacancy_zone')
 or (p_topic='cv' and p_fact in ('attach_with_consent','ask_recruiter')))
$$;
create function cl360_saas_private.lock_faq_supervisor(p_workspace uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform cl360_saas_private.lock_recruiter(p_workspace);
 if auth.uid() is null or cl360_saas_private.caller_recruitment_role(p_workspace) is distinct from 'supervisor' then
  raise exception 'faq_review_unavailable' using errcode='42501';
 end if;
 perform 1 from cl360_saas_private.faq_review_scope where workspace_id=p_workspace and enabled for share;
 if not found then raise exception 'faq_review_unavailable' using errcode='42501'; end if;
end $$;
-- Latest opaque audit anchor identifies the active vacancy revision, not the truth of human-asserted FAQ fact.
create function cl360_saas_private.faq_latest_anchor(p_workspace uuid,p_vacancy uuid)
returns uuid language sql stable set search_path='' as $$
 select e.id from public.cl360_saas_vacancy_audit e
 where e.workspace_id=p_workspace and e.vacancy_id=p_vacancy
 and exists(select 1 from public.cl360_saas_vacancies v where v.workspace_id=e.workspace_id and v.id=e.vacancy_id and v.status='active')
 order by e.occurred_at desc,e.id desc limit 1
$$;
create function cl360_saas_private.faq_propose(p_workspace uuid,p_vacancy uuid,p_anchor uuid,p_request uuid,p_topic text,p_fact text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_actor uuid:=auth.uid(); v_old cl360_saas_private.faq_review_proposals%rowtype; v_final text;
begin
 perform cl360_saas_private.lock_faq_supervisor(p_workspace);
 if p_vacancy is null or p_anchor is null or p_request is null or p_topic is null or p_fact is null or length(p_topic)>32 or length(p_fact)>32
 then raise exception 'invalid_faq_proposal' using errcode='22023'; end if;
 if cl360_saas_private.faq_fact_allowed(p_topic,p_fact) is distinct from true then raise exception 'invalid_faq_proposal' using errcode='22023'; end if;
 perform 1 from public.cl360_saas_vacancies v where v.workspace_id=p_workspace and v.id=p_vacancy and v.status='active' for share;
 if not found or p_anchor is distinct from cl360_saas_private.faq_latest_anchor(p_workspace,p_vacancy) then
  raise exception 'faq_source_unavailable_or_stale' using errcode='42501';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(p_workspace::text||v_actor::text||p_request::text,0));
 select * into v_old from cl360_saas_private.faq_review_proposals where workspace_id=p_workspace and proposed_by=v_actor and request_id=p_request;
 if found then
  if (v_old.vacancy_id,v_old.vacancy_audit_id,v_old.topic,v_old.fact) is distinct from (p_vacancy,p_anchor,p_topic,p_fact)
  then raise exception 'faq_request_conflict' using errcode='22023';end if;
  select d.decision into v_final from cl360_saas_private.faq_review_decisions d where d.workspace_id=p_workspace and d.proposal_id=v_old.id;
  return jsonb_build_object('id',v_old.id,'version',case when v_final is null then 1 else 2 end,'state',coalesce(v_final,'pending_review'),'publishable',false);
 end if;
 insert into cl360_saas_private.faq_review_proposals(workspace_id,vacancy_id,vacancy_audit_id,topic,fact,proposed_by,request_id)
 values(p_workspace,p_vacancy,p_anchor,p_topic,p_fact,v_actor,p_request) returning * into v_old;
 return jsonb_build_object('id',v_old.id,'version',1,'state','pending_review','publishable',false);
end $$;
create function cl360_saas_private.faq_decide(p_workspace uuid,p_proposal uuid,p_expected_version integer,p_request uuid,p_decision text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_actor uuid:=auth.uid(); v_proposal cl360_saas_private.faq_review_proposals%rowtype; v_review cl360_saas_private.faq_review_decisions%rowtype;
begin
 perform cl360_saas_private.lock_faq_supervisor(p_workspace);
 if p_request is null or p_proposal is null or p_expected_version is distinct from 1
 or p_decision is null or p_decision not in ('reviewed_draft','rejected') then raise exception 'invalid_faq_review' using errcode='22023'; end if;
 select * into v_proposal from cl360_saas_private.faq_review_proposals where workspace_id=p_workspace and id=p_proposal for update;
 if not found or v_proposal.proposed_by=v_actor then raise exception 'faq_review_unavailable' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_workspace::text||v_actor::text||p_request::text,1));
 select * into v_review from cl360_saas_private.faq_review_decisions where workspace_id=p_workspace and reviewed_by=v_actor and request_id=p_request;
 if found then
  if (v_review.proposal_id,v_review.decision) is distinct from (p_proposal,p_decision) then raise exception 'faq_request_conflict' using errcode='22023';end if;
  return jsonb_build_object('id',p_proposal,'version',2,'state',v_review.decision,'publishable',false);
 end if;
 if exists(select 1 from cl360_saas_private.faq_review_decisions where workspace_id=p_workspace and proposal_id=p_proposal) then
  raise exception 'faq_stale_version' using errcode='40001';end if;
 -- A stale proposal may be rejected but never marked reviewed.
 if p_decision='reviewed_draft' then
  perform 1 from public.cl360_saas_vacancies v where v.workspace_id=p_workspace and v.id=v_proposal.vacancy_id and v.status='active' for share;
  if not found or v_proposal.vacancy_audit_id is distinct from cl360_saas_private.faq_latest_anchor(p_workspace,v_proposal.vacancy_id)
  then raise exception 'faq_source_unavailable_or_stale' using errcode='42501';end if;
 end if;
 insert into cl360_saas_private.faq_review_decisions(workspace_id,proposal_id,reviewed_by,request_id,decision)
 values(p_workspace,p_proposal,v_actor,p_request,p_decision);
 return jsonb_build_object('id',p_proposal,'version',2,'state',p_decision,'publishable',false);
end $$;
-- Only enum metadata, no candidate names, messages, raw audit details, or underlying reference contents.
create function cl360_saas_private.faq_read(p_workspace uuid,p_vacancy uuid,p_page integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_anchor uuid; v_items jsonb;
begin
 perform cl360_saas_private.lock_faq_supervisor(p_workspace);
 if p_page is null or p_page<1 or p_page>1000 then raise exception 'invalid_faq_page' using errcode='22023';end if;
 if not exists(select 1 from public.cl360_saas_vacancies where workspace_id=p_workspace and id=p_vacancy)
 then raise exception 'faq_source_unavailable_or_stale' using errcode='42501'; end if;
 v_anchor:=cl360_saas_private.faq_latest_anchor(p_workspace,p_vacancy);
 select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'topic',x.topic,'fact',x.fact,'source_anchor',x.vacancy_audit_id,
   'source_current',v_anchor is not null and x.vacancy_audit_id=v_anchor,'version',coalesce(x.version,1),'state',coalesce(x.decision,'pending_review'),
   'proposed_at',x.proposed_at,'reviewed_at',x.reviewed_at,'can_review',x.proposed_by<>auth.uid() and x.version is null and v_anchor is not null and x.vacancy_audit_id=v_anchor,'publishable',false)
   order by x.proposed_at desc,x.id),'[]'::jsonb) into v_items
 from (select p.*,d.version,d.decision,d.reviewed_at from cl360_saas_private.faq_review_proposals p
  left join cl360_saas_private.faq_review_decisions d on (d.workspace_id,d.proposal_id)=(p.workspace_id,p.id)
  where p.workspace_id=p_workspace and p.vacancy_id=p_vacancy order by p.proposed_at desc,p.id limit 50 offset ((p_page-1)*50)) x;
 return jsonb_build_object('schema_version',1,'workspace_id',p_workspace,'vacancy_id',p_vacancy,'source_anchor',v_anchor,
  'source_semantics','vacancy_audit_anchor_not_fact_attestation','page',p_page,'publishable',false,'items',v_items);
end $$;
-- Invoker wrapper + narrow private execute grants; inaccessible under service_role; no automation API.
revoke all on function cl360_saas_private.faq_fact_allowed(text,text),cl360_saas_private.lock_faq_supervisor(uuid),cl360_saas_private.faq_latest_anchor(uuid,uuid),
 cl360_saas_private.faq_propose(uuid,uuid,uuid,uuid,text,text),cl360_saas_private.faq_decide(uuid,uuid,integer,uuid,text),cl360_saas_private.faq_read(uuid,uuid,integer)
 from public,anon,authenticated,service_role;
grant execute on function cl360_saas_private.faq_propose(uuid,uuid,uuid,uuid,text,text),cl360_saas_private.faq_decide(uuid,uuid,integer,uuid,text),cl360_saas_private.faq_read(uuid,uuid,integer) to authenticated;
create function public.cl360_saas_faq_propose(p_workspace uuid,p_vacancy uuid,p_anchor uuid,p_request uuid,p_topic text,p_fact text)
returns jsonb language sql security invoker set search_path='' as $$select cl360_saas_private.faq_propose(p_workspace,p_vacancy,p_anchor,p_request,p_topic,p_fact)$$;
create function public.cl360_saas_faq_decide(p_workspace uuid,p_proposal uuid,p_expected_version integer,p_request uuid,p_decision text)
returns jsonb language sql security invoker set search_path='' as $$select cl360_saas_private.faq_decide(p_workspace,p_proposal,p_expected_version,p_request,p_decision)$$;
create function public.cl360_saas_faq_read(p_workspace uuid,p_vacancy uuid,p_page integer)
returns jsonb language sql security invoker set search_path='' as $$select cl360_saas_private.faq_read(p_workspace,p_vacancy,p_page)$$;
revoke all on function public.cl360_saas_faq_propose(uuid,uuid,uuid,uuid,text,text),public.cl360_saas_faq_decide(uuid,uuid,integer,uuid,text),public.cl360_saas_faq_read(uuid,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.cl360_saas_faq_propose(uuid,uuid,uuid,uuid,text,text),public.cl360_saas_faq_decide(uuid,uuid,integer,uuid,text),public.cl360_saas_faq_read(uuid,uuid,integer) to authenticated;
commit;
