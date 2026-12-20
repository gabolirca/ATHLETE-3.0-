-- =====================================================================================
-- Mundo Fit · Citas con el nutriólogo (después también coach)
--   - El profesional marca su disponibilidad por día de la semana y sede (horario local de Pachuca/CDMX).
--   - El socio ve los huecos libres de 30 min (hasta 30 días) y aparta uno desde la app; puede cancelar
--     hasta 24 h antes. El profesional ve su agenda en el panel, puede alargar a 1 h, marcar asistió /
--     no asistió, cancelar en cualquier momento y agendar él mismo a un paciente suyo.
--   - Sin empalmes: cada cita se valida contra las demás del mismo profesional (con candado por profesional).
-- Aditiva: tablas y funciones nuevas.
-- =====================================================================================

create table athlete3_private.pro_availability (
  id uuid primary key default gen_random_uuid(),
  professional_id uuid not null references auth.users (id) on delete cascade,
  weekday integer not null check (weekday between 1 and 7),          -- 1 = lunes … 7 = domingo
  start_time time not null,
  end_time time not null,
  branch_slug text references athlete3_private.gym_branches (slug) on delete set null,
  check (end_time > start_time and end_time - start_time >= interval '30 minutes')
);
create index pro_availability_pro_idx on athlete3_private.pro_availability (professional_id, weekday);

create table athlete3_private.appointments (
  id uuid primary key default gen_random_uuid(),
  professional_id uuid not null references auth.users (id) on delete cascade,
  client_id uuid not null references auth.users (id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'booked' check (status in ('booked', 'done', 'no_show', 'cancelled')),
  branch_slug text references athlete3_private.gym_branches (slug) on delete set null,
  note text check (note is null or char_length(note) <= 300),
  pro_note text check (pro_note is null or char_length(pro_note) <= 1000),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  cancelled_at timestamptz,
  cancelled_by uuid references auth.users (id) on delete set null,
  check (ends_at > starts_at and ends_at - starts_at <= interval '3 hours'),
  check (professional_id <> client_id)
);
create index appointments_pro_idx on athlete3_private.appointments (professional_id, starts_at);
create index appointments_client_idx on athlete3_private.appointments (client_id, starts_at);

do $$
declare t text;
begin
  foreach t in array array['pro_availability', 'appointments'] loop
    execute format('alter table athlete3_private.%I enable row level security', t);
    execute format('alter table athlete3_private.%I force row level security', t);
    execute format('grant all on athlete3_private.%I to service_role', t);
  end loop;
end $$;

create function athlete3_private.require_pro()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  v_uid uuid := athlete3_private.require_user_id();
begin
  if not (athlete3_private.has_role(v_uid, 'nutritionist') or athlete3_private.has_role(v_uid, 'coach')) then
    raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN', detail = 'solo nutriólogos y coaches';
  end if;
  return v_uid;
end;
$$;

create function athlete3_private.appt_json(a athlete3_private.appointments, p_for_pro boolean)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object('id', a.id, 'startsAt', a.starts_at, 'endsAt', a.ends_at, 'minutes', extract(epoch from a.ends_at - a.starts_at)::int / 60,
    'status', a.status, 'branch', a.branch_slug, 'branchName', (select b.name from athlete3_private.gym_branches b where b.slug = a.branch_slug),
    'note', a.note)
  || case when p_for_pro then jsonb_build_object('clientId', a.client_id, 'clientName', athlete3_private.display_name_of(a.client_id),
         'clientEmail', (select u.email from auth.users u where u.id = a.client_id), 'proNote', a.pro_note)
     else jsonb_build_object('professionalId', a.professional_id, 'professionalName', athlete3_private.display_name_of(a.professional_id),
         'canCancel', a.status = 'booked' and a.starts_at - now() >= interval '24 hours') end
$$;

-- ¿Se empalma [p_from, p_to) con otra cita vigente del profesional?
create function athlete3_private.appt_overlaps(p_pro uuid, p_from timestamptz, p_to timestamptz, p_except uuid default null)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (select 1 from athlete3_private.appointments a where a.professional_id = p_pro and a.status <> 'cancelled'
    and a.id is distinct from p_except and a.starts_at < p_to and a.ends_at > p_from)
$$;

-- Huecos de 30 min que caben en la disponibilidad, entre [p_from, p_from + p_days).
create function athlete3_private.appt_free_slots(p_pro uuid, p_from date, p_days integer, p_after timestamptz)
returns table (starts_at timestamptz, branch_slug text)
language sql
stable
set search_path = ''
as $$
  select s.ts, r.branch_slug
  from generate_series(p_from, p_from + (p_days - 1), interval '1 day') d
  join athlete3_private.pro_availability r on r.professional_id = p_pro and r.weekday = extract(isodow from d)::int
  cross join lateral generate_series(d::date + r.start_time, d::date + r.end_time - interval '30 minutes', interval '30 minutes') t
  cross join lateral (select (t at time zone 'America/Mexico_City') as ts) s
  where s.ts > p_after and not athlete3_private.appt_overlaps(p_pro, s.ts, s.ts + interval '30 minutes')
  order by s.ts
$$;

-- Socio: profesionales con agenda abierta.
create function athlete3.appointment_pros()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform athlete3_private.require_user_id();
  return coalesce((select jsonb_agg(jsonb_build_object('userId', p.professional_id, 'name', athlete3_private.display_name_of(p.professional_id),
      'role', case when athlete3_private.has_role(p.professional_id, 'nutritionist') then 'nutritionist' else 'coach' end,
      'branches', (select jsonb_agg(distinct b.name) from athlete3_private.pro_availability r join athlete3_private.gym_branches b on b.slug = r.branch_slug
                   where r.professional_id = p.professional_id)))
    from (select distinct r.professional_id from athlete3_private.pro_availability r) p
    where athlete3_private.has_role(p.professional_id, 'nutritionist') or athlete3_private.has_role(p.professional_id, 'coach')), '[]'::jsonb);
end;
$$;

-- Socio: huecos libres por día (hora local "16:30"), desde hoy hasta 30 días.
create function athlete3.appointment_slots(p_pro uuid, p_from date default null, p_days integer default 14)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := now();
  v_today date := (v_now at time zone 'America/Mexico_City')::date;
  v_from date := greatest(coalesce(p_from, v_today), v_today);
  v_days integer := least(greatest(coalesce(p_days, 14), 1), 31 - (v_from - v_today));
begin
  perform athlete3_private.require_user_id();
  if v_days < 1 then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('date', day, 'slots', slots) order by day) from (
    select (s.starts_at at time zone 'America/Mexico_City')::date as day,
           jsonb_agg(jsonb_build_object('startsAt', s.starts_at, 'time', to_char(s.starts_at at time zone 'America/Mexico_City', 'HH24:MI'), 'branch', s.branch_slug) order by s.starts_at) as slots
    from athlete3_private.appt_free_slots(p_pro, v_from, v_days, v_now + interval '30 minutes') s
    group by 1) x), '[]'::jsonb);
