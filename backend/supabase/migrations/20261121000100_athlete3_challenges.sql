-- =====================================================================================
-- Mundo Fit · Retos mensuales por sede
--   - Cada mes hay un reto ("Entrena 12 días en diciembre"). Si recepción no define uno, aplica el de siempre (12 días).
--   - Cuenta DÍAS entrenados (fuerza o cardio terminados), no sesiones: entrenar dos veces el mismo día cuenta una.
--   - Las sedes compiten por el promedio de días entrenados por socio con membresía vigente. Solo se publican
--     totales por sede, nunca nombres ni datos de otra persona.
-- Aditiva: tabla y funciones nuevas.
-- =====================================================================================

create table athlete3_private.gym_challenges (
  month date primary key check (extract(day from month) = 1),
  title text check (title is null or char_length(btrim(title)) between 3 and 80),
  goal_days integer not null check (goal_days between 1 and 31),
  detail text check (detail is null or char_length(detail) <= 300),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
alter table athlete3_private.gym_challenges enable row level security;
alter table athlete3_private.gym_challenges force row level security;
grant all on athlete3_private.gym_challenges to service_role;

-- Días distintos con entrenamiento terminado de un usuario dentro de [desde, hasta].
create function athlete3_private.trained_days(p_uid uuid, p_from date, p_to date)
returns integer
language sql
stable
set search_path = ''
as $$
  select count(distinct d)::int from (
    select w.local_date as d from athlete3.workout_sessions w
      where w.user_id = p_uid and w.status = 'completed' and w.deleted_at is null and w.local_date between p_from and p_to
    union
    select c.local_date from athlete3.cardio_sessions c
      where c.user_id = p_uid and c.deleted_at is null and c.local_date between p_from and p_to
  ) x;
$$;

-- Estado del reto del mes: el mío y el de cada sede. `p_today` solo sirve para pruebas (por defecto, hoy en Pachuca/CDMX).
create function athlete3.challenge_status(p_today date default null)
returns jsonb
language plpgsql
stable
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
  v_branches jsonb;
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

  select coalesce(jsonb_agg(b order by (b->>'avgDays')::numeric desc, b->>'name'), '[]'::jsonb) into v_branches from (
    select jsonb_build_object(
      'slug', gb.slug, 'name', gb.name,
      'members', count(s.user_id),
      'participants', count(s.user_id) filter (where s.days > 0),
      'finishers', count(s.user_id) filter (where s.days >= v_goal),
      'totalDays', coalesce(sum(s.days), 0),
      'avgDays', case when count(s.user_id) = 0 then 0 else round(coalesce(sum(s.days), 0)::numeric / count(s.user_id), 1) end,
      'mine', gb.slug = v_my_branch) as b
    from athlete3_private.gym_branches gb
    left join (
      select m.user_id, m.branch_slug, athlete3_private.trained_days(m.user_id, v_month, v_end) as days
      from athlete3_private.gym_members m
      where m.valid_until >= v_month
    ) s on s.branch_slug = gb.slug
    where gb.active
    group by gb.slug, gb.name, gb.position
  ) x;

  return jsonb_build_object(
    'month', v_month, 'title', coalesce(v_ch.title, 'Entrena ' || v_goal || ' días este mes'), 'goal', v_goal,
    'detail', v_ch.detail, 'daysLeft', v_end - v_today, 'myDays', v_my_days, 'done', v_my_days >= v_goal,
    'myBranch', v_my_branch, 'completedMonths', v_completed, 'branches', v_branches);
end;
$$;

-- Recepción define el reto de un mes (o lo quita con p_goal null para volver al de siempre).
create function athlete3.staff_set_challenge(p_month date, p_goal integer, p_title text default null, p_detail text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_staff uuid := athlete3_private.require_staff();
  v_month date := date_trunc('month', p_month)::date;
begin
  if p_month is null then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'falta el mes';
  end if;
  if p_goal is null then
    delete from athlete3_private.gym_challenges where month = v_month;
    return jsonb_build_object('month', v_month, 'goal', 12, 'custom', false);
  end if;
  if p_goal not between 1 and 31 or (p_title is not null and char_length(btrim(p_title)) not between 3 and 80) or char_length(coalesce(p_detail, '')) > 300 then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'meta de 1 a 31 días; título de 3 a 80 letras';
  end if;
  insert into athlete3_private.gym_challenges (month, title, goal_days, detail, updated_by)
    values (v_month, nullif(btrim(p_title), ''), p_goal, nullif(btrim(p_detail), ''), v_staff)
    on conflict (month) do update set title = excluded.title, goal_days = excluded.goal_days, detail = excluded.detail,
      updated_at = now(), updated_by = excluded.updated_by;
  return jsonb_build_object('month', v_month, 'goal', p_goal, 'custom', true);
end;
$$;

revoke all on function athlete3_private.trained_days(uuid, date, date) from public;
revoke all on function athlete3.challenge_status(date) from public;
revoke all on function athlete3.staff_set_challenge(date, integer, text, text) from public;
grant execute on function athlete3.challenge_status(date) to authenticated;
grant execute on function athlete3.staff_set_challenge(date, integer, text, text) to authenticated;
