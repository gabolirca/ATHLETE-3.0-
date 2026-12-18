-- =====================================================================================
-- ATHLETE multi-gimnasio · 1/3 Esquema (sobre las 42 migraciones de Mundo Fit).
-- Mundo Fit queda como un gym más (oculto en ATHLETE); todo lo que ya existe se le asigna.
-- Ver drafts/multi-gym/README.md. NO aplicar a producción sin las pruebas y el respaldo.
-- =====================================================================================

-- ---------- Gimnasios ----------
create table athlete3.gyms (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,40}$'),
  name text not null check (char_length(btrim(name)) between 2 and 80),
  brand jsonb not null default '{}'::jsonb check (jsonb_typeof(brand) = 'object'),
  privacy_url text check (privacy_url is null or privacy_url ~ '^https://'),
  city text check (city is null or char_length(city) <= 80),
  -- false = no aparece en la lista de gyms de ATHLETE (Mundo Fit vive en su propia app).
  listed_in_athlete boolean not null default true,
  -- Días que el socio sigue con lo del gym después de vencer su mensualidad.
  grace_days integer not null default 5 check (grace_days between 0 and 30),
  time_zone text not null default 'America/Mexico_City',
  status text not null default 'active' check (status in ('active', 'paused', 'closed')),
  created_at timestamptz not null default now()
);
alter table athlete3.gyms enable row level security;
alter table athlete3.gyms force row level security;
create policy gyms_select on athlete3.gyms for select to authenticated using (status = 'active' and listed_in_athlete);
grant select on athlete3.gyms to authenticated;
grant all on athlete3.gyms to service_role;

insert into athlete3.gyms (slug, name, privacy_url, city, listed_in_athlete, grace_days, brand)
values ('mundo-fit', 'Mundo Fit', 'https://mundofit.lirca.com.mx/admin/privacidad/', 'Tulancingo', false, 7,
        '{"phrase":"Acercamos el fitness a más personas."}');

create function athlete3_private.mundo_fit_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select id from athlete3.gyms where slug = 'mundo-fit'
$$;


-- ---------- Equipo por gym (y por sede) ----------
create table athlete3_private.gym_staff (
  gym_id uuid not null references athlete3.gyms (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'staff', 'coach', 'nutritionist')),
  -- null = todas las sedes del gym.
  branch_slug text,
  granted_at timestamptz not null default now(),
  granted_by uuid references auth.users (id) on delete set null,
  primary key (gym_id, user_id, role)
);
create index gym_staff_user_idx on athlete3_private.gym_staff (user_id);
insert into athlete3_private.gym_staff (gym_id, user_id, role, granted_at, granted_by)
select athlete3_private.mundo_fit_id(), r.user_id, r.role, r.granted_at, r.granted_by
from athlete3_private.user_roles r where r.role in ('owner', 'staff', 'coach', 'nutritionist');
delete from athlete3_private.user_roles where role in ('owner', 'staff', 'coach', 'nutritionist');
-- Roles de plataforma: admin (LIRCA) y editor (biblioteca de rutinas de ATHLETE). Los del gym viven en gym_staff.
alter table athlete3_private.user_roles drop constraint user_roles_role_check;
alter table athlete3_private.user_roles add constraint user_roles_role_check check (role in ('admin', 'editor', 'owner', 'staff', 'coach', 'nutritionist'));
-- Compatibilidad: si alguien (SQL manual de Mundo Fit) inserta un rol del gym en user_roles, se guarda en gym_staff
-- de Mundo Fit y no en user_roles.
create function athlete3_private.tg_user_roles_to_gym()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.role in ('owner', 'staff', 'coach', 'nutritionist') then
    insert into athlete3_private.gym_staff (gym_id, user_id, role, granted_at, granted_by)
    values ((select id from athlete3.gyms where slug = 'mundo-fit'), new.user_id, new.role, coalesce(new.granted_at, now()), new.granted_by)
    on conflict do nothing;
    return null;
  end if;
  return new;
