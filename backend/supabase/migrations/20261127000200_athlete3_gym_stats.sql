-- =====================================================================================
-- Mundo Fit · Estadísticas del gym (panel) y "Ahora en tu sede" (app)
--   - panel_stats: recepción y coaches. Sesiones por día, horas pico, hoy vs ayer, semana vs semana anterior,
--     membresías y (solo recepción) socios en riesgo: vigentes que no entrenan hace 14+ días.
--   - gym_live: cualquier socio. Por sede: cuántos están entrenando ahora y las horas del día (últimas 4 semanas).
--   Solo totales; la única lista con nombres (socios en riesgo) es para recepción, que ya ve a sus socios.
--   La sede de cada sesión es la sede principal del socio. Cuenta solo a quien usa la app.
-- Aditiva: funciones nuevas.
-- =====================================================================================

-- Sesiones (fuerza terminada o en curso, y cardio) con su sede, día y hora local de Pachuca/CDMX.
create function athlete3_private.gym_sessions(p_from date, p_to date)
returns table (user_id uuid, branch_slug text, local_date date, hour integer)
language sql
stable
set search_path = ''
as $$
  select s.user_id, m.branch_slug, s.local_date, extract(hour from s.started_at at time zone 'America/Mexico_City')::int
  from (
    select w.user_id, w.local_date, w.started_at from athlete3.workout_sessions w
      where w.deleted_at is null and w.status in ('completed', 'in_progress') and w.local_date between p_from and p_to
    union all
    select c.user_id, c.local_date, c.started_at from athlete3.cardio_sessions c
      where c.deleted_at is null and c.local_date between p_from and p_to
  ) s
  left join athlete3_private.gym_members m on m.user_id = s.user_id
$$;

create function athlete3.panel_stats(p_days integer default 30, p_branch text default null, p_today date default null)
returns jsonb
language plpgsql
stable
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
    select * from athlete3_private.gym_sessions(least(v_from, v_today - 27), v_today) x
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
    'members', (select jsonb_build_object(
        'active', count(*) filter (where m.valid_until >= v_today),
        'expiring', count(*) filter (where m.valid_until between v_today and v_today + 7),
        'expired', count(*) filter (where m.valid_until < v_today),
        'activeMonthAgo', count(*) filter (where m.valid_until >= v_today - 30 and m.updated_at < (v_today - 30)::timestamptz))
      from athlete3_private.gym_members m where p_branch is null or m.branch_slug = p_branch),
    'atRisk', case when v_staff then coalesce((select jsonb_agg(r order by (r->>'days')::int desc nulls first) from (
        select jsonb_build_object('userId', m.user_id, 'name', athlete3_private.display_name_of(m.user_id), 'email', u.email,
          'branch', m.branch_slug, 'lastDate', l.last_date, 'days', case when l.last_date is null then null else v_today - l.last_date end) as r
        from athlete3_private.gym_members m
        join auth.users u on u.id = m.user_id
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

-- Ocupación por sede para la app: entrenando ahora (sesiones abiertas en las últimas 3 h) y horas del día.
create function athlete3.gym_live(p_now timestamptz default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := coalesce(p_now, now());
  v_today date := (v_now at time zone 'America/Mexico_City')::date;
begin
  perform athlete3_private.require_user_id();
  return coalesce((
    with s as materialized (select x.branch_slug, x.hour from athlete3_private.gym_sessions(v_today - 27, v_today) x)
    select jsonb_agg(jsonb_build_object(
      'slug', b.slug,
      'now', (select count(*) from athlete3.workout_sessions w join athlete3_private.gym_members m on m.user_id = w.user_id
              where m.branch_slug = b.slug and w.status = 'in_progress' and w.deleted_at is null
                and w.started_at between v_now - interval '3 hours' and v_now),
      'byHour', (select jsonb_agg((select count(*) from s where s.branch_slug = b.slug and s.hour = h) order by h) from generate_series(0, 23) h)
    ) order by b.position) from athlete3_private.gym_branches b where b.active), '[]'::jsonb);
end;
$$;

revoke all on function athlete3_private.gym_sessions(date, date) from public, authenticated;
revoke all on function athlete3.panel_stats(integer, text, date) from public;
revoke all on function athlete3.gym_live(timestamptz) from public;
grant execute on function athlete3.panel_stats(integer, text, date) to authenticated;
grant execute on function athlete3.gym_live(timestamptz) to authenticated;
