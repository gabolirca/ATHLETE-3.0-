-- =====================================================================================
-- Mundo Fit · Membresías según el volante de recepción (17-nov-2026)
--   - Cada plan tiene duración (meses), las sedes que cubre y si se cobra inscripción.
--   - Multipass: Centro + Calzada. Golden Pass: Centro + Calzada (+ Lux, cuarta sede, cuando se trabaje), sin inscripción.
--   - Espacio para precios distintos por sede (`branch_prices`), vacío por ahora: todas las sedes cobran igual.
--   - Términos: las membresías no son transferibles, reembolsables ni se pausan.
-- Aditiva: columnas nuevas, precios al día, planes nuevos; "Grupo de 4 o más" se desactiva (no se borra).
-- =====================================================================================

alter table athlete3_private.gym_plans
  add column duration_months integer check (duration_months is null or duration_months between 1 and 24),
  add column branches text[],
  add column requires_fee boolean not null default true,
  add column family text not null default 'single' check (family in ('single', 'multipass', 'golden', 'fee')),
  add column branch_prices jsonb not null default '{}'::jsonb check (jsonb_typeof(branch_prices) = 'object');

alter table athlete3_private.gym_settings add column membership_terms text;
update athlete3_private.gym_settings
set membership_terms = 'Las membresías de Mundo Fit no son transferibles, reembolsables ni se pueden pausar.', updated_at = now();

-- Planes que ya existían (mismos slugs: las membresías registradas siguen funcionando).
update athlete3_private.gym_plans set name = 'Mensualidad', price_mxn = 490, duration_months = 1, family = 'single', note = null, position = 10, updated_at = now() where slug = 'individual';
update athlete3_private.gym_plans set name = 'Pareja', price_mxn = 940, duration_months = 1, family = 'single', note = 'Por 2 personas', position = 11, updated_at = now() where slug = 'pareja';
update athlete3_private.gym_plans set name = 'Estudiantes', price_mxn = 440, duration_months = 1, family = 'single', note = 'Con credencial vigente', position = 12, updated_at = now() where slug = 'estudiante';
update athlete3_private.gym_plans set active = false, updated_at = now() where slug = 'grupo';
update athlete3_private.gym_plans set name = 'Golden Pass', price_mxn = 900, duration_months = 1, family = 'golden', all_branches = false,
  branches = array['centro', 'calzada'], requires_fee = false, note = 'Sin inscripción', position = 30, updated_at = now() where slug = 'gold';
update athlete3_private.gym_plans set name = 'Inscripción', price_mxn = 150, family = 'fee', requires_fee = false, note = 'Pago único', position = 40, updated_at = now() where slug = 'inscripcion';

insert into athlete3_private.gym_plans (slug, name, kind, price_mxn, duration_months, family, branches, note, position) values
  ('bimestre', 'Bimestre', 'membership', 880, 2, 'single', null, null, 13),
  ('trimestre', 'Trimestre', 'membership', 1190, 3, 'single', null, null, 14),
  ('semestre', 'Semestre', 'membership', 2300, 6, 'single', null, null, 15),
  ('anualidad', 'Anualidad', 'membership', 4400, 12, 'single', null, null, 16),
  ('multipass', 'Multipass', 'membership', 580, 1, 'multipass', array['centro', 'calzada'], 'Centro y Calzada', 20),
  ('multipass-bimestre', 'Bimestre Multipass', 'membership', 1150, 2, 'multipass', array['centro', 'calzada'], 'Centro y Calzada', 21),
  ('multipass-trimestre', 'Trimestre Multipass', 'membership', 1500, 3, 'multipass', array['centro', 'calzada'], 'Centro y Calzada', 22),
  ('multipass-semestre', 'Semestre Multipass', 'membership', 2900, 6, 'multipass', array['centro', 'calzada'], 'Centro y Calzada', 23),
  ('multipass-anual', 'Anualidad Multipass', 'membership', 5000, 12, 'multipass', array['centro', 'calzada'], 'Centro y Calzada', 24)
on conflict (slug) do nothing;

-- Sedes que cubre la membresía: las del plan, o solo la sede del socio.
create or replace function athlete3_private.member_json(p_uid uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'branchSlug', m.branch_slug, 'planSlug', m.plan_slug, 'planName', p.name, 'validUntil', m.valid_until,
    'active', m.valid_until is not null and m.valid_until >= (now() at time zone 'America/Mexico_City')::date,
    'appFull', m.app_full and m.valid_until is not null and m.valid_until >= (now() at time zone 'America/Mexico_City')::date,
    'allBranches', coalesce(p.all_branches, false),
    'branches', to_jsonb(coalesce(p.branches, array[m.branch_slug])))
  from athlete3_private.gym_members m left join athlete3_private.gym_plans p on p.slug = m.plan_slug
  where m.user_id = p_uid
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
        'allBranches', p.all_branches, 'note', p.note, 'durationMonths', p.duration_months, 'branches', to_jsonb(p.branches),
        'requiresFee', p.requires_fee, 'family', p.family, 'branchPrices', p.branch_prices) order by p.position, p.name)
      from athlete3_private.gym_plans p where p.active), '[]'::jsonb),
    'nutritionist', (select jsonb_build_object('name', s.nutritionist_name, 'whatsapp', s.whatsapp) from athlete3_private.gym_settings s),
    'terms', (select s.membership_terms from athlete3_private.gym_settings s),
    'me', athlete3_private.member_json(v_uid),
    'isStaff', athlete3_private.is_staff(v_uid),
    'isOwner', athlete3_private.has_role(v_uid, 'owner'),
    'roles', athlete3_private.roles_of(v_uid));
end;
$$;

-- Registrar: la sede principal debe ser una de las que cubre el plan (Multipass / Golden).
create or replace function athlete3.staff_set_member(p_user_id uuid, p_branch_slug text, p_plan_slug text, p_valid_until date, p_app_full boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_staff uuid := athlete3_private.require_staff();
  v_branches text[];
begin
  if not exists (select 1 from auth.users u where u.id = p_user_id) then
    raise exception using errcode = 'P0002', message = 'ATHLETE:NOT_FOUND';
  end if;
  select p.branches into v_branches from athlete3_private.gym_plans p where p.slug = p_plan_slug;
  if not exists (select 1 from athlete3_private.gym_branches b where b.slug = p_branch_slug and b.active)
     or not exists (select 1 from athlete3_private.gym_plans p where p.slug = p_plan_slug and p.active and p.kind = 'membership')
     or (v_branches is not null and not (p_branch_slug = any(v_branches)))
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
