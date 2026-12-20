-- =====================================================================================
-- ATHLETE multi-gimnasio · 4/4 Ayudantes por gym y funciones nuevas (ATHLETE, panel multi-gym, LIRCA).
-- =====================================================================================

-- ---------- Roles: los del gym se leen de gym_staff (solo gyms de la llamada); admin/editor siguen en user_roles ----------

-- ---------- Puentes de auth ----------
-- Estas funciones de Mundo Fit las llama el rol del gym, que en Supabase no puede usar
-- el esquema auth. Mismo cuerpo; solo cambia auth.uid() -> athlete3_private.uid()
-- y auth.users -> athlete3_private.auth_users.
grant execute on function athlete3_private.uid() to authenticated;

CREATE OR REPLACE FUNCTION athlete3_private.display_name_of(p_uid uuid)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select left(coalesce(nullif(btrim(p.display_name), ''), nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
                       nullif(split_part(u.email, '@', 1), ''), 'Usuario'), 80)
  from athlete3_private.auth_users u left join athlete3.profiles p on p.id = u.id
  where u.id = p_uid
$function$;

CREATE OR REPLACE FUNCTION athlete3_private.require_user_id()
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := athlete3_private.uid();
begin
  if v_uid is null then
    raise exception using errcode = '28000', message = 'ATHLETE:UNAUTHENTICATED';
  end if;
  return v_uid;
end;
$function$;

CREATE OR REPLACE FUNCTION athlete3_private.tg_synced_row()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := athlete3_private.uid();
  v_is_end_user boolean := current_user in ('authenticated', 'anon');
  v_mutation uuid := nullif(current_setting('athlete3.mutation_id', true), '')::uuid;
begin
  if tg_op = 'INSERT' then
    if v_is_end_user then
      if v_uid is null then
        raise exception using errcode = '28000', message = 'ATHLETE:UNAUTHENTICATED';
      end if;
      if new.user_id is not null and new.user_id <> v_uid then
        raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN',
          detail = 'user_id no coincide con la identidad autenticada';
      end if;
      new.user_id := v_uid;
    end if;
    if new.user_id is not null then
      perform athlete3_private.lock_user(new.user_id);
    end if;
    new.created_at := now();
    new.updated_at := now();
    new.revision := 1;
    if new.deleted_at is not null then
      raise exception using errcode = 'P0001', message = 'ATHLETE:VALIDATION_FAILED',
        detail = 'no se puede crear un registro ya eliminado';
    end if;
  else
    if new.id is distinct from old.id or new.user_id is distinct from old.user_id then
      raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN',
        detail = 'id y user_id son inmutables';
    end if;
    if old.deleted_at is not null then
      raise exception using errcode = 'P0001', message = 'ATHLETE:INVALID_STATE',
        detail = 'el registro está eliminado';
    end if;
    if new.revision is distinct from old.revision then
      raise exception using errcode = 'P0001', message = 'ATHLETE:CONFLICT',
        detail = 'la revisión no coincide con la actual';
    end if;
    if old.user_id is not null then
      perform athlete3_private.lock_user(old.user_id);
    end if;
    new.created_at := old.created_at;
    new.updated_at := now();
    new.revision := old.revision + 1;
    if new.deleted_at is not null then
      new.deleted_at := now();
    end if;
  end if;
  new.change_seq := nextval('athlete3_private.change_seq');
  new.last_mutation_id := v_mutation;
  return new;
end;
$function$;

create or replace function athlete3_private.has_role(p_uid uuid, p_role text)
returns boolean language sql stable set search_path = '' as $$
  select case when p_role in ('admin', 'editor')
    then exists (select 1 from athlete3_private.user_roles r where r.user_id = p_uid and r.role = p_role)
    else exists (select 1 from athlete3_private.gym_staff s where s.user_id = p_uid and s.role = p_role
                 and s.gym_id = any (athlete3_private.context_gyms())) end
$$;

create or replace function athlete3_private.is_staff(p_uid uuid)
returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from athlete3_private.gym_staff s where s.user_id = p_uid and s.role in ('staff', 'owner')
                 and s.gym_id = any (athlete3_private.context_gyms()))
      or exists (select 1 from athlete3_private.user_roles r where r.user_id = p_uid and r.role = 'admin')
$$;

