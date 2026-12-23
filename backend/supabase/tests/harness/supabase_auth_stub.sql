-- =====================================================================================
-- SOLO PARA PRUEBAS LOCALES EN POSTGRES "PELADO". NUNCA SE APLICA A SUPABASE.
--
-- Emula la parte mínima de Supabase de la que dependen las migraciones de athlete3:
-- roles (anon, authenticated, service_role, authenticator), esquema auth, auth.users
-- y las funciones auth.uid() / auth.role() / auth.jwt() con la misma semántica que
-- Supabase (leen los claims del JWT desde `request.jwt.claims`, que PostgREST fija
-- por transacción tras verificar la firma del token).
--
-- Con `supabase start` (Docker) estas piezas ya existen y este archivo no se usa.
-- =====================================================================================
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin noinherit bypassrls;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticator') then
    create role authenticator login noinherit;
  end if;
end $$;

grant anon, authenticated, service_role to authenticator;

create schema if not exists auth;
grant usage on schema auth to anon, authenticated, service_role;

create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  raw_user_meta_data jsonb,
  created_at timestamptz not null default now()
);

create or replace function auth.jwt() returns jsonb
language sql stable
as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')
  )::jsonb
$$;

create or replace function auth.uid() returns uuid
language sql stable
as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;

create or replace function auth.role() returns text
language sql stable
as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role')
  )::text
$$;

grant execute on function auth.uid(), auth.role(), auth.jwt() to anon, authenticated, service_role;

-- Columnas y tabla que usan el panel de LIRCA y las bajas (en Supabase ya existen).
alter table auth.users add column if not exists last_sign_in_at timestamptz, add column if not exists deleted_at timestamptz;
create table if not exists auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid, created_at timestamptz default now(), updated_at timestamptz default now(), refreshed_at timestamp);
