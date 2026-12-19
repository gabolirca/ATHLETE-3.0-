-- Ficha de salud del socio (PAR-Q + dolores por zona + condiciones + discapacidad) y fecha de nacimiento.
--   - Son datos de salud (sensibles): solo los ven el socio y los profesionales con vínculo vigente (coach o
--     nutriólogo). Recepción no. Se borran con la cuenta. El consentimiento ya se pide en el aviso de privacidad.
--   - Las listas válidas son las de shared/domain/src/health.ts; si cambian allá, cambian aquí.
--   - La fecha de nacimiento sirve para la edad en la ficha y para el aviso de cumpleaños.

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

-- ---------- Coach y nutriólogo (vínculo vigente) ----------
create function athlete3.pro_client_health(p_client_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := athlete3_private.require_user_id();
  h athlete3_private.health_profiles;
begin
  if not exists (select 1 from athlete3_private.pro_links l where l.professional_id = v_uid and l.client_id = p_client_id and l.ended_at is null) then
    raise exception using errcode = 'P0001', message = 'ATHLETE:NOT_FOUND', detail = 'no es tu atleta ni tu paciente';
  end if;
  select * into h from athlete3_private.health_profiles where user_id = p_client_id;
  return athlete3_private.health_json(h);
end;
$$;

-- Para la lista: de cada atleta o paciente vigente, si tiene algo que el profesional debe ver primero.
create function athlete3.pro_health_flags()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(h.user_id, jsonb_build_object(
    'parq', exists (select 1 from jsonb_each(h.answers->'parq') e where e.value = 'true'::jsonb),
    'clearance', h.answers->>'medicalClearance',
    'pains', jsonb_array_length(coalesce(h.answers->'pains', '[]'::jsonb)),
    'severe', exists (select 1 from jsonb_array_elements(coalesce(h.answers->'pains', '[]'::jsonb)) p where (p->>'level')::int = 3),
    'conditions', jsonb_array_length(coalesce(h.answers->'conditions', '[]'::jsonb)),
    'updatedAt', h.updated_at)), '{}'::jsonb)
  from athlete3_private.health_profiles h
  where h.user_id in (select l.client_id from athlete3_private.pro_links l where l.professional_id = auth.uid() and l.ended_at is null);
$$;

revoke all on function athlete3_private.clean_health(jsonb) from public, anon, authenticated;
revoke all on function athlete3_private.health_json(athlete3_private.health_profiles) from public, anon, authenticated;
revoke all on function athlete3.my_health() from public, anon;
revoke all on function athlete3.save_my_health(jsonb, date) from public, anon;
revoke all on function athlete3.pro_client_health(uuid) from public, anon;
revoke all on function athlete3.pro_health_flags() from public, anon;
grant execute on function athlete3.my_health() to authenticated;
grant execute on function athlete3.save_my_health(jsonb, date) to authenticated;
grant execute on function athlete3.pro_client_health(uuid) to authenticated;
grant execute on function athlete3.pro_health_flags() to authenticated;
