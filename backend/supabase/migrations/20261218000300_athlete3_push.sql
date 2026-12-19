-- =====================================================================================
-- ATHLETE 3.0 — Notificaciones push (Expo Push → APNs / FCM). Adaptado de Mundo Fit (20261128000300 + MF-04).
--   1. push_tokens: el token de cada teléfono, ligado a la cuenta con sesión en él. Se borra con la cuenta.
--   2. push_outbox: avisos pendientes, con textos fijos que crea la base (por ahora solo send_test_push; los
--      avisos de programas y recordatorios se agregan después). La función `enviar-avisos` los manda a Expo.
--   Nadie puede escribir avisos arbitrarios a otra persona.
-- =====================================================================================

create table athlete3_private.push_tokens (
  token text primary key check (token ~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,100}\]$'),
  user_id uuid not null references auth.users (id) on delete cascade,
  platform text not null check (platform in ('ios', 'android')),
  updated_at timestamptz not null default now()
);
create index push_tokens_user_idx on athlete3_private.push_tokens (user_id);
alter table athlete3_private.push_tokens enable row level security;
alter table athlete3_private.push_tokens force row level security;
grant all on athlete3_private.push_tokens to service_role;

create table athlete3_private.push_outbox (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  body text not null check (char_length(body) between 1 and 240),
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object'),
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index push_outbox_pending_idx on athlete3_private.push_outbox (id) where sent_at is null;
alter table athlete3_private.push_outbox enable row level security;
alter table athlete3_private.push_outbox force row level security;
grant all on athlete3_private.push_outbox to service_role;

create function athlete3_private.push_enqueue(p_user uuid, p_title text, p_body text, p_url text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into athlete3_private.push_outbox (user_id, title, body, data)
  select p_user, left(btrim(p_title), 80), left(btrim(p_body), 240), jsonb_build_object('kind', 'push', 'url', p_url)
  where p_user is not null and exists (select 1 from athlete3_private.push_tokens t where t.user_id = p_user);
$$;

-- ---------- App: registrar el teléfono ----------
create function athlete3.register_push_token(p_token text, p_platform text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN'; end if;
  if p_token is null or p_token !~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,100}\]$' or p_platform not in ('ios', 'android') then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'token inválido';
  end if;
  insert into athlete3_private.push_tokens (token, user_id, platform) values (p_token, v_uid, p_platform)
  on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform, updated_at = now();
  -- Máximo 10 teléfonos por cuenta: se quedan los más recientes.
  delete from athlete3_private.push_tokens where user_id = v_uid and token in (
    select token from athlete3_private.push_tokens where user_id = v_uid order by updated_at desc offset 10);
  return true;
end;
$$;

create function athlete3.unregister_push_token(p_token text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  with d as (delete from athlete3_private.push_tokens where token = p_token and user_id = auth.uid() returning 1)
  select exists (select 1 from d);
$$;

create function athlete3.send_test_push()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_n integer;
begin
  if v_uid is null then raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN'; end if;
  perform athlete3_private.consume_rate_limit('test_push', 10, 3600);
  select count(*) into v_n from athlete3_private.push_tokens where user_id = v_uid;
  perform athlete3_private.push_enqueue(v_uid, 'ATHLETE', 'Así te van a llegar los avisos de ATHLETE 💪', '/settings');
  return jsonb_build_object('devices', v_n);
end;
$$;

-- ---------- Servidor: tomar y limpiar ----------
create function athlete3.claim_push_batch(p_limit integer default 100)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v jsonb;
begin
  delete from athlete3_private.push_outbox where created_at < now() - interval '7 days';
  with batch as (
    select o.id from athlete3_private.push_outbox o
    where o.sent_at is null and o.created_at > now() - interval '1 day'
    order by o.id limit least(greatest(coalesce(p_limit, 100), 1), 500)
    for update skip locked
  ), marked as (
    update athlete3_private.push_outbox o set sent_at = now() from batch where o.id = batch.id
    returning o.id, o.user_id, o.title, o.body, o.data
  )
  select coalesce(jsonb_agg(jsonb_build_object('to', t.token, 'title', m.title, 'body', m.body, 'data', m.data) order by m.id), '[]'::jsonb)
  into v from marked m join athlete3_private.push_tokens t on t.user_id = m.user_id;
  return v;
end;
$$;

create function athlete3.drop_push_tokens(p_tokens text[])
returns integer
language sql
security definer
set search_path = ''
as $$
  with d as (delete from athlete3_private.push_tokens where token = any (p_tokens) returning 1) select count(*)::int from d;
$$;


-- Límite para "despertar" el envío desde una sesión.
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

revoke all on function athlete3_private.push_enqueue(uuid, text, text, text) from public, anon, authenticated;
revoke all on function athlete3.register_push_token(text, text) from public, anon;
revoke all on function athlete3.unregister_push_token(text) from public, anon;
revoke all on function athlete3.send_test_push() from public, anon;
revoke all on function athlete3.push_kick() from public, anon;
revoke all on function athlete3.claim_push_batch(integer) from public, anon, authenticated;
revoke all on function athlete3.drop_push_tokens(text[]) from public, anon, authenticated;
grant execute on function athlete3.register_push_token(text, text) to authenticated;
grant execute on function athlete3.unregister_push_token(text) to authenticated;
grant execute on function athlete3.send_test_push() to authenticated;
grant execute on function athlete3.push_kick() to authenticated;
grant execute on function athlete3.claim_push_batch(integer) to service_role;
grant execute on function athlete3.drop_push_tokens(text[]) to service_role;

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
