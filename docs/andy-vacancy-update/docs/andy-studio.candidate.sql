-- ANDY Studio: workspace-scoped business information only. Installing this migration
-- creates no listings, drafts, FAQ, or dispatch permissions; all runtime gates independent.
BEGIN;
SET LOCAL lock_timeout='2s';
SET LOCAL ROLE postgres;
CREATE TABLE cl360_saas_private.andy_studio_items(
 workspace_id uuid NOT NULL REFERENCES public.cl360_saas_workspaces(workspace_id) ON DELETE RESTRICT,
 id uuid NOT NULL DEFAULT gen_random_uuid(), kind text NOT NULL CHECK(kind IN ('vacancy','knowledge')),
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 state text NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','review','approved','published','withdrawn')),
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 created_by uuid NOT NULL REFERENCES auth.users(id),updated_by uuid NOT NULL REFERENCES auth.users(id),
 reviewed_by uuid REFERENCES auth.users(id), reviewed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 vacancy_id uuid, PRIMARY KEY(workspace_id,id),
 FOREIGN KEY(workspace_id,vacancy_id) REFERENCES public.cl360_saas_vacancies(workspace_id,id) ON DELETE RESTRICT,
 CHECK((state='published')=(vacancy_id IS NOT NULL)),CHECK((state IN ('approved','published','withdrawn'))=(reviewed_at IS NOT NULL AND reviewed_by IS NOT NULL))
);
CREATE INDEX andy_studio_actor_idx ON cl360_saas_private.andy_studio_items(workspace_id,created_by,updated_at DESC);
CREATE TABLE cl360_saas_private.andy_studio_company(
 workspace_id uuid PRIMARY KEY REFERENCES public.cl360_saas_workspaces(workspace_id) ON DELETE RESTRICT,
 connection_id uuid NOT NULL REFERENCES public.channel_connections(id) ON DELETE RESTRICT,
 company_label text NOT NULL CHECK(length(company_label) BETWEEN 2 AND 120),
 notice_url text NOT NULL CHECK(length(notice_url)<=500),
 notice_version text NOT NULL CHECK(notice_version~'^[a-zA-Z0-9._-]{3,80}$'),
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 rights_ready boolean NOT NULL DEFAULT false,retention_ready boolean NOT NULL DEFAULT false,
 approved_by uuid NOT NULL REFERENCES auth.users(id),approved_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE cl360_saas_private.andy_studio_curators(
 workspace_id uuid PRIMARY KEY REFERENCES public.cl360_saas_workspaces(workspace_id) ON DELETE RESTRICT,
 recruiter_id uuid NOT NULL REFERENCES auth.users(id), connection_id uuid NOT NULL REFERENCES public.channel_connections(id),
 page_id text NOT NULL CHECK(page_id='1265671229952551'), enabled boolean NOT NULL DEFAULT false,
 approved_at timestamptz NOT NULL DEFAULT now(), approval_reference text NOT NULL CHECK(length(approval_reference) BETWEEN 8 AND 150)
);
ALTER TABLE cl360_saas_private.andy_studio_curators ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON cl360_saas_private.andy_studio_curators FROM PUBLIC,anon,authenticated,service_role,cl360_thay_dispatcher;
CREATE TABLE cl360_saas_private.andy_studio_publications(
 workspace_id uuid NOT NULL,vacancy_id uuid NOT NULL, public_ref uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
 config_revision integer NOT NULL, payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 published_by uuid NOT NULL REFERENCES auth.users(id),published_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,vacancy_id),FOREIGN KEY(workspace_id,vacancy_id) REFERENCES public.cl360_saas_vacancies(workspace_id,id) ON DELETE RESTRICT
);
CREATE TABLE cl360_saas_private.andy_studio_events(
 workspace_id uuid NOT NULL, item_id uuid NOT NULL, revision integer NOT NULL,
 actor uuid NOT NULL REFERENCES auth.users(id), action text NOT NULL CHECK(action IN ('save','submit','approve','publish','withdraw')),
 occurred_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(workspace_id,item_id,revision),
 FOREIGN KEY(workspace_id,item_id) REFERENCES cl360_saas_private.andy_studio_items(workspace_id,id) ON DELETE RESTRICT
);
ALTER TABLE cl360_saas_private.andy_studio_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE cl360_saas_private.andy_studio_company ENABLE ROW LEVEL SECURITY;
ALTER TABLE cl360_saas_private.andy_studio_publications ENABLE ROW LEVEL SECURITY;
ALTER TABLE cl360_saas_private.andy_studio_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON cl360_saas_private.andy_studio_items,cl360_saas_private.andy_studio_company,cl360_saas_private.andy_studio_publications,cl360_saas_private.andy_studio_events FROM PUBLIC,anon,authenticated,service_role,cl360_thay_dispatcher;

