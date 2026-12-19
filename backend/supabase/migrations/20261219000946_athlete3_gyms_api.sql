-- =====================================================================================
-- ATHLETE multi-gimnasio · 5/5 Funciones nuevas: app ATHLETE (unirme a un gym, historial de Mundo Fit),
-- panel multi-gym (solicitudes, bajas, sedes, membresías, marca, gracia) y LIRCA (alta de gyms).
-- Todas filtran por gym explícitamente y validan el rol en ESE gym.
-- =====================================================================================

-- Estado de la membresía de un usuario en un gym: active | grace | expired | pending | none.
create function athlete3_private.membership_status(p_gym uuid, p_uid uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  g athlete3.gyms;
  m athlete3_private.gym_members;
  v_today date;
begin
  select * into g from athlete3.gyms where id = p_gym;
  if g.id is null then return null; end if;
  v_today := (now() at time zone g.time_zone)::date;
  select * into m from athlete3_private.gym_members where gym_id = p_gym and user_id = p_uid;
  if m.user_id is null then
    return jsonb_build_object('state', case when exists (select 1 from athlete3_private.gym_join_requests j
      where j.gym_id = p_gym and j.user_id = p_uid and j.status = 'pending') then 'pending' else 'none' end);
  end if;
  return jsonb_build_object(
    'state', case when m.valid_until is null then 'pending' when m.valid_until >= v_today then 'active'
                  when m.valid_until + g.grace_days >= v_today then 'grace' else 'expired' end,
    'validUntil', m.valid_until, 'branchSlug', m.branch_slug, 'planSlug', m.plan_slug,
    'graceDaysLeft', case when m.valid_until < v_today then greatest(m.valid_until + g.grace_days - v_today, 0) end,
    'appFull', m.app_full and m.valid_until is not null and m.valid_until + g.grace_days >= v_today);
end;
$$;

create function athlete3_private.require_gym_role(p_gym uuid, p_roles text[])
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := athlete3_private.require_user_id();
begin
  if p_gym is null or not (
    exists (select 1 from athlete3_private.gym_staff s where s.gym_id = p_gym and s.user_id = v_uid and s.role = any (p_roles)
            and (s.role <> 'owner' or s.branch_slug is null))
    or exists (select 1 from athlete3_private.user_roles r where r.user_id = v_uid and r.role = 'admin')) then
    raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN', detail = 'sin permiso en este gimnasio';
  end if;
  return v_uid;
end;
$$;

-- ---------- App ATHLETE ----------
create function athlete3.my_gyms()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := athlete3_private.require_user_id();
begin
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', g.id, 'slug', g.slug, 'name', g.name, 'brand', g.brand, 'graceDays', g.grace_days,
      'roles', (select coalesce(jsonb_agg(distinct s.role), '[]'::jsonb) from athlete3_private.gym_staff s where s.gym_id = g.id and s.user_id = v_uid),
      'membership', athlete3_private.membership_status(g.id, v_uid)) order by g.name)
    from athlete3.gyms g
    where g.status = 'active' and g.listed_in_athlete
      and (exists (select 1 from athlete3_private.gym_members m where m.gym_id = g.id and m.user_id = v_uid)
        or exists (select 1 from athlete3_private.gym_staff s where s.gym_id = g.id and s.user_id = v_uid)
        or exists (select 1 from athlete3_private.gym_join_requests j where j.gym_id = g.id and j.user_id = v_uid and j.status = 'pending'))), '[]'::jsonb);
end;
$$;

create function athlete3.public_gyms(p_query text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_q text := lower(btrim(coalesce(p_query, '')));
begin
  perform athlete3_private.require_user_id();
  v_q := replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_');
  return coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'slug', g.slug, 'name', g.name, 'city', g.city, 'brand', g.brand) order by g.name)
    from (select * from athlete3.gyms g where g.status = 'active' and g.listed_in_athlete
          and (v_q = '' or lower(g.name) like '%' || v_q || '%' or lower(coalesce(g.city, '')) like '%' || v_q || '%')
          order by g.name limit 30) g), '[]'::jsonb);
end;
$$;

