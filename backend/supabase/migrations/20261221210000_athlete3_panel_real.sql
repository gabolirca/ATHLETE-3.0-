-- Panel web multi-gimnasio con datos reales:
--  1) panel_me(): quién soy en el panel y mis gimnasios (también los no listados en ATHLETE, como Mundo Fit).
--  2) platform_overview(): conteos de toda la plataforma para LIRCA (solo admin).
--  3) platform_list_gyms(): ahora con socios activos, en gracia, vencidos, sedes, dueño y quién entrenó en 30 días.
--  4) panel_stats: agrega socios en gracia y personas que entrenaron en 30 días (sin romper lo que usa el panel de Mundo Fit).

-- 1) Mis gimnasios para el panel ------------------------------------------------------------
create or replace function athlete3.panel_me()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := athlete3_private.require_user_id();
  v_admin boolean := exists (select 1 from athlete3_private.user_roles r where r.user_id = v_uid and r.role = 'admin');
begin
  return jsonb_build_object(
    'userId', v_uid,
    'name', athlete3_private.display_name_of(v_uid),
    'isPlatformAdmin', v_admin,
    'gyms', coalesce((select jsonb_agg(jsonb_build_object(
        'id', g.id, 'slug', g.slug, 'name', g.name, 'brand', g.brand, 'graceDays', g.grace_days,
        'status', g.status, 'city', g.city,
        'roles', (select coalesce(jsonb_agg(distinct s.role), '[]'::jsonb) from athlete3_private.gym_staff s
                  where s.gym_id = g.id and s.user_id = v_uid)) order by g.name)
      from athlete3.gyms g
      where v_admin or exists (select 1 from athlete3_private.gym_staff s where s.gym_id = g.id and s.user_id = v_uid)), '[]'::jsonb));
end;
$$;
revoke all on function athlete3.panel_me() from public, anon;
grant execute on function athlete3.panel_me() to authenticated;

-- 2) Resumen de la plataforma (LIRCA) ---------------------------------------------------------
-- "Activo" = abrió la app (se renovó su sesión o inició sesión) en el periodo.
-- "Entrenó" = registró al menos un entrenamiento o cardio en el periodo.
create or replace function athlete3.platform_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'America/Mexico_City')::date;
begin
  if not exists (select 1 from athlete3_private.user_roles r where r.user_id = athlete3_private.require_user_id() and r.role = 'admin') then
    raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN';
  end if;
  return (
    with seen as (
      select u.id, coalesce(u.raw_user_meta_data->>'app', '') = 'athlete' as athlete_app, u.created_at,
        greatest(u.last_sign_in_at,
          (select max(greatest(s.created_at, s.updated_at, s.refreshed_at::timestamptz)) from auth.sessions s where s.user_id = u.id)) as last_seen
      from auth.users u
      where u.deleted_at is null
    ),
    trained as (
      select w.user_id, w.local_date from athlete3.workout_sessions w
      where w.deleted_at is null and w.status = 'completed' and w.local_date > v_today - 30
      union
      select c.user_id, c.local_date from athlete3.cardio_sessions c
      where c.deleted_at is null and c.local_date > v_today - 30
    ),
    gm as (
      select m.user_id, m.valid_until, g.grace_days from athlete3_private.gym_members m join athlete3.gyms g on g.id = m.gym_id
    )
    select jsonb_build_object(
      'today', v_today,
      'users', (select jsonb_build_object(
          'total', count(*),
          'athleteApp', count(*) filter (where athlete_app),
          'gymApp', count(*) filter (where not athlete_app),
          'newWeek', count(*) filter (where created_at > now() - interval '7 days'),
          'newMonth', count(*) filter (where created_at > now() - interval '30 days'),
          'activeDay', count(*) filter (where last_seen > now() - interval '1 day'),
          'activeWeek', count(*) filter (where last_seen > now() - interval '7 days'),
          'activeMonth', count(*) filter (where last_seen > now() - interval '30 days')) from seen),
      'trained', jsonb_build_object(
          'week', (select count(distinct t.user_id) from trained t where t.local_date > v_today - 7),
          'month', (select count(distinct t.user_id) from trained t)),
      'members', (select jsonb_build_object(
          'total', count(distinct user_id),
          'active', count(distinct user_id) filter (where valid_until >= v_today),
          'grace', count(distinct user_id) filter (where valid_until < v_today and valid_until + grace_days >= v_today),
          'expired', count(distinct user_id) filter (where valid_until + grace_days < v_today)) from gm),
      'withoutGym', (select count(*) from seen s where not exists (select 1 from athlete3_private.gym_members m where m.user_id = s.id)),
      'fullAccess', (select jsonb_build_object(
          'total', count(distinct e.user_id),
          'store', count(distinct e.user_id) filter (where e.source = 'store_subscription'),
          'gym', count(distinct e.user_id) filter (where e.source = 'gym_membership'),
          'courtesy', count(distinct e.user_id) filter (where e.source = 'courtesy'),
          'trial', count(distinct e.user_id) filter (where e.source = 'trial'))
        from athlete3_private.entitlements e where e.expires_at is null or e.expires_at > now()),
      'gyms', (select jsonb_build_object('total', count(*), 'active', count(*) filter (where g.status = 'active')) from athlete3.gyms g))
  );
end;
$$;
revoke all on function athlete3.platform_overview() from public, anon;
grant execute on function athlete3.platform_overview() to authenticated;

