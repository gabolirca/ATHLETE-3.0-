-- =====================================================================================
-- BORRADOR (NO APLICAR AÚN) · Esqueleto multi-gimnasio sobre el esquema de Mundo Fit.
--
-- Idea: una sola base. ATHLETE es la app principal; cada gimnasio asociado (Mundo Fit, Power Strength, Power Milk…)
-- es un registro en athlete3.gyms y TODO lo suyo (sedes, membresías, socios, equipo, rutinas, retos, citas, vínculos
-- con coach/nutriólogo, archivos, estadísticas) lleva gym_id. Los datos personales del usuario (entrenos, nutrición,
-- cuerpo, ficha de salud) siguen siendo del usuario (user_id) y NO llevan gym_id: el gym solo ve lo que el socio
-- comparte con su coach o nutriólogo de ese mismo gym.
--
-- Aislamiento (la regla de oro): ninguna persona de un gym puede leer o escribir nada de otro gym.
--   1. Las tablas del gym viven en athlete3_private, con RLS forzado y SIN políticas: nadie las lee directo.
--   2. Solo se tocan con funciones RPC que reciben p_gym_id y lo validan con require_gym_role()/require_gym_member().
--   3. Las llaves foráneas entre tablas del gym son compuestas (gym_id, …): una sede o membresía de otro gym
--      no se puede referenciar ni por error.
--   4. Al final, un chequeo falla si alguna tabla del gym no tiene gym_id NOT NULL.
--   5. Pruebas automáticas con dos gyms (0001_isolation_test.sql).
--
-- Fases:
--   Fase 1 (este archivo): gyms, equipo por gym, gym_id en todas las tablas del gym, llaves compuestas y ayudantes.
--   Fase 2 (siguiente): reescribir las ~80 RPC de Mundo Fit para recibir p_gym_id (lista en README.md).
--   Fase 3: panel por gym (cada gym entra a su panel) y la app con "gym activo".
-- =====================================================================================

-- ---------- 1. Gimnasios ----------
create table athlete3.gyms (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,40}$'),
  name text not null check (char_length(btrim(name)) between 2 and 80),
  -- Marca del gym como datos (no código): logo, colores, frase, Instagram, publicidad.
  brand jsonb not null default '{}'::jsonb check (jsonb_typeof(brand) = 'object'),
  -- Aviso de privacidad propio del gym (el gym es responsable de los datos de sus socios; LIRCA es encargado).
  privacy_url text check (privacy_url is null or privacy_url ~ '^https://'),
  status text not null default 'active' check (status in ('active', 'paused', 'closed')),
  created_at timestamptz not null default now()
);
alter table athlete3.gyms enable row level security;
alter table athlete3.gyms force row level security;
-- Los datos públicos de un gym (nombre, marca) los puede ver cualquiera con sesión (para "unirme a un gym").
create policy gyms_select on athlete3.gyms for select to authenticated using (status = 'active');
grant select on athlete3.gyms to authenticated;
grant all on athlete3.gyms to service_role;

-- Mundo Fit es el primer gym: todo lo que ya existe se le asigna.
insert into athlete3.gyms (slug, name, privacy_url, brand)
values ('mundo-fit', 'Mundo Fit', 'https://mundofit.lirca.com.mx/admin/privacidad/', '{"phrase":"Acercamos el fitness a más personas."}');

create function athlete3_private.mundo_fit_id()
returns uuid language sql stable set search_path = '' as $$ select id from athlete3.gyms where slug = 'mundo-fit' $$;

-- ---------- 2. Equipo por gym (reemplaza los roles globales del gym) ----------
-- Roles de plataforma (siguen en user_roles): 'admin' (LIRCA) y 'editor' (biblioteca ATHLETE).
-- Roles del gym (aquí, por gym): owner, staff (recepción), coach, nutritionist.
create table athlete3_private.gym_staff (
  gym_id uuid not null references athlete3.gyms (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'staff', 'coach', 'nutritionist')),
  granted_at timestamptz not null default now(),
  granted_by uuid references auth.users (id) on delete set null,
  primary key (gym_id, user_id, role)
);
create index gym_staff_user_idx on athlete3_private.gym_staff (user_id);
alter table athlete3_private.gym_staff enable row level security;
alter table athlete3_private.gym_staff force row level security;
grant all on athlete3_private.gym_staff to service_role;

