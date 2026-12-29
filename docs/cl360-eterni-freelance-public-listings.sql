-- Public, read-only catalog for the 29 explicitly approved Eterni freelance services.
-- No salary, client name, internal ID, commission, address or candidate data.
begin;
create or replace function public.cl360_eterni_freelance_public_listings()
returns jsonb language sql stable security definer set search_path=''
as $$
with approved(code,ref,title,location) as (values
 ('SPCE-VAC-059','ET-059','Técnico multifuncional · L-V 9–17; S 8–13','CDMX, inmuebles por proyecto'),
 ('SPCE-VAC-062','ET-062','Operador de 3.5 toneladas · L-S 6–15','Zona AIFA, Estado de México'),
 ('SPCE-VAC-066','ET-066','Operador de ruta vending · L-V 6:30–16:30','Tlalnepantla, Estado de México'),
 ('SPCE-VAC-020','ET-020','Auxiliar contable · L-V 8–18; S 9–12','Lindavista, CDMX'),
 ('SPCE-VAC-063','ET-063','Promotor de ventas Oriente · 11–20','Iztapalapa / Oriente: Antenas, Delta y Ciudad Jardín'),
 ('SPCE-VAC-064','ET-064','Promotor de ventas Centro-Poniente · 11–20','Centro, Polanco y Santa Fe, CDMX'),
 ('SPCE-VAC-065','ET-065','Auxiliar técnico de instalaciones · L-S 11–20','Col. Álamos, Benito Juárez, CDMX'),
 ('SPCE-VAC-024','ET-024','Guardia de seguridad · 12x12','Cuauhtémoc, CDMX'),
 ('SPCE-VAC-028','ET-028','Guardia de seguridad · 12x12','Cuauhtémoc, CDMX'),
 ('SPCE-VAC-032','ET-032','Guardia de seguridad · 12x12','Cuauhtémoc, CDMX'),
 ('SPCE-VAC-037','ET-037','Guardia de seguridad · 24x24','Tlalpan, CDMX'),
 ('SPCE-VAC-038','ET-038','Supervisor nocturno · L-S 12 h','Poniente, CDMX'),
 ('SPCE-VAC-039','ET-039','Monitorista · 24x24','Santa Fe, CDMX'),
 ('SPCE-VAC-040','ET-040','Monitorista · 12x12','Santa Fe, CDMX'),
 ('SPCE-VAC-041','ET-041','Guardia de seguridad · 24x24','Magdalena Contreras, CDMX'),
 ('SPCE-VAC-045','ET-045','Guardia de seguridad · 24x24','Benito Juárez, CDMX'),
 ('SPCE-VAC-047','ET-047','Guardia de seguridad · 12x24','Lomas de Chapultepec, CDMX'),
 ('SPCE-VAC-048','ET-048','Guardia de seguridad · 12x12','Azcapotzalco, CDMX'),
 ('SPCE-VAC-049','ET-049','Guardia de seguridad · 12x12','Tultitlán, Estado de México'),
 ('SPCE-VAC-050','ET-050','Guardia de seguridad · 24x24','Tepotzotlán, Estado de México'),
 ('SPCE-VAC-051','ET-051','Guardia de seguridad · 12x12 nocturno','Azcapotzalco, CDMX'),
 ('SPCE-VAC-052','ET-052','Guardia de seguridad · 12x12','Cuautitlán Izcalli, Estado de México'),
 ('SPCE-VAC-053','ET-053','Guardia de seguridad · 24x24','Cuauhtémoc, CDMX'),
 ('SPCE-VAC-054','ET-054','Guardia de seguridad · 24x24','Cuautitlán Izcalli, Estado de México'),
 ('SPCE-VAC-055','ET-055','Guardia de seguridad · 24x24','Álvaro Obregón, CDMX'),
 ('SPCE-VAC-056','ET-056','Guardia de seguridad · 12x12','Benito Juárez, CDMX'),
 ('SPCE-VAC-057','ET-057','Guardia de seguridad · 24x24','Tlalnepantla, Estado de México'),
 ('SPCE-VAC-058','ET-058','Guardia de seguridad · L-S 7–19','Venustiano Carranza, CDMX'),
 ('SPCE-VAC-067','ET-067','Operador de quinta rueda','Tultitlán, Cuautitlán y Azcapotzalco')
), exact as materialized (
 select v.id,v.code,v.target,v.title,v.location
 from public.cl360_saas_vacancies v
 join public.cl360_saas_vacancy_recruiters r on (r.workspace_id,r.vacancy_id)=(v.workspace_id,v.id)
 join public.cl360_saas_workspaces s on s.workspace_id=v.workspace_id
 join public.cl360_saas_memberships m on (m.workspace_id,m.user_id)=(r.workspace_id,r.user_id)
 join public.workspace_members wm on (wm.workspace_id,wm.user_id)=(r.workspace_id,r.user_id)
 join public.cl360_saas_trial_access t on (t.workspace_id,t.user_id)=(r.workspace_id,r.user_id)
 join public.workspaces w on w.id=v.workspace_id
 join public.organizations o on o.id=w.organization_id
 where w.slug='cl360-trial' and w.status='inactive' and w.workspace_type='client'
 and o.status='active' and s.status='active' and m.role='recruiter' and m.status='active'
 and wm.role='viewer' and wm.status='inactive' and t.revoked_at is null
 and cl360_saas_private.eterni_internal_grant(t.workspace_id,t.user_id,t.internal_granted_at,statement_timestamp())
 and v.status='active' and r.active and v.target>0
)
select coalesce(jsonb_agg(jsonb_build_object('ref',a.ref,'openings',v.target,
 'contact_ready',exists(select 1 from public.messenger_channel_configs c where c.page_id='1265671229952551' and c.status='connected')) order by a.ref),'[]'::jsonb)
from approved a join exact v on a.code=v.code and a.title=v.title and a.location=v.location;
$$;
revoke all on function public.cl360_eterni_freelance_public_listings() from public,anon,authenticated,service_role;
grant execute on function public.cl360_eterni_freelance_public_listings() to anon,authenticated;
commit;
