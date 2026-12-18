-- =====================================================================================
-- ATHLETE 3.0 — Privacidad: borrar mi cuenta, consentimiento del aviso (datos de salud) y solicitud de borrado.
-- Adaptado de Mundo Fit (20261128000200 + 20261203000300) para ATHLETE: sin gimnasio, sin archivos en Storage.
--
-- 1. athlete3.delete_my_account(): borra al usuario de auth.users; todo lo suyo cae en cascada. Lo que escribió en la
--    biblioteca del panel (rutinas/programas) se queda, sin autor. El dueño del panel ('admin') no se borra con un
--    toque: pide el borrado (deletion_requests) y lo atiende LIRCA.
-- 2. privacy_consents: qué versión del aviso aceptó y cuándo, con consentimiento expreso de datos de salud
--    (LFPDPPP, art. 8). La app pide aceptar otra vez si cambia la versión.
-- =====================================================================================

-- La biblioteca no debe impedir que un coach borre su cuenta.
alter table athlete3.library_routines alter column created_by drop not null;
alter table athlete3.library_programs alter column created_by drop not null;
alter table athlete3.library_routines drop constraint library_routines_created_by_fkey,
  add constraint library_routines_created_by_fkey foreign key (created_by) references auth.users (id) on delete set null;
alter table athlete3.library_routines drop constraint library_routines_updated_by_fkey,
  add constraint library_routines_updated_by_fkey foreign key (updated_by) references auth.users (id) on delete set null;
alter table athlete3.library_programs drop constraint library_programs_created_by_fkey,
  add constraint library_programs_created_by_fkey foreign key (created_by) references auth.users (id) on delete set null;
alter table athlete3.library_programs drop constraint library_programs_updated_by_fkey,
  add constraint library_programs_updated_by_fkey foreign key (updated_by) references auth.users (id) on delete set null;

-- El sello de autor no debe revertir el "set null" cuando se borra la cuenta del autor (acción de la llave foránea:
-- corre dentro de otro disparador, así que pg_trigger_depth() > 1).
create or replace function athlete3_private.tg_library_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and pg_trigger_depth() > 1 then return new; end if;
  new.updated_at := now();
  new.updated_by := auth.uid();
  if tg_op = 'UPDATE' then
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  if new.status = 'published' and (tg_op = 'INSERT' or old.status <> 'published') then new.published_at := now(); end if;
  return new;
end;
$$;

create function athlete3.delete_my_account()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN', detail = 'sin sesión'; end if;
  if athlete3_private.has_role(v_uid, 'admin') then
    raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN', detail = 'la cuenta del dueño no se borra desde la app';
  end if;
  perform athlete3_private.consume_rate_limit('delete_account', 5, 3600);
  delete from auth.users where id = v_uid;
  return jsonb_build_object('ok', true);
end;
$$;

create table athlete3_private.deletion_requests (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text,
  requested_at timestamptz not null default now()
);
alter table athlete3_private.deletion_requests enable row level security;
alter table athlete3_private.deletion_requests force row level security;
grant all on athlete3_private.deletion_requests to service_role;

create function athlete3.request_account_deletion()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_at timestamptz;
begin
  if v_uid is null then raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN', detail = 'sin sesión'; end if;
  perform athlete3_private.consume_rate_limit('request_deletion', 5, 3600);
  insert into athlete3_private.deletion_requests (user_id, email)
  values (v_uid, (select u.email from auth.users u where u.id = v_uid))
  on conflict (user_id) do update set requested_at = athlete3_private.deletion_requests.requested_at
  returning requested_at into v_at;
  return jsonb_build_object('requestedAt', v_at);
end;
$$;

create table athlete3_private.privacy_consents (
  user_id uuid not null references auth.users (id) on delete cascade,
  version text not null check (version ~ '^[a-z0-9-]{3,60}$'),
  health_data boolean not null,
  accepted_at timestamptz not null default now(),
  primary key (user_id, version)
);
alter table athlete3_private.privacy_consents enable row level security;
alter table athlete3_private.privacy_consents force row level security;
grant all on athlete3_private.privacy_consents to service_role;

