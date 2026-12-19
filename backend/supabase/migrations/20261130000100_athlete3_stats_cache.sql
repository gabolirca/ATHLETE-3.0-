-- Escala para 10,000 socios: las cifras de todo el gimnasio se calculan una vez cada pocos minutos, no en cada
-- apertura de la app.
--   - gym_live (Inicio: "ahora en tu sede" y horas pico): caché de 5 min.
--   - challenge_status (reto del mes): la tabla por sede se cachea 5 min; lo tuyo (tus días) sigue al momento.
--   - panel_stats (panel): caché de 2 min por periodo, sede y tipo de usuario (recepción ve "en riesgo"; coach no).
--   Con p_now / p_today (pruebas) siempre se calcula al momento.
--   Si alguien ya está recalculando, los demás reciben el valor anterior en vez de recalcular todos a la vez.
--   Índices por fecha para que estas cuentas no recorran toda la tabla de sesiones.
--   Zonas horarias en tabla: validar una zona ya no lee archivos del servidor en cada fila sincronizada.

create table athlete3_private.stats_cache (
  key text primary key check (char_length(key) <= 120),
  value jsonb not null,
  computed_at timestamptz not null default now()
);
alter table athlete3_private.stats_cache enable row level security;
alter table athlete3_private.stats_cache force row level security;
grant all on athlete3_private.stats_cache to service_role;

create index if not exists workout_sessions_date_idx on athlete3.workout_sessions (local_date) where deleted_at is null;
create index if not exists workout_sessions_live_idx on athlete3.workout_sessions (started_at) where status = 'in_progress' and deleted_at is null;
create index if not exists cardio_sessions_date_idx on athlete3.cardio_sessions (local_date) where deleted_at is null;

-- Zonas horarias válidas en una tabla con índice. Antes is_valid_time_zone() leía pg_timezone_names, que recorre los
-- archivos de zonas del servidor en CADA llamada (~9 ms): se usa en las restricciones de cada sesión, cardio y perfil,
-- así que cada sincronización la pagaba por fila. Mismo resultado, ahora con una búsqueda por índice.
create table athlete3_private.time_zones (name text primary key);
insert into athlete3_private.time_zones (name) select distinct name from pg_catalog.pg_timezone_names;
alter table athlete3_private.time_zones enable row level security;
alter table athlete3_private.time_zones force row level security;
grant all on athlete3_private.time_zones to service_role;

create or replace function athlete3_private.is_valid_time_zone(tz text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select tz is not null and exists (select 1 from athlete3_private.time_zones z where z.name = tz)
$$;

-- Valor fresco (menor a p_ttl), o el anterior si otra transacción lo está recalculando; null = hay que calcular.
create function athlete3_private.cache_get(p_key text, p_ttl interval)
returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
declare
  r record;
begin
  select value, computed_at into r from athlete3_private.stats_cache where key = p_key;
  if found and r.computed_at > now() - p_ttl then return r.value; end if;
  if not pg_try_advisory_xact_lock(hashtext('stats_cache:' || p_key)) then
    return r.value; -- otro lo está calculando: el anterior sirve (null si nunca se calculó)
  end if;
  return null;
end;
$$;

create function athlete3_private.cache_put(p_key text, p_value jsonb)
returns jsonb
language sql
volatile
set search_path = ''
as $$
  insert into athlete3_private.stats_cache (key, value, computed_at) values (p_key, p_value, now())
  on conflict (key) do update set value = excluded.value, computed_at = excluded.computed_at;
  select p_value;
$$;

-- ---------- gym_live ----------
alter function athlete3.gym_live(timestamptz) rename to gym_live_fresh;
alter function athlete3.gym_live_fresh(timestamptz) set schema athlete3_private;
revoke all on function athlete3_private.gym_live_fresh(timestamptz) from public, anon, authenticated;

-- Mismo resultado, en una sola pasada: antes contaba 24 horas × sedes recorriendo las 4 semanas cada vez (~650 ms con
-- 10,000 socios); ahora agrupa una vez por sede y hora.
create or replace function athlete3_private.gym_live_fresh(p_now timestamptz default null)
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
    with s as materialized (select x.branch_slug, x.hour, count(*)::int n from athlete3_private.gym_sessions(v_today - 27, v_today) x group by 1, 2),
    live as materialized (
      select m.branch_slug, count(*)::int n from athlete3.workout_sessions w join athlete3_private.gym_members m on m.user_id = w.user_id
      where w.status = 'in_progress' and w.deleted_at is null and w.started_at between v_now - interval '3 hours' and v_now
      group by 1)
    select jsonb_agg(jsonb_build_object(
      'slug', b.slug,
      'now', coalesce((select l.n from live l where l.branch_slug = b.slug), 0),
      'byHour', (select jsonb_agg(coalesce((select s.n from s where s.branch_slug = b.slug and s.hour = h), 0) order by h) from generate_series(0, 23) h)
    ) order by b.position) from athlete3_private.gym_branches b where b.active), '[]'::jsonb);
end;
$$;
revoke all on function athlete3_private.gym_live_fresh(timestamptz) from public, anon, authenticated;