create or replace function athlete3_private.roles_of(p_uid uuid)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(distinct x order by x), '[]'::jsonb) from (
    select s.role x from athlete3_private.gym_staff s where s.user_id = p_uid and s.gym_id = any (athlete3_private.context_gyms())
    union select r.role from athlete3_private.user_roles r where r.user_id = p_uid and r.role = 'admin') t
$$;

-- ---------- Membresía: con su gym y la gracia del gym ----------
create or replace function athlete3_private.member_json(p_uid uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'gymId', m.gym_id,
    'branchSlug', m.branch_slug, 'planSlug', m.plan_slug, 'planName', p.name, 'validUntil', m.valid_until,
    'active', m.valid_until is not null and m.valid_until >= (now() at time zone g.time_zone)::date,
    'appFull', m.app_full and m.valid_until is not null and m.valid_until >= (now() at time zone g.time_zone)::date,
    'graceDays', g.grace_days,
    'inGrace', m.valid_until is not null and m.valid_until < (now() at time zone g.time_zone)::date
               and m.valid_until + g.grace_days >= (now() at time zone g.time_zone)::date,
    'allBranches', coalesce(p.all_branches, false),
    'branches', to_jsonb(coalesce(p.branches, array[m.branch_slug])))
  from athlete3_private.gym_members m
  join athlete3.gyms g on g.id = m.gym_id
  left join athlete3_private.gym_plans p on p.gym_id = m.gym_id and p.slug = m.plan_slug
  where m.user_id = p_uid and m.gym_id = any (athlete3_private.context_gyms())
  order by (m.gym_id = athlete3_private.current_gym()) desc nulls last
  limit 1
$$;

-- ---------- Citas, estadísticas y caché: siempre dentro del gym ----------
create or replace function athlete3_private.appt_json(a athlete3_private.appointments, p_for_pro boolean)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', a.id, 'startsAt', a.starts_at, 'endsAt', a.ends_at, 'minutes', extract(epoch from a.ends_at - a.starts_at)::int / 60,
    'status', a.status, 'branch', a.branch_slug, 'branchName', (select b.name from athlete3_private.gym_branches b where b.gym_id = a.gym_id and b.slug = a.branch_slug),
    'note', a.note)
  || case when p_for_pro then jsonb_build_object('clientId', a.client_id, 'clientName', athlete3_private.display_name_of(a.client_id),
         'clientEmail', (select u.email from athlete3_private.auth_users u where u.id = a.client_id), 'proNote', a.pro_note)
     else jsonb_build_object('professionalId', a.professional_id, 'professionalName', athlete3_private.display_name_of(a.professional_id),
         'canCancel', a.status = 'booked' and a.starts_at - now() >= interval '24 hours') end
$$;

-- Sesiones del gym: solo de sus socios (antes contaba a todos los usuarios de la base).
create or replace function athlete3_private.gym_sessions(p_from date, p_to date)
returns table (user_id uuid, branch_slug text, local_date date, hour integer)
language sql stable set search_path = '' as $$
  select s.user_id, m.branch_slug, s.local_date, extract(hour from s.started_at at time zone 'America/Mexico_City')::int
  from (
    select w.user_id, w.local_date, w.started_at from athlete3.workout_sessions w
      where w.deleted_at is null and w.status in ('completed', 'in_progress') and w.local_date between p_from and p_to
    union all
    select c.user_id, c.local_date, c.started_at from athlete3.cardio_sessions c
      where c.deleted_at is null and c.local_date between p_from and p_to
  ) s
  join athlete3_private.gym_members m on m.user_id = s.user_id and m.gym_id = any (athlete3_private.context_gyms())
$$;

create or replace function athlete3_private.cache_get(p_key text, p_ttl interval)
returns jsonb language plpgsql volatile set search_path = '' as $$
declare
  r record;
  v_gym uuid := athlete3_private.current_gym();
begin
  select value, computed_at into r from athlete3_private.stats_cache where gym_id = v_gym and key = p_key;
  if found and r.computed_at > now() - p_ttl then return r.value; end if;
  if not pg_try_advisory_xact_lock(hashtext('stats_cache:' || coalesce(v_gym::text, '') || ':' || p_key)) then
    return r.value;
  end if;
  return null;
end;
$$;

