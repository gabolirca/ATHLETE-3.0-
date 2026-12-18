-- =====================================================================================
-- ATHLETE 3.0 — Ficha de salud (PAR-Q + molestias por zona + condiciones) y fecha de nacimiento.
-- Adaptado de Mundo Fit (20261203000100): solo la ve el propio usuario (no hay coach del gym).
-- Son datos de salud (sensibles): se guardan solo con el consentimiento del aviso (has_health_consent) y se borran
-- con la cuenta. Las listas válidas son las de shared/domain/src/health.ts; si cambian allá, cambian aquí.
-- =====================================================================================

create table athlete3_private.health_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  answers jsonb not null check (jsonb_typeof(answers) = 'object'),
  birth_date date,
  updated_at timestamptz not null default now()
);
alter table athlete3_private.health_profiles enable row level security;
alter table athlete3_private.health_profiles force row level security;
grant all on athlete3_private.health_profiles to service_role;

create function athlete3_private.clean_health(p jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  fail constant text := 'ATHLETE:VALIDATION_FAILED';
  v_parq jsonb := '{}'::jsonb;
  v_pains jsonb := '[]'::jsonb;
  v_conds jsonb := '[]'::jsonb;
  k text; v jsonb; x jsonb; c text;
  v_dis text; v_notes text; v_clear text;
begin
  if p is null or jsonb_typeof(p) <> 'object' then raise exception using errcode = '22023', message = fail, detail = 'ficha inválida'; end if;
  if p ? 'parq' then
    if jsonb_typeof(p->'parq') <> 'object' then raise exception using errcode = '22023', message = fail, detail = 'PAR-Q inválido'; end if;
    for k, v in select * from jsonb_each(p->'parq') loop
      if k not in ('heart', 'chest_pain', 'dizziness', 'chronic', 'medication', 'bone_joint', 'supervised') or jsonb_typeof(v) <> 'boolean' then
        raise exception using errcode = '22023', message = fail, detail = 'PAR-Q inválido';
      end if;
      v_parq := v_parq || jsonb_build_object(k, v);
    end loop;
  end if;
  if p ? 'pains' then
    if jsonb_typeof(p->'pains') <> 'array' or jsonb_array_length(p->'pains') > 12 then raise exception using errcode = '22023', message = fail, detail = 'máximo 12 dolores'; end if;
    for x in select * from jsonb_array_elements(p->'pains') loop
      if (x->>'zone') not in ('neck', 'shoulder', 'elbow', 'wrist', 'upper_back', 'lower_back', 'hip', 'knee', 'ankle')
         or coalesce(x->>'side', 'none') not in ('left', 'right', 'both', 'none')
         or (x->>'level') not in ('1', '2', '3') then
        raise exception using errcode = '22023', message = fail, detail = 'dolor inválido';
      end if;
      if exists (select 1 from jsonb_array_elements(v_pains) y where y->>'zone' = x->>'zone' and coalesce(y->>'side', '') = coalesce(x->>'side', '')) then continue; end if;
      v_pains := v_pains || jsonb_build_array(jsonb_build_object('zone', x->>'zone', 'side', x->'side', 'level', (x->>'level')::int));
    end loop;
  end if;
  if p ? 'conditions' then
    if jsonb_typeof(p->'conditions') <> 'array' then raise exception using errcode = '22023', message = fail, detail = 'condiciones inválidas'; end if;
    for c in select distinct jsonb_array_elements_text(p->'conditions') loop
      if c not in ('sciatica', 'herniated_disc', 'scoliosis', 'arthritis', 'recent_surgery', 'hypertension', 'diabetes', 'asthma',
                   'heart_condition', 'pregnancy', 'postpartum', 'osteoporosis') then
        raise exception using errcode = '22023', message = fail, detail = 'condición desconocida';
      end if;
      v_conds := v_conds || to_jsonb(c);
    end loop;
  end if;
  v_dis := nullif(btrim(coalesce(p->>'disability', '')), '');
  v_notes := nullif(btrim(coalesce(p->>'notes', '')), '');
  v_clear := p->>'medicalClearance';
  if char_length(coalesce(v_dis, '')) > 200 or char_length(coalesce(v_notes, '')) > 500 then raise exception using errcode = '22023', message = fail, detail = 'texto muy largo'; end if;
  if v_clear is not null and v_clear not in ('yes', 'no') then raise exception using errcode = '22023', message = fail, detail = 'autorización inválida'; end if;
  return jsonb_build_object('parq', v_parq, 'pains', v_pains, 'conditions', v_conds, 'disability', v_dis, 'medicalClearance', v_clear, 'notes', v_notes);
end;
$$;

create function athlete3_private.health_json(h athlete3_private.health_profiles)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select case when h.user_id is null then null else jsonb_build_object('answers', h.answers, 'birthDate', h.birth_date, 'updatedAt', h.updated_at) end;
$$;

-- ---------- Socio ----------
create function athlete3.my_health()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  h athlete3_private.health_profiles;
begin
  select * into h from athlete3_private.health_profiles where user_id = athlete3_private.require_user_id();
  return athlete3_private.health_json(h);
end;
$$;

create function athlete3.save_my_health(p_answers jsonb, p_birth_date date default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := athlete3_private.require_user_id();
  v_today date := (now() at time zone 'America/Mexico_City')::date;
  h athlete3_private.health_profiles;
begin
  if not athlete3_private.has_health_consent(v_uid) then
    raise exception using errcode = '42501', message = 'ATHLETE:INVALID_STATE', detail = 'falta aceptar el aviso de privacidad (datos de salud)';
  end if;
  perform athlete3_private.consume_rate_limit('save_health', 30, 3600);
  if p_birth_date is not null and (p_birth_date > v_today - interval '10 years' or p_birth_date < v_today - interval '100 years') then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'fecha de nacimiento inválida';
  end if;
  insert into athlete3_private.health_profiles (user_id, answers, birth_date, updated_at)
  values (v_uid, athlete3_private.clean_health(p_answers), p_birth_date, now())
  on conflict (user_id) do update set answers = excluded.answers, birth_date = excluded.birth_date, updated_at = now()
  returning * into h;
  return athlete3_private.health_json(h);
end;
$$;


revoke all on function athlete3.my_health() from public, anon;
revoke all on function athlete3.save_my_health(jsonb, date) from public, anon;
revoke all on function athlete3_private.clean_health(jsonb) from public, anon, authenticated;
revoke all on function athlete3_private.health_json(athlete3_private.health_profiles) from public, anon, authenticated;
grant execute on function athlete3.my_health() to authenticated;
grant execute on function athlete3.save_my_health(jsonb, date) to authenticated;

-- ---------- Cierre de privilegios (se repite en cada lote) ----------
revoke execute on all functions in schema athlete3 from public, anon;
revoke execute on all functions in schema athlete3_private from public, anon;
revoke all on all tables in schema athlete3 from public, anon;
revoke all on all tables in schema athlete3_private from public, anon;
revoke all on all sequences in schema athlete3 from public, anon;
revoke all on all sequences in schema athlete3_private from public, anon;

do $$
declare
  r record;
begin
  -- 1) Toda tabla con RLS habilitado y forzado.
  for r in
    select n.nspname, c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('athlete3', 'athlete3_private') and c.relkind in ('r', 'p')
      and not (c.relrowsecurity and c.relforcerowsecurity)
  loop
    raise exception 'Tabla sin RLS forzado: %.%', r.nspname, r.relname;
  end loop;

  -- 2) Ninguna tabla accesible por anon.
  for r in
    select n.nspname, c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('athlete3', 'athlete3_private') and c.relkind in ('r', 'p', 'v', 'm')
      and (has_table_privilege('anon', c.oid, 'select, insert, update, delete, truncate, references, trigger'))
  loop
    raise exception 'Tabla accesible por anon: %.%', r.nspname, r.relname;
  end loop;

  -- 3) Ninguna función ejecutable por anon (cubre también PUBLIC).
  for r in
    select n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('athlete3', 'athlete3_private') and has_function_privilege('anon', p.oid, 'execute')
  loop
    raise exception 'Función ejecutable por anon: %.%', r.nspname, r.proname;
  end loop;

  -- 4) Ningún privilegio DELETE/TRUNCATE para authenticated (el borrado es lógico).
  for r in
    select n.nspname, c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('athlete3', 'athlete3_private') and c.relkind in ('r', 'p')
      and (has_table_privilege('authenticated', c.oid, 'delete') or has_table_privilege('authenticated', c.oid, 'truncate'))
  loop
    raise exception 'authenticated puede borrar físicamente: %.%', r.nspname, r.relname;
  end loop;

  -- 5) Toda función SECURITY DEFINER con search_path fijado.
  for r in
    select n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('athlete3', 'athlete3_private') and p.prosecdef
      and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) cfg where cfg like 'search_path=%')
  loop
    raise exception 'SECURITY DEFINER sin search_path: %.%', r.nspname, r.proname;
  end loop;

  -- 6) Nada nuevo en public creado por estas migraciones (heurística: objetos con prefijo athlete).
  for r in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname ilike 'athlete%'
  loop
    raise exception 'Objeto ATHLETE en public: %', r.relname;
  end loop;
end $$;