end;
$$;
create trigger user_roles_to_gym before insert on athlete3_private.user_roles for each row execute function athlete3_private.tg_user_roles_to_gym();

-- ---------- Solicitudes "mi gym está asociado" (ATHLETE) ----------
create table athlete3_private.gym_join_requests (
  gym_id uuid not null references athlete3.gyms (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references auth.users (id) on delete set null,
  primary key (gym_id, user_id)
);

-- ---------- Historial al pasar de Mundo Fit a ATHLETE ----------
create table athlete3_private.history_choices (
  user_id uuid primary key references auth.users (id) on delete cascade,
  choice text not null check (choice in ('import', 'fresh')),
  -- 'fresh': ATHLETE muestra solo desde esta fecha (el historial anterior no se borra).
  start_date date,
  privacy_version text not null,
  chosen_at timestamptz not null default now()
);

-- ---------- gym_id en todas las tablas del gym ----------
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

-- El chat va por vínculo; el gym se toma del vínculo.
alter table athlete3.chat_messages add column gym_id uuid references athlete3.gyms (id) on delete cascade;
update athlete3.chat_messages c set gym_id = l.gym_id from athlete3_private.pro_links l where l.id = c.link_id;
alter table athlete3.chat_messages alter column gym_id set not null;
create index chat_messages_gym_idx on athlete3.chat_messages (gym_id);
create function athlete3_private.tg_chat_gym()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.gym_id := (select l.gym_id from athlete3_private.pro_links l where l.id = new.link_id);
  return new;
end;
$$;
create trigger chat_messages_gym before insert on athlete3.chat_messages for each row execute function athlete3_private.tg_chat_gym();

-- Vínculo coach/nutriólogo: ¿el profesional ve el historial anterior al vínculo?
alter table athlete3_private.pro_links add column share_prior_history boolean not null default false;
-- Los vínculos que ya existían en Mundo Fit conservan lo que veían.
update athlete3_private.pro_links set share_prior_history = true;

-- ---------- Contexto del gym de cada llamada ----------
-- Cada función del gym llama primero use_gym(p_gym_id). Guarda en la transacción la lista de gyms con los que puede
-- trabajar esa llamada; las reglas de las tablas del gym (parte 2) solo dejan ver filas de esos gyms.
-- Gyms del usuario (socio o equipo). Sin sesión: ninguno.
create function athlete3_private.user_gyms(p_uid uuid)
returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct g), '{}') from (
    select m.gym_id g from athlete3_private.gym_members m where m.user_id = p_uid
    union select s.gym_id from athlete3_private.gym_staff s where s.user_id = p_uid) x
$$;

-- Gyms de la llamada actual (lo que fijó use_gym; si nadie lo fijó, los del usuario).
create function athlete3_private.context_gyms()
returns uuid[] language plpgsql stable security definer set search_path = '' as $$
declare v text := nullif(current_setting('athlete3.gyms', true), '');
begin
  if v is not null then return string_to_array(v, ',')::uuid[]; end if;
  return athlete3_private.user_gyms(auth.uid());
end;
$$;

-- El gym de la llamada cuando es uno solo (para valores por defecto al insertar).
create function athlete3_private.current_gym()
returns uuid language sql stable security definer set search_path = '' as $$
  select case when cardinality(g) = 1 then g[1] end from (select athlete3_private.context_gyms() g) x
$$;

-- p_mode: 'member' = socio o equipo del gym; 'public' = además, cualquiera puede leer lo público de un gym listado.
-- Sin p_gym_id (app de Mundo Fit): los gyms del usuario; si no tiene, Mundo Fit (compatibilidad).
create function athlete3_private.use_gym(p_gym_id uuid, p_mode text default 'member')
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_gyms uuid[];
begin
  if p_gym_id is null then
    v_gyms := athlete3_private.user_gyms(v_uid);
    if cardinality(v_gyms) = 0 then v_gyms := array[athlete3_private.mundo_fit_id()]; end if;
  else
    if not (p_gym_id = any(athlete3_private.user_gyms(v_uid))
            or (p_mode = 'public' and exists (select 1 from athlete3.gyms g where g.id = p_gym_id and g.status = 'active' and g.listed_in_athlete))
            or exists (select 1 from athlete3_private.user_roles r where r.user_id = v_uid and r.role = 'admin')) then
      raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN', detail = 'no perteneces a este gimnasio';
    end if;
    v_gyms := array[p_gym_id];
  end if;
  perform set_config('athlete3.gyms', array_to_string(v_gyms, ','), true);
  return case when cardinality(v_gyms) = 1 then v_gyms[1] end;