insert into athlete3_private.gym_staff (gym_id, user_id, role, granted_at, granted_by)
select athlete3_private.mundo_fit_id(), r.user_id, r.role, r.granted_at, r.granted_by
from athlete3_private.user_roles r where r.role in ('owner', 'staff', 'coach', 'nutritionist');
-- (Fase 2: cuando las RPC ya usen gym_staff, se borran esos roles de user_roles.)

-- ---------- 3. gym_id en todas las tablas del gym ----------
-- Se agrega con Mundo Fit como valor inicial para lo que ya existe y luego se quita el valor por defecto:
-- desde aquí, cada fila nueva DEBE decir de qué gym es.
do $$
declare
  t text;
  mf uuid := athlete3_private.mundo_fit_id();
begin
  foreach t in array array[
    'gym_branches', 'gym_plans', 'gym_settings', 'gym_members', 'gym_challenges', 'gym_routines',
    'coach_templates', 'appointments', 'pro_availability', 'nutrition_plan_files', 'pro_links', 'pro_invites',
    'stats_cache', 'notice_log'
  ] loop
    execute format('alter table athlete3_private.%I add column gym_id uuid references athlete3.gyms (id) on delete cascade', t);
    execute format('update athlete3_private.%I set gym_id = %L', t, mf);
    execute format('alter table athlete3_private.%I alter column gym_id set not null', t);
    execute format('create index %I on athlete3_private.%I (gym_id)', t || '_gym_idx', t);
  end loop;
end $$;

-- ---------- 4. Llaves por gym (compuestas) ----------
-- Primero se quitan las llaves foráneas que apuntan a sedes y membresías por su slug global.
do $$
declare r record;
begin
  for r in
    select c.conname, c.conrelid::regclass as tbl from pg_constraint c
    where c.contype = 'f' and c.confrelid in ('athlete3_private.gym_branches'::regclass, 'athlete3_private.gym_plans'::regclass)
  loop
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
  end loop;
end $$;

-- Sedes y membresías: el slug es único dentro del gym ("centro" puede existir en dos gyms).
alter table athlete3_private.gym_branches drop constraint gym_branches_pkey, add primary key (gym_id, slug);
alter table athlete3_private.gym_plans drop constraint gym_plans_pkey, add primary key (gym_id, slug);
-- Ajustes: una fila por gym (antes era una sola fila con id = true).
alter table athlete3_private.gym_settings drop constraint gym_settings_pkey;
alter table athlete3_private.gym_settings drop column id;
alter table athlete3_private.gym_settings add primary key (gym_id);
-- Socio: una membresía por gym (la misma persona puede ser socia de dos gyms).
alter table athlete3_private.gym_members drop constraint gym_members_pkey, add primary key (gym_id, user_id);
-- Retos: uno por mes y por gym.
alter table athlete3_private.gym_challenges drop constraint gym_challenges_pkey, add primary key (gym_id, month);
-- Estadísticas en caché: la llave es por gym.
alter table athlete3_private.stats_cache drop constraint stats_cache_pkey, add primary key (gym_id, key);

-- Referencias compuestas: la sede y la membresía tienen que ser del MISMO gym que la fila.
alter table athlete3_private.gym_members
  add constraint gym_members_branch_fk foreign key (gym_id, branch_slug) references athlete3_private.gym_branches (gym_id, slug),
  add constraint gym_members_plan_fk foreign key (gym_id, plan_slug) references athlete3_private.gym_plans (gym_id, slug);
alter table athlete3_private.appointments
  add constraint appointments_branch_fk foreign key (gym_id, branch_slug) references athlete3_private.gym_branches (gym_id, slug) on delete set null (branch_slug);
alter table athlete3_private.pro_availability
  add constraint pro_availability_branch_fk foreign key (gym_id, branch_slug) references athlete3_private.gym_branches (gym_id, slug) on delete set null (branch_slug);

-- Vínculo con coach/nutriólogo: uno activo por cliente y alcance DENTRO de cada gym.
drop index athlete3_private.pro_links_one_active_per_client_scope;
create unique index pro_links_one_active_per_client_scope on athlete3_private.pro_links (gym_id, client_id, scope) where ended_at is null;

-- ---------- 5. Ayudantes para las RPC (Fase 2) ----------
-- Rol de alguien en un gym ('owner' > 'staff' > 'coach' > 'nutritionist'), o null.
create function athlete3_private.gym_roles(p_gym uuid, p_uid uuid)
returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(s.role order by s.role), '{}') from athlete3_private.gym_staff s
  where s.gym_id = p_gym and s.user_id = p_uid;
