-- =================================================================================
-- MUNDO FIT · Foto y ubicación de cada sede
-- =================================================================================
--   1. gym_branches: photo_url (foto de la sede, en el bucket público `gym`) y maps_url (enlace de «Cómo llegar»).
--   2. Bucket público `gym` para las fotos (solo lectura pública; se suben desde el panel o el dashboard).
--   3. gym_info() devuelve photoUrl y mapsUrl.
--   4. staff_list_members(filtro, sede): lista para recepción (vigentes, por vencer en 7 días, vencidos).
--   Aditiva. Cierre de privilegios y verificación al final (copia de 0900).
-- =================================================================================

alter table athlete3_private.gym_branches
  add column if not exists photo_url text check (photo_url is null or photo_url ~ '^https://'),
  add column if not exists maps_url text check (maps_url is null or maps_url ~ '^https://');

do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public) values ('gym', 'gym', true) on conflict (id) do nothing;
  end if;
end $$;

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
    'isStaff', athlete3_private.has_role(v_uid, 'staff') or athlete3_private.has_role(v_uid, 'admin'));
end;
$$;

grant execute on function athlete3.gym_info() to authenticated;

-- Recepción: socios registrados, para llevar el control. Solo staff/admin. Máximo 500 por consulta.
create function athlete3.staff_list_members(p_filter text default 'all', p_branch text default null)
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
      'active', m.valid_until >= v_today, 'updatedAt', m.updated_at) as x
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
grant execute on function athlete3.staff_list_members(text, text) to authenticated;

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
