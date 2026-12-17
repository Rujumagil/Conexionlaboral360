-- Local QA only: nothing from a hosted Supabase project.
\set ON_ERROR_STOP on
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create role authenticator login noinherit password 'local_fixture_only';
grant anon,authenticated,service_role to authenticator;
create schema auth;