$$;

-- Falla si el usuario con sesión no tiene alguno de esos roles en ESE gym.
create function athlete3_private.require_gym_role(p_gym uuid, p_roles text[])
returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := athlete3_private.require_user_id();
begin
  if p_gym is null or not (athlete3_private.gym_roles(p_gym, v_uid) && p_roles) then
    raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN', detail = 'sin rol en este gimnasio';
  end if;
  return v_uid;
end;
$$;

-- Falla si el usuario con sesión no es socio (ni equipo) de ESE gym.
create function athlete3_private.require_gym_member(p_gym uuid)
returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := athlete3_private.require_user_id();
begin
  if p_gym is null or not (
    exists (select 1 from athlete3_private.gym_members m where m.gym_id = p_gym and m.user_id = v_uid)
    or exists (select 1 from athlete3_private.gym_staff s where s.gym_id = p_gym and s.user_id = v_uid)
  ) then
    raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN', detail = 'no perteneces a este gimnasio';
  end if;
  return v_uid;
end;
$$;

-- Mis gimnasios (para el selector de "gym activo" en la app y en el panel).
create function athlete3.my_gyms()
returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', g.id, 'slug', g.slug, 'name', g.name, 'brand', g.brand,
    'roles', athlete3_private.gym_roles(g.id, auth.uid()),
    'member', exists (select 1 from athlete3_private.gym_members m where m.gym_id = g.id and m.user_id = auth.uid())
  ) order by g.name), '[]'::jsonb)
  from athlete3.gyms g
  where g.status = 'active' and (
    exists (select 1 from athlete3_private.gym_members m where m.gym_id = g.id and m.user_id = auth.uid())
    or exists (select 1 from athlete3_private.gym_staff s where s.gym_id = g.id and s.user_id = auth.uid()));
$$;

-- Alta de un gym nuevo (solo LIRCA = 'admin' de plataforma). Crea el gym y su dueño.
create function athlete3.platform_create_gym(p_slug text, p_name text, p_owner_email text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_gym uuid; v_owner uuid;
begin
  if not athlete3_private.has_role(athlete3_private.require_user_id(), 'admin') then
    raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN';
  end if;
  select u.id into v_owner from auth.users u where lower(u.email) = lower(btrim(p_owner_email));
  if v_owner is null then raise exception using errcode = 'P0002', message = 'ATHLETE:USER_NOT_FOUND'; end if;
  insert into athlete3.gyms (slug, name) values (p_slug, p_name) returning id into v_gym;
  insert into athlete3_private.gym_settings (gym_id) values (v_gym);
  insert into athlete3_private.gym_staff (gym_id, user_id, role, granted_by) values (v_gym, v_owner, 'owner', auth.uid());
  return v_gym;
end;
$$;

revoke all on function athlete3_private.mundo_fit_id() from public, anon, authenticated;
revoke all on function athlete3_private.gym_roles(uuid, uuid) from public, anon, authenticated;
revoke all on function athlete3_private.require_gym_role(uuid, text[]) from public, anon, authenticated;
revoke all on function athlete3_private.require_gym_member(uuid) from public, anon, authenticated;
revoke all on function athlete3.my_gyms() from public, anon;
revoke all on function athlete3.platform_create_gym(text, text, text) from public, anon;
grant execute on function athlete3.my_gyms() to authenticated;
grant execute on function athlete3.platform_create_gym(text, text, text) to authenticated;

-- ---------- 6. Chequeo: ninguna tabla del gym sin gym_id ----------
do $$
declare t text;
begin
  foreach t in array array[
    'gym_branches', 'gym_plans', 'gym_settings', 'gym_members', 'gym_challenges', 'gym_routines', 'gym_staff',
    'coach_templates', 'appointments', 'pro_availability', 'nutrition_plan_files', 'pro_links', 'pro_invites',
    'stats_cache', 'notice_log'
  ] loop
    if not exists (
      select 1 from information_schema.columns
      where table_schema = 'athlete3_private' and table_name = t and column_name = 'gym_id' and is_nullable = 'NO'
    ) then
      raise exception 'Tabla del gym sin gym_id obligatorio: %', t;
    end if;
  end loop;
end $$;
