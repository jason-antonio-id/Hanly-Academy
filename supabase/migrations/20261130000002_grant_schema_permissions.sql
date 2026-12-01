-- Grant explicit PostgreSQL schema, table, sequence, and function privileges
-- so Supabase PostgREST roles (service_role / authenticated / anon) can reach
-- tables governed by RLS policies.

grant usage on schema public to anon, authenticated, service_role;

-- Service role (server-side Vercel API routes)
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant all on all routines in schema public to service_role;

-- Authenticated users (strictly constrained by RLS policies on every table)
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all routines in schema public to authenticated;

-- Anonymous users: certificate verification RPC only (no direct table access)
grant execute on function public.verify_certificate(text) to anon;

-- Keep future tables/functions accessible to service_role & authenticated (under RLS)
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant all on routines to service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
alter default privileges in schema public grant execute on routines to authenticated;

notify pgrst, 'reload schema';
