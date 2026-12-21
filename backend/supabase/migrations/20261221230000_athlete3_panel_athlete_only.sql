-- El panel nuevo es solo de ATHLETE: Mundo Fit tiene su propio panel y aquí no aparece
-- (ni en la lista de gimnasios ni en los números de la plataforma).
-- "Vigente" en ATHLETE:
--   * por gimnasio: mientras el gimnasio asociado no lo dé de baja (sigue en sus socios);
--   * individual: mientras su pago esté al corriente (suscripción de tienda vigente).
-- Prueba y cortesía se cuentan aparte.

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
      where g.id <> athlete3_private.mundo_fit_id()
        and (v_admin or exists (select 1 from athlete3_private.gym_staff s where s.gym_id = g.id and s.user_id = v_uid))), '[]'::jsonb));
end;
$$;

create or replace function athlete3.platform_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'America/Mexico_City')::date;
  v_mf uuid := athlete3_private.mundo_fit_id();
begin
  if not exists (select 1 from athlete3_private.user_roles r where r.user_id = athlete3_private.require_user_id() and r.role = 'admin') then
    raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN';
  end if;
  return (
    with gym_linked as (  -- socios de gimnasios asociados a ATHLETE (no Mundo Fit)
      select distinct m.user_id from athlete3_private.gym_members m where m.gym_id <> v_mf
    ),
    ent as (
      select e.user_id, e.source from athlete3_private.entitlements e where e.expires_at is null or e.expires_at > now()
    ),
    people as (  -- usuarios de ATHLETE: se registraron en la app ATHLETE o son socios de un gym asociado
      select u.id, u.created_at,
        greatest(u.last_sign_in_at,
          (select max(greatest(s.created_at, s.updated_at, s.refreshed_at::timestamptz)) from auth.sessions s where s.user_id = u.id)) as last_seen
      from auth.users u
      where u.deleted_at is null
        and (coalesce(u.raw_user_meta_data->>'app', '') = 'athlete' or u.id in (select user_id from gym_linked))
    ),
    trained as (
      select w.user_id, w.local_date from athlete3.workout_sessions w
      where w.deleted_at is null and w.status = 'completed' and w.local_date > v_today - 30
      union
      select c.user_id, c.local_date from athlete3.cardio_sessions c
      where c.deleted_at is null and c.local_date > v_today - 30
    ),
    vig as (
      select p.id,
        p.id in (select user_id from gym_linked) as by_gym,
        exists (select 1 from ent e where e.user_id = p.id and e.source = 'store_subscription') as paid,
        exists (select 1 from ent e where e.user_id = p.id and e.source = 'trial') as trial,
        exists (select 1 from ent e where e.user_id = p.id and e.source = 'courtesy') as courtesy
      from people p
    )
    select jsonb_build_object(
      'today', v_today,
      'users', (select jsonb_build_object(
          'total', count(*),
          'newWeek', count(*) filter (where created_at > now() - interval '7 days'),
          'newMonth', count(*) filter (where created_at > now() - interval '30 days'),
          'activeDay', count(*) filter (where last_seen > now() - interval '1 day'),
          'activeWeek', count(*) filter (where last_seen > now() - interval '7 days'),
          'activeMonth', count(*) filter (where last_seen > now() - interval '30 days')) from people),
      'trained', jsonb_build_object(
          'week', (select count(distinct t.user_id) from trained t where t.user_id in (select id from people) and t.local_date > v_today - 7),
          'month', (select count(distinct t.user_id) from trained t where t.user_id in (select id from people))),
      'current', (select jsonb_build_object(
          'total', count(*) filter (where by_gym or paid),
          'byGym', count(*) filter (where by_gym),
          'paid', count(*) filter (where paid and not by_gym),
          'trial', count(*) filter (where trial and not by_gym and not paid),
          'courtesy', count(*) filter (where courtesy and not by_gym and not paid),
          'noPlan', count(*) filter (where not by_gym and not paid and not trial and not courtesy)) from vig),
      'gyms', (select jsonb_build_object('total', count(*), 'active', count(*) filter (where g.status = 'active'))
               from athlete3.gyms g where g.id <> v_mf))
  );
end;
$$;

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
    ) order by g.name) from athlete3.gyms g where g.id <> athlete3_private.mundo_fit_id()), '[]'::jsonb);
end;
$$;
