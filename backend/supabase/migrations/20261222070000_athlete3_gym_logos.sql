-- Configuración del gym en su panel: el dueño sube su logo y elige su color.
--  · Carpeta pública gym-logos: cualquiera puede VER los logos (salen en la app y en la entrada del panel), pero solo
--    el DUEÑO de un gym puede subir, cambiar o borrar archivos, y solo dentro de la carpeta de su gym (<gym_id>/...).
--  · Solo imágenes PNG, JPG o WebP de hasta 1 MB (SVG no: puede llevar código).
--  · owner_save_brand ahora revisa lo que se guarda: color #RRGGBB, logo solo desde la carpeta de ese mismo gym, frase corta.

create or replace function athlete3_private.owns_gym_folder(p_uid uuid, p_folder text)
returns boolean
language sql
stable
security definer
set search_path to ''
as $$
  select p_uid is not null
    and p_folder ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and exists (select 1 from athlete3_private.gym_staff s where s.user_id = p_uid and s.gym_id = p_folder::uuid and s.role = 'owner');
$$;
revoke all on function athlete3_private.owns_gym_folder(uuid, text) from public, anon;
grant execute on function athlete3_private.owns_gym_folder(uuid, text) to authenticated;

-- Carpeta y reglas (solo donde existe Storage; la base de pruebas local no lo tiene).
do $do$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('gym-logos', 'gym-logos', true, 1048576, array['image/png', 'image/jpeg', 'image/webp'])
    on conflict (id) do update set public = true, file_size_limit = 1048576, allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp'];
    drop policy if exists gym_logos_owner_insert on storage.objects;
    drop policy if exists gym_logos_owner_update on storage.objects;
    drop policy if exists gym_logos_owner_delete on storage.objects;
    create policy gym_logos_owner_insert on storage.objects for insert to authenticated
      with check (bucket_id = 'gym-logos' and athlete3_private.owns_gym_folder((select auth.uid()), (storage.foldername(name))[1]));
    create policy gym_logos_owner_update on storage.objects for update to authenticated
      using (bucket_id = 'gym-logos' and athlete3_private.owns_gym_folder((select auth.uid()), (storage.foldername(name))[1]))
      with check (bucket_id = 'gym-logos' and athlete3_private.owns_gym_folder((select auth.uid()), (storage.foldername(name))[1]));
    create policy gym_logos_owner_delete on storage.objects for delete to authenticated
      using (bucket_id = 'gym-logos' and athlete3_private.owns_gym_folder((select auth.uid()), (storage.foldername(name))[1]));
  end if;
end $do$;

create or replace function athlete3.owner_save_brand(p_gym_id uuid, p_brand jsonb, p_privacy_url text default null, p_city text default null)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare v_logo text; v_color text; v_accent text;
begin
  perform athlete3_private.require_gym_role(p_gym_id, array['owner']);
  if p_brand is null or jsonb_typeof(p_brand) <> 'object' or octet_length(p_brand::text) > 8000 then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'marca inválida';
  end if;
  v_logo := nullif(p_brand->>'logoUrl', '');
  v_color := nullif(p_brand->>'primaryColor', '');
  v_accent := nullif(p_brand->>'accentColor', '');
  if v_logo is not null and v_logo !~ ('^https://[a-z0-9]+\.supabase\.co/storage/v1/object/public/gym-logos/' || p_gym_id::text || '/[A-Za-z0-9._-]+$') then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'el logo debe subirse desde el panel';
  end if;
  if (v_color is not null and v_color !~* '^#[0-9a-f]{6}$') or (v_accent is not null and v_accent !~* '^#[0-9a-f]{6}$') then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'color inválido (usa #RRGGBB)';
  end if;
  if char_length(coalesce(p_brand->>'tagline', '')) > 120 then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'la frase es muy larga (máximo 120 letras)';
  end if;
  if p_privacy_url is not null and p_privacy_url !~ '^https://' then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'el aviso de privacidad debe ser una dirección https';
  end if;
  update athlete3.gyms set brand = p_brand, privacy_url = coalesce(p_privacy_url, privacy_url), city = coalesce(left(p_city, 80), city) where id = p_gym_id;
  return (select jsonb_build_object('brand', g.brand, 'privacyUrl', g.privacy_url, 'city', g.city) from athlete3.gyms g where g.id = p_gym_id);
end;
$$;
