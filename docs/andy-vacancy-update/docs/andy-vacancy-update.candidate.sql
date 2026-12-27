-- Scoped editor for existing CL360 vacancy IDs. No candidate, interview-policy or transport edits.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL ROLE postgres;
CREATE TABLE cl360_saas_private.andy_studio_vacancy_details(
 workspace_id uuid NOT NULL,vacancy_id uuid NOT NULL,revision int NOT NULL CHECK(revision>0),
 details jsonb NOT NULL CHECK(jsonb_typeof(details)='object'),
 updated_by uuid NOT NULL REFERENCES auth.users(id),updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,vacancy_id),FOREIGN KEY(workspace_id,vacancy_id) REFERENCES public.cl360_saas_vacancies(workspace_id,id) ON DELETE RESTRICT
);
CREATE TABLE cl360_saas_private.andy_studio_vacancy_change_log(
 workspace_id uuid NOT NULL,vacancy_id uuid NOT NULL,revision int NOT NULL,
 actor uuid NOT NULL REFERENCES auth.users(id),before_fields jsonb NOT NULL,after_fields jsonb NOT NULL,public_updated boolean NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(workspace_id,vacancy_id,revision),
 FOREIGN KEY(workspace_id,vacancy_id) REFERENCES public.cl360_saas_vacancies(workspace_id,id) ON DELETE RESTRICT
);
ALTER TABLE cl360_saas_private.andy_studio_vacancy_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE cl360_saas_private.andy_studio_vacancy_change_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON cl360_saas_private.andy_studio_vacancy_details,cl360_saas_private.andy_studio_vacancy_change_log FROM PUBLIC,anon,authenticated,service_role,cl360_thay_dispatcher;
CREATE FUNCTION cl360_saas_private.andy_edit_allowed(p_workspace uuid,p_vacancy uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT coalesce(cl360_saas_private.andy_studio_can_review(p_workspace) AND EXISTS(
 SELECT 1 FROM public.cl360_saas_vacancies v WHERE v.workspace_id=p_workspace AND v.id=p_vacancy AND v.status IN ('active','closed')
 AND (cl360_saas_private.andy_studio_role(p_workspace) IN ('owner','admin') OR EXISTS(SELECT 1 FROM public.cl360_saas_vacancy_recruiters r WHERE (r.workspace_id,r.vacancy_id,r.user_id)=(v.workspace_id,v.id,auth.uid()) AND r.active))),false)
$f$;
REVOKE ALL ON FUNCTION cl360_saas_private.andy_edit_allowed(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role,cl360_thay_dispatcher;
CREATE FUNCTION cl360_saas_private.andy_edit_snapshot(p_workspace uuid,p_vacancy uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT jsonb_build_object('id',v.id,'code',v.code,'title',v.title,'location',v.location,'target',v.target,'status',v.status,
 'expected',jsonb_build_object('title',v.title,'location',v.location,'target',v.target,'status',v.status,'revision',coalesce(d.revision,0),'public_ref',p.public_ref,'public_hash',md5(p.payload::text)),
 'details',coalesce(d.details,(SELECT jsonb_object_agg(key,value) FROM jsonb_each(coalesce(p.payload,'{}'::jsonb)) WHERE key IN ('schedule','functions','education','experience','requirements','benefits')),'{}'::jsonb),
 'public_ref',p.public_ref)
 FROM public.cl360_saas_vacancies v LEFT JOIN cl360_saas_private.andy_studio_vacancy_details d ON (d.workspace_id,d.vacancy_id)=(v.workspace_id,v.id)
 LEFT JOIN cl360_saas_private.andy_studio_publications p ON (p.workspace_id,p.vacancy_id)=(v.workspace_id,v.id)
 WHERE v.workspace_id=p_workspace AND v.id=p_vacancy
$f$;
REVOKE ALL ON FUNCTION cl360_saas_private.andy_edit_snapshot(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role,cl360_thay_dispatcher;
CREATE FUNCTION public.cl360_andy_vacancy_edit_read(p_workspace uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF NOT cl360_saas_private.andy_studio_can_review(p_workspace) OR auth.uid() IS NULL THEN RAISE EXCEPTION 'andy_edit_denied' USING ERRCODE='42501';END IF;
 RETURN jsonb_build_object('workspace_id',p_workspace,'actor_id',auth.uid(),'vacancies',coalesce((SELECT jsonb_agg(cl360_saas_private.andy_edit_snapshot(v.workspace_id,v.id) ORDER BY v.status,v.title,v.code) FROM public.cl360_saas_vacancies v WHERE v.workspace_id=p_workspace AND cl360_saas_private.andy_edit_allowed(p_workspace,v.id)),'[]'::jsonb));
END $f$;
REVOKE ALL ON FUNCTION public.cl360_andy_vacancy_edit_read(uuid) FROM PUBLIC,anon,authenticated,service_role,cl360_thay_dispatcher;
GRANT EXECUTE ON FUNCTION public.cl360_andy_vacancy_edit_read(uuid) TO authenticated;
CREATE FUNCTION public.cl360_andy_vacancy_update(p_workspace uuid,p_vacancy uuid,p_expected jsonb,p_patch jsonb,p_update_public boolean,p_confirm boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE actor uuid:=auth.uid(); v public.cl360_saas_vacancies%ROWTYPE; p cl360_saas_private.andy_studio_publications%ROWTYPE;
 prior jsonb; next_state jsonb; d jsonb; next_d jsonb; candidate jsonb; title_value text; loc_value text; target_value int; rev int; newpub jsonb; pub_changed boolean:=false;
BEGIN
 IF actor IS NULL OR p_confirm IS DISTINCT FROM true OR p_update_public IS NULL OR NOT cl360_saas_private.andy_edit_allowed(p_workspace,p_vacancy) THEN RAISE EXCEPTION 'andy_edit_denied' USING ERRCODE='42501';END IF;
 PERFORM cl360_saas_private.andy_studio_lock_review(p_workspace);
 IF NOT cl360_saas_private.andy_edit_allowed(p_workspace,p_vacancy) THEN RAISE EXCEPTION 'andy_edit_denied' USING ERRCODE='42501';END IF;
 SELECT * INTO v FROM public.cl360_saas_vacancies WHERE workspace_id=p_workspace AND id=p_vacancy FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'andy_edit_denied' USING ERRCODE='42501';END IF;
 SELECT * INTO p FROM cl360_saas_private.andy_studio_publications WHERE workspace_id=p_workspace AND vacancy_id=p_vacancy FOR UPDATE;
 PERFORM 1 FROM cl360_saas_private.andy_studio_vacancy_details WHERE workspace_id=p_workspace AND vacancy_id=p_vacancy FOR UPDATE;
 prior:=cl360_saas_private.andy_edit_snapshot(p_workspace,p_vacancy);
 IF p_expected IS DISTINCT FROM prior->'expected' THEN RAISE EXCEPTION 'andy_edit_stale' USING ERRCODE='40001';END IF;
 IF jsonb_typeof(p_patch) IS DISTINCT FROM 'object' OR octet_length(p_patch::text)>6000 OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_patch) k WHERE k NOT IN ('title','location','target','schedule','functions','education','experience','requirements','benefits')) THEN RAISE EXCEPTION 'andy_edit_invalid' USING ERRCODE='22023';END IF;
 IF p_patch?'title' AND jsonb_typeof(p_patch->'title') IS DISTINCT FROM 'string' OR p_patch?'location' AND jsonb_typeof(p_patch->'location') IS DISTINCT FROM 'string' OR p_patch?'target' AND (jsonb_typeof(p_patch->'target') IS DISTINCT FROM 'number' OR p_patch->>'target' !~ '^[0-9]{1,5}$') THEN RAISE EXCEPTION 'andy_edit_invalid' USING ERRCODE='22023';END IF;
 title_value:=btrim(coalesce(p_patch->>'title',v.title));loc_value:=btrim(coalesce(p_patch->>'location',v.location));target_value:=coalesce((p_patch->>'target')::int,v.target);
 IF length(title_value) NOT BETWEEN 2 AND 120 OR length(loc_value) NOT BETWEEN 2 AND 120 OR target_value NOT BETWEEN 1 AND 10000 OR (p_patch?'location' AND loc_value~'[0-9]{2,}|@') THEN RAISE EXCEPTION 'andy_edit_invalid' USING ERRCODE='22023';END IF;
 d:=prior->'details';next_d:=d||(p_patch-'title'-'location'-'target');
 IF EXISTS(SELECT 1 FROM jsonb_each(p_patch-'title'-'location'-'target') e WHERE jsonb_typeof(e.value) IS DISTINCT FROM 'string' OR length(btrim(e.value #>> '{}'))=0) THEN RAISE EXCEPTION 'andy_edit_invalid' USING ERRCODE='22023';END IF;
 candidate:=jsonb_build_object('code',v.code,'title',title_value,'location',loc_value,'openings',target_value,'family','general')||next_d;
 IF NOT cl360_saas_private.andy_studio_validate('vacancy',candidate,false) THEN RAISE EXCEPTION 'andy_edit_invalid_business_fields' USING ERRCODE='22023';END IF;
 IF p_update_public THEN
  IF p.public_ref IS NULL OR v.status<>'active' OR NOT cl360_saas_private.andy_studio_validate('vacancy',candidate,true) THEN RAISE EXCEPTION 'andy_public_update_requires_complete_published_vacancy' USING ERRCODE='22023';END IF;
  newpub:=p.payload||jsonb_build_object('title',title_value,'location',loc_value,'openings',target_value)||next_d;pub_changed:=newpub IS DISTINCT FROM p.payload;
 END IF;
 IF (v.title,v.location,v.target) IS NOT DISTINCT FROM (title_value,loc_value,target_value) AND d=next_d AND NOT pub_changed THEN RETURN jsonb_build_object('id',v.id,'changed',false,'public_updated',false,'revision',(prior#>>'{expected,revision}')::int);END IF;
 IF EXISTS(SELECT 1 FROM cl360_saas_private.thay_tenant_checkpoints cp JOIN cl360_saas_private.thay_official_cutover k ON (k.workspace_id,k.connection_id,k.generation)=(cp.workspace_id,cp.connection_id,cp.owner_generation) WHERE cp.workspace_id=p_workspace AND cp.state->>'vacancy_id'=v.id::text AND cp.state->>'stage' IN ('consent','interview') AND k.enabled AND clock_timestamp()<k.expires_at) THEN RAISE EXCEPTION 'andy_edit_interview_in_progress' USING ERRCODE='55000';END IF;
 IF (v.title,v.location,v.target) IS DISTINCT FROM (title_value,loc_value,target_value) THEN
  UPDATE public.cl360_saas_vacancies SET title=title_value,location=loc_value,target=target_value WHERE workspace_id=p_workspace AND id=p_vacancy;
  INSERT INTO cl360_saas_private.vacancy_edit_audit(workspace_id,vacancy_id,actor_user_id,before_fields,after_fields) VALUES(p_workspace,p_vacancy,actor,jsonb_build_object('title',v.title,'location',v.location,'target',v.target,'status',v.status),jsonb_build_object('title',title_value,'location',loc_value,'target',target_value,'status',v.status));
 END IF;
 rev:=(prior#>>'{expected,revision}')::int+1;
 INSERT INTO cl360_saas_private.andy_studio_vacancy_details(workspace_id,vacancy_id,revision,details,updated_by) VALUES(p_workspace,p_vacancy,rev,next_d,actor) ON CONFLICT(workspace_id,vacancy_id) DO UPDATE SET revision=excluded.revision,details=excluded.details,updated_by=excluded.updated_by,updated_at=clock_timestamp();
 IF pub_changed THEN UPDATE cl360_saas_private.andy_studio_publications SET payload=newpub WHERE workspace_id=p_workspace AND vacancy_id=p_vacancy AND public_ref=p.public_ref;END IF;
 next_state:=cl360_saas_private.andy_edit_snapshot(p_workspace,p_vacancy);
 INSERT INTO cl360_saas_private.andy_studio_vacancy_change_log VALUES(p_workspace,p_vacancy,rev,actor,prior,next_state,pub_changed,clock_timestamp());
 RETURN jsonb_build_object('id',v.id,'changed',true,'public_updated',pub_changed,'revision',rev);
END $f$;
REVOKE ALL ON FUNCTION public.cl360_andy_vacancy_update(uuid,uuid,jsonb,jsonb,boolean,boolean) FROM PUBLIC,anon,authenticated,service_role,cl360_thay_dispatcher;
GRANT EXECUTE ON FUNCTION public.cl360_andy_vacancy_update(uuid,uuid,jsonb,jsonb,boolean,boolean) TO authenticated;
DO $guard$ BEGIN IF md5(pg_get_functiondef('public.cl360_andy_studio_read(uuid)'::regprocedure))<>'b6477edbc822ab2ac3f9a61ab710c7d4' THEN RAISE EXCEPTION 'andy_read_changed';END IF;END $guard$;
CREATE OR REPLACE FUNCTION public.cl360_andy_studio_read(p_workspace uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE role_name text:=cl360_saas_private.andy_studio_role(p_workspace);reviewer boolean; actor uuid:=auth.uid();
BEGIN
 IF role_name IS NULL THEN RAISE EXCEPTION 'andy_scope_denied' USING ERRCODE='42501'; END IF;
 reviewer:=cl360_saas_private.andy_studio_can_review(p_workspace);
 RETURN jsonb_build_object('workspace_id',p_workspace,'actor_id',actor,'role',role_name,'can_review',reviewer,
  'company',(SELECT jsonb_build_object('company_label',c.company_label,'notice_url',c.notice_url,'notice_version',c.notice_version,'connection_id',c.connection_id,'revision',c.revision,'ready_for_thay',c.rights_ready AND c.retention_ready) FROM cl360_saas_private.andy_studio_company c WHERE c.workspace_id=p_workspace),
  'connections',CASE WHEN reviewer THEN coalesce((SELECT jsonb_agg(jsonb_build_object('id',c.id,'page_id',c.external_resource_id)) FROM public.channel_connections c WHERE c.workspace_id=p_workspace AND c.provider='meta_direct' AND c.channel='messenger' AND c.status='connected' AND c.external_resource_id~'^[0-9]{5,40}$'),'[]'::jsonb) ELSE '[]'::jsonb END,
  'recruiters',CASE WHEN reviewer THEN coalesce((SELECT jsonb_agg(jsonb_build_object('id',m.user_id,'name',coalesce(nullif(p.display_name,''),nullif(p.full_name,''),'Reclutador')) ORDER BY m.user_id) FROM public.cl360_saas_memberships m JOIN public.workspace_members wm ON (m.workspace_id,m.user_id)=(wm.workspace_id,wm.user_id) LEFT JOIN public.profiles p ON p.id=m.user_id WHERE m.workspace_id=p_workspace AND m.status='active' AND m.role='recruiter' AND wm.status='active' AND (role_name IN ('owner','admin') OR m.user_id=actor)),'[]'::jsonb) ELSE '[]'::jsonb END,
  'vacancies',coalesce((SELECT jsonb_agg(jsonb_build_object('id',v.id,'code',v.code,'title',v.title) ORDER BY v.title,v.code) FROM public.cl360_saas_vacancies v WHERE v.workspace_id=p_workspace AND v.status='active' AND (reviewer OR EXISTS(SELECT 1 FROM public.cl360_saas_vacancy_recruiters r WHERE (r.workspace_id,r.vacancy_id,r.user_id)=(v.workspace_id,v.id,actor) AND r.active))),'[]'::jsonb),
  'items',coalesce((SELECT jsonb_agg(jsonb_build_object('id',i.id,'kind',i.kind,'payload',CASE WHEN i.state='published' AND p.payload IS NOT NULL THEN i.payload||p.payload ELSE i.payload END,'state',i.state,'revision',i.revision,'own',i.created_by=actor,'published_ref',p.public_ref,'updated_at',i.updated_at) ORDER BY i.updated_at DESC) FROM (SELECT * FROM cl360_saas_private.andy_studio_items WHERE workspace_id=p_workspace AND (role_name IN ('owner','admin') OR created_by=actor OR (kind='knowledge' AND state='approved')) ORDER BY updated_at DESC LIMIT 200) i LEFT JOIN cl360_saas_private.andy_studio_publications p ON (p.workspace_id,p.vacancy_id)=(i.workspace_id,i.vacancy_id)),'[]'::jsonb));
END $function$
;

RESET ROLE;
COMMIT;
