-- =====================================================================================
-- Mundo Fit · Rutinas del gimnasio (las edita recepción desde el panel; todos los socios las ven en la app)
--   - Cada rutina: nombre, enfoque, minutos, ícono de zona (pierna, pecho…), etiquetas de músculo con color y
--     la lista de ejercicios del catálogo (por slug) con series, repeticiones y descanso.
--   - Se siembran las 4 de prueba que traía la app para que recepción las edite o las borre.
--   - `version` cambia con cada edición: la app así sabe que debe rehacer la copia del socio.
-- Aditiva: tabla y funciones nuevas.
-- =====================================================================================

create table athlete3_private.gym_routines (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 40),
  focus text check (focus is null or char_length(focus) <= 60),
  minutes integer not null default 45 check (minutes between 10 and 180),
  zone text not null default 'libre' check (zone in ('pierna', 'pecho', 'espalda', 'hombro', 'brazo', 'abdomen', 'cardio', 'libre')),
  tags jsonb not null default '[]' check (jsonb_typeof(tags) = 'array' and jsonb_array_length(tags) <= 4),
  exercises jsonb not null check (jsonb_typeof(exercises) = 'array' and jsonb_array_length(exercises) between 1 and 15),
  position integer not null default 0,
  active boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
alter table athlete3_private.gym_routines enable row level security;
alter table athlete3_private.gym_routines force row level security;
grant all on athlete3_private.gym_routines to service_role;

create function athlete3_private.routine_json(r athlete3_private.gym_routines)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object('id', r.id, 'name', r.name, 'focus', r.focus, 'minutes', r.minutes, 'zone', r.zone,
    'tags', r.tags, 'exercises', r.exercises, 'position', r.position, 'active', r.active,
    'version', floor(extract(epoch from r.updated_at) * 1000)::bigint)
$$;

-- Socios: las rutinas activas, en orden.
create function athlete3.gym_routines()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform athlete3_private.require_user_id();
  return coalesce((select jsonb_agg(athlete3_private.routine_json(r) order by r.position, r.name)
    from athlete3_private.gym_routines r where r.active), '[]'::jsonb);
end;
$$;

-- Recepción: todas (también las ocultas).
create function athlete3.staff_list_routines()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform athlete3_private.require_staff();
  return coalesce((select jsonb_agg(athlete3_private.routine_json(r) order by r.position, r.name)
    from athlete3_private.gym_routines r), '[]'::jsonb);
end;
$$;

