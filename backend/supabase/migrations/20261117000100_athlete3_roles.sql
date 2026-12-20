-- =====================================================================================
-- Mundo Fit · Roles administrados desde recepción
--   - Nuevo rol `owner` (dueño): tiene permisos de recepción y NADIE lo puede cambiar desde la app ni el panel
--     (solo se asigna por SQL al dar de alta el gimnasio).
--   - Recepción da o quita Coach y Nutriólogo. Solo el dueño (o admin) da o quita Recepción.
--   - La ficha y la lista de socios devuelven los roles; `staff_list_team` lista al equipo.
--   - pro_status agrega isOwner/isStaff para que la app cambie su Inicio en cuanto cambia el rol.
-- Aditiva: amplía el CHECK, reemplaza funciones (mismas firmas) y agrega dos nuevas. No borra datos.
-- =====================================================================================

alter table athlete3_private.user_roles drop constraint user_roles_role_check;
alter table athlete3_private.user_roles add constraint user_roles_role_check
  check (role in ('admin', 'nutritionist', 'coach', 'staff', 'owner'));

create function athlete3_private.roles_of(p_uid uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(r.role order by r.role), '[]'::jsonb) from athlete3_private.user_roles r where r.user_id = p_uid
$$;

create function athlete3_private.is_staff(p_uid uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (select 1 from athlete3_private.user_roles r where r.user_id = p_uid and r.role in ('staff', 'admin', 'owner'))
$$;

create or replace function athlete3_private.require_staff()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  v_uid uuid := athlete3_private.require_user_id();
begin
  if not athlete3_private.is_staff(v_uid) then
    raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN', detail = 'se requiere el rol de recepción';
  end if;
  return v_uid;
end;
$$;

create or replace function athlete3.gym_info()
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
        'address', b.address, 'hours', b.hours, 'photoUrl', b.photo_url, 'mapsUrl', b.maps_url) order by b.position, b.name)
      from athlete3_private.gym_branches b where b.active), '[]'::jsonb),
    'plans', coalesce((select jsonb_agg(jsonb_build_object('slug', p.slug, 'name', p.name, 'kind', p.kind, 'priceMxn', p.price_mxn,
        'allBranches', p.all_branches, 'note', p.note) order by p.position, p.name)
      from athlete3_private.gym_plans p where p.active), '[]'::jsonb),
    'nutritionist', (select jsonb_build_object('name', s.nutritionist_name, 'whatsapp', s.whatsapp) from athlete3_private.gym_settings s),
    'me', athlete3_private.member_json(v_uid),
    'isStaff', athlete3_private.is_staff(v_uid),
    'isOwner', athlete3_private.has_role(v_uid, 'owner'),
    'roles', athlete3_private.roles_of(v_uid));
end;
$$;

create or replace function athlete3.pro_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := athlete3_private.require_user_id();
  v_out jsonb := jsonb_build_object(
    'isNutritionist', athlete3_private.has_role(v_uid, 'nutritionist'),
    'isCoach', athlete3_private.has_role(v_uid, 'coach'),
    'isOwner', athlete3_private.has_role(v_uid, 'owner'),
    'isStaff', athlete3_private.is_staff(v_uid),
    'professional', null, 'coach', null);
  r record;
begin
  for r in select l.id, l.professional_id, l.created_at, l.scope from athlete3_private.pro_links l
           where l.client_id = v_uid and l.ended_at is null loop
    v_out := v_out || jsonb_build_object(case r.scope when 'nutrition' then 'professional' else 'coach' end,
      jsonb_build_object('linkId', r.id, 'name', athlete3_private.display_name_of(r.professional_id), 'since', r.created_at));
  end loop;
  return v_out;
end;
$$;

create or replace function athlete3.staff_find_member(p_email text)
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
    'membership', athlete3_private.member_json(v_id), 'roles', athlete3_private.roles_of(v_id));
end;
$$;

