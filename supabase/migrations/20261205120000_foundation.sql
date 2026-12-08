-- CargoFlow Ghana — Phase 0 foundation migration
--
-- Establishes the private `app` schema that will hold security-definer helpers
-- (tenant membership checks, role checks, audit triggers) used by RLS policies
-- from Phase 1 onwards. Helpers live outside `public` so they are NOT exposed
-- through the Supabase Data API.

create schema if not exists app;

comment on schema app is
  'CargoFlow private schema: RLS helper functions, triggers and internal utilities. Not exposed via the Data API.';

revoke all on schema app from public;
revoke all on schema app from anon;
grant usage on schema app to authenticated, service_role;

-- Case-insensitive text for emails, codes and reference numbers.
create extension if not exists citext with schema extensions;

-- Generic trigger to maintain `updated_at` columns.
create or replace function app.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

comment on function app.set_updated_at() is
  'BEFORE UPDATE trigger: stamps updated_at with the current transaction time.';

revoke all on function app.set_updated_at() from public, anon;
