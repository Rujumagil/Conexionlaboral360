create table conversations(id uuid primary key default gen_random_uuid(),workspace_id uuid,contact_id uuid,channel text,external_conversation_id text,status text,subject text,unread_count int,last_message_preview text,last_message_at timestamptz,metadata jsonb,assigned_user_id uuid,updated_at timestamptz);
-- Local synthetic auth and tables. The integration loads CL360's actual RPCs.
create role anon;
create role authenticated;
create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create table workspaces(id uuid primary key,status text);
create table workspace_members(workspace_id uuid,user_id uuid,role text,status text);
create table profiles(id uuid primary key);
create table cl360_jobs(workspace_id uuid,slug text,area text,status text);
create table cl360_candidates(id uuid primary key default gen_random_uuid(),workspace_id uuid,full_name text,phone text,job_slug text,area text,experience text,source text,screening_data jsonb,stage text,assigned_user_id uuid,consent_at timestamptz,last_contact_at timestamptz,updated_at timestamptz,next_followup_at timestamptz);
create table cl360_messenger_candidate_links(conversation_id uuid primary key,workspace_id uuid,candidate_id uuid,linked_by uuid);
create table cl360_followups(id uuid primary key default gen_random_uuid(),workspace_id uuid,candidate_id uuid,assigned_user_id uuid,created_by uuid,title text,status text,due_at timestamptz,created_at timestamptz default now(),updated_at timestamptz);
create table cl360_events(workspace_id uuid,candidate_id uuid,kind text,origin text,actor_user_id uuid,note text);
-- Existing CL360 stage function, from a read-only schema snapshot.
CREATE OR REPLACE FUNCTION public.cl360_set_stage(p_candidate uuid, p_stage text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_old text; v_ws uuid := 'c7ab2a78-08e0-4a29-8a3b-fadaf244002f'::uuid;
begin
 if p_stage not in ('new','contacted','screening','interview','qualified','hired','rejected','archived') then raise exception 'invalid_stage'; end if;
 select stage into v_old from public.cl360_candidates where id=p_candidate and workspace_id=v_ws for update;
 if v_old is null then raise exception 'candidate_not_found'; end if;
 if v_old=p_stage then return; end if;
 update public.cl360_candidates set stage=p_stage, updated_at=now() where id=p_candidate and workspace_id=v_ws;
 insert into public.cl360_events(workspace_id,candidate_id,kind,origin,actor_user_id,note)
 values(v_ws,p_candidate,'note','human',auth.uid(),'Etapa actualizada: '||v_old||' → '||p_stage);
end $function$;
