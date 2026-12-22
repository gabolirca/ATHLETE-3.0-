-- Gráficas del inicio del panel ATHLETE (solo LIRCA): por mes, de los últimos N meses.
-- Mismo alcance que platform_overview: usuarios de la app ATHLETE + socios de gimnasios asociados (sin Mundo Fit).
create or replace function athlete3.platform_timeseries(p_months integer default 12)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_months integer := least(greatest(coalesce(p_months, 12), 3), 24);
  v_today date := (now() at time zone 'America/Mexico_City')::date;
  v_from date := (date_trunc('month', v_today) - make_interval(months => v_months - 1))::date;
  v_mf uuid := athlete3_private.mundo_fit_id();
begin
  if not exists (select 1 from athlete3_private.user_roles r where r.user_id = athlete3_private.require_user_id() and r.role = 'admin') then
    raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN';
  end if;
  return (
    with people as (
      select u.id, (u.created_at at time zone 'America/Mexico_City')::date as created_on
      from auth.users u
      where u.deleted_at is null
        and (coalesce(u.raw_user_meta_data->>'app', '') = 'athlete'
             or exists (select 1 from athlete3_private.gym_members m where m.user_id = u.id and m.gym_id <> v_mf))
    ),
    sess as (
      select w.user_id, w.local_date from athlete3.workout_sessions w
      where w.deleted_at is null and w.status = 'completed' and w.local_date >= v_from
        and w.user_id in (select id from people)
      union all
      select c.user_id, c.local_date from athlete3.cardio_sessions c
      where c.deleted_at is null and c.local_date >= v_from
        and c.user_id in (select id from people)
    ),
    months as (
      select generate_series(v_from, date_trunc('month', v_today)::date, interval '1 month')::date as m
    )
    select coalesce(jsonb_agg(jsonb_build_object(
        'month', to_char(mo.m, 'YYYY-MM'),
        'newUsers', (select count(*) from people p where date_trunc('month', p.created_on) = mo.m),
        'totalUsers', (select count(*) from people p where p.created_on < (mo.m + interval '1 month')::date),
        'trainedUsers', (select count(distinct s.user_id) from sess s where date_trunc('month', s.local_date) = mo.m),
        'sessions', (select count(*) from sess s where date_trunc('month', s.local_date) = mo.m),
        'newGyms', (select count(*) from athlete3.gyms g where g.id <> v_mf
                      and date_trunc('month', (g.created_at at time zone 'America/Mexico_City')::date) = mo.m)
      ) order by mo.m), '[]'::jsonb)
    from months mo
  );
end;
$$;
revoke all on function athlete3.platform_timeseries(integer) from public, anon;
grant execute on function athlete3.platform_timeseries(integer) to authenticated;