create function athlete3.privacy_status(p_version text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('accepted', c.user_id is not null, 'acceptedAt', c.accepted_at)
  from (select 1) x left join athlete3_private.privacy_consents c on c.user_id = auth.uid() and c.version = p_version;
$$;

create function athlete3.accept_privacy(p_version text, p_health_data boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_at timestamptz;
begin
  if v_uid is null then raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN', detail = 'sin sesión'; end if;
  if p_version is null or p_version !~ '^[a-z0-9-]{3,60}$' then raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'versión inválida'; end if;
  if p_health_data is not true then raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'se necesita el consentimiento de datos de salud'; end if;
  insert into athlete3_private.privacy_consents (user_id, version, health_data) values (v_uid, p_version, true)
  on conflict (user_id, version) do update set health_data = true
  returning accepted_at into v_at;
  return jsonb_build_object('accepted', true, 'acceptedAt', v_at);
end;
$$;

-- Para que el servidor (no solo la app) exija el consentimiento antes de guardar datos de salud (ficha de salud).
create function athlete3_private.has_health_consent(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from athlete3_private.privacy_consents c where c.user_id = p_user and c.health_data);
$$;

revoke all on function athlete3.delete_my_account() from public, anon;
revoke all on function athlete3.request_account_deletion() from public, anon;
revoke all on function athlete3.privacy_status(text) from public, anon;
revoke all on function athlete3.accept_privacy(text, boolean) from public, anon;
revoke all on function athlete3_private.has_health_consent(uuid) from public, anon, authenticated;
grant execute on function athlete3.delete_my_account() to authenticated;
grant execute on function athlete3.request_account_deletion() to authenticated;
grant execute on function athlete3.privacy_status(text) to authenticated;
grant execute on function athlete3.accept_privacy(text, boolean) to authenticated;

-- ---------- Cierre de privilegios (se repite en cada lote) ----------
revoke execute on all functions in schema athlete3 from public, anon;
revoke execute on all functions in schema athlete3_private from public, anon;
revoke all on all tables in schema athlete3 from public, anon;
revoke all on all tables in schema athlete3_private from public, anon;
revoke all on all sequences in schema athlete3 from public, anon;
revoke all on all sequences in schema athlete3_private from public, anon;

do $$
declare
  r record;
begin
  -- 1) Toda tabla con RLS habilitado y forzado.
  for r in
    select n.nspname, c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('athlete3', 'athlete3_private') and c.relkind in ('r', 'p')
      and not (c.relrowsecurity and c.relforcerowsecurity)
  loop
    raise exception 'Tabla sin RLS forzado: %.%', r.nspname, r.relname;
  end loop;

  -- 2) Ninguna tabla accesible por anon.
  for r in
    select n.nspname, c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('athlete3', 'athlete3_private') and c.relkind in ('r', 'p', 'v', 'm')
      and (has_table_privilege('anon', c.oid, 'select, insert, update, delete, truncate, references, trigger'))
  loop
    raise exception 'Tabla accesible por anon: %.%', r.nspname, r.relname;
  end loop;

  -- 3) Ninguna función ejecutable por anon (cubre también PUBLIC).
  for r in
    select n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('athlete3', 'athlete3_private') and has_function_privilege('anon', p.oid, 'execute')
  loop
    raise exception 'Función ejecutable por anon: %.%', r.nspname, r.proname;
  end loop;

  -- 4) Ningún privilegio DELETE/TRUNCATE para authenticated (el borrado es lógico).
  for r in
    select n.nspname, c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('athlete3', 'athlete3_private') and c.relkind in ('r', 'p')
      and (has_table_privilege('authenticated', c.oid, 'delete') or has_table_privilege('authenticated', c.oid, 'truncate'))
  loop
    raise exception 'authenticated puede borrar físicamente: %.%', r.nspname, r.relname;
  end loop;

  -- 5) Toda función SECURITY DEFINER con search_path fijado.
  for r in
    select n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('athlete3', 'athlete3_private') and p.prosecdef
      and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) cfg where cfg like 'search_path=%')
  loop
    raise exception 'SECURITY DEFINER sin search_path: %.%', r.nspname, r.proname;
  end loop;

  -- 6) Nada nuevo en public creado por estas migraciones (heurística: objetos con prefijo athlete).
  for r in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname ilike 'athlete%'
  loop
    raise exception 'Objeto ATHLETE en public: %', r.relname;
  end loop;
end $$;