create function athlete3.gym_live(p_now timestamptz default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v jsonb;
begin
  perform athlete3_private.require_user_id();
  if p_now is not null then return athlete3_private.gym_live_fresh(p_now); end if;
  v := athlete3_private.cache_get('gym_live', interval '5 minutes');
  if v is not null then return v; end if;
  return athlete3_private.cache_put('gym_live', athlete3_private.gym_live_fresh(null));
end;
$$;

-- ---------- panel_stats ----------
alter function athlete3.panel_stats(integer, text, date) rename to panel_stats_fresh;
alter function athlete3.panel_stats_fresh(integer, text, date) set schema athlete3_private;
revoke all on function athlete3_private.panel_stats_fresh(integer, text, date) from public, anon, authenticated;

create function athlete3.panel_stats(p_days integer default 30, p_branch text default null, p_today date default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := athlete3_private.require_user_id();
  v_staff boolean := athlete3_private.is_staff(v_uid);
  v_key text;
  v jsonb;
begin
  -- El permiso se revisa siempre, también cuando hay caché.
  if not v_staff and not athlete3_private.has_role(v_uid, 'coach') then
    raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN', detail = 'solo recepción y coaches';
  end if;
  if p_today is not null then return athlete3_private.panel_stats_fresh(p_days, p_branch, p_today); end if;
  v_key := format('panel_stats:%s:%s:%s', least(greatest(coalesce(p_days, 30), 7), 90), coalesce(left(p_branch, 40), '*'), case when v_staff then 'staff' else 'coach' end);
  v := athlete3_private.cache_get(v_key, interval '2 minutes');
  if v is not null then return v; end if;
  return athlete3_private.cache_put(v_key, athlete3_private.panel_stats_fresh(p_days, p_branch, null));
end;
$$;

-- ---------- challenge_status ----------
-- Tabla por sede del mes (sin "mine", que depende de quién pregunta).
create function athlete3_private.challenge_branches(p_month date, p_end date, p_goal integer)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(b order by (b->>'avgDays')::numeric desc, b->>'name'), '[]'::jsonb) from (
    select jsonb_build_object(
      'slug', gb.slug, 'name', gb.name,
      'members', count(s.user_id),
      'participants', count(s.user_id) filter (where s.days > 0),
      'finishers', count(s.user_id) filter (where s.days >= p_goal),
      'totalDays', coalesce(sum(s.days), 0),
      'avgDays', case when count(s.user_id) = 0 then 0 else round(coalesce(sum(s.days), 0)::numeric / count(s.user_id), 1) end) as b
    from athlete3_private.gym_branches gb
    left join (
      select m.user_id, m.branch_slug, athlete3_private.trained_days(m.user_id, p_month, p_end) as days
      from athlete3_private.gym_members m
      where m.valid_until >= p_month
    ) s on s.branch_slug = gb.slug
    where gb.active
    group by gb.slug, gb.name, gb.position
  ) x;
$$;
revoke all on function athlete3_private.challenge_branches(date, date, integer) from public, anon, authenticated;

create or replace function athlete3.challenge_status(p_today date default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := athlete3_private.require_user_id();
  v_today date := coalesce(p_today, (now() at time zone 'America/Mexico_City')::date);
  v_month date := date_trunc('month', v_today)::date;
  v_end date := (date_trunc('month', v_today) + interval '1 month - 1 day')::date;
  v_ch athlete3_private.gym_challenges;
  v_goal integer;
  v_my_branch text;
  v_my_days integer;
  v_table jsonb;
  v_key text;
  v_completed integer;
begin
  select * into v_ch from athlete3_private.gym_challenges where month = v_month;
  v_goal := coalesce(v_ch.goal_days, 12);
  select branch_slug into v_my_branch from athlete3_private.gym_members where user_id = v_uid;
  v_my_days := athlete3_private.trained_days(v_uid, v_month, v_end);

  -- Meses anteriores en los que cumpliste el reto (máximo 24 hacia atrás).
  select count(*)::int into v_completed from generate_series(v_month - interval '24 months', v_month - interval '1 month', interval '1 month') m
    where athlete3_private.trained_days(v_uid, m::date, (m + interval '1 month - 1 day')::date)
      >= coalesce((select g.goal_days from athlete3_private.gym_challenges g where g.month = m::date), 12);

  if p_today is not null then
    v_table := athlete3_private.challenge_branches(v_month, v_end, v_goal);
  else
    v_key := format('challenge:%s:%s', v_month, v_goal);
    v_table := athlete3_private.cache_get(v_key, interval '5 minutes');
    if v_table is null then v_table := athlete3_private.cache_put(v_key, athlete3_private.challenge_branches(v_month, v_end, v_goal)); end if;
  end if;

  return jsonb_build_object(
    'month', v_month, 'title', coalesce(v_ch.title, 'Entrena ' || v_goal || ' días este mes'), 'goal', v_goal,
    'detail', v_ch.detail, 'daysLeft', v_end - v_today, 'myDays', v_my_days, 'done', v_my_days >= v_goal,
    'myBranch', v_my_branch, 'completedMonths', v_completed,
    'branches', coalesce((select jsonb_agg(b || jsonb_build_object('mine', b->>'slug' = v_my_branch) order by n)
      from jsonb_array_elements(v_table) with ordinality t(b, n)), '[]'::jsonb));
end;
$$;

revoke all on function athlete3_private.cache_get(text, interval) from public, anon, authenticated;
revoke all on function athlete3_private.cache_put(text, jsonb) from public, anon, authenticated;
revoke all on function athlete3.gym_live(timestamptz) from public, anon;
revoke all on function athlete3.panel_stats(integer, text, date) from public, anon;
grant execute on function athlete3.gym_live(timestamptz) to authenticated;
grant execute on function athlete3.panel_stats(integer, text, date) to authenticated;
