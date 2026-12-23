-- Duelo entre dos personas (ATHLETE): una enseña un código y la otra lo acepta. Cada quien ve la figura, el nivel y la
-- racha del otro para compartir la imagen fuera de la app. No hay chat, perfiles ni lista de usuarios.
-- No viajan medidas en centímetros ni peso: solo la forma del dibujo. Todo se borra a las 24 horas.

create table if not exists athlete3_private.duels (
  code text primary key check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  owner_id uuid not null unique references auth.users (id) on delete cascade,  -- un duelo abierto por persona
  owner_card jsonb not null,
  rival_id uuid references auth.users (id) on delete cascade,
  rival_card jsonb,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours',
  check ((rival_id is null) = (rival_card is null)),
  check (rival_id is distinct from owner_id)
);
create index if not exists duels_rival_idx on athlete3_private.duels (rival_id) where rival_id is not null;
create index if not exists duels_expires_idx on athlete3_private.duels (expires_at);
alter table athlete3_private.duels enable row level security;
alter table athlete3_private.duels force row level security;
revoke all on athlete3_private.duels from public, anon, authenticated;

-- Copia solo lo permitido y con límites: lo que mande de más el teléfono se descarta.
create or replace function athlete3_private.clean_duel_card(p jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  v_name text := btrim(regexp_replace(coalesce(p->>'name', ''), '[[:cntrl:]<>]', '', 'g'));
  v_shape jsonb := '{}'::jsonb; v_parts jsonb := '{}'::jsonb; k text; n numeric;
begin
  if p is null or jsonb_typeof(p) <> 'object' or char_length(v_name) not between 1 and 14
     or coalesce(p->>'god', '') not in ('hercules', 'poseidon', 'apolo', 'hermes', 'eros', 'atenea', 'artemisa', 'afrodita')
     or coalesce(p->>'color', '') not in ('gold', 'blue', 'marble', 'fire') or coalesce(p->>'sex', '') not in ('m', 'f') then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED';
  end if;
  foreach k in array array['sh', 'lat', 'wa', 'hip', 'arm', 'th', 'calf'] loop
    if jsonb_typeof(p->'shape'->k) is distinct from 'number' then raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED'; end if;
    n := (p->'shape'->>k)::numeric;
    if n < 8 or n > 80 then raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED'; end if;
    v_shape := v_shape || jsonb_build_object(k, round(n, 1));
  end loop;
  foreach k in array array['shoulders', 'chest', 'arm', 'thigh'] loop
    if jsonb_typeof(p->'parts'->k) is distinct from 'number' then raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED'; end if;
    v_parts := v_parts || jsonb_build_object(k, round(least(1, greatest(0, (p->'parts'->>k)::numeric)), 2));
  end loop;
  if jsonb_typeof(p->'days') is distinct from 'number' or jsonb_typeof(p->'streak') is distinct from 'number'
     or (p->>'days')::numeric not between 0 and 20000 or (p->>'streak')::numeric not between 0 and 20000 then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED';
  end if;
  return jsonb_build_object('name', v_name, 'god', p->>'god', 'color', p->>'color', 'sex', p->>'sex', 'shape', v_shape, 'parts', v_parts,
    'days', floor((p->>'days')::numeric), 'streak', floor((p->>'streak')::numeric));
end;
$$;
revoke all on function athlete3_private.clean_duel_card(jsonb) from public, anon, authenticated;

create or replace function athlete3_private.duel_json(d athlete3_private.duels, p_uid uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('code', d.code, 'expiresAt', d.expires_at, 'mine', d.owner_id = p_uid,
    'me', case when d.owner_id = p_uid then d.owner_card else d.rival_card end,
    'rival', case when d.owner_id = p_uid then d.rival_card else d.owner_card end)
$$;
revoke all on function athlete3_private.duel_json(athlete3_private.duels, uuid) from public, anon, authenticated;

create or replace function athlete3_private.purge_duels()
returns void language sql security definer set search_path = '' as $$
  delete from athlete3_private.duels where expires_at <= now()
$$;
revoke all on function athlete3_private.purge_duels() from public, anon, authenticated;

-- La figura es solo para mayores de 18: si la ficha de salud dice otra cosa, no se comparte.
create or replace function athlete3_private.require_duel_user()
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := athlete3_private.require_user_id();
begin
  if exists (select 1 from athlete3_private.health_profiles h where h.user_id = v_uid
             and h.birth_date > ((now() at time zone 'America/Mexico_City')::date - interval '18 years')::date) then
    raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN', detail = 'solo mayores de 18 años';
  end if;
  return v_uid;
end;
$$;
revoke all on function athlete3_private.require_duel_user() from public, anon, authenticated;

create or replace function athlete3.create_duel(p_card jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := athlete3_private.require_duel_user();
  v_card jsonb := athlete3_private.clean_duel_card(p_card);
  v_code text; d athlete3_private.duels;
begin
  perform athlete3_private.consume_rate_limit('create_duel', 20, 3600);
  perform athlete3_private.purge_duels();
  delete from athlete3_private.duels where owner_id = v_uid;
  loop
    select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '') into v_code from generate_series(1, 6);
    exit when not exists (select 1 from athlete3_private.duels x where x.code = v_code);
  end loop;
  insert into athlete3_private.duels (code, owner_id, owner_card) values (v_code, v_uid, v_card) returning * into d;
  return athlete3_private.duel_json(d, v_uid);
end;
$$;
revoke all on function athlete3.create_duel(jsonb) from public, anon;
grant execute on function athlete3.create_duel(jsonb) to authenticated;

create or replace function athlete3.accept_duel(p_code text, p_card jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := athlete3_private.require_duel_user();
  v_card jsonb := athlete3_private.clean_duel_card(p_card);
  d athlete3_private.duels;
begin
  perform athlete3_private.consume_rate_limit('accept_duel', 20, 3600);
  select * into d from athlete3_private.duels where code = upper(btrim(coalesce(p_code, ''))) and expires_at > now() for update;
  -- Mismo error si no existe, venció o ya lo aceptó otra persona: no se puede averiguar nada probando códigos.
  if d.code is null or (d.rival_id is not null and d.rival_id <> v_uid) then
    raise exception using errcode = 'P0002', message = 'ATHLETE:NOT_FOUND';
  end if;
  if d.owner_id = v_uid then raise exception using errcode = '22023', message = 'ATHLETE:INVALID_STATE', detail = 'es tu propio código'; end if;
  update athlete3_private.duels set rival_id = v_uid, rival_card = v_card where code = d.code returning * into d;
  return athlete3_private.duel_json(d, v_uid);
end;
$$;
revoke all on function athlete3.accept_duel(text, jsonb) from public, anon;
grant execute on function athlete3.accept_duel(text, jsonb) to authenticated;

-- El duelo que yo abrí (para saber si ya lo aceptaron). null si no hay o venció.
create or replace function athlete3.my_duel()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := athlete3_private.require_user_id(); d athlete3_private.duels;
begin
  select * into d from athlete3_private.duels where owner_id = v_uid and expires_at > now();
  if d.code is null then return null; end if;
  return athlete3_private.duel_json(d, v_uid);
end;
$$;
revoke all on function athlete3.my_duel() from public, anon;
grant execute on function athlete3.my_duel() to authenticated;

-- Cerrar un duelo borra las dos tarjetas. Lo puede hacer cualquiera de los dos.
create or replace function athlete3.close_duel(p_code text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := athlete3_private.require_user_id();
begin
  delete from athlete3_private.duels where code = upper(btrim(coalesce(p_code, ''))) and v_uid in (owner_id, rival_id);
  return found;
end;
$$;
revoke all on function athlete3.close_duel(text) from public, anon;
grant execute on function athlete3.close_duel(text) to authenticated;

-- Limpieza cada hora, solo donde hay pg_cron.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.unschedule(jobid) from cron.job where jobname = 'athlete-duelos';
    perform cron.schedule('athlete-duelos', '25 * * * *', 'select athlete3_private.purge_duels()');
  end if;
end $$;