create or replace function athlete3.staff_list_members(p_filter text default 'all', p_branch text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_staff uuid := athlete3_private.require_staff();
  v_today date := (now() at time zone 'America/Mexico_City')::date;
begin
  if p_filter not in ('all', 'active', 'expiring', 'expired') then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'filtro no válido';
  end if;
  return coalesce((select jsonb_agg(x order by x->>'validUntil' nulls last) from (
    select jsonb_build_object('userId', m.user_id, 'name', athlete3_private.display_name_of(m.user_id), 'email', u.email,
      'branchSlug', m.branch_slug, 'planSlug', m.plan_slug, 'validUntil', m.valid_until, 'appFull', m.app_full,
      'active', m.valid_until >= v_today, 'updatedAt', m.updated_at, 'roles', athlete3_private.roles_of(m.user_id)) as x
    from athlete3_private.gym_members m join auth.users u on u.id = m.user_id
    where (p_branch is null or m.branch_slug = p_branch)
      and case p_filter
        when 'active' then m.valid_until >= v_today
        when 'expiring' then m.valid_until between v_today and v_today + 7
        when 'expired' then m.valid_until < v_today
        else true end
    order by m.valid_until nulls last
    limit 500) t), '[]'::jsonb);
end;
$$;

-- Equipo: toda cuenta con algún rol (dueño, recepción, coach, nutriólogo). Solo recepción/dueño.
create function athlete3.staff_list_team()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_staff uuid := athlete3_private.require_staff();
begin
  return coalesce((select jsonb_agg(x order by x->>'owner' desc, x->>'email') from (
    select jsonb_build_object('userId', u.id, 'name', athlete3_private.display_name_of(u.id), 'email', u.email,
      'roles', athlete3_private.roles_of(u.id), 'owner', athlete3_private.has_role(u.id, 'owner')) as x
    from auth.users u
    where exists (select 1 from athlete3_private.user_roles r where r.user_id = u.id and r.role <> 'admin')
    limit 200) t), '[]'::jsonb);
end;
$$;

-- Cambia los roles de una cuenta. `p_roles` es la lista COMPLETA deseada entre coach, nutritionist y staff.
-- Reglas: la cuenta del dueño no se toca; solo el dueño (o admin) da o quita Recepción; admin/owner nunca se asignan aquí.
create function athlete3.staff_set_roles(p_user_id uuid, p_roles text[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_staff uuid := athlete3_private.require_staff();
  v_boss boolean := athlete3_private.has_role(v_staff, 'owner') or athlete3_private.has_role(v_staff, 'admin');
  v_roles text[] := coalesce(p_roles, '{}');
begin
  if not exists (select 1 from auth.users u where u.id = p_user_id) then
    raise exception using errcode = 'P0002', message = 'ATHLETE:NOT_FOUND';
  end if;
  if athlete3_private.has_role(p_user_id, 'owner') or athlete3_private.has_role(p_user_id, 'admin') then
    raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN', detail = 'la cuenta del dueño no se puede modificar';
  end if;
  if exists (select 1 from unnest(v_roles) x where x not in ('coach', 'nutritionist', 'staff')) then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'rol no válido';
  end if;
  if not v_boss and ('staff' = any(v_roles)) is distinct from athlete3_private.has_role(p_user_id, 'staff') then
    raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN', detail = 'solo el dueño da o quita el rol de recepción';
  end if;

  delete from athlete3_private.user_roles r
  where r.user_id = p_user_id and r.role in ('coach', 'nutritionist', 'staff') and not (r.role = any(v_roles));
  insert into athlete3_private.user_roles (user_id, role, granted_by)
  select p_user_id, x, v_staff from (select distinct unnest(v_roles) as x) t
  on conflict (user_id, role) do nothing;

  return athlete3_private.roles_of(p_user_id);
end;
$$;

grant execute on function athlete3_private.roles_of(uuid) to service_role;
grant execute on function athlete3_private.is_staff(uuid) to service_role;
grant execute on function athlete3.staff_list_team() to authenticated;
grant execute on function athlete3.staff_set_roles(uuid, text[]) to authenticated;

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
