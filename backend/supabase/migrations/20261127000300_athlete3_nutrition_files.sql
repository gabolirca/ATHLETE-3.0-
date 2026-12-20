-- =====================================================================================
-- Mundo Fit · Plan de alimentación en PDF
--   El nutriólogo sigue armando su plan como siempre (su PDF con su membrete) y lo sube desde el panel
--   para su paciente vinculado. El socio lo ve y lo abre en la app (Nutrición). Queda el historial.
--   Archivos en el bucket privado `nutrition-plans`, carpeta = id del paciente. Solo el paciente y su
--   nutriólogo vinculado pueden leerlos; solo el nutriólogo vinculado sube o borra.
-- Aditiva: tabla, funciones y bucket nuevos.
-- =====================================================================================

-- ¿p_pro es el nutriólogo vigente de p_client? (se usa también en las reglas del almacenamiento)
create function athlete3_private.is_nutri_of(p_pro uuid, p_client uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_pro is not null and p_client is not null and exists (select 1 from athlete3_private.pro_links l
    where l.professional_id = p_pro and l.client_id = p_client and l.scope = 'nutrition' and l.ended_at is null)
$$;

create table athlete3_private.nutrition_plan_files (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references auth.users (id) on delete cascade,
  professional_id uuid references auth.users (id) on delete set null,
  path text not null unique,
  title text not null check (char_length(btrim(title)) between 2 and 80),
  effective_from date not null,
  size_bytes integer check (size_bytes is null or size_bytes between 1 and 10485760),
  created_at timestamptz not null default now(),
  constraint plan_file_path check (path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.pdf$' and split_part(path, '/', 1) = client_id::text)
);
create index nutrition_plan_files_client_idx on athlete3_private.nutrition_plan_files (client_id, effective_from desc);
alter table athlete3_private.nutrition_plan_files enable row level security;
alter table athlete3_private.nutrition_plan_files force row level security;
grant all on athlete3_private.nutrition_plan_files to service_role;

create function athlete3_private.plan_file_json(f athlete3_private.nutrition_plan_files)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object('id', f.id, 'path', f.path, 'title', f.title, 'effectiveFrom', f.effective_from, 'sizeBytes', f.size_bytes,
    'createdAt', f.created_at, 'professionalName', case when f.professional_id is null then null else athlete3_private.display_name_of(f.professional_id) end)
$$;

-- Nutriólogo: los PDFs de su paciente.
create function athlete3.pro_plan_files(p_client_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := athlete3_private.require_nutritionist();
begin
  perform athlete3_private.require_client_link(v_uid, p_client_id);
  return coalesce((select jsonb_agg(athlete3_private.plan_file_json(f) order by f.effective_from desc, f.created_at desc)
    from athlete3_private.nutrition_plan_files f where f.client_id = p_client_id), '[]'::jsonb);
end;
$$;

-- Nutriólogo: registra el PDF que acaba de subir a `nutrition-plans/<paciente>/<id>.pdf`.
create function athlete3.pro_add_plan_file(p_client_id uuid, p_path text, p_title text, p_effective_from date, p_size integer default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := athlete3_private.require_nutritionist();
  v_row athlete3_private.nutrition_plan_files;
begin
  perform athlete3_private.require_client_link(v_uid, p_client_id);
  perform athlete3_private.consume_rate_limit('pro_plan_file', 30, 3600);
  if p_path is null or p_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.pdf$' or split_part(p_path, '/', 1) <> p_client_id::text
     or char_length(btrim(coalesce(p_title, ''))) not between 2 and 80 or p_effective_from is null
     or p_effective_from not between current_date - 365 and current_date + 365 then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'archivo, título (2 a 80 letras) y fecha';
  end if;
  insert into athlete3_private.nutrition_plan_files (client_id, professional_id, path, title, effective_from, size_bytes)
  values (p_client_id, v_uid, p_path, btrim(p_title), p_effective_from, p_size) returning * into v_row;
  return athlete3_private.plan_file_json(v_row);
end;
$$;

-- Nutriólogo: quita un PDF que subió él (devuelve la ruta para borrar el archivo del almacenamiento).
create function athlete3.pro_delete_plan_file(p_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := athlete3_private.require_nutritionist();
  v_path text;
begin
  delete from athlete3_private.nutrition_plan_files f
  where f.id = p_id and f.professional_id = v_uid and athlete3_private.is_nutri_of(v_uid, f.client_id)
  returning f.path into v_path;
  if v_path is null then raise exception using errcode = 'P0002', message = 'ATHLETE:NOT_FOUND'; end if;
  return v_path;
end;
$$;

-- Socio: sus planes en PDF (el más reciente primero).
create function athlete3.my_plan_files()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := athlete3_private.require_user_id();
begin
  return coalesce((select jsonb_agg(athlete3_private.plan_file_json(f) order by f.effective_from desc, f.created_at desc)
    from athlete3_private.nutrition_plan_files f where f.client_id = v_uid), '[]'::jsonb);
end;
$$;

-- Almacenamiento (solo existe en Supabase; la base de pruebas local no tiene `storage`).
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'objects') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('nutrition-plans', 'nutrition-plans', false, 10485760, array['application/pdf']) on conflict (id) do nothing;
    execute $p$create policy "plans_nutri_write" on storage.objects for insert to authenticated
      with check (bucket_id = 'nutrition-plans' and athlete3_private.is_nutri_of((select auth.uid()), ((storage.foldername(name))[1])::uuid))$p$;
    execute $p$create policy "plans_nutri_delete" on storage.objects for delete to authenticated
      using (bucket_id = 'nutrition-plans' and athlete3_private.is_nutri_of((select auth.uid()), ((storage.foldername(name))[1])::uuid))$p$;
    execute $p$create policy "plans_read" on storage.objects for select to authenticated
      using (bucket_id = 'nutrition-plans' and ((storage.foldername(name))[1] = (select auth.uid())::text
        or athlete3_private.is_nutri_of((select auth.uid()), ((storage.foldername(name))[1])::uuid)))$p$;
  end if;
end $$;

revoke all on function athlete3_private.plan_file_json(athlete3_private.nutrition_plan_files) from public, authenticated;
revoke all on function athlete3_private.is_nutri_of(uuid, uuid) from public;
grant execute on function athlete3_private.is_nutri_of(uuid, uuid) to authenticated, service_role;
revoke all on function athlete3.pro_plan_files(uuid) from public;
revoke all on function athlete3.pro_add_plan_file(uuid, text, text, date, integer) from public;
revoke all on function athlete3.pro_delete_plan_file(uuid) from public;
revoke all on function athlete3.my_plan_files() from public;
grant execute on function athlete3.pro_plan_files(uuid) to authenticated;
grant execute on function athlete3.pro_add_plan_file(uuid, text, text, date, integer) to authenticated;
grant execute on function athlete3.pro_delete_plan_file(uuid) to authenticated;
grant execute on function athlete3.my_plan_files() to authenticated;
