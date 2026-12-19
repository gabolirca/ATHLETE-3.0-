-- =================================================================================
-- MUNDO FIT · Sedes, membresías y socios (R1, R2, R4, R7, R12, R13)
-- =================================================================================
--   1. Sedes (horario e Instagram por sede), membresías (precios; Gold = todas las sedes) y datos del gimnasio
--      (nutriólogo y WhatsApp). Todo en tablas: un cambio de horario o precio NO requiere publicar otra versión.
--   2. Socio: su sede, su membresía, vigencia y si tiene la versión completa de la app (se activa en recepción).
--   3. Rol 'staff' (recepción): busca socios por correo y registra su membresía.
--   4. RPC: gym_info() para cualquier socio con sesión; staff_find_member / staff_set_member para recepción.
--   Tablas en athlete3_private con RLS forzado y sin políticas: solo se leen/escriben por las funciones de abajo.
--   Aditiva. Cierre de privilegios y verificación al final (copia de 0900).
-- =================================================================================

alter table athlete3_private.user_roles drop constraint user_roles_role_check;
alter table athlete3_private.user_roles add constraint user_roles_role_check check (role in ('admin', 'nutritionist', 'coach', 'staff'));

create table athlete3_private.gym_branches (
  slug text primary key check (slug ~ '^[a-z0-9-]{2,40}$'),
  name text not null check (char_length(name) between 2 and 80),
  instagram_url text check (instagram_url is null or instagram_url ~ '^https://(www\.)?instagram\.com/[A-Za-z0-9_.]+/?$'),
  address text,
  -- { "weekdays": {"open":"05:00","close":"23:00"}, "saturday": {...}, "sunday": {...} }; un día sin clave = cerrado.
  hours jsonb not null default '{}'::jsonb,
  position integer not null default 0,
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

create table athlete3_private.gym_plans (
  slug text primary key check (slug ~ '^[a-z0-9-]{2,40}$'),
  name text not null check (char_length(name) between 2 and 80),
  kind text not null default 'membership' check (kind in ('membership', 'fee')),
  price_mxn numeric(10,2) not null check (price_mxn >= 0),
  all_branches boolean not null default false,
  note text,
  position integer not null default 0,
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

create table athlete3_private.gym_settings (
  id boolean primary key default true check (id),
  nutritionist_name text,
  whatsapp text check (whatsapp is null or whatsapp ~ '^[0-9]{10,15}$'),
  updated_at timestamptz not null default now()
);

create table athlete3_private.gym_members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  branch_slug text references athlete3_private.gym_branches (slug),
  plan_slug text references athlete3_private.gym_plans (slug),
  valid_until date,
  app_full boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);

do $$
declare t text;
begin
  foreach t in array array['gym_branches', 'gym_plans', 'gym_settings', 'gym_members'] loop
    execute format('alter table athlete3_private.%I enable row level security', t);
    execute format('alter table athlete3_private.%I force row level security', t);
    execute format('grant all on athlete3_private.%I to service_role', t);
  end loop;
end $$;

-- Datos de Mundo Fit (15-nov-2026). Se pueden cambiar con SQL sin tocar la app.
insert into athlete3_private.gym_branches (slug, name, instagram_url, hours, position) values
  ('centro', 'Mundo Fit Centro', 'https://www.instagram.com/mundo_fit_centro',
   '{"weekdays":{"open":"05:00","close":"23:00"},"saturday":{"open":"06:00","close":"18:00"},"sunday":{"open":"08:00","close":"16:00"}}', 1),
  ('punta-norte', 'Mundo Fit Punta Norte', 'https://www.instagram.com/mundo_fit_pn',
   '{"weekdays":{"open":"05:00","close":"23:00"},"saturday":{"open":"06:00","close":"18:00"},"sunday":{"open":"08:00","close":"16:00"}}', 2),
  ('calzada', 'Mundo Fit Calzada', 'https://www.instagram.com/mundofittulancingo',
   '{"weekdays":{"open":"05:00","close":"23:00"},"saturday":{"open":"06:00","close":"18:00"},"sunday":{"open":"08:00","close":"16:00"}}', 3);

insert into athlete3_private.gym_plans (slug, name, kind, price_mxn, all_branches, note, position) values
  ('individual', 'Individual', 'membership', 460, false, null, 1),
  ('pareja', 'Pareja', 'membership', 849, false, null, 2),
  ('estudiante', 'Estudiantes', 'membership', 420, false, null, 3),
  ('grupo', 'Grupo de 4 o más', 'membership', 420, false, null, 4),
  ('gold', 'Gold', 'membership', 860, true, 'Acceso a todas las sucursales', 5),
  ('inscripcion', 'Inscripción', 'fee', 160, false, 'Pago único', 6);

insert into athlete3_private.gym_settings (nutritionist_name, whatsapp) values ('Lic. Carlos Rodriguez', '527751083972');

-- ---------------------------------------------------------------------------------
-- Funciones
-- ---------------------------------------------------------------------------------
create function athlete3_private.require_staff()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  v_uid uuid := athlete3_private.require_user_id();
begin
  if not (athlete3_private.has_role(v_uid, 'staff') or athlete3_private.has_role(v_uid, 'admin')) then
    raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN', detail = 'se requiere el rol de recepción';
  end if;
  return v_uid;
end;
$$;

create function athlete3_private.member_json(p_uid uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'branchSlug', m.branch_slug, 'planSlug', m.plan_slug, 'validUntil', m.valid_until,
    'active', m.valid_until is not null and m.valid_until >= (now() at time zone 'America/Mexico_City')::date,
    'appFull', m.app_full and m.valid_until is not null and m.valid_until >= (now() at time zone 'America/Mexico_City')::date,
    'allBranches', coalesce(p.all_branches, false))
  from athlete3_private.gym_members m left join athlete3_private.gym_plans p on p.slug = m.plan_slug
  where m.user_id = p_uid
$$;

-- Información del gimnasio + la membresía de quien pregunta. Cualquier socio con sesión.
create function athlete3.gym_info()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := athlete3_private.require_user_id();
begin
  return jsonb_build_object(
    'branches', coalesce((select jsonb_agg(jsonb_build_object('slug', b.slug, 'name', b.name, 'instagramUrl', b.instagram_url,
        'address', b.address, 'hours', b.hours) order by b.position, b.name)
      from athlete3_private.gym_branches b where b.active), '[]'::jsonb),
    'plans', coalesce((select jsonb_agg(jsonb_build_object('slug', p.slug, 'name', p.name, 'kind', p.kind, 'priceMxn', p.price_mxn,
        'allBranches', p.all_branches, 'note', p.note) order by p.position, p.name)
      from athlete3_private.gym_plans p where p.active), '[]'::jsonb),
    'nutritionist', (select jsonb_build_object('name', s.nutritionist_name, 'whatsapp', s.whatsapp) from athlete3_private.gym_settings s),
    'me', athlete3_private.member_json(v_uid),
    'isStaff', athlete3_private.has_role(v_uid, 'staff') or athlete3_private.has_role(v_uid, 'admin'));
end;
$$;

-- Recepción: busca un socio por su correo exacto (no lista usuarios).
create function athlete3.staff_find_member(p_email text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_staff uuid := athlete3_private.require_staff();
  v_id uuid;
begin
  if p_email is null or char_length(btrim(p_email)) not between 5 and 254 then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'correo no válido';
  end if;
  select u.id into v_id from auth.users u where lower(u.email) = lower(btrim(p_email));
  if v_id is null then
    raise exception using errcode = 'P0002', message = 'ATHLETE:NOT_FOUND';
  end if;
  return jsonb_build_object('userId', v_id, 'name', athlete3_private.display_name_of(v_id), 'email', lower(btrim(p_email)),
    'membership', athlete3_private.member_json(v_id));
end;
$$;

-- Recepción: registra o renueva la membresía y activa/desactiva la versión completa de la app.
create function athlete3.staff_set_member(p_user_id uuid, p_branch_slug text, p_plan_slug text, p_valid_until date, p_app_full boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_staff uuid := athlete3_private.require_staff();
begin
  if not exists (select 1 from auth.users u where u.id = p_user_id) then
    raise exception using errcode = 'P0002', message = 'ATHLETE:NOT_FOUND';
  end if;
  if not exists (select 1 from athlete3_private.gym_branches b where b.slug = p_branch_slug and b.active)
     or not exists (select 1 from athlete3_private.gym_plans p where p.slug = p_plan_slug and p.active and p.kind = 'membership')
     or p_valid_until is null or p_valid_until > current_date + 800 then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'sede, membresía o vigencia no válidas';
  end if;
  insert into athlete3_private.gym_members (user_id, branch_slug, plan_slug, valid_until, app_full, updated_by)
  values (p_user_id, p_branch_slug, p_plan_slug, p_valid_until, coalesce(p_app_full, false), v_staff)
  on conflict (user_id) do update set branch_slug = excluded.branch_slug, plan_slug = excluded.plan_slug,
    valid_until = excluded.valid_until, app_full = excluded.app_full, updated_at = now(), updated_by = excluded.updated_by;
  return athlete3_private.member_json(p_user_id);
end;
$$;

grant execute on function athlete3_private.require_staff() to authenticated, service_role;
grant execute on function athlete3_private.member_json(uuid) to service_role;
grant execute on function athlete3.gym_info() to authenticated;
grant execute on function athlete3.staff_find_member(text) to authenticated;
grant execute on function athlete3.staff_set_member(uuid, text, text, date, boolean) to authenticated;

-- ---------------------------------------------------------------------------------
-- Cierre de privilegios y verificación (copia de 0900)
-- ---------------------------------------------------------------------------------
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