create function athlete3.request_gym_join(p_gym_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := athlete3_private.require_user_id();
begin
  perform athlete3_private.consume_rate_limit('gym_join', 10, 3600);
  if not exists (select 1 from athlete3.gyms g where g.id = p_gym_id and g.status = 'active' and g.listed_in_athlete) then
    raise exception using errcode = 'P0002', message = 'ATHLETE:NOT_FOUND';
  end if;
  insert into athlete3_private.gym_join_requests (gym_id, user_id) values (p_gym_id, v_uid)
  on conflict (gym_id, user_id) do update set status = 'pending', created_at = now(), decided_at = null, decided_by = null
    where athlete3_private.gym_join_requests.status <> 'approved';
  return athlete3_private.membership_status(p_gym_id, v_uid);
end;
$$;

create function athlete3.cancel_gym_join(p_gym_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := athlete3_private.require_user_id();
begin
  update athlete3_private.gym_join_requests set status = 'cancelled', decided_at = now()
  where gym_id = p_gym_id and user_id = v_uid and status = 'pending';
  return athlete3_private.membership_status(p_gym_id, v_uid);
end;
$$;

create function athlete3.my_gym_status(p_gym_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  return athlete3_private.membership_status(p_gym_id, athlete3_private.require_user_id());
end;
$$;

-- Historial de Mundo Fit: ¿hay que preguntarle? (tiene membresía de Mundo Fit y aún no decide).
create function athlete3.history_origin_status()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := athlete3_private.require_user_id();
  c athlete3_private.history_choices;
begin
  select * into c from athlete3_private.history_choices where user_id = v_uid;
  return jsonb_build_object(
    'fromMundoFit', exists (select 1 from athlete3_private.gym_members m where m.user_id = v_uid and m.gym_id = athlete3_private.mundo_fit_id()),
    'choice', c.choice, 'startDate', c.start_date, 'chosenAt', c.chosen_at,
    'needsChoice', c.user_id is null and exists (select 1 from athlete3_private.gym_members m where m.user_id = v_uid and m.gym_id = athlete3_private.mundo_fit_id()));
end;
$$;

create function athlete3.choose_history(p_choice text, p_privacy_version text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := athlete3_private.require_user_id();
begin
  if p_choice not in ('import', 'fresh') or p_privacy_version is null or p_privacy_version !~ '^[a-z0-9-]{3,60}$' then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED';
  end if;
  insert into athlete3_private.history_choices (user_id, choice, start_date, privacy_version)
  values (v_uid, p_choice, case when p_choice = 'fresh' then (now() at time zone 'America/Mexico_City')::date end, p_privacy_version)
  on conflict (user_id) do update set choice = excluded.choice, start_date = excluded.start_date,
    privacy_version = excluded.privacy_version, chosen_at = now();
  return athlete3.history_origin_status();
end;
$$;

-- ---------- Panel: recepción ----------
create function athlete3.staff_pending_requests(p_gym_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform athlete3_private.require_gym_role(p_gym_id, array['owner', 'staff']);
  return coalesce((select jsonb_agg(jsonb_build_object('userId', j.user_id, 'name', athlete3_private.display_name_of(j.user_id),
      'email', u.email, 'requestedAt', j.created_at) order by j.created_at)
    from athlete3_private.gym_join_requests j join auth.users u on u.id = j.user_id
    where j.gym_id = p_gym_id and j.status = 'pending'), '[]'::jsonb);
end;
$$;

create function athlete3.staff_reject_request(p_gym_id uuid, p_user_id uuid)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare v_staff uuid := athlete3_private.require_gym_role(p_gym_id, array['owner', 'staff']);
begin
  update athlete3_private.gym_join_requests set status = 'rejected', decided_at = now(), decided_by = v_staff
  where gym_id = p_gym_id and user_id = p_user_id and status = 'pending';
  return found;
end;
$$;

-- Dar de baja a un socio: deja de ser del gym y se terminan sus vínculos con coach/nutriólogo de ESE gym.
-- Sus entrenamientos son suyos y se quedan.
create function athlete3.staff_end_member(p_gym_id uuid, p_user_id uuid)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
begin
  perform athlete3_private.require_gym_role(p_gym_id, array['owner', 'staff']);
  update athlete3_private.pro_links set ended_at = now() where gym_id = p_gym_id and client_id = p_user_id and ended_at is null;
  delete from athlete3_private.gym_members where gym_id = p_gym_id and user_id = p_user_id;
  return found;
end;
$$;

-- Al registrar a alguien en el gym, su solicitud queda aprobada.
create function athlete3_private.tg_member_approves_request()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update athlete3_private.gym_join_requests set status = 'approved', decided_at = now(), decided_by = new.updated_by
  where gym_id = new.gym_id and user_id = new.user_id and status = 'pending';
  return new;
end;
$$;
create trigger gym_members_approve_request after insert on athlete3_private.gym_members
  for each row execute function athlete3_private.tg_member_approves_request();

-- ---------- Panel: dueño ----------
create function athlete3.owner_save_branch(p_gym_id uuid, p_slug text, p_name text, p_address text default null,
  p_hours jsonb default '{}'::jsonb, p_instagram_url text default null, p_active boolean default true)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  perform athlete3_private.require_gym_role(p_gym_id, array['owner']);
  insert into athlete3_private.gym_branches (gym_id, slug, name, address, hours, instagram_url, active)
  values (p_gym_id, p_slug, p_name, p_address, coalesce(p_hours, '{}'::jsonb), p_instagram_url, coalesce(p_active, true))
  on conflict (gym_id, slug) do update set name = excluded.name, address = excluded.address, hours = excluded.hours,
    instagram_url = excluded.instagram_url, active = excluded.active, updated_at = now();
  return (select to_jsonb(b) - 'gym_id' from athlete3_private.gym_branches b where b.gym_id = p_gym_id and b.slug = p_slug);
end;
$$;

create function athlete3.owner_save_plan(p_gym_id uuid, p_slug text, p_name text, p_price_mxn numeric,
  p_all_branches boolean default false, p_includes_app_full boolean default false, p_active boolean default true)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  perform athlete3_private.require_gym_role(p_gym_id, array['owner']);
  insert into athlete3_private.gym_plans (gym_id, slug, name, price_mxn, all_branches, includes_app_full, active)
  values (p_gym_id, p_slug, p_name, p_price_mxn, coalesce(p_all_branches, false), coalesce(p_includes_app_full, false), coalesce(p_active, true))
  on conflict (gym_id, slug) do update set name = excluded.name, price_mxn = excluded.price_mxn, all_branches = excluded.all_branches,
    includes_app_full = excluded.includes_app_full, active = excluded.active, updated_at = now();
  return (select to_jsonb(p) - 'gym_id' from athlete3_private.gym_plans p where p.gym_id = p_gym_id and p.slug = p_slug);
end;
$$;

create function athlete3.owner_save_brand(p_gym_id uuid, p_brand jsonb, p_privacy_url text default null, p_city text default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  perform athlete3_private.require_gym_role(p_gym_id, array['owner']);
  if p_brand is null or jsonb_typeof(p_brand) <> 'object' or octet_length(p_brand::text) > 8000 then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'marca inválida';
  end if;
  update athlete3.gyms set brand = p_brand, privacy_url = coalesce(p_privacy_url, privacy_url), city = coalesce(p_city, city) where id = p_gym_id;
  return (select jsonb_build_object('brand', g.brand, 'privacyUrl', g.privacy_url, 'city', g.city) from athlete3.gyms g where g.id = p_gym_id);
end;
$$;

create function athlete3.owner_set_grace_days(p_gym_id uuid, p_days integer)
returns integer language plpgsql volatile security definer set search_path = '' as $$
begin
  perform athlete3_private.require_gym_role(p_gym_id, array['owner']);
  if p_days is null or p_days not between 0 and 30 then raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED'; end if;
  update athlete3.gyms set grace_days = p_days where id = p_gym_id;
  return p_days;
end;
$$;

-- ---------- LIRCA (admin de plataforma) ----------
create function athlete3.platform_list_gyms()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not athlete3_private.has_role(athlete3_private.require_user_id(), 'admin') then
    raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'slug', g.slug, 'name', g.name, 'city', g.city, 'status', g.status,
      'listed', g.listed_in_athlete, 'members', (select count(*) from athlete3_private.gym_members m where m.gym_id = g.id)) order by g.name)
    from athlete3.gyms g), '[]'::jsonb);
end;
$$;

create function athlete3.platform_create_gym(p_slug text, p_name text, p_owner_email text, p_city text default null)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare v_gym uuid; v_owner uuid;
begin
  if not athlete3_private.has_role(athlete3_private.require_user_id(), 'admin') then
    raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN';
  end if;
  select u.id into v_owner from auth.users u where lower(u.email) = lower(btrim(p_owner_email));
  if v_owner is null then raise exception using errcode = 'P0002', message = 'ATHLETE:USER_NOT_FOUND'; end if;
  insert into athlete3.gyms (slug, name, city) values (p_slug, p_name, p_city) returning id into v_gym;
  insert into athlete3_private.gym_settings (gym_id) values (v_gym);
  insert into athlete3_private.gym_staff (gym_id, user_id, role, granted_by) values (v_gym, v_owner, 'owner', auth.uid());
  return v_gym;
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'athlete3.my_gyms()', 'athlete3.public_gyms(text)', 'athlete3.request_gym_join(uuid)', 'athlete3.cancel_gym_join(uuid)',
    'athlete3.my_gym_status(uuid)', 'athlete3.history_origin_status()', 'athlete3.choose_history(text, text)',
    'athlete3.staff_pending_requests(uuid)', 'athlete3.staff_reject_request(uuid, uuid)', 'athlete3.staff_end_member(uuid, uuid)',
    'athlete3.owner_save_branch(uuid, text, text, text, jsonb, text, boolean)', 'athlete3.owner_save_plan(uuid, text, text, numeric, boolean, boolean, boolean)',
    'athlete3.owner_save_brand(uuid, jsonb, text, text)', 'athlete3.owner_set_grace_days(uuid, integer)',
    'athlete3.platform_list_gyms()', 'athlete3.platform_create_gym(text, text, text, text)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- Ayudantes internos: nadie de fuera los llama.
revoke all on function athlete3_private.membership_status(uuid, uuid) from public, anon, authenticated;
revoke all on function athlete3_private.require_gym_role(uuid, text[]) from public, anon, authenticated;
revoke all on function athlete3_private.use_gym(uuid, text) from public, anon;
revoke all on function athlete3_private.set_gym_context(uuid) from public, anon, authenticated;
revoke all on function athlete3_private.mundo_fit_id() from public, anon;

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
