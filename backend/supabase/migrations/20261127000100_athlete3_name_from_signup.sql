-- =====================================================================================
-- Mundo Fit · Altas desde el panel: recepción crea la cuenta con nombre y correo (Supabase Auth, metadata
-- `full_name`). Mientras la persona no abra la app y ponga su nombre, el panel muestra ese nombre en lugar
-- de la parte del correo antes de la @.
-- Solo reemplaza la función que arma el nombre visible. No toca datos.
-- =====================================================================================
create or replace function athlete3_private.display_name_of(p_uid uuid)
returns text
language sql
stable
set search_path = ''
as $$
  select left(coalesce(nullif(btrim(p.display_name), ''), nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
                       nullif(split_part(u.email, '@', 1), ''), 'Usuario'), 80)
  from auth.users u left join athlete3.profiles p on p.id = u.id
  where u.id = p_uid
$$;
revoke all on function athlete3_private.display_name_of(uuid) from public, authenticated;
