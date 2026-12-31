-- Additive only. No candidate or publication changes. Existing private draft is the owner.
CREATE TABLE cl360_saas_private.conectalen_mobility_profiles (
 workspace_id uuid NOT NULL, batch_code text NOT NULL, draft_code text NOT NULL,
 transport text NOT NULL CHECK (transport IN ('yes','no','unknown')),
 verified_on date NOT NULL, review_by date NOT NULL CHECK (review_by>=verified_on),
 own_transport_policy text NOT NULL CHECK(own_transport_policy IN ('allowed','not_allowed','interview_review','unknown')),
 thursday_policy text NOT NULL CHECK(thursday_policy IN ('verified','interview_review','unknown')),
 source_note text NOT NULL CHECK(length(source_note)<=500),
 PRIMARY KEY(workspace_id,batch_code,draft_code),
 FOREIGN KEY(workspace_id,batch_code,draft_code) REFERENCES cl360_saas_private.conectalen_drafts(workspace_id,batch_code,draft_code)
);
CREATE TABLE cl360_saas_private.conectalen_mobility_routes (
 workspace_id uuid NOT NULL,batch_code text NOT NULL,draft_code text NOT NULL,
 source_page smallint NOT NULL CHECK(source_page BETWEEN 1 AND 500),
 route_name text NOT NULL CHECK(length(route_name) BETWEEN 1 AND 120),
 service_group text NOT NULL CHECK(service_group IN ('weekday','weekend','other')),
 catalog_confirmed boolean NOT NULL DEFAULT false,
 stop_schedule_verified boolean NOT NULL DEFAULT false,
 PRIMARY KEY(workspace_id,batch_code,draft_code,source_page),
 FOREIGN KEY(workspace_id,batch_code,draft_code) REFERENCES cl360_saas_private.conectalen_mobility_profiles(workspace_id,batch_code,draft_code)
);
ALTER TABLE cl360_saas_private.conectalen_mobility_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE cl360_saas_private.conectalen_mobility_routes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON cl360_saas_private.conectalen_mobility_profiles,cl360_saas_private.conectalen_mobility_routes FROM PUBLIC,anon,authenticated,service_role;
-- Private view restricted by the existing exact recruiter/MFA gate. No raw candidate data.
CREATE FUNCTION public.cl360_conectalen_mobility_review(p_workspace uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT CASE WHEN cl360_saas_private.conectalen_review_allowed(p_workspace) THEN coalesce((
   SELECT jsonb_agg(jsonb_build_object('batch_code',p.batch_code,'draft_code',p.draft_code,'transport',p.transport,
   'verified_on',p.verified_on,'review_by',p.review_by,'own_transport_policy',p.own_transport_policy,'thursday_policy',p.thursday_policy,
   'routes',coalesce((SELECT jsonb_agg(jsonb_build_object('name',r.route_name,'page',r.source_page,'group',r.service_group,'catalog_confirmed',r.catalog_confirmed,'schedule_verified',r.stop_schedule_verified) ORDER BY r.source_page) FROM cl360_saas_private.conectalen_mobility_routes r WHERE (r.workspace_id,r.batch_code,r.draft_code)=(p.workspace_id,p.batch_code,p.draft_code)),'[]'::jsonb))
   ORDER BY p.batch_code,p.draft_code) FROM cl360_saas_private.conectalen_mobility_profiles p WHERE p.workspace_id=p_workspace),'[]'::jsonb) ELSE NULL END;
$$;
REVOKE ALL ON FUNCTION public.cl360_conectalen_mobility_review(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cl360_conectalen_mobility_review(uuid) TO authenticated;
-- Public projection mirrors the existing published-vacancy gate; no private names, codes, source pages or stop data.
-- Route names are not published until a coverage/stop verification workflow exists.
CREATE FUNCTION public.cl360_conectalen_public_mobility() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('ref',pub.public_ref,'transport',p.transport,'verified_on',p.verified_on,'valid_until',p.review_by,
 'zones','[]'::jsonb,'own_transport',CASE p.own_transport_policy WHEN 'allowed' THEN true WHEN 'not_allowed' THEN false ELSE NULL END,
 'own_transport_review',p.own_transport_policy='interview_review','thursday_review',p.thursday_policy='interview_review') ORDER BY pub.public_ref),'[]'::jsonb)
 FROM cl360_saas_private.conectalen_publications pub
 JOIN cl360_saas_private.conectalen_mobility_profiles p USING(workspace_id,batch_code,draft_code)
 WHERE pub.enabled AND pub.published_at IS NOT NULL AND current_date BETWEEN p.verified_on AND p.review_by
 AND EXISTS (SELECT 1 FROM jsonb_array_elements(public.cl360_conectalen_board_listings()) j WHERE j->>'ref'=pub.public_ref)
 AND NOT EXISTS (SELECT 1 FROM cl360_saas_private.conectalen_publications dup WHERE dup.public_ref=pub.public_ref AND (dup.workspace_id,dup.batch_code,dup.draft_code)<>(pub.workspace_id,pub.batch_code,pub.draft_code));
$$;
REVOKE ALL ON FUNCTION public.cl360_conectalen_public_mobility() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cl360_conectalen_public_mobility() TO anon,authenticated;
