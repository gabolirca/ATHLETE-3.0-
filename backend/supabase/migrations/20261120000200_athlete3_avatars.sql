-- =====================================================================================
-- Mundo Fit · Foto de perfil visible para tu coach / nutriólogo (y la de ellos para ti)
--   - Bucket PRIVADO `avatars`: cada quien sube solo a su carpeta `<uid>/`.
--   - Solo la ven tú y las personas con las que tienes (o tuviste) un vínculo de coach/nutriólogo.
--   - `avatars_of(ids)` devuelve la ruta de la foto de quienes puedes ver; la app pide un enlace temporal.
-- Aditiva.
-- =====================================================================================

create table athlete3_private.user_avatars (
  user_id uuid primary key references auth.users (id) on delete cascade,
  path text not null check (path ~ '^[0-9a-f-]{36}/avatar-[0-9]{10,16}\.jpg$'),
  updated_at timestamptz not null default now()
);
alter table athlete3_private.user_avatars enable row level security;
alter table athlete3_private.user_avatars force row level security;
grant all on athlete3_private.user_avatars to service_role;

-- ¿Estas dos personas tienen o tuvieron un vínculo profesional?
create function athlete3_private.are_linked(p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_a = p_b or exists (select 1 from athlete3_private.pro_links l
    where (l.client_id = p_a and l.professional_id = p_b) or (l.client_id = p_b and l.professional_id = p_a))
$$;

create function athlete3.set_my_avatar(p_path text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := athlete3_private.require_user_id();
begin
  if p_path is null or p_path !~ ('^' || v_uid::text || '/avatar-[0-9]{10,16}\.jpg$') then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'ruta de foto no válida';
  end if;
  insert into athlete3_private.user_avatars (user_id, path) values (v_uid, p_path)
  on conflict (user_id) do update set path = excluded.path, updated_at = now();
end;
$$;

create function athlete3.clear_my_avatar()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from athlete3_private.user_avatars where user_id = athlete3_private.require_user_id()
$$;

create function athlete3.avatars_of(p_ids uuid[])
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := athlete3_private.require_user_id();
begin
  if coalesce(array_length(p_ids, 1), 0) > 200 then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'demasiadas personas';
  end if;
  return coalesce((select jsonb_object_agg(a.user_id, a.path) from athlete3_private.user_avatars a
    where a.user_id = any(coalesce(p_ids, '{}')) and athlete3_private.are_linked(v_uid, a.user_id)), '{}'::jsonb);
end;
$$;

grant execute on function athlete3_private.are_linked(uuid, uuid) to authenticated, service_role;
grant execute on function athlete3.set_my_avatar(text) to authenticated;
grant execute on function athlete3.clear_my_avatar() to authenticated;
grant execute on function athlete3.avatars_of(uuid[]) to authenticated;

-- Almacenamiento (solo existe en Supabase; la base de pruebas local no tiene `storage`).
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'objects') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('avatars', 'avatars', false, 1048576, array['image/jpeg']) on conflict (id) do nothing;
    execute $p$create policy "avatars_own_write" on storage.objects for insert to authenticated
      with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)$p$;
    execute $p$create policy "avatars_own_update" on storage.objects for update to authenticated
      using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)$p$;
    execute $p$create policy "avatars_own_delete" on storage.objects for delete to authenticated
      using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)$p$;
    execute $p$create policy "avatars_linked_read" on storage.objects for select to authenticated
      using (bucket_id = 'avatars' and athlete3_private.are_linked((select auth.uid()), ((storage.foldername(name))[1])::uuid))$p$;
  end if;
end $$;

-- ---------------------------------------------------------------------------------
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
