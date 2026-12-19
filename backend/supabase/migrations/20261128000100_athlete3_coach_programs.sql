-- Rutinas del coach por días y bloques (formato de las hojas de Mundo Fit).
--   1. athlete3_private.clean_program(jsonb): valida y limpia un programa armado en el panel.
--        { name, notes, days: [ { name, notes, blocks: [ { restSeconds, exercises: [ { slug, sets, reps, weightKg, notes } ] } ] } ] }
--      Un bloque con 1 ejercicio es serie normal; con 2 es biserie y con 3 o 4 triserie/circuito ("VS").
--      `reps` es texto libre: "12", "10-12", "12/10/8", "al fallo". Si es número o rango se guarda como objetivo;
--      lo demás va a la nota que ve el socio.
--   2. Plantillas: coach_templates.program guarda el programa completo; coach_save_program las crea o edita.
--   3. coach_assign_program: crea el programa (plan kind 'program') directo en la cuenta del atleta.
--      Biserie = bloque 'sets' con `rounds` (vueltas): la app alterna A → B → descanso.

alter table athlete3_private.coach_templates add column program jsonb check (program is null or jsonb_typeof(program) = 'object');

create function athlete3_private.clean_program(p jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_days jsonb := '[]'::jsonb;
  v_blocks jsonb;
  v_ex jsonb;
  d jsonb; b jsonb; e jsonb;
  v_name text; v_notes text; v_reps text; v_dn text;
  v_sets integer; v_rest integer; v_weight numeric; v_total integer;
  fail constant text := 'ATHLETE:VALIDATION_FAILED';
begin
  if p is null or jsonb_typeof(p) <> 'object' then raise exception using errcode = '22023', message = fail, detail = 'programa inválido'; end if;
  v_name := athlete3_private.clean_routine_name(p->>'name');
  v_notes := nullif(btrim(coalesce(p->>'notes', '')), '');
  if char_length(coalesce(v_notes, '')) > 500 then raise exception using errcode = '22023', message = fail, detail = 'indicaciones de máximo 500 letras'; end if;
  if jsonb_typeof(p->'days') <> 'array' or jsonb_array_length(p->'days') not between 1 and 7 then
    raise exception using errcode = '22023', message = fail, detail = 'de 1 a 7 días';
  end if;
  for d in select * from jsonb_array_elements(p->'days') loop
    v_dn := btrim(coalesce(d->>'name', ''));
    if char_length(v_dn) not between 1 and 60 then raise exception using errcode = '22023', message = fail, detail = 'cada día necesita nombre (máximo 60 letras)'; end if;
    if jsonb_typeof(d->'blocks') <> 'array' or jsonb_array_length(d->'blocks') not between 1 and 15 then
      raise exception using errcode = '22023', message = fail, detail = format('«%s»: de 1 a 15 bloques', v_dn);
    end if;
    v_blocks := '[]'::jsonb; v_total := 0;
    for b in select * from jsonb_array_elements(d->'blocks') loop
      if jsonb_typeof(b->'exercises') <> 'array' or jsonb_array_length(b->'exercises') not between 1 and 4 then
        raise exception using errcode = '22023', message = fail, detail = format('«%s»: cada bloque lleva de 1 a 4 ejercicios', v_dn);
      end if;
      v_rest := nullif(b->>'restSeconds', '')::numeric::integer;
      if v_rest is not null and v_rest not between 0 and 600 then raise exception using errcode = '22023', message = fail, detail = 'descanso de 0 a 600 segundos'; end if;
      v_ex := '[]'::jsonb;
      for e in select * from jsonb_array_elements(b->'exercises') loop
        if not exists (select 1 from athlete3.exercises x where x.slug = e->>'slug' and x.user_id is null and x.deleted_at is null) then
          raise exception using errcode = '22023', message = fail, detail = format('ejercicio desconocido: %s', coalesce(e->>'slug', '—'));
        end if;
        v_sets := nullif(e->>'sets', '')::numeric::integer;
        if v_sets is null or v_sets not between 1 and 10 then raise exception using errcode = '22023', message = fail, detail = format('«%s»: series de 1 a 10 en cada ejercicio', v_dn); end if;
        v_reps := nullif(btrim(coalesce(e->>'reps', '')), '');
        if char_length(coalesce(v_reps, '')) > 20 then raise exception using errcode = '22023', message = fail, detail = 'repeticiones: máximo 20 letras'; end if;
        v_weight := nullif(e->>'weightKg', '')::numeric;
        if v_weight is not null and v_weight not between 0 and 500 then raise exception using errcode = '22023', message = fail, detail = 'peso de 0 a 500 kg'; end if;
        if char_length(coalesce(e->>'notes', '')) > 120 then raise exception using errcode = '22023', message = fail, detail = 'nota del ejercicio: máximo 120 letras'; end if;
        v_ex := v_ex || jsonb_build_object('slug', e->>'slug', 'sets', v_sets, 'reps', v_reps, 'weightKg', v_weight,
          'notes', nullif(btrim(coalesce(e->>'notes', '')), ''));
        v_total := v_total + 1;
      end loop;
      v_blocks := v_blocks || jsonb_build_object('restSeconds', v_rest, 'exercises', v_ex);
    end loop;
    if v_total > 25 then raise exception using errcode = '22023', message = fail, detail = format('«%s»: máximo 25 ejercicios por día', v_dn); end if;
    if char_length(coalesce(d->>'notes', '')) > 300 then raise exception using errcode = '22023', message = fail, detail = 'nota del día: máximo 300 letras'; end if;
    v_days := v_days || jsonb_build_object('name', v_dn, 'notes', nullif(btrim(coalesce(d->>'notes', '')), ''), 'blocks', v_blocks);
  end loop;
  return jsonb_build_object('name', v_name, 'notes', v_notes, 'days', v_days);
end;
$$;

-- "12" → 12–12; "10-12" / "10 a 12" → 10–12; otra cosa (al fallo, 12/10/8) → sin objetivo numérico.
create function athlete3_private.reps_range(p text)
returns integer[]
language sql
immutable
set search_path = ''
as $$
  select case
    when p ~ '^\s*\d{1,3}\s*$' and btrim(p)::int between 1 and 1000 then array[btrim(p)::int, btrim(p)::int]
    when p ~ '^\s*\d{1,3}\s*(-|–|a)\s*\d{1,3}\s*$' then (
      select case when m[1]::int between 1 and 1000 and m[2]::int between m[1]::int and 1000 then array[m[1]::int, m[2]::int] end
      from regexp_match(p, '(\d{1,3})\s*(?:-|–|a)\s*(\d{1,3})') as m)
    else null
  end;
$$;

create or replace function athlete3.coach_list_templates()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := athlete3_private.require_coach();
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'notes', t.notes, 'exercises', t.exercises,
      'program', t.program, 'updatedAt', t.updated_at)
    order by t.name) from athlete3_private.coach_templates t where t.coach_id = v_uid), '[]'::jsonb);