end;
$$;

-- Fija un solo gym sin revisar al usuario (tareas del servidor: avisos diarios).
create function athlete3_private.set_gym_context(p_gym_id uuid)
returns void language sql volatile security definer set search_path = '' as $$
  select set_config('athlete3.gyms', coalesce(p_gym_id::text, ''), true)
$$;


-- Al insertar sin decir el gym: el de la llamada (si es uno solo). Por SQL directo, sin sesión ni contexto
-- (consola, tareas del servidor, pruebas de Mundo Fit), Mundo Fit, como antes. Con sesión y varios gyms: falla por NOT NULL.
create function athlete3_private.default_gym()
returns uuid language sql stable security definer set search_path = '' as $$
  select case when nullif(current_setting('athlete3.gyms', true), '') is null and auth.uid() is null
    then athlete3_private.mundo_fit_id() else athlete3_private.current_gym() end
$$;

do $$
declare t text;
begin
  foreach t in array array[
    'gym_branches', 'gym_plans', 'gym_settings', 'gym_members', 'gym_challenges', 'gym_routines', 'gym_staff',
    'coach_templates', 'appointments', 'pro_availability', 'nutrition_plan_files', 'pro_links', 'pro_invites',
    'stats_cache', 'notice_log'
  ] loop
    execute format('alter table athlete3_private.%I alter column gym_id set default athlete3_private.default_gym()', t);
  end loop;
end $$;

-- ---------- Llaves por gym ----------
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
alter table athlete3_private.gym_branches drop constraint gym_branches_pkey, add primary key (gym_id, slug);
alter table athlete3_private.gym_plans drop constraint gym_plans_pkey, add primary key (gym_id, slug);
alter table athlete3_private.gym_settings drop constraint gym_settings_pkey;
alter table athlete3_private.gym_settings drop column id;
alter table athlete3_private.gym_settings add primary key (gym_id);
alter table athlete3_private.gym_members drop constraint gym_members_pkey, add primary key (gym_id, user_id);
alter table athlete3_private.gym_challenges drop constraint gym_challenges_pkey, add primary key (gym_id, month);
alter table athlete3_private.stats_cache drop constraint stats_cache_pkey, add primary key (gym_id, key);
alter table athlete3_private.notice_log drop constraint notice_log_pkey, add primary key (gym_id, user_id, kind, ref_date);
alter table athlete3_private.gym_members
  add constraint gym_members_branch_fk foreign key (gym_id, branch_slug) references athlete3_private.gym_branches (gym_id, slug),
  add constraint gym_members_plan_fk foreign key (gym_id, plan_slug) references athlete3_private.gym_plans (gym_id, slug);
alter table athlete3_private.appointments
  add constraint appointments_branch_fk foreign key (gym_id, branch_slug) references athlete3_private.gym_branches (gym_id, slug) on delete set null (branch_slug);
alter table athlete3_private.pro_availability
  add constraint pro_availability_branch_fk foreign key (gym_id, branch_slug) references athlete3_private.gym_branches (gym_id, slug) on delete set null (branch_slug);
alter table athlete3_private.gym_staff
  add constraint gym_staff_branch_fk foreign key (gym_id, branch_slug) references athlete3_private.gym_branches (gym_id, slug) on delete set null (branch_slug);
drop index athlete3_private.pro_links_one_active_per_client_scope;
create unique index pro_links_one_active_per_client_scope on athlete3_private.pro_links (gym_id, client_id, scope) where ended_at is null;
