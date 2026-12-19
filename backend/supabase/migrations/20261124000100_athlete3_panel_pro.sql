-- =====================================================================================
-- Mundo Fit · Coach y nutriólogo trabajan desde el PANEL WEB (la app queda solo para el socio + chat)
--   1. Plantillas de rutina del coach (athlete3_private.coach_templates): las arma en el panel y las reutiliza.
--   2. coach_assign_routine: el coach arma una rutina en el panel (ejercicios del catálogo por slug) y se escribe
--      directamente como rutina en la cuenta del atleta (le llega por su sincronización normal, marcada con su nombre).
--      Ya no hace falta que el coach la tenga primero en su propia app.
--   El nutriólogo ya tenía todo por RPC (pro_list_clients, pro_get_client_plan, pro_assign_plan): el panel las usa tal cual.
-- Aditiva: tabla y funciones nuevas.
-- =====================================================================================

-- Valida y limpia la lista de ejercicios: [{slug, sets 1–10, reps 1–50, restSeconds 15–600}], de 1 a 15.
create function athlete3_private.clean_routine_exercises(p jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  e jsonb;
  out jsonb := '[]'::jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'array' or jsonb_array_length(p) not between 1 and 15 then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'de 1 a 15 ejercicios';
  end if;
  for e in select * from jsonb_array_elements(p) loop
    if not exists (select 1 from athlete3.exercises x where x.slug = e->>'slug' and x.user_id is null and x.deleted_at is null) then
      raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'ejercicio no encontrado: ' || coalesce(e->>'slug', '?');
    end if;
    if coalesce(e->>'sets', '') !~ '^\d+$' or (e->>'sets')::int not between 1 and 10
       or coalesce(e->>'reps', '') !~ '^\d+$' or (e->>'reps')::int not between 1 and 50
       or coalesce(e->>'restSeconds', '') !~ '^\d+$' or (e->>'restSeconds')::int not between 15 and 600 then
      raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'series 1–10, repeticiones 1–50 y descanso 15–600 s';
    end if;
    out := out || jsonb_build_array(jsonb_build_object('slug', e->>'slug', 'sets', (e->>'sets')::int, 'reps', (e->>'reps')::int, 'restSeconds', (e->>'restSeconds')::int));
  end loop;
  return out;
end;
$$;

create function athlete3_private.clean_routine_name(p text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
begin
  if char_length(btrim(coalesce(p, ''))) not between 2 and 60 then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'nombre de 2 a 60 letras';
  end if;
  return btrim(p);
end;
$$;

-- ---------------------------------------------------------------------------------
-- 1. Plantillas del coach
-- ---------------------------------------------------------------------------------
create table athlete3_private.coach_templates (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 60),
  notes text check (notes is null or char_length(notes) <= 500),
  exercises jsonb not null check (jsonb_typeof(exercises) = 'array'),
  updated_at timestamptz not null default now()
);
create index coach_templates_coach_idx on athlete3_private.coach_templates (coach_id);
alter table athlete3_private.coach_templates enable row level security;
alter table athlete3_private.coach_templates force row level security;
grant all on athlete3_private.coach_templates to service_role;

create function athlete3.coach_list_templates()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := athlete3_private.require_coach();
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'notes', t.notes, 'exercises', t.exercises, 'updatedAt', t.updated_at)
    order by t.name) from athlete3_private.coach_templates t where t.coach_id = v_uid), '[]'::jsonb);
end;
$$;

create function athlete3.coach_save_template(p_template jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := athlete3_private.require_coach();
  v_name text := athlete3_private.clean_routine_name(p_template->>'name');
  v_ex jsonb := athlete3_private.clean_routine_exercises(p_template->'exercises');
  v_notes text := nullif(btrim(coalesce(p_template->>'notes', '')), '');
  v_id uuid := nullif(p_template->>'id', '')::uuid;
begin
  if char_length(coalesce(v_notes, '')) > 500 then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'notas de máximo 500 letras';
  end if;
  if v_id is null then
    if (select count(*) from athlete3_private.coach_templates where coach_id = v_uid) >= 200 then
      raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'máximo 200 plantillas';
    end if;
    insert into athlete3_private.coach_templates (coach_id, name, notes, exercises) values (v_uid, v_name, v_notes, v_ex) returning id into v_id;
  else
    update athlete3_private.coach_templates set name = v_name, notes = v_notes, exercises = v_ex, updated_at = now()
      where id = v_id and coach_id = v_uid;
    if not found then raise exception using errcode = 'P0002', message = 'ATHLETE:NOT_FOUND'; end if;
  end if;
  return jsonb_build_object('id', v_id);
end;
$$;

create function athlete3.coach_delete_template(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := athlete3_private.require_coach();
begin
  delete from athlete3_private.coach_templates where id = p_id and coach_id = v_uid;
  return found;
end;
$$;

-- ---------------------------------------------------------------------------------
-- 2. Asignar una rutina armada en el panel
-- ---------------------------------------------------------------------------------
create function athlete3.coach_assign_routine(p_client_id uuid, p_routine jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := athlete3_private.require_coach();
  v_name text;
  v_ex jsonb;
  v_notes text;
  v_plan uuid := gen_random_uuid();
  v_day uuid := gen_random_uuid();
  e jsonb;
  i integer := 0;
begin
  perform athlete3_private.require_scope_link(v_uid, p_client_id, 'training');
  perform athlete3_private.consume_rate_limit('coach_assign', 60, 3600);
  v_name := athlete3_private.clean_routine_name(p_routine->>'name');
  v_ex := athlete3_private.clean_routine_exercises(p_routine->'exercises');
  v_notes := nullif(btrim(coalesce(p_routine->>'notes', '')), '');
  if char_length(coalesce(v_notes, '')) > 500 then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'notas de máximo 500 letras';
  end if;

  insert into athlete3.training_plans (id, user_id, name, description, status, kind, assigned_by, assigned_by_name)
  values (v_plan, p_client_id, v_name, v_notes, 'active', 'routine', v_uid, athlete3_private.display_name_of(v_uid));
  insert into athlete3.training_days (id, user_id, plan_id, position, name, kind)
  values (v_day, p_client_id, v_plan, 0, v_name, 'training');
  for e in select * from jsonb_array_elements(v_ex) loop
    insert into athlete3.training_day_exercises (id, user_id, training_day_id, exercise_id, position, target_sets, target_reps_min, target_reps_max, target_rest_seconds)
    values (gen_random_uuid(), p_client_id, v_day, (select x.id from athlete3.exercises x where x.slug = e->>'slug' and x.user_id is null and x.deleted_at is null),
      i, (e->>'sets')::int, (e->>'reps')::int, (e->>'reps')::int, (e->>'restSeconds')::int);
    i := i + 1;
  end loop;
  return jsonb_build_object('planId', v_plan);
end;
$$;

revoke all on function athlete3_private.clean_routine_exercises(jsonb) from public, authenticated;
revoke all on function athlete3_private.clean_routine_name(text) from public, authenticated;
revoke all on function athlete3.coach_list_templates() from public;
revoke all on function athlete3.coach_save_template(jsonb) from public;
revoke all on function athlete3.coach_delete_template(uuid) from public;
revoke all on function athlete3.coach_assign_routine(uuid, jsonb) from public;
grant execute on function athlete3.coach_list_templates() to authenticated;
grant execute on function athlete3.coach_save_template(jsonb) to authenticated;
grant execute on function athlete3.coach_delete_template(uuid) to authenticated;
grant execute on function athlete3.coach_assign_routine(uuid, jsonb) to authenticated;