end;
$$;

create function athlete3.coach_save_program(p_id uuid, p_program jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := athlete3_private.require_coach();
  v_p jsonb := athlete3_private.clean_program(p_program);
  v_id uuid := p_id;
begin
  if v_id is null then
    if (select count(*) from athlete3_private.coach_templates where coach_id = v_uid) >= 200 then
      raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'máximo 200 plantillas';
    end if;
    insert into athlete3_private.coach_templates (coach_id, name, notes, exercises, program)
    values (v_uid, v_p->>'name', v_p->>'notes', '[]'::jsonb, v_p) returning id into v_id;
  else
    update athlete3_private.coach_templates set name = v_p->>'name', notes = v_p->>'notes', exercises = '[]'::jsonb, program = v_p, updated_at = now()
      where id = v_id and coach_id = v_uid;
    if not found then raise exception using errcode = 'P0002', message = 'ATHLETE:NOT_FOUND'; end if;
  end if;
  return jsonb_build_object('id', v_id);
end;
$$;

create function athlete3.coach_assign_program(p_client_id uuid, p_program jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := athlete3_private.require_coach();
  v_p jsonb;
  v_plan uuid := gen_random_uuid();
  v_day uuid; v_block uuid;
  d jsonb; b jsonb; e jsonb;
  di integer := 0; bi integer; ei integer; xi integer; n integer;
  v_range integer[]; v_note text; v_rest integer; v_rounds integer;
begin
  perform athlete3_private.require_scope_link(v_uid, p_client_id, 'training');
  perform athlete3_private.consume_rate_limit('coach_assign', 60, 3600);
  v_p := athlete3_private.clean_program(p_program);

  insert into athlete3.training_plans (id, user_id, name, description, status, kind, assigned_by, assigned_by_name)
  values (v_plan, p_client_id, v_p->>'name', v_p->>'notes', 'active', 'program', v_uid, athlete3_private.display_name_of(v_uid));
  for d in select * from jsonb_array_elements(v_p->'days') loop
    v_day := gen_random_uuid();
    insert into athlete3.training_days (id, user_id, plan_id, position, name, kind, modality, notes)
    values (v_day, p_client_id, v_plan, di, d->>'name', 'training', 'strength', d->>'notes');
    bi := 0; xi := 0;
    for b in select * from jsonb_array_elements(d->'blocks') loop
      v_block := gen_random_uuid();
      n := jsonb_array_length(b->'exercises');
      v_rest := (b->>'restSeconds')::int;
      v_rounds := case when n > 1 then (select max((x->>'sets')::int) from jsonb_array_elements(b->'exercises') x) end;
      insert into athlete3.training_blocks (id, user_id, training_day_id, position, name, kind, format, rounds, rest_seconds)
      values (v_block, p_client_id, v_day, bi, case n when 1 then format('%s', bi + 1) when 2 then format('%s · Biserie', bi + 1) else format('%s · Triserie', bi + 1) end,
        'strength', 'sets', v_rounds, v_rest);
      ei := 0;
      for e in select * from jsonb_array_elements(b->'exercises') loop
        v_range := athlete3_private.reps_range(e->>'reps');
        v_note := nullif(concat_ws(' · ', case when v_range is null then e->>'reps' end, e->>'notes'), '');
        insert into athlete3.training_day_exercises (id, user_id, training_day_id, exercise_id, position, block_id,
          target_sets, target_reps_min, target_reps_max, target_weight_kg, target_rest_seconds, notes)
        values (gen_random_uuid(), p_client_id, v_day,
          (select x.id from athlete3.exercises x where x.slug = e->>'slug' and x.user_id is null and x.deleted_at is null),
          xi, v_block, (e->>'sets')::int, v_range[1], v_range[2], (e->>'weightKg')::numeric,
          -- En la biserie se pasa directo al siguiente ejercicio; el descanso va al cerrar la vuelta.
          case when n > 1 and ei < n - 1 then 0 else v_rest end, v_note);
        ei := ei + 1; xi := xi + 1;
      end loop;
      bi := bi + 1;
    end loop;
    di := di + 1;
  end loop;
  return jsonb_build_object('planId', v_plan);
end;
$$;

revoke all on function athlete3_private.clean_program(jsonb) from public, authenticated;
revoke all on function athlete3_private.reps_range(text) from public, authenticated;
revoke all on function athlete3.coach_save_program(uuid, jsonb) from public;
revoke all on function athlete3.coach_assign_program(uuid, jsonb) from public;
grant execute on function athlete3.coach_save_program(uuid, jsonb) to authenticated;
grant execute on function athlete3.coach_assign_program(uuid, jsonb) to authenticated;
