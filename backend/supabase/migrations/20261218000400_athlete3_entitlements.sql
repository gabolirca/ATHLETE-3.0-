-- =====================================================================================
-- ATHLETE 3.0 — Versión completa: un solo interruptor con varias fuentes.
--   * store_subscription: suscripción dentro de la app (Apple/Google). La escribe el servidor (webhook de la tienda
--     o de RevenueCat) con la llave de servicio; la app nunca la escribe.
--   * gym_membership: un gimnasio asociado la incluye en su membresía (se cobra fuera de la app). Para el modelo
--     multi-gimnasio (ver diseño del 18-dic-2026); por ahora solo la escribe el servidor.
--   * courtesy: el dueño del panel la regala por N días (testers, coaches, promociones).
--   * trial: prueba gratis de 7 días, una sola vez por cuenta.
--   La app lee my_entitlement(); "full" = alguna fuente vigente.
-- =====================================================================================

create table athlete3_private.entitlements (
  user_id uuid not null references auth.users (id) on delete cascade,
  source text not null check (source in ('store_subscription', 'gym_membership', 'courtesy', 'trial')),
  reference text check (reference is null or char_length(reference) <= 120),
  expires_at timestamptz,
  granted_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (user_id, source)
);
alter table athlete3_private.entitlements enable row level security;
alter table athlete3_private.entitlements force row level security;
grant all on athlete3_private.entitlements to service_role;

create function athlete3.my_entitlement()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with mine as (
    select e.source, e.expires_at from athlete3_private.entitlements e
    where e.user_id = auth.uid() and (e.expires_at is null or e.expires_at > now())
    order by case e.source when 'store_subscription' then 1 when 'gym_membership' then 2 when 'courtesy' then 3 else 4 end
    limit 1
  )
  select jsonb_build_object(
    'full', exists (select 1 from mine),
    'source', (select source from mine),
    'expiresAt', (select expires_at from mine),
    'trialUsed', exists (select 1 from athlete3_private.entitlements t where t.user_id = auth.uid() and t.source = 'trial'));
$$;

-- Prueba gratis: 7 días, una sola vez por cuenta.
create function athlete3.start_trial()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN', detail = 'sin sesión'; end if;
  if exists (select 1 from athlete3_private.entitlements where user_id = v_uid and source = 'trial') then
    raise exception using errcode = '42501', message = 'ATHLETE:INVALID_STATE', detail = 'la prueba ya se usó';
  end if;
  insert into athlete3_private.entitlements (user_id, source, expires_at) values (v_uid, 'trial', now() + interval '7 days');
  return athlete3.my_entitlement();
end;
$$;

-- Cortesía desde el panel (solo el dueño): días = 0 la quita.
create function athlete3.grant_courtesy(p_email text, p_days integer)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_until timestamptz;
begin
  if athlete3.library_role() is distinct from 'admin' then
    raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN';
  end if;
  if p_days is null or p_days < 0 or p_days > 3660 then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'días inválidos';
  end if;
  select u.id into v_uid from auth.users u where lower(u.email) = lower(btrim(p_email));
  if v_uid is null then raise exception using errcode = 'P0002', message = 'ATHLETE:USER_NOT_FOUND'; end if;
  if p_days = 0 then
    delete from athlete3_private.entitlements where user_id = v_uid and source = 'courtesy';
    return jsonb_build_object('email', p_email, 'until', null);
  end if;
  v_until := now() + make_interval(days => p_days);
  insert into athlete3_private.entitlements (user_id, source, expires_at, granted_by) values (v_uid, 'courtesy', v_until, auth.uid())
  on conflict (user_id, source) do update set expires_at = excluded.expires_at, granted_by = excluded.granted_by, updated_at = now();
  return jsonb_build_object('email', p_email, 'until', v_until);
end;
$$;

revoke all on function athlete3.my_entitlement() from public, anon;
revoke all on function athlete3.start_trial() from public, anon;
revoke all on function athlete3.grant_courtesy(text, integer) from public, anon;
grant execute on function athlete3.my_entitlement() to authenticated;
grant execute on function athlete3.start_trial() to authenticated;
grant execute on function athlete3.grant_courtesy(text, integer) to authenticated;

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