end;
$$;

-- Socio: apartar un hueco de 30 min.
create function athlete3.book_appointment(p_pro uuid, p_starts_at timestamptz, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := athlete3_private.require_user_id();
  v_now timestamptz := now();
  v_today date := (v_now at time zone 'America/Mexico_City')::date;
  v_branch text;
  v_row athlete3_private.appointments;
begin
  if p_pro = v_uid then raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'no puedes agendarte contigo'; end if;
  if char_length(coalesce(p_note, '')) > 300 then raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'nota de máximo 300 letras'; end if;
  perform athlete3_private.consume_rate_limit('book_appointment', 10, 3600);
  perform pg_advisory_xact_lock(hashtext('appt:' || p_pro::text));
  if (select count(*) from athlete3_private.appointments a where a.client_id = v_uid and a.professional_id = p_pro
      and a.status = 'booked' and a.starts_at > v_now) >= 2 then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'ya tienes 2 citas próximas con este profesional';
  end if;
  select s.branch_slug into v_branch from athlete3_private.appt_free_slots(p_pro, (p_starts_at at time zone 'America/Mexico_City')::date, 1, v_now + interval '30 minutes') s
    where s.starts_at = p_starts_at and (p_starts_at at time zone 'America/Mexico_City')::date <= v_today + 30;
  if not found then
    raise exception using errcode = 'P0001', message = 'ATHLETE:CONFLICT', detail = 'ese horario ya no está disponible';
  end if;
  insert into athlete3_private.appointments (professional_id, client_id, starts_at, ends_at, branch_slug, note, created_by)
  values (p_pro, v_uid, p_starts_at, p_starts_at + interval '30 minutes', v_branch, nullif(btrim(p_note), ''), v_uid) returning * into v_row;
  return athlete3_private.appt_json(v_row, false);
end;
$$;

-- Socio (hasta 24 h antes) o profesional (cuando sea): cancelar.
create function athlete3.cancel_appointment(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := athlete3_private.require_user_id();
  v_now timestamptz := now();
  a athlete3_private.appointments;
begin
  select * into a from athlete3_private.appointments where id = p_id and (client_id = v_uid or professional_id = v_uid) for update;
  if a.id is null then raise exception using errcode = 'P0002', message = 'ATHLETE:NOT_FOUND'; end if;
  if a.status <> 'booked' then raise exception using errcode = 'P0001', message = 'ATHLETE:INVALID_STATE', detail = 'la cita ya no está activa'; end if;
  if a.client_id = v_uid and a.professional_id <> v_uid and a.starts_at - v_now < interval '24 hours' then
    raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN', detail = 'faltan menos de 24 horas: avisa directamente a tu profesional';
  end if;
  update athlete3_private.appointments set status = 'cancelled', cancelled_at = v_now, cancelled_by = v_uid where id = p_id returning * into a;
  return athlete3_private.appt_json(a, a.professional_id = v_uid);
end;
$$;

-- Socio: sus citas (próximas y las últimas 10).
create function athlete3.my_appointments()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := athlete3_private.require_user_id();
begin
  return coalesce((select jsonb_agg(x.j order by x.starts_at) from (
    (select a.starts_at, athlete3_private.appt_json(a, false) j from athlete3_private.appointments a where a.client_id = v_uid and a.ends_at >= now())
    union all
    (select a.starts_at, athlete3_private.appt_json(a, false) from athlete3_private.appointments a where a.client_id = v_uid and a.ends_at < now() order by a.starts_at desc limit 10)
  ) x), '[]'::jsonb);
end;
$$;

-- Profesional: su agenda entre dos fechas (locales).
create function athlete3.pro_agenda(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := athlete3_private.require_pro();
begin
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 62 then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'rango de fechas de máximo 2 meses';
  end if;
  return coalesce((select jsonb_agg(athlete3_private.appt_json(a, true) order by a.starts_at) from athlete3_private.appointments a
    where a.professional_id = v_uid and a.starts_at >= (p_from::timestamp at time zone 'America/Mexico_City')
      and a.starts_at < ((p_to + 1)::timestamp at time zone 'America/Mexico_City')), '[]'::jsonb);
end;
$$;

create function athlete3.pro_get_availability()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := athlete3_private.require_pro();
begin
  return coalesce((select jsonb_agg(jsonb_build_object('weekday', r.weekday, 'start', to_char(r.start_time, 'HH24:MI'), 'end', to_char(r.end_time, 'HH24:MI'), 'branch', r.branch_slug)
    order by r.weekday, r.start_time) from athlete3_private.pro_availability r where r.professional_id = v_uid), '[]'::jsonb);
end;
$$;

-- Reemplaza toda la disponibilidad: [{weekday 1-7, start "16:00", end "20:00", branch}] (máximo 21 bloques).
create function athlete3.pro_set_availability(p_rules jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := athlete3_private.require_pro();
  r jsonb;
begin
  if p_rules is null or jsonb_typeof(p_rules) <> 'array' or jsonb_array_length(p_rules) > 21 then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'máximo 21 horarios';
  end if;
  delete from athlete3_private.pro_availability where professional_id = v_uid;
  for r in select * from jsonb_array_elements(p_rules) loop
    if coalesce(r->>'weekday', '') !~ '^[1-7]$' or coalesce(r->>'start', '') !~ '^([01][0-9]|2[0-3]):(00|30)$' or coalesce(r->>'end', '') !~ '^([01][0-9]|2[0-3]):(00|30)$'
       or (r->>'end')::time <= (r->>'start')::time
       or (r->>'branch' is not null and not exists (select 1 from athlete3_private.gym_branches b where b.slug = r->>'branch')) then
      raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'horario no válido (en punto o y media, el fin después del inicio)';
    end if;
    insert into athlete3_private.pro_availability (professional_id, weekday, start_time, end_time, branch_slug)
    values (v_uid, (r->>'weekday')::int, (r->>'start')::time, (r->>'end')::time, r->>'branch');
  end loop;
  return athlete3.pro_get_availability();
end;
$$;

-- Profesional: cambiar estado, duración (15–120 min) o su nota de una cita suya.
create function athlete3.pro_update_appointment(p_id uuid, p_status text default null, p_minutes integer default null, p_pro_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := athlete3_private.require_pro();
  a athlete3_private.appointments;
begin
  perform pg_advisory_xact_lock(hashtext('appt:' || v_uid::text));
  select * into a from athlete3_private.appointments where id = p_id and professional_id = v_uid for update;
  if a.id is null then raise exception using errcode = 'P0002', message = 'ATHLETE:NOT_FOUND'; end if;
  if p_status is not null and p_status not in ('booked', 'done', 'no_show', 'cancelled') then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'estado no válido';
  end if;
  if p_minutes is not null and (p_minutes not between 15 and 120 or p_minutes % 15 <> 0) then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'duración de 15 a 120 minutos';
  end if;
  if char_length(coalesce(p_pro_note, '')) > 1000 then raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'nota de máximo 1000 letras'; end if;
  if p_minutes is not null and coalesce(p_status, a.status) <> 'cancelled'
     and athlete3_private.appt_overlaps(v_uid, a.starts_at, a.starts_at + make_interval(mins => p_minutes), a.id) then
    raise exception using errcode = 'P0001', message = 'ATHLETE:CONFLICT', detail = 'se empalma con otra cita';
  end if;
  update athlete3_private.appointments set
    status = coalesce(p_status, status),
    ends_at = case when p_minutes is null then ends_at else starts_at + make_interval(mins => p_minutes) end,
    pro_note = case when p_pro_note is null then pro_note else nullif(btrim(p_pro_note), '') end,
    cancelled_at = case when p_status = 'cancelled' and status <> 'cancelled' then now() when p_status is not null and p_status <> 'cancelled' then null else cancelled_at end,
    cancelled_by = case when p_status = 'cancelled' and status <> 'cancelled' then v_uid when p_status is not null and p_status <> 'cancelled' then null else cancelled_by end
  where id = p_id returning * into a;
  return athlete3_private.appt_json(a, true);
end;
$$;

-- Profesional: agendar él mismo a un paciente/atleta suyo (por teléfono o en persona), sin depender de la disponibilidad.
create function athlete3.pro_book_for(p_client_id uuid, p_starts_at timestamptz, p_minutes integer default 30, p_branch text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := athlete3_private.require_pro();
  v_row athlete3_private.appointments;
begin
  if not exists (select 1 from athlete3_private.pro_links l where l.professional_id = v_uid and l.client_id = p_client_id and l.ended_at is null) then
    raise exception using errcode = 'P0002', message = 'ATHLETE:NOT_FOUND', detail = 'no es tu paciente';
  end if;
  if p_minutes is null or p_minutes not between 15 and 120 or p_minutes % 15 <> 0 or p_starts_at is null or p_starts_at < now() - interval '1 day' then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'fecha y duración de 15 a 120 minutos';
  end if;
  perform pg_advisory_xact_lock(hashtext('appt:' || v_uid::text));
  if athlete3_private.appt_overlaps(v_uid, p_starts_at, p_starts_at + make_interval(mins => p_minutes)) then
    raise exception using errcode = 'P0001', message = 'ATHLETE:CONFLICT', detail = 'se empalma con otra cita';
  end if;
  insert into athlete3_private.appointments (professional_id, client_id, starts_at, ends_at, branch_slug, created_by)
  values (v_uid, p_client_id, p_starts_at, p_starts_at + make_interval(mins => p_minutes),
    coalesce(p_branch, (select r.branch_slug from athlete3_private.pro_availability r where r.professional_id = v_uid and r.branch_slug is not null limit 1)), v_uid)
  returning * into v_row;
  return athlete3_private.appt_json(v_row, true);
end;
$$;

revoke all on function athlete3_private.require_pro() from public, authenticated;
revoke all on function athlete3_private.appt_json(athlete3_private.appointments, boolean) from public, authenticated;
revoke all on function athlete3_private.appt_overlaps(uuid, timestamptz, timestamptz, uuid) from public, authenticated;
revoke all on function athlete3_private.appt_free_slots(uuid, date, integer, timestamptz) from public, authenticated;
do $$
declare f text;
begin
  foreach f in array array['appointment_pros()', 'appointment_slots(uuid, date, integer)', 'book_appointment(uuid, timestamptz, text)',
    'cancel_appointment(uuid)', 'my_appointments()', 'pro_agenda(date, date)', 'pro_get_availability()', 'pro_set_availability(jsonb)',
    'pro_update_appointment(uuid, text, integer, text)', 'pro_book_for(uuid, timestamptz, integer, text)'] loop
    execute format('revoke all on function athlete3.%s from public', f);
    execute format('grant execute on function athlete3.%s to authenticated', f);
  end loop;
end $$;