-- 3) Gimnasios de la plataforma con sus números -----------------------------------------------
create or replace function athlete3.platform_list_gyms()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'America/Mexico_City')::date;
begin
  if not athlete3_private.has_role(athlete3_private.require_user_id(), 'admin') then
    raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', g.id, 'slug', g.slug, 'name', g.name, 'city', g.city, 'status', g.status,
      'listed', g.listed_in_athlete, 'graceDays', g.grace_days, 'createdAt', g.created_at,
      'members', (select count(*) from athlete3_private.gym_members m where m.gym_id = g.id),
      'activeMembers', (select count(*) from athlete3_private.gym_members m where m.gym_id = g.id and m.valid_until >= v_today),
      'graceMembers', (select count(*) from athlete3_private.gym_members m where m.gym_id = g.id
                         and m.valid_until < v_today and m.valid_until + g.grace_days >= v_today),
      'expiredMembers', (select count(*) from athlete3_private.gym_members m where m.gym_id = g.id and m.valid_until + g.grace_days < v_today),
      'trainedMonth', (select count(distinct m.user_id) from athlete3_private.gym_members m where m.gym_id = g.id and (
                         exists (select 1 from athlete3.workout_sessions w where w.user_id = m.user_id and w.deleted_at is null
                                 and w.status = 'completed' and w.local_date > v_today - 30)
                         or exists (select 1 from athlete3.cardio_sessions c where c.user_id = m.user_id and c.deleted_at is null
                                 and c.local_date > v_today - 30))),
      'branches', (select count(*) from athlete3_private.gym_branches b where b.gym_id = g.id and b.active),
      'pendingRequests', (select count(*) from athlete3_private.gym_join_requests j where j.gym_id = g.id and j.status = 'pending'),
      'owner', (select jsonb_build_object('email', u.email, 'name', athlete3_private.display_name_of(u.id))
                from athlete3_private.gym_staff s join auth.users u on u.id = s.user_id
                where s.gym_id = g.id and s.role = 'owner' order by s.user_id limit 1)
    ) order by g.name) from athlete3.gyms g), '[]'::jsonb);
end;
$$;

-- 4) Estadísticas del gimnasio: + socios en gracia y quién entrenó en 30 días ----------------
create or replace function athlete3_private.panel_stats_fresh(p_days integer default 30, p_branch text default null, p_today date default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
 v_uid uuid := athlete3_private.require_user_id();
 v_staff boolean := athlete3_private.is_staff(v_uid);
 v_today date := coalesce(p_today, (now() at time zone 'America/Mexico_City')::date);
 v_days integer := least(greatest(coalesce(p_days, 30), 7), 90);
 v_from date := v_today - (v_days - 1);
 v_out jsonb;
begin
 if not v_staff and not athlete3_private.has_role(v_uid, 'coach') then
 raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN', detail = 'solo recepción y coaches';
 end if;

 with s as materialized (
 select * from athlete3_private.gym_sessions(least(v_from, v_today - 29), v_today) x
 where p_branch is null or x.branch_slug = p_branch
 )
 select jsonb_build_object(
 'today', v_today, 'days', v_days, 'branch', p_branch,
 'byDay', (select jsonb_agg(jsonb_build_object('date', d::date, 'sessions', (select count(*) from s where s.local_date = d::date)) order by d)
 from generate_series(v_from, v_today, interval '1 day') d),
 'byHour', (select jsonb_agg((select count(*) from s where s.hour = h and s.local_date > v_today - 28) order by h) from generate_series(0, 23) h),
 'sessionsToday', (select count(*) from s where s.local_date = v_today),
 'sessionsYesterday', (select count(*) from s where s.local_date = v_today - 1),
 'sessionsWeek', (select count(*) from s where s.local_date > v_today - 7),
 'sessionsPrevWeek', (select count(*) from s where s.local_date between v_today - 13 and v_today - 7),
 'activeUsersWeek', (select count(distinct s.user_id) from s where s.local_date > v_today - 7),
 'activeUsersMonth', (select count(distinct s.user_id) from s where s.local_date > v_today - 30),
 'members', (select jsonb_build_object(
 'total', count(*),
 'active', count(*) filter (where m.valid_until >= v_today),
 'expiring', count(*) filter (where m.valid_until between v_today and v_today + 7),
 'expired', count(*) filter (where m.valid_until < v_today),
 'grace', count(*) filter (where m.valid_until < v_today and m.valid_until + g.grace_days >= v_today),
 'activeMonthAgo', count(*) filter (where m.valid_until >= v_today - 30 and m.updated_at < (v_today - 30)::timestamptz))
 from athlete3_private.gym_members m join athlete3.gyms g on g.id = m.gym_id
 where p_branch is null or m.branch_slug = p_branch),
 'atRisk', case when v_staff then coalesce((select jsonb_agg(r order by (r->>'days')::int desc nulls first) from (
 select jsonb_build_object('userId', m.user_id, 'name', athlete3_private.display_name_of(m.user_id), 'email', u.email,
 'branch', m.branch_slug, 'lastDate', l.last_date, 'days', case when l.last_date is null then null else v_today - l.last_date end) as r
 from athlete3_private.gym_members m
 join athlete3_private.auth_users u on u.id = m.user_id
 left join lateral (
 select max(d) as last_date from (
 select w.local_date as d from athlete3.workout_sessions w where w.user_id = m.user_id and w.deleted_at is null and w.status = 'completed'
 union all select c.local_date from athlete3.cardio_sessions c where c.user_id = m.user_id and c.deleted_at is null) z
 ) l on true
 where m.valid_until >= v_today and (p_branch is null or m.branch_slug = p_branch)
 and (l.last_date is null or l.last_date <= v_today - 14)
 order by l.last_date nulls first
 limit 50) q), '[]'::jsonb) else null end
 ) into v_out;
 return v_out;
end;
$$;
