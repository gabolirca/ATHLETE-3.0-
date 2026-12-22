-- Panel de cada gimnasio:
--  1) gym_public_brand: la pantalla de entrada (antes de iniciar sesión) muestra el nombre, logo y color del gym
--     del subdominio. Solo esos datos públicos; nunca socios, correos ni dinero. Mundo Fit no aparece (tiene su app).
--  2) Sugerencias y reportes de chat separados por gimnasio (p_gym_id). Las sugerencias sin gym (usuarios de ATHLETE
--     sin gimnasio) ya NO las ve el personal de ningún gym: solo LIRCA (admin de plataforma).

create or replace function athlete3.gym_public_brand(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path to ''
as $$
  select jsonb_build_object(
    'slug', g.slug,
    'name', g.name,
    'logoUrl', case when g.brand->>'logoUrl' ~ '^https://' then g.brand->>'logoUrl' end,
    'primaryColor', case when g.brand->>'primaryColor' ~* '^#[0-9a-f]{6}$' then g.brand->>'primaryColor' end,
    'tagline', left(coalesce(g.brand->>'tagline', g.brand->>'phrase'), 120))
  from athlete3.gyms g
  where g.slug = lower(left(trim(p_slug), 60))
    and g.status = 'active'
    and g.id <> athlete3_private.mundo_fit_id();
$$;
-- Para llamarla sin sesión, anon necesita entrar al esquema. Entrar no da acceso a nada más: anon no tiene permiso
-- en ninguna tabla y ninguna otra función; abajo se cierra la puerta a funciones futuras y se comprueba.
grant usage on schema athlete3 to anon;
alter default privileges for role postgres in schema athlete3 revoke execute on functions from public;
alter default privileges for role athlete3_gym_exec in schema athlete3 revoke execute on functions from public;
revoke all on function athlete3.gym_public_brand(text) from public;
grant execute on function athlete3.gym_public_brand(text) to anon, authenticated;
comment on function athlete3.gym_public_brand(text) is 'Público: nombre, logo, color y frase de un gym activo (pantalla de entrada del panel). Nada más.';

-- ---------- Sugerencias ----------
drop function if exists athlete3.staff_suggestions(boolean);
create function athlete3.staff_suggestions(p_include_resolved boolean default false, p_gym_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  v_uid uuid := athlete3_private.require_user_id();
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_admin boolean := exists (select 1 from athlete3_private.user_roles r where r.user_id = v_uid and r.role = 'admin');
begin
  if not athlete3_private.is_staff(v_uid) then
    raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'createdAt', s.created_at, 'kind', s.kind, 'body', s.body,
      'name', athlete3_private.display_name_of(s.user_id), 'email', (select u.email from auth.users u where u.id = s.user_id),
      'resolvedAt', s.resolved_at) order by s.created_at desc)
    from athlete3_private.suggestions s
    where (s.gym_id = any (athlete3_private.context_gyms()) or (s.gym_id is null and v_admin and p_gym_id is null))
      and (p_include_resolved or s.resolved_at is null)), '[]'::jsonb);
end;
$$;

drop function if exists athlete3.staff_resolve_suggestion(uuid);
create function athlete3.staff_resolve_suggestion(p_id uuid, p_gym_id uuid default null)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_uid uuid := athlete3_private.require_user_id();
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_admin boolean := exists (select 1 from athlete3_private.user_roles r where r.user_id = v_uid and r.role = 'admin');
begin
  if not athlete3_private.is_staff(v_uid) then
    raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN';
  end if;
  update athlete3_private.suggestions set resolved_at = now(), resolved_by = v_uid
  where id = p_id and resolved_at is null
    and (gym_id = any (athlete3_private.context_gyms()) or (gym_id is null and v_admin and p_gym_id is null));
end;
$$;

-- ---------- Reportes de chat ----------
drop function if exists athlete3.staff_chat_reports(boolean);
create function athlete3.staff_chat_reports(p_include_resolved boolean default false, p_gym_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  v_uid uuid := athlete3_private.require_user_id();
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
begin
  if not athlete3_private.is_staff(v_uid) then
    raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', r.id, 'createdAt', r.created_at, 'reason', r.reason, 'details', r.details, 'blocked', r.blocked,
      'reporter', athlete3_private.display_name_of(r.reporter_id), 'reported', athlete3_private.display_name_of(r.reported_id),
      'message', (select m.body from athlete3.chat_messages m where m.id = r.message_id), 'resolvedAt', r.resolved_at)
      order by r.created_at desc)
    from athlete3_private.chat_reports r
    where r.gym_id = any (athlete3_private.context_gyms()) and (p_include_resolved or r.resolved_at is null)), '[]'::jsonb);
end;
$$;

drop function if exists athlete3.staff_resolve_chat_report(uuid);
create function athlete3.staff_resolve_chat_report(p_id uuid, p_gym_id uuid default null)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_uid uuid := athlete3_private.require_user_id();
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
begin
  if not athlete3_private.is_staff(v_uid) then
    raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN';
  end if;
  update athlete3_private.chat_reports set resolved_at = now(), resolved_by = v_uid
  where id = p_id and resolved_at is null and gym_id = any (athlete3_private.context_gyms());
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'athlete3.staff_suggestions(boolean, uuid)', 'athlete3.staff_resolve_suggestion(uuid, uuid)',
    'athlete3.staff_chat_reports(boolean, uuid)', 'athlete3.staff_resolve_chat_report(uuid, uuid)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- Candado: sin sesión solo se puede llamar gym_public_brand. Si alguna otra función o tabla quedó abierta, la migración falla.
do $$
declare v text;
begin
  select string_agg(p.oid::regprocedure::text, ', ') into v
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'athlete3' and has_function_privilege('anon', p.oid, 'execute') and p.proname <> 'gym_public_brand';
  if v is not null then raise exception 'anon puede ejecutar funciones de athlete3: %', v; end if;
  select string_agg(c.relname, ', ') into v
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'athlete3' and c.relkind in ('r', 'v', 'm', 'p')
    and (has_table_privilege('anon', c.oid, 'select') or has_table_privilege('anon', c.oid, 'insert')
      or has_table_privilege('anon', c.oid, 'update') or has_table_privilege('anon', c.oid, 'delete'));
  if v is not null then raise exception 'anon tiene acceso a tablas de athlete3: %', v; end if;
end $$;