create or replace function athlete3_private.cache_put(p_key text, p_value jsonb)
returns jsonb language plpgsql volatile set search_path = '' as $$
declare v_gym uuid := athlete3_private.current_gym();
begin
  if v_gym is null then return p_value; end if; -- sin un gym claro no se guarda caché
  insert into athlete3_private.stats_cache (gym_id, key, value, computed_at) values (v_gym, p_key, p_value, now())
  on conflict (gym_id, key) do update set value = excluded.value, computed_at = excluded.computed_at;
  return p_value;
end;
$$;

-- ---------- Avisos diarios: por gym, con su gracia y su nombre ----------
create or replace function athlete3_private.daily_notices(p_today date default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  g record;
  r record;
  v_today date;
  v_n integer := 0;
  v_first text;
begin
  for g in select * from athlete3.gyms where status = 'active' loop
    perform athlete3_private.set_gym_context(g.id);
    v_today := coalesce(p_today, (now() at time zone g.time_zone)::date);
    for r in
      select m.user_id, m.valid_until,
        case when m.valid_until - v_today = 3 then 'membership_3d' when m.valid_until = v_today then 'membership_today'
             when m.valid_until = v_today - 1 then 'membership_expired' when m.valid_until = v_today - g.grace_days then 'access_ends' end as kind
      from athlete3_private.gym_members m
      where m.gym_id = g.id and m.valid_until in (v_today + 3, v_today, v_today - 1, v_today - g.grace_days)
    loop
      insert into athlete3_private.notice_log (gym_id, user_id, kind, ref_date) values (g.id, r.user_id, r.kind, r.valid_until) on conflict do nothing;
      if not found then continue; end if;
      perform athlete3_private.push_enqueue(r.user_id,
        case r.kind when 'membership_3d' then 'Tu mensualidad vence en 3 días' when 'membership_today' then 'Tu mensualidad vence hoy'
          when 'access_ends' then 'Hoy es tu último día en la app' else 'Tu mensualidad venció' end,
        case r.kind when 'membership_expired' then format('Tienes %s días más en la app. Renuévala en recepción y no pierdas tu racha.', g.grace_days)
          when 'access_ends' then 'Renueva en tu sede para seguir. Tus rutinas y tu progreso quedan guardados.'
          else 'Renuévala en recepción y no pierdas tu racha. 💪' end,
        '/gym');
      v_n := v_n + 1;
    end loop;

    for r in
      select h.user_id from athlete3_private.health_profiles h
      where (exists (select 1 from athlete3_private.gym_members m where m.user_id = h.user_id and m.gym_id = g.id)
             -- Mundo Fit (como antes): también a quien usa su app sin membresía, pero no a usuarios de ATHLETE.
             or (g.slug = 'mundo-fit' and not exists (select 1 from athlete3_private.gym_members m where m.user_id = h.user_id)
                 and coalesce((select u.raw_user_meta_data->>'app' from athlete3_private.auth_users u where u.id = h.user_id), '') <> 'athlete'))
        and h.birth_date is not null and (
        (extract(month from h.birth_date) = extract(month from v_today) and extract(day from h.birth_date) = extract(day from v_today))
        or (extract(month from h.birth_date) = 2 and extract(day from h.birth_date) = 29 and extract(month from v_today) = 2 and extract(day from v_today) = 28
            and not (extract(year from v_today)::int % 4 = 0 and (extract(year from v_today)::int % 100 <> 0 or extract(year from v_today)::int % 400 = 0))))
    loop
      insert into athlete3_private.notice_log (gym_id, user_id, kind, ref_date) values (g.id, r.user_id, 'birthday', v_today) on conflict do nothing;
      if not found then continue; end if;
      v_first := split_part(coalesce(athlete3_private.display_name_of(r.user_id), ''), ' ', 1);
      perform athlete3_private.push_enqueue(r.user_id, '¡Feliz cumpleaños' || case when v_first <> '' then ', ' || v_first else '' end || '! 🎂',
        'Todo el equipo de ' || g.name || ' te desea un gran día. Hoy el mejor regalo es tu entrenamiento. 💪', '/');
      v_n := v_n + 1;
    end loop;
    delete from athlete3_private.notice_log where gym_id = g.id and ref_date < v_today - 30;
  end loop;
  perform athlete3_private.set_gym_context(null);
  return jsonb_build_object('today', coalesce(p_today, (now() at time zone 'America/Mexico_City')::date), 'notices', v_n);
end;
$$;
