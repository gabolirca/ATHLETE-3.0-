-- Correcciones de la auditoría previa a tiendas (MF-02, MF-03, MF-04).
--
-- MF-02: la ficha de salud (dato sensible, LFPDPPP art. 8) solo se guarda o se muestra al profesional si el socio
--   aceptó el aviso con consentimiento de datos de salud. Lo revisa el servidor, no solo la app.
-- MF-03: la cuenta del dueño no se borra con un toque, pero sí puede SOLICITAR el borrado desde la app
--   (Apple 5.1.1(v): iniciar la eliminación dentro de la app). LIRCA la atiende y la borra a mano.
-- MF-04: avisos push: la app y el panel solo pueden empujar la cola unas cuantas veces por minuto.

create function athlete3_private.has_health_consent(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from athlete3_private.privacy_consents c where c.user_id = p_user and c.health_data);
$$;
revoke all on function athlete3_private.has_health_consent(uuid) from public, anon, authenticated;

create or replace function athlete3.save_my_health(p_answers jsonb, p_birth_date date default null)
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

create or replace function athlete3.pro_client_health(p_client_id uuid)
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
  if not athlete3_private.has_health_consent(p_client_id) then return null; end if;
  select * into h from athlete3_private.health_profiles where user_id = p_client_id;
  return athlete3_private.health_json(h);
end;
$$;

create or replace function athlete3.pro_health_flags()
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
  where h.user_id in (select l.client_id from athlete3_private.pro_links l where l.professional_id = auth.uid() and l.ended_at is null)
    and athlete3_private.has_health_consent(h.user_id);
$$;

-- ---------- MF-03: solicitud de borrado (cuentas que no se borran solas: el dueño) ----------
create table athlete3_private.deletion_requests (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text,
  requested_at timestamptz not null default now()
);
alter table athlete3_private.deletion_requests enable row level security;
alter table athlete3_private.deletion_requests force row level security;
grant all on athlete3_private.deletion_requests to service_role;

create function athlete3.request_account_deletion()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := athlete3_private.require_user_id();
  v_at timestamptz;
begin
  perform athlete3_private.consume_rate_limit('delete_request', 5, 3600);
  insert into athlete3_private.deletion_requests (user_id, email)
  values (v_uid, (select u.email from auth.users u where u.id = v_uid))
  on conflict (user_id) do update set requested_at = athlete3_private.deletion_requests.requested_at
  returning requested_at into v_at;
  return jsonb_build_object('requestedAt', v_at);
end;
$$;
revoke all on function athlete3.request_account_deletion() from public, anon;
grant execute on function athlete3.request_account_deletion() to authenticated;

-- ---------- MF-04: límite para empujar la cola de avisos desde una sesión ----------
create function athlete3.push_kick()
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform athlete3_private.consume_rate_limit('push_kick', 30, 60);
end;
$$;
revoke all on function athlete3.push_kick() from public, anon;
grant execute on function athlete3.push_kick() to authenticated;