CREATE FUNCTION cl360_saas_private.andy_studio_role(p_workspace uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT CASE WHEN cl360_saas_private.caller_product_role(p_workspace) IN ('owner','admin','recruiter') THEN cl360_saas_private.caller_product_role(p_workspace) ELSE NULL END WHERE auth.uid() IS NOT NULL;
$f$;
REVOKE ALL ON FUNCTION cl360_saas_private.andy_studio_role(uuid) FROM PUBLIC,anon,authenticated,service_role,cl360_thay_dispatcher;

-- Existing G&C catalog delegation can approve only its own business information
-- and publish a vacancy assigned to itself. It never grants broad admin access.
CREATE FUNCTION cl360_saas_private.andy_studio_curator_allowed(p_workspace uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT coalesce(cl360_saas_private.andy_studio_role(p_workspace)='recruiter' AND EXISTS(SELECT 1 FROM cl360_saas_private.andy_studio_curators g JOIN cl360_saas_private.thay_official_cutover k ON (k.workspace_id,k.connection_id,k.page_id)=(g.workspace_id,g.connection_id,g.page_id) JOIN public.channel_connections c ON (c.workspace_id,c.id)=(g.workspace_id,g.connection_id) WHERE g.workspace_id=p_workspace AND g.recruiter_id=auth.uid() AND g.enabled AND k.owner_verified AND k.notice_verified AND c.status='connected' AND c.channel='messenger' AND c.provider='meta_direct' AND c.external_resource_id=g.page_id),false)
$f$;
REVOKE ALL ON FUNCTION cl360_saas_private.andy_studio_curator_allowed(uuid) FROM PUBLIC,anon,authenticated,service_role,cl360_thay_dispatcher;
-- Only a database owner can provision an exact, previously independently verified person.
-- This does not grant a login, team role, candidacy access, connection, send or runtime privileges.
CREATE FUNCTION cl360_saas_private.andy_studio_provision_curator(p_workspace uuid,p_recruiter uuid,p_connection uuid,p_approval text,p_confirm boolean) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF p_confirm IS DISTINCT FROM true OR p_approval IS NULL OR length(p_approval) NOT BETWEEN 8 AND 150 THEN RAISE EXCEPTION 'andy_confirmation_required'; END IF;
 PERFORM 1 FROM public.cl360_saas_workspaces s JOIN public.workspaces w ON w.id=s.workspace_id JOIN public.organizations o ON o.id=w.organization_id WHERE s.workspace_id=p_workspace AND s.status='active' AND w.status='active' AND o.status='active' FOR UPDATE OF s FOR SHARE OF w,o;
 IF NOT FOUND THEN RAISE EXCEPTION 'andy_scope_denied'; END IF;
 PERFORM 1 FROM cl360_saas_private.thay_official_cutover k JOIN public.channel_connections c ON (c.workspace_id,c.id)=(k.workspace_id,k.connection_id) JOIN public.cl360_saas_memberships m ON m.workspace_id=k.workspace_id AND m.user_id=p_recruiter JOIN public.workspace_members wm ON (wm.workspace_id,wm.user_id)=(m.workspace_id,m.user_id) JOIN auth.users u ON u.id=m.user_id WHERE k.workspace_id=p_workspace AND k.connection_id=p_connection AND k.page_id='1265671229952551' AND k.owner_verified AND k.notice_verified AND c.status='connected' AND c.provider='meta_direct' AND c.channel='messenger' AND c.external_resource_id=k.page_id AND m.status='active' AND m.role='recruiter' AND wm.status='active' FOR SHARE OF k,c,m,wm,u;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM public.cl360_saas_memberships WHERE workspace_id=p_workspace AND role='recruiter' AND status='active' AND user_id<>p_recruiter) THEN RAISE EXCEPTION 'andy_scope_denied'; END IF;
 IF EXISTS(SELECT 1 FROM cl360_saas_private.andy_studio_curators WHERE workspace_id=p_workspace AND (recruiter_id,connection_id) IS DISTINCT FROM (p_recruiter,p_connection)) THEN RAISE EXCEPTION 'andy_curator_identity_changed';END IF;
 INSERT INTO cl360_saas_private.andy_studio_curators(workspace_id,recruiter_id,connection_id,page_id,enabled,approval_reference) VALUES(p_workspace,p_recruiter,p_connection,'1265671229952551',true,p_approval) ON CONFLICT(workspace_id) DO UPDATE SET enabled=true,approved_at=clock_timestamp(),approval_reference=excluded.approval_reference;
 RETURN true;
END $f$;
REVOKE ALL ON FUNCTION cl360_saas_private.andy_studio_provision_curator(uuid,uuid,uuid,text,boolean) FROM PUBLIC,anon,authenticated,service_role,cl360_thay_dispatcher;

CREATE FUNCTION cl360_saas_private.andy_studio_can_review(p_workspace uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT coalesce(cl360_saas_private.andy_studio_role(p_workspace) IN ('owner','admin') OR cl360_saas_private.gc_catalog_admin_allowed(p_workspace) OR cl360_saas_private.andy_studio_curator_allowed(p_workspace),false)
$f$;
REVOKE ALL ON FUNCTION cl360_saas_private.andy_studio_can_review(uuid) FROM PUBLIC,anon,authenticated,service_role,cl360_thay_dispatcher;
CREATE FUNCTION cl360_saas_private.andy_studio_lock_review(p_workspace uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF coalesce(cl360_saas_private.andy_studio_role(p_workspace),'') IN ('owner','admin') THEN PERFORM cl360_saas_private.lock_team_admin(p_workspace);
 ELSIF cl360_saas_private.gc_catalog_admin_allowed(p_workspace) THEN PERFORM cl360_saas_private.gc_catalog_admin_lock(p_workspace);
 ELSIF cl360_saas_private.andy_studio_curator_allowed(p_workspace) THEN
  PERFORM 1 FROM public.cl360_saas_workspaces s WHERE s.workspace_id=p_workspace AND s.status='active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'andy_scope_denied';END IF;
  PERFORM 1 FROM cl360_saas_private.andy_studio_curators g JOIN public.cl360_saas_memberships m ON (m.workspace_id,m.user_id)=(g.workspace_id,g.recruiter_id) JOIN public.workspace_members wm ON (wm.workspace_id,wm.user_id)=(m.workspace_id,m.user_id) WHERE g.workspace_id=p_workspace AND g.recruiter_id=auth.uid() AND g.enabled AND m.role='recruiter' AND m.status='active' AND wm.status='active' FOR SHARE OF g,m,wm;
  IF NOT FOUND OR NOT cl360_saas_private.andy_studio_curator_allowed(p_workspace) THEN RAISE EXCEPTION 'andy_scope_denied';END IF;
 ELSE RAISE EXCEPTION 'andy_review_denied' USING ERRCODE='42501';END IF;
END $f$;
REVOKE ALL ON FUNCTION cl360_saas_private.andy_studio_lock_review(uuid) FROM PUBLIC,anon,authenticated,service_role,cl360_thay_dispatcher;

-- Deterministic business FAQ matching, never candidate facts or generative text.
CREATE FUNCTION cl360_saas_private.andy_studio_normalize(p_text text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT SET search_path='' AS $f$
 SELECT btrim(regexp_replace(regexp_replace(translate(lower(left(p_text,180)),'áéíóúü','aeiouu'),'[¿?¡!.,;:]',' ','g'),'[[:space:]]+',' ','g'))
$f$;
REVOKE ALL ON FUNCTION cl360_saas_private.andy_studio_normalize(text) FROM PUBLIC,anon,authenticated,service_role,cl360_thay_dispatcher;
CREATE UNIQUE INDEX andy_approved_faq_scope_idx ON cl360_saas_private.andy_studio_items(workspace_id,coalesce(payload->>'vacancy_code',''),cl360_saas_private.andy_studio_normalize(payload->>'question')) WHERE kind='knowledge' AND state='approved';

-- Business text only. Prevent storing contact identifiers or protected-characteristic hiring criteria.
CREATE FUNCTION cl360_saas_private.andy_studio_validate(p_kind text,p_payload jsonb,p_complete boolean) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $f$
DECLARE allowed text[]; required text[]; k text; s text; value jsonb;
BEGIN
 IF jsonb_typeof(p_payload) IS DISTINCT FROM 'object' OR octet_length(p_payload::text)>9000 THEN RETURN false; END IF;
 IF p_kind='vacancy' THEN
  allowed:=ARRAY['code','title','location','schedule','openings','functions','education','experience','requirements','benefits','family'];
  required:=allowed;
 ELSIF p_kind='knowledge' THEN
  allowed:=ARRAY['topic','question','answer','vacancy_code'];required:=ARRAY['topic','question','answer'];
 ELSE RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_object_keys(p_payload) x WHERE NOT(x=ANY(allowed))) THEN RETURN false; END IF;
 IF p_complete AND EXISTS(SELECT 1 FROM unnest(required) x WHERE NOT(p_payload?x) OR btrim(coalesce(p_payload->>x,''))='') THEN RETURN false; END IF;
 FOR k,value IN SELECT key, val FROM jsonb_each(p_payload) AS e(key,val) LOOP
  IF k='openings' THEN
   IF jsonb_typeof(value) IS DISTINCT FROM 'number' OR value::text !~ '^[0-9]{1,5}$' OR (value::text)::numeric NOT BETWEEN 1 AND 10000 THEN RETURN false;END IF;
  ELSE
   IF jsonb_typeof(value) IS DISTINCT FROM 'string' THEN RETURN false;END IF;
   s:=btrim(p_payload->>k);
   IF length(s)>(CASE WHEN k IN ('functions','requirements','benefits','answer') THEN 600 WHEN k='question' THEN 180 ELSE 120 END) OR s ~ '[[:cntrl:]]' OR s ~ '[0-9]{7,}' OR s ~ '@' OR s ~* 'https?://' THEN RETURN false;END IF;
   IF k IN ('requirements','education','experience','question','answer') AND translate(lower(s),'áéíóúü','aeiouu') ~ '(edad maxima|edad minima|sexo|genero|embaraz|pensionad|religion|discapacidad|(^|[^a-z])(curp|rfc|nss|ine)([^a-z]|$)|pasaporte|domicilio personal)' THEN RETURN false;END IF;
   IF p_kind='vacancy' AND s ~* '([$€£][[:space:]]*[0-9]|[0-9][0-9.,]*[[:space:]]*(mxn|pesos|dolares|usd))' THEN RETURN false; END IF;
   IF k='question' AND (length(cl360_saas_private.andy_studio_normalize(s))<8 OR cl360_saas_private.andy_studio_normalize(s) !~ '^(que|cual|cuales|cuanto|cuanta|cuantos|cuantas|donde|cuando|como|hay|tienen|tiene|es|puedo|podria|me puedes|me pueden|horario|prestaciones|ubicacion|funciones)( |$)') THEN RETURN false;END IF;
   IF k='code' AND s !~ '^[A-Z0-9_-]{2,32}$' THEN RETURN false;END IF;
   IF k='vacancy_code' AND s<>'' AND s !~ '^[A-Z0-9_-]{2,32}$' THEN RETURN false;END IF;
   IF k='family' AND s NOT IN ('guardia','monitorista','supervisor','quinta','produccion','chofer','contable','ventas','instalaciones','mantenimiento','general') THEN RETURN false;END IF;
   IF k='topic' AND s NOT IN ('funciones','horarios','zona','prestaciones','requisitos','documentacion','sueldo','entrevista','seguimiento') THEN RETURN false;END IF;
  END IF;
 END LOOP;
 RETURN true;
END $f$;
REVOKE ALL ON FUNCTION cl360_saas_private.andy_studio_validate(text,jsonb,boolean) FROM PUBLIC,anon,authenticated,service_role,cl360_thay_dispatcher;

CREATE FUNCTION public.cl360_andy_studio_read(p_workspace uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE role_name text:=cl360_saas_private.andy_studio_role(p_workspace);reviewer boolean; actor uuid:=auth.uid();
BEGIN
 IF role_name IS NULL THEN RAISE EXCEPTION 'andy_scope_denied' USING ERRCODE='42501'; END IF;
 reviewer:=cl360_saas_private.andy_studio_can_review(p_workspace);
 RETURN jsonb_build_object('workspace_id',p_workspace,'actor_id',actor,'role',role_name,'can_review',reviewer,
  'company',(SELECT jsonb_build_object('company_label',c.company_label,'notice_url',c.notice_url,'notice_version',c.notice_version,'connection_id',c.connection_id,'revision',c.revision,'ready_for_thay',c.rights_ready AND c.retention_ready) FROM cl360_saas_private.andy_studio_company c WHERE c.workspace_id=p_workspace),
  'connections',CASE WHEN reviewer THEN coalesce((SELECT jsonb_agg(jsonb_build_object('id',c.id,'page_id',c.external_resource_id)) FROM public.channel_connections c WHERE c.workspace_id=p_workspace AND c.provider='meta_direct' AND c.channel='messenger' AND c.status='connected' AND c.external_resource_id~'^[0-9]{5,40}$'),'[]'::jsonb) ELSE '[]'::jsonb END,
  'recruiters',CASE WHEN reviewer THEN coalesce((SELECT jsonb_agg(jsonb_build_object('id',m.user_id,'name',coalesce(nullif(p.display_name,''),nullif(p.full_name,''),'Reclutador')) ORDER BY m.user_id) FROM public.cl360_saas_memberships m JOIN public.workspace_members wm ON (m.workspace_id,m.user_id)=(wm.workspace_id,wm.user_id) LEFT JOIN public.profiles p ON p.id=m.user_id WHERE m.workspace_id=p_workspace AND m.status='active' AND m.role='recruiter' AND wm.status='active' AND (role_name IN ('owner','admin') OR m.user_id=actor)),'[]'::jsonb) ELSE '[]'::jsonb END,
  'vacancies',coalesce((SELECT jsonb_agg(jsonb_build_object('id',v.id,'code',v.code,'title',v.title) ORDER BY v.title,v.code) FROM public.cl360_saas_vacancies v WHERE v.workspace_id=p_workspace AND v.status='active' AND (reviewer OR EXISTS(SELECT 1 FROM public.cl360_saas_vacancy_recruiters r WHERE (r.workspace_id,r.vacancy_id,r.user_id)=(v.workspace_id,v.id,actor) AND r.active))),'[]'::jsonb),
  'items',coalesce((SELECT jsonb_agg(jsonb_build_object('id',i.id,'kind',i.kind,'payload',i.payload,'state',i.state,'revision',i.revision,'own',i.created_by=actor,'published_ref',p.public_ref,'updated_at',i.updated_at) ORDER BY i.updated_at DESC) FROM (SELECT * FROM cl360_saas_private.andy_studio_items WHERE workspace_id=p_workspace AND (role_name IN ('owner','admin') OR created_by=actor OR (kind='knowledge' AND state='approved')) ORDER BY updated_at DESC LIMIT 200) i LEFT JOIN cl360_saas_private.andy_studio_publications p ON (p.workspace_id,p.vacancy_id)=(i.workspace_id,i.vacancy_id)),'[]'::jsonb));
END $f$;
REVOKE ALL ON FUNCTION public.cl360_andy_studio_read(uuid) FROM PUBLIC,anon,authenticated,service_role,cl360_thay_dispatcher;
GRANT EXECUTE ON FUNCTION public.cl360_andy_studio_read(uuid) TO authenticated;

CREATE FUNCTION public.cl360_andy_studio_save(p_workspace uuid,p_id uuid,p_kind text,p_revision int,p_payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE actor uuid:=auth.uid(); role_name text:=cl360_saas_private.andy_studio_role(p_workspace); i cl360_saas_private.andy_studio_items%ROWTYPE;
BEGIN
 IF role_name IS NULL THEN RAISE EXCEPTION 'andy_scope_denied' USING ERRCODE='42501'; END IF;
 IF p_id IS NULL OR p_revision IS NULL OR p_revision<0 OR NOT cl360_saas_private.andy_studio_validate(p_kind,p_payload,false) THEN RAISE EXCEPTION 'andy_invalid_draft' USING ERRCODE='22023'; END IF;
 IF p_kind='knowledge' AND coalesce(p_payload->>'vacancy_code','')<>'' AND NOT EXISTS(SELECT 1 FROM public.cl360_saas_vacancies v WHERE v.workspace_id=p_workspace AND v.code=p_payload->>'vacancy_code' AND v.status='active' AND (role_name IN ('owner','admin') OR EXISTS(SELECT 1 FROM public.cl360_saas_vacancy_recruiters r WHERE (r.workspace_id,r.vacancy_id,r.user_id)=(v.workspace_id,v.id,actor) AND r.active))) THEN RAISE EXCEPTION 'andy_vacancy_scope' USING ERRCODE='42501';END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_workspace::text||':'||p_id::text,0));
 SELECT * INTO i FROM cl360_saas_private.andy_studio_items WHERE workspace_id=p_workspace AND id=p_id FOR UPDATE;
 IF NOT FOUND THEN
  IF p_revision<>0 THEN RAISE EXCEPTION 'andy_stale_revision' USING ERRCODE='40001';END IF;
  INSERT INTO cl360_saas_private.andy_studio_items(workspace_id,id,kind,payload,created_by,updated_by) VALUES(p_workspace,p_id,p_kind,p_payload,actor,actor) RETURNING * INTO i;
 ELSE
  IF i.created_by<>actor OR i.state<>'draft' OR i.kind<>p_kind OR i.revision<>p_revision THEN RAISE EXCEPTION 'andy_stale_or_denied' USING ERRCODE='42501';END IF;
  UPDATE cl360_saas_private.andy_studio_items SET payload=p_payload,revision=revision+1,updated_by=actor,updated_at=clock_timestamp() WHERE workspace_id=p_workspace AND id=p_id RETURNING * INTO i;
 END IF;
 INSERT INTO cl360_saas_private.andy_studio_events(workspace_id,item_id,revision,actor,action) VALUES(p_workspace,p_id,i.revision,actor,'save');
 RETURN jsonb_build_object('id',i.id,'revision',i.revision,'state',i.state);
END $f$;
REVOKE ALL ON FUNCTION public.cl360_andy_studio_save(uuid,uuid,text,int,jsonb) FROM PUBLIC,anon,authenticated,service_role,cl360_thay_dispatcher;
GRANT EXECUTE ON FUNCTION public.cl360_andy_studio_save(uuid,uuid,text,int,jsonb) TO authenticated;

CREATE FUNCTION public.cl360_andy_studio_review(p_workspace uuid,p_id uuid,p_revision int,p_action text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE actor uuid:=auth.uid(); role_name text:=cl360_saas_private.andy_studio_role(p_workspace); i cl360_saas_private.andy_studio_items%ROWTYPE;
BEGIN
 IF role_name IS NULL OR p_action IS NULL OR p_action NOT IN ('submit','approve','withdraw') THEN RAISE EXCEPTION 'andy_scope_denied' USING ERRCODE='42501';END IF;
 SELECT * INTO i FROM cl360_saas_private.andy_studio_items WHERE workspace_id=p_workspace AND id=p_id FOR UPDATE;
 IF NOT FOUND OR i.revision<>p_revision OR NOT cl360_saas_private.andy_studio_validate(i.kind,i.payload,true) THEN RAISE EXCEPTION 'andy_stale_or_incomplete' USING ERRCODE='22023';END IF;
 IF p_action='withdraw' THEN
  IF NOT cl360_saas_private.andy_studio_can_review(p_workspace) OR (role_name='recruiter' AND i.created_by<>actor) OR i.kind<>'knowledge' OR i.state<>'approved' THEN RAISE EXCEPTION 'andy_review_denied' USING ERRCODE='42501';END IF;
  PERFORM cl360_saas_private.andy_studio_lock_review(p_workspace);
  UPDATE cl360_saas_private.andy_studio_items SET state='withdrawn',revision=revision+1,updated_by=actor,updated_at=clock_timestamp() WHERE workspace_id=p_workspace AND id=p_id RETURNING * INTO i;
 ELSIF p_action='submit' THEN
  IF i.state<>'draft' OR i.created_by<>actor THEN RAISE EXCEPTION 'andy_scope_denied' USING ERRCODE='42501';END IF;
  UPDATE cl360_saas_private.andy_studio_items SET state='review',revision=revision+1,updated_by=actor,updated_at=clock_timestamp() WHERE workspace_id=p_workspace AND id=p_id RETURNING * INTO i;
 ELSE
  IF NOT cl360_saas_private.andy_studio_can_review(p_workspace) OR (role_name='recruiter' AND i.created_by<>actor) OR i.state<>'review' THEN RAISE EXCEPTION 'andy_review_denied' USING ERRCODE='42501';END IF;
  PERFORM cl360_saas_private.andy_studio_lock_review(p_workspace);
  UPDATE cl360_saas_private.andy_studio_items SET state='approved',revision=revision+1,updated_by=actor,reviewed_by=actor,reviewed_at=clock_timestamp(),updated_at=clock_timestamp() WHERE workspace_id=p_workspace AND id=p_id RETURNING * INTO i;
 END IF;
 INSERT INTO cl360_saas_private.andy_studio_events(workspace_id,item_id,revision,actor,action) VALUES(p_workspace,p_id,i.revision,actor,p_action);
 RETURN jsonb_build_object('id',i.id,'revision',i.revision,'state',i.state);
END $f$;
REVOKE ALL ON FUNCTION public.cl360_andy_studio_review(uuid,uuid,int,text) FROM PUBLIC,anon,authenticated,service_role,cl360_thay_dispatcher;
GRANT EXECUTE ON FUNCTION public.cl360_andy_studio_review(uuid,uuid,int,text) TO authenticated;

CREATE FUNCTION public.cl360_andy_studio_company_approve(p_workspace uuid,p_revision int,p_connection uuid,p_company text,p_notice_url text,p_notice_version text,p_confirm boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE c cl360_saas_private.andy_studio_company%ROWTYPE;actor uuid:=auth.uid();inherited_ready boolean;
BEGIN
 IF NOT cl360_saas_private.andy_studio_can_review(p_workspace) OR actor IS NULL OR p_confirm IS DISTINCT FROM true THEN RAISE EXCEPTION 'andy_company_denied' USING ERRCODE='42501';END IF;
 PERFORM cl360_saas_private.andy_studio_lock_review(p_workspace);
 IF p_company IS NULL OR length(btrim(p_company)) NOT BETWEEN 2 AND 120 OR p_company~'[[:cntrl:]@]' OR p_company~'[0-9]{7,}' OR p_notice_url IS NULL OR p_notice_url!~'^https://[A-Za-z0-9.-]+(/[A-Za-z0-9._/%-]*)?$' OR length(p_notice_url)>500 OR p_notice_version IS NULL OR p_notice_version!~'^[a-zA-Z0-9._-]{3,80}$'
 OR NOT EXISTS(SELECT 1 FROM public.channel_connections cc WHERE cc.id=p_connection AND cc.workspace_id=p_workspace AND cc.provider='meta_direct' AND cc.channel='messenger' AND cc.status='connected' AND cc.external_resource_id~'^[0-9]{5,40}$') THEN RAISE EXCEPTION 'andy_company_invalid' USING ERRCODE='22023';END IF;
 IF cl360_saas_private.andy_studio_role(p_workspace)='recruiter' AND NOT EXISTS(SELECT 1 FROM cl360_saas_private.thay_vacancy_interview_policy p JOIN public.channel_connections cc ON cc.workspace_id=p.workspace_id AND cc.id=p_connection WHERE p.workspace_id=p_workspace AND p.notice_version=p_notice_version AND p.notice_url=p_notice_url AND p.controller_verified AND p.rights_ready AND p.retention_ready AND ((cl360_saas_private.gc_catalog_admin_allowed(p_workspace) AND cc.external_resource_id='1444326505441160' AND btrim(p_company) IN ('G&C Seguridad Privada','G&C Seguridad Privada RH')) OR (cl360_saas_private.andy_studio_curator_allowed(p_workspace) AND cc.external_resource_id='1265671229952551' AND btrim(p_company)='CL360 Martínez' AND EXISTS(SELECT 1 FROM cl360_saas_private.andy_studio_curators g WHERE g.workspace_id=p_workspace AND g.connection_id=p_connection AND g.recruiter_id=actor AND g.enabled)))) THEN RAISE EXCEPTION 'andy_delegated_notice_requires_verified_company' USING ERRCODE='42501';END IF;
 SELECT * INTO c FROM cl360_saas_private.andy_studio_company WHERE workspace_id=p_workspace FOR UPDATE;
 IF p_revision IS DISTINCT FROM coalesce(c.revision,0) THEN RAISE EXCEPTION 'andy_stale_revision' USING ERRCODE='40001';END IF;
 IF c.revision IS NOT NULL AND EXISTS(SELECT 1 FROM cl360_saas_private.andy_studio_publications p WHERE p.workspace_id=p_workspace) THEN
  IF (c.connection_id,c.company_label,c.notice_url,c.notice_version) IS DISTINCT FROM (p_connection,btrim(p_company),p_notice_url,p_notice_version) THEN RAISE EXCEPTION 'andy_company_revision_requires_publication_review' USING ERRCODE='22023';END IF;
  RETURN jsonb_build_object('revision',c.revision,'workspace_id',p_workspace,'ready_for_thay',c.rights_ready AND c.retention_ready);
 END IF;
 SELECT EXISTS(SELECT 1 FROM cl360_saas_private.thay_vacancy_interview_policy p WHERE p.workspace_id=p_workspace AND p.notice_version=p_notice_version AND p.notice_url=p_notice_url AND p.controller_verified AND p.rights_ready AND p.retention_ready) INTO inherited_ready;
 INSERT INTO cl360_saas_private.andy_studio_company(workspace_id,connection_id,company_label,notice_url,notice_version,rights_ready,retention_ready,approved_by)
 VALUES(p_workspace,p_connection,btrim(p_company),p_notice_url,p_notice_version,inherited_ready,inherited_ready,actor)
 ON CONFLICT(workspace_id) DO UPDATE SET connection_id=excluded.connection_id,company_label=excluded.company_label,notice_url=excluded.notice_url,notice_version=excluded.notice_version,rights_ready=excluded.rights_ready,retention_ready=excluded.retention_ready,approved_by=excluded.approved_by,approved_at=clock_timestamp(),revision=cl360_saas_private.andy_studio_company.revision+1
 RETURNING * INTO c;
 RETURN jsonb_build_object('revision',c.revision,'workspace_id',p_workspace,'ready_for_thay',c.rights_ready AND c.retention_ready);
END $f$;
REVOKE ALL ON FUNCTION public.cl360_andy_studio_company_approve(uuid,int,uuid,text,text,text,boolean) FROM PUBLIC,anon,authenticated,service_role,cl360_thay_dispatcher;
GRANT EXECUTE ON FUNCTION public.cl360_andy_studio_company_approve(uuid,int,uuid,text,text,text,boolean) TO authenticated;

CREATE FUNCTION public.cl360_andy_studio_publish(p_workspace uuid,p_id uuid,p_revision int,p_config_revision int,p_recruiter uuid,p_confirm boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE actor uuid:=auth.uid(); i cl360_saas_private.andy_studio_items%ROWTYPE;c cl360_saas_private.andy_studio_company%ROWTYPE;v_id uuid;pub_ref uuid; base_questions text[]; special text[]; policy_live boolean; 
BEGIN
 IF NOT cl360_saas_private.andy_studio_can_review(p_workspace) OR actor IS NULL OR p_confirm IS DISTINCT FROM true THEN RAISE EXCEPTION 'andy_publish_denied' USING ERRCODE='42501';END IF;
 PERFORM cl360_saas_private.andy_studio_lock_review(p_workspace);
 SELECT * INTO i FROM cl360_saas_private.andy_studio_items WHERE workspace_id=p_workspace AND id=p_id FOR UPDATE;
 IF NOT FOUND OR (cl360_saas_private.andy_studio_role(p_workspace)='recruiter' AND (i.created_by<>actor OR p_recruiter<>actor)) OR i.kind<>'vacancy' OR i.state<>'approved' OR i.revision<>p_revision OR NOT cl360_saas_private.andy_studio_validate('vacancy',i.payload,true) THEN RAISE EXCEPTION 'andy_publish_requires_review' USING ERRCODE='22023';END IF;
 SELECT * INTO c FROM cl360_saas_private.andy_studio_company WHERE workspace_id=p_workspace AND revision=p_config_revision FOR SHARE;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM public.channel_connections x WHERE x.id=c.connection_id AND x.workspace_id=p_workspace AND x.provider='meta_direct' AND x.channel='messenger' AND x.status='connected' AND x.external_resource_id~'^[0-9]{5,40}$') THEN RAISE EXCEPTION 'andy_company_not_ready' USING ERRCODE='42501';END IF;
 IF NOT EXISTS(SELECT 1 FROM public.cl360_saas_memberships m JOIN public.workspace_members wm ON (wm.workspace_id,wm.user_id)=(m.workspace_id,m.user_id) WHERE m.workspace_id=p_workspace AND m.user_id=p_recruiter AND m.role='recruiter' AND m.status='active' AND wm.status='active') THEN RAISE EXCEPTION 'andy_recruiter_denied' USING ERRCODE='42501';END IF;
 IF EXISTS(SELECT 1 FROM public.cl360_saas_vacancies v WHERE v.workspace_id=p_workspace AND v.code=i.payload->>'code') THEN RAISE EXCEPTION 'andy_duplicate_code' USING ERRCODE='23505';END IF;
 IF cl360_saas_private.gc_catalog_admin_allowed(p_workspace) THEN
  v_id:=public.cl360_gc_catalog_admin_create(p_workspace,i.payload->>'code',i.payload->>'title',i.payload->>'location',(i.payload->>'openings')::int);
  IF NOT EXISTS(SELECT 1 FROM public.cl360_saas_vacancy_recruiters r WHERE (r.workspace_id,r.vacancy_id,r.user_id)=(p_workspace,v_id,actor) AND r.active) THEN RAISE EXCEPTION 'andy_assignment_failed';END IF;
 ELSIF cl360_saas_private.andy_studio_curator_allowed(p_workspace) THEN
  INSERT INTO public.cl360_saas_vacancies(workspace_id,code,title,location,target,created_by) VALUES(p_workspace,upper(btrim(i.payload->>'code')),btrim(i.payload->>'title'),btrim(i.payload->>'location'),(i.payload->>'openings')::int,actor) RETURNING id INTO v_id;
  INSERT INTO public.cl360_saas_vacancy_audit(workspace_id,vacancy_id,actor_user_id,action,details) VALUES(p_workspace,v_id,actor,'created',jsonb_build_object('code',i.payload->>'code','target',(i.payload->>'openings')::int,'source','andy_studio_delegate'));
  INSERT INTO public.cl360_saas_vacancy_recruiters(workspace_id,vacancy_id,user_id,active,assigned_by) VALUES(p_workspace,v_id,actor,true,actor);
  INSERT INTO public.cl360_saas_vacancy_audit(workspace_id,vacancy_id,actor_user_id,action,details) VALUES(p_workspace,v_id,actor,'assignment',jsonb_build_object('user_id',actor,'active',true,'source','andy_studio_delegate'));
 ELSE
  v_id:=cl360_saas_private.create_vacancy(p_workspace,i.payload->>'code',i.payload->>'title',i.payload->>'location',(i.payload->>'openings')::int);
  IF NOT cl360_saas_private.set_vacancy_recruiter(p_workspace,v_id,p_recruiter,true) THEN RAISE EXCEPTION 'andy_assignment_failed';END IF;
 END IF;
 base_questions:=ARRAY['traslado','horario','disponibilidad','documentos','cv'];
 special:=CASE i.payload->>'family'
 WHEN 'guardia' THEN ARRAY['experiencia_guardia'] WHEN 'monitorista' THEN ARRAY['experiencia_monitor']
 WHEN 'supervisor' THEN ARRAY['experiencia_supervisor','licencia_estandar']
 WHEN 'quinta' THEN ARRAY['experiencia_quinta','licencia_federal','secundaria','habilidad_quinta']
 WHEN 'produccion' THEN ARRAY['experiencia_produccion','primaria','turnos_rotativos']
 WHEN 'chofer' THEN ARRAY['experiencia_ayudante_chofer']
 WHEN 'contable' THEN ARRAY['educacion_contable','fundamentos_contables']
 WHEN 'ventas' THEN ARRAY['experiencia_ventas','movilidad_tiendas']
 WHEN 'instalaciones' THEN ARRAY['herramientas']
 WHEN 'mantenimiento' THEN ARRAY['experiencia_mantenimiento','habilidad_mantenimiento']
 ELSE ARRAY['experience','education'] END;
 -- One general company approval inherits the already-verified notice/rights/retention.
 -- It never starts a runtime or changes a budget. New tenants remain OFF until their channel is validated.
 policy_live:=false; -- A newly published vacancy is prepared, never extends an in-flight pilot.
 INSERT INTO cl360_saas_private.thay_vacancy_interview_policy(workspace_id,vacancy_id,revision,notice_version,notice_url,controller_verified,rights_ready,retention_ready,required_questions,followup_enabled,enabled)
 VALUES(p_workspace,v_id,1,c.notice_version,c.notice_url,true,c.rights_ready,c.retention_ready,base_questions||special,false,policy_live);
 INSERT INTO cl360_saas_private.andy_studio_publications(workspace_id,vacancy_id,config_revision,payload,published_by)
 VALUES(p_workspace,v_id,c.revision,jsonb_build_object('code',i.payload->>'code','title',i.payload->>'title','location',i.payload->>'location','schedule',i.payload->>'schedule','openings',(i.payload->>'openings')::int,'functions',i.payload->>'functions','education',i.payload->>'education','experience',i.payload->>'experience','requirements',i.payload->>'requirements','benefits',i.payload->>'benefits'),actor) RETURNING public_ref INTO pub_ref;
 UPDATE cl360_saas_private.andy_studio_items SET state='published',vacancy_id=v_id,revision=revision+1,updated_by=actor,updated_at=clock_timestamp() WHERE workspace_id=p_workspace AND id=p_id RETURNING * INTO i;
 INSERT INTO cl360_saas_private.andy_studio_events(workspace_id,item_id,revision,actor,action) VALUES(p_workspace,p_id,i.revision,actor,'publish');
 RETURN jsonb_build_object('id',i.id,'revision',i.revision,'state',i.state,'public_ref',pub_ref,'thay_live',policy_live);
END $f$;
REVOKE ALL ON FUNCTION public.cl360_andy_studio_publish(uuid,uuid,int,int,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role,cl360_thay_dispatcher;
GRANT EXECUTE ON FUNCTION public.cl360_andy_studio_publish(uuid,uuid,int,int,uuid,boolean) TO authenticated;

-- Approved FAQ response only, scoped to the current vacancy or company. No external sends here.
CREATE FUNCTION cl360_saas_private.andy_studio_faq(p_workspace uuid,p_actor uuid,p_vacancy uuid,p_text text) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT CASE WHEN count(*)=1 THEN min(answer) ELSE NULL END FROM (
 SELECT i.payload->>'answer' AS answer,CASE WHEN coalesce(i.payload->>'vacancy_code','')<>'' THEN 1 ELSE 0 END AS specificity
 FROM cl360_saas_private.andy_studio_items i
 WHERE i.workspace_id=p_workspace AND i.kind='knowledge' AND i.state='approved'
 AND length(p_text) BETWEEN 8 AND 180 AND cl360_saas_private.andy_studio_normalize(p_text)=cl360_saas_private.andy_studio_normalize(i.payload->>'question')
 AND i.payload->>'topic' IN ('funciones','horarios','zona','prestaciones')
 AND cl360_saas_private.andy_studio_validate('knowledge',i.payload,true)
 AND NOT (translate(lower(i.payload->>'answer'),'áéíóúü','aeiouu') ~ '(envi(a|e)|manda|comparte|envia|proporciona|dame|escribe).*(telefono|numero|identificacion|documento|cv|cuenta|direccion|datos|correo)')
 AND EXISTS(SELECT 1 FROM public.cl360_saas_vacancies v JOIN public.cl360_saas_vacancy_recruiters r ON (r.workspace_id,r.vacancy_id)=(v.workspace_id,v.id) JOIN public.cl360_saas_memberships m ON (m.workspace_id,m.user_id)=(r.workspace_id,r.user_id) JOIN public.workspace_members wm ON (wm.workspace_id,wm.user_id)=(m.workspace_id,m.user_id) JOIN cl360_saas_private.thay_vacancy_interview_policy k ON (k.workspace_id,k.vacancy_id)=(v.workspace_id,v.id)
 WHERE v.workspace_id=p_workspace AND v.status='active' AND r.user_id=p_actor AND r.active AND m.status='active' AND m.role='recruiter' AND wm.status='active' AND k.enabled AND k.controller_verified AND k.rights_ready AND k.retention_ready
 AND (p_vacancy IS NULL OR v.id=p_vacancy) AND (coalesce(i.payload->>'vacancy_code','')='' OR (p_vacancy IS NOT NULL AND v.id=p_vacancy AND v.code=i.payload->>'vacancy_code')))
 ORDER BY specificity DESC FETCH FIRST 1 ROW WITH TIES
 ) chosen
$f$;
REVOKE ALL ON FUNCTION cl360_saas_private.andy_studio_faq(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role,cl360_thay_dispatcher;

CREATE FUNCTION public.cl360_andy_public_vacancies(p_ref uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT coalesce(jsonb_agg(jsonb_build_object('ref',p.public_ref,'code',p.payload->>'code','title',p.payload->>'title','company',c.company_label,'location',p.payload->>'location','schedule',p.payload->>'schedule','openings',p.payload->'openings','functions',p.payload->>'functions','education',p.payload->>'education','experience',p.payload->>'experience','requirements',p.payload->>'requirements','benefits',p.payload->>'benefits','notice_url',c.notice_url,'messenger_url','https://m.me/'||cc.external_resource_id) ORDER BY p.published_at DESC),'[]'::jsonb)
 FROM (SELECT * FROM cl360_saas_private.andy_studio_publications WHERE p_ref IS NULL OR public_ref=p_ref ORDER BY published_at DESC LIMIT 200) p
 JOIN cl360_saas_private.andy_studio_company c ON c.workspace_id=p.workspace_id AND c.revision=p.config_revision
 JOIN public.cl360_saas_vacancies v ON (v.workspace_id,v.id)=(p.workspace_id,p.vacancy_id) AND v.status='active'
 JOIN public.cl360_saas_workspaces s ON s.workspace_id=v.workspace_id AND s.status='active' JOIN public.workspaces w ON w.id=v.workspace_id AND w.status='active' JOIN public.organizations o ON o.id=w.organization_id AND o.status='active'
 JOIN public.channel_connections cc ON cc.id=c.connection_id AND cc.workspace_id=c.workspace_id AND cc.provider='meta_direct' AND cc.channel='messenger' AND cc.status='connected' AND cc.external_resource_id~'^[0-9]{5,40}$'
 WHERE EXISTS(SELECT 1 FROM public.cl360_saas_vacancy_recruiters r JOIN public.cl360_saas_memberships m ON (m.workspace_id,m.user_id)=(r.workspace_id,r.user_id) JOIN public.workspace_members wm ON (wm.workspace_id,wm.user_id)=(r.workspace_id,r.user_id) WHERE (r.workspace_id,r.vacancy_id)=(v.workspace_id,v.id) AND r.active AND m.role='recruiter' AND m.status='active' AND wm.status='active');
$f$;
REVOKE ALL ON FUNCTION public.cl360_andy_public_vacancies(uuid) FROM PUBLIC,anon,authenticated,service_role,cl360_thay_dispatcher;
GRANT EXECUTE ON FUNCTION public.cl360_andy_public_vacancies(uuid) TO anon,authenticated;
RESET ROLE;
COMMIT;