-- Crear (sin id) o editar (con id). Valida todo: ejercicios del catálogo, series, reps, descanso, etiquetas.
create function athlete3.staff_save_routine(p_routine jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_staff uuid := athlete3_private.require_staff();
  v_id uuid;
  v_ex jsonb := '[]'::jsonb;
  v_tags jsonb := '[]'::jsonb;
  e jsonb;
  t jsonb;
  v_row athlete3_private.gym_routines;
  bad text := null;
begin
  if p_routine is null or jsonb_typeof(p_routine) <> 'object' then bad := 'rutina vacía'; end if;
  if bad is null and (jsonb_typeof(p_routine->'exercises') <> 'array' or jsonb_array_length(p_routine->'exercises') not between 1 and 15) then
    bad := 'de 1 a 15 ejercicios';
  end if;
  if bad is null then
    for e in select * from jsonb_array_elements(p_routine->'exercises') loop
      if not exists (select 1 from athlete3.exercises x where x.slug = e->>'slug' and x.user_id is null and x.deleted_at is null) then
        bad := 'ejercicio no encontrado: ' || coalesce(e->>'slug', '?'); exit;
      end if;
      if (e->>'sets') !~ '^\d+$' or (e->>'sets')::int not between 1 and 10
         or (e->>'reps') !~ '^\d+$' or (e->>'reps')::int not between 1 and 50
         or (e->>'restSeconds') !~ '^\d+$' or (e->>'restSeconds')::int not between 15 and 600 then
        bad := 'series 1–10, repeticiones 1–50 y descanso 15–600 s'; exit;
      end if;
      v_ex := v_ex || jsonb_build_array(jsonb_build_object('slug', e->>'slug', 'sets', (e->>'sets')::int, 'reps', (e->>'reps')::int, 'restSeconds', (e->>'restSeconds')::int));
    end loop;
  end if;
  if bad is null and p_routine ? 'tags' then
    if jsonb_typeof(p_routine->'tags') <> 'array' or jsonb_array_length(p_routine->'tags') > 4 then bad := 'máximo 4 etiquetas';
    else
      for t in select * from jsonb_array_elements(p_routine->'tags') loop
        if char_length(btrim(coalesce(t->>'label', ''))) not between 1 and 20 or coalesce(t->>'tone', '') not in ('red', 'green', 'amber') then
          bad := 'etiqueta no válida'; exit;
        end if;
        v_tags := v_tags || jsonb_build_array(jsonb_build_object('label', btrim(t->>'label'), 'tone', t->>'tone'));
      end loop;
    end if;
  end if;
  if bad is null and char_length(btrim(coalesce(p_routine->>'name', ''))) not between 2 and 40 then bad := 'nombre de 2 a 40 letras'; end if;
  if bad is null and coalesce(p_routine->>'zone', 'libre') not in ('pierna', 'pecho', 'espalda', 'hombro', 'brazo', 'abdomen', 'cardio', 'libre') then bad := 'ícono no válido'; end if;
  if bad is null and (coalesce(p_routine->>'minutes', '45') !~ '^\d+$' or coalesce(p_routine->>'minutes', '45')::int not between 10 and 180) then bad := 'duración de 10 a 180 min'; end if;
  if bad is null and char_length(coalesce(p_routine->>'focus', '')) > 60 then bad := 'enfoque de máximo 60 letras'; end if;
  if bad is not null then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = bad;
  end if;

  v_id := nullif(p_routine->>'id', '')::uuid;
  if v_id is null then
    insert into athlete3_private.gym_routines (name, focus, minutes, zone, tags, exercises, position, active, updated_by)
    values (btrim(p_routine->>'name'), nullif(btrim(p_routine->>'focus'), ''), coalesce((p_routine->>'minutes')::int, 45),
      coalesce(p_routine->>'zone', 'libre'), v_tags, v_ex,
      coalesce((p_routine->>'position')::int, (select coalesce(max(position), 0) + 1 from athlete3_private.gym_routines)),
      coalesce((p_routine->>'active')::boolean, true), v_staff)
    returning * into v_row;
  else
    update athlete3_private.gym_routines set name = btrim(p_routine->>'name'), focus = nullif(btrim(p_routine->>'focus'), ''),
      minutes = coalesce((p_routine->>'minutes')::int, minutes), zone = coalesce(p_routine->>'zone', zone), tags = v_tags, exercises = v_ex,
      position = coalesce((p_routine->>'position')::int, position), active = coalesce((p_routine->>'active')::boolean, active),
      updated_at = now(), updated_by = v_staff
    where id = v_id returning * into v_row;
    if v_row.id is null then raise exception using errcode = 'P0002', message = 'ATHLETE:NOT_FOUND'; end if;
  end if;
  return athlete3_private.routine_json(v_row);
end;
$$;

create function athlete3.staff_delete_routine(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform athlete3_private.require_staff();
  delete from athlete3_private.gym_routines where id = p_id;
  return found;
end;
$$;

-- Orden en que las ven los socios (la primera es "la de hoy" para quien empieza).
create function athlete3.staff_order_routines(p_ids uuid[])
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform athlete3_private.require_staff();
  update athlete3_private.gym_routines r set position = o.ord
    from unnest(p_ids) with ordinality as o(id, ord) where r.id = o.id;
  return true;
end;
$$;

-- Las 4 de prueba que traía la app (recepción las puede editar o borrar).
insert into athlete3_private.gym_routines (name, focus, minutes, zone, tags, exercises, position) values
  ('Pierna', 'Cuádriceps, femoral y glúteo', 50, 'pierna',
   '[{"label":"Cuádriceps","tone":"red"},{"label":"Femoral","tone":"green"},{"label":"Glúteo","tone":"amber"}]',
   '[{"slug":"leg-press","sets":4,"reps":10,"restSeconds":120},{"slug":"back-squat","sets":4,"reps":8,"restSeconds":120},{"slug":"leg-extension","sets":3,"reps":12,"restSeconds":90},{"slug":"lying-leg-curl","sets":3,"reps":12,"restSeconds":90},{"slug":"hip-thrust","sets":3,"reps":10,"restSeconds":90},{"slug":"standing-calf-raise","sets":3,"reps":15,"restSeconds":60}]', 1),
  ('Pecho y tríceps', 'Empuje', 45, 'pecho',
   '[{"label":"Pecho","tone":"red"},{"label":"Tríceps","tone":"amber"},{"label":"Hombro","tone":"green"}]',
   '[{"slug":"bench-press","sets":4,"reps":8,"restSeconds":120},{"slug":"incline-dumbbell-press","sets":3,"reps":10,"restSeconds":90},{"slug":"pec-deck","sets":3,"reps":12,"restSeconds":90},{"slug":"dip","sets":3,"reps":10,"restSeconds":90},{"slug":"triceps-pushdown","sets":3,"reps":12,"restSeconds":60},{"slug":"overhead-triceps-extension","sets":3,"reps":12,"restSeconds":60}]', 2),
  ('Espalda y bíceps', 'Jalón', 45, 'espalda',
   '[{"label":"Espalda","tone":"green"},{"label":"Bíceps","tone":"amber"}]',
   '[{"slug":"lat-pulldown","sets":4,"reps":10,"restSeconds":90},{"slug":"seated-cable-row","sets":4,"reps":10,"restSeconds":90},{"slug":"one-arm-dumbbell-row","sets":3,"reps":10,"restSeconds":90},{"slug":"face-pull","sets":3,"reps":15,"restSeconds":60},{"slug":"barbell-curl","sets":3,"reps":10,"restSeconds":60},{"slug":"hammer-curl","sets":3,"reps":12,"restSeconds":60}]', 3),
  ('Hombro y abdomen', 'Deltoides y core', 40, 'hombro',
   '[{"label":"Hombro","tone":"amber"},{"label":"Abdomen","tone":"green"}]',
   '[{"slug":"overhead-press","sets":4,"reps":8,"restSeconds":120},{"slug":"dumbbell-shoulder-press","sets":3,"reps":10,"restSeconds":90},{"slug":"lateral-raise","sets":4,"reps":12,"restSeconds":60},{"slug":"crunch","sets":3,"reps":15,"restSeconds":60},{"slug":"lying-leg-raise","sets":3,"reps":12,"restSeconds":60}]', 4);

revoke all on function athlete3_private.routine_json(athlete3_private.gym_routines) from public;
revoke all on function athlete3.gym_routines() from public;
revoke all on function athlete3.staff_list_routines() from public;
revoke all on function athlete3.staff_save_routine(jsonb) from public;
revoke all on function athlete3.staff_delete_routine(uuid) from public;
revoke all on function athlete3.staff_order_routines(uuid[]) from public;
grant execute on function athlete3.gym_routines() to authenticated;
grant execute on function athlete3.staff_list_routines() to authenticated;
grant execute on function athlete3.staff_save_routine(jsonb) to authenticated;
grant execute on function athlete3.staff_delete_routine(uuid) to authenticated;
grant execute on function athlete3.staff_order_routines(uuid[]) to authenticated;
